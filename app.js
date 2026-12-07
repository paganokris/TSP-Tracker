/* TSP Fund Tracker: everything runs in the browser. Prices come from data/fund-price-history.csv
   (the file tsp.gov's Share Price History page downloads). Personal data stays in localStorage. */
{
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const CORE=[{k:'c',n:'C Fund',d:'Large US companies (S&P 500 Index)'},{k:'s',n:'S Fund',d:'Small and mid-size US companies'},{k:'i',n:'I Fund',d:'International companies'},{k:'f',n:'F Fund',d:'US bonds'},{k:'g',n:'G Fund',d:'US Treasury securities; the price never falls'}];
let F=[...CORE],K=F.map(f=>f.k),FK=Object.fromEntries(F.map(f=>[f.k,f]));
const CK=CORE.map(f=>f.k),isL=k=>k[0]==='l';
const col=k=>isL(k)?FK[k]?.col||'var(--mute)':`var(--${k})`;
const RANGES=[['1M',1],['3M',3],['6M',6],['YTD','ytd'],['1Y',12],['5Y',60],['All',0]];

/* ---------- saved settings (this browser only) ---------- */
const STORE='tsp-tracker-v1';
const DEF={acct:null,hist:[],target:{c:60,s:20,i:20},mixes:[{name:'Mix 1',w:{c:100}},{name:'Mix 2',w:{c:60,s:20,i:20}},{name:'Mix 3',w:{c:40,s:10,i:10,f:30,g:10}}],wiYears:5,ct:{},rp:{},assume:{},alerts:[],range:'1Y'};
let S=load();
function load(){try{const o=JSON.parse(localStorage.getItem(STORE)||'null');return clean(o)}catch(e){return clean(null)}}
function clean(o){
  const r=JSON.parse(JSON.stringify(DEF));if(!o||typeof o!=='object')return r;
  const W=w=>{const x={};if(w&&typeof w==='object')for(const [k,v] of Object.entries(w))if(/^[a-z0-9]{1,8}$/.test(k)&&+v>0)x[k]=Math.min(+v,1e9);return x};
  const dateOk=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d);
  if(o.acct&&dateOk(o.acct.asof))r.acct={asof:o.acct.asof,bal:W(o.acct.bal)};
  if(Array.isArray(o.hist))r.hist=o.hist.filter(h=>h&&dateOk(h.asof)).map(h=>({asof:h.asof,bal:W(h.bal)})).slice(-500);
  if(o.target)r.target=W(o.target);
  if(Array.isArray(o.mixes)&&o.mixes.length===3)r.mixes=o.mixes.map((m,j)=>({name:String(m&&m.name||'Mix '+(j+1)).slice(0,24),w:W(m&&m.w)}));
  if([1,3,5,10,15,20,0].includes(o.wiYears))r.wiYears=o.wiYears;
  for(const key of ['ct','rp'])if(o[key]&&typeof o[key]==='object')for(const [k,v] of Object.entries(o[key]))if(typeof v==='string'&&v.length<20)r[key][k]=v;
  if(o.assume)for(const [k,v] of Object.entries(o.assume))if(/^[a-z0-9]{1,8}$/.test(k)&&isFinite(+v))r.assume[k]=Math.max(-5,Math.min(+v,20));
  if(Array.isArray(o.alerts))r.alerts=o.alerts.filter(a=>a&&/^[a-z0-9]{1,8}$/.test(a.k)&&['above','below','drop'].includes(a.type)&&+a.value>0).map(a=>({id:String(a.id||Math.random()).slice(0,20),k:a.k,type:a.type,value:+a.value}));
  if(RANGES.some(x=>x[0]===o.range))r.range=o.range;
  return r;
}
let saveT=null;const save=()=>{clearTimeout(saveT);saveT=setTimeout(()=>{try{localStorage.setItem(STORE,JSON.stringify(S))}catch(e){}},150)};

/* ---------- formatting and dates ---------- */
const money=v=>v==null||!isFinite(v)?'—':'$'+v.toFixed(4);
const usd0=v=>v==null||!isFinite(v)?'—':(v<0?'−':'')+'$'+Math.abs(v).toLocaleString(undefined,{maximumFractionDigits:0});
const signUsd=v=>(v>=0?'+':'−')+'$'+Math.abs(v).toLocaleString(undefined,{maximumFractionDigits:0});
const pct=v=>v==null||!isFinite(v)?'—':(v>=0?'+':'−')+Math.abs(v).toFixed(2)+'%';
const cls=v=>v==null||!isFinite(v)?'':v>=0?'up':'dn';
const pd=d=>{const [y,m,da]=d.split('-').map(Number);return new Date(y,m-1,da)};
const ymd=t=>t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0')+'-'+String(t.getDate()).padStart(2,'0');
const fmtD=d=>pd(d).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
const fmtM=d=>pd(d.length===7?d+'-01':d).toLocaleDateString(undefined,{month:'short',year:'numeric'});
const today=()=>ymd(new Date());
const addDays=(d,n)=>{const t=pd(d);t.setDate(t.getDate()+n);return ymd(t)};
const back=(d,months)=>{const t=pd(d);t.setMonth(t.getMonth()-months);return ymd(t)};
const monday=d=>{const t=pd(d);t.setDate(t.getDate()-(t.getDay()+6)%7);return ymd(t)};
const monthsBetween=(a,b)=>Math.max(1,Math.round((pd(b)-pd(a))/2629800000));
const num=s=>{if(s==null)return null;const v=parseFloat(String(s).replace(/[$,\s]/g,''));return isFinite(v)&&v>0?v:null};
const pctIn=id=>{const v=parseFloat($(id).value);return isFinite(v)&&v>0?v:0};

