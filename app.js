'use strict';
{
const $ = id => document.getElementById(id);
const UP='#5fe3a1', DOWN='#ff8a7a', INK='#ffffff', SOFT='#cfc2de', WARM='#ffd9a8', DARK='#2b1c3d', PANEL='#20142f', BOX='#332346', LINE='#4a3860';
const F = (w,s) => w+' '+s+'px "Inter Tight",system-ui,sans-serif';
const rad = d => d*Math.PI/180, sum = a => a.reduce((x,y)=>x+y,0);
const MON = ['January','February','March','April','May','June','July','August','September','October','November','December'];

// ==== numbers as text ====
const usd = (v,d=0) => { const r=Math.abs(v).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}); return (v<0&&/[1-9]/.test(r)?'-$':'$')+r; };
const pl = (v,d=0) => { const s=usd(v,d); return s[0]=='-'||!/[1-9]/.test(s)?s:'+'+s; };
const pct = (v,d=2) => { const s=Math.abs(v).toFixed(d); return (/[1-9]/.test(s)?(v<0?'-':'+'):'')+s+'%'; };
const tone = v => v<0?DOWN:v>0?UP:INK;
const num = (v,d=2) => v==null||!isFinite(v)?'\u2013':v.toFixed(d);
const span = h => h<1?Math.round(h*60)+' min':h<48?h.toFixed(1)+' h':(h/24).toFixed(1)+' days';
const clock = ms => new Date(ms).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});

// ==== private data: fetched as encrypted text, opened with the code ====
let keys=null, live=null, hist=null, M=null, timer=0;
const b64 = s => Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function makeKeys(code){
  const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(code),'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:b64(CONFIG.salt),iterations:CONFIG.iter},base,512);
  return {bits,aes:await crypto.subtle.importKey('raw',bits.slice(0,32),'AES-CBC',false,['decrypt']),
          mac:await crypto.subtle.importKey('raw',bits.slice(32),{name:'HMAC',hash:'SHA-256'},false,['verify'])};
}
async function unlock(name,text,k){
  const all=b64(text.trim()), body=all.slice(0,-32), pre=new TextEncoder().encode(name+':'), msg=new Uint8Array(pre.length+body.length);
  msg.set(pre); msg.set(body,pre.length);
  if(!await crypto.subtle.verify('HMAC',k.mac,all.slice(-32),msg)) throw new Error('code');
  const z=await crypto.subtle.decrypt({name:'AES-CBC',iv:body.slice(0,16)},k.aes,body.slice(16));
  return JSON.parse(await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
}
async function load(k){
  if(CONFIG.demo){const d=CONFIG.demo();live=d[0];hist=d[1];M=model(live,hist);return;}
  const r=await fetch('https://api.github.com/gists/'+CONFIG.gist,{cache:'no-store'});
  if(!r.ok) throw new Error(r.status==403||r.status==429?'busy':'net');
  const f=(await r.json()).files;
  const a=await unlock('live',f['live.txt'].content,k), b=await unlock('hist',f['hist.txt'].content,k);
  live=a; hist=b; M=model(a,b);
}

// ==== all the figures, worked out from the deals and the hourly equity checks ====
const utc = s => Date.UTC(+s.slice(0,4),s.slice(5,7)-1,+s.slice(8,10),+s.slice(11,13),+s.slice(14,16),+s.slice(17,19));
// The broker's day ends at 17:00 New York, summer and winter: New York time + 7 h gives its date
const nyf = new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hourCycle:'h23',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric'});
const dayOf = ms => { const p={}; nyf.formatToParts(ms).forEach(x=>p[x.type]=+x.value); return new Date(Date.UTC(p.year,p.month-1,p.day,p.hour+7,p.minute)).toISOString().slice(0,10); };
const nextDay = (d,n=1) => new Date(Date.parse(d)+n*864e5).toISOString().slice(0,10);
const wday = d => (new Date(d+'T00:00:00Z').getUTCDay()+6)%7; // Monday = 0

function tradeStats(t){ // t: closed trades, oldest first
  const w=t.filter(x=>x.net>0), l=t.filter(x=>x.net<0), gw=sum(w.map(x=>x.net)), gl=-sum(l.map(x=>x.net)), net=gw-gl, n=t.length;
  let ws=0,ls=0,a=0,b=0,top=0,run=0,dip=0; const eq=[0];
  t.forEach(x=>{ if(x.net>0){a++;b=0;}else if(x.net<0){b++;a=0;} ws=Math.max(ws,a); ls=Math.max(ls,b); run+=x.net; eq.push(run); top=Math.max(top,run); dip=Math.max(dip,top-run); });
  const mean=n?net/n:null, sd=n>1?Math.sqrt(sum(t.map(x=>(x.net-mean)**2))/(n-1)):null, R=t.filter(x=>x.r).map(x=>x.net/x.r), side=s=>{const q=t.filter(x=>x.side==s);return q.length?q.filter(x=>x.net>0).length+' of '+q.length:'\u2013';};
  return {n,net,gw,gl,eq,dip,ws,ls,win:n?w.length/n*100:null,pf:gl?gw/gl:null,exp:mean,avgW:w.length?gw/w.length:null,avgL:l.length?-gl/l.length:null,
    pay:w.length&&l.length?(gw/w.length)/(gl/l.length):null,best:n?Math.max(...t.map(x=>x.net)):null,worst:n?Math.min(...t.map(x=>x.net)):null,
    hold:n?sum(t.map(x=>x.out-x.in))/n/36e5:null,sqn:sd?mean/sd*Math.sqrt(n):null,r:R.length?sum(R)/R.length:null,rn:R.length,
    buys:side('Buy'),sells:side('Sell'),fees:sum(t.map(x=>x.fee)),swap:sum(t.map(x=>x.swap))};
}
function ratios(r){ // daily returns -> yearly figures, 252 trading days, no interest rate taken off
  if(r.length<5) return {}; const m=sum(r)/r.length, sd=Math.sqrt(sum(r.map(x=>(x-m)**2))/(r.length-1)), dn=Math.sqrt(sum(r.map(x=>Math.min(x,0)**2))/r.length), y=Math.sqrt(252);
  return {sharpe:sd?m/sd*y:null,sortino:dn?m/dn*y:null,vol:sd*y*100};
}
function period(t,day,last,now){ // one strategy: this week, month..., best day, time below its own peak
  const since=k=>sum(t.filter(x=>x.day>=k).map(x=>x.net)),d=Object.values(day),mo={};t.forEach(x=>mo[x.day.slice(0,7)]=(mo[x.day.slice(0,7)]||0)+x.net);const mv=Object.values(mo);
  let run=0,top=0,at=t.length?t[0].out:now,under=0;t.forEach(x=>{run+=x.net;under=Math.max(under,(x.out-at)/864e5);if(run>=top){top=run;at=x.out;}});if(run<top)under=Math.max(under,(now-at)/864e5);
  return {today:since(last),week:since(nextDay(last,-wday(last))),month:since(last.slice(0,7)+'-01'),year:since(last.slice(0,4)+'-01-01'),best:d.length?Math.max(...d):null,worst:d.length?Math.min(...d):null,
    mu:mv.length?mv.filter(v=>v>0).length+' of '+mv.length:'\u2013',below:top-run,under,last:t.length?new Date(t[t.length-1].out).toLocaleDateString('en-GB',{day:'numeric',month:'short'}):'\u2013'}; }
function model(L,H){
  const now=Date.parse(L.at), bal=L.hb.balance, eq=L.hb.equity, flows=[], by=new Map();
  for(const d of H.deals){ const t=utc(d[0]), cash=d[7]+d[8]+d[9];
    if(d[3]=='balance'){flows.push({t,v:cash});continue;}
    if(d[3]!='buy'&&d[3]!='sell') continue;
    let p=by.get(d[1]); if(!p) by.set(d[1],p={id:d[1],sym:d[2],strat:d[10],side:d[3]=='buy'?'Buy':'Sell',in:t,out:0,li:0,lo:0,net:0,fee:0,swap:0,r:0});
    p.net+=cash; p.fee+=d[8]; p.swap+=d[9];
    if(d[4]=='in'){p.li+=d[5]; const m=/\br=([\d.]+)/.exec(d[11]||''); if(m) p.r+=+m[1];}
    else {p.lo+=d[5]; p.out=t; if(!p.li) p.side=d[3]=='buy'?'Sell':'Buy';} }
  const trades=[...by.values()].filter(p=>p.out&&p.lo>=p.li-1e-6).sort((a,b)=>a.out-b.out); trades.forEach(t=>t.day=dayOf(t.out));
  const base=sum(flows.filter(f=>f.v>0).map(f=>f.v)), cashIn=sum(flows.map(f=>f.v)), t0=flows.length?flows[0].t:trades[0].in;
  // balance after every deal; equity: balance until the first hourly check, then the checks, then now
  let b=0; const balance=[]; for(const d of H.deals){ b+=d[7]+d[8]+d[9]; balance.push([utc(d[0]),b]); } balance.push([now,bal]);
  const checks=H.eqc.map(c=>[Date.parse(c[0]),c[1]]), c0=checks.length?checks[0][0]:now;
  const equity=[...balance.filter(x=>x[0]<c0),...checks.filter(c=>c[0]<now),[now,eq]];
  const close={}; equity.forEach(x=>close[dayOf(x[0])]=x[1]);
  const days=[]; let prev=flows.length?flows[0].v:base, d=dayOf(t0); const last=dayOf(now);
  for(;d<=last;d=nextDay(d)){ if(wday(d)>4) continue; const e=close[d]??prev, fl=sum(flows.slice(1).filter(f=>dayOf(f.t)==d).map(f=>f.v)); days.push({d,e,p:e-fl-prev,r:prev?(e-fl)/prev-1:0}); prev=e; }
  const R=days.slice(1).map(x=>x.r), s=tradeStats(trades), q=ratios(R);
  let top=-1e18,tt=t0,under=0; equity.forEach(x=>{ if(x[1]>=top){top=x[1];tt=x[0];} under=Math.max(under,(x[0]-tt)/864e5); });
  const peak=Math.max(L.risk.peak,top), dd=Math.max(0,(1-eq/peak)*100), mdd=Math.max(L.risk.maxDdEq,dd), life=(now-t0)/864e5, eqp=eq-cashIn;
  let bt=0,bd=0; balance.forEach(x=>{bt=Math.max(bt,x[1]);bd=Math.max(bd,bt?(1-x[1]/bt)*100:0);});
  const year=life>=90?(Math.pow(1+eqp/base,365/life)-1)*100:null;
  const cal={}; trades.forEach(t=>{const c=cal[t.day]||(cal[t.day]={v:0,n:0,t:[]});c.v+=t.net;c.n++;c.t.push(t);});
  const since=k=>sum(trades.filter(t=>t.day>=k).map(t=>t.net)), dv=days.slice(1);
  const names=H.strats.map(x=>x.split('|')); trades.concat(L.pos.map(p=>({strat:p[11]}))).forEach(t=>{if(!names.some(n=>n[0]==t.strat)) names.push([t.strat||'Other','']);});
  const strats=names.map(([name,sy])=>{ const t=trades.filter(x=>(x.strat||'Other')==name), o=L.pos.filter(p=>(p[11]||'Other')==name), z=tradeStats(t), day={}; t.forEach(x=>day[x.day]=(day[x.day]||0)+x.net);
    return {name,sy,...z,...(z.n>4?ratios(dv.map(x=>(day[x.d]||0)/base)):{}),open:sum(o.map(p=>p[8]+p[9])),on:o.length,ps:period(t,day,last,now)}; }).sort((a,b)=>(b.net+b.open)-(a.net+a.open)||b.n-a.n);
  return {now,bal,eq,base,balp:bal-cashIn,eqp,open:eq-bal,trades,balance,equity,days,cal,strats,s,q,dd,mdd,bd,peak,under,below:(now-tt)/864e5,life,year,last,t0,
    today:since(last),week:since(nextDay(last,-wday(last))),month:since(last.slice(0,7)+'-01'),yr:since(last.slice(0,4)+'-01-01'),
    best:dv.length?Math.max(...dv.map(x=>x.p)):0,worst:dv.length?Math.min(...dv.map(x=>x.p)):0,up:dv.length?dv.filter(x=>x.p>0).length/dv.length*100:0};
}

// ==== scene ====
const cv=$('c'); let R; try{R=new THREE.WebGLRenderer({canvas:cv,antialias:true,alpha:true});}catch(e){$('msg').textContent='This device could not start the 3D view.';throw e;}
R.setPixelRatio(Math.min(devicePixelRatio,2)); R.outputEncoding=THREE.sRGBEncoding; R.setClearColor(0,0); R.xr.enabled=true; R.xr.setReferenceSpaceType('local-floor');
const scene=new THREE.Scene(), rig=new THREE.Group(), cam=new THREE.PerspectiveCamera(60,1,.05,300), world=new THREE.Group(), tableG=new THREE.Group(); rig.add(cam); scene.add(rig,world,tableG); cam.rotation.order='YXZ';
const lin=c=>new THREE.Color(c).convertSRGBToLinear();
function canvasTex(w,h){const k=document.createElement('canvas');k.width=w;k.height=h;const t=new THREE.CanvasTexture(k);t.encoding=THREE.sRGBEncoding;t.anisotropy=R.capabilities.getMaxAnisotropy();return t;}
function paint(w,h,draw){const t=canvasTex(w,h);draw(t.image.getContext('2d'),w,h);return t;}
function rr(g,x,y,w,h,r,c){g.fillStyle=c;g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.fill();}
function txt(g,s,x,y,f,c,al,max){g.font=f;g.fillStyle=c;g.textAlign=al||'left';s=String(s);if(max)while(s.length>2&&g.measureText(s).width>max)s=s.replace(/.…?$/,'').trimEnd()+'…';g.fillText(s,x,y);}

scene.add(new THREE.HemisphereLight('#fff3e6','#5a4668',1)); { const l=new THREE.DirectionalLight('#ffe2bd',.7);l.position.set(2,5,2);scene.add(l); }

// ==== places: 360 degree photos from Poly Haven (free to use, CC0) ====
// [file, name, which part of the photo is straight ahead (0..1), distance to its walls or horizon in metres]
const PLACE=[['night','City at night',.62,70],['rooftop','City rooftop',.6,60],['beach','Beach',.5,80],['sunrise','Beach sunrise',.6,80],['alps','Alps',.58,90],['snow','Snow',.62,80],['stars','Starry night',.7,80],['lounge','Lounge',.55,8],['fire','Fireside',.57,6],['forest','Forest',.5,30]];
const EYE=1.65;
function dome(far,flat){ // a sphere whose lower half is pressed onto the real floor, so the ground has true depth and the table stands on it
  const g=new THREE.SphereGeometry(1,192,128),p=g.attributes.position;
  for(let i=0;i<p.count;i++){const x=-p.getX(i),y=p.getY(i),z=p.getZ(i),r=!flat&&y<-1e-4?Math.min(far,EYE/-y):far;p.setXYZ(i,x*r,EYE+y*r,z*r);}
  return g; }
const pano=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));pano.visible=false;pano.frustumCulled=false;world.add(pano);
// ---- your own photo: kept in this browser only (IndexedDB), never sent anywhere ----
let myBlob=null, myKind='';
const box=fn=>new Promise((ok,no)=>{const r=indexedDB.open('vrroom',1);r.onupgradeneeded=()=>r.result.createObjectStore('f');r.onerror=()=>no(r.error);r.onsuccess=()=>{const d=r.result,t=d.transaction('f','readwrite'),q=fn(t.objectStore('f'));t.oncomplete=()=>{ok(q.result);d.close();};t.onerror=()=>{no(t.error);d.close();};};});
async function takePhoto(blob){ // reads it once: is it a picture this browser knows, a 360 photo or a normal one? + the small picture for the menu
  const b=await createImageBitmap(blob),a=b.width/b.height,head=new TextDecoder('latin1').decode(await blob.slice(0,262144).arrayBuffer());
  myKind=Math.abs(a-2)<.02&&(b.width>=5000||/equirectangular/i.test(head))?'360':'photo';
  const c=document.createElement('canvas');c.width=512;c.height=256;const h=Math.min(b.height,b.width*150/392),w=h*392/150;c.getContext('2d').drawImage(b,(b.width-w)/2,(b.height-h)/2,w,h,60,50,392,150);b.close();thumbs.mine=c;myBlob=blob; }
