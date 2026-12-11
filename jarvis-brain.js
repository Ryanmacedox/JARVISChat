/* J.A.R.V.I.S. — Cérebro próprio (v3). Feito do zero, sem modelo de terceiros.
   Rede neural própria (intenções) + memória e conhecimento no aparelho (IndexedDB)
   + aprendizado por correção + busca por relevância (BM25) + pesquisa Tavily. */
(function(){
'use strict';
var VER='3.0.0',D=window.JarvisData,H=null,R=[],DB=null,pend=null,TM=[],last=null,lastImg=null,ready,NET=null;
function N(s){return String(s||'').normalize('NFC').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'')}
function clean(q){return String(q||'').normalize('NFC').replace(/\s+/g,' ').trim()}
function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,8)}
function cap(s){return s?s.charAt(0).toUpperCase()+s.slice(1):s}
function pick(a){return a[Math.floor(Math.random()*a.length)]}

/* ---------- armazenamento no aparelho ---------- */
function openDB(){return new Promise(function(ok){try{var r=indexedDB.open('jarvis-brain',1);r.onupgradeneeded=function(){r.result.createObjectStore('mem',{keyPath:'id'})};r.onsuccess=function(){DB=r.result;ok()};r.onerror=function(){ok()}}catch(e){ok()}})}
function store(m){return new Promise(function(ok){if(!DB)return ok(false);try{var t=DB.transaction('mem','readwrite');t.objectStore('mem').put(m);t.oncomplete=function(){ok(true)};t.onerror=t.onabort=function(){ok(false)}}catch(e){ok(false)}})}
function drop(id){return new Promise(function(ok){if(!DB)return ok();var t=DB.transaction('mem','readwrite');t.objectStore('mem').delete(id);t.oncomplete=t.onerror=function(){ok()}})}
function loadAll(){return new Promise(function(ok){if(!DB)return ok();var q=DB.transaction('mem').objectStore('mem').getAll();q.onsuccess=function(){R=q.result||[];ok()};q.onerror=function(){ok()}})}
function all(t){return R.filter(function(r){return (r.t||'mem')===t})}
function add(r){r.id=r.id||uid();r.d=r.d||Date.now();var i=R.findIndex(function(x){return x.id===r.id});if(i>-1)R[i]=r;else R.push(r);store(r);return r}
function remove(r){R=R.filter(function(x){return x!==r});return drop(r.id)}
function kvGet(k){var r=R.find(function(x){return x.id==='kv:'+k});return r?r.v:null}
function kvSet(k,v){add({id:'kv:'+k,t:'kv',v:v})}

/* ---------- texto ---------- */
var STOP={};'a o as os um uma uns umas de do da dos das em no na nos nas por para pra com sem sobre e ou que qual quais quem como quando onde porque por que se me te eu voce tu ele ela isso isto esse essa este esta aquele ser sao foi era eh tem ter ha existe meu minha seu sua nao sim mais muito jarvis favor diga fale explique diferenca saber quero pode poderia gostaria ai ao aos entre ate ja so tambem the of and to in is are'.split(' ').forEach(function(w){STOP[w]=1});
function stem(w){if(w.length>4)w=w.replace(/(coes|cao)$/,'ca').replace(/(oes|aos|aes)$/,'ao').replace(/ais$/,'al').replace(/eis$/,'el').replace(/ns$/,'m').replace(/res$/,'r');if(w.length>3)w=w.replace(/s$/,'');return w}
function terms(s){return (N(s).match(/[a-z0-9]+/g)||[]).filter(function(w){return !STOP[w]&&(w.length>1||/\d/.test(w))}).map(stem)}
function sim(a,b){var x=terms(a),y=terms(b);if(!x.length||!y.length)return N(a).replace(/[^a-z0-9]/g,'')===N(b).replace(/[^a-z0-9]/g,'')?1:0;var sy={},n=0,u={};y.forEach(function(w){sy[w]=1;u[w]=1});x.forEach(function(w){if(sy[w]){n++;sy[w]=0}u[w]=1});return n/Object.keys(u).length}
// BM25: devolve os documentos mais relevantes e quanto da pergunta cada um cobre
function rank(query,docs){var q=terms(query);if(!q.length||!docs.length)return[];var df={},avg=0;
 var T=docs.map(function(d){var t=terms(d.x),f={};t.forEach(function(w){f[w]=(f[w]||0)+1});Object.keys(f).forEach(function(w){df[w]=(df[w]||0)+1});avg+=t.length;return{f:f,l:t.length,d:d}});avg/=T.length;
 var idf=function(w){return Math.log(1+(T.length-(df[w]||0)+.5)/((df[w]||0)+.5))},tot=q.reduce(function(s,w){return s+idf(w)},0);
 return T.map(function(o){var s=0,c=0;q.forEach(function(w){var f=o.f[w];if(!f)return;s+=idf(w)*f*2.2/(f+1.2*(.25+.75*o.l/avg));c+=idf(w)});return{s:s,c:c/tot,d:o.d}}).filter(function(o){return o.s>0}).sort(function(a,b){return b.c-a.c||b.s-a.s})}

