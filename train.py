from __future__ import annotations
import argparse,json,random,math
from pathlib import Path
import torch
from torch.utils.data import Dataset,DataLoader
from PIL import Image
from model import CharTokenizer,JarvisTransformer,load_image

class Samples(Dataset):
 def __init__(self,records,tok,max_seq): self.rows=records; self.tok=tok; self.max=max_seq
 def __len__(self): return len(self.rows)
 def __getitem__(self,i):
  r=self.rows[i]; text=r["text"]
  ids=self.tok.encode(text,bos=True,eos=True)[:self.max]
  x=torch.tensor(ids[:-1] or [1],dtype=torch.long); y=torch.tensor(ids[1:] or [2],dtype=torch.long)
  img=None
  if r.get("image"):
   try: img,_=load_image(r["image"])
   except Exception: img=None
  return x,y,img

def collate(batch):
 maxn=max(len(x) for x,_,_ in batch); xs=[];ys=[];ims=[]
 for x,y,im in batch:
  pad=maxn-len(x); xs.append(torch.nn.functional.pad(x,(0,pad),value=0)); ys.append(torch.nn.functional.pad(y,(0,pad),value=-100)); ims.append(im)
 # Keep image batches homogeneous; text-only batches remain valid.
 if all(i is None for i in ims): image=None
 else:
  template=next(i for i in ims if i is not None)
  image=torch.cat([i if i is not None else torch.zeros_like(template) for i in ims],0)
 return torch.stack(xs),torch.stack(ys),image

def read_records(path):
 rows=[]
 for line in Path(path).read_text(encoding="utf-8").splitlines():
  if not line.strip(): continue
  r=json.loads(line)
  if "text" in r: text=r["text"]
  elif "prompt" in r and "response" in r: text=f"Usuário: {r['prompt']}\nJ.A.R.V.I.S.: {r['response']}"
  elif "caption" in r: text=f"Descrição da imagem: {r['caption']}"
  else: continue
  rows.append({"text":text,"image":str((Path(path).parent/r["image"]).resolve()) if r.get("image") else None})
 if not rows: raise SystemExit("Dataset vazio. Adicione registros JSONL; veja data/EXEMPLO.jsonl.")
 return rows

def main():
 ap=argparse.ArgumentParser(); ap.add_argument("--data",default="data/treino.jsonl"); ap.add_argument("--out",default="checkpoints"); ap.add_argument("--epochs",type=int,default=10); ap.add_argument("--batch",type=int,default=8); ap.add_argument("--width",type=int,default=256); ap.add_argument("--layers",type=int,default=6); ap.add_argument("--heads",type=int,default=8); ap.add_argument("--max-seq",type=int,default=512); ap.add_argument("--lr",type=float,default=3e-4); ap.add_argument("--resume",action="store_true"); a=ap.parse_args()
 random.seed(42); torch.manual_seed(42); device="cuda" if torch.cuda.is_available() else "cpu"
 rows=read_records(a.data); tok=CharTokenizer.build([r["text"] for r in rows]); out=Path(a.out); out.mkdir(parents=True,exist_ok=True); tok.save(out/"vocab.json")
 model=JarvisTransformer(len(tok.itos),a.width,a.layers,a.heads,a.max_seq).to(device)
 if a.resume and (out/"model.pt").exists(): model.load_state_dict(torch.load(out/"model.pt",map_location=device,weights_only=True))
 opt=torch.optim.AdamW(model.parameters(),lr=a.lr,weight_decay=.1); ds=Samples(rows,tok,a.max_seq-64); dl=DataLoader(ds,batch_size=a.batch,shuffle=True,collate_fn=collate)
 model.train()
 for epoch in range(1,a.epochs+1):
  total=0
  for x,y,img in dl:
   x=x.to(device); y=y.to(device); img=img.to(device) if img is not None else None
   logits=model(x,img); loss=torch.nn.functional.cross_entropy(logits.reshape(-1,logits.size(-1)),y.reshape(-1),ignore_index=-100)
   opt.zero_grad(set_to_none=True); loss.backward(); torch.nn.utils.clip_grad_norm_(model.parameters(),1.0); opt.step(); total+=loss.item()
  print(f"Época {epoch}/{a.epochs} — loss {total/max(1,len(dl)):.4f}")
  torch.save({"model":model.state_dict(),"config":{"width":a.width,"layers":a.layers,"heads":a.heads,"max_seq":a.max_seq}},out/"model.pt")
 print(f"Treinamento concluído. Pesos em {out/'model.pt'}")
if __name__=="__main__": main()