async function myPicture(W){
  if(myKind=='360')return {pic:await createImageBitmap(myBlob,{resizeWidth:W,resizeHeight:W/2,resizeQuality:'high',imageOrientation:'flipY',premultiplyAlpha:'none'}),far:40};
  // a normal photo: large in front of you, and a soft dark copy of it all round
  const b=await createImageBitmap(myBlob),a=b.width/b.height,H=W/2,c=document.createElement('canvas'),s=document.createElement('canvas'),p=document.createElement('canvas');c.width=W;c.height=H;s.width=64;s.height=32;
  const q=s.getContext('2d');q.drawImage(b,0,0,32,32);q.translate(64,0);q.scale(-1,1);q.drawImage(b,0,0,32,32); // mirrored: no seam behind you
  const g=c.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(s,-W/4,0,W,H);g.drawImage(s,W*3/4,0,W,H);g.fillStyle='rgba(10,6,16,.45)';g.fillRect(0,0,W,H);
  let dw,dh;if(a>2.2){dh=70;dw=Math.min(360,dh*a);dh=dw/a;}else{dw=150;dh=dw/a;if(dh>115){dh=115;dw=dh*a;}}
  p.width=Math.round(W*dw/360);p.height=Math.round(W*dh/360);const k=p.getContext('2d');k.imageSmoothingQuality='high';k.drawImage(b,0,0,p.width,p.height);b.close();
  k.globalCompositeOperation='destination-in';const e=.04,fade=(x,y)=>{const l=k.createLinearGradient(0,0,x,y);[[0,0],[e,1],[1-e,1],[1,0]].forEach(z=>l.addColorStop(z[0],'rgba(0,0,0,'+z[1]+')'));k.fillStyle=l;k.fillRect(0,0,p.width,p.height);};if(dw<359)fade(p.width,0);fade(0,p.height);
  g.drawImage(p,(W-p.width)/2,Math.max(0,(H-p.height)/2-H*.05));return {pic:c,far:60,flat:true};
}
function askPhoto(){ if(R.xr.isPresenting)return;$('file').value='';$('file').click(); }
$('file').onchange=async()=>{const x=$('file').files[0];if(!x)return;try{await takePhoto(x);}catch(e){note('That photo could not be opened. Use a JPG or PNG.');return;}
  try{await box(o=>o.put(x,'photo'));}catch(e){note('The photo works now, but this browser could not keep it.');}if(place=='mine')place='';choose('mine');};
let place='',wanted='';
async function setPlace(id){
  const q=id=='mine'&&myBlob?['mine','My photo',.5,60]:PLACE.find(x=>x[0]==id)||PLACE[0];id=q[0];wanted=id;if(place==id)return;
  const big=!CONFIG.demo&&/OculusBrowser|Quest/i.test(navigator.userAgent)&&R.capabilities.maxTextureSize>=8192; // full 8K only in the headset
  try{ let pic,far=q[3],flat=false;
    if(id=='mine')({pic,far,flat}=await myPicture(big?8192:4096));
    else{const r=await fetch('bg-'+id+(big?'-8k':'-4k')+'.jpg');if(!r.ok)throw new Error('photo');pic=await createImageBitmap(await r.blob(),{imageOrientation:'flipY',premultiplyAlpha:'none',colorSpaceConversion:'none'});}
    const done=()=>pic.close?pic.close():pic.width=pic.height=0;if(wanted!=id){done();return;} // another one was picked meanwhile
    const tex=new THREE.Texture(pic);tex.encoding=THREE.sRGBEncoding;tex.flipY=!pic.close;tex.generateMipmaps=false;tex.minFilter=THREE.LinearFilter;tex.needsUpdate=true;R.initTexture(tex);
    const m=pano.material;if(m.map){const o=m.map;m.map=null;o.dispose();}m.map=tex;m.needsUpdate=true;pano.geometry.dispose();pano.geometry=dome(far,flat);pano.rotation.y=(q[2]-.75)*2*Math.PI;pano.visible=true;place=id;
    requestAnimationFrame(()=>setTimeout(done,500));
  }catch(e){if(!place)note('The background photo did not load.');}
  if(typeof picker!='undefined')queue.add(picker);
}
// ==== which background: a photo, or your own room through the headset's cameras. The session is always the camera kind when the
// headset has it, and the photo simply covers the camera picture, so switching is instant ====
let camOk=false, myRoom=false, savedPlace='night'; try{myRoom=localStorage.getItem('vrroom-bg')=='room';savedPlace=localStorage.getItem('vrroom-place')||'night';}catch(e){}
const saveBg=()=>{try{localStorage.setItem('vrroom-bg',myRoom?'room':'photo');localStorage.setItem('vrroom-place',savedPlace);}catch(e){}};
function setRoom(on){ myRoom=on;saveBg();world.visible=worldOn();queue.add(picker);if(!on)setPlace(savedPlace); }
function choose(id){ savedPlace=id;setRoom(false); }
const thumbs={};PLACE.forEach(p=>{const i=new Image();i.onload=()=>{thumbs[p[0]]=i;queue.add(picker);};i.src='bg-'+p[0]+'-s.jpg';});
function openPicker(deg){ picker.on=!picker.on;picker.mesh.rotation.y=-rad(deg);picker.paint();picker.mesh.visible=picker.on; }
function drawPicker(g,w,h,zone){
  rr(g,0,0,w,h,56,'#160c22');txt(g,'Background',60,92,F(700,56),INK);btn(g,zone,w-250,34,190,80,'Close',()=>openPicker(0));
  const L=PLACE.map(p=>[p[0],p[1]]);L.push(['mine',myBlob?'My photo':'Add my photo']);if(camOk)L.push(['','My room']);
  L.forEach((p,i)=>{const cw=(w-120-60)/4,ch=228,x=60+(i%4)*(cw+20),y=140+Math.floor(i/4)*(ch+18),now=p[0]?!(myRoom&&camOk)&&savedPlace==p[0]:myRoom,im=thumbs[p[0]];
    rr(g,x,y,cw,ch,24,BOX);if(im){g.save();g.beginPath();g.rect(x+8,y+8,cw-16,ch-72);g.clip();g.drawImage(im,60,50,392,150,x+8,y+8,cw-16,ch-72);g.restore();}else txt(g,p[0]?(R.xr.isPresenting?'Add it before Enter VR':'From this device'):'Headset cameras',x+cw/2,y+92,F(500,34),SOFT,'center');if(p[0]=='mine'&&myBlob&&!R.xr.isPresenting)btn(g,zone,x+cw-150,y+20,130,56,'Change',askPhoto);
    if(now){g.strokeStyle=WARM;g.lineWidth=8;g.strokeRect(x+4,y+4,cw-8,ch-8);}
    txt(g,p[1]+(now&&p[0]&&place!=p[0]?', loading':''),x+22,y+ch-22,F(600,38),now?WARM:INK);zone(x,y,cw,ch,()=>p[0]=='mine'&&!myBlob?askPhoto():p[0]?choose(p[0]):setRoom(true));});
}
// ==== screens: bent round the viewer; each draws itself and lists the zones that can be tapped ====
const ring=new THREE.Group();scene.add(ring); // all boards hang on it: in the headset it turns, the background and the table stay
let desk=false; // the layout: boards all round you, or six monitors on a desk
const queue=new Set(); // redrawn one a frame, so new data never makes the headset stutter
class Screen{
  constructor(deg,wide,w,h,draw,o={}){ const r=o.r||4.3,len=rad(wide);
    this.w=w;this.h=h;this.draw=draw;this.zones=[];this.tex=canvasTex(w,h);this.tex.wrapS=THREE.RepeatWrapping;this.tex.repeat.x=-1;
    this.mesh=new THREE.Mesh(new THREE.CylinderGeometry(r,r,o.high||2.05,64,1,true,Math.PI-rad(deg)-len/2,len),new THREE.MeshBasicMaterial({map:this.tex,side:THREE.BackSide,transparent:true}));
    this.mesh.position.y=o.y||2.3;this.mesh.visible=false;this.mesh.userData.screen=this;(o.fixed?scene:ring).add(this.mesh); }
  paint(){ const g=this.tex.image.getContext('2d');this.zones=[];g.clearRect(0,0,this.w,this.h);g.globalAlpha=1;g.setLineDash([]);this.draw(g,this.w,this.h,(x,y,w,h,f)=>this.zones.push({x,y,w,h,f}));this.tex.needsUpdate=true;this.mesh.visible=!this.deskOnly||desk; }
  at(uv){ const x=(1-uv.x)*this.w,y=(1-uv.y)*this.h;return this.zones.find(z=>x>=z.x&&x<=z.x+z.w&&y>=z.y&&y<=z.y+z.h); }
}
const btn=(g,zone,x,y,w,h,label,f,on=true)=>{rr(g,x,y,w,h,h/2,on?WARM:LINE);txt(g,label,x+w/2,y+h/2+h*.17,F(700,h*.48),on?DARK:INK,'center');zone(x-8,y-14,w+16,h+28,f);};
const nice=raw=>{const p=Math.pow(10,Math.floor(Math.log10(raw)));return [1,2,2.5,5,10].map(k=>k*p).find(k=>k>=raw);};
const ageMin=()=>M?(Date.now()-M.now)/6e4:0;
const ageText=()=>{const a=ageMin();return a<1.5?'updated just now':a<90?'updated '+Math.round(a)+' min ago':'updated '+(a/60).toFixed(0)+' h ago';};