/* ---------- prices ---------- */
let prices=new Map(),cache=null,riskCache={};
function normDate(s){
  s=String(s).trim().replace(/^"|"$/g,'');let m;
  if(m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))return m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');
  if(m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))return m[3]+'-'+m[1].padStart(2,'0')+'-'+m[2].padStart(2,'0');
  const MO={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12};
  if(m=s.match(/^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/)){const mo=MO[m[1].toLowerCase()];if(mo)return m[3]+'-'+String(mo).padStart(2,'0')+'-'+m[2].padStart(2,'0')}
  return null;
}
function splitLine(line){const out=[];let cur='',q=false;for(const ch of line){if(ch==='"')q=!q;else if((ch===','||ch==='\t')&&!q){out.push(cur);cur=''}else cur+=ch}out.push(cur);return out}
function parseTSP(text){
  const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/).filter(l=>l.trim());const hi=lines.findIndex(l=>/[CSIFG]\s*Fund/i.test(l));if(hi<0)throw new Error('no header');
  const h=splitLine(lines[hi]).map(x=>x.trim().replace(/^"|"$/g,''));const cols=[];const Ls=[];
  h.forEach((name,j)=>{let m;if(m=name.match(/^([CSIFG])\s*Fund$/i))cols.push([j,m[1].toLowerCase()]);else if(/^L\s*Income$/i.test(name)){cols.push([j,'linc']);Ls.push(['linc','L Income'])}else if(m=name.match(/^L\s*(\d{4})$/)){cols.push([j,'l'+m[1]]);Ls.push(['l'+m[1],'L '+m[1]])}});
  const di=Math.max(0,h.findIndex(x=>/^date$/i.test(x))),map=new Map();
  for(const l of lines.slice(hi+1)){const p=splitLine(l),d=normDate(p[di]||'');if(!d)continue;const r={};for(const [j,k] of cols)r[k]=num(p[j]);map.set(d,r)}
  return {map,Ls};
}
function build(){
  const all=[...prices.entries()].sort((a,b)=>a[0]<b[0]?-1:1),ser={},mav={};
  for(const k of K){const s=all.filter(([,r])=>r[k]!=null).map(([d,r])=>[d,r[k]]);ser[k]=s;mav[k]={};
    for(const n of [50,200]){const mm=new Map();let sum=0;s.forEach(([d,v],i)=>{sum+=v;if(i>=n)sum-=s[i-n][1];if(i>=n-1)mm.set(d,sum/n)});mav[k][n]=mm}}
  return {all,ser,mav};
}
const D=()=>cache||(cache=build());
const priceOn=(s,t)=>{let lo=0,hi=s.length-1,b=null;while(lo<=hi){const mid=(lo+hi)>>1;if(s[mid][0]<=t){b=s[mid][1];lo=mid+1}else hi=mid-1}return b};
function stats(k){
  const s=D().ser[k];if(!s||!s.length)return null;const n=s.length,[ld,last]=s[n-1],g=b=>b?(last/b-1)*100:null;
  const yr=s.filter(([d])=>d>back(ld,12)).map(x=>x[1]);
  return {ld,last,day:n>1?g(s[n-2][1]):null,wk:g(priceOn(s,addDays(monday(ld),-1))),ytd:g(priceOn(s,(+ld.slice(0,4)-1)+'-12-31')),yr:g(priceOn(s,back(ld,12))),hi52:Math.max(...yr),lo52:Math.min(...yr),ath:Math.max(...s.map(x=>x[1]))};
}
function risk(k){
  if(riskCache[k])return riskCache[k];const s=D().ser[k];if(!s||s.length<60)return null;
  const ret=[];for(let i=1;i<s.length;i++)ret.push([s[i][0],s[i][1]/s[i-1][1]-1]);
  const lr=ret.slice(-252).map(r=>Math.log(1+r[1])),mean=lr.reduce((a,b)=>a+b,0)/lr.length;
  const vol=Math.sqrt(lr.reduce((a,b)=>a+(b-mean)**2,0)/(lr.length-1))*Math.sqrt(252)*100;
  const worstDay=ret.reduce((a,b)=>b[1]<a[1]?b:a);
  const me=new Map();for(const [d,v] of s)me.set(d.slice(0,7),v);const ml=[...me.entries()],mr=[];for(let i=1;i<ml.length;i++)mr.push([ml[i][0],ml[i][1]/ml[i-1][1]-1]);
  const ye=new Map();for(const [d,v] of s)ye.set(d.slice(0,4),v);const yl=[...ye.entries()],ly=s[s.length-1][0].slice(0,4),yr=[];for(let i=1;i<yl.length;i++)if(yl[i][0]<ly)yr.push([yl[i][0],yl[i][1]/yl[i-1][1]-1]);
  let peak=s[0][1],peakD=s[0][0],worst={dd:0};const dd=new Map();
  for(const [d,v] of s){if(v>=peak){peak=v;peakD=d}const x=v/peak-1;dd.set(d,x);if(x<worst.dd)worst={dd:x,peakD,peakV:peak,trough:d}}
  if(worst.trough){const r=s.find(([d,v])=>d>worst.trough&&v>=worst.peakV);worst.rec=r?r[0]:null}
  return riskCache[k]={vol,worstDay,worstMonth:mr.length?mr.reduce((a,b)=>b[1]<a[1]?b:a):null,worstYear:yr.length?yr.reduce((a,b)=>b[1]<a[1]?b:a):null,bestYear:yr.length?yr.reduce((a,b)=>b[1]>a[1]?b:a):null,dd,cur:dd.get(s[s.length-1][0]),worst};
}

/* ---------- chart helpers ---------- */
const niceStep=(span,n)=>{const raw=span/n,p=10**Math.floor(Math.log10(raw)),m=raw/p;return(m<1.5?1:m<3.5?2:m<7.5?5:10)*p};
function frame(W,H,L,R,T,B,lo,hi,fmtY,labels,xAt,narrow,yearly,xfmt){
  const y=v=>T+(H-T-B)*(1-(v-lo)/(hi-lo)),step=niceStep(hi-lo,narrow?4:6);let g='';
  for(let v=Math.ceil(lo/step)*step;v<=hi+1e-9;v+=step){const yy=y(v).toFixed(1);g+=`<line x1="${L}" x2="${W-R}" y1="${yy}" y2="${yy}" stroke="var(--line)"/><text x="${L-8}" y="${yy}" dy="4" text-anchor="end" font-size="12" fill="var(--mute)">${fmtY(v,step)}</text>`}
  const nT=Math.min(narrow?3:6,labels.length);for(let j=0;j<nT;j++){const i=nT<2?0:Math.round(j*(labels.length-1)/(nT-1));g+=`<text x="${xAt(i)}" y="${H-8}" text-anchor="${j===0?'start':j===nT-1?'end':'middle'}" font-size="12" fill="var(--mute)">${xfmt?esc(xfmt(i)):pd(labels[i]).toLocaleDateString(undefined,yearly?{month:'short',year:'2-digit'}:{month:'short',day:'numeric'})}</text>`}
  return {g,y};
}
const fmtUsd=(v,st)=>'$'+v.toFixed(st<1?(st<.1?2:1):0),fmtPct=(v,st)=>(v>1e-9?'+':v<-1e-9?'−':'')+Math.abs(v).toFixed(st<1?1:0)+'%';
const usdK=(v,st)=>v>=1e6?'$'+(v/1e6).toFixed(st<1e5?2:1)+'M':v>=1e3?'$'+(v/1e3).toFixed(st<1e3?1:0)+'k':'$'+v.toFixed(0);
function placeTip(tip,b,cx){tip.style.display='block';const tw=tip.offsetWidth;tip.style.left=Math.min(b.width-tw-6,Math.max(6,cx+12>b.width-tw?cx-tw-12:cx+12))+'px';tip.style.top='10px'}
function wireHover(el,tip,fn){const mv=e=>{const c=el.querySelector('.xh');if(!c||!el._s)return;const b=el.getBoundingClientRect(),r=fn(e.clientX-b.left);if(!r)return;c.setAttribute('x1',r.cx);c.setAttribute('x2',r.cx);c.setAttribute('visibility','visible');tip.innerHTML=r.html;placeTip(tip,b,r.cx)};
  el.addEventListener('pointermove',mv);el.addEventListener('pointerdown',mv);el.addEventListener('pointerleave',()=>{tip.style.display='none';const c=el.querySelector('.xh');if(c)c.setAttribute('visibility','hidden')})}
const xh=(T,H,B)=>`<line class="xh" x1="0" x2="0" y1="${T}" y2="${H-B}" stroke="var(--mute)" visibility="hidden"/>`;
function lineChart(el,tipEl,dates,series,fmtY,tipFmt,opt={}){
  const W=el.clientWidth,H=el.clientHeight;el._s=null;if(dates.length<2||!W){el.innerHTML='';return}
  const narrow=W<520,L=narrow?56:70,R=14,T=14,B=30,iw=W-L-R,x=i=>L+iw*i/(dates.length-1);
  let lo=Infinity,hi=-Infinity;for(const s of series)for(const v of s.v)if(v!=null){lo=Math.min(lo,v);hi=Math.max(hi,v)}
  if(lo===hi){lo-=1;hi+=1}const pad=(hi-lo)*.06;lo=Math.max(0,lo-pad);hi+=pad;
  const fr=frame(W,H,L,R,T,B,lo,hi,fmtY,dates,x,narrow,dates.length>300,opt.xfmt);let g=fr.g;
  for(const s of series){let p='';s.v.forEach((v,i)=>{if(v!=null)p+=(p?'L':'M')+x(i).toFixed(1)+' '+fr.y(v).toFixed(1)});g+=`<path d="${p}" fill="none" stroke="${s.col}" stroke-width="${s.w||2.2}" ${s.dash?`stroke-dasharray="${s.dash}"`:''} stroke-linejoin="round"/>`}
  el.innerHTML=g+xh(T,H,B);el._s={dates,series,x,L,iw,tipFmt,opt};
  if(!el._wired){el._wired=1;wireHover(el,tipEl,px=>{const s=el._s;const i=Math.max(0,Math.min(s.dates.length-1,Math.round((px-s.L)/s.iw*(s.dates.length-1))));return {cx:s.x(i),html:`<b>${esc(s.opt.tipHead?s.opt.tipHead(i):fmtD(s.dates[i]))}</b>`+s.series.map(z=>`<br><span class="sw" style="background:${z.col}"></span>${esc(z.name)}: ${s.tipFmt(z.v[i])}`).join('')}})}
}

