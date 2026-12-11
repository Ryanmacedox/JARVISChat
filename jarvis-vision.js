/* J.A.R.V.I.S. — visão própria: mede a imagem e reconhece o que você ensinar. */
(function(){
'use strict';
var S=64;
function load(url){return new Promise(function(ok,no){var im=new Image();im.onload=function(){ok(im)};im.onerror=no;im.src=url})}
function canvas(im,w,h){var c=document.createElement('canvas');c.width=w;c.height=h;var x=c.getContext('2d',{willReadFrequently:true});x.fillStyle='#fff';x.fillRect(0,0,w,h);x.drawImage(im,0,0,w,h);return c}
function hsv(r,g,b){r/=255;g/=255;b/=255;var mx=Math.max(r,g,b),mn=Math.min(r,g,b),d=mx-mn,h=0;if(d){h=mx===r?((g-b)/d+6)%6:mx===g?(b-r)/d+2:(r-g)/d+4;h*=60}return[h,mx?d/mx:0,mx]}
function name(h,s,v){if(v<.18)return'preto';if(s<.15)return v>.82?'branco':'cinza';if(h<15||h>=345)return'vermelho';if(h<45)return v<.6?'marrom':'laranja';if(h<70)return'amarelo';if(h<165)return'verde';if(h<200)return'ciano';if(h<255)return'azul';if(h<290)return'roxo';return'rosa'}
function norm(v){var s=0,i;for(i=0;i<v.length;i++)s+=v[i]*v[i];s=Math.sqrt(s)||1;for(i=0;i<v.length;i++)v[i]=Math.round(v[i]/s*1e4)/1e4;return v}
function analyze(url){return load(url).then(function(im){
 var d=canvas(im,S,S).getContext('2d').getImageData(0,0,S,S).data,gray=new Float32Array(S*S),col=new Array(99).fill(0),hog=new Array(128).fill(0),count={},uniq={},sum=0,sum2=0,x,y,i,top=[0,0,0],bottom={},skin=0;
 for(y=0;y<S;y++)for(x=0;x<S;x++){i=(y*S+x)*4;var r=d[i],g=d[i+1],b=d[i+2],c=hsv(r,g,b),l=.299*r+.587*g+.114*b;gray[y*S+x]=l;sum+=l;sum2+=l*l;
  var cell=Math.min(2,y*3/S|0)*3+Math.min(2,x*3/S|0),bin=c[1]<.15||c[2]<.18?(c[2]<.35?8:c[2]<.75?9:10):(c[0]/45|0)%8;col[cell*11+bin]++;
  var nm=name(c[0],c[1],c[2]);count[nm]=(count[nm]||0)+1;uniq[(r>>4)+','+(g>>4)+','+(b>>4)]=1;
  if(y<S/3&&(nm==='azul'||nm==='ciano'))top[0]++;if(y>S/2){bottom[nm]=(bottom[nm]||0)+1}if(c[0]>10&&c[0]<40&&c[1]>.25&&c[1]<.65&&c[2]>.4)skin++}
 var edges=0,lap=0;
 for(y=1;y<S-1;y++)for(x=1;x<S-1;x++){var p=y*S+x,gx=gray[p+1]-gray[p-1],gy=gray[p+S]-gray[p-S],mag=Math.sqrt(gx*gx+gy*gy),ang=(Math.atan2(gy,gx)+Math.PI)%Math.PI;
  hog[((y*4/S|0)*4+(x*4/S|0))*8+(Math.min(7,ang/Math.PI*8|0))]+=mag;if(mag>40)edges++;var L=4*gray[p]-gray[p-1]-gray[p+1]-gray[p-S]-gray[p+S];lap+=L*L}
 var n=S*S,mean=sum/n,sd=Math.sqrt(Math.max(0,sum2/n-mean*mean)),sharp=Math.sqrt(lap/((S-2)*(S-2))),w=im.naturalWidth,h=im.naturalHeight;
 var colors=Object.keys(count).sort(function(a,b){return count[b]-count[a]}).filter(function(k){return count[k]/n>.06}).slice(0,4).map(function(k){return k+' ('+Math.round(count[k]/n*100)+'%)'});
 var nu=Object.keys(uniq).length,white=(count.branco||0)/n,er=edges/n;
 var kind=white>.55&&er>.04?'um documento ou captura de tela com texto':nu<40?'uma ilustração, logotipo ou gráfico de cores chapadas':'uma fotografia ou imagem com muitos detalhes';
 var hints=[],half=n/2-S;
 if(top[0]>n/3*.55)hints.push('azul na parte de cima (pode ser céu)');
 if((bottom.verde||0)>half*.4)hints.push('muito verde embaixo (pode ser vegetação)');
 if(skin>n*.18)hints.push('tons parecidos com pele (pode haver uma pessoa)');
 var text='Análise: parece '+kind+'.\n• Tamanho: '+w+' × '+h+' ('+(w>h*1.15?'paisagem':h>w*1.15?'retrato':'quadrada')+')\n• Cores principais: '+colors.join(', ')+'\n• Luz: '+(mean<70?'escura':mean>185?'muito clara':'equilibrada')+'; contraste '+(sd<35?'baixo':sd>70?'alto':'médio')+'; '+(sharp<12?'pouco nítida ou lisa':'nítida')+(hints.length?'\n• Pistas: '+hints.join('; '):'');
 var s=Math.min(1,160/Math.max(w,h));
 return{text:text,f:{c:norm(col),h:norm(hog)},thumb:canvas(im,Math.max(1,w*s|0),Math.max(1,h*s|0)).toDataURL('image/jpeg',.7)}})}
function dot(a,b){var s=0;for(var i=0;i<a.length;i++)s+=a[i]*b[i];return s}
// vizinho mais próximo entre as imagens ensinadas
function match(f,list){var best=null;list.forEach(function(r){var s=.55*dot(f.c,r.f.c)+.45*dot(f.h,r.f.h);if(!best||s>best.s)best={v:r.v,s:Math.min(1,s)}});return best}
window.JarvisVision={analyze:analyze,match:match};
})();
