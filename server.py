from __future__ import annotations
import base64,io,os
from pathlib import Path
import torch
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel,Field
from PIL import Image
from model import CharTokenizer,JarvisTransformer,load_image

ROOT=Path(__file__).resolve().parent; CKPT=Path(os.getenv("JARVIS_CHECKPOINT",ROOT/"checkpoints")); DEVICE="cuda" if torch.cuda.is_available() else "cpu"
app=FastAPI(title="J.A.R.V.I.S. Neural Core",version="0.1.0",description="Modelo neural treinado do zero; sem APIs de IA externas.")
app.add_middleware(CORSMiddleware,allow_origins=["*"],allow_methods=["*"],allow_headers=["*"])
tokenizer=None; model=None; ready=False
class ChatRequest(BaseModel):
 message:str=Field(min_length=1,max_length=12000)
 history:list[dict]=Field(default_factory=list)
 image_base64:str|None=None
 max_new_tokens:int=Field(default=450,ge=1,le=1200)
 temperature:float=Field(default=.8,ge=.05,le=2.0)
 top_k:int=Field(default=40,ge=1,le=200)

def load_model():
 global tokenizer,model,ready
 vp=CKPT/"vocab.json"; mp=CKPT/"model.pt"
 if not vp.exists() or not mp.exists(): return False
 tokenizer=CharTokenizer.load(vp); state=torch.load(mp,map_location=DEVICE,weights_only=True); c=state["config"]
 model=JarvisTransformer(len(tokenizer.itos),c["width"],c["layers"],c["heads"],c["max_seq"]).to(DEVICE)
 model.load_state_dict(state["model"]); model.eval(); ready=True; return True

@app.on_event("startup")
def startup(): load_model()
@app.get("/health")
def health(): return {"ok":True,"ready":ready,"device":DEVICE,"model":"JARVIS Neural Core (from scratch)"}

@torch.inference_mode()
def generate(prompt,image_tensor,max_new,temperature,top_k):
 ids=tokenizer.encode(prompt,bos=True); out=[]
 for _ in range(max_new):
  x=torch.tensor([ids[-model.max_seq+64:]],dtype=torch.long,device=DEVICE)
  logits=model(x,image_tensor)[:,-1,:]/temperature
  vals,idx=torch.topk(logits,min(top_k,logits.size(-1))); probs=torch.softmax(vals,dim=-1)
  nxt=idx.gather(-1,torch.multinomial(probs,1)).item()
  if nxt==2: break
  ids.append(nxt); out.append(nxt)
 return tokenizer.decode(out)

@app.post("/chat")
def chat(req:ChatRequest):
 if not ready: return {"error":"Modelo ainda não treinado. Execute python train.py primeiro.","ready":False}
 parts=[]
 for m in req.history[-8:]:
  role="Usuário" if m.get("role") in ("user","u") else "J.A.R.V.I.S."
  content=str(m.get("content",m.get("text","")))[:2500]
  if content: parts.append(f"{role}: {content}")
 parts.append(f"Usuário: {req.message}\nJ.A.R.V.I.S.:")
 prompt=("Você é J.A.R.V.I.S., assistente em português. Responda primeiro com 'Resposta direta' e depois 'Explicação detalhada'. Não invente fatos; admita quando não souber.\n"+"\n".join(parts))
 image_tensor=None; image_note=""
 if req.image_base64:
  try:
   raw=base64.b64decode(req.image_base64.split(",")[-1]); image_tensor,_=load_image(raw); image_tensor=image_tensor.to(DEVICE)
   image_note=" [Imagem recebida e encaminhada ao codificador visual treinável.]"
  except Exception as e: return {"error":f"Imagem inválida: {e}"}
 answer=generate(prompt,image_tensor,req.max_new_tokens,req.temperature,req.top_k).strip()
 if not answer: answer="Não tenho informações suficientes para responder. O modelo ainda precisa de mais treinamento."
 return {"answer":answer+image_note,"ready":True,"model":"JARVIS Neural Core","image_processed":image_tensor is not None,"notice":"Modelo inicial treinado do zero. A qualidade depende dos dados e do treinamento realizados."}

@app.post("/reload")
def reload_model():
 ok=load_model(); return {"ok":ok,"ready":ready}