/* ---------- main chart ---------- */
let range=S.range,mode='price',ctype='line',candleK='c',ma={50:false,200:false},show={c:true,s:true,i:true,f:true,g:true},showL=false,shown=30;
function windowRows(){const {all}=D();if(!all.length)return [];const ld=all[all.length-1][0],r=RANGES.find(x=>x[0]===range)[1];let start='0000';if(r==='ytd')start=ld.slice(0,4)+'-01-01';else if(r)start=back(ld,r);const w=all.filter(([d])=>d>=start);return w.length?w:all.slice(-1)}
const svg=$('chart');
function draw(){
  if(ctype==='candle')return drawCandles();
  const W=svg.clientWidth,H=svg.clientHeight,w=windowRows(),on=F.filter(f=>show[f.k]),{mav}=D();
  $('empty').style.display=w.length>1?'none':'grid';svg._s=null;
  if(w.length<2||!on.length||!W){svg.innerHTML='';return}
  const narrow=W<520,L=narrow?48:62,R=14,T=14,B=30,iw=W-L-R,base={};
  on.forEach(f=>{const first=w.find(([,r])=>r[f.k]!=null);base[f.k]=first?first[1][f.k]:null});
  const tr=(f,v)=>v==null?null:mode==='pct'?(v/base[f.k]-1)*100:v,mas=[50,200].filter(n=>ma[n]);
  let lo=Infinity,hi=-Infinity;const see=v=>{if(v!=null){lo=Math.min(lo,v);hi=Math.max(hi,v)}};
  for(const [d,r] of w)for(const f of on){see(tr(f,r[f.k]));for(const n of mas)see(tr(f,mav[f.k][n].get(d)))}
  if(!isFinite(lo)){svg.innerHTML='';return}if(lo===hi){lo-=1;hi+=1}const pad=(hi-lo)*.08;lo-=pad;hi+=pad;
  const x=i=>L+iw*i/(w.length-1),fr=frame(W,H,L,R,T,B,lo,hi,mode==='pct'?fmtPct:fmtUsd,w.map(r=>r[0]),x,narrow,w.length>300),y=fr.y;let g=fr.g;
  if(mode==='pct'&&lo<0&&hi>0)g+=`<line x1="${L}" x2="${W-R}" y1="${y(0)}" y2="${y(0)}" stroke="var(--mute)" stroke-dasharray="3 3"/>`;
  const path=(get,extra)=>{let p='',pen=false;w.forEach(([d,r],i)=>{const v=get(d,r);if(v==null){pen=false;return}p+=(pen?'L':'M')+x(i).toFixed(1)+' '+y(v).toFixed(1);pen=true});return p?`<path d="${p}" fill="none" ${extra}/>`:''};
  for(const f of on){for(const n of mas)g+=path(d=>tr(f,mav[f.k][n].get(d)),`stroke="${col(f.k)}" stroke-width="1.4" stroke-dasharray="${n===50?'5 4':'2 3'}" opacity=".8"`);g+=path((d,r)=>tr(f,r[f.k]),`class="ln" stroke="${col(f.k)}" stroke-width="2.2" stroke-linejoin="round"`)}
  svg.innerHTML=g+xh(T,H,B);svg._s={kind:'line',w,x,L,iw,on,tr};
}
function drawCandles(){
  const W=svg.clientWidth,H=svg.clientHeight,w=windowRows(),k=candleK,f=FK[k],{mav}=D(),per=['5Y','All'].includes(range)?'M':'W',bars=[];
  for(let j=0;j<w.length;j++){const [d,r]=w[j],c=r[k];if(c==null)continue;const key=per==='M'?d.slice(0,7):monday(d),b=bars[bars.length-1];
    if(b&&b.key===key){b.h=Math.max(b.h,c);b.l=Math.min(b.l,c);b.c=c;b.end=d}else{const prev=b?b.c:c;bars.push({key,start:d,end:d,o:prev,h:Math.max(prev,c),l:Math.min(prev,c),c})}}
  $('empty').style.display=bars.length>1?'none':'grid';svg._s=null;
  if(bars.length<2||!W){svg.innerHTML='';return}
  const narrow=W<520,L=narrow?48:62,R=14,T=34,B=30,n=bars.length,slot=(W-L-R)/n,x=i=>L+slot*(i+.5),mas=[50,200].filter(z=>ma[z]);
  let lo=Math.min(...bars.map(b=>b.l)),hi=Math.max(...bars.map(b=>b.h));for(const b of bars)for(const m of mas){const v=mav[k][m].get(b.end);if(v!=null){lo=Math.min(lo,v);hi=Math.max(hi,v)}}
  const pad=(hi-lo)*.06||1;lo-=pad;hi+=pad;
  const fr=frame(W,H,L,R,T,B,lo,hi,fmtUsd,bars.map(b=>b.start),x,narrow,per==='M'),y=fr.y;let g=fr.g;const bw=Math.max(1,Math.min(14,slot*.7));
  g+=bars.map((b,i)=>{const c=b.c>=b.o?'var(--up)':'var(--dn)',cx=x(i).toFixed(1),bh=Math.max(1,Math.abs(y(b.o)-y(b.c)));return `<line x1="${cx}" x2="${cx}" y1="${y(b.h).toFixed(1)}" y2="${y(b.l).toFixed(1)}" stroke="${c}"/><rect x="${(x(i)-bw/2).toFixed(1)}" y="${y(Math.max(b.o,b.c)).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" fill="${c}"/>`}).join('');
  for(const m of mas){let p='';bars.forEach((b,i)=>{const v=mav[k][m].get(b.end);if(v!=null)p+=(p?'L':'M')+x(i).toFixed(1)+' '+y(v).toFixed(1)});if(p)g+=`<path d="${p}" fill="none" stroke="${col(k)}" stroke-width="1.6" stroke-dasharray="${m===50?'5 4':'2 3'}"/>`}
  g+=`<text x="${L}" y="20" font-size="13" font-weight="600" fill="var(--ink)">${esc(f.n)} · ${per==='W'?'weekly':'monthly'} candles</text>`;
  svg.innerHTML=g+xh(T,H,B);svg._s={kind:'candle',bars,x,L,slot,per,f,mas,mav};
}
wireHover(svg,$('tip'),px=>{const s=svg._s;if(s.kind==='candle'){const i=Math.max(0,Math.min(s.bars.length-1,Math.floor((px-s.L)/s.slot))),c=s.bars[i];
    const lab=s.per==='W'?'Week of '+fmtD(c.start):pd(c.start).toLocaleDateString(undefined,{month:'long',year:'numeric'});
    return {cx:s.x(i),html:`<b>${esc(s.f.n)} · ${esc(lab)}</b><br>Open ${money(c.o)}<br>High ${money(c.h)}<br>Low ${money(c.l)}<br>Close ${money(c.c)} (${pct((c.c/c.o-1)*100)})`+s.mas.map(m=>`<br>${m}-day avg ${money(s.mav[s.f.k][m].get(c.end))}`).join('')}}
  const i=Math.max(0,Math.min(s.w.length-1,Math.round((px-s.L)/s.iw*(s.w.length-1)))),[d,r]=s.w[i];
  return {cx:s.x(i),html:`<b>${esc(fmtD(d))}</b>`+s.on.map(f=>{const v=s.tr(f,r[f.k]);return `<br>${esc(f.n)}: ${v==null?'—':mode==='pct'?pct(v):money(v)}`}).join('')}});