let range=0; // 0 all, else days
function drawEquity(g,w,h,zone){
  rr(g,0,0,w,h,56,PANEL); txt(g,'Equity',80,100,F(600,46),SOFT); txt(g,ageText(),250,100,F(500,36),ageMin()>15?DOWN:SOFT); txt(g,usd(M.eq,2),76,222,F(700,118),INK);
  [['Balance profit',pct(M.balp/M.base*100),pl(M.balp,2),M.balp],['Equity profit',pct(M.eqp/M.base*100),pl(M.eqp,2),M.eqp],['Open trades',pl(M.open,2),live.pos.length+' running',M.open]].forEach((k,i)=>{const x=1010+i*500;txt(g,k[0],x,100,F(600,40),SOFT);txt(g,k[1],x,174,F(700,72),tone(k[3]));txt(g,k[2],x,228,F(500,40),INK);});
  const from=range?Math.max(M.t0,M.now-range*864e5):M.t0, cut=a=>{let i=a.findIndex(p=>p[0]>=from);if(i>0)return [[from,a[i-1][1]],...a.slice(i)];return a;};
  const E=cut(M.equity),B=cut(M.balance),L=80,Q=w-240,T=300,D=h-100,all=E.concat(B).map(p=>p[1]);let lo=Math.min(...all),hi=Math.max(...all);const pad=(hi-lo||1)*.08;lo-=pad;hi+=pad;
  const X=t=>L+(Q-L)*(t-from)/(M.now-from),Y=v=>D-(D-T)*(v-lo)/(hi-lo),st=nice((hi-lo)/4);
  for(let v=Math.ceil(lo/st)*st;v<=hi;v+=st){g.strokeStyle=Math.abs(v-M.base)<1e-6?'#8d78a8':LINE;g.lineWidth=2;g.beginPath();g.moveTo(L,Y(v));g.lineTo(Q,Y(v));g.stroke();txt(g,usd(v),Q+32,Y(v)+12,F(500,36),SOFT);}
  g.beginPath();B.forEach((p,i)=>{if(!i)g.moveTo(X(p[0]),Y(p[1]));else{g.lineTo(X(p[0]),Y(B[i-1][1]));g.lineTo(X(p[0]),Y(p[1]));}});g.strokeStyle='#a48fc0';g.lineWidth=4;g.setLineDash([14,10]);g.stroke();g.setLineDash([]);
  g.beginPath();E.forEach((p,i)=>i?g.lineTo(X(p[0]),Y(p[1])):g.moveTo(X(p[0]),Y(p[1])));g.strokeStyle=WARM;g.lineWidth=8;g.lineJoin='round';g.stroke();
  g.lineTo(Q,D);g.lineTo(L,D);const q=g.createLinearGradient(0,T,0,D);q.addColorStop(0,'rgba(255,200,140,.35)');q.addColorStop(1,'rgba(255,200,140,0)');g.fillStyle=q;g.fill();
  g.fillStyle=INK;g.beginPath();g.arc(Q,Y(M.eq),15,0,7);g.fill();
  for(let i=0;i<4;i++){const t=from+(M.now-from)*i/7;txt(g,new Date(t).toLocaleDateString('en-GB',{day:'numeric',month:'short'}),X(t),h-44,F(500,36),SOFT);}
  btn(g,zone,w-1240,h-84,330,60,'Full statistics',()=>R.xr.isPresenting?slideTo('stats'):go('stats'),false);let x=w-860;[['All',0],['30 days',30],['7 days',7]].forEach(k=>{const bw=k[1]?200:120;btn(g,zone,x,h-84,bw,60,k[0],()=>{range=k[1];queue.add(S.equity);},range==k[1]);x+=bw+20;});
  g.strokeStyle='#a48fc0';g.lineWidth=5;g.setLineDash([14,10]);g.beginPath();g.moveTo(x+4,h-54);g.lineTo(x+70,h-54);g.stroke();g.setLineDash([]);txt(g,'Balance',x+84,h-42,F(500,36),SOFT);
}
let open='',full=false;
function drawStrategies(g,w,h,zone){
  const s=M.strats.find(x=>x.name==open); rr(g,0,0,w,h,56,PANEL); if(s) return drawOne(g,w,h,zone,s); open='';
  const n=M.strats.length,rows=Math.max(4,Math.ceil(n/3)),rh=(h-160)/rows;
  txt(g,n+' strategies',70,98,F(700,60),INK);txt(g,'closed profit, tap one to open it',w-70,98,F(500,42),SOFT,'right');
  const max=Math.max(1,...M.strats.map(s=>Math.abs(s.net)));
  M.strats.forEach((s,i)=>{const cw=(w-188)/3,x=70+(i%3)*(cw+24),y=140+Math.floor(i/3)*rh,bh=rh-20;
    rr(g,x,y,cw,bh,26,BOX);txt(g,s.name,x+28,y+50,F(600,40),INK);if(s.on)txt(g,'open '+pl(s.open),x+cw-28,y+50,F(600,36),tone(s.open),'right');
    if(s.n){txt(g,pl(s.net),x+28,y+110,F(700,54),tone(s.net));txt(g,s.n+(s.n==1?' trade':' trades'),x+cw-28,y+108,F(500,36),SOFT,'right');rr(g,x+28,y+bh-28,Math.max(12,(cw-56)*Math.abs(s.net)/max),10,5,tone(s.net));}
    else txt(g,s.on?'No closed trade yet':'No trades yet',x+28,y+108,F(500,40),SOFT);
    zone(x,y,cw,bh,()=>{open=s.name;queue.add(S.strategies);});});
}
function drawOne(g,w,h,zone,s){
  const i=M.strats.indexOf(s),n=M.strats.length,to=k=>()=>{open=k<0?'':M.strats[k].name;queue.add(S.strategies);},c=s.net<0?DOWN:UP;
  btn(g,zone,60,44,220,88,'All '+n,to(-1));btn(g,zone,w-450,44,186,88,'Prev',to((i+n-1)%n));btn(g,zone,w-246,44,186,88,'Next',to((i+1)%n));
  txt(g,s.name,320,110,F(700,66),INK);const nw=g.measureText(s.name).width;txt(g,s.sy,320+nw+30,110,F(500,42),SOFT,'left',w-840-350-nw-40);btn(g,zone,w-830,44,360,88,full?'Profit chart':'Full statistics',()=>{full=!full;queue.add(S.strategies);});if(full)return drawFull(g,w,h,s);
  const L=70,Q=850,T=240,B=780;txt(g,'Profit after each closed trade',L,200,F(600,38),SOFT);
  if(s.n){const e=s.eq;let lo=Math.min(...e),hi=Math.max(...e);if(hi==lo)hi+=1;const X=i=>L+(Q-L)*i/s.n,Y=v=>B-(B-T)*(v-lo)/(hi-lo),st=nice((hi-lo)/4);
    for(let v=Math.ceil(lo/st)*st;v<=hi+1e-9;v+=st){g.strokeStyle=Math.abs(v)<1e-9?'#8d78a8':LINE;g.lineWidth=2;g.beginPath();g.moveTo(L,Y(v));g.lineTo(Q,Y(v));g.stroke();txt(g,usd(v),Q+24,Y(v)+12,F(500,34),SOFT);}
    g.beginPath();e.forEach((v,i)=>i?g.lineTo(X(i),Y(v)):g.moveTo(X(i),Y(v)));g.strokeStyle=c;g.lineWidth=8;g.lineJoin='round';g.stroke();g.lineTo(Q,Y(0));g.lineTo(L,Y(0));g.globalAlpha=.16;g.fillStyle=c;g.fill();g.globalAlpha=1;
    g.fillStyle=INK;g.beginPath();g.arc(Q,Y(e[s.n]),13,0,7);g.fill();txt(g,'Start',L,846,F(500,36),SOFT);txt(g,'Trade '+s.n,Q,846,F(500,36),SOFT,'right');
  }else txt(g,s.on?'Its first trade is still open.':'It has not traded yet.',(L+Q)/2,(T+B)/2,F(600,44),SOFT,'center');
  const m=v=>v==null?'\u2013':pl(v);
  [['Closed profit',m(s.net),tone(s.net)],['Open now',s.on?pl(s.open):'None',s.on?tone(s.open):INK],['Trades',s.n],['Win rate',s.n?num(s.win,0)+'%':'\u2013'],['Profit factor',num(s.pf)],['Sharpe',num(s.sharpe)],
   ['Average win',m(s.avgW),UP],['Average loss',m(s.avgL),DOWN],['Win / loss size',num(s.pay)],['Per trade',m(s.exp),tone(s.exp||0)],['Per trade in R',s.r==null?'\u2013':num(s.r)+' R'],['Biggest dip',s.n?usd(-s.dip):'\u2013',s.dip?DOWN:INK],
   ['Best trade',m(s.best),tone(s.best||0)],['Worst trade',m(s.worst),tone(s.worst||0)],['Average hold',s.hold==null?'\u2013':span(s.hold)]]
  .forEach((k,i)=>{const cw=304,x=1070+(i%3)*(cw+16),y=168+Math.floor(i/3)*138;rr(g,x,y,cw,124,22,BOX);txt(g,k[0],x+22,y+46,F(500,34),SOFT);txt(g,k[1],x+22,y+100,F(700,46),k[2]||INK);});
}
const wait=()=>M.life<90?'after 90 days':'\u2013', m$=v=>v==null?'\u2013':pl(v);
function table(g,w,cols,y0,bh){ cols.forEach((c,i)=>{const cw=(w-200)/4,x=70+i*(cw+20),st=(bh-74)/10;rr(g,x,y0,cw,bh,26,BOX);txt(g,c[0],x+24,y0+52,F(700,40),WARM);c[1].forEach((r,k)=>{const y=y0+108+k*st;txt(g,r[0],x+24,y,F(500,33),SOFT);txt(g,r[1],x+cw-24,y,F(700,36),r[2]===undefined?INK:tone(r[2]||0),'right');});}); }
const tradeCols=s=>[['Closed trades',[['Trades',s.n],['Win rate',s.n?num(s.win,0)+'%':'\u2013'],['Profit factor',num(s.pf)],['Total won',m$(s.gw),s.gw],['Total lost',m$(-s.gl),-s.gl],['Buys won',s.buys],['Sells won',s.sells],['Wins in a row',s.ws],['Losses in a row',s.ls],['Trades a week',num(s.n/Math.max(1,M.life/7),1)]]],
  ['Averages and costs',[['Per trade',m$(s.exp),s.exp],['In R ('+s.rn+(s.rn==1?' trade)':' trades)'),s.r==null?'\u2013':num(s.r)+' R',s.r],['Average win',m$(s.avgW),s.avgW],['Average loss',m$(s.avgL),s.avgL],['Win / loss size',num(s.pay)],['Best trade',m$(s.best),s.best],['Worst trade',m$(s.worst),s.worst],['Average hold',s.hold==null?'\u2013':span(s.hold)],['Commission',m$(s.fees),s.fees],['Swap',m$(s.swap),s.swap]]]];
