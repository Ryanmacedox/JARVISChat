/* J.A.R.V.I.S. — desenho próprio: monta cenas a partir do pedido (sem IA externa). */
(function(){
'use strict';
var KNOW={por_do_sol:/por do sol|entardecer|crepusculo/,amanhecer:/amanhecer|nascer do sol/,noite:/noite|noturn|luar|estrelad/,mar:/\bmar\b|praia|oceano|\blago\b/,montanha:/montanha|serra|colina/,floresta:/floresta|bosque|mata\b|pinheiro/,cidade:/cidade|predios?|metropole/,deserto:/deserto|duna|cacto/,espaco:/espaco|galaxia|universo|cosmos/,neve:/neve|inverno|nevad/,campo:/campo|jardim|fazenda|grama/,
 sol:/\bsol\b/,lua:/\blua\b|luar/,estrelas:/estrela/,nuvens:/nuve[nm]/,arvore:/arvore/,casa:/\bcasa|cabana/,barco:/barco|veleiro|navio/,passaros:/passaro|ave\b|gaivota/,planeta:/planeta|saturno/,foguete:/foguete/,flores:/flor/,coracao:/coracao/,gato:/\bgato/,robo:/robo\b|androide/,balao:/\bbal(ao|oes)\b/,chuva:/chuva|chovendo/,abstrato:/abstrat|geometric|papel de parede/,logo:/\blogo|logotipo/};
var FILL=/^(jarvis|crie|cria|criar|gere|gera|gerar|faca|faz|fazer|desenhe|desenha|desenhar|pinte|ilustre|monte|produza|imagine|uma?|num|numa|imagem|foto|ilustracao|desenho|arte|poster|retrato|de|do|da|dos|das|com|e|no|na|nos|nas|em|ao|o|a|os|as|um|uns|umas|me|para|pra|mim|por|favor|bonit[oa]s?|lind[oa]s?|grandes?|pequen[oa]s?|ceu|texto|nome|escrito|vermelh[oa]|azul|verde|amarel[oa]|rox[oa]|rosa|sobre|dia|cena|paisagem|wallpaper|papel|parede|bem|muito|varias|muitas|algumas|dois|duas|tres)$/;
function N(s){return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'')}
function plan(q){var n=N(q),f={},rest=n;Object.keys(KNOW).forEach(function(k){if(KNOW[k].test(n)){f[k]=1;rest=rest.replace(new RegExp(KNOW[k].source,'g'),' ')}});
 var unknown=(rest.replace(/["“].*?["”]/g,'').match(/[a-z]+/g)||[]).filter(function(w){return w.length>2&&!FILL.test(w)&&!/^(sol|mar|lua|neve|nasc|flores|estrelad)/.test(w)});
 if(f.logo)unknown=[];
 return{f:f,unknown:unknown}}
function draw(q){var P=plan(q),f=P.f,got=Object.keys(f);
 if(!got.length)return Promise.reject(new Error('ainda não sei desenhar '+(P.unknown.join(', ')||'isso')+'. Sei fazer paisagens (mar, montanha, floresta, cidade, deserto, neve, espaço), sol, lua, estrelas, árvores, casa, barco, foguete, planeta, gato, robô, coração, balões, arte abstrata e logotipos com texto'));
 var W=1024,H=1024,c=document.createElement('canvas');c.width=W;c.height=H;var x=c.getContext('2d');
 function rnd(a,b){return a+Math.random()*(b-a)}
 function poly(p,col){x.fillStyle=col;x.beginPath();x.moveTo(p[0],p[1]);for(var i=2;i<p.length;i+=2)x.lineTo(p[i],p[i+1]);x.closePath();x.fill()}
 function circ(a,b,r,col){x.fillStyle=col;x.beginPath();x.arc(a,b,r,0,7);x.fill()}
 function rect(a,b,w,h,col){x.fillStyle=col;x.fillRect(a,b,w,h)}
 function grad(stops,y0,y1){var g=x.createLinearGradient(0,y0,0,y1);stops.forEach(function(s,i){g.addColorStop(i/(stops.length-1),s)});return g}
 function glow(a,b,r,col){var g=x.createRadialGradient(a,b,0,a,b,r);g.addColorStop(0,col);g.addColorStop(1,'transparent');rect(a-r,b-r,2*r,2*r,g)}
 function cloud(a,b,s){x.globalAlpha=.85;[[0,0,40],[45,-18,52],[95,0,40],[48,10,45]].forEach(function(p){circ(a+p[0]*s,b+p[1]*s,p[2]*s,f.chuva?'#8a93a6':'#fff')});x.globalAlpha=1}
 function pine(a,b,s,col){rect(a-6*s,b-20*s,12*s,22*s,'#3b2a1e');for(var i=0;i<3;i++)poly([a-(55-i*12)*s,b-(18+i*38)*s,a,b-(90+i*38)*s,a+(55-i*12)*s,b-(18+i*38)*s],col)}
 function tree(a,b,s){rect(a-12*s,b-90*s,24*s,92*s,'#5a3b24');[[0,-130,60],[-45,-100,45],[45,-100,45]].forEach(function(p){circ(a+p[0]*s,b+p[1]*s,p[2]*s,f.neve?'#dfeaf2':'#2f7d44')})}
 var night=f.noite||f.espaco||f.lua&&!f.sol,sunset=f.por_do_sol,dawn=f.amanhecer,hz=640,i;
 if(f.logo){
  var m=q.match(/["“](.+?)["”]/)||q.match(/(?:com o (?:texto|nome)|escrito|com o nome de)\s*:?\s*(.+)$/i)||q.match(/(?:logo|logotipo)\s+(?:d[aoe]s?\s+|para\s+(?:a\s+|o\s+)?)?(.+)$/i),txt=(m?m[1]:'J.A.R.V.I.S.').trim().slice(0,24);
  rect(0,0,W,H,'#05070d');glow(512,430,520,'rgba(30,160,255,.35)');x.strokeStyle='#4fd1ff';for(i=0;i<3;i++){x.lineWidth=14-i*4;x.beginPath();x.arc(512,410,250-i*48,i*1.3,i*1.3+4.9);x.stroke()}
  x.fillStyle='#fff';x.textAlign='center';x.textBaseline='middle';x.font='bold 150px sans-serif';x.fillText(txt.charAt(0).toUpperCase(),512,418);var fs=100;do{x.font='600 '+fs+'px sans-serif';fs-=4}while(x.measureText(txt).width>880&&fs>20);x.fillText(txt,512,820)}
 else if(f.abstrato&&got.length===1){
  var base=rnd(0,360);rect(0,0,W,H,'hsl('+base+',45%,10%)');for(i=0;i<70;i++){x.globalAlpha=rnd(.15,.7);var col='hsl('+((base+rnd(-50,90))%360)+',80%,'+rnd(40,70)+'%)',a=rnd(0,W),b=rnd(0,H),r=rnd(20,190);if(i%3===0)poly([a,b-r,a+r,b+r,a-r,b+r],col);else if(i%3===1)circ(a,b,r/1.5,col);else{x.strokeStyle=col;x.lineWidth=rnd(3,16);x.beginPath();x.arc(a,b,r,rnd(0,6),rnd(0,6)+2);x.stroke()}}x.globalAlpha=1}
 else{
  var sky=f.espaco?['#02030a','#150b33','#05060f']:night?['#050a1f','#16244d','#2c3e6b']:sunset?['#2b1d5c','#c2447a','#ff8a3d','#ffd27a']:dawn?['#5b6bb5','#f4a6b0','#ffe3b0']:f.chuva?['#5c6678','#9aa3b2']:['#2f7fe0','#8fc7ff','#d9efff'];
  rect(0,0,W,H,grad(sky,0,f.espaco?H:hz+80));
  if(night||f.estrelas)for(i=0;i<(f.espaco?420:170);i++){x.globalAlpha=rnd(.3,1);circ(rnd(0,W),rnd(0,f.espaco?H:hz),rnd(.6,2.4),'#fff')}x.globalAlpha=1;
  if(f.espaco){glow(rnd(200,800),rnd(200,700),360,'rgba(150,70,255,.35)');glow(rnd(200,800),rnd(200,700),300,'rgba(40,170,255,.25)')}
  if(f.lua||night&&!f.espaco&&!f.sol){glow(780,190,190,'rgba(220,230,255,.4)');circ(780,190,74,'#eef1fb');circ(755,170,14,'#cfd5e8');circ(802,215,20,'#cfd5e8')}
  if(f.sol||sunset||dawn){var sy=sunset||dawn?hz-80:190,sx=sunset?512:790;glow(sx,sy,300,'rgba(255,220,120,.6)');circ(sx,sy,sunset||dawn?105:80,sunset?'#ffcf5c':'#ffe46b')}
  if(f.planeta||f.espaco){var px=300,py=330,pr=130;var g=x.createLinearGradient(px-pr,py-pr,px+pr,py+pr);g.addColorStop(0,'#ffb36b');g.addColorStop(1,'#7a2e5d');circ(px,py,pr,g);x.strokeStyle='rgba(255,225,190,.8)';x.lineWidth=16;x.beginPath();x.ellipse(px,py,pr*1.75,pr*.45,-.35,-.25,Math.PI+.25);x.stroke()}
  if(f.nuvens||f.chuva||!night&&!sunset&&!f.espaco&&!f.abstrato&&!f.coracao)for(i=0;i<(f.chuva?9:4);i++)cloud(rnd(20,860),rnd(80,320),rnd(.7,1.4));
  if(!f.espaco){
   if(f.montanha||f.neve){for(var layer=0;layer<2;layer++)for(i=-1;i<4;i++){var mx=i*300+layer*150+rnd(-40,40),mh=rnd(220,380)-layer*100,col2=layer?(night?'#17223f':'#4c5f83'):(night?'#222f55':sunset?'#6b3f72':'#7d93b8');poly([mx-260,hz+20,mx,hz-mh,mx+260,hz+20],col2);poly([mx-70,hz-mh+(hz+20-(hz-mh))*.27,mx,hz-mh,mx+70,hz-mh+(hz+20-(hz-mh))*.27,mx+20,hz-mh+75,mx-15,hz-mh+60],'#eef4ff')}}
   var water=f.mar||f.barco&&!f.deserto;
   var ground=water?(night?['#0c1d3d','#050c1c']:sunset?['#a04a6a','#23194a']:['#2a8bc7','#0d4a7d']):f.deserto?['#e8b765','#b9793a']:f.neve?['#f4f9ff','#b9cde4']:f.cidade?['#2b2f3a','#14161d']:night?['#123023','#07130e']:['#5fae4f','#2c6b34'];
   rect(0,hz,W,H-hz,grad(ground,hz,H));
   if(water){x.globalAlpha=.4;for(i=0;i<130;i++){var wy=rnd(hz+8,H);rect(sunset?512+rnd(-60,60)*(1+(wy-hz)/80):rnd(0,W),wy,rnd(20,90),3,sunset?'#ffd98a':'#cfeaff')}x.globalAlpha=1;if(/praia/.test(N(q)))poly([0,880,300,840,640,930,W,900,W,H,0,H],'#e6c98a')}
   if(f.deserto){poly([0,760,260,670,560,780,860,690,W,730,W,H,0,H],'#d29a4e');[180,830].forEach(function(a){rect(a,680,34,170,'#2f7a46');rect(a-45,720,22,70,'#2f7a46');rect(a-45,770,60,20,'#2f7a46');rect(a+57,700,22,70,'#2f7a46');rect(a+20,752,55,20,'#2f7a46')})}
   if(f.cidade)for(i=0;i<13;i++){var bx=i*80+rnd(-8,8),bh=rnd(150,440),bw=rnd(62,92);rect(bx,hz+60-bh,bw,bh,night?'#0e1326':'#47536e');for(var wy2=hz+80-bh;wy2<hz+30;wy2+=34)for(var wx=bx+10;wx<bx+bw-12;wx+=22)rect(wx,wy2,11,17,Math.random()<(night||sunset?.55:.15)?'#ffd86b':'#222b44')}
   if(f.floresta)for(i=0;i<46;i++){var tt=i/46;pine(rnd(0,W),hz+20+tt*300,.6+tt*1.1,f.neve?'#6f93a0':night?'#0f3a28':'#1f6b3a')}
   if(f.arvore){tree(150,860,1.5);tree(900,800,1.1)}
   if(f.casa){rect(380,720,260,180,'#c96f4a');poly([355,725,510,600,665,725],'#7d2f2a');rect(480,800,62,100,'#4a2b1c');[405,565].forEach(function(a){rect(a,760,54,54,night||sunset?'#ffd86b':'#bfe4ff')})}
   if(f.flores)for(i=0;i<110;i++){var fx=rnd(0,W),fy=rnd(760,1010),fc=['#ff5d73','#ffd23f','#c77dff','#fff'][i%4];rect(fx-1,fy,3,22,'#2c6b34');for(var k=0;k<5;k++)circ(fx+9*Math.cos(k*1.26),fy+9*Math.sin(k*1.26),7,fc);circ(fx,fy,5,'#f5a623')}
   if(f.barco){var by=water?740:800;poly([620,by,860,by,820,by+50,660,by+50],'#6b3b22');rect(736,by-190,8,190,'#4a2b1c');poly([748,by-185,748,by-20,860,by-20],'#fff');poly([730,by-165,730,by-20,650,by-20],'#f0e3d0')}
  }
  if(f.foguete){poly([740,300,775,360,775,500,705,500,705,360],'#e9edf5');circ(740,390,20,'#4fa8ff');poly([705,450,665,525,705,500],'#e34b4b');poly([775,450,815,525,775,500],'#e34b4b');poly([715,505,740,610,765,505],'#ffb02e')}
  if(f.balao)for(i=0;i<5;i++){var ba=rnd(120,900),bb=rnd(150,450);x.strokeStyle='#ddd';x.lineWidth=2;x.beginPath();x.moveTo(ba,bb+50);x.lineTo(ba+rnd(-20,20),bb+160);x.stroke();x.fillStyle='hsl('+i*70+',80%,58%)';x.beginPath();x.ellipse(ba,bb,38,50,0,0,7);x.fill()}
  if(f.passaros){x.strokeStyle=night?'#cdd':'#222';x.lineWidth=4;for(i=0;i<7;i++){var a2=rnd(150,880),b2=rnd(150,430),s=rnd(14,30);x.beginPath();x.moveTo(a2-s,b2);x.quadraticCurveTo(a2-s/2,b2-s*.7,a2,b2);x.quadraticCurveTo(a2+s/2,b2-s*.7,a2+s,b2);x.stroke()}}
  if(f.gato){var gc='#2b2b33';x.fillStyle=gc;x.beginPath();x.ellipse(250,850,90,110,0,0,7);x.fill();circ(250,710,70,gc);poly([190,680,198,600,240,645],gc);poly([310,680,302,600,260,645],gc);circ(225,705,12,'#ffd23f');circ(275,705,12,'#ffd23f');circ(225,705,4,'#000');circ(275,705,4,'#000');poly([242,730,258,730,250,742],'#ff8fa3');x.strokeStyle=gc;x.lineWidth=24;x.lineCap='round';x.beginPath();x.moveTo(320,920);x.quadraticCurveTo(430,900,400,780);x.stroke()}
  if(f.robo){var rc='#aab6c8';rect(440,640,150,160,rc);rect(455,540,120,90,rc);circ(488,582,16,'#35e0ff');circ(542,582,16,'#35e0ff');rect(512,505,6,35,rc);circ(515,500,12,'#ff5d5d');rect(395,655,35,120,'#8895a8');rect(600,655,35,120,'#8895a8');rect(460,805,40,100,'#8895a8');rect(535,805,40,100,'#8895a8');circ(515,710,34,'#35e0ff')}
  if(f.coracao){var hx=512,hy=460;x.fillStyle='#e8385a';x.beginPath();x.moveTo(hx,hy+190);x.bezierCurveTo(hx-330,hy-30,hx-170,hy-270,hx,hy-90);x.bezierCurveTo(hx+170,hy-270,hx+330,hy-30,hx,hy+190);x.fill()}
  if(f.neve)for(i=0;i<260;i++)circ(rnd(0,W),rnd(0,H),rnd(1.5,4.5),'rgba(255,255,255,.9)');
  if(f.chuva){x.strokeStyle='rgba(200,220,255,.6)';x.lineWidth=2;for(i=0;i<260;i++){var ra=rnd(0,W),rb=rnd(0,H);x.beginPath();x.moveTo(ra,rb);x.lineTo(ra-8,rb+28);x.stroke()}}
 }
 var note=P.unknown.length?' Não sei desenhar '+P.unknown.join(', ')+', então deixei de fora.':'';
 return Promise.resolve({url:c.toDataURL('image/png'),note:note})}
window.JarvisArt={draw:draw,plan:plan};
})();