const ddsvg=$('dd');
function drawDD(){
  const W=ddsvg.clientWidth,H=ddsvg.clientHeight,w=windowRows(),on=F.filter(f=>show[f.k]&&risk(f.k));ddsvg._s=null;
  if(w.length<2||!on.length||!W){ddsvg.innerHTML='';return}
  const narrow=W<520,L=narrow?48:62,R=14,T=14,B=30,iw=W-L-R,x=i=>L+iw*i/(w.length-1);
  let lo=0;for(const f of on){const dd=risk(f.k).dd;for(const [d] of w){const v=dd.get(d);if(v!=null)lo=Math.min(lo,v*100)}}lo=Math.min(lo*1.1,-1);
  const fr=frame(W,H,L,R,T,B,lo,0,fmtPct,w.map(r=>r[0]),x,narrow,w.length>300);let g=fr.g;
  for(const f of on){const dd=risk(f.k).dd;let p='',pen=false;w.forEach(([d],i)=>{const v=dd.get(d);if(v==null){pen=false;return}p+=(pen?'L':'M')+x(i).toFixed(1)+' '+fr.y(v*100).toFixed(1);pen=true});g+=`<path d="${p}" fill="none" stroke="${col(f.k)}" stroke-width="1.8" stroke-linejoin="round"/>`}
  ddsvg.innerHTML=g+xh(T,H,B);ddsvg._s={w,x,L,iw,on};
}
wireHover(ddsvg,$('ddtip'),px=>{const s=ddsvg._s,i=Math.max(0,Math.min(s.w.length-1,Math.round((px-s.L)/s.iw*(s.w.length-1)))),d=s.w[i][0];
  return {cx:s.x(i),html:`<b>${esc(fmtD(d))}</b>`+s.on.map(f=>{const v=risk(f.k).dd.get(d);return `<br>${esc(f.n)}: ${v==null?'—':v>-.0005?'at high':pct(v*100)}`}).join('')}});

/* ---------- your account ---------- */
function acctValueAt(a,t){if(!a)return null;let tot=0;for(const [k,b] of Object.entries(a.bal)){if(!b)continue;const s=D().ser[k];if(!s)return null;const p0=priceOn(s,a.asof),p=priceOn(s,t);if(!p0||!p)return null;tot+=b*p/p0}return tot}
function curVals(){const {all}=D(),a=S.acct;if(!a||!all.length)return null;const ld=all[all.length-1][0],o={};let tot=0;for(const [k,b] of Object.entries(a.bal)){const s=D().ser[k];const p0=s&&priceOn(s,a.asof);o[k]=b&&p0?b*priceOn(s,ld)/p0:0;tot+=o[k]}return tot?{v:o,tot,ld}:null}
function renderAcct(){
  const v=$('acView'),{all}=D(),cv=curVals();$('wiMine').hidden=!cv;
  if(!cv){v.innerHTML='<p class="note">No balances yet. Add them on the right. Your balance in each fund is on tsp.gov after you log in.</p>';return}
  const ld=cv.ld,now=cv.tot,prevD=all.length>1?all[all.length-2][0]:ld,wk=all.filter(([d])=>d<monday(ld)).pop(),ys=(+ld.slice(0,4)-1)+'-12-31';
  const chg=t=>{const b=acctValueAt(S.acct,t);return b?[now-b,(now/b-1)*100]:null};
  const kv=(lab,c)=>`<div>${esc(lab)}<b class="${c?cls(c[0]):''}">${c?signUsd(c[0])+' ('+pct(c[1])+')':'—'}</b></div>`;
  v.innerHTML=`<div class="note" style="margin:0">Estimated value on ${esc(fmtD(ld))}</div><div class="big">${usd0(now)}</div><div class="kv">${kv('Last trading day',chg(prevD))}${kv('This week',wk?chg(wk[0]):null)}${kv('This year',chg(ys))}${S.acct.asof<ld?kv('Since '+fmtD(S.acct.asof),chg(S.acct.asof)):''}</div>`+
    F.filter(f=>cv.v[f.k]>0).map(f=>`<div class="abar"><span class="fund"><span class="dot" style="background:${col(f.k)}"></span>${esc(f.n)}</span><span class="tr"><i style="width:${(cv.v[f.k]/now*100).toFixed(1)}%;background:${col(f.k)}"></i></span><span>${usd0(cv.v[f.k])} · ${(cv.v[f.k]/now*100).toFixed(1)}%</span></div>`).join('')+
    `<p class="note">Estimates leave out new contributions, so update your balances now and then. Changes before ${esc(fmtD(S.acct.asof))} assume you held the same amounts then.</p>`;
}
function buildFundFields(){
  const fld=(pre,f,ph)=>`<div><label for="${pre}_${f.k}">${esc(f.n)}${pre==='rb'?' %':' ($)'}</label><input id="${pre}_${f.k}" inputmode="decimal" placeholder="${ph}"></div>`;
  $('acFields').innerHTML=CORE.map(f=>fld('ac',f,'0')).join('');$('acLFields').innerHTML=F.filter(f=>isL(f.k)).map(f=>fld('ac',f,'0')).join('');
  $('rbFields').innerHTML=CORE.map(f=>fld('rb',f,'0')).join('');$('rbLFields').innerHTML=F.filter(f=>isL(f.k)).map(f=>fld('rb',f,'0')).join('');
  $('acL').hidden=$('rbL').hidden=!F.some(f=>isL(f.k));
  if(S.acct){for(const f of F)$('ac_'+f.k).value=S.acct.bal[f.k]||'';$('acDate').value=S.acct.asof;$('acL').open=F.some(f=>isL(f.k)&&S.acct.bal[f.k])}
  for(const f of F)$('rb_'+f.k).value=S.target[f.k]||'';$('rbL').open=F.some(f=>isL(f.k)&&S.target[f.k]);
}
$('acDate').value=today();
$('acForm').addEventListener('submit',e=>{e.preventDefault();const m=$('acMsg'),bal={};
  for(const f of F){const raw=$('ac_'+f.k).value.trim();if(!raw)continue;const v=num(raw);if(v==null&&parseFloat(raw)!==0){m.className='msg err';m.textContent='Check the amounts: use numbers only.';return}if(v)bal[f.k]=v}
  let asof=$('acDate').value;if(!asof||!Object.keys(bal).length){m.className='msg err';m.textContent='Enter at least one balance and a date.';return}
  const {all}=D();if(all.length){const ld=all[all.length-1][0];if(asof>ld)asof=ld;if(asof<all[0][0])asof=all[0][0]}
  S.acct={asof,bal};S.hist=S.hist.filter(h=>h.asof!==asof).concat({asof,bal:{...bal}});save();
  m.className='msg';m.textContent='Saved in this browser, and added to your balance history.';renderPersonal()});