const vol=q=>q.vol==null?'\u2013':num(q.vol,1)+'%';
function drawStats(g,w,h){
  const s=M.s,q=M.q,n=M.days.length-1; rr(g,0,0,w,h,56,PANEL);txt(g,'Account statistics',70,98,F(700,60),INK);
  txt(g,n<60?'only '+n+' trading days so far: the ratios will still move a lot':n+' trading days',w-70,98,F(500,38),SOFT,'right');
  table(g,w,[['Profit',[['On balance',pct(M.balp/M.base*100),M.balp],['On equity',pct(M.eqp/M.base*100),M.eqp],['Today',m$(M.today),M.today],['This week',m$(M.week),M.week],['This month',m$(M.month),M.month],['This year',m$(M.yr),M.yr],['Per year',M.year==null?wait():pct(M.year,1),M.year||0],['Best day',m$(M.best),M.best],['Worst day',m$(M.worst),M.worst],['Days up',num(M.up,0)+'%']]],
   ['Risk',[['Sharpe',num(q.sharpe)],['Sortino',num(q.sortino)],['Calmar',M.year==null?wait():num(M.year/M.mdd)],['Recovery factor',num(M.eqp/(M.peak*M.mdd/100))],['SQN',num(s.sqn)],['Volatility a year',vol(q)],['Biggest equity dip',num(M.mdd)+'%'],['Biggest balance dip',num(M.bd)+'%'],['Below peak now',num(M.dd)+'%'],['Longest below peak',num(M.under,0)+' d']]],...tradeCols(s)],136,h-190);
}
function drawFull(g,w,h,s){ // the same table for one strategy
  const q=s.ps;table(g,w,[['Profit',[['Closed profit',m$(s.net),s.net],['Open now',s.on?pl(s.open):'none',s.on?s.open:0],['Of the account',pct(s.net/M.base*100),s.net],['Today',m$(q.today),q.today],['This week',m$(q.week),q.week],['This month',m$(q.month),q.month],['This year',m$(q.year),q.year],['Best day',m$(q.best),q.best],['Worst day',m$(q.worst),q.worst],['Months up',q.mu]]],
   ['Risk',[['Sharpe',num(s.sharpe)],['Sortino',num(s.sortino)],['SQN',num(s.sqn)],['Recovery factor',s.dip?num(s.net/s.dip):'\u2013'],['Volatility a year',vol(s)],['Biggest dip',s.n?usd(-s.dip):'\u2013',-s.dip],['Dip, % of account',num(s.dip/M.base*100)+'%'],['Below peak now',s.n?usd(-q.below):'\u2013',-q.below],['Longest below peak',num(q.under,0)+' d'],['Last trade',q.last]]],...tradeCols(s)],168,h-210);
}let cal={mode:'month',y:0,m:0,d:''};
function drawCalendar(g,w,h,zone){
  rr(g,0,0,w,h,56,PANEL); const re=o=>()=>{Object.assign(cal,o);queue.add(S.calendar);}, day=d=>M.cal[d], pre=cal.y+'-'+String(cal.m+1).padStart(2,'0');
  const total=k=>{let v=0,n=0;for(const d in M.cal)if(d.startsWith(k)){v+=M.cal[d].v;n+=M.cal[d].n;}return {v,n};}, before=k=>{let b=M.base;for(const d in M.cal)if(d<k)b+=M.cal[d].v;return b;};
  const fill=(x,y,cw,ch,v,max)=>{rr(g,x,y,cw,ch,18,BOX);if(v){g.globalAlpha=.18+.42*Math.min(1,Math.abs(v)/max);rr(g,x,y,cw,ch,18,v>0?'#2f9c68':'#c24d42');g.globalAlpha=1;}};
  const head=(t,k,step)=>{const q=total(k);txt(g,t,70,106,F(700,60),INK);const tw=g.measureText(t).width;txt(g,q.n?pl(q.v)+'  '+pct(q.v/before(k)*100):'no closed trades',70+tw+36,106,F(700,50),q.n?tone(q.v):SOFT);
    btn(g,zone,w-660,44,210,84,cal.mode=='year'?'Month':'Year',re({mode:cal.mode=='year'?'month':'year'}));btn(g,zone,w-430,44,170,84,'Prev',step(-1));btn(g,zone,w-240,44,170,84,'Next',step(1));};
  if(cal.mode=='day'){
    const c=day(cal.d),t=c?c.t:[],D=new Date(cal.d+'T00:00:00Z');txt(g,D.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}),70,106,F(700,56),INK);btn(g,zone,w-280,44,210,84,'Back',re({mode:'month'}));
    txt(g,t.length+(t.length==1?' closed trade, ':' closed trades, ')+pl(c?c.v:0,2),70,180,F(700,44),tone(c?c.v:0));
    t.slice(0,9).forEach((x,i)=>{const y=212+i*72;rr(g,70,y,w-140,62,18,BOX);txt(g,clock(x.out),96,y+44,F(500,38),SOFT);txt(g,x.strat||'Other',280,y+44,F(600,40),INK);txt(g,x.side+' '+x.li+' '+x.sym,760,y+44,F(500,38),INK);txt(g,span((x.out-x.in)/36e5),1330,y+44,F(500,38),SOFT);txt(g,pl(x.net,2),w-100,y+44,F(700,42),tone(x.net),'right');});
    if(t.length>9)txt(g,'and '+(t.length-9)+' more',70,h-20,F(500,34),SOFT);return;}
  if(cal.mode=='year'){
    head(String(cal.y),String(cal.y),s=>re({y:cal.y+s}));const q=MON.map((_,i)=>total(cal.y+'-'+String(i+1).padStart(2,'0'))),max=Math.max(1,...q.map(x=>Math.abs(x.v)));
    MON.forEach((n,i)=>{const cw=(w-140-60)/4,ch=218,x=70+(i%4)*(cw+20),y=166+Math.floor(i/4)*(ch+18),k=cal.y+'-'+String(i+1).padStart(2,'0'),c=q[i];fill(x,y,cw,ch,c.v,max);txt(g,n,x+26,y+54,F(600,42),INK);
      if(c.n){txt(g,pl(c.v),x+26,y+126,F(700,58),INK);txt(g,pct(c.v/before(k)*100)+', '+c.n+(c.n==1?' trade':' trades'),x+26,y+180,F(500,38),SOFT);}else txt(g,'\u2013',x+26,y+124,F(600,48),SOFT);zone(x,y,cw,ch,re({mode:'month',m:i}));});return;}
  head(MON[cal.m]+' '+cal.y,pre,s=>()=>{const t=cal.y*12+cal.m+s;re({y:Math.floor(t/12),m:t%12})();});
  const n=new Date(Date.UTC(cal.y,cal.m+1,0)).getUTCDate(),weeks=[];for(let d=1;d<=n;d++){const k=pre+'-'+String(d).padStart(2,'0'),c=wday(k);if(!weeks.length||(c==0&&d>1))weeks.push({v:0,n:0,d:[]});const W=weeks[weeks.length-1],q=day(k);if(q){W.v+=q.v;W.n+=q.n;}W.d.push([c,k,d]);}
  const rows=weeks.filter(W=>W.d.some(x=>x[0]<5)||W.n),cw=(w-140-5*14)/6,ch=(h-200-46)/rows.length-14,max=Math.max(1,...Object.keys(M.cal).filter(k=>k.startsWith(pre)).map(k=>Math.abs(M.cal[k].v)));
  ['Mon','Tue','Wed','Thu','Fri','Week'].forEach((t,i)=>txt(g,t,70+i*(cw+14)+cw/2,184,F(600,36),SOFT,'center'));
  rows.forEach((W,r)=>{const y=204+r*(ch+14);W.d.forEach(([c,k,d])=>{const q=day(k);if(c>4)return;const x=70+c*(cw+14);fill(x,y,cw,ch,q?q.v:0,max);txt(g,d,x+18,y+42,F(600,34),k==M.last?WARM:SOFT);
      if(q){txt(g,q.n+(q.n==1?' trade':' trades'),x+cw-18,y+42,F(500,30),SOFT,'right');txt(g,pl(q.v),x+18,y+ch-20,F(700,48),INK);zone(x,y,cw,ch,re({mode:'day',d:k}));}if(k==M.last){g.strokeStyle=WARM;g.lineWidth=4;g.strokeRect(x+3,y+3,cw-6,ch-6);}});
    if(W.n){const x=70+5*(cw+14);txt(g,pl(W.v),x+cw/2,y+ch/2+6,F(700,46),tone(W.v),'center');txt(g,W.n+(W.n==1?' trade':' trades'),x+cw/2,y+ch/2+46,F(500,30),SOFT,'center');}});
}
function drawRisk(g,w,h){
  const lim=live.risk.ddLimit,b=live.hb,old=ageMin()>15;rr(g,0,0,w,h,56,PANEL);txt(g,'Risk',70,98,F(700,60),INK);
  const cx=430,cy=540,r=280,a0=Math.PI*.8,a1=Math.PI*2.2,at=v=>a0+(a1-a0)*Math.min(1,Math.max(.004,v/lim));g.lineCap='round';g.lineWidth=54;g.strokeStyle=LINE;g.beginPath();g.arc(cx,cy,r,a0,a1);g.stroke();
  g.strokeStyle=M.dd>lim*.6?DOWN:WARM;g.beginPath();g.arc(cx,cy,r,a0,at(M.dd));g.stroke();g.lineCap='butt';
  txt(g,num(M.dd,1)+'%',cx,cy+30,F(700,124),INK,'center');txt(g,'below the peak',cx,cy+90,F(500,42),SOFT,'center');txt(g,'Worst so far '+num(M.mdd,1)+'%',cx,cy+240,F(600,42),INK,'center');txt(g,'No new trades at '+lim+'%',cx,cy+296,F(500,40),SOFT,'center');
  const notes=live.bell||[],s=live.sys||{};
  [['Robot',old?'No news for '+Math.round(ageMin())+' min':b.breaker?'Stopped at the limit':b.state=='running'?(b.algo?'Running':'Trading is off'):b.state,old||b.breaker||b.state!='running'||!b.algo],
   ['Broker link',b.connected?'Connected, '+Math.round(b.ping)+' ms':'Disconnected',!b.connected],
   ['Market',b.market?'Open':'Closed'],
   ['Laptop',s.batt==null?'\u2013':(s.ac?'Plugged in, ':'On battery, ')+Math.round(s.batt)+'%',s.ac===false],
   ['Notices',notes.length?notes[0][3]:'None',notes.some(n=>n[1]>1)]]
  .forEach((k,i)=>{const y=136+i*146;rr(g,830,y,w-900,132,24,BOX);txt(g,k[0],864,y+48,F(500,38),SOFT);txt(g,k[1],864,y+102,F(700,46),k[2]?DOWN:INK,'left',w-970);});
}
function drawTrades(g,w,h){
  const P=live.pos,X=[80,380,650,1010,1250,1490,1730,1970];rr(g,0,0,w,h,56,PANEL);txt(g,'Open trades',80,98,F(700,60),INK);txt(g,P.length?P.length+' running, '+pl(M.open,2):'none right now',w-80,98,F(700,50),P.length?tone(M.open):SOFT,'right');
  ['Market','Trade','Strategy','In at','Now','Stop','Target','Open for'].forEach((k,i)=>txt(g,k,X[i],172,F(600,36),SOFT));txt(g,'Profit',w-110,172,F(600,36),SOFT,'right');
  P.slice(0,8).forEach((p,i)=>{const y=196+i*82,v=p[8]+p[9],q=x=>x?String(x):'none';rr(g,56,y,w-112,72,18,BOX);txt(g,p[1],X[0],y+50,F(700,42),INK);txt(g,p[2]+' '+p[3],X[1],y+50,F(600,40),INK);txt(g,p[11],X[2],y+50,F(500,40),INK,'left',340);
    [q(p[4]),q(p[7]),q(p[5]),q(p[6]),span((M.now-utc(p[10]))/36e5)].forEach((k,n)=>txt(g,k,X[3+n],y+50,F(500,38),n==1?INK:SOFT));txt(g,pl(v,2),w-90,y+50,F(700,44),tone(v),'right');});
  if(P.length>8)txt(g,'and '+(P.length-8)+' more',80,h-16,F(500,34),SOFT);
}
const S={equity:new Screen(0,78,2560,896,drawEquity),strategies:new Screen(-80,62,2048,896,drawStrategies),stats:new Screen(80,62,2048,896,drawStats),calendar:new Screen(150,62,2048,896,drawCalendar),risk:new Screen(-146,52,1720,896,drawRisk),trades:new Screen(0,78,2560,896,drawTrades)};S.trades.deskOnly=true;
const PLACES=[['equity','Equity',0],['stats','Statistics',80],['strategies','Strategies',-80],['calendar','Calendar',150],['risk','Risk',-146]];
// ==== a window onto your real table: a soft-edged patch where the room is wiped away, so the headset's cameras show
// the keyboard and mouse. It hangs on the rig (real-world coordinates) and an anchor keeps it on the table, also next time ====
const TBL={w:.9,d:.45,id:'',on:true,ready:false,ask:false,make:false,anchor:null},tblSize=new THREE.Vector2(1,.55);
try{const q=JSON.parse(localStorage.getItem('vrroom-table')||'null');if(q&&q.w>0&&q.d>0){TBL.w=q.w;TBL.d=q.d;TBL.id=q.id||'';TBL.on=q.on!==false;}}catch(e){}
const saveTbl=()=>{try{localStorage.setItem('vrroom-table',JSON.stringify({w:TBL.w,d:TBL.d,id:TBL.id,on:TBL.on}));}catch(e){}};
const tblG=new THREE.Group();tblG.visible=false;rig.add(tblG);
const sheet=(shade,o)=>{const m=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.ShaderMaterial(Object.assign({transparent:true,depthTest:false,depthWrite:false,side:THREE.DoubleSide,uniforms:{size:{value:tblSize}},
  vertexShader:'varying vec2 u;void main(){u=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'uniform vec2 size;varying vec2 u;void main(){vec2 q=abs(u*size)-size*.5+.07;float d=length(max(q,0.))+min(max(q.x,q.y),0.)-.07;'+shade+'}'},o)));m.rotation.x=-Math.PI/2;m.renderOrder=10;m.frustumCulled=false;tblG.add(m);return m;};
const hole=sheet('gl_FragColor=vec4(0.,0.,0.,1.-smoothstep(-.05,0.,d));',{blending:THREE.CustomBlending,blendEquation:THREE.AddEquation,blendSrc:THREE.ZeroFactor,blendDst:THREE.OneMinusSrcAlphaFactor}); // wipes colour and opacity
const rim=sheet('float a=smoothstep(-.016,-.012,d)*(1.-smoothstep(-.004,0.,d));gl_FragColor=vec4(1.,.85,.66,a);',{});rim.visible=false;
class Card{ // a small flat sign with buttons
  constructor(w,h,wide,parent,draw){this.w=w;this.h=h;this.draw=draw;this.zones=[];this.tex=canvasTex(w,h);this.mesh=new THREE.Mesh(new THREE.PlaneGeometry(wide,wide*h/w),new THREE.MeshBasicMaterial({map:this.tex,transparent:true,depthTest:false,depthWrite:false}));this.mesh.renderOrder=12;this.mesh.visible=false;this.mesh.userData.screen=this;parent.add(this.mesh);}
  paint(){const g=this.tex.image.getContext('2d');this.zones=[];g.clearRect(0,0,this.w,this.h);this.draw(g,this.w,this.h,(x,y,w,h,f)=>this.zones.push({x,y,w,h,f}));this.tex.needsUpdate=true;}
  at(uv){const x=uv.x*this.w,y=(1-uv.y)*this.h;return this.zones.find(z=>x>=z.x&&x<=z.x+z.w&&y>=z.y&&y<=z.y+z.h);}
}
const plate=new Card(560,110,.3,tblG,(g,w,h,zone)=>{btn(g,zone,10,16,262,78,'Move',askTable,false);btn(g,zone,288,16,262,78,'Hide',myTable,false);});plate.mesh.rotation.x=-.9;
const guide=new Card(1400,640,.95,rig,(g,w,h,zone)=>{rr(g,0,0,w,h,56,'#160c22');txt(g,'Show my table',70,110,F(700,68),INK);
  ['1. Put the controller (or your fingertips) on the','    table, at one corner of the part you want to see.','2. Hold the trigger (or pinch) and move to the','    opposite corner.','3. Let go.'].forEach((r,i)=>txt(g,r,70,200+i*62,F(500,48),i%2&&i<4?SOFT:INK));btn(g,zone,w-370,h-140,300,96,'Cancel',()=>endAsk());});
const worldOn=()=>!(R.xr.isPresenting&&arNow&&(myRoom||TBL.ask));let arNow=false;
// ==== the laptop's screen: a live picture sent straight from the laptop (share.html there), view only; it hangs in front of you ====
const LAP={on:false,k:1,yaw:0,y:1.3,eye:null,link:null,pc:null,n:'',id:'',vid:null,tex:null,say:'',wait:0,gen:0},LW=[1.1,1.5,2,2.6],LD=1.35;
try{const q=+localStorage.getItem('vrroom-laptop');if(LW[q]&&localStorage.getItem('vrroom-laptop')!==null)LAP.k=q;}catch(e){}
const lapG=new THREE.Group();lapG.visible=false;rig.add(lapG);lapG.rotation.order='YXZ';
const lapView=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({color:'#ffffff'}));lapView.visible=false;lapView.userData.screen={at:()=>null};lapG.add(lapView);
const lapMove=()=>0; // held, not clicked: the screen follows the pointer
const lapBar=new Card(1500,130,.9,lapG,(g,w,h,zone)=>{btn(g,zone,10,15,420,100,'Hold to move',lapMove,false);btn(g,zone,450,15,330,100,'Smaller',()=>lapSize(-1),false);btn(g,zone,800,15,330,100,'Bigger',()=>lapSize(1),false);btn(g,zone,1150,15,330,100,'Close',laptop,false);});
const lapNote=new Card(1400,788,1.3,lapG,(g,w,h)=>{rr(g,0,0,w,h,56,'#160c22');txt(g,'Laptop screen',70,130,F(700,76),INK);LAP.say.split('\n').forEach((r,i)=>txt(g,r,70,250+i*76,F(500,52),i?SOFT:WARM));});
const HOWTO='Waiting for your laptop\nOn the laptop:\n1. Open "Share screen to VR" on the desktop.\n2. Press Share my screen.\n3. Choose the entire screen.\nIt then shows here by itself.';
function lapTell(s){LAP.say=s;if(LAP.on){lapNote.paint();lapNote.mesh.visible=!LAP.tex;}}
function layLap(){const a=LAP.vid&&LAP.vid.videoWidth?LAP.vid.videoHeight/LAP.vid.videoWidth:9/16,w=LW[LAP.k],h=LAP.tex?w*a:1.3*788/1400,e=LAP.eye;lapView.scale.set(w,w*a,1);lapBar.mesh.position.set(0,h/2+.07,.01);
  lapG.position.set(e.x+Math.sin(LAP.yaw)*LD,LAP.y,e.z-Math.cos(LAP.yaw)*LD);lapG.rotation.set(Math.atan2(LAP.y-e.y,LD),-LAP.yaw,0);}
function lapSize(n){LAP.k=Math.max(0,Math.min(LW.length-1,LAP.k+n));try{localStorage.setItem('vrroom-laptop',LAP.k);}catch(e){}layLap();}
function laptop(){if(LAP.on){lapOff();showTabs();return;}if(!pose||CONFIG.demo)return;const p=pose.position;LAP.on=true;LAP.eye={x:p.x,y:p.y,z:p.z};LAP.yaw=headLocal();LAP.y=p.y+.14;layLap();lapBar.paint();lapBar.mesh.visible=true;lapTell('Connecting');showTabs();lapFind();}
function lapEnd(){if(LAP.pc){const p=LAP.pc;LAP.pc=null;p.close();}if(LAP.vid){LAP.vid.srcObject=null;LAP.vid=null;}if(LAP.tex){lapView.material.map=null;LAP.tex.dispose();LAP.tex=null;}lapView.visible=false;}
function lapOff(){LAP.gen++;LAP.on=false;clearTimeout(LAP.wait);lapEnd();const l=LAP.link;LAP.link=null;if(l)l.send({t:'leave'}).catch(()=>0).then(()=>setTimeout(()=>l.close(),300));lapBar.mesh.visible=lapNote.mesh.visible=false;}
async function lapFind(){const gen=++LAP.gen;LAP.n=crypto.randomUUID();
  try{const l=await roomLink(keys.bits,false,lapHear);if(gen!=LAP.gen){l.close();return;}LAP.link=l;await lapAsk();}catch(e){if(gen==LAP.gen)lapTell('No connection\nThe helper service did not answer.\nPress Close, then Laptop to try again.');}}
async function lapAsk(){const l=LAP.link;if(!l)return;clearTimeout(LAP.wait);LAP.wait=setTimeout(()=>{if(LAP.link==l&&!LAP.pc){lapTell(HOWTO);lapAsk().catch(()=>0);}},5000);await l.send({t:'ask',n:LAP.n});} // asks again every 5 s until the laptop answers
async function lapHear(o){const gen=LAP.gen;try{
  if(!LAP.on)return;if(o.t=='bye'){lapEnd();layLap();lapTell(HOWTO);LAP.n=crypto.randomUUID();clearTimeout(LAP.wait);LAP.wait=setTimeout(()=>lapAsk().catch(()=>0),4000);}
  else if(o.t=='offer'){if(LAP.pc&&LAP.id==o.id)return;lapEnd();const pc=peer();LAP.pc=pc;LAP.id=o.id;clearTimeout(LAP.wait);
    LAP.wait=setTimeout(()=>{if(LAP.pc==pc&&!LAP.tex)lapTell('The laptop answered, but its picture\ndoes not arrive. The headset and the laptop\nmust be on the same Wi-Fi.');},15000);
    pc.ontrack=e=>{const v=document.createElement('video');v.muted=v.playsInline=v.autoplay=true;v.srcObject=new MediaStream([e.track]);LAP.vid=v;v.onresize=()=>{if(LAP.vid==v)layLap();};
      v.onloadeddata=()=>{if(LAP.vid!=v)return;const x=new THREE.VideoTexture(v);x.encoding=THREE.sRGBEncoding;x.anisotropy=R.capabilities.getMaxAnisotropy();LAP.tex=x;lapView.material.map=x;lapView.material.needsUpdate=true;lapView.visible=true;lapNote.mesh.visible=false;layLap();};v.play().catch(()=>0);};
    pc.onconnectionstatechange=()=>{if(LAP.pc==pc&&pc.connectionState=='failed'){const had=!!LAP.tex;lapEnd();layLap();lapTell(had?'Connection lost, trying again':'The laptop answered, but its picture\ndoes not arrive. The headset and the laptop\nmust be on the same Wi-Fi.');LAP.n=crypto.randomUUID();if(had)lapAsk().catch(()=>0);}};
    await pc.setRemoteDescription({type:'offer',sdp:o.sdp});await pc.setLocalDescription(await pc.createAnswer());await gathered(pc);for(let i=0;i<4&&LAP.pc==pc&&gen==LAP.gen&&pc.connectionState!='connected';i++){await LAP.link.send({t:'answer',id:o.id,sdp:pc.localDescription.sdp});await new Promise(r=>setTimeout(r,2500));}}
  }catch(e){if(gen==LAP.gen)lapTell('Could not connect\n'+e.message);}}
function lapFrame(){lapG.visible=LAP.on&&!TBL.ask&&!picker.on;for(const h of hands)if(h.lap){const a=rayAngles(h.c);LAP.yaw=h.lap.yaw+wrap((a.yaw-h.lap.a.yaw)*180/Math.PI)*Math.PI/180;LAP.y=Math.max(.6,Math.min(3,h.lap.y+(a.up-h.lap.a.up)*LD));layLap();}}
const rayAngles=c=>{const d=new THREE.Vector3(0,0,-1).applyQuaternion(c.quaternion);return {yaw:Math.atan2(d.x,-d.z),up:Math.atan2(d.y,Math.hypot(d.x,d.z))};};

function layTable(){tblSize.set(TBL.w+.1,TBL.d+.1);hole.scale.set(tblSize.x,tblSize.y,1);rim.scale.copy(hole.scale);plate.mesh.position.set(0,.03,-tblSize.y/2-.05);}
function showTable(){const y=R.xr.isPresenting&&arNow&&TBL.ready&&TBL.on&&!TBL.ask;tblG.visible=hole.visible=plate.mesh.visible=y;rim.visible=false;if(y){layTable();plate.paint();}}
function myTable(){if(!arNow)return;if(TBL.ready){TBL.on=!TBL.on;saveTbl();showTable();showTabs();}else askTable();}
function askTable(){ // the room steps aside so you see the real table while you mark it
  if(!pose||!arNow)return;TBL.ask=true;ring.visible=tableG.visible=false;picker.on=picker.mesh.visible=false;world.visible=worldOn();showTable();
  const a=headLocal(),p=pose.position;guide.mesh.position.set(p.x+Math.sin(a)*1.2,p.y-.05,p.z-Math.cos(a)*1.2);guide.mesh.rotation.y=-a;guide.paint();guide.mesh.visible=true;}
function endAsk(){TBL.ask=false;hands.forEach(h=>h.from=null);guide.mesh.visible=false;ring.visible=true;tableG.visible=!desk&&!!M;world.visible=worldOn();showTable();showTabs();}
function spanTable(a,b,h,done){ // the patch between two touched corners, square to where you look; a single tap gives a usual keyboard and mouse size
  const x=b.x-a.x,z=b.z-a.z;let w=Math.abs(x*Math.cos(h)+z*Math.sin(h)),d=Math.abs(x*Math.sin(h)-z*Math.cos(h));const tap=w<.15||d<.1;if(tap&&done){w=.9;d=.45;}
  TBL.w=Math.max(.05,Math.min(2.4,w));TBL.d=Math.max(.05,Math.min(1.4,d));tblG.position.set((a.x+b.x)/2,Math.min(a.y,b.y)-.02,(a.z+b.z)/2);tblG.quaternion.setFromEuler(new THREE.Euler(0,-h,0));layTable();
  if(done){TBL.ready=TBL.on=true;TBL.make=true;saveTbl();endAsk();}else{tblG.visible=rim.visible=true;hole.visible=plate.mesh.visible=false;}}
function overTable(c){ // a hand at the keyboard: its pinches are typing, not clicks
  if(!tblG.visible||TBL.ask)return false;const p=c.position.clone().sub(tblG.position).applyQuaternion(tblG.quaternion.clone().invert());return Math.abs(p.x)<TBL.w/2+.05&&Math.abs(p.z)<TBL.d/2+.05&&p.y>-.1&&p.y<.15;}
function keepTable(xf){ // every frame: follow the anchor
  const ref=R.xr.getReferenceSpace(),ses=R.xr.getSession();
  if(TBL.make){TBL.make=false;const old=TBL.anchor,oldId=TBL.id;TBL.anchor=null;TBL.id='';saveTbl();try{if(old)old.delete();}catch(e){}if(oldId&&ses.deletePersistentAnchor)Promise.resolve(ses.deletePersistentAnchor(oldId)).catch(()=>0);
    if(xf.createAnchor){const p=tblG.position,q=tblG.quaternion;try{xf.createAnchor(new XRRigidTransform({x:p.x,y:p.y,z:p.z},{x:q.x,y:q.y,z:q.z,w:q.w}),ref).then(async a=>{if(TBL.ask||TBL.make||ses!==R.xr.getSession()){a.delete();return;}TBL.anchor=a;if(a.requestPersistentHandle){TBL.id=await a.requestPersistentHandle();saveTbl();}}).catch(()=>0);}catch(e){}}}
  if(TBL.anchor&&!TBL.ask){const p=xf.getPose(TBL.anchor.anchorSpace,ref);if(p){const a=p.transform.position,q=p.transform.orientation;tblG.position.set(a.x,a.y,a.z);tblG.quaternion.set(q.x,q.y,q.z,q.w);if(!TBL.ready){TBL.ready=true;showTable();showTabs();}}}
  for(const h of hands)if(h.from)spanTable(h.from,h.c.position,h.yaw,false);}
function recallTable(ses){TBL.ready=false;TBL.anchor=null;if(TBL.id&&ses.restorePersistentAnchor)Promise.resolve(ses.restorePersistentAnchor(TBL.id)).then(a=>{if(!TBL.ready)TBL.anchor=a;}).catch(()=>0);} // not found (another room): the button asks again

// over each screen, in the headset only: buttons that turn you to another screen
// the last one opens the choice of background
const tabs=PLACES.map(p=>{const s=new Screen(p[2],63,2240,120,(g,w,h,zone)=>{PLACES.forEach((q,i)=>btn(g,zone,8+i*248,20,236,80,q[1],()=>slideTo(q[0]),q==p));btn(g,zone,1248,20,236,80,'Desk',()=>setDesk(true),false);btn(g,zone,1496,20,236,80,'Background',()=>openPicker(p[2]+ringDeg),false);if(arNow)btn(g,zone,1744,20,236,80,'My table',myTable,TBL.ready&&TBL.on);if(!CONFIG.demo)btn(g,zone,1992,20,236,80,'Laptop',laptop,LAP.on);},{r:4.25,high:.26,y:3.5});s.paint();s.mesh.visible=false;return s;});

const picker=new Screen(0,52,1720,900,drawPicker,{r:3.5,high:1.75,y:2.2,fixed:true});picker.on=false;const paint0=picker.paint;picker.paint=function(){paint0.call(this);this.mesh.visible=this.on;};
(async()=>{try{const x=await box(o=>o.get('photo'));if(x)await takePhoto(x);}catch(e){}queue.add(picker);setPlace(savedPlace);})();

// ==== swiping: the boards in the order they stand round you ====
const ORDER=[...PLACES].sort((a,b)=>a[2]-b[2]), wrap=d=>((d+180)%360+360)%360-180;
let ringDeg=0, ringTo=0, held=false; // how far the boards are turned to the right, and where they are going
const nearest=deg=>ORDER.reduce((a,b)=>Math.abs(wrap(b[2]-deg))<Math.abs(wrap(a[2]-deg))?b:a);
const beside=(p,n)=>ORDER[(ORDER.indexOf(p)+n+ORDER.length)%ORDER.length];
const front=()=>{const a=pose?wrap((headYaw()-rig.rotation.y)*180/Math.PI):0;return Math.abs(a)<45?0:a;}; // where you are looking; about straight ahead = straight ahead
function slideTo(id){ if(desk)return; const p=PLACES.find(q=>q[0]==id);ringTo=ringDeg+wrap(front()-p[2]-ringDeg); }

// ==== desk layout: two rows of three monitors on a curved desk, like a PC with several screens ====
const SIZES=[.78,1,1.2,1.4], GAP=.035, FAR=2.2, LOW=.92; // monitor heights in metres to choose from, gap, distance to the middle one, lowest edge
let sizeNo=1;try{const q=localStorage.getItem('vrroom-size');if(q!==null&&SIZES[+q])sizeNo=+q;}catch(e){}
let MH=SIZES[sizeNo], DR=4.05*MH, DZ=DR-FAR; // height, radius of the curve (bigger screens = flatter curve, so the outer ones never end up beside you), its centre
const deskG=new THREE.Group();deskG.visible=false;ring.add(deskG);
function resize(step){ const n=Math.max(0,Math.min(SIZES.length-1,sizeNo+step));if(n==sizeNo)return;sizeNo=n;MH=SIZES[n];DR=4.05*MH;DZ=DR-FAR;try{localStorage.setItem('vrroom-size',n);}catch(e){}
  deskG.traverse(o=>{if(o.geometry)o.geometry.dispose();});deskG.clear();for(const k in S)S[k].deskGeo.dispose();const at=ringDeg;deskParts();setDesk(true,true);ringDeg=ringTo=at; }
const DESK={stats:[-1,1],equity:[0,1],calendar:[1,1],strategies:[-1,0],trades:[0,0],risk:[1,0]}, DORDER=Object.keys(DESK);
function deskParts(){
  const arc=k=>MH*S[k].w/S[k].h/DR, dark=new THREE.MeshBasicMaterial({color:lin('#08080a'),side:THREE.BackSide}),metal=new THREE.MeshStandardMaterial({color:lin('#2b2b2f'),roughness:.4,metalness:.3});
  const shell=(r,h,a,len)=>new THREE.CylinderGeometry(r,r,h,48,1,true,Math.PI-a-len/2,len);
  for(const k of DORDER){const [c,row]=DESK[k],len=arc(k),a=c*(arc('equity')/2+GAP/DR+len/2),y=LOW+MH/2+row*(MH+GAP),b=new THREE.Mesh(shell(DR+.012,MH+.026,a,len+.026/DR),dark);
    S[k].ringGeo=S[k].ringGeo||S[k].mesh.geometry;S[k].deskGeo=shell(DR,MH,a,len);S[k].spot={a,y,x:DR*Math.sin(a),z:DZ-DR*Math.cos(a),wide:MH*S[k].w/S[k].h};b.position.set(0,y,DZ);deskG.add(b);
    if(!row){const r=DR+.07,x=r*Math.sin(a),z=DZ-r*Math.cos(a),post=new THREE.Mesh(new THREE.CylinderGeometry(.03,.03,MH*1.6,20),metal),foot=new THREE.Mesh(new THREE.CylinderGeometry(.16,.17,.016,40),metal);post.position.set(x,.76+MH*.8,z);foot.position.set(x,.768,z);deskG.add(post,foot);}}
  const sh=new THREE.Shape(),A=.98,ro=DR+.3,ri=DR-1.25;sh.absarc(0,0,ro,Math.PI/2-A,Math.PI/2+A,false);sh.absarc(0,0,ri,Math.PI/2+A,Math.PI/2-A,true);
  const wood=woodT.clone();wood.wrapS=wood.wrapT=THREE.RepeatWrapping;wood.repeat.set(.7,.7);wood.rotation=Math.PI/2;wood.needsUpdate=true;
  const top=new THREE.Mesh(new THREE.ExtrudeGeometry(sh,{depth:.04,bevelEnabled:true,bevelSize:.006,bevelThickness:.006,bevelSegments:2,curveSegments:64}),new THREE.MeshStandardMaterial({map:wood,roughness:.45}));top.rotation.x=-Math.PI/2;top.position.set(0,.714,DZ);deskG.add(top);
  [-.8,-.27,.27,.8].forEach(a=>{const r=DR-.45,m=new THREE.Mesh(new THREE.BoxGeometry(.06,.71,.9),metal);m.position.set(r*Math.sin(a),.355,DZ-r*Math.cos(a));m.rotation.y=-a;deskG.add(m);});
  const fl=new THREE.Shape();fl.absarc(0,0,ro+.25,Math.PI/2-A-.08,Math.PI/2+A+.08,false);fl.absarc(0,0,ri-.2,Math.PI/2+A+.08,Math.PI/2-A-.08,true);
  const shade=new THREE.Mesh(new THREE.ShapeGeometry(fl,48),new THREE.MeshBasicMaterial({color:'#000000',transparent:true,opacity:.32,depthWrite:false}));shade.rotation.x=-Math.PI/2;shade.position.set(0,.007,DZ);deskG.add(shade);
}
// the desk's own buttons, on the desk in front of the screens (headset only; the page has the same ones at the top)
const bar=new Screen(0,101.9,2830,170,(g,w,h,zone)=>{let x=60;[['Bigger',340,()=>resize(1),sizeNo<SIZES.length-1],['Smaller',340,()=>resize(-1),sizeNo>0],['Background',450,()=>openPicker(ringDeg),true],['Boards around me',630,()=>setDesk(false),true],['My table',400,myTable,arNow],['Laptop',330,laptop,!CONFIG.demo]].forEach(b=>{g.globalAlpha=b[3]?1:.45;btn(g,zone,x,25,b[1],120,b[0],b[2]);g.globalAlpha=1;x+=b[1]+40;});},{r:1.5,high:.16,y:.87});
function showTabs(on=R.xr.isPresenting){ [...tabs,bar].forEach(s=>{const w=on&&(s==bar)==desk;if(w)s.paint();s.mesh.visible=w;}); }
function setDesk(on,stay){
  if(!S.equity.deskGeo)deskParts();desk=on;try{localStorage.setItem('vrroom-layout',on?'desk':'ring');}catch(e){}
  for(const k in S){const s=S[k];s.mesh.geometry=on?s.deskGeo:s.ringGeo;s.mesh.position.set(0,on?s.spot.y:2.3,on?DZ:0);if(s.deskOnly&&!on)s.mesh.visible=false;}
  deskG.visible=on;tableG.visible=!on&&!!M;ringDeg=ringTo=0;ring.rotation.y=0;picker.on=false;picker.mesh.visible=false;picker.mesh.scale.setScalar(on?.5:1);picker.mesh.position.y=on?EYE+.1:2.2;
  if(M)queue.add(S.trades);showTabs();$('lay').textContent=on?'Boards around me':'Desk with 6 screens';$('all').hidden=$('big').hidden=$('small').hidden=!on;$('big').disabled=sizeNo==SIZES.length-1;$('small').disabled=sizeNo==0;if(!R.xr.isPresenting)go(on?(DESK[view]&&stay?view:'all'):'equity',true);
}

// ==== table of open trades ====
let cols=[],card=null,chosen='';
var woodT;{ let q=7;const rnd=()=>(q=(q*16807)%2147483647)/2147483647,put=(m,y)=>{m.position.set(0,y,-1.75);tableG.add(m);return m;};
  const wood=woodT=paint(1024,1024,(g,w)=>{g.fillStyle='#4a2f20';g.fillRect(0,0,w,w);for(let b=0;b<8;b++){g.fillStyle=['#52341f','#432a1b','#4d3122'][b%3];g.fillRect(b*128,0,127,w);} // walnut planks with grain
    for(let i=0;i<900;i++){const x=rnd()*w,a=rnd()*5;g.strokeStyle=rnd()<.6?'rgba(28,15,8,'+(.1+rnd()*.25)+')':'rgba(150,100,62,'+(.05+rnd()*.13)+')';g.lineWidth=.6+rnd()*2;g.beginPath();g.moveTo(x,0);g.bezierCurveTo(x+a*3,w*.3,x-a*3,w*.7,x+a,w);g.stroke();}});
  const top=new THREE.MeshStandardMaterial({map:wood,roughness:.45}),edge=new THREE.MeshStandardMaterial({color:lin('#3a2417'),roughness:.5}),metal=new THREE.MeshStandardMaterial({color:lin('#2b2b2f'),roughness:.4,metalness:.3});
  put(new THREE.Mesh(new THREE.CylinderGeometry(.92,.9,.045,96),[edge,top,edge]),.8);put(new THREE.Mesh(new THREE.CylinderGeometry(.05,.05,.76,32),metal),.4);put(new THREE.Mesh(new THREE.CylinderGeometry(.34,.36,.025,64),metal),.0125);
  const sh=put(new THREE.Mesh(new THREE.PlaneGeometry(2.7,2.7),new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,map:paint(256,256,(g,w)=>{const r=g.createRadialGradient(128,128,20,128,128,128);r.addColorStop(0,'rgba(0,0,0,.6)');r.addColorStop(.6,'rgba(0,0,0,.35)');r.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=r;g.fillRect(0,0,w,w);})})),.006);sh.rotation.x=-Math.PI/2;tableG.visible=false; }const items=new THREE.Group();tableG.add(items);
function buildTable(){
  items.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material){if(o.material.map)o.material.map.dispose();o.material.dispose();}});items.clear();cols=[];card=null;tableG.visible=!desk&&!TBL.ask;
  const P=live.pos.slice(0,18),per=P.length>12?6:P.length>7?Math.ceil(P.length/2):7,rows=Math.ceil(P.length/per),max=Math.max(1,...P.map(p=>Math.abs(p[8]+p[9])));
  const label=(w,h,x,y,z,tex,tilt)=>{const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({transparent:true,map:tex}));m.position.set(x,y,z);m.rotation.x=tilt;items.add(m);return m;};
  if(!P.length){label(.9,.16,0,.87,-1.7,paint(1080,192,(g,w,h)=>txt(g,'No open trades',w/2,126,F(700,100),INK,'center')),-.95);return;}
  P.forEach((p,i)=>{const r=Math.floor(i/per),k=i%per,n=Math.min(per,P.length-r*per),v=p[8]+p[9],x=(k-(n-1)/2)*(n>6?.235:.27),z=(rows==1?-1.88:-2.08)+r*.38+Math.abs(k-(n-1)/2)*.03,h=.05+.24*Math.abs(v)/max,c=v<0?DOWN:UP;
    const m=new THREE.Mesh(new THREE.CylinderGeometry(.065,.065,h,32),new THREE.MeshStandardMaterial({color:lin(c),emissive:lin(c),emissiveIntensity:.2,roughness:.3}));m.position.set(x,.826+h/2,z);m.userData.id=p[0];items.add(m);cols.push(m);
    label(.23,.11,x,.846,z+.17,paint(464,222,(g,w)=>{txt(g,p[1],w/2,88,F(700,82),INK,'center');txt(g,pl(v),w/2,184,F(700,86),c,'center');}),-.95);});
  pick(P.some(p=>p[0]==chosen)?chosen:P[0][0]);
}
function pick(id){
  chosen=id;const p=live.pos.find(q=>q[0]==id),m=cols.find(c=>c.userData.id==id);if(!p||!m)return;const v=p[8]+p[9],f=x=>x?String(x):'none';
  if(card){card.material.map.dispose();card.material.dispose();card.geometry.dispose();items.remove(card);}
  card=new THREE.Mesh(new THREE.PlaneGeometry(.68,.34),new THREE.MeshBasicMaterial({transparent:true,map:paint(1200,600,(g,w,h)=>{rr(g,0,0,w,h,60,WARM);txt(g,p[1]+'  '+pl(v,2),56,120,F(700,92),DARK,'left',w-100);txt(g,p[2]+' '+p[3]+', '+p[11],56,212,F(600,64),DARK,'left',w-100);
    txt(g,'In at '+p[4]+', now '+p[7],56,320,F(500,58),DARK);txt(g,'Stop '+f(p[5])+', target '+f(p[6]),56,408,F(500,58),DARK);txt(g,'Swap '+pl(p[9],2)+', open for '+span((M.now-utc(p[10]))/36e5),56,496,F(500,58),DARK);})}));
  card.position.set(Math.max(-.42,Math.min(.42,m.position.x)),1.29,-2.02);card.lookAt(0,1.6,.3);items.add(card);cols.forEach(c=>c.material.emissiveIntensity=c==m?.6:.2);
}