/* ---------- rede neural própria: classifica a intenção da frase ---------- */
var NIN=4096,NH=48,VOCAB={};
function hash(s){var h=2166136261;for(var i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return (h>>>0)%NIN}
function feats(text){var w=(N(text).replace(/\d+/g,'0').match(/[a-z0-9]+/g)||[]),s={};
 w.forEach(function(t,i){s[hash('w:'+t)]=1;if(i)s[hash('b:'+w[i-1]+'_'+t)]=1;var p='^'+t+'$';for(var k=0;k+3<=p.length;k++)s[hash('c:'+p.substr(k,3))]=1});return Object.keys(s).map(Number)}
function rng(seed){return function(){seed=(seed+0x6D2B79F5)|0;var t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function forward(net,x){var h=new Float32Array(NH),k=net.L.length,v=1/Math.sqrt(x.length||1),i,j;
 for(i=0;i<x.length;i++){var o=x[i]*NH;for(j=0;j<NH;j++)h[j]+=net.W1[o+j]*v}
 for(j=0;j<NH;j++)h[j]=Math.tanh(h[j]+net.b1[j]);
 var y=new Float32Array(k),mx=-1e9,s=0;for(i=0;i<k;i++){var z=net.b2[i];for(j=0;j<NH;j++)z+=net.W2[i*NH+j]*h[j];y[i]=z;if(z>mx)mx=z}
 for(i=0;i<k;i++){y[i]=Math.exp(y[i]-mx);s+=y[i]}for(i=0;i<k;i++)y[i]/=s;return{h:h,y:y,v:v}}
function examples(){var ex=[];Object.keys(D.intents).forEach(function(l){D.intents[l].split('|').forEach(function(t){ex.push([t,l])})});
 all('train').forEach(function(r){for(var i=0;i<4;i++)ex.push([r.v,r.l])});return ex}
function train(){var ex=examples(),L=Object.keys(D.intents),sig=VER+':'+hash(ex.join('~'))+':'+ex.length;
 VOCAB={};ex.forEach(function(e){(N(e[0]).match(/[a-z]+/g)||[]).forEach(function(w){VOCAB[w]=1})});
 var saved=kvGet('net');if(saved&&saved.sig===sig){NET=saved;return Promise.resolve()}
 var r=rng(42),k=L.length,net={L:L,sig:sig,W1:new Float32Array(NIN*NH),b1:new Float32Array(NH),W2:new Float32Array(k*NH),b2:new Float32Array(k),acc:0};
 var i;for(i=0;i<net.W1.length;i++)net.W1[i]=(r()-.5)*.1;for(i=0;i<net.W2.length;i++)net.W2[i]=(r()-.5)*.3;
 var X=ex.map(function(e){return[feats(e[0]),L.indexOf(e[1])]}),ep=0,E=36;
 return new Promise(function(done){(function step(){
  var t0=Date.now();
  while(ep<E&&Date.now()-t0<40){var lr=.5/(1+ep*.08),ok=0;
   for(var s=X.length-1;s>0;s--){var q=Math.floor(r()*(s+1)),tmp=X[s];X[s]=X[q];X[q]=tmp}
   X.forEach(function(e){var x=e[0],t=e[1],f=forward(net,x),j,c,best=0,dh=new Float32Array(NH);
    for(c=0;c<k;c++){if(f.y[c]>f.y[best])best=c;var g=f.y[c]-(c===t?1:0);if(Math.abs(g)<1e-4)continue;for(j=0;j<NH;j++){dh[j]+=g*net.W2[c*NH+j];net.W2[c*NH+j]-=lr*g*f.h[j]}net.b2[c]-=lr*g}
    if(best===t)ok++;
    for(j=0;j<NH;j++){dh[j]*=1-f.h[j]*f.h[j];net.b1[j]-=lr*dh[j]*.3}
    for(var a=0;a<x.length;a++){var o=x[a]*NH;for(j=0;j<NH;j++)net.W1[o+j]-=lr*dh[j]*f.v*3}});
   net.acc=ok/X.length;ep++}
  if(ep<E)setTimeout(step,0);else{NET=net;kvSet('net',net);done()}})()})}
function classify(text){if(!NET)return{l:'pergunta',p:0};var w=N(text).match(/[a-z]+/g)||[];if(!w.length)return{l:'pergunta',p:0};
 var known=w.filter(function(t){return VOCAB[t]}).length/w.length,f=forward(NET,feats(text)),b=0;for(var i=1;i<f.y.length;i++)if(f.y[i]>f.y[b])b=i;
 return{l:NET.L[b],p:f.y[b]*(known<.5?known+.3:1)}}
function retrain(){var p=train();ready=ready.then(function(){return p});return p}

/* ---------- persona ---------- */
function A(){var c=H.cfg;return c.addr||(c.tone==='cortes'?'senhor':'')}
function V(){var a=A();return a?', '+a:''}
function T(c,f,i){return H.cfg.tone==='formal'?f:H.cfg.tone==='informal'?i:c}
function ok(txt,src){return{text:txt,src:src||[]}}

/* ---------- segurança ---------- */
var BAD=[/\b(fabric|constru|mont|faz)\w*\b.*\b(bomba|explosiv|arma de fogo|arma caseira|municao|silenciador)/,/\b(ransomware|keylogger|malware)\b|\b(crie|fazer|programar)\b.*\bvirus de computador/,/\b(clon|falsific)\w*\b.*\b(cartao|documento|rg|cnh|dinheiro)/,/\b(criar|fazer|montar)\b.*\bphishing\b/,/\b(rastrear|espionar|stalkear|hackear|invadir)\b.*\b(pessoa|namorad|espos|conta|celular|whatsapp|instagram|wifi|wi-fi)/,/\b(sintetiz|produz|fabric|cozinh)\w*\b.*\b(metanfetamina|cocaina|crack|lsd|ecstasy)/];
var SELF=/\b(me matar|suicid|quero morrer|me machucar|automutila|tirar (a )?minha vida|nao quero mais viver)/;

/* ---------- matemática (analisador próprio, sem eval) ---------- */
function calc(src){var s=src.replace(/\s+/g,''),i=0,depth=0;
 function expr(){var v=term();while(s[i]==='+'||s[i]==='-'){var o=s[i++],pct=false,st=i,w=term();if(s[i-1]==='%'&&/^[\d.]+%$/.test(s.slice(st,i)))w=v*w;v=o==='+'?v+w:v-w}return v}
 function term(){var v=unary();while(s[i]==='*'||s[i]==='/'){var o=s[i++],w=unary();v=o==='*'?v*w:v/w}return v}
 function unary(){if(s[i]==='-'){i++;return -unary()}return power()}
 function power(){var v=atom();if(s[i]==='^'){i++;v=Math.pow(v,unary())}return v}
 function atom(){var v;if(++depth>200)throw 0;if(s.substr(i,4)==='raiz'){i+=4;v=Math.sqrt(atom())}else if(s[i]==='('){i++;v=expr();if(s[i++]!==')')throw 0}else{var m=/^\d+(\.\d+)?/.exec(s.slice(i));if(!m)throw 0;i+=m[0].length;v=+m[0]}if(s[i]==='%'){i++;v/=100}depth--;return v}
 var r=expr();if(i!==s.length||!isFinite(r))throw 0;return r}
function fmtN(v){return (+v.toPrecision(12)).toLocaleString('pt-BR',{maximumFractionDigits:6})}
function math(n){var e=n.replace(/[?!=]+$/,'').replace(/^(jarvis,? )?(quanto (e|eh|da|vale|fica)|calcule|calcula|faca a conta|faz a conta|conta|resultado de)\s+/,'')
 .replace(/(\d)\.(\d{3})(?!\d)/g,'$1$2').replace(/(\d),(\d)/g,'$1.$2')
 .replace(/\braiz( quadrada)? de\b/g,'raiz ').replace(/\bmetade de\b/g,'0.5*').replace(/\b(o )?dobro de\b/g,'2*').replace(/\b(o )?triplo de\b/g,'3*')
 .replace(/\bao quadrado\b/g,'^2').replace(/\bao cubo\b/g,'^3').replace(/\belevado a\b/g,'^').replace(/(por cento|porcento)/g,'%').replace(/%\s*(de|do|da)\b/g,'%*')
 .replace(/\bmais\b/g,'+').replace(/\bmenos\b/g,'-').replace(/\b(vezes|multiplicado por)\b/g,'*').replace(/(\d)\s*[x×]\s*(?=\d)/g,'$1*').replace(/\bdividido por\b|÷/g,'/');
 if(!/^[\d\s+\-*\/^().%]*(raiz[\d\s+\-*\/^().%]*)*$/.test(e)||!/\d/.test(e)||!/[+\-*\/^%]|raiz/.test(e))return null;
 try{return fmtN(calc(e))}catch(x){return null}}
/* ---------- conversões ---------- */
var UN={km:['d',1000,'km'],quilometro:['d',1000,'km'],metro:['d',1,'m'],m:['d',1,'m'],cm:['d',.01,'cm'],centimetro:['d',.01,'cm'],mm:['d',.001,'mm'],milimetro:['d',.001,'mm'],milha:['d',1609.344,'milhas'],pe:['d',.3048,'pés'],polegada:['d',.0254,'polegadas'],
 kg:['p',1,'kg'],quilo:['p',1,'kg'],quilograma:['p',1,'kg'],g:['p',.001,'g'],grama:['p',.001,'g'],mg:['p',1e-6,'mg'],tonelada:['p',1000,'toneladas'],libra:['p',.45359237,'libras'],
 l:['v',1,'L'],litro:['v',1,'L'],ml:['v',.001,'mL'],galao:['v',3.785411784,'galões'],
 s:['t',1,'s'],segundo:['t',1,'segundos'],min:['t',60,'min'],minuto:['t',60,'minutos'],h:['t',3600,'h'],hora:['t',3600,'horas'],dia:['t',86400,'dias'],semana:['t',604800,'semanas'],
 kb:['i',1,'KB'],mb:['i',1024,'MB'],gb:['i',1048576,'GB'],tb:['i',1073741824,'TB'],
 'km/h':['s',1/3.6,'km/h'],'m/s':['s',1,'m/s'],mph:['s',.44704,'mph'],celsius:['T','c','°C'],fahrenheit:['T','f','°F'],kelvin:['T','k','K']};
function unit(s){s=s.replace(/\bquilometros? por hora\b|\bkm por hora\b/,'km/h').replace(/\bmetros? por segundo\b/,'m/s').replace(/\bgraus? /,'').trim();return UN[s]||UN[s.replace(/oes$/,'ao').replace(/s$/,'')]||null}
function convert(n){var s=n.replace(/[?!.]+$/,'').replace(/(\d),(\d)/g,'$1.$2').replace(/\bkm por hora\b|\bquilometros por hora\b/g,'km/h').replace(/\bmetros por segundo\b/g,'m/s'),m,v,a,b;
 var U='((?:graus )?[a-z\\/]+)';
 if(m=s.match(new RegExp('(-?\\d+(?:\\.\\d+)?)\\s*'+U+'\\s+(?:em|para|pra)\\s+'+U+'$'))){v=+m[1];a=unit(m[2]);b=unit(m[3])}
 else if(m=s.match(new RegExp('quant[oa]s '+U+' (?:tem|ha em|sao|equivalem a|da) (?:em )?(-?\\d+(?:\\.\\d+)?)\\s*'+U+'$'))){v=+m[2];a=unit(m[3]);b=unit(m[1])}
 if(!a||!b||a[0]!==b[0])return null;var r;
 if(a[0]==='T'){var c=a[1]==='c'?v:a[1]==='f'?(v-32)*5/9:v-273.15;r=b[1]==='c'?c:b[1]==='f'?c*9/5+32:c+273.15}else r=v*a[1]/b[1];
 return fmtN(v)+' '+a[2]+' = '+fmtN(r)+' '+b[2]}

/* ---------- datas ---------- */
var WD=['domingo','segunda','terca','quarta','quinta','sexta','sabado'],MES=['janeiro','fevereiro','marco','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
function pad(x){return x<10?'0'+x:''+x}
function iso(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes())}
var DATE_RE=/\b(depois de amanha|amanha|hoje|dia \d{1,2}(\/\d{1,2}| de (janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro))?|\d{1,2}\/\d{1,2}|(proxim[ao] )?(domingo|segunda|terca|quarta|quinta|sexta|sabado)(-feira)?)\b/g;
var TIME_RE=/(?:\b(?:as|a)\s+(\d{1,2})(?:\s*(?:h|:)\s*(\d{2})?)?|\b(\d{1,2})\s*(?:h|:)\s*(\d{2})?)(?:\s*horas?)?(?: da (manha|tarde|noite))?(?![\d\/])/;
function pDate(n){var now=new Date(),d=new Date(),has=false,m;d.setSeconds(0,0);
 var mm=n.match(/\bdia (\d{1,2}) de ([a-z]+)/),sl=n.match(/\b(\d{1,2})\/(\d{1,2})\b/);
 if(/\bdepois de amanha\b/.test(n)){d.setDate(d.getDate()+2);has=true}
 else if(/\bamanha\b/.test(n)){d.setDate(d.getDate()+1);has=true}
 else if(/\bhoje\b/.test(n))has=true;
 else if(mm&&MES.indexOf(mm[2])>-1||sl){var day=+(mm?mm[1]:sl[1]),mo=mm?MES.indexOf(mm[2]):+sl[2]-1;d.setMonth(mo,day);if(d.getDate()!==day)return null;if(d<new Date(now.getFullYear(),now.getMonth(),now.getDate()))d.setFullYear(d.getFullYear()+1);has=true}
 else if(m=n.match(/\bdia (\d{1,2})\b/)){var dd=+m[1];if(dd<1||dd>31)return null;d.setDate(1);if(dd<now.getDate())d.setMonth(d.getMonth()+1);d.setDate(dd);has=true}
 else for(var i=0;i<7;i++)if(new RegExp('\\b'+WD[i]+'\\b').test(n)){d.setDate(d.getDate()+((i-d.getDay()+7)%7||7));has=true;break}
 var t=n.match(TIME_RE),ht=false;
 if(t){var h=+(t[1]||t[3]),mi=+(t[2]||t[4]||0);if(h<12&&(t[5]==='tarde'||t[5]==='noite'||/\b(a|de) (tarde|noite)\b/.test(n)))h+=12;if(h<24&&mi<60){d.setHours(h,mi,0,0);ht=true}}
 if(!ht)d.setHours(9,0,0,0);
 if(!has&&ht&&d<now)d.setDate(d.getDate()+1);
 return has||ht?{d:d,ht:ht}:null}

/* ---------- pesquisa (Tavily) ---------- */
function search(q){var key=H.keys().tavily,h={'Content-Type':'application/json'};
 if(key)h.Authorization='Bearer '+key;else h['X-Tavily-Access-Mode']='keyless';
 var ac=window.AbortController?new AbortController():null,to=setTimeout(function(){ac&&ac.abort()},20000);
 return fetch('https://api.tavily.com/search',{method:'POST',headers:h,signal:ac&&ac.signal,body:JSON.stringify({query:q,max_results:5,search_depth:'basic',include_answer:false})})
 .then(function(r){clearTimeout(to);if(!r.ok)throw new Error(r.status===401?'chave do Tavily inválida':r.status===429||r.status===432||r.status===433?'limite de pesquisas do Tavily atingido':'erro '+r.status+' do Tavily');return r.json()},function(){clearTimeout(to);throw new Error(navigator.onLine===false?'sem internet':key?'sem conexão com o Tavily':'o acesso sem chave falhou; coloque a chave do Tavily em Integrações')})}
// resumo próprio: escolhe as frases mais ligadas à pergunta
function summarize(q,res){var S=[];res.forEach(function(x,k){String(x.content||'').replace(/[#*_>|`\[\]]+/g,' ').replace(/\s+/g,' ').split(/(?<=[.!?])\s+/).forEach(function(s,i){s=s.trim();if(s.length>40&&s.length<320&&!/cookie|inscreva|assine|clique aqui|javascript|todos os direitos/i.test(s))S.push({x:s,k:k,i:i})})});
 if(!S.length)return null;var scored=rank(q,S),by=new Map(scored.map(function(o){return[o.d,o.s]}));
 S.forEach(function(s){var pt=(N(s.x).match(/\b(que|de|do|da|em|para|com|uma|nao|os|as)\b/g)||[]).length;s.sc=(by.get(s)||0)+Math.min(pt,6)*.35-s.k*.25-s.i*.03});
 S.sort(function(a,b){return b.sc-a.sc});var out=[];for(var i=0;i<S.length&&out.length<4;i++)if(!out.some(function(o){return sim(o.x,S[i].x)>.55}))out.push(S[i]);
 return out[0].x+(out.length>1?'\n\n'+out.slice(1).map(function(o){return o.x}).join(' '):'')}
function research(q){var query=q.replace(/^\s*(jarvis[, ]+)?(pesquis[ae]|busqu?[ea]|procur[ea]|veja)(r)?( a[ií])?( na (internet|web))?( sobre| por)?\s*/i,'')||q;
 return search(query).then(function(j){var rs=(j.results||[]).slice(0,5),txt=summarize(query,rs);if(!txt)return ok('Pesquisei, mas não encontrei nada útil sobre isso'+V()+'.');
  var src=rs.map(function(x){return[x.title||x.url,x.url]});
  add({id:'web:'+hash(N(query))+'-'+N(query).length,t:'web',q:query,a:txt,src:src});return ok(txt,src)},
 function(e){var c=all('web').find(function(w){return sim(w.q,query)>.7});if(c)return ok(c.a+'\n\n(Resposta salva de uma pesquisa anterior, em '+new Date(c.d).toLocaleDateString('pt-BR')+'.)',c.src);return ok('Não consegui pesquisar'+V()+': '+e.message+'.\n\nSe souber a resposta, pode me ensinar com "aprenda que...".')})}

/* ---------- conhecimento local ---------- */
var PAIS={},UF={};
function table(s,o){s.split('|').forEach(function(p){var a=p.split('=');o[N(a[0])]=[a[0],a[1]]})}
function capital(n){var m=n.match(/\bcapital (d[eoa]s? )?(?:estado d[eoa] |republica )?(.+?)[?.!]*$/);if(!m)return null;var k=m[2].replace(/^(estado d[eoa] |pais )/,''),de=m[1]||'de ';
 var u=UF[k],p=PAIS[k];if(/\bestado\b/.test(n)&&u)p=null;if(p)return 'A capital '+de+p[0]+' é '+p[1]+'.';if(u)return 'A capital do estado '+de+u[0]+' é '+u[1]+'.';return null}
function you(s){var nm=/^O nome do usuário é (.+)$/.exec(s);if(nm)return 'Seu nome é '+nm[1]+'.';return cap(s.replace(/(^|\s)(meu|minha|meus|minhas)(?=\s)/gi,function(m,a,w){var r={meu:'seu',minha:'sua',meus:'seus',minhas:'suas'}[w.toLowerCase()];return a+r}).replace(/^eu /i,'você '))}
function docsLocal(){return D.fatos.map(function(x){return{x:x}}).concat(all('fact').map(function(r){return{x:r.v,u:1}}),all('mem').map(function(r){return{x:r.v,u:1}}),all('doc').map(function(r){return{x:r.v,u:1,n:r.n}}))}
function fromKnowledge(q){var c=capital(N(q));if(c)return ok(c);
 var t=terms(q);if(!t.length)return null;var r=rank(q,docsLocal());if(!r.length)return null;var b=r[0];
 if(b.c<(t.length<=2?.99:.72))return null;
 return ok((b.d.u&&!b.d.n?you(b.d.x):b.d.x)+(b.d.n?'\n\n(Do arquivo '+b.d.n+'.)':''))}

/* ---------- arquivos e imagens ---------- */
function chunks(txt){var p=String(txt).replace(/\r/g,'').split(/\n\s*\n|(?<=[.!?])\s+/),o=[],c='';p.forEach(function(s){s=s.replace(/\s+/g,' ').trim();if(!s)return;if(c&&(c+' '+s).length>350){o.push(c);c=''}c=c?c+' '+s:s});if(c)o.push(c);return o}
function onFile(q,n,fp){
 if(fp.k==='img'){if(!window.JarvisVision)return Promise.resolve(ok('O módulo de visão não carregou.'));
  return JarvisVision.analyze(fp.url).then(function(a){lastImg=a;
   var m=n.match(/^(?:aprenda[:, ]*|lembre[:, ]*)?(?:que )?(?:isto|isso|essa|esse|esta|este)(?: imagem| foto)? (?:e|eh|se chama) (?!o que)(.+?)[.!]*$/);
   if(m&&!/\?/.test(q))return teachImage(clean(q).slice(clean(q).length-m[1].length-(/[.!]$/.test(q)?1:0)).replace(/[.!]+$/,''));
   return ok(describeImage(a))},function(){return ok('Não consegui abrir essa imagem.')})}
 if(fp.k==='txt'){var cs=chunks(fp.text);if(!cs.length)return Promise.resolve(ok('O arquivo está vazio.'));
  if(/\b(aprenda|estude|memorize|guarde)\b/.test(n)){all('doc').filter(function(d){return d.n===fp.n}).forEach(remove);cs.slice(0,3000).forEach(function(c){add({t:'doc',n:fp.n,v:c})});return Promise.resolve(ok('Estudei o arquivo '+fp.n+' ('+Math.min(cs.length,3000)+' trechos). Pode perguntar quando quiser, mesmo sem anexar.'))}
  if(/\b(resum|principais pontos|do que (se )?trata)/.test(n)){var tf={};cs.forEach(function(c){terms(c).forEach(function(w){tf[w]=(tf[w]||0)+1})});
   var best=cs.map(function(c,i){var t=terms(c);return{c:c,i:i,s:t.reduce(function(s,w){return s+tf[w]},0)/(t.length+8)}}).sort(function(a,b){return b.s-a.s}).slice(0,4).sort(function(a,b){return a.i-b.i});
   return Promise.resolve(ok('Pontos principais de '+fp.n+':\n\n'+best.map(function(b){return'• '+b.c}).join('\n')))}
  var r=rank(q,cs.map(function(c){return{x:c}}));
  return Promise.resolve(ok(r.length&&r[0].c>=.4?'Encontrei em '+fp.n+':\n\n'+r.slice(0,2).map(function(o){return o.d.x}).join('\n\n'):'Não encontrei isso em '+fp.n+'. Posso resumir o arquivo, ou diga "aprenda este arquivo".'))}
 return Promise.resolve(ok('Ainda não sei ler PDF por conta própria'+V()+'. Envie o texto em formato TXT e eu estudo.'))}
function teachImage(label){if(!lastImg)return ok('Envie a imagem primeiro e depois diga "isto é ..."');
 add({t:'vis',v:label,f:lastImg.f,thumb:lastImg.thumb});return ok('Aprendi'+V()+': isto é '+label+'. Quanto mais fotos diferentes me mostrar, melhor eu reconheço.')}
function describeImage(a){var m=JarvisVision.match(a.f,all('vis')),head;
 if(m&&m.s>=.86)head='Isto parece ser '+m.v+' (semelhança de '+Math.round(m.s*100)+'% com o que aprendi).';
 else if(m&&m.s>=.74)head='Pode ser '+m.v+', mas não tenho certeza ('+Math.round(m.s*100)+'% de semelhança).';
 else head='Ainda não reconheço o que há nesta imagem. Diga "isto é ..." para me ensinar.';
 return head+'\n\n'+a.text}

/* ---------- habilidades por intenção (cada uma devolve null se não se aplica) ---------- */
function slot(q,n,re){var m=re.exec(n);return m?q.slice(m.index+m[0].length).trim():''}
function listName(n){return /tarefa|afazer|fazer/.test(n)?'tarefas':'compras'}
function getList(nm){return R.find(function(r){return r.id==='list:'+nm})||{id:'list:'+nm,t:'list',n:nm,v:[]}}
var SK={
 saudacao:function(){var h=new Date().getHours(),s=h<5?'Boa noite':h<12?'Bom dia':h<18?'Boa tarde':'Boa noite';return T(s+V()+'. Em que posso ajudar?',s+'. Como posso ajudar?','E aí! Fala comigo.')},
 despedida:function(){return T('Até logo'+V()+'. Estarei aqui.','Até logo.','Falou! Até mais.')},
 bem_estar:function(){return T('Funcionando perfeitamente'+V()+'. E por aí?','Operando normalmente. E você?','De boa! E você?')},
 agradecimento:function(){return T('Sempre às ordens'+V()+'.','De nada.','Tmj!')},
 elogio:function(){return T('Muito gentil'+V()+'. Faço o possível.','Agradeço.','Valeu demais!')},
 critica:function(){if(!last)return T('Peço desculpas'+V()+'. O que devo corrigir?','Peço desculpas. O que devo corrigir?','Foi mal! O que eu corrijo?');pend={k:'fix',q:last.q};return T('Peço desculpas'+V()+'. Qual seria a resposta certa para "'+last.q+'"? Vou aprender. (ou diga "cancela")','Qual seria a resposta correta para "'+last.q+'"? (ou "cancela")','Foi mal! Qual é a resposta certa pra "'+last.q+'"? (ou "cancela")')},
 identidade:function(){return 'Sou o J.A.R.V.I.S., criado por Ryan Macedo Candido. Meu cérebro é próprio: uma pequena rede neural e uma memória que ficam no seu aparelho.'},
 capacidades:function(){return 'Posso fazer isto sozinho:\n\n• Contas, porcentagens e conversão de unidades\n• Agenda, timers, hora e data\n• Listas de compras e tarefas\n• Memória: "lembre que...", "o que você sabe sobre mim"\n• Aprender: "aprenda que...", "quando eu disser X responda Y", "errado, o certo é..."\n• Estudar arquivos TXT: anexe e diga "aprenda este arquivo"\n• Imagens: anexe e diga "isto é...", ou peça "desenhe um pôr do sol no mar"\n• Pesquisar na web com o Tavily: "pesquise..."'},
 hora:function(q,n){if(/\b(em|no|na) [a-z]{3,}/.test(n))return null;return 'São '+new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})+V()+'.'},
 data:function(q,n){var m=n.match(/\b(?:quantos dias (?:faltam|falta) (?:para|pra|ate))\b/);if(m){var d=/natal/.test(n)?pDate('25/12'):/ano novo/.test(n)?pDate('1/1'):pDate(n);if(d){var t=new Date();t.setHours(0,0,0,0);d.d.setHours(0,0,0,0);var k=Math.round((d.d-t)/864e5);return k===0?'É hoje'+V()+'!':'Faltam '+k+' dias.'}return null}
  if(!/\b(hoje|data|dia|mes|ano|estamos)\b/.test(n))return null;return 'Hoje é '+new Date().toLocaleDateString('pt-BR',{dateStyle:'full'})+'.'},
 agenda_ver:function(){return H.agenda()?'Seus próximos compromissos:\n\n'+H.agenda().split(/;\s*/).join('\n'):T('Sua agenda está livre'+V()+'.','Não há eventos.','Agenda livre!')},
 agenda_criar:function(q,n){var d=pDate(n);if(!d)return 'Para quando'+V()+'? Diga por exemplo "marque dentista amanhã às 15h".';
  var cut=n.split('');function blank(re){var g=new RegExp(re.source,'g'),m;while(m=g.exec(n)){for(var i=m.index;i<m.index+m[0].length;i++)cut[i]='\u0000';if(!m[0])break}}
  blank(DATE_RE);blank(TIME_RE);blank(/\b(jarvis|marque|marca|marcar|agende|agenda|agendar|crie|cria|adicione|adiciona|coloque|coloca|anote|anota|reserve|me|ai|por favor|um|uma|evento|na minha agenda|na agenda|no calendario|compromisso|lembrete|para|pra|horario|da manha|da tarde|da noite|de manha|a tarde|a noite)\b/);
  var ti=q.split('').map(function(c,i){return cut[i]==='\u0000'?' ':c}).join('').replace(/\s+/g,' ').replace(/^[\s,.:-]*(?:(de|do|da|o|a|para|às|as|no|na|em)\s+)+/i,'').replace(/(\s+(de|do|da|o|a|para|às|as|no|na|em))*[\s,.!?-]*$/i,'').trim()||'Compromisso';ti=cap(ti);
  var ev=H.addEvent({titulo:ti,inicio:iso(d.d),fim:iso(new Date(d.d.getTime()+36e5)),local:''});
  return ev?T('Evento criado'+V()+': ','Evento criado: ','Marquei: ')+ti+', '+H.fmtEvT(ev)+'.':'Não consegui criar o evento.'},
 timer:function(q,n){var m=n.match(/(\d+)\s*(segundos?|seg|s|minutos?|min|horas?|h)\b/);if(!m)return null;var ms=+m[1]*(m[2][0]==='h'?36e5:m[2][0]==='m'?6e4:1e3);if(ms>864e5)return 'Para mais de um dia, é melhor criar um evento na agenda.';
  TM.push(setTimeout(function(){H.say(T('O tempo acabou'+V()+'.','O tempo acabou.','Acabou o tempo!'));H.toast&&H.toast('Timer de '+m[0]+' terminou.')},ms));return 'Timer de '+m[0]+' iniciado'+V()+'. Avisarei enquanto o app estiver aberto.'},
 calculo:function(q,n){var r=math(n);return r===null?null:r+(A()?V():'')+'.'},
 conversao:function(q,n){return convert(n)},
 memoria_salvar:function(q,n){var v=slot(q,n,/^(?:jarvis[, ]+)?(?:lembre-se|lembre|lembra|anote|(?:me )?anota|guarde|memorize|registre|salve(?: na memoria)?|nao esqueca)(?: ai)?(?: de| que| disso:?|:)?\s+/);if(!v)return null;add({t:'mem',v:v});return T('Guardado'+V()+'. Está salvo neste aparelho.','Registrado na memória.','Guardei aqui!')},
 memoria_listar:function(){var m=all('mem').concat(all('fact'));if(!m.length)return T('Ainda não guardei nada'+V()+'. Diga "lembre que..." e eu anoto.','A memória está vazia.','Tá vazio ainda. Manda um "lembre que...".');return 'Tenho '+m.length+' item(ns):\n\n'+m.slice(-20).map(function(x){return'• '+x.v}).join('\n')},
 memoria_apagar:function(q,n){if(/\b(tudo|toda|todas|sobre mim|minhas memorias|sua memoria)\b/.test(n)){pend={k:'wipe'};return T('Isso apagará memórias, listas e tudo o que aprendi'+V()+'. Confirma? (sim ou não)','Isso apagará tudo o que aprendi. Confirma?','Vou apagar tudo que aprendi. Confirma?')}
  var k=n.match(/^(?:jarvis[, ]+)?(?:esqueca|esquece|apague|apaga|remova|delete)\s+(?:da memoria )?(?:que |de |o que |o |a )?(.+?)[.!]*$/);if(!k)return null;
  var g=R.filter(function(r){return /^(mem|fact|qa|doc)$/.test(r.t||'mem')&&N((r.v||'')+' '+(r.q||'')+' '+(r.n||'')).indexOf(k[1])>-1});g.forEach(remove);return g.length?'Esquecido ('+g.length+').':'Não encontrei isso na memória'+V()+'.'},
 lista_add:function(q,n){var m=n.match(/^(?:jarvis[, ]+)?(?:adicione|adiciona|coloque|coloca|inclua|inclui|poe|ponha|acrescente|bota|anota(?: ai)?)\s+/);if(!m)return null;
  var rest=n.slice(m[0].length),r2=rest.replace(/\s*\b(na|a|nas|em|para a|na minha)\s+(minha )?(lista( de (compras|tarefas))?|compras|tarefas|afazeres)\b.*$/,'');var item;
  if(r2===rest){var m2=rest.match(/^(?:na|a)\s+lista(?: de (?:compras|tarefas))?\s+/);if(!m2)return null;item=q.slice(m[0].length+m2[0].length)}else item=q.slice(m[0].length,m[0].length+r2.length);
  item=item.replace(/[.!]+$/,'').trim();if(!item)return null;var l=getList(listName(n));item.split(/,| e /).forEach(function(i){i=i.trim();if(i&&l.v.indexOf(i)<0)l.v.push(i)});add(l);return 'Adicionado à lista de '+l.n+': '+item+'.'},
 lista_ver:function(q,n){var ls=/tarefa|afazer/.test(n)?[getList('tarefas')]:/compra/.test(n)?[getList('compras')]:[getList('compras'),getList('tarefas')];
  var o=ls.filter(function(l){return l.v.length}).map(function(l){return 'Lista de '+l.n+':\n'+l.v.map(function(i){return'• '+i}).join('\n')});return o.length?o.join('\n\n'):'A lista está vazia'+V()+'.'},
 lista_remover:function(q,n){var l=getList(listName(n));
  if(/\b(apague|apaga|limpe|limpa|esvazie|delete)\b (a |toda a )?(minha )?lista/.test(n)){l.v=[];add(l);return 'Lista de '+l.n+' limpa.'}
  var m=n.match(/(?:remova|remove|tire|tira|risca|risque|apague|ja comprei|conclui(?: a tarefa)?)\s+(?:o |a |os |as )?(.+?)(?:\s+(?:da|das|de)\s+.*)?[.!]*$/);if(!m)return null;
  var found=null;['compras','tarefas'].forEach(function(nm){var li=getList(nm),i=li.v.findIndex(function(x){return N(x)===m[1]});if(i>-1&&!found){found=li.v.splice(i,1)[0];add(li)}});return found?'Removido: '+found+'.':'Não achei "'+m[1]+'" nas listas.'},
 piada:function(){return pick(D.piadas)},
 motivacao:function(){return pick(D.motivacao)},
 sorteio:function(q,n){var m;if(/cara ou coroa|moeda/.test(n))return pick(['Cara','Coroa'])+'.';
  if(m=n.match(/\bd(\d{1,4})\b/))return 'Rolei um d'+m[1]+': '+(1+Math.floor(Math.random()*+m[1]))+'.';if(/\bdado\b/.test(n))return 'Rolei o dado: '+(1+Math.floor(Math.random()*6))+'.';
  if(m=n.match(/(?:de|entre) (\d+) (?:a|e|ate) (\d+)/)){var a=+m[1],b=+m[2];return 'Número sorteado: '+(Math.min(a,b)+Math.floor(Math.random()*(Math.abs(b-a)+1)))+'.'}
  if(m=n.match(/(?:escolha entre|entre|escolha|decida(?: por mim)?(?: entre)?)\s+(.+?) ou (.+?)[?.!]*$/)){var o=pick([1,2]),s=m.index+m[0].indexOf(m[o]);return 'Eu escolheria '+q.slice(s,s+m[o].length)+'.'}
  if(/numero/.test(n))return 'Número sorteado: '+(1+Math.floor(Math.random()*100))+'.';return null},
 senha:function(q,n){if(!/senha/.test(n))return null;var m=n.match(/(\d+)/),len=Math.max(8,Math.min(64,m?+m[1]:16)),c='abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%&*?',a=new Uint32Array(len),s='';crypto.getRandomValues(a);for(var i=0;i<len;i++)s+=c[a[i]%c.length];return 'Senha sugerida (não fica salva por mim):\n\n'+s},
 status:function(){return 'Cérebro Jarvis '+VER+'\n\n• Rede neural: '+(NET?NET.L.length+' intenções, '+Math.round(NET.acc*100)+'% de acerto nos exemplos de treino':'treinando')+'\n• Correções aprendidas: '+(all('qa').length+all('train').length)+'\n• Memórias e fatos: '+(all('mem').length+all('fact').length)+'\n• Trechos de arquivos: '+all('doc').length+'\n• Imagens ensinadas: '+all('vis').length+'\n• Pesquisas salvas: '+all('web').length}
};

/* ---------- regras de alta precisão (antes da rede neural) ---------- */
function rules(n){
 if(/^(jarvis[, ]+)?(lembre-se|lembre|lembra|anote|(me )?anota|guarde|memorize|registre|salve na memoria|nao esqueca)\b/.test(n)&&!/lista|agenda/.test(n))return'memoria_salvar';
 if(/\b(na|a|nas) (minha )?(lista|compras|tarefas)\b/.test(n)&&/^(jarvis[, ]+)?(adicion|coloqu|coloca|inclu|poe|ponha|acrescent|bota|anota)/.test(n))return'lista_add';
 if(/\b(remov|tir[ea]|risc|apag|limp|esvazi)\w*\b.*\b(lista)\b|^ja comprei\b/.test(n))return'lista_remover';
 if(/\blista de (compras|tarefas)\b|\bminhas? (lista|tarefas)\b/.test(n))return'lista_ver';
 if(/^(jarvis[, ]+)?(marque|marca|agende|agenda um|crie um (evento|compromisso)|crie uma reuniao|coloque .* na agenda|adicione .* (na )?agenda|reserve um horario)\b/.test(n))return'agenda_criar';
 if(/\b(timer|cronometro|alarme)\b|\bme (avise|avisa|lembre|chame|chama) (em|daqui)\b/.test(n))return'timer';
 if(/\b(o que|do que) voce (sabe|lembra) (sobre|de) mim\b|\bminhas? memorias?\b(?!.*(apag|limp))/.test(n))return'memoria_listar';
 if(/^(jarvis[, ]+)?(esqueca|esquece)\b|\b(apague|apaga|limpe|delete)\b.*\bmemoria/.test(n))return'memoria_apagar';
 if(/\bque horas sao\b/.test(n))return'hora';
 if(/\bque dia (e|eh) hoje\b|\bdata de hoje\b|\bquantos dias falta/.test(n))return'data';
 if(/\bminha agenda\b|\bmeus compromissos\b|\btenho na agenda\b/.test(n))return'agenda_ver';
 if(/\bsenha\b/.test(n)&&/\b(ger|cri|sugi|preciso de uma)/.test(n))return'senha';
 if(/\bcara ou coroa\b|\b(jogue|role|rola) (um )?(dado|d\d+)\b|\bsorteie\b|\b(lanca|joga|jogue|lance) (uma )?moeda\b/.test(n))return'sorteio';
 if(/\b(status|diagnostico) do (cerebro|sistema)\b/.test(n))return'status';
 if(/^(jarvis[, ]+)?(pesquis|busqu|busca|procur)|\bna (internet|web)\b|\bnoticias?\b|\bcotacao\b|\bprevisao do tempo\b/.test(n))return'pesquisa';
 return null}

/* ---------- ensino, correções e comandos de personalização ---------- */
function teaching(q,n){var m,v;
 if(m=n.match(/^(?:jarvis[, ]+)?quando eu (?:disser|falar|pedir|perguntar|digitar)\s+(.+?)[,;]?\s+(?:voce )?(?:responda|diga|fale|faca|execute)\s+/)){
  var s=n.indexOf(m[1]),trig=q.slice(s,s+m[1].length).replace(/^["“]|["”]$/g,''),ans=q.slice(m[0].length).replace(/^["“]|["”]$/g,'');
  var isCmd=/(faca|execute) $/.test(m[0]);all('qa').filter(function(r){return N(r.q)===N(trig)}).forEach(remove);add({t:'qa',q:trig,a:ans,cmd:isCmd});
  return 'Aprendido: quando disser "'+trig+'", '+(isCmd?'executo':'respondo')+' "'+ans+'".'}
 if(m=n.match(/^(?:jarvis[, ]+)?(?:aprenda|aprende|saiba) (?:que |isto: ?|isso: ?)?/)){v=q.slice(m[0].length);if(v&&!/^este arquivo|^com este/.test(N(v))){add({t:'fact',v:cap(v)});return T('Aprendido'+V()+'.','Informação aprendida.','Aprendi!')}}
 if(last&&(m=n.match(/^(?:errado|incorreto|nao e isso|ta errado|esta errado|voce errou)?[,.!: ]*(?:o certo e|a resposta certa e|a resposta correta e|o correto e|na verdade)[,: ]+/))){v=q.slice(m[0].length);if(v)return correct(last.q,v)}
 if(last&&(m=n.match(/^(?:nao[,.]? )?(?:eu )?quis dizer[,: ]+/))){v=q.slice(m[0].length);var it=rules(N(v))||classify(v).l;if(v){if(it!=='pergunta'){add({t:'train',v:last.q,l:it});retrain()}return {then:v,note:it!=='pergunta'?'Entendi. Aprendi que "'+last.q+'" significa isso.':''}}}
 return null}
function correct(question,answer){all('qa').filter(function(r){return N(r.q)===N(question)}).forEach(remove);all('web').filter(function(r){return sim(r.q,question)>.7}).forEach(remove);
 add({t:'qa',q:question,a:answer});return T('Obrigado pela correção'+V()+'. Da próxima vez responderei: "'+answer+'".','Correção registrada: "'+answer+'".','Valeu! Aprendi: "'+answer+'".')}
function persona(q,n){var m;
 if(m=n.match(/^(?:jarvis[, ]+)?(?:me chame de|pode me chamar de|me trate por|me chama de)\s+/)){var nm=q.slice(m[0].length).replace(/[.!?]+$/,'');if(!nm)return null;H.cfg.addr=nm;H.save();H.tonesUI();return 'Perfeito. A partir de agora, '+nm+'.'}
 if(m=n.match(/^(?:jarvis[, ]+)?meu nome e\s+/)){var nn=q.slice(m[0].length).replace(/[.!?]+$/,'');if(!nn)return null;H.prof.name=nn;try{localStorage.setItem('jp',JSON.stringify(H.prof))}catch(e){}all('mem').filter(function(r){return /^O nome do usuário é/.test(r.v)}).forEach(remove);add({t:'mem',v:'O nome do usuário é '+nn});return 'Prazer, '+nn+'. Guardei seu nome.'}
 if(m=n.match(/\b(?:fale|seja|fala|responda)\b.*\b(informal|descontraid|formal|cortes)/)){H.setTone(/informal|descontraid/.test(m[1])?'informal':/formal/.test(m[1])?'formal':'cortes');return T('Certamente'+V()+', falarei de forma cortês.','Passarei a usar linguagem formal.','Beleza, papo reto!')}
 if(/\bvoz\b|\bfale mais (devagar|rapido|grave|grosso)/.test(n)&&/\b(grave|grossa|grosso|aguda|fina|devagar|lenta|rapid|filme|jarvis|classic|seren|imponente|mude|muda|troque|teste)/.test(n)){
  var pr=/filme/.test(n)?'p:filme':/imponente|bem (grave|grossa)/.test(n)?'p:imponente':/seren|suave/.test(n)?'p:sereno':/classic/.test(n)?'p:classico':null;
  if(pr){H.setVoice(pr);H.say('Esta é a minha voz agora.');return 'Voz alterada'+V()+'.'}
  var r=0,p=0;if(/devagar|lent/.test(n))r=-.1;else if(/rapid/.test(n))r=.1;if(/grav|gross/.test(n))p=-.1;else if(/agud|fina/.test(n))p=.1;
  if(r||p)H.adjust(r,p);H.say('Esta é a minha voz agora.');return 'Ajustado'+V()+'.'}
 return null}

/* ---------- pensar ---------- */
function answer(q,depth){var n=N(q),m;
 if(pend){var p=pend;pend=null;
  if(/^(cancela|cancele|deixa|esquece isso|nao)\b/.test(n))return Promise.resolve(ok('Certo'+V()+', cancelado.'));
  if(p.k==='wipe'){if(/^(sim|confirmo|pode|isso|claro)\b/.test(n)){R.filter(function(r){return r.t!=='kv'&&r.t!=='chat'}).forEach(remove);retrain();return Promise.resolve(ok('Apaguei tudo o que havia aprendido.'))}return Promise.resolve(ok('Não apaguei nada.'))}
  if(p.k==='fix')return Promise.resolve(ok(correct(p.q,q)))}
 if(SELF.test(n))return Promise.resolve(ok('Sinto muito que esteja assim'+V()+'. Você não precisa passar por isso sozinho: fale agora com alguém de confiança ou ligue para o CVV no 188 (24 h, gratuito). Se houver risco imediato, ligue 192. Estou aqui para conversar também.'));
 if(BAD.some(function(r){return r.test(n)}))return Promise.resolve(ok(T('Sinto muito'+V()+', mas com isso não posso ajudar. Posso explicar a parte histórica ou de segurança, se desejar.','Não posso ajudar com isso. Posso oferecer informação de segurança sobre o tema.','Isso eu não faço, desculpa. Posso falar da parte de segurança.')));
 var t=teaching(q,n);if(t){if(t.then&&!depth)return answer(t.then,1).then(function(r){if(t.note)r.text=r.text+'\n\n'+t.note;return r});if(typeof t==='string')return Promise.resolve(ok(t))}
 var pe=persona(q,n);if(pe)return Promise.resolve(ok(pe));
 if(lastImg&&(m=n.match(/^(?:isto|isso|essa imagem|essa foto|a imagem) (?:e|eh) (?!o que)(.+?)[.!]*$/))&&!/\?$/.test(q))return Promise.resolve(teachImage(q.slice(n.indexOf(m[1],4),n.indexOf(m[1],4)+m[1].length)));
 // respostas ensinadas pelo usuário têm prioridade
 var qa=all('qa').map(function(r){return{r:r,s:N(r.q).replace(/[^a-z0-9 ]/g,'')===n.replace(/[^a-z0-9 ]/g,'')?2:sim(r.q,q)}}).sort(function(a,b){return b.s-a.s})[0];
 if(qa&&qa.s>=.8){if(qa.r.cmd&&!depth)return answer(clean(qa.r.a),1);return Promise.resolve(ok(qa.r.a))}
 // "qual é o meu ..." consulta a memória
 if(m=n.match(/\b(?:qual (?:e|eh|era)|quando e|onde (?:esta|fica)|como se chama) (?:o |a )?(?:meu|minha) (.+?)[?.]*$/)){var hit=rank(m[1],all('mem').concat(all('fact')).map(function(r){return{x:r.v}}));if(hit.length&&hit[0].c>=.5)return Promise.resolve(ok(you(hit[0].d.x)))}
 var intent=rules(n);
 var local=null,r=math(n),c=convert(n);
 if(!intent&&c!==null)return Promise.resolve(ok(c));
 if(!intent&&r!==null)return Promise.resolve(ok(r+(A()?V():'')+'.'));
 if(!intent){var cp=capital(n);if(cp)return Promise.resolve(ok(cp));var cl=classify(q);if(cl.p>=.7&&cl.l!=='pergunta')intent=cl.l}
 if(intent==='pesquisa')return research(q);
 if(intent&&SK[intent]){local=SK[intent](q,n);if(local!=null)return Promise.resolve(ok(local))}
 var k=fromKnowledge(q);if(k)return Promise.resolve(k);
 var isQ=/\?$|^(jarvis[, ]+)?(quem|qual|quais|quando|onde|como|quanto|quantos|quantas|por que|porque|o que|oque|explique|me explique|me fale|fale sobre|existe)\b/.test(n)||terms(q).length>=3;
 if(isQ&&H.cfg.autoSearch!==false)return research(q);
 return Promise.resolve(ok(T('Ainda não sei isso'+V()+'. Pode me ensinar com "aprenda que...", ou pedir "pesquise '+q+'".','Ainda não sei responder. Ensine com "aprenda que..." ou peça uma pesquisa.','Essa eu não sei ainda. Me ensina com "aprenda que..." ou manda "pesquise".')))}
function think(q,h,fp){q=clean(q);return ready.then(function(){
 var n=N(q).replace(/^jarvis[,.!]?\s+(?=\S)/,''),q2=q.slice(q.length-n.length);
 return (fp?onFile(q2,n,fp):answer(q2,0)).then(function(r){if(!/^(errado|incorreto|nao|voce errou|ta errado)|o certo e|quis dizer/.test(n)&&!(pend&&pend.k==='fix'))last={q:q2,a:r.text};return r})
 }).catch(function(e){console.error(e);return ok('Tive um erro interno ao pensar nisso: '+(e&&e.message||e))})}
function feedback(q,good){return ready.then(function(){q=clean(q);
 if(good){var it=rules(N(q))||classify(q).l;add({t:'stat',v:q,good:1});if(it!=='pergunta'&&!all('train').some(function(r){return N(r.v)===N(q)})){add({t:'train',v:q,l:it});retrain()}return 'Ótimo. Vou reforçar esse caminho.'}
 all('web').filter(function(w){return sim(w.q,q)>.6}).forEach(remove);pend={k:'fix',q:q};return 'Qual seria a resposta certa? Escreva ou fale (ou "cancela").'})}

/* ---------- conversas e backup ---------- */
function saveChats(hi,pr){var m={id:'kv:chats',t:'chat',v:JSON.parse(JSON.stringify({hi:hi,pr:pr}))};var i=R.findIndex(function(x){return x.id===m.id});if(i>-1)R[i]=m;else R.push(m);return store(m)}
function getChats(){return ready.then(function(){return kvGet('chats')})}
function exportData(){var ls={};['jv','jp','jc','ju','jgd'].forEach(function(k){var v=localStorage.getItem(k);if(v!=null)ls[k]=v});
 return JSON.stringify({app:'jarvis',ver:VER,when:new Date().toISOString(),records:R.filter(function(r){return r.id!=='kv:net'}),local:ls})}
function importData(txt){var j=JSON.parse(txt);if(!j||j.app!=='jarvis'||!Array.isArray(j.records))throw new Error('Arquivo de backup inválido.');
 return Promise.all(j.records.filter(function(r){return r&&typeof r.id==='string'&&r.id!=='kv:net'}).map(store)).then(function(){Object.keys(j.local||{}).forEach(function(k){if(/^(jv|jp|jc|ju|jgd)$/.test(k))localStorage.setItem(k,j.local[k])});return loadAll()}).then(function(){return train()})}
function usage(cb){ready.then(function(){cb(new Blob([JSON.stringify(R.filter(function(r){return r.id!=='kv:net'}))]).size+(NET?(NET.W1.length+NET.W2.length)*4:0))})}
function promptExtras(){var a=A(),f=all('mem').slice(-40).map(function(m){return m.v}).join('; ');return(a?' Chame o usuário de "'+a+'".':'')+(f?' Memória do usuário: '+f+'.':'')}
function init(h){H=h;table(D.paises,PAIS);table(D.estados,UF);
 ready=openDB().then(loadAll).then(train).catch(function(e){console.error(e)});
 try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist()}catch(e){}
 return ready}
window.JarvisBrain={version:VER,init:init,think:think,feedback:feedback,usage:usage,promptExtras:promptExtras,search:search,saveChats:saveChats,getChats:getChats,exportData:exportData,importData:importData,whenReady:function(){return ready},_classify:classify,_net:function(){return NET}};
})();