/* ---------- rebalancing ---------- */
function renderRebal(){
  const cv=curVals(),out=$('rbOut'),T=S.target,tot=Object.values(T).reduce((a,b)=>a+b,0);
  $('rbTot').textContent=`Target adds up to ${+tot.toFixed(2)}%`;$('rbTot').className='note'+(Math.abs(tot-100)>.01?' dn':'');
  if(!cv){out.innerHTML='<p class="note">Add your balances above to compare your account with a target mix.</p>';return}
  if(Math.abs(tot-100)>.01){out.innerHTML='<p class="note">Make the target add up to 100% to see what to change.</p>';return}
  const fs=F.filter(f=>cv.v[f.k]>0||T[f.k]>0);let drift=0;
  const rows=fs.map(f=>{const now=cv.v[f.k]||0,cur=now/cv.tot*100,t=T[f.k]||0,diff=cv.tot*t/100-now;drift=Math.max(drift,Math.abs(cur-t));
    return `<tr><td><span class="fund"><span class="dot" style="background:${col(f.k)}"></span>${esc(f.n)}</span></td><td>${usd0(now)}</td><td>${cur.toFixed(1)}%</td><td>${t}%</td><td class="${Math.abs(cur-t)>=5?'dn':''}">${(cur-t>=0?'+':'−')+Math.abs(cur-t).toFixed(1)} pts</td><td>${Math.abs(diff)<1?'—':(diff>0?'Add ':'Move out ')+usd0(Math.abs(diff))}</td></tr>`}).join('');
  const verdict=drift<2?'Your account is very close to your target. No change needed.':drift<5?`Your account has drifted up to ${drift.toFixed(1)} points from your target. Many people wait until a fund is 5 points off before rebalancing.`:`Your account has drifted ${drift.toFixed(1)} points from your target. Rebalancing would bring it back.`;
  out.innerHTML=`<p style="margin:0 0 10px;font-weight:600">${esc(verdict)}</p><div class="scroll"><table><thead><tr><th>Fund</th><th>Now</th><th>Now %</th><th>Target</th><th>Off by</th><th>To rebalance</th></tr></thead><tbody>${rows}</tbody></table></div>`+
   (drift>=2?`<div class="panel" style="margin-top:14px"><b>On tsp.gov:</b> choose <i>Interfund transfer</i> and enter ${F.filter(f=>T[f.k]>0).map(f=>`<b>${T[f.k]}%</b> ${esc(f.n)}`).join(', ')}. An interfund transfer sets the mix for your whole balance, so you enter percentages, not dollars. It doesn't change where new paycheck money goes; that's your contribution allocation, a separate setting.</div>`:'')+
   `<p class="note">The TSP allows two unrestricted interfund transfers each calendar month. After that, you can only move money into the G Fund until the next month.</p>`;
}
$('rbForm').addEventListener('input',e=>{if(e.target.id==='rbUse')return;const t={};for(const f of F){const v=pctIn('rb_'+f.k);if(v)t[f.k]=v}S.target=t;save();renderRebal()});
$('rbUse').addEventListener('change',()=>{const j=$('rbUse').value;if(j==='')return;S.target={...S.mixes[+j].w};$('rbUse').value='';save();buildFundFields();renderRebal()});

/* ---------- balance history ---------- */
const totalOf=b=>Object.values(b).reduce((a,v)=>a+(v||0),0);
function renderHist(){
  const list=S.hist.slice().sort((a,b)=>a.asof<b.asof?-1:1),{all}=D();$('hsFig').hidden=list.length<2;
  if(!list.length){$('hsOut').innerHTML='<p class="note">Each time you save your balances above, a record is kept here. After a few updates you\'ll see how your real account has grown and how close the estimates were.</p>';return}
  $('hsOut').innerHTML='<div class="scroll"><table><thead><tr><th>Balances as of</th><th>Total</th><th>Change since previous</th><th>Estimate had said</th><th>Difference</th><th></th></tr></thead><tbody>'+list.map((h,i)=>{const prev=list[i-1],tot=totalOf(h.bal),est=prev?acctValueAt(prev,h.asof):null;
    return `<tr><td>${esc(fmtD(h.asof))}</td><td>${usd0(tot)}</td><td class="${prev?cls(tot-totalOf(prev.bal)):''}">${prev?signUsd(tot-totalOf(prev.bal)):'—'}</td><td>${est?usd0(est):'—'}</td><td>${est?signUsd(tot-est):'—'}</td><td><button class="x" data-hd="${esc(h.asof)}" aria-label="Delete the record from ${esc(fmtD(h.asof))}">×</button></td></tr>`}).reverse().join('')+'</tbody></table></div><p class="note">"Estimate had said" is what the tracker predicted from your previous record. The difference is mostly new contributions.</p>';
  if(list.length<2||!all.length)return;
  const dates=all.map(r=>r[0]).filter(d=>d>=list[0].asof),real=new Map(list.map(h=>[h.asof,totalOf(h.bal)]));let last=null;
  lineChart($('hsChart'),$('hsTip'),dates,[{name:'Your reported balance',col:'var(--m1)',v:dates.map(d=>{if(real.has(d))last=real.get(d);return last}),w:2.4},{name:'Daily estimate',col:'var(--m2)',v:dates.map(d=>{let s=null;for(const h of list)if(h.asof<=d)s=h;return s?acctValueAt(s,d):null}),w:1.6}],usdK,usd0);
}
$('hsOut').addEventListener('click',e=>{const b=e.target.closest('[data-hd]');if(!b)return;S.hist=S.hist.filter(h=>h.asof!==b.dataset.hd);save();renderHist()});

/* ---------- compare mixes ---------- */
const MC=['var(--m1)','var(--m2)','var(--m3)'];
function simMix(w,start){
  const {all}=D(),ks=Object.keys(w).filter(k=>w[k]>0&&FK[k]),tot=ks.reduce((a,k)=>a+w[k],0);if(!ks.length||Math.abs(tot-100)>.01)return null;
  const rs=all.filter(([d,r])=>d>=start&&ks.every(k=>r[k]!=null));if(rs.length<2)return null;
  let V=10000,peak=V,worst=0;const vals=[V],dates=[rs[0][0]];
  for(let i=1;i<rs.length;i++){let r=0;for(const k of ks)r+=w[k]/100*(rs[i][1][k]/rs[i-1][1][k]-1);V*=1+r;peak=Math.max(peak,V);worst=Math.min(worst,V/peak-1);vals.push(V);dates.push(rs[i][0])}
  return {dates,vals,end:V,ann:(Math.pow(V/10000,1/((pd(dates[dates.length-1])-pd(dates[0]))/31557600000))-1)*100,worst:worst*100};
}
let wiBuilt=false;
function buildWi(){
  $('wiTable').innerHTML='<thead><tr><th>Mix</th>'+CORE.map(f=>`<th>${f.n[0]} %</th>`).join('')+'<th>Total</th><th>$10,000 became</th><th>Per year</th><th>Worst drop</th></tr></thead><tbody>'+S.mixes.map((m,j)=>`<tr><td><span class="sw" style="background:${MC[j]}"></span><input class="mixname" id="wn${j}" value="${esc(m.name)}" aria-label="Name of mix ${j+1}"></td>${CK.map(k=>`<td><input class="mixin" data-j="${j}" data-k="${k}" inputmode="decimal" value="${m.w[k]||''}" placeholder="0" aria-label="Mix ${j+1} ${FK[k].n} percent"></td>`).join('')}<td id="wt${j}"></td><td id="we${j}"></td><td id="wa${j}"></td><td id="wd${j}"></td></tr>`).join('')+'</tbody>';
  wiBuilt=true;
}
function mixOptions(){const opts=S.mixes.map((m,j)=>`<option value="${j}">${esc(m.name)}</option>`).join('');for(const id of ['ctMix']){const c=$(id).value;$(id).innerHTML=opts;$(id).value=c||S.ct.ctMix||'1'}$('rbUse').innerHTML='<option value="">Copy a mix…</option>'+opts}
function renderWhatIf(){
  $('wiRange').innerHTML=[1,3,5,10,15,20,0].map(y=>`<button type="button" data-y="${y}" aria-pressed="${y===S.wiYears}">${y?y+' yr':'All'}</button>`).join('');
  if(!wiBuilt)buildWi();const {all}=D();if(!all.length)return;const start=S.wiYears?back(all[all.length-1][0],S.wiYears*12):'0000',res=S.mixes.map(m=>simMix(m.w,start));
  S.mixes.forEach((m,j)=>{const t=Object.values(m.w).reduce((a,b)=>a+b,0),r=res[j];$('wt'+j).textContent=+t.toFixed(2)+'%';$('wt'+j).className=Math.abs(t-100)>.01?'dn':'';
    $('we'+j).textContent=r?usd0(r.end):'—';$('wa'+j).textContent=r?pct(r.ann):'—';$('wa'+j).className=r?cls(r.ann):'';$('wd'+j).textContent=r?pct(r.worst):'—';$('wd'+j).className=r?'dn':''});
  const ok=res.map((r,j)=>[r,j]).filter(([r])=>r);if(!ok.length){$('wiChart').innerHTML='';return}
  const dates=ok.reduce((a,[r])=>r.dates.length>a.length?r.dates:a,[]);
  lineChart($('wiChart'),$('wiTip'),dates,ok.map(([r,j])=>{const mp=new Map(r.dates.map((d,i)=>[d,r.vals[i]]));return {name:S.mixes[j].name,col:MC[j],v:dates.map(d=>mp.get(d)??null)}}),usdK,usd0);
}
let wiT=null;
$('wiTable').addEventListener('input',e=>{const t=e.target;
  if(t.classList.contains('mixin')){const v=parseFloat(t.value),m=S.mixes[+t.dataset.j];if(isFinite(v)&&v>0)m.w[t.dataset.k]=Math.min(v,100);else delete m.w[t.dataset.k]}
  else if(t.classList.contains('mixname'))S.mixes[+t.id.slice(2)].name=t.value.slice(0,24)||'Mix '+(+t.id.slice(2)+1);else return;
  save();clearTimeout(wiT);wiT=setTimeout(()=>{mixOptions();renderWhatIf();renderContrib();renderRetire()},250)});