// ==== pointing: finger, mouse, controllers and hands all go through here ====
const ray=new THREE.Raycaster();
function hitRay(){ const L=(TBL.ask?[guide.mesh]:[...(lapG.visible?[lapView,lapBar.mesh,lapNote.mesh]:[]),plate.mesh,picker.mesh,...Object.values(S).map(s=>s.mesh),...tabs.map(s=>s.mesh),bar.mesh,...(desk?[]:cols)]).filter(m=>m.visible); if(card&&!desk&&!TBL.ask)L.push(card); const h=ray.intersectObjects(L)[0]; if(!h)return null;
  if(h.object===card)return {p:h.point,d:h.distance}; if(h.object.userData.id)return {p:h.point,d:h.distance,f:()=>pick(h.object.userData.id)};
  const z=h.object.userData.screen.at(h.uv);return {p:h.point,d:h.distance,f:z&&z.f,table:h.object==plate.mesh,lap:h.object.parent==lapG}; }

// ==== flat view: phone, laptop, headset browser window ====
const HOME=.3,VIEWS={equity:[0,3],strategies:[-80,6,1.25],stats:[80,6,1.25],calendar:[150,6,1.25],risk:[-146,6,1.4],trades:[0,-15,.9]};
let yaw=0,pitch=0,ty=0,tp=0,zoom=1,back=0,view='equity';const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
const nav=$('nav');[['all','All screens'],...PLACES.map(p=>[p[0],p[1]]),['trades','Trades']].forEach(p=>{const b=document.createElement('button');if(p[0]=='all'){b.id='all';b.hidden=true;}b.textContent=p[1];b.dataset.v=p[0];b.onclick=()=>{if(p[0]=='strategies'&&open){open='';queue.add(S.strategies);}if(p[0]=='calendar'&&cal.mode=='day'){cal.mode='month';queue.add(S.calendar);}go(p[0]);};nav.append(b);});
const press=v=>[...nav.children].forEach(b=>b.setAttribute('aria-pressed',b.dataset.v==v));
function go(v,jump){if(desk)return goDesk(v,jump);if(!VIEWS[v])v='equity';picker.on=false;picker.mesh.visible=false;view=v;ty=VIEWS[v][0];while(ty-yaw>180)ty-=360;while(ty-yaw<-180)ty+=360;tp=VIEWS[v][1];zoom=innerWidth<innerHeight&&VIEWS[v][2]||1;if(jump||calm){yaw=ty;pitch=tp;}press(v);size();}
function goDesk(v,jump){ // all six, or one of them close up
  if(!S[v])v='all';view=v;zoom=1;picker.on=false;picker.mesh.visible=false;const p=v=='all'?{x:0,y:LOW+MH-.12,z:-3.5}:S[v].spot,d=Math.hypot(p.x,p.z-HOME);ty=Math.atan2(p.x,HOME-p.z)*180/Math.PI;tp=Math.atan2(p.y-EYE,d)*180/Math.PI;if(jump||calm){yaw=ty;pitch=tp;}press(v);size(); }
