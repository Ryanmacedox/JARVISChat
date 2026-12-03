"""J.A.R.V.I.S. Neural Core — small decoder-only Transformer + vision encoder.
All weights are initialized randomly. No pretrained model or external AI API is used.
"""
from __future__ import annotations
import json, math
from pathlib import Path
from typing import Optional
import torch
from torch import nn
import torch.nn.functional as F
from PIL import Image, ImageEnhance, ImageFilter

SPECIAL = ["<pad>", "<bos>", "<eos>", "<unk>", "<image>"]

class CharTokenizer:
    def __init__(self, vocab=None):
        self.itos = list(vocab or SPECIAL)
        self.stoi = {c:i for i,c in enumerate(self.itos)}
    @classmethod
    def build(cls, texts):
        chars = sorted(set("".join(texts)))
        return cls(SPECIAL + [c for c in chars if c not in SPECIAL])
    def encode(self, text, bos=False, eos=False):
        ids = [self.stoi.get(c, self.stoi["<unk>"]) for c in text]
        return ([1] if bos else []) + ids + ([2] if eos else [])
    def decode(self, ids):
        out=[]
        for i in ids:
            if 0 <= int(i) < len(self.itos) and int(i) not in (0,1,2,3,4): out.append(self.itos[int(i)])
            elif int(i)==2: break
        return "".join(out)
    def save(self, path): Path(path).write_text(json.dumps(self.itos, ensure_ascii=False), encoding="utf-8")
    @classmethod
    def load(cls,path): return cls(json.loads(Path(path).read_text(encoding="utf-8")))

class CausalBlock(nn.Module):
    def __init__(self, width, heads, dropout):
        super().__init__()
        self.n1=nn.LayerNorm(width); self.attn=nn.MultiheadAttention(width,heads,dropout=dropout,batch_first=True)
        self.n2=nn.LayerNorm(width); self.ff=nn.Sequential(nn.Linear(width,4*width),nn.GELU(),nn.Linear(4*width,width),nn.Dropout(dropout))
        self.drop=nn.Dropout(dropout)
    def forward(self,x,mask):
        z=self.n1(x); a,_=self.attn(z,z,z,attn_mask=mask,need_weights=False); x=x+self.drop(a)
        return x+self.ff(self.n2(x))

class VisionEncoder(nn.Module):
    """Randomly initialized patch encoder. Meaningful visual skill requires image-caption training."""
    def __init__(self,width,patch=16):
        super().__init__(); self.patch=patch
        self.proj=nn.Conv2d(3,width,kernel_size=patch,stride=patch)
        self.norm=nn.LayerNorm(width)
        self.pos=nn.Parameter(torch.randn(1,64,width)*0.02)
    def forward(self,image):
        x=self.proj(image).flatten(2).transpose(1,2)
        x=x[:,:64,:]
        return self.norm(x+self.pos[:,:x.size(1),:])

class JarvisTransformer(nn.Module):
    def __init__(self,vocab_size,width=256,layers=6,heads=8,max_seq=768,dropout=.1):
        super().__init__(); self.width=width; self.max_seq=max_seq
        self.token=nn.Embedding(vocab_size,width); self.pos=nn.Embedding(max_seq,width)
        self.vision=VisionEncoder(width)
        self.blocks=nn.ModuleList([CausalBlock(width,heads,dropout) for _ in range(layers)])
        self.norm=nn.LayerNorm(width); self.head=nn.Linear(width,vocab_size,bias=False); self.head.weight=self.token.weight
        self.apply(self._init)
    def _init(self,m):
        if isinstance(m,(nn.Linear,nn.Embedding,nn.Conv2d)):
            nn.init.normal_(m.weight,mean=0.0,std=.02)
            if getattr(m,"bias",None) is not None: nn.init.zeros_(m.bias)
    def forward(self,ids,image=None):
        b,t=ids.shape
        if image is not None:
            v=self.vision(image)
            text_limit=max(1,self.max_seq-v.size(1))
            ids=ids[:,:text_limit]
            x=torch.cat([v,self.token(ids)],dim=1)
        else:
            ids=ids[:,:self.max_seq]
            x=self.token(ids)
        n=x.size(1)
        if n>self.max_seq: x=x[:,-self.max_seq:,:]; n=self.max_seq
        p=torch.arange(n,device=x.device).unsqueeze(0)
        x=x+self.pos(p)
        mask=torch.triu(torch.ones(n,n,device=x.device,dtype=torch.bool),diagonal=1)
        for block in self.blocks: x=block(x,mask)
        logits=self.head(self.norm(x))
        if image is not None: logits=logits[:,v.size(1):,:]
        return logits

def load_image(path_or_bytes, size=128):
    if isinstance(path_or_bytes, bytes):
        import io; im=Image.open(io.BytesIO(path_or_bytes))
    else: im=Image.open(path_or_bytes)
    im=im.convert("RGB")
    original=im.copy()
    # Non-generative enhancement: mild contrast/sharpening; does not invent detail.
    enhanced=ImageEnhance.Contrast(im).enhance(1.18).filter(ImageFilter.UnsharpMask(radius=1.2,percent=90,threshold=3))
    im=enhanced.resize((size,size),Image.Resampling.LANCZOS)
    import numpy as np
    arr=np.asarray(im,dtype="float32")/255.0
    arr=(arr-.5)/.5
    return torch.from_numpy(arr).permute(2,0,1).unsqueeze(0), original.size