$('wiRange').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;S.wiYears=+b.dataset.y;save();renderWhatIf()});
$('wiMine').addEventListener('click',()=>{const cv=curVals();if(!cv)return;const w={};let sum=0;for(const k of CK){w[k]=Math.round((cv.v[k]||0)/cv.tot*100);sum+=w[k]}
  if(sum<100&&Object.keys(cv.v).some(k=>isL(k)&&cv.v[k]>0)){$('wiMine').textContent='L Funds can\'t go in a mix here: they\'re mixes themselves';return}
  const big=CK.reduce((a,k)=>w[k]>w[a]?k:a,'c');w[big]+=100-sum;for(const k of CK)if(!w[k])delete w[k];S.mixes[0]={name:'My mix',w};save();wiBuilt=false;mixOptions();renderWhatIf();renderContrib()});

/* ---------- contributions ---------- */
function agencyPct(ep){return 1+Math.min(ep,3)+Math.max(0,Math.min(ep,5)-3)*.5}
function renderContrib(){
  const {all}=D();if(!all.length)return;
  const sal=num($('ctSal').value)||0,ep=Math.min(pctIn('ctPct'),100),yrs=+$('ctYrs').value||0,m=S.mixes[+$('ctMix').value]||S.mixes[0],ap=agencyPct(ep),you=sal*ep/100/26,ag=sal*ap/100/26;
  const ks=Object.keys(m.w).filter(k=>FK[k]),tot=ks.reduce((a,k)=>a+m.w[k],0);
  if(!sal||!ks.length||Math.abs(tot-100)>.01){$('ctRes').innerHTML='<div>Enter a salary and pick a mix whose percentages add up to 100.</div>';$('ctChart').innerHTML='';return}
  {const o=$('ctYrs').querySelector('option[value="0"]');if(o)o.textContent='Since '+all[0][0].slice(0,4)+' (all)'}
  const rs=all.filter(([d,r])=>d>=(yrs?back(all[all.length-1][0],yrs*12):'0000')&&ks.every(k=>r[k]!=null));if(rs.length<2)return;
  const units={};ks.forEach(k=>units[k]=0);let paid=0,paidYou=0,next=rs[0][0];const dates=[],val=[],put=[];
  for(const [d,r] of rs){if(d>=next){for(const k of ks)units[k]+=(you+ag)*m.w[k]/100/r[k];paid+=you+ag;paidYou+=you;while(next<=d)next=addDays(next,14)}dates.push(d);val.push(ks.reduce((a,k)=>a+units[k]*r[k],0));put.push(paid)}
  const end=val[val.length-1];
  $('ctRes').innerHTML=`<div>Account would be worth<b>${usd0(end)}</b></div><div>You put in<b>${usd0(paidYou)}</b>${usd0(you)} a paycheck</div><div>Agency put in (${+ap.toFixed(1)}% of pay)<b>${usd0(paid-paidYou)}</b>${usd0(ag)} a paycheck</div><div>Market growth<b class="${cls(end-paid)}">${signUsd(end-paid)}</b>${pct((end/paid-1)*100)} on what went in</div>`;
  lineChart($('ctChart'),$('ctTip'),dates,[{name:'Account value',col:'var(--m2)',v:val},{name:'Money put in',col:'var(--paid)',v:put,dash:'5 4',w:1.8}],usdK,usd0);
}
for(const id of ['ctSal','ctPct','ctYrs','ctMix'])$(id).addEventListener('input',()=>{S.ct[id]=$(id).value;save();renderContrib()});