const fitDesk=hf=>{const a=.93,r=4.05;return Math.max(0,r*Math.sin(a)*1.04/Math.tan(rad(hf/2))+(r-FAR-r*Math.cos(a))-HOME);}; // how far back to stand: the whole row fits at Medium, larger sizes reach past the edges
const deskFov=()=>{const p=S[view]&&S[view].spot;return p?2*Math.atan(p.wide*.54/Math.hypot(p.x,p.z-HOME)):0;};
function size(){if(R.xr.isPresenting)return;const w=innerWidth,h=innerHeight;R.setSize(w,h,false);cam.aspect=w/h;back=desk?(view=='all'?fitDesk(w<h?56:84):0):w<h&&view!='trades'?2.5:0;const hf=(desk&&view!='all'&&deskFov()||rad(w<h?56:84))/zoom;cam.fov=Math.min(96,2*Math.atan(Math.tan(hf/2)/cam.aspect)*180/Math.PI);cam.updateProjectionMatrix();}
addEventListener('resize',size);
const ps=new Map();let moved=0,pinch=0,flick=null;const aim=e=>{ray.setFromCamera({x:e.clientX/innerWidth*2-1,y:1-e.clientY/innerHeight*2},cam);return M?hitRay():null;};
cv.addEventListener('pointerdown',e=>{try{cv.setPointerCapture(e.pointerId);}catch(x){}ps.set(e.pointerId,[e.clientX,e.clientY]);if(ps.size==1){moved=0;flick={x:e.clientX,y:e.clientY,t:performance.now(),yaw:ty};}else flick=null;pinch=0;});
cv.addEventListener('pointermove',e=>{const p=ps.get(e.pointerId);if(!p){const h=aim(e);cv.style.cursor=h&&h.f?'pointer':'';return;}const dx=e.clientX-p[0],dy=e.clientY-p[1];ps.set(e.pointerId,[e.clientX,e.clientY]);moved+=Math.abs(dx)+Math.abs(dy);
  if(ps.size==2){const[a,b]=[...ps.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]);if(pinch){zoom=Math.max(.8,Math.min(4,zoom*d/pinch));size();}pinch=d;return;}
  if(moved>6){const k=cam.fov/innerHeight;ty-=dx*k;tp=Math.max(-60,Math.min(60,tp+dy*k));yaw=ty;pitch=tp;press('');}});
const lift=e=>{if(!ps.delete(e.pointerId))return;const f=flick,dx=f?e.clientX-f.x:0;if(M&&f&&e.type=='pointerup'&&performance.now()-f.t<500&&Math.abs(dx)>50&&Math.abs(dx)>1.5*Math.abs(e.clientY-f.y)){flick=null;if(desk){const i=DORDER.indexOf(view);go(DORDER[i<0?(dx<0?0:5):(i+(dx<0?1:5))%6]);}else go(beside(nearest(f.yaw),dx<0?1:-1)[0]);return;}if(e.type=='pointerup'&&moved<=6){const h=aim(e);if(h&&h.f)h.f();}};cv.addEventListener('pointerup',lift);cv.addEventListener('pointercancel',lift);
cv.addEventListener('wheel',e=>{e.preventDefault();zoom=Math.max(.8,Math.min(4,zoom*(e.deltaY<0?1.08:.93)));size();},{passive:false});
cv.addEventListener('keydown',e=>{const k={ArrowLeft:[-8,0],ArrowRight:[8,0],ArrowUp:[0,6],ArrowDown:[0,-6]}[e.key];if(k){e.preventDefault();ty+=k[0];tp=Math.max(-60,Math.min(60,tp+k[1]));press('');}});

// ==== headset ====
let pose=null,placed=false,latch=false,aDown=false;
const hands=[0,1].map(i=>{const c=R.xr.getController(i),l=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3(0,0,-1)]),new THREE.LineBasicMaterial({color:lin(WARM),transparent:true,opacity:.7})),dot=new THREE.Mesh(new THREE.SphereGeometry(1,16,12),new THREE.MeshBasicMaterial({color:'#ffffff',transparent:true}));
  dot.visible=false;dot.renderOrder=l.renderOrder=13;c.add(l);rig.add(c);scene.add(dot);const me={c,l,dot,grab:null,from:null,yaw:0,lap:null};
  c.addEventListener('selectstart',()=>{if(TBL.ask){const h=point(c);if(!(h&&h.f)&&!hands.some(x=>x.from)){me.yaw=headLocal();me.from=c.position.clone();}return;}const on=point(c);if(on&&on.lap){if(on.f==lapMove)me.lap={a:rayAngles(c),yaw:LAP.yaw,y:LAP.y};return;}if(!held&&!overTable(c))me.grab={a:aimDeg(c),ring:ringDeg,drag:false,by:0};});
  c.addEventListener('select',()=>{if(me.from||me.grab&&me.grab.drag)return;const h=point(c);if(h&&h.f&&(h.table||!overTable(c)))h.f();}); // a drag is not a click
  c.addEventListener('selectend',()=>{me.lap=null;if(me.from){const a=me.from;me.from=null;spanTable(a,c.position,me.yaw,true);me.grab=null;return;}const g=me.grab;me.grab=null;if(!g||!g.drag)return;held=false;if(desk){ringTo=ringDeg;return;}const was=nearest(front()-g.ring),now=nearest(front()-ringDeg);slideTo((now==was&&Math.abs(g.by)>8?beside(was,g.by<0?1:-1):now)[0]);});
  return me;});