/* ---------- retirement projection ---------- */
const ASSUME={c:7,s:7.5,i:7,f:4,g:3.5};const assumeOf=k=>S.assume[k]??ASSUME[k]??6;
function rng(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function mixVol(w){const {all}=D(),ks=Object.keys(w).filter(k=>w[k]>0);const rs=all.filter(([,r])=>ks.every(k=>r[k]!=null));if(rs.length<300)return 15;const x=[];for(let i=1;i<rs.length;i++){let r=0;for(const k of ks)r+=w[k]/100*(rs[i][1][k]/rs[i-1][1][k]-1);x.push(r)}const m=x.reduce((a,b)=>a+b,0)/x.length;return Math.sqrt(x.reduce((a,b)=>a+(b-m)**2,0)/(x.length-1))*Math.sqrt(252)*100}
function rpMixW(){const v=$('rpMix').value;if(v==='mine'){const cv=curVals();if(!cv)return null;const w={};for(const [k,x] of Object.entries(cv.v))if(x>0)w[k]=x/cv.tot*100;return w}return S.mixes[+v]?.w||null}
function renderRetire(){
  const cur=$('rpMix').value||S.rp.rpMix,cv=curVals();
  $('rpMix').innerHTML=(cv?'<option value="mine">My current mix</option>':'')+S.mixes.map((m,j)=>`<option value="${j}">${esc(m.name)}</option>`).join('');$('rpMix').value=[...$('rpMix').options].some(o=>o.value===cur)?cur:(cv?'mine':'1');
  $('rpBal').placeholder=cv?Math.round(cv.tot).toString():'0';
  const age=pctIn('rpAge'),ret=pctIn('rpRet'),bal=$('rpBal').value.trim()?(num($('rpBal').value)||0):(cv?cv.tot:0),sal=num($('rpSal').value)||0,ep=Math.min(pctIn('rpPct'),100),raise=pctIn('rpRaise')/100,infl=pctIn('rpInfl')/100,wr=pctIn('rpWr')/100,w=rpMixW(),out=$('rpRes');
  if(!age||!ret||ret<=age||ret-age>60){out.innerHTML='<div>Enter your age and a later retirement age.</div>';$('rpChart').innerHTML='';return}
  const wt=w?Object.values(w).reduce((a,b)=>a+b,0):0;if(!w||Math.abs(wt-100)>.5){out.innerHTML='<div>Pick a mix whose percentages add up to 100.</div>';$('rpChart').innerHTML='';return}
  const mu=Object.entries(w).reduce((a,[k,x])=>a+x/100*assumeOf(k),0)/100,sd=mixVol(w)/100,yrs=Math.round(ret-age),ap=ep>0?agencyPct(ep):1,r=rng(7),paths=[];
  for(let n=0;n<1000;n++){let V=bal,Sal=sal;const p=[V];for(let y=1;y<=yrs;y++){const z=Math.sqrt(-2*Math.log(r()||1e-9))*Math.cos(2*Math.PI*r()),g=Math.max(-.6,mu+sd*z),c=Sal*(ep+ap)/100;V=V*(1+g)+c*(1+g/2);Sal*=1+raise;p.push(V/Math.pow(1+infl,y))}paths.push(p)}
  const q=(y,pc)=>{const a=paths.map(p=>p[y]).sort((x,z)=>x-z);return a[Math.floor(pc*(a.length-1))]};const P10=[],P50=[],P90=[],labels=[];
  for(let y=0;y<=yrs;y++){P10.push(q(y,.1));P50.push(q(y,.5));P90.push(q(y,.9));const t=new Date();t.setFullYear(t.getFullYear()+y);labels.push(ymd(t))}
  const inc=v=>usd0(v*wr/12)+' a month';
  out.innerHTML=`<div>Typical outcome at ${ret|0}, ${yrs} years from now<b>${usd0(P50[yrs])}</b>${inc(P50[yrs])}</div><div>Poor markets (1 in 10 do worse)<b>${usd0(P10[yrs])}</b>${inc(P10[yrs])}</div><div>Good markets (1 in 10 do better)<b>${usd0(P90[yrs])}</b>${inc(P90[yrs])}</div><div>Assumed for this mix<b>${(mu*100).toFixed(1)}% a year</b>swings of about ${(sd*100).toFixed(0)}% a year</div>`;
  lineChart($('rpChart'),$('rpTip'),labels,[{name:'Good markets',col:'var(--m2)',v:P90,dash:'5 4',w:1.6},{name:'Typical',col:'var(--m1)',v:P50,w:2.6},{name:'Poor markets',col:'var(--dn)',v:P10,dash:'5 4',w:1.6}],usdK,usd0,{xfmt:i=>'Age '+(age+i|0),tipHead:i=>'Age '+(age+i|0)+' · '+labels[i].slice(0,4)});
}
function buildAssume(){$('rpAssume').innerHTML=F.filter(f=>!isL(f.k)||F.length<8).concat(F.some(f=>isL(f.k))&&F.length>=8?[{k:'lall',n:'L Funds'}]:[]).map(f=>`<div><label for="ra_${f.k}">${esc(f.n)} %/yr</label><input id="ra_${f.k}" inputmode="decimal" value="${f.k==='lall'?(S.assume.lall??6):assumeOf(f.k)}"></div>`).join('')}
$('rpAssume').addEventListener('input',e=>{const k=e.target.id.slice(3),v=parseFloat(e.target.value);if(isFinite(v)){const x=Math.max(-5,Math.min(v,20));if(k==='lall'){S.assume.lall=x;for(const f of F)if(isL(f.k))S.assume[f.k]=x}else S.assume[k]=x}save();clearTimeout(window._rpT);window._rpT=setTimeout(renderRetire,200)});
$('rpReset').addEventListener('click',()=>{S.assume={};save();buildAssume();renderRetire()});
for(const id of ['rpAge','rpRet','rpBal','rpSal','rpPct','rpRaise','rpInfl','rpWr','rpMix'])$(id).addEventListener('input',()=>{S.rp[id]=$(id).value;save();clearTimeout(window._rpT);window._rpT=setTimeout(renderRetire,200)});

/* ---------- price watch ---------- */
function alertStatus(a){const st=stats(a.k);if(!st)return {hit:false,text:'No price yet'};const p=st.last;
  if(a.type==='above')return {hit:p>=a.value,text:p>=a.value?`At ${money(p)}, above ${money(a.value)}`:`${money(p)} now · needs ${pct((a.value/p-1)*100)}`};
  if(a.type==='below')return {hit:p<=a.value,text:p<=a.value?`At ${money(p)}, below ${money(a.value)}`:`${money(p)} now · needs ${pct((a.value/p-1)*100)}`};
  const dd=(p/st.ath-1)*100;return {hit:dd<=-a.value,text:`${Math.abs(dd).toFixed(1)}% below its high of ${money(st.ath)}`}}
const alertLabel=a=>`${FK[a.k]?.n||a.k} ${a.type==='above'?'rises above '+money(a.value):a.type==='below'?'falls below '+money(a.value):'falls '+a.value+'% from its high'}`;
function renderAlerts(){$('ak').innerHTML=F.map(f=>`<option value="${f.k}">${esc(f.n)}</option>`).join('');
  $('alist').innerHTML=S.alerts.filter(a=>FK[a.k]).map(a=>{const s=alertStatus(a);return `<li><div><div class="fund"><span class="dot" style="background:${col(a.k)}"></span>${esc(alertLabel(a))}</div><small class="note">${esc(s.text)}</small></div><div style="display:flex;gap:6px;align-items:center"><span class="pill ${s.hit?'hit':'wait'}">${s.hit?'Hit':'Watching'}</span><button class="x" data-ad="${esc(a.id)}" aria-label="Remove">×</button></div></li>`}).join('')||'<li class="note">Nothing yet. Add one on the left.</li>'}
$('at').addEventListener('change',()=>{$('av').placeholder=$('at').value==='drop'?'10':'0.00'});
$('alertForm').addEventListener('submit',e=>{e.preventDefault();const m=$('alertMsg'),v=num($('av').value),type=$('at').value;
  if(!v||(type==='drop'&&v>=100)){m.className='msg err';m.textContent=type==='drop'?'Enter a percentage between 0 and 100.':'Enter a price above $0.';return}
  S.alerts.push({id:Date.now().toString(36),k:$('ak').value,type,value:v});save();$('av').value='';m.className='msg';m.textContent='Added.';renderAlerts()});
$('alist').addEventListener('click',e=>{const b=e.target.closest('[data-ad]');if(!b)return;S.alerts=S.alerts.filter(a=>a.id!==b.dataset.ad);save();renderAlerts()});

/* ---------- backup ---------- */
$('bkSave').addEventListener('click',()=>{const blob=new Blob([JSON.stringify({app:'tsp-tracker',version:1,saved:new Date().toISOString(),data:S},null,1)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='thriftwise-backup-'+today()+'.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000);$('bkMsg').className='msg';$('bkMsg').textContent='Backup downloaded.'});
$('bkLoad').addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;const m=$('bkMsg');try{const o=JSON.parse(await f.text());if(!o||o.app!=='tsp-tracker'||!o.data)throw 0;S=clean(o.data);save();renderPersonal();buildFundFields();m.className='msg';m.textContent='Restored from backup.'}catch(x){m.className='msg err';m.textContent='That file isn\'t a TSP Tracker backup.'}e.target.value=''});
let clearArm=false;$('bkClear').addEventListener('click',()=>{const m=$('bkMsg');if(!clearArm){clearArm=true;m.className='msg err';m.textContent='Press "Erase my data" again to erase everything saved in this browser.';$('bkClear').textContent='Yes, erase it';return}
  S=clean(null);try{localStorage.removeItem(STORE)}catch(x){}clearArm=false;$('bkClear').textContent='Erase my data';buildFundFields();wiBuilt=false;renderAll();m.className='msg';m.textContent='Erased.'});

/* ---------- render ---------- */
function renderPersonal(){renderAcct();renderRebal();renderHist();mixOptions();renderWhatIf();renderContrib();renderRetire();renderAlerts()}
function renderAll(){
  const {all}=D(),st={};F.forEach(f=>st[f.k]=stats(f.k));
  $('cards').innerHTML=CORE.map(f=>{const s=st[f.k];return `<div class="card" style="--k:var(--${f.k})"><div class="nm"><span class="dot"></span>${f.n}</div><div class="px">${s?money(s.last):'—'}</div><div class="meta"><span>Day <b>${s?pct(s.day):'—'}</b></span><span>YTD <b>${s?pct(s.ytd):'—'}</b></span><span>1 yr <b>${s?pct(s.yr):'—'}</b></span></div></div>`}).join('');
  if(all.length){const ld=all[all.length-1][0];
    $('asof').textContent=`Share prices as of ${fmtD(ld)} · history back to ${fmtD(all[0][0])}. Source: tsp.gov.`;
    const ytd=['c','s','i'].map(k=>[FK[k],st[k]?.ytd]).filter(x=>x[1]!=null).sort((a,b)=>b[1]-a[1]);
    $('title').textContent=ytd.length>1&&ld.slice(0,4)===today().slice(0,4)?`${ytd[0][0].n} leads this year, ${ytd[0][1]>=0?'up':'down'} ${Math.abs(ytd[0][1]).toFixed(1)}%`:'Your TSP funds at a glance';
    const wk=all.filter(([d])=>d<monday(ld)).pop();$('weekLead').textContent=wk?`Change since the close on ${pd(wk[0]).toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric'})}, and where each fund sits between its lowest and highest price of the past year.`:'';
    const yrs=Math.max(1,Math.round((pd(ld)-pd(all[0][0]))/31557600000));$('riskLead').textContent=`From the last ${yrs} year${yrs===1?'':'s'} of daily prices. Volatility is how much the price typically swings in a year: higher means a bumpier ride.`}
  $('ranges').innerHTML=RANGES.map(([l])=>`<button data-r="${l}" aria-pressed="${l===range}">${l}</button>`).join('');
  const lf=F.filter(f=>isL(f.k)),legendF=ctype==='candle'||showL?F:CORE;
  $('legend').innerHTML=legendF.map(f=>`<button data-k="${f.k}" style="--k:${col(f.k)}" aria-pressed="${ctype==='candle'?f.k===candleK:!!show[f.k]}" title="${esc(f.d||'')}"><i></i>${esc(f.n)}</button>`).join('')+(lf.length&&ctype!=='candle'?`<button class="more" data-more="1">${showL?'Hide':'Show'} L Funds</button>`:'');
  $('modes').hidden=ctype==='candle';
  $('modeNote').textContent=ctype==='candle'?'Candles show one fund at a time: pick it above. TSP publishes one price a day, so each candle covers a week (a month for 5Y and All): it opens at the previous close and closes at the last price of the period. Green closed higher, red lower.':'Price shows each fund\'s share price. % change starts every fund at 0% on the first day shown, so you can compare them fairly. Dashed lines are moving averages of the last 50 or 200 trading days; a price above its 200-day average is usually read as an uptrend.';
  $('riskT').innerHTML='<thead><tr><th>Fund</th><th>Volatility (1 yr)</th><th>Below high now</th><th>Worst drop</th><th>Worst day</th><th>Worst month</th><th>Worst year</th><th>Best year</th></tr></thead><tbody>'+CORE.map(f=>{const r=risk(f.k);if(!r)return '';const w=r.worst;
    const drop=w.trough?`<span class="dn">${pct(w.dd*100)}</span><small>${fmtM(w.peakD)} – ${fmtM(w.trough)} · ${w.rec?'recovered in '+monthsBetween(w.peakD,w.rec)+' mo':'not yet recovered'}</small>`:'Never fell';
    const cell=(x,lab)=>x?`<span class="${cls(x[1])}">${pct(x[1]*100)}</span><small>${esc(lab(x[0]))}</small>`:'—';
    return `<tr><td><span class="fund"><span class="dot" style="background:var(--${f.k})"></span>${f.n}</span></td><td>${r.vol.toFixed(1)}%</td><td class="${r.cur<-.0005?'dn':''}">${r.cur<-.0005?pct(r.cur*100):'At high'}</td><td>${drop}</td><td>${cell(r.worstDay,fmtD)}</td><td>${cell(r.worstMonth,fmtM)}</td><td>${cell(r.worstYear,y=>y)}</td><td>${cell(r.bestYear,y=>y)}</td></tr>`}).join('')+'</tbody>';
  $('weekT').innerHTML='<thead><tr><th>Fund</th><th>This week</th><th>52-week low</th><th style="text-align:center">Range</th><th>52-week high</th><th>Below 52-week high</th></tr></thead><tbody>'+F.filter(f=>!isL(f.k)||showL).map(f=>{const s=st[f.k];if(!s)return '';const pos=s.hi52>s.lo52?(s.last-s.lo52)/(s.hi52-s.lo52)*100:100;
    return `<tr><td><span class="fund"><span class="dot" style="background:${col(f.k)}"></span>${esc(f.n)}</span></td><td class="${cls(s.wk)}">${pct(s.wk)}</td><td>${money(s.lo52)}</td><td><div class="rng" role="img" aria-label="${Math.round(pos)}% of the way from low to high"><b style="left:${pos.toFixed(1)}%;background:${col(f.k)}"></b></div></td><td>${money(s.hi52)}</td><td>${s.last>=s.hi52?'At high':pct((s.last/s.hi52-1)*100)}</td></tr>`}).join('')+'</tbody>';
  $('lhead').innerHTML='<tr><th>Date</th>'+F.map(f=>`<th>${esc(f.n)}</th>`).join('')+'</tr>';
  const desc=all.slice().reverse();$('tbody').innerHTML=desc.slice(0,shown).map(([d,r])=>`<tr><td>${esc(fmtD(d))}</td>${K.map(k=>`<td>${money(r[k])}</td>`).join('')}</tr>`).join('');$('more').hidden=desc.length<=shown;
  draw();drawDD();renderPersonal();
}

/* ---------- controls ---------- */
const pressSeg=(id,b)=>{for(const x of $(id).children)x.setAttribute('aria-pressed',x===b)};
$('ranges').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;range=S.range=b.dataset.r;save();renderAll()});
$('modes').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;mode=b.dataset.m;pressSeg('modes',b);draw()});
$('types').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;ctype=b.dataset.t;pressSeg('types',b);renderAll()});
$('mas').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const n=b.dataset.a;ma[n]=!ma[n];b.setAttribute('aria-pressed',ma[n]);draw()});
$('legend').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.more){showL=!showL;if(!showL)for(const f of F)if(isL(f.k))show[f.k]=false;renderAll();return}
  if(ctype==='candle')candleK=b.dataset.k;else show[b.dataset.k]=!show[b.dataset.k];renderAll()});