function aimDeg(c){ // where the pointer meets the wall of boards, in degrees to the right
  c.updateWorldMatrix(true,false);const o=new THREE.Vector3().setFromMatrixPosition(c.matrixWorld),d=new THREE.Vector3(0,0,-1).transformDirection(c.matrixWorld),a=d.x*d.x+d.z*d.z,b=o.x*d.x+o.z*d.z,k=(-b+Math.sqrt(Math.max(0,b*b-a*(o.x*o.x+o.z*o.z-18.5))))/Math.max(a,1e-3);return Math.atan2(o.x+d.x*k,-(o.z+d.z*k))*180/Math.PI; }
function point(c){c.updateWorldMatrix(true,false);ray.ray.origin.setFromMatrixPosition(c.matrixWorld);ray.ray.direction.set(0,0,-1).transformDirection(c.matrixWorld);return M?hitRay():null;}
const open_=u=>window.open(u,'_blank','noopener');
const headLocal=()=>headYaw();
const headYaw=()=>{const q=pose.orientation,f=new THREE.Vector3(0,0,-1).applyQuaternion(new THREE.Quaternion(q.x,q.y,q.z,q.w));return Math.atan2(f.x,-f.z);}; // right = positive
function turnTo(deg){ // stand in the middle, facing that screen
  if(!pose)return;const a=headYaw()-rad(deg),p=pose.position;rig.rotation.y=a;rig.position.set(-(p.x*Math.cos(a)+p.z*Math.sin(a)),0,HOME-(-p.x*Math.sin(a)+p.z*Math.cos(a)));rig.updateMatrixWorld(true);}
async function enter(mode=camOk?'immersive-ar':'immersive-vr'){
  try{const s=await navigator.xr.requestSession(mode,{optionalFeatures:['local-floor','hand-tracking','anchors']});placed=false;
    s.addEventListener('end',()=>{arNow=TBL.ask=TBL.ready=TBL.make=false;TBL.anchor=null;guide.mesh.visible=false;ring.visible=true;tableG.visible=!desk&&!!M;hands.forEach(h=>h.from=h.lap=null);if(LAP.on)lapOff();lapG.visible=false;showTable();world.visible=true;showTabs(false);picker.on=false;picker.mesh.visible=false;hands.forEach(h=>h.dot.visible=false);pose=null;held=false;hands.forEach(h=>h.grab=null);ringDeg=ringTo=0;ring.rotation.y=0;rig.position.set(0,0,0);rig.rotation.y=0;rig.updateMatrixWorld(true);setTimeout(size,50);});
    await R.xr.setSession(s);arNow=mode=='immersive-ar'&&s.environmentBlendMode!='opaque';recallTable(s);showTabs(true);picker.on=false;picker.mesh.visible=false;world.visible=worldOn();
  }catch(e){note('The headset did not start: '+e.message);}
}
$('vr').onclick=()=>enter();$('big').onclick=()=>resize(1);$('small').onclick=()=>resize(-1);$('lay').onclick=()=>setDesk(!desk);$('bg').onclick=()=>openPicker(ty);
$('share').hidden=!!CONFIG.demo||/Android|iPhone|iPad|Quest/i.test(navigator.userAgent)||!(navigator.mediaDevices&&navigator.mediaDevices.getDisplayMedia);$('share').onclick=()=>open_('share.html');
if(navigator.xr){navigator.xr.isSessionSupported('immersive-vr').then(y=>$('vr').hidden=!y).catch(()=>0);navigator.xr.isSessionSupported('immersive-ar').then(y=>{camOk=y;setRoom(myRoom);}).catch(()=>0);}

function frame(t,xf){
  for(const s of queue){queue.delete(s);if(M||s==picker)s.paint();break;}
  if(R.xr.isPresenting&&xf){const vp=xf.getViewerPose(R.xr.getReferenceSpace());if(vp){pose=vp.transform;if(!placed){placed=true;turnTo(0);}
      let ax=0;for(const s of R.xr.getSession().inputSources)if(s.gamepad&&s.gamepad.axes.length>3&&Math.abs(s.gamepad.axes[2])>Math.abs(ax))ax=s.gamepad.axes[2];
      if(Math.abs(ax)>.7){if(!latch){latch=true;if(desk)ringTo-=Math.sign(ax)*40;else slideTo(beside(nearest(front()-ringTo),Math.sign(ax))[0]);}}else if(Math.abs(ax)<.3)latch=false;
      const a=[...R.xr.getSession().inputSources].some(s=>s.gamepad&&s.gamepad.buttons[4]&&s.gamepad.buttons[4].pressed);if(a&&!aDown&&camOk)setRoom(!myRoom);aDown=a;} // A or X: same switch
    for(const h of hands)if(h.grab){const g=h.grab,by=wrap(aimDeg(h.c)-g.a);if(!g.drag&&Math.abs(by)>5&&!held)g.drag=held=true;if(g.drag){g.by=by;ringDeg=ringTo=g.ring+by*1.4;}}
    keepTable(xf);lapFrame();if(!held)ringDeg+=(ringTo-ringDeg)*(calm?1:.14);ring.rotation.y=-rad(ringDeg);
    hands.forEach(h=>{let q=h.c.visible?point(h.c):null;const typing=overTable(h.c)&&!(q&&q.table);if(typing)q=null;h.l.visible=!typing;h.dot.visible=!!q;h.l.scale.z=q?q.d:2;if(q){h.dot.position.copy(q.p);h.dot.scale.setScalar(q.d*(q.f?.006:.0035));}});
  }else{yaw+=(ty-yaw)*.1;pitch+=(tp-pitch)*.1;cam.rotation.set(rad(pitch),-rad(yaw),0);cam.position.set(-Math.sin(rad(yaw))*back,1.65,HOME+Math.cos(rad(yaw))*back);}
  R.render(scene,cam);
}

// ==== start, code, refresh ====
const note=s=>{if(CONFIG.demo)return;$('note').textContent=s;$('note').hidden=!s;};
const store=(v)=>{try{v===undefined?0:v===null?localStorage.removeItem('vrroom'):localStorage.setItem('vrroom',v);return localStorage.getItem('vrroom');}catch(e){return null;}};
let shownAge='';
function show(){Object.values(S).forEach(s=>queue.add(s));buildTable();shownAge=ageText();note('Data '+ageText());}
async function refresh(){if(!keys)return;try{await load(keys);show();}catch(e){note((e.message=='busy'?'GitHub asked to wait, trying again soon. ':'No connection right now. ')+'Data '+ageText());}}
async function start(code,keep){
  const c=code.toUpperCase().replace(/[^A-Z0-9]/g,'');if(c.length!=12&&!CONFIG.demo){$('msg').textContent='The code has 12 letters and numbers.';return;}
  $('open').disabled=true;$('open').textContent='Opening';$('msg').textContent='';
  try{const k=CONFIG.demo?1:await makeKeys(c);await load(k);keys=k;if(keep&&!CONFIG.demo)store(c);const d=M.last;cal={mode:'month',y:+d.slice(0,4),m:d.slice(5,7)-1,d};
    try{await Promise.race([Promise.all([500,600,700].map(w=>document.fonts.load(F(w,40)))),new Promise(r=>setTimeout(r,2500))]);}catch(e){}
    $('gate').hidden=true;$('nav').hidden=$('xr').hidden=false;show();let dk=false;try{dk=localStorage.getItem('vrroom-layout')=='desk';}catch(e){}if(dk)setDesk(true);else go('equity',true);clearInterval(timer);if(!CONFIG.demo)timer=setInterval(refresh,5*6e4);
  }catch(e){if(e.message=='code')store(null);$('msg').textContent=e.message=='code'?'That code did not match. Check it and try again.':e.message=='busy'?'GitHub asked to wait. Try again in a few minutes.':'Could not load the data. Check the connection and try again.';}
  $('open').disabled=false;$('open').textContent='Open';
}
$('form').onsubmit=e=>{e.preventDefault();start($('code').value,$('keep').checked);};
$('lock').onclick=()=>{store(null);location.reload();};
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&ageMin()>6&&!CONFIG.demo)refresh();});
setInterval(()=>{if(M&&ageText()!=shownAge){shownAge=ageText();queue.add(S.equity);if(ageMin()>15)queue.add(S.risk);note('Data '+shownAge);}},3e4);
size();R.setAnimationLoop(frame);const saved=CONFIG.demo?'':store();if(CONFIG.demo)start('',false);else if(saved){$('code').value=saved;start(saved,true);}
}