$('more').addEventListener('click',()=>{shown+=60;renderAll()});
const ro=new ResizeObserver(()=>{draw();drawDD();renderWhatIf();renderContrib();renderRetire();renderHist()});for(const id of ['fig','ddfig','wiFig','ctFig','rpFig','hsFig'])ro.observe($(id));
for(const [id,key] of [['ctSal','ctSal'],['ctPct','ctPct'],['ctYrs','ctYrs']])if(S.ct[key])$(id).value=S.ct[key];
for(const id of ['rpAge','rpRet','rpBal','rpSal','rpPct','rpRaise','rpInfl','rpWr'])if(S.rp[id]!=null)$(id).value=S.rp[id];

/* ---------- start ---------- */
buildFundFields();buildAssume();renderAll();
fetch('data/fund-price-history.csv',{cache:'no-cache'}).then(r=>{if(!r.ok)throw new Error(r.status);return r.text()}).then(t=>{
  const {map,Ls}=parseTSP(t);if(!map.size)throw new Error('empty');prices=map;
  const hues=[30,55,90,130,160,185,205,225,250,270,290,310];
  F=[...CORE,...Ls.sort((a,b)=>a[0]==='linc'?-1:b[0]==='linc'?1:a[0]<b[0]?-1:1).map(([k,n],j)=>({k,n,d:n==='L Income'?'For people already withdrawing':'Target-date mix for retiring around '+n.slice(2),col:`light-dark(hsl(${hues[j%hues.length]} 35% 40%),hsl(${hues[j%hues.length]} 45% 70%))`}))];
  K=F.map(f=>f.k);FK=Object.fromEntries(F.map(f=>[f.k,f]));cache=null;riskCache={};
  buildFundFields();buildAssume();renderAll();
}).catch(()=>{$('empty').textContent='Couldn\'t load share prices. Try reloading the page.';$('asof').textContent='Share prices are unavailable right now.'});
}
