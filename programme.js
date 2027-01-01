/* Vue « Programme » : catalogue par humeur, planning jour par jour, export .ics.
   Dépend de catalog.js (FILMS, MOODS). Le planning est enregistré dans la base (collection « planning », un document par mois). */
(function(){
'use strict';
if(typeof FILMS==='undefined'){const m=document.getElementById('prog');if(m)m.textContent='Catalogue introuvable (catalog.js).';return}

/* ---------- données de base ---------- */
const TIER_NAMES=["Tout de suite","Très envie","Envie","Plutôt envie","Curieuse","Neutre","Plus tard","Un jour","Peu envie","Tout au fond"];
const MOOD_LABELS={L:'Léger, drôle',G:'Divas & glamour',R:'Rebelle, contre-culture',O:'Onirique, étrange',S:'Sombre, tendu',T:'Romance, mélancolie',M:'Musique, spectacle',C:'Exigeant, contemplatif'};
const MOOD_KEYS=Object.keys(MOOD_LABELS);
const SILENT_EXTRA=new Set([42,344,348]);
const MONTHS=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
const DOW=['dim.','lun.','mar.','mer.','jeu.','ven.','sam.'];
const BREAK=15, DEFAULT_T0='16:00';
const byId=new Map(FILMS.map(f=>[f[0],f]));
const $=s=>document.querySelector(s);

function h(tag,attrs,...kids){
  const e=document.createElement(tag);
  e.append=(...k)=>Element.prototype.append.apply(e,k.flat().filter(x=>x!=null&&x!==false).map(x=>x.nodeType?x:document.createTextNode(String(x))));
  if(attrs)for(const k in attrs){
    const v=attrs[k];
    if(v==null||v===false)continue;
    if(k==='class')e.className=v;
    else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);
    else if(k==='value')e.value=v;
    else if(v===true)e.setAttribute(k,'');
    else e.setAttribute(k,v);
  }
  for(const c of kids.flat()){if(c==null||c===false)continue;e.append(c.nodeType?c:document.createTextNode(String(c)))}
  return e;
}
const pad=n=>String(n).padStart(2,'0');
function ymd(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())}
function parseDay(s){const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)}
function addDays(s,n){const d=parseDay(s);d.setDate(d.getDate()+n);return ymd(d)}
function diffDays(a,b){return Math.round((parseDay(a)-parseDay(b))/864e5)}
function today(){return ymd(new Date())}
const MSHORT=['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'];
function dayLabel(s,long){const d=parseDay(s);return DOW[d.getDay()]+' '+d.getDate()+' '+(long?MONTHS[d.getMonth()]+' '+d.getFullYear():MSHORT[d.getMonth()])}
function toMin(t){const [a,b]=t.split(':').map(Number);return a*60+b}
function fmtMin(m){m=((m%1440)+1440)%1440;return pad(Math.floor(m/60))+'h'+pad(m%60)}
function fmtDur(d){if(!d)return '';const hh=Math.floor(d/60),m=d%60;return hh?(hh+' h'+(m?' '+pad(m):'')):(m+' min')}
function isSilent(f){return (f[3]<=1929&&f[0]!==11)||SILENT_EXTRA.has(f[0])}
function filmDur(f,part){const d=f[8]||100;if(!part)return d;const a=Math.floor(d/2);return part===1?a:d-a}
function names(c){return new Set(c.split(/ et | \/ /).map(x=>x.trim()).filter(Boolean))}
function inter(a,b){for(const x of a)if(b.has(x))return true;return false}
const COURL=(typeof COURANTS!=='undefined')?COURANTS:{};
const courOf=id=>((typeof COUR!=='undefined'&&COUR[id])||'').split(',').filter(Boolean);
const castOf=id=>((typeof CAST!=='undefined'&&CAST[id])||'').split(',').map(s=>s.trim()).filter(Boolean);
const norm=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const ERAS=[['','Toutes les époques'],['muet','Muet'],['1930','Années 30'],['1940','1940–1959'],['1960','1960–1979'],['1980','1980 et après']];
function metaMatch(f,o){
  if(o.era&&eraOf(f)!==o.era)return false;
  if(o.cour&&!courOf(f[0]).includes(o.cour))return false;
  if(o.dir&&![...names(f[2])].some(a=>norm(a)===norm(o.dir.trim())))return false;
  if(o.act&&!castOf(f[0]).some(a=>norm(a)===norm(o.act.trim())))return false;
  return true;
}
function eraOf(f){if(isSilent(f))return 'muet';const y=f[3];return y<1940?'1930':y<1960?'1940':y<1980?'1960':'1980'}

/* ---------- état ---------- */
let db=null, loaded=false, failed=false, plan={}, curDay=today(), tab='cal', calMonth=today().slice(0,7), calOpen=null, calAll=false, calHide=new Set();
let ranks=new Map(), undo=null, target=null, ideas=null, moodPick=new Set();
const mf={era:'',cour:'',dir:'',act:''};
const filt={cour:'',dir:'',act:'',moods:new Set(),tier:'',era:'',dur:'',kind:'',st:'all',q:'',sort:'rank'};
window.__filt=filt;
const afilt={cour:'',dir:'',act:'',moods:new Set(),tier:'',era:'',dur:'',kind:'',st:'free',q:'',sort:'rank'};
const tfilt={cour:'',dir:'',act:'',moods:new Set(),tier:'',era:'',dur:'',kind:'',st:'seen',q:'',sort:'rank'};   // modale de l'onglet TOP
const dirty=new Set(); let saveTimer=null, saving=false, statusTxt='';
const body=()=>$('#p-body');

/* ---------- classement (lu depuis la tierlist) ---------- */
function readTierState(){
  let s=null;
  try{if(window.__tlState)s=window.__tlState()}catch(e){}
  if(!s||!s.tiers||!s.tiers.some(a=>(Array.isArray(a)?a.length:String(a).length)>0)){
    try{const l=JSON.parse(localStorage.getItem('tierlist-dir-v1')||'null');if(l&&l.tiers)s=l}catch(e){}
  }
  return s;
}
let oldTier=null;   // ancienne tierlist (par films), gardée telle quelle dans les sauvegardes
window.__filmSeen=id=>{try{return !!filmState(id).seen}catch(e){return false}};
async function tlLoad(){
  try{
    const f=await db.doc('tierlist/films').get();
    if(f.exists){const d=f.data();if(d&&(d.at||0)>(tlf.at||0)){tlf={seq:(d.seq||[]).map(a=>String(a).split(',').filter(Boolean).map(Number)),moves:d.moves||{},at:d.at||0,period:perClean(d.period)};syncPeriodInputs();if(!tlf.seq.some(a=>a.length)&&!Object.keys(tlf.moves).length)tlf.seq=null;try{localStorage.setItem(TLF_LS,JSON.stringify(tlf))}catch(e){}}}
    const o=await db.doc('tierlist/state').get();if(o.exists){const d=o.data();if(d&&d.tiers)oldTier={tiers:d.tiers,n:d.n}}
    const n=await db.doc('tierlist/dir').get();
    if(n.exists){
      const d=n.data();let l=null;try{l=JSON.parse(localStorage.getItem('tierlist-dir-v1')||'null')}catch(e){}
      if(d&&d.tiers&&(!l||(d.at||0)>(l.at||0)))localStorage.setItem('tierlist-dir-v1',JSON.stringify({tiers:d.tiers.map(a=>String(a).split(',').filter(Boolean)),at:d.at||0,n:d.n}));
    }
  }catch(e){}
}
let planVer=0;   // incrémenté à chaque changement du planning ou du classement (sert au cache de icsSig)
function computeRanks(){
  planVer++;
  const m=new Map();
  const v=tlfView();
  let pos=0;
  v.seq.forEach((a,ti)=>a.forEach(id=>{if(byId.has(id)&&!m.has(id)){pos++;const d=dirOfFilm.get(id);m.set(id,{pos,rank:pos,tier:ti,dir:d?d.n:'',dk:d?d.k:''})}}));
  ranks=m;
}

/* ---------- ordre des films : calculé à partir des réalisateurs, puis retouché à la main ---------- */
const dirOfFilm=new Map();DIRS.forEach(d=>d.f.forEach(id=>{if(!dirOfFilm.has(id))dirOfFilm.set(id,d)}));
const TLF_LS='tierlist-films-v1';
let tlf={seq:null,moves:{},at:0,period:{from:null,to:null}};   // seq : id des films par rang, enregistré seulement après une retouche ; moves : film → rang (-1 = hors programme)
function perClean(p){const n=v=>{v=parseInt(v,10);return Number.isFinite(v)&&v>1800&&v<2200?v:null};return {from:n(p&&p.from),to:n(p&&p.to)}}
/* période de sortie choisie dans la Tierlist : les films hors période restent listés chez le réalisateur, mais ne sont ni classés ni programmés */
function inPeriod(id){const f=byId.get(id);if(!f)return false;const p=tlf.period||{};return !((p.from&&f[3]<p.from)||(p.to&&f[3]>p.to))}
function syncPeriodInputs(){const a=document.getElementById('pfrom'),b=document.getElementById('pto');const p=tlf.period||{};if(a&&document.activeElement!==a)a.value=p.from||'';if(b&&document.activeElement!==b)b.value=p.to||''}
function tlfLoad(){try{const l=JSON.parse(localStorage.getItem(TLF_LS)||'null');if(l)tlf={seq:Array.isArray(l.seq)?l.seq.map(a=>Array.isArray(a)?a.map(Number):String(a).split(',').filter(Boolean).map(Number)):null,moves:l.moves||{},at:l.at||0,period:perClean(l.period)}}catch(e){}}
tlfLoad();
syncPeriodInputs();
function dirTiers(){
  const s=readTierState();
  const out=Array.from({length:10},()=>[]);
  if(s&&s.tiers)s.tiers.forEach((a,i)=>{if(i<10)out[i]=Array.isArray(a)?a.slice():String(a).split(',').filter(Boolean)});
  return out;
}
function dirTierMap(dt){
  const dk=new Map(DIRS.map(d=>[d.k,d]));const m=new Map();
  dt.forEach((a,t)=>a.forEach(k=>{const d=dk.get(k);if(d)d.f.forEach(id=>{if(!m.has(id))m.set(id,t)})}));
  return m;
}
function tlfAuto(dt,moves){
  const dk=new Map(DIRS.map(d=>[d.k,d]));const own=dirTierMap(dt);
  const A=Array.from({length:10},()=>[]),up=Array.from({length:10},()=>[]),down=Array.from({length:10},()=>[]);
  dt.forEach((a,t)=>a.forEach(k=>{const d=dk.get(k);if(d)d.f.forEach(id=>{if(!(id in moves)&&!A[t].includes(id)&&inPeriod(id))A[t].push(id)})}));
  Object.keys(moves).map(Number).sort((a,b)=>a-b).forEach(id=>{
    const t=moves[id];if(!(t>=0&&t<10)||!dirOfFilm.has(id)||!inPeriod(id))return;
    (own.has(id)&&t>own.get(id)?down:up)[t].push(id);
  });
  return A.map((a,t)=>[...up[t],...a,...down[t]]);
}
function tlfMerge(auto,seq){
  return auto.map((a,t)=>{
    const want=new Set(a);const res=[];const have=new Set();
    ((seq&&seq[t])||[]).forEach(id=>{if(want.has(id)&&!have.has(id)){res.push(id);have.add(id)}});
    a.forEach((id,i)=>{
      if(have.has(id))return;
      let at=0;
      for(let k=i-1;k>=0;k--){if(have.has(a[k])){at=res.indexOf(a[k])+1;break}}
      res.splice(at,0,id);have.add(id);
    });
    return res;
  });
}
let tlfCache=null,tlfKey='';
function tlfView(){
  const dt=dirTiers();
  const key=JSON.stringify([dt,tlf.seq,tlf.moves,tlf.period]);
  if(tlfCache&&key===tlfKey)return tlfCache;
  const moves={};Object.keys(tlf.moves||{}).forEach(k=>{moves[+k]=+tlf.moves[k]});
  const seq=tlfMerge(tlfAuto(dt,moves),tlf.seq);
  const placed=new Set(seq.flat());
  const pool=[];DIRS.forEach(d=>d.f.forEach(id=>{if(!placed.has(id)&&byId.has(id)&&inPeriod(id)&&!pool.includes(id))pool.push(id)}));
  tlfKey=key;tlfCache={seq,pool,own:dirTierMap(dt)};
  return tlfCache;
}
let tlfTimer=null;
function tlfSave(){
  clearTimeout(tlfTimer);
  tlfTimer=setTimeout(async()=>{
    if(!db)return;
    try{await db.doc('tierlist/films').set({seq:(tlf.seq||[]).map(a=>a.join(',')),moves:tlf.moves,at:tlf.at,period:tlf.period})}catch(e){}
  },300);
}
window.addEventListener('pagehide',()=>{if(tlfTimer){clearTimeout(tlfTimer);tlfTimer=null;try{db&&db.doc('tierlist/films').set({seq:(tlf.seq||[]).map(a=>a.join(',')),moves:tlf.moves,at:tlf.at,period:tlf.period})}catch(e){}}});
function tlfCommit(seq,moves){
  tlf={seq:seq.map(a=>a.slice()),moves,at:Date.now(),period:tlf.period};
  try{localStorage.setItem(TLF_LS,JSON.stringify(tlf))}catch(e){}
  computeRanks();tlfSave();
  try{window.dispatchEvent(new Event('tl-films'))}catch(e){}
}
function tlfReset(){
  tlf={seq:null,moves:{},at:Date.now(),period:tlf.period};
  try{localStorage.setItem(TLF_LS,JSON.stringify(tlf))}catch(e){}
  computeRanks();tlfSave();
}
function tlfSetPeriod(from,to){
  tlf={...tlf,period:perClean({from,to}),at:Date.now()};
  try{localStorage.setItem(TLF_LS,JSON.stringify(tlf))}catch(e){}
  computeRanks();tlfSave();
  try{window.dispatchEvent(new Event('tl-period'));window.dispatchEvent(new Event('tl-films'))}catch(e){}
}
window.TLCORE={view:tlfView,commit:tlfCommit,reset:tlfReset,setPeriod:tlfSetPeriod,period:()=>({...tlf.period}),inPeriod,dirOf:id=>dirOfFilm.get(id)||null,edited:()=>!!(tlf.seq||Object.keys(tlf.moves||{}).length)};

/* ---------- planning : accès ---------- */
function nightOf(day,create){
  let n=plan[day];
  if(!n&&create){n=plan[day]={t0:DEFAULT_T0,items:[]}}
  return n;
}
function layout(day){
  const n=plan[day];if(!n)return [];
  let cur=toMin(n.t0||DEFAULT_T0);const out=[];
  n.items.forEach((it,i)=>{
    if(it.raw){
      const s=toMin(it.s.slice(11,16)),e=toMin(it.e.slice(11,16))+(it.e.slice(0,10)>it.s.slice(0,10)?1440:0);
      out.push({it,i,s,e,day});cur=e+BREAK;
    }else{
      const f=byId.get(it.f);const d=filmDur(f,it.p);
      if(it.g)cur+=it.g;
      out.push({it,i,s:cur,e:cur+d,day});cur+=d+BREAK;
    }
  });
  return out;
}
function allEntries(){
  const out=[];
  Object.keys(plan).sort().forEach(day=>{
    const L=layout(day);
    L.forEach(x=>{x.night=L;out.push(x)});
  });
  return out;
}
function filmState(id){
  let seen=false,all=true,any=false,next=null,seenOn=null;
  for(const day of Object.keys(plan).sort()){
    for(const it of plan[day].items){
      if(it.f!==id)continue;
      any=true;
      if(it.seen){seen=true;seenOn=seenOn||day}else{all=false;if(!next)next=day}
    }
  }
  const f=byId.get(id);
  return {seen:any&&all, partlySeen:seen&&!all, scheduled:next, seenOn, any, split:!!f[5]};
}
function title(f){return f[1]}
function status(t){statusTxt=t;if(/Échec|indisponible|Hors ligne/.test(t||''))toast(t)}

/* ---------- planning : persistance ---------- */
function monthDoc(mk){
  const nights={};
  Object.keys(plan).sort().forEach(d=>{if(d.startsWith(mk)&&plan[d].items.length)nights[d]=plan[d]});
  return {nights,v:1};
}
function touch(day){
  planVer++;
  dirty.add(day.slice(0,7));
  try{localStorage.setItem('planning-v1',JSON.stringify(plan))}catch(e){}
  status(db?'Enregistrement…':'Enregistré sur cet appareil seulement');
  clearTimeout(saveTimer);saveTimer=setTimeout(flush,500);
}
async function flush(){
  if(!db)return;
  if(saving){clearTimeout(saveTimer);saveTimer=setTimeout(flush,400);return}
  saving=true;
  try{
    while(dirty.size){
      const mk=[...dirty][0];dirty.delete(mk);
      await db.doc('planning/'+mk).set(monthDoc(mk));
    }
    status('Enregistré');
  }catch(e){status('Échec de l’enregistrement — réessaie');}
  saving=false;
}
function snapshotPlan(){return JSON.stringify(plan)}
function mutate(label,fn,days){
  if(!loaded){toast('Le planning est encore en chargement…');return false}
  const before=snapshotPlan();
  const touched=new Set(days||[]);
  fn(touched);
  Object.keys(plan).forEach(d=>{if(!plan[d].items.length)delete plan[d]});
  undo={label,before,days:[...touched]};
  touched.forEach(d=>touch(d));
  toast(label,true);
  render();
  return true;
}
function doUndo(){
  if(!undo)return;
  const u=undo;undo=null;
  const prev=JSON.parse(u.before);
  const days=new Set([...u.days,...Object.keys(prev),...Object.keys(plan)]);
  const changed=new Set();
  days.forEach(d=>{if(JSON.stringify(prev[d])!==JSON.stringify(plan[d]))changed.add(d)});
  plan=prev;
  changed.forEach(d=>touch(d));
  hideToast();render();
}
let toastT=null;
function toast(msg,withUndo){
  const t=$('#p-toast');t.textContent='';
  t.append(h('span',null,msg));
  if(withUndo)t.append(h('button',{type:'button',onclick:doUndo},'Annuler'));
  t.classList.add('on');clearTimeout(toastT);toastT=setTimeout(hideToast,withUndo?9000:3500);
}
function hideToast(){$('#p-toast').classList.remove('on')}

/* ---------- planning : opérations ---------- */
function newItem(id,part,pin){const it={f:id,p:part||0,seen:0};if(pin)it.pin=1;return it}
function removeUnseen(id,touched,except){
  Object.keys(plan).forEach(d=>{
    const n=plan[d];const keep=n.items.filter(it=>!(it.f===id&&!it.raw&&!it.seen&&it!==except));
    if(keep.length!==n.items.length){n.items=keep;touched.add(d)}
  });
}
function scheduleFilm(id,day,replaceItem){scheduleFilms([id],day,replaceItem)}
function scheduleFilms(ids,day,replaceItem){
  const label=ids.length===1?'« '+title(byId.get(ids[0]))+' » programmé le '+dayLabel(day):ids.length+' films programmés le '+dayLabel(day);
  mutate(label,touched=>{
    let idx=null;
    if(replaceItem){
      const n=plan[replaceItem.day];idx=n.items.indexOf(replaceItem.it);
      removeUnseen(replaceItem.it.f,touched);
      touched.add(replaceItem.day);
    }
    ids.forEach((id,k)=>{
      const f=byId.get(id);
      removeUnseen(id,touched);
      const n=nightOf(day,true);touched.add(day);
      const it1=newItem(id,f[5]?1:0,true);
      if(k===0&&idx!=null&&idx>=0&&idx<=n.items.length)n.items.splice(idx,0,it1);else n.items.push(it1);
      if(f[5]){const d2=addDays(day,1);nightOf(d2,true).items.push(newItem(id,2,true));touched.add(d2)}
    });
  },[day]);
}
function markSeen(id,date,keepFuture){
  const f=byId.get(id);const st=filmState(id);
  mutate('« '+title(f)+' » marqué comme vu',touched=>{
    let found=false;
    Object.keys(plan).forEach(d=>{
      plan[d].items.forEach(it=>{if(it.f===id&&!it.raw&&!it.seen&&d<=date){it.seen=1;found=true;touched.add(d)}});
    });
    /* séances futures : conservées ou retirées selon le choix */
    let fut=0;
    Object.keys(plan).forEach(d=>{plan[d].items.forEach(it=>{if(it.f===id&&!it.raw&&!it.seen&&d>date)fut++})});
    if(fut&&!keepFuture)removeUnseen(id,touched);
    if(!found&&(fut||!st.any)){
      const n=nightOf(date,true);touched.add(date);
      const parts=f[5]?[1,2]:[0];
      parts.forEach(p=>{if(!n.items.some(it=>it.f===id&&it.p===p&&it.seen))n.items.push({f:id,p,seen:1})});
    }
  },[date]);
}
function unmarkSeen(id){
  mutate('« '+title(byId.get(id))+' » : « vu » retiré',touched=>{
    Object.keys(plan).forEach(d=>{
      plan[d].items.forEach(it=>{
        if(it.f===id&&it.seen){touched.add(d);if(it.raw)it.seen=0;else it.seen=0}
      });
    });
  },[]);
}
function toggleItem(day,it){
  mutate(it.seen?'Marqué « pas vu »':'Marqué « vu »',t=>{it.seen=it.seen?0:1;t.add(day)},[day]);
}
function removeItem(day,it){
  const label=it.raw?'Séance supprimée':'« '+title(byId.get(it.f))+' » retiré du planning';
  mutate(label,t=>{
    if(!it.raw&&!it.seen&&byId.get(it.f)[5])removeUnseen(it.f,t,null);
    const n=plan[day];
    if(n){const i=n.items.indexOf(it);if(i>=0)n.items.splice(i,1)}
    t.add(day);
  },[day]);
}
function swapInNight(day,it,dir){
  mutate('Ordre modifié',t=>{
    const n=plan[day];const i=n.items.indexOf(it),j=i+dir;
    if(j<0||j>=n.items.length)return;
    n.items.splice(i,1);n.items.splice(j,0,it);n.items.forEach(x=>{delete x.g});t.add(day);
  },[day]);
}
/* ↑ ↓ : échange le film avec le précédent / le suivant du programme (même s'il est un autre soir), sans rien recaler ni limiter. */
function moveItem(day,it,dir){
  const n=plan[day];if(!n)return;
  const i=n.items.indexOf(it),j=i+dir;
  const free=!it.seen&&!it.raw&&it.f!=null&&day>=today();
  const sibLocked=n.items.some(x=>x!==it&&isLocked(x));
  if(!free||(j>=0&&j<n.items.length&&(isLocked(it)||sibLocked))){swapInNight(day,it,dir);return}
  const seq=[];
  Object.keys(plan).sort().forEach(d=>{if(d<today())return;plan[d].items.forEach(x=>{if(x===it||(!isLocked(x)&&x.f!=null&&x.f!==it.f))seq.push({d,x})})});
  const k=seq.findIndex(e=>e.x===it);const nb=seq[k+dir];
  if(!nb){toast(dir>0?'C’est déjà le dernier film du programme.':'C’est déjà le premier film du programme.');return}
  mutate('Ordre modifié',t=>{
    const a=plan[day].items,b=plan[nb.d].items;
    const ia=a.indexOf(it),ib=b.indexOf(nb.x);
    a[ia]=nb.x;b[ib]=it;
    plan[day].items.forEach(x=>{delete x.g});plan[nb.d].items.forEach(x=>{delete x.g});
    t.add(day);t.add(nb.d);
  },[day,nb.d]);
}
function moveToDay(day,it,newDay){
  if(newDay===day)return;
  mutate('Séance déplacée au '+dayLabel(newDay),t=>{
    const n=plan[day];const i=n.items.indexOf(it);if(i>=0)n.items.splice(i,1);
    if(!it.raw&&!it.seen)it.pin=1;
    nightOf(newDay,true).items.push(it);t.add(day);t.add(newDay);
  },[day,newDay]);
}
function shiftFrom(day,n){
  const back=n<0,k=Math.abs(n);
  mutate(back?'Programme avancé de '+k+' jour'+(k>1?'s':'')+' à partir du '+dayLabel(day):'Programme décalé de '+k+' jour'+(k>1?'s':'')+' à partir du '+dayLabel(day),t=>{
    const ds=Object.keys(plan).filter(d=>d>=day).sort();if(!back)ds.reverse();
    ds.forEach(d=>{
      const nd=addDays(d,n);
      // les séances « raw » gardent leur date d'origine : on les décale aussi
      const moved=plan[d];delete plan[d];
      moved.items.forEach(it=>{if(it.raw){it.s=addDays(it.s.slice(0,10),n)+it.s.slice(10);it.e=addDays(it.e.slice(0,10),n)+it.e.slice(10)}});
      if(back&&plan[nd]&&plan[nd].items.length){moved.items.forEach(it=>delete it.g);plan[nd].items.push(...moved.items)}   // veille occupée : les deux soirées sont réunies
      else plan[nd]=moved;
      t.add(d);t.add(nd);
    });
  },[day]);
}
/* « − 1 jour » : possible à partir de demain ; si la veille a déjà des films, les deux soirées sont réunies */
function canShiftBack(day){return day>=addDays(today(),1)}
function toggleLock(day){
  const n=plan[day];if(!n)return;
  const lock=!n.items.every(isLocked);
  mutate(lock?'Soirée verrouillée : la synchronisation n’y touchera pas':'Soirée déverrouillée',t=>{
    n.items.forEach(it=>{if(!it.raw&&!it.seen){if(lock)it.pin=1;else delete it.pin}});t.add(day);
  },[day]);
}
function setT0(day,v){
  if(!/^\d\d:\d\d$/.test(v))return;
  mutate('Heure de début modifiée',t=>{plan[day].t0=v;t.add(day)},[day]);
}
/* change l'horaire de début d'un film ; les suivants s'enchaînent derrière */
function setStart(day,it,i,v){
  const n=plan[day];if(!n||!/^\d\d:\d\d$/.test(v))return;
  if(i===0){mutate('Horaire modifié',t=>{n.t0=v;delete it.g;t.add(day)},[day]);return}
  const L=layout(day),prev=L[i-1];if(!prev)return;
  const min=prev.e+BREAK,gap=toMin(v)-min;
  if(gap<0){toast('Pas avant la fin du film précédent ('+fmtMin(min)+').');render();return}
  mutate('Horaire modifié',t=>{if(gap)it.g=gap;else delete it.g;t.add(day)},[day]);
}
function timeCell(day,x,active){
  const txt=fmtMin(x.s)+' – '+fmtMin(x.e);
  if(!active||x.it.raw)return h('div',{class:'p-time'},txt);
  const cell=h('div',{class:'p-time p-timeedit',role:'button',tabindex:'0','aria-haspopup':'listbox',title:'Changer l’horaire',
    onclick:e=>{e.stopPropagation();openTimePop(cell,day,x)},onkeydown:e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openTimePop(cell,day,x)}}},txt);
  return cell;
}
/* liste déroulante pour l'horaire de début : heures et minutes, « OK » pour valider */
let timePop=null;
function closeTimePop(apply){
  if(!timePop)return;
  const {el,off,commit}=timePop;timePop=null;
  off();el.remove();
  if(apply)commit();
}
function openTimePop(anchor,day,x){
  const reopen=timePop&&timePop.anchor===anchor;
  closeTimePop(false);if(reopen)return;
  let hh=Math.floor(x.s/60)%24,mm=x.s%60;
  const COPIES=5;   // liste répétée pour défiler en boucle (23 → 00, 59 → 00)
  const mkCol=(n,cur,set,label,done)=>{
    const col=h('div',{class:'p-popcol',role:'listbox','aria-label':label});
    const mark=v=>col.querySelectorAll('button').forEach(b=>{const on=+b.dataset.v===v;b.classList.toggle('on',on);b.setAttribute('aria-selected',on?'true':'false')});
    for(let c=0;c<COPIES;c++)for(let i=0;i<n;i++)col.append(h('button',{type:'button',role:'option','data-v':i,class:i===cur?'on':'','aria-selected':i===cur?'true':'false','aria-hidden':c===2?null:'true',tabindex:c===2?null:'-1',
      onclick:e=>{e.stopPropagation();set(i);mark(i);if(done)closeTimePop(true)}},pad(i)));
    col._n=n;col._cur=cur;
    return col;
  };
  const setupLoop=col=>{
    const n=col._n,bs=col.children;
    const Hc=bs[n].offsetTop-bs[0].offsetTop;
    col.scrollTop=2*Hc+(bs[col._cur].offsetTop-bs[0].offsetTop);   // valeur actuelle en haut
    col.addEventListener('scroll',()=>{
      if(col.scrollTop<Hc)col.scrollTop+=2*Hc;
      else if(col.scrollTop>3*Hc)col.scrollTop-=2*Hc;
    },{passive:true});
  };
  const cH=mkCol(24,hh,v=>{hh=v},'Heures'),cM=mkCol(60,mm,v=>{mm=v},'Minutes',true);
  const commit=()=>{if(hh*60+mm!==x.s%1440)setStart(day,x.it,x.i,pad(hh)+':'+pad(mm))};
  const el=h('div',{class:'p-pop',role:'dialog','aria-label':'Horaire de début',onclick:e=>e.stopPropagation()},
    h('div',{class:'p-popcols'},cH,cM));
  document.body.append(el);
  const place=()=>{
    const r=anchor.getBoundingClientRect(),w=el.offsetWidth,hgt=el.offsetHeight,vw=window.innerWidth,vh=window.innerHeight;
    let left=Math.min(Math.max(8,r.left),vw-w-8),top=r.bottom+6;
    if(top+hgt>vh-8&&r.top-hgt-6>8)top=r.top-hgt-6;
    el.style.left=left+'px';el.style.top=Math.max(8,top)+'px';
  };
  place();
  [cH,cM].forEach(setupLoop);
  const away=e=>{if(!el.contains(e.target))closeTimePop(true)};
  const key=e=>{if(e.key==='Escape')closeTimePop(false)};
  const sc=()=>closeTimePop(false);
  setTimeout(()=>{document.addEventListener('pointerdown',away,true)},0);
  document.addEventListener('keydown',key);window.addEventListener('resize',sc);
  const b=body();if(b)b.addEventListener('scroll',sc,{passive:true});
  timePop={el,anchor,commit,off:()=>{document.removeEventListener('pointerdown',away,true);document.removeEventListener('keydown',key);window.removeEventListener('resize',sc);if(b)b.removeEventListener('scroll',sc)}};
}
function addFree(day,titleTxt,start,end){
  mutate('Séance ajoutée',t=>{
    const n=nightOf(day,true);
    const up=(Date.now()).toString(36);
    n.items.push({raw:1,u:'libre-'+up+'@films',s:day+'T'+start+':00',e:day+'T'+end+':00',sm:'🎬 '+titleTxt,d:'',seen:0});
    t.add(day);
  },[day]);
}
function lastDay(){const k=Object.keys(plan).sort();return k.length?k[k.length-1]:today()}
function unscheduledRanked(){
  const out=[];
  FILMS.forEach(f=>{
    const r=ranks.get(f[0]);if(!r)return;
    const st=filmState(f[0]);if(st.any)return;
    out.push({f,r});
  });
  out.sort((a,b)=>a.r.pos-b.r.pos);
  return out;
}

/* ---------- synchronisation avec le classement ---------- */
const HEAVY=new Set(["Les Enfants du paradis","Le Plaisir","Le Quai des brumes","Le Septième Sceau","La Source","Ordet","Un condamné à mort s'est échappé","Les Sentiers de la gloire","Les Fraises sauvages","Fanny et Alexandre","Le Silence de la mer","Brève Rencontre","Le Signe du lion","Sur les quais","La Grande Illusion"]);
function isLocked(it){return !!(it.raw||it.seen||it.pin)}
/* parties d'un film déjà posées à la main (épinglées, vues ou séances libres verrouillées) : id → {p:Set, d1:date de la partie 1} */
function lockedParts(){
  const cov=new Map();
  Object.keys(plan).sort().forEach(d=>plan[d].items.forEach(it=>{
    if(it.f==null||!(it.seen||it.pin))return;
    let c=cov.get(it.f);if(!c){c={p:new Set()};cov.set(it.f,c)}
    const p=it.p||0;c.p.add(p);if(p<=1&&!c.d1)c.d1=d;
  }));
  return cov;
}
/* parties restant à programmer pour un film (les parties déjà verrouillées ou vues ne sont pas reprogrammées) */
function missingParts(f,cov){
  const c=cov&&cov.get(f[0]);
  if(!f[5])return c?[]:[0];
  if(c&&c.p.has(0))return [];
  return [1,2].filter(p=>!(c&&c.p.has(p)));
}
function mkUnits(films,cov){
  const Q=[];
  films.forEach(f=>{
    const r=ranks.get(f[0]);const c=cov&&cov.get(f[0]);
    const miss=missingParts(f,cov);
    miss.forEach(p=>{
      const u={f,part:p,parts:f[5]?2:1,dur:filmDur(f,p||undefined),doc:!!f[4],pos:r.pos};
      if(p===2&&c&&c.d1&&c.p.has(1)){u.after=c.d1;u.at=addDays(c.d1,1)}   // la partie 2 doit passer après la partie 1 déjà placée
      Q.push(u);
    });
  });
  return Q;
}
function spaceUnits(q,gap){
  const pool=q.slice(),out=[];let last=-99;
  while(pool.length){
    let i=0;
    if(HEAVY.has(pool[0].f[1])&&out.length-last<gap){
      for(let k=0;k<Math.min(14,pool.length);k++)if(!HEAVY.has(pool[k].f[1])){i=k;break}
    }
    const u=pool.splice(i,1)[0];const grp=[u];
    if(u.parts===2&&u.part===1){const j=pool.findIndex(x=>x.f[0]===u.f[0]&&x.part===2);if(j>=0)grp.push(pool.splice(j,1)[0])}
    out.push(...grp);
    if(HEAVY.has(u.f[1]))last=out.length;
  }
  return out;
}
/* Fabrique les soirées à partir d'une file d'unités (films ou moitiés de films), en respectant
   le nombre de films par soir choisi à la synchronisation (per : 1, 2, 3 ; sinon remplissage automatique). */
function schedule(queue,start,sortByRank,strict,per){
  const q=queue.slice(),res=[];let d=start,carry=null,guard=0;
  const info=day=>{
    const n=plan[day];const locked=n?n.items.filter(isLocked):[];const cap=per||null;
    if(locked.length&&cap==null)return {ok:false};
    const slots=cap==null?null:cap-locked.length;
    if(slots!=null&&slots<=0)return {ok:false};
    return {ok:true,slots};
  };
  const canHost=day=>info(day).ok;
  const takePartner=u=>{const j=q.findIndex(x=>x.f[0]===u.f[0]&&x.part===2);return j>=0?q.splice(j,1)[0]:null};
  const isP1=u=>u.parts===2&&u.part===1;
  const okAt=(u,day)=>!u.after||day>u.after;   // partie 2 : jamais avant le soir de la partie 1
  while((q.length||carry)&&guard++<900){
    const inf=info(d);
    if(!inf.ok){d=addDays(d,1);continue}
    const next=addDays(d,1);
    let night=[];
    if(carry){night.push(carry);carry=null}
    if(inf.slots==null){
      if(!night.length){
        let i=q.findIndex(u=>u.at&&u.at<=d);
        if(i<0)i=q.findIndex(u=>okAt(u,d));
        if(i<0){d=addDays(d,1);continue}
        if(isP1(q[i])&&!canHost(next)){const k=q.findIndex(u=>!isP1(u)&&okAt(u,d));if(k>=0)i=k}
        const A=q.splice(i,1)[0];night=[A];
        if(isP1(A)){carry=takePartner(A)}
        else{
          const cands=n=>q.slice(0,strict?1:n).map((u,k)=>[k,u]).filter(([k,u])=>u.parts===1);
          let tot=A.dur;
          if(A.doc){
            let pick=null;
            for(const [n,cap] of [[8,240],[20,250]]){
              for(const [k,u] of cands(n))if(!u.doc&&tot+u.dur<=cap){pick=k;break}
              if(pick!=null)break;
            }
            if(pick==null){const j=q.findIndex(u=>u.parts===1&&!u.doc);if(j>=0)pick=j}
            if(pick!=null){const u=q.splice(pick,1)[0];night.push(u);tot+=u.dur}
          }else if(A.dur<=125){
            for(const [k,u] of cands(4)){
              const cap=u.doc?235:215;
              if(tot+u.dur<=cap){q.splice(k,1);night.push(u);tot+=u.dur;break}
            }
            if(night.length===2&&tot<=150){
              for(const [k,u] of cands(4))if(!u.doc&&tot+u.dur<=190){q.splice(k,1);night.push(u);tot+=u.dur;break}
            }
          }
        }
      }
    }else{
      let remaining=inf.slots-night.length;
      while(remaining>0&&q.length){
        let idx=q.findIndex(u=>u.at&&u.at<=d&&!night.length);
        for(let k=0;idx<0&&k<Math.min(10,q.length);k++){
          const u=q[k];
          if(!okAt(u,d))continue;
          if(isP1(u)&&(carry||!canHost(next)))continue;
          if(u.doc&&remaining===1&&!night.some(x=>!x.doc))continue;
          idx=k;break;
        }
        if(idx<0){if(!night.length){idx=q.findIndex(u=>okAt(u,d));if(idx<0)break}else break}
        const u=q.splice(idx,1)[0];night.push(u);remaining--;
        if(isP1(u))carry=takePartner(u);
      }
      if(night.length&&night.every(x=>x.doc)){
        const j=q.findIndex(u=>!u.doc&&u.parts===1);
        if(j>=0&&night.length>1){q.unshift(night.pop());night.push(q.splice(j,1)[0]);}
      }
    }
    if(sortByRank)night.sort((a,b)=>a.pos-b.pos);
    if(night.length)res.push({day:d,units:night});
    d=next;
  }
  return res;
}
function unitFromItem(it,tt){
  const f=byId.get(it.f);const r=ranks.get(f[0]);
  return {f,part:it.p||0,parts:f[5]?2:1,dur:filmDur(f,it.p||0),doc:!!f[4],pos:r?r.pos:99999};
}
/* mode « rank » : reconstruit tout à partir du classement ; mode « keep » : garde l'ordre actuel et recale seulement les soirées. */
function computeSync(mode,startDay,reorder,per){
  const start=startDay||addDays(today(),1);
  const free=[];
  Object.keys(plan).sort().forEach(d=>{
    if(d<start)return;
    plan[d].items.forEach(it=>{if(!isLocked(it)&&it.f!=null)free.push({d,it})});
  });
  let queue,added=[],dropped=[],films=[];
  if(mode==='rank'){
    const ids=new Set();
    free.forEach(x=>{if(ranks.has(x.it.f))ids.add(x.it.f);else dropped.push(x.it.f)});
    const cov=lockedParts();
    FILMS.forEach(f=>{
      if(!ranks.has(f[0])||ids.has(f[0]))return;
      if(filmState(f[0]).any&&!(f[5]&&cov.has(f[0])&&missingParts(f,cov).length))return;
      ids.add(f[0]);added.push(f[0]);
    });
    films=[...ids].map(id=>byId.get(id)).sort((a,b)=>ranks.get(a[0]).pos-ranks.get(b[0]).pos);
    const units=mkUnits(films,cov);
    const keep=new Set(units.map(u=>u.f[0]));
    films=films.filter(f=>keep.has(f[0]));
    queue=spaceUnits(units,4);
    dropped=[...new Set(dropped)];
  }else{
    queue=free.map(x=>unitFromItem(x.it));
    if(reorder)queue=reorder(queue)||queue;
    films=[...new Set(free.map(x=>x.it.f))].map(id=>byId.get(id));
  }
  const nights=schedule(queue,start,mode==='rank',!!reorder,per);
  return {start,free,nights,dates:nights.map(n=>n.day),added,dropped,films};
}
function placeSync(s,t){
  s.free.forEach(x=>{
    const n=plan[x.d];if(!n)return;
    const i=n.items.indexOf(x.it);if(i>=0)n.items.splice(i,1);
    t.add(x.d);
  });
  s.nights.forEach(nn=>{
    const night=nightOf(nn.day,true);t.add(nn.day);
    nn.units.forEach(u=>night.items.push({f:u.f[0],p:u.part,seen:0}));
  });
}
function applySync(s,label){
  mutate(label||'Calendrier synchronisé avec ton classement',t=>placeSync(s,t),[]);
}
async function openSync(){
  if(!loaded){
    start();toast('Chargement du planning…');
    for(let i=0;i<40&&!loaded&&!failed;i++)await new Promise(r=>setTimeout(r,300));
    if(!loaded){toast('Le planning n’est pas disponible pour le moment.');return}
  }
  computeRanks();
  if(ranks.size<1){toast('Classe d’abord quelques réalisateurs dans la Tierlist (ou réessaie dans un instant si elle est en cours de chargement).');return}
  const {dlg,box}=dlgBox();
  box.append=(...k)=>Element.prototype.append.apply(box,k.filter(x=>x!=null&&x!==false));
  const tomorrow=addDays(today(),1);
  const opts={start:tomorrow,per:(()=>{try{const v=localStorage.getItem('sync-per');return v?+v:null}catch(e){return null}})()};
  const names=ids=>ids.slice(0,6).map(id=>'« '+byId.get(id)[1]+' »').join(', ')+(ids.length>6?' …':'');
  const draw=()=>{
    const s=computeSync('rank',opts.start,undefined,opts.per);
    const last=s.dates.length?s.dates[s.dates.length-1]:null;
    const lockedN=Object.keys(plan).filter(d=>d>=s.start&&plan[d].items.some(isLocked)).length;
    const seg=h('div',{class:'p-capbar'});
    [[null,'Auto'],[1,'1'],[2,'2'],[3,'3'],[4,'4'],[5,'5'],[6,'6']].forEach(([v,l])=>seg.append(h('button',{type:'button',class:'p-mood'+(opts.per===v?' on':''),'aria-pressed':opts.per===v?'true':'false',onclick:()=>{opts.per=v;try{localStorage.setItem('sync-per',v==null?'':String(v))}catch(e){}draw()}},l)));
    const date=h('input',{type:'date',value:opts.start,min:tomorrow,onchange:e=>{const v=e.target.value;if(/^\d{4}-\d\d-\d\d$/.test(v)){opts.start=v<tomorrow?tomorrow:v;draw()}}});
    box.textContent='';
    box.append(h('h3',null,'Synchroniser avec le calendrier'),
      h('div',{class:'p-mute'},'Le programme est reconstruit à partir de ton classement : plus un film est haut dans l’ordre de la Tierlist, plus il passe tôt. Les films des réalisateurs non classés sont retirés du calendrier, pas du catalogue.'),
      h('div',{class:'p-panel',style:'display:grid;gap:10px'},
        h('label',{style:'display:flex;align-items:center;gap:10px;flex-wrap:wrap'},h('span',null,'À partir du'),date),
        h('div',{style:'display:flex;align-items:center;gap:10px;flex-wrap:wrap'},h('span',null,'Films par soir'),seg),
        opts.per==null?h('div',{class:'p-mute'},'Auto : un ou deux films selon leur durée, un documentaire avec une fiction.'):null,
        (()=>{const p=tlf.period||{};return p.from||p.to?h('div',{class:'p-mute'},'Période de sortie (Tierlist) : '+(p.from?'de '+p.from+' ':'')+(p.to?'à '+p.to:'')):null})()),
      h('div',null,
        h('div',null,s.films.length+' films, répartis sur '+s.nights.length+' soirées'+(s.dates.length?', du '+dayLabel(s.dates[0],true)+' au '+dayLabel(last,true):'')+'.'),
        s.added.length?h('div',{class:'p-mute',style:'margin-top:6px'},s.added.length+' film'+(s.added.length>1?'s':'')+' classé'+(s.added.length>1?'s':'')+' pas encore au calendrier : '+names(s.added)+'.'):h('div',{class:'p-mute',style:'margin-top:6px'},'Aucun nouveau film à ajouter.'),
        s.dropped.length?h('div',{class:'p-warn p-panel',style:'margin-top:8px'},s.dropped.length+' film'+(s.dropped.length>1?'s':'')+' du calendrier ne sont pas dans un réalisateur classé (ou sont hors de la période choisie) et seront retiré'+(s.dropped.length>1?'s':'')+' : '+names(s.dropped)+'.'):null),
      h('div',{class:'p-mute'},'Ne bougent pas : les films vus, les soirées avant cette date, les séances programmées à la main ou verrouillées'+(lockedN?' ('+lockedN+' soirée'+(lockedN>1?'s':'')+' à partir de cette date)':'')+'. Dans le calendrier, tu pourras ensuite déplacer ce que tu veux, sans limite par soir.'),
      h('div',{class:'p-mute'},'Tu pourras annuler juste après.'),
      h('div',{class:'p-row'},h('span',{class:'p-sp'}),
        h('button',{type:'button',onclick:()=>dlg.classList.remove('on')},'Annuler'),
        h('button',{type:'button',class:'primary',onclick:()=>{dlg.classList.remove('on');if(!s.nights.length&&!s.free.length){toast('Rien à changer.');return}applySync(s);curDay=today();calMonth=s.start.slice(0,7);if(currentPage()==='programmation')render();else goTab('cal')}},'Synchroniser')));
  };
  draw();
  dlg.classList.add('on');
}
window.__progSync=openSync;

/* ---------- ICS ---------- */
const enc=new TextEncoder();
function esc(x){return String(x).replace(/\\/g,'\\\\').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/\r?\n/g,'\\n')}
function fold(line){
  const out=[];let cur='',bytes=0,lim=75;
  for(const ch of line){
    const b=enc.encode(ch).length;
    if(bytes+b>lim){out.push(cur);cur='';bytes=0;lim=74}
    cur+=ch;bytes+=b;
  }
  out.push(cur);
  return out.join('\r\n ');
}
function stampDT(day,min){
  let d=day;
  while(min>=1440){min-=1440;d=addDays(d,1)}
  return d.replace(/-/g,'')+'T'+pad(Math.floor(min/60))+pad(min%60)+'00';
}
function infoOf(x){
  const it=x.it;
  if(it.f!=null){const g=byId.get(it.f);return {day:x.day,seen:!!it.seen,title:g[1],credit:g[2],part2:it.p===2}}
  const m=/^(?:🎬|🎞️)?\s*(.*?)\s*\(([^()]*),\s*\d{4}\)\s*$/.exec(it.sm||'');
  return m?{day:x.day,seen:!!it.seen,title:m[1].replace(/^Finir\s+/,''),credit:m[2],part2:false}:null;
}
function describe(x,entries){
  const it=x.it,f=byId.get(it.f),day=x.day,L=[];
  const parts=f[5]?2:1,part=it.p||0,d=filmDur(f,part);
  const cr=f[2]+', '+f[3];
  L.push(part?`${cr} · partie ${part}/2 · environ ${d} min`:`${cr} · environ ${d} min${f[8]?'':' (approximatif)'}`);
  if(f[7])L.push(f[7]);
  const r=ranks.get(f[0]);
  if(r)L.push(`Ton classement : ${r.dir}, rang « ${TIER_NAMES[r.tier]} ».`);
  const sil=isSilent(f);
  if(sil){
    const mixed=x.night.length===2&&x.night.some(y=>!y.it.raw&&!isSilent(byId.get(y.it.f)))&&x.night.some(y=>!y.it.raw&&isSilent(byId.get(y.it.f)));
    L.push('Film muet.'+(mixed?' Ce soir : un film muet et un film parlant.':''));
  }
  if(part===1)L.push('Film long, coupé en deux soirées : la suite est le lendemain.');
  if(part===2)L.push("Deuxième partie, la suite d'hier.");
  if(f[4])L.push('Documentaire, jumelé avec une fiction le même soir.');
  // même cinéaste
  const infos=entries.map(infoOf).filter(Boolean);
  if(part<2&&!['collectif','Godard','Lynch'].includes(f[2])){
    const me=names(f[2]);const seenT=new Set();
    const others=infos.filter(o=>o.title!==f[1]&&inter(names(o.credit),me)).filter(o=>{if(seenT.has(o.title))return false;seenT.add(o.title);return true});
    others.sort((a,b)=>Math.abs(diffDays(a.day,day))-Math.abs(diffDays(b.day,day)));
    const lines=others.slice(0,2).map(o=>{
      const dd=diffDays(o.day,day);
      if(dd===0)return `Même cinéaste : « ${o.title} » le même soir.`;
      if(dd>0)return `Même cinéaste : « ${o.title} » dans ${dd} jours.`;
      return `Même cinéaste : tu ${o.seen?'as vu':'auras vu'} « ${o.title} » il y a ${-dd} jours.`;
    });
    if(lines.length)L.push(lines.join(' '));
  }
  // fils Godard / Lynch
  if(part<2&&(f[2]==='Godard'||f[2]==='Lynch')){
    const lst=[];const seenT=new Set();
    infos.filter(o=>o.credit===f[2]&&!o.part2).forEach(o=>{if(!seenT.has(o.title)){seenT.add(o.title);lst.push(o)}});
    const k=lst.findIndex(o=>o.title===f[1]);
    const rest=FILMS.filter(g=>g[2]===f[2]&&!seenT.has(g[1])).length;
    if(k>=0){
      let s=`Fil ${f[2]} : film ${k+1} sur ${lst.length+rest}.`;
      if(k<lst.length-1){
        const nx=lst[k+1],dd=diffDays(nx.day,day);
        s+=dd===0?` Le suivant, « ${nx.title} », juste après, le même soir.`:` Le suivant, « ${nx.title} », dans ${dd} jours.`;
      }
      L.push(s);
    }
  }
  if(parts===1){
    const oth=x.night.filter(y=>y!==x&&(y.it.f!=null||y.it.sm));
    if(oth.length)L.push('Ce soir aussi : '+oth.map(y=>y.it.f!=null?byId.get(y.it.f)[1]:y.it.sm.replace(/^(🎬|🎞️)\s*/,'')).join(', ').replace(/\.+$/,'')+'.');
  }
  return L.join('\n\n');
}
function buildEvents(filterFn){
  const entries=allEntries();
  const now=new Date();
  const dtstamp=now.getUTCFullYear()+pad(now.getUTCMonth()+1)+pad(now.getUTCDate())+'T'+pad(now.getUTCHours())+pad(now.getUTCMinutes())+pad(now.getUTCSeconds())+'Z';
  const seq=Math.floor(now.getTime()/60000)%2000000000;
  const evs=[];
  entries.forEach(x=>{
    if(filterFn&&!filterFn(x))return;
    const it=x.it;let uid,ds,de,sum,desc;
    if(it.raw){
      uid=it.u;ds=it.s.replace(/[-:]/g,'');de=it.e.replace(/[-:]/g,'');sum=it.sm;desc=it.d||'';
    }else{
      const f=byId.get(it.f);
      uid='film-'+x.day+'-'+f[0]+'-'+(it.p||0)+'@films';
      ds=stampDT(x.day,x.s);de=stampDT(x.day,x.e);
      sum=(f[4]?'🎞️ ':'🎬 ')+f[1]+(it.p?` — partie ${it.p}/2`:'')+` (${f[2]}, ${f[3]})`;
      desc=describe(x,entries);
    }
    const lines=['BEGIN:VEVENT','UID:'+uid,'DTSTAMP:'+dtstamp,'SEQUENCE:'+seq,'DTSTART:'+ds,'DTEND:'+de,'SUMMARY:'+esc(sum)];
    if(desc)lines.push('DESCRIPTION:'+esc(desc));
    lines.push('END:VEVENT');
    evs.push({day:x.day,text:lines.map(fold).join('\r\n')});
  });
  return evs;
}
/* signature du calendrier tel qu'il serait exporté (sans les horodatages) : sert à savoir si un export est à jour */
let sigCache={v:-1,s:''};
function icsSig(){
  if(sigCache.v===planVer)return sigCache.s;
  const t=buildEvents().map(e=>e.text.replace(/DTSTAMP:[^\r\n]*\r?\n/,'').replace(/SEQUENCE:[^\r\n]*\r?\n/,'')).join('|');
  let a=5381,b=52711;for(let i=0;i<t.length;i++){const c=t.charCodeAt(i);a=((a<<5)+a)^c;b=((b<<5)+b)^c}
  sigCache={v:planVer,s:(a>>>0).toString(36)+(b>>>0).toString(36)+t.length};
  return sigCache.s;
}
const icsDone=()=>{try{return localStorage.getItem('ics-exported')||''}catch(e){return ''}};
function wrapCal(evs,calName,feed){
  const head=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Programme cinema//site//FR','CALSCALE:GREGORIAN','METHOD:PUBLISH','X-WR-CALNAME:'+(calName||'Programme cinéma')];
  if(feed)head.push('REFRESH-INTERVAL;VALUE=DURATION:PT1H','X-PUBLISHED-TTL:PT1H');
  return head.concat(evs.map(e=>e.text),['END:VCALENDAR']).join('\r\n')+'\r\n';
}
/* calendrier auquel l'iPhone / le Mac s'abonne : fichier « programme.ics » du site, remis à jour à chaque « Publier » */
const FEED_NAME='films';
const feedIcs=()=>wrapCal(buildEvents(),FEED_NAME,true);
window.__progFeed=feedIcs;
async function saveFile(name,text,msgEl){
  let dl=null;
  try{dl=await claude.use('downloads')}catch(e){}
  if(dl){
    try{await dl.save({filename:name,data:text});msgEl.textContent='Fichier « '+name+' » enregistré.';return true}
    catch(e){
      if(e&&e.code==='declined'){msgEl.textContent='Téléchargement annulé.';return false}
    }
  }
  showOutput(name,text,msgEl);
  return false;
}
function showOutput(name,text,msgEl){
  msgEl.textContent='';
  const ta=h('textarea',{class:'p-out',readonly:true});ta.value=text;
  msgEl.append(h('div',{class:'p-mute'},'Le téléchargement direct n’est pas disponible ici. Copie ce texte, colle-le dans un fichier « '+name+' » (encodage UTF-8) puis ouvre-le.'),ta,
    h('button',{type:'button',onclick:async()=>{try{await navigator.clipboard.writeText(text);btn.textContent='Copié'}catch(e){ta.select();btn.textContent='Sélectionne et copie à la main'}}},'Copier'));
  const btn=msgEl.lastChild;
}

/* ---------- catalogue : filtres ---------- */
function visibleFilms(F){
  const filt=F||window.__filt;
  const v=filt.q.trim().toLowerCase();
  let L=FILMS.filter(f=>{
    const st=filmState(f[0]);
    if(filt.st==='todo'&&st.seen)return false;
    if(filt.st==='free'&&(st.seen||st.scheduled))return false;
    if(filt.st==='sched'&&!st.scheduled)return false;
    if(filt.st==='seen'&&!st.seen)return false;
    if(filt.moods.size){const m=MOODS[f[0]]||'';for(const k of filt.moods)if(!m.includes(k))return false}
    if(filt.tier!==''){const r=ranks.get(f[0]);if(filt.tier==='none'){if(r)return false}else if(!r||r.tier!==+filt.tier)return false}
    if(filt.era&&eraOf(f)!==filt.era)return false;
    if(!metaMatch(f,{cour:filt.cour,dir:filt.dir,act:filt.act}))return false;
    if(filt.dur){const d=f[8]||100;if(filt.dur==='90'&&d>90)return false;if(filt.dur==='120'&&d>120)return false;if(filt.dur==='150'&&d>150)return false;if(filt.dur==='long'&&d<=150)return false}
    if(filt.kind==='fiction'&&f[4])return false;
    if(filt.kind==='doc'&&!f[4])return false;
    if(v&&!(f[1]+' '+f[2]+' '+f[3]).toLowerCase().includes(v))return false;
    return true;
  });
  const key=f=>{const r=ranks.get(f[0]);return r?r.pos:99999+f[0]};
  if(filt.sort==='rank')L.sort((a,b)=>key(a)-key(b));
  else if(filt.sort==='dur')L.sort((a,b)=>(a[8]||100)-(b[8]||100));
  else if(filt.sort==='year')L.sort((a,b)=>a[3]-b[3]);
  else if(filt.sort==='title')L.sort((a,b)=>a[1].localeCompare(b[1],'fr'));
  return L;
}

/* ---------- rendu : pièces communes ---------- */
function moodTags(f){return [...(MOODS[f[0]]||'')].map(k=>h('span',{class:'p-tag mo'},MOOD_LABELS[k]))}
function filmTags(f){
  const st=filmState(f[0]);const r=ranks.get(f[0]);
  const t=[];
  if(f[4])t.push(h('span',{class:'p-tag doc'},'DOC'));
  if(st.seen)t.push(h('span',{class:'p-tag seen'},'Vu'));
  else if(st.partlySeen)t.push(h('span',{class:'p-tag seen'},'Commencé'));
  if(st.scheduled)t.push(h('span',{class:'p-tag sch'},'Prévu '+dayLabel(st.scheduled)));
  t.push(h('span',{class:'p-tag'},r?(r.dir+' · '+TIER_NAMES[r.tier]):'non classé'));
  if(isSilent(f))t.push(h('span',{class:'p-tag'},'muet'));
  return t;
}
function metaLine(f){return f[2]+' · '+f[3]+' · '+(f[8]?fmtDur(f[8]):'durée à vérifier')+(f[5]?' · 2 séances':'')}
/* ---------- affiches (TMDB) ---------- */
let posters={},tmdbKey='',posterErr='';
try{tmdbKey=localStorage.getItem('tmdb-key')||'';posters=JSON.parse(localStorage.getItem('posters-v1')||'{}')||{}}catch(e){}
const IMG='https://image.tmdb.org/t/p/';
function savePosters(){try{localStorage.setItem('posters-v1',JSON.stringify(posters))}catch(e){}}
function tmdbFetch(path,params){
  const u=new URL('https://api.themoviedb.org/3'+path);
  Object.entries(params||{}).forEach(([k,v])=>u.searchParams.set(k,v));
  const o={};
  if(tmdbKey.length>40)o.headers={Authorization:'Bearer '+tmdbKey,accept:'application/json'};else u.searchParams.set('api_key',tmdbKey);
  return fetch(u,o).then(r=>{if(r.status===401)throw new Error('401');if(!r.ok)throw new Error('http '+r.status);return r.json()});
}
async function findPoster(f){
  const year=f[3];
  const q=f[1].replace(/\s*\([^)]*\)\s*/g,' ').trim();
  const tries=[{query:q,year,language:'fr-FR'},{query:q,language:'fr-FR'},{query:q,year,language:'en-US'},{query:q,language:'en-US'}];
  for(const t of tries){
    const r=await tmdbFetch('/search/movie',Object.assign({include_adult:'false'},t));
    const ok=(r.results||[]).filter(x=>x.poster_path&&x.release_date&&Math.abs(+x.release_date.slice(0,4)-year)<=1);
    if(ok.length)return {p:ok[0].poster_path,t:ok[0].id};
  }
  return null;
}
const pq=[],pBusy=new Set();let pRun=0;
function wantPoster(f,cb){
  if(!tmdbKey||posters[f[0]]||pBusy.has(f[0]))return;
  pBusy.add(f[0]);pq.push({f,cb});pump();
}
function pump(){
  while(pRun<3&&pq.length){
    const j=pq.shift();pRun++;
    (async()=>{
      try{const r=await findPoster(j.f);posters[j.f[0]]=r||{n:1};savePosters();posterErr='';j.cb&&j.cb()}
      catch(e){if(String(e.message)==='401'){posterErr='La clé TMDB est refusée. Vérifie-la ou colles-en une autre.';pq.length=0;pBusy.clear()}else posterErr='TMDB ne répond pas pour le moment.'}
      pBusy.delete(j.f[0]);pRun--;pump();
    })();
  }
}
function posterEl(f,big){
  const box=h('div',{class:'p-poster'});
  const fill=()=>{
    const e=posters[f[0]];box.textContent='';
    if(e&&e.p){const im=h('img',{src:IMG+(big?'w500':'w342')+e.p,alt:'Affiche de '+f[1],loading:'lazy'});im.onerror=()=>{box.textContent='';box.append(ph())};box.append(im)}
    else box.append(ph());
  };
  const ph=()=>h('div',{class:'p-ph'},h('b',null,f[1]),h('span',null,f[3]));
  fill();
  if(!(posters[f[0]])&&tmdbKey){
    box._f=f;box._fill=fill;
    if(window.IntersectionObserver){posterObs().observe(box)}else wantPoster(f,fill);
  }
  return box;
}
let _pobs=null;
function posterObs(){
  if(!_pobs)_pobs=new IntersectionObserver(es=>es.forEach(en=>{if(en.isIntersecting){_pobs.unobserve(en.target);wantPoster(en.target._f,en.target._fill)}}),{rootMargin:'300px'});
  return _pobs;
}
function posterBar(after){
  const bar=h('div',{class:'p-api'});
  const found=()=>FILMS.filter(f=>posters[f[0]]&&posters[f[0]].p).length;
  const lost=()=>FILMS.filter(f=>posters[f[0]]&&posters[f[0]].n).length;
  const credit=h('div',{class:'p-mute',style:'margin-top:12px;font-size:12px'},'Ce site utilise l’API TMDB mais n’est ni approuvé ni certifié par TMDB.');
  bar.append(h('div',{class:'p-mute'},'L’API gratuite de TMDB fournit les affiches des films, ainsi que les photos et biographies des acteurs et réalisateurs. Ta clé reste sur cet appareil.'));
  if(!tmdbKey){
    const inp=h('input',{type:'password',placeholder:'Clé API TMDB',autocomplete:'off','aria-label':'Clé API TMDB'});
    bar.append(h('div',{class:'p-mute'},'Pour l’obtenir : themoviedb.org → Paramètres → API.'),
      h('div',{class:'p-row p-keyrow',style:'margin-top:8px;flex-wrap:nowrap'},inp,h('button',{type:'button',class:'primary',onclick:()=>{const k=inp.value.trim();if(k.length<20)return;tmdbKey=k;try{localStorage.setItem('tmdb-key',k)}catch(e){}after()}},'Activer')),credit);
    return bar;
  }
  const everyone=[];
  FILMS.forEach(f=>{
    names(f[2]).forEach(n=>{if(n.toLowerCase()!=='collectif')everyone.push(['dir',n])});
    castOf(f[0]).forEach(n=>{if(n.toLowerCase()!=='collectif')everyone.push(['act',n])});
  });
  const seenK=new Set();const list=everyone.filter(([k,n])=>{const x=k+':'+norm(n);if(seenK.has(x))return false;seenK.add(x);return true});
  const peopleN=()=>list.filter(([k,n])=>people[k+':'+norm(n)]).length;
  const stat=h('div',null);
  const upd=()=>{
    stat.textContent='Affiches : '+found()+' sur '+FILMS.length+' · Fiches de personnes : '+peopleN()+' sur '+list.length+(posterErr?' — '+posterErr:'');
  };
  upd();
  const go=h('button',{type:'button',class:'primary',onclick:async()=>{
    go.disabled=true;go.textContent='Récupération…';
    FILMS.forEach(f=>{if(posters[f[0]]&&posters[f[0]].n)delete posters[f[0]]});
    const todo=FILMS.filter(f=>!posters[f[0]]);
    posterErr='';
    todo.forEach(f=>wantPoster(f,upd));
    while((pq.length||pRun||pBusy.size)&&!posterErr){await new Promise(r=>setTimeout(r,400));upd()}
    if(!posterErr){
      const rest=list.filter(([k,n])=>!people[k+':'+norm(n)]);
      let i=0,stop=false;
      const worker=async()=>{
        while(i<rest.length&&!stop){
          const [k,n]=rest[i++];
          try{await fetchPerson(n,k)}catch(e){if(String(e.message)==='401'){posterErr='La clé TMDB est refusée. Vérifie-la ou colles-en une autre.';stop=true}}
          upd();
        }
      };
      await Promise.all([worker(),worker(),worker()]);
    }
    upd();renderList();
    go.disabled=false;go.textContent=posterErr?'Réessayer':'Terminé';
  }},'Récupérer les informations');
  bar.append(h('div',{style:'margin-top:10px'},stat),
    h('div',{class:'p-row',style:'margin-top:12px'},go,
      h('button',{type:'button',onclick:()=>{tmdbKey='';try{localStorage.removeItem('tmdb-key')}catch(e){}after()}},'Changer la clé')),credit);
  return bar;
}
function openPosters(){
  const {dlg,box}=dlgBox(true);
  const after=()=>{render();openPosters()};
  box.append(h('h3',null,'API TMDB'),posterBar(after));
  dlg._onClose=()=>renderList();
  dlg.classList.add('on');
}
/* ---------- acteurs (TMDB) ---------- */
let people={};
try{people=JSON.parse(localStorage.getItem('people-v1')||'{}')||{}}catch(e){}
function savePeople(){try{localStorage.setItem('people-v1',JSON.stringify(people))}catch(e){}}
async function fetchPerson(name,kind){
  const k=kind+':'+norm(name);
  if(people[k])return people[k];
  let id=null;
  if(kind==='dir'){
    /* le crédit ne donne souvent que le nom de famille : on retrouve le vrai réalisateur via les crédits du film */
    const fs=FILMS.filter(f=>names(f[2]).has(name)&&posters[f[0]]&&posters[f[0]].t).slice(0,3);
    for(const f of fs){
      try{
        const c=await tmdbFetch('/movie/'+posters[f[0]].t+'/credits',{});
        const d=(c.crew||[]).filter(x=>x.job==='Director');
        const m=d.find(x=>norm(x.name)===norm(name))||d.find(x=>norm(x.name).split(' ').pop()===norm(name).split(' ').pop());
        if(m){id=m.id;break}
      }catch(e){}
    }
  }
  if(id==null){
    const s=await tmdbFetch('/search/person',{query:name,language:'fr-FR'});
    const L=(s.results||[]);
    const dept=kind==='dir'?'Directing':'Acting';
    const hit=L.find(x=>norm(x.name)===norm(name))||L.find(x=>x.known_for_department===dept)||L[0];
    if(hit)id=hit.id;
  }
  if(id==null){people[k]={none:1};savePeople();return people[k]}
  let d=await tmdbFetch('/person/'+id,{language:'fr-FR'});
  let lang='fr';
  if(!d.biography){const e=await tmdbFetch('/person/'+id,{language:'en-US'});if(e.biography){d=Object.assign({},d,{biography:e.biography});lang='en'}}
  people[k]={id,name:d.name||name,bio:d.biography||'',lang,bd:d.birthday||'',dd:d.deathday||'',pob:d.place_of_birth||'',photo:d.profile_path||''};
  savePeople();return people[k];
}
const fmtDate=s=>{if(!s)return '';const d=new Date(s+'T12:00:00');return isNaN(d)?s:d.toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'})};
function nameLinks(list,from,fromBack){
  const out=[];
  list.forEach((n,i)=>{if(i)out.push(', ');out.push(h('button',{type:'button',class:'p-namebtn',onclick:e=>{e.stopPropagation();openActor(n,from,'act',fromBack)}},n))});
  return out;
}
/* crédit de réalisation : chaque cinéaste est cliquable, les séparateurs (« et », « / ») sont conservés */
function dirLinks(f,fromBack){
  return String(f[2]).split(/( et | \/ )/).map(s=>{
    const n=s.trim();
    if(!n||/^(et|\/)$/.test(n)||n.toLowerCase()==='collectif')return s;
    return h('button',{type:'button',class:'p-namebtn',onclick:e=>{e.stopPropagation();openActor(n,f,'dir',fromBack)}},n);
  });
}
function openActor(name,from,kind,fromBack){
  kind=kind||'act';
  const {dlg,box}=dlgBox(true);
  box.classList.add('detail');
  const close=()=>dlg.classList.remove('on');
  let films=FILMS.filter(f=>kind==='dir'?names(f[2]).has(name):castOf(f[0]).includes(name));
  if(from&&!films.includes(from))films.push(from);
  films.sort((a,b)=>a[3]-b[3]);
  const info=h('div',{class:'p-dinfo'},h('h3',null,name),h('div',{class:'p-mute'},tmdbKey?'Chargement…':'Ajoute ta clé TMDB (Catalogue → Affiches) pour voir la biographie.'));
  const photo=h('div',{class:'p-aphoto'});
  const back=from?h('button',{type:'button',class:'p-soft p-back',onclick:()=>openDetail(from,fromBack)}):null;
  if(back){const ic=h('span',{class:'p-ic'});ic.innerHTML='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>';back.append(ic,'Retour')}
  const shelf=h('div',{class:'p-afilms'},films.map(f=>{
    const t=h('div',{class:'p-afilm',onclick:()=>openDetail(f,()=>openActor(name,from,kind,fromBack))},posterEl(f,false),h('div',{class:'tt'},f[1]),h('div',{class:'mm'},f[3]));
    return t;
  }));
  box.append(
    h('div',{class:'p-ahead'},h('div',{class:'p-aleft'},back,photo),info),
    h('div',{class:'p-alist'},
      h('div',{class:'p-mute',style:'margin-bottom:8px'},films.length+' film'+(films.length>1?'s':'')+' dans le catalogue'),
      shelf),
    );
  dlg.classList.add('on');
  if(!tmdbKey)return;
  fetchPerson(name,kind).then(r=>{
    if(!dlg.classList.contains('on')||!info.isConnected)return;
    info.textContent='';
    info.append(h('h3',null,r.name||name));
    let bio=null,bar=null,more=null;
    if(r.none){info.append(h('div',{class:'p-mute'},'Aucune fiche trouvée sur TMDB.'))}
    else{
      if(r.bio){
        bio=h('div',{class:'p-dnote p-abio'},r.bio,r.lang==='en'?h('div',{class:'p-mute',style:'margin-top:6px'},'Biographie disponible seulement en anglais.'):null);
        info.append(bio);
      }else info.append(h('div',{class:'p-mute'},'Pas de biographie sur TMDB.'));
      /* ligne du bas : « Afficher plus » à gauche, « En savoir plus sur TMDB » à droite, calée sur le bas de la photo */
      const tmdbLink=h('a',{class:'p-tmdb',href:'https://www.themoviedb.org/person/'+r.id,target:'_blank',rel:'noopener'},'En savoir plus sur TMDB');
      bar=h('div',{class:'p-abar'},h('span',{class:'p-abarl'}),tmdbLink);
      info.append(bar);
      if(r.photo)photo.append(h('img',{src:IMG+'w185'+r.photo,alt:name}));
      else photo.classList.add('none');
      /* la ligne du bas est toujours sous le niveau du bas de la photo ; le texte est coupé pile à ce niveau */
      const top=info.getBoundingClientRect().top;
      const bottom=photo.classList.contains('none')?top+220:photo.getBoundingClientRect().bottom;
      info.dataset.cut=String(bottom);
      info.style.minHeight=Math.max(0,Math.round(bottom-top+8+Math.ceil(bar.getBoundingClientRect().height)))+'px';
    }
    /* biographie : coupée pour que la ligne du bas tombe au bas de la photo, avec « Afficher plus » */
    if(bio&&bar){
      let room=Math.max(78,Math.floor(parseFloat(info.dataset.cut)-bio.getBoundingClientRect().top));
      if(bio.scrollHeight>room+4){
        bio.style.maxHeight=room+'px';bio.classList.add('clip');
        more=h('button',{type:'button',class:'p-linkbtn p-more',onclick:()=>{const open=bio.classList.toggle('clip');more.textContent=open?'Afficher la suite':'Réduire';if(open)bio.scrollTop=0;dlg.style.alignItems='';box.style.marginTop='';box.style.maxHeight='';
          if(open){bio.style.overflowY='';bio.style.maxHeight=room+'px';pinTop(dlg,box)}
          else{
            /* texte déplié : si la modale dépasse la page, le défilement se fait dans le texte, le reste reste fixe */
            bio.style.overflowY='';bio.style.maxHeight='none';
            const avail=innerHeight-32,over=box.scrollHeight-avail;
            if(over>0){bio.style.maxHeight=Math.max(room,bio.scrollHeight-over-2)+'px';bio.style.overflowY='auto'}
          }}},'Afficher la suite');
        bar.firstChild.append(more);
      }
    }
    pinTop(dlg,box);
  }).catch(()=>{if(info.isConnected){info.textContent='';info.append(h('h3',null,name),h('div',{class:'p-mute'},'Impossible de charger la fiche (clé TMDB ou connexion).'));pinTop(dlg,box)}});
}
function openDetail(f,back){
  const st=filmState(f[0]);
  const {dlg,box}=dlgBox(true);
  const cs=castOf(f[0]);
  const idIn=h('input',{type:'text',placeholder:'Numéro ou lien TMDB',inputmode:'text'});
  const fixMsg=h('div',{class:'p-mute'});
  const close=()=>dlg.classList.remove('on');
  const fixbox=h('div',{class:'p-fixbox hide'},
    h('div',{class:'p-mute',style:'margin-bottom:6px'},'Cherche le film sur themoviedb.org et colle ici son numéro ou son adresse.'),
    h('div',{class:'p-row'},idIn,h('button',{type:'button',onclick:async()=>{
      const m=/(\d{2,9})/.exec(idIn.value);if(!m)return;
      try{const r=await tmdbFetch('/movie/'+m[1],{language:'fr-FR'});if(!r.poster_path){fixMsg.textContent='Ce film n’a pas d’affiche sur TMDB.';return}
        posters[f[0]]={p:r.poster_path,t:r.id};savePosters();fixMsg.textContent='Affiche remplacée : '+r.title;render();openDetail(f,back)}
      catch(e){fixMsg.textContent='Introuvable.'}
    }},'Utiliser')),fixMsg);
  box.classList.add('detail');
  let backBtn=null;
  if(back){
    backBtn=h('button',{type:'button',class:'p-soft p-back p-back2',onclick:back});
    const ic=h('span',{class:'p-ic'});ic.innerHTML='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>';
    backBtn.append(ic,'Retour');
  }
  box.append(
    h('div',{class:'p-dgrid'},
      h('div',{class:'p-dposter'},backBtn,posterEl(f,true)),
      h('div',{class:'p-dinfo'},
        h('div',{class:'p-dtop'},
          h('h3',null,f[1]),
          h('div',{class:'p-dacts'},
            (()=>{
              const ent=(!target&&!st.seen&&st.scheduled)?allEntries().find(x=>x.it.f===f[0]&&!x.it.seen):null;
              if(ent)return h('button',{type:'button',class:'p-soft',title:'Changer la date',onclick:()=>openMoveDlg(ent.day,ent.it)},'Prévu '+dayLabel(ent.day));
              return h('button',{type:'button',class:'primary',onclick:()=>{close();openDlg(f)}},target?('Choisir pour le '+dayLabel(target.day)):'Programmer');
            })(),
            st.seen?h('button',{type:'button',title:'Retirer « vu »',onclick:()=>{close();unmarkSeen(f[0])}},'Vu ✓'):h('button',{type:'button',class:'p-soft',onclick:()=>{close();openSeenDlg(f)}},'Vu'))),
        h('div',{class:'p-mute'},dirLinks(f,back),' · '+f[3]+' · '+(f[8]?fmtDur(f[8]):'durée à vérifier')+(f[5]?' · 2 séances':'')),
        cs.length&&cs[0]!=='Collectif'?h('div',{class:'p-mute'},'Avec ',nameLinks(cs,f,back)):null,
        h('div',{class:'p-tg'},traitTags(f)),
        statusTags(f).length?h('div',{class:'p-tg p-tg2'},statusTags(f)):null,
        h('div',{class:'p-dnote'},f[7]||'Pas de fiche pour ce film.')),
      h('div',{class:'p-dlink'},tmdbKey?h('button',{type:'button',class:'p-linkbtn',onclick:()=>fixbox.classList.toggle('hide')},'Pas la bonne affiche ?'):null),
      fixbox));
  dlg.classList.add('on');
  pinTop(dlg,box);
}
function miniPoster(f){const e=posterEl(f,false);e.onclick=()=>openDetail(f);return e}
function filmTile(f){
  const st=filmState(f[0]);
  const cs=castOf(f[0]);
  const poster=posterEl(f,false);
  const t=h('div',{class:'p-tile'+(f[4]?' doc':''),onclick:()=>openDetail(f)},
    h('div',{class:'p-pw'},poster),
    h('div',{class:'p-info'},
      h('div',{class:'tt'},f[1]),
      h('div',{class:'mm'},f[2]+' · '+f[3]),
      cs.length&&cs[0]!=='Collectif'?h('div',{class:'mm'},cs.slice(0,3).join(', ')):null));
  return t;
}
function filmCard(f,opt){
  opt=opt||{};
  const st=filmState(f[0]);
  const nt=h('div',{class:'nt hide'},f[7]||'Pas de fiche pour ce film.');
  const card=h('div',{class:'p-card'+(f[4]?' doc':'')+(st.seen?' seen':'')},
    h('div',{class:'tt',onclick:()=>nt.classList.toggle('hide')},f[1]),
    h('div',{class:'mm'},metaLine(f)),
    h('div',{class:'mm'},[castOf(f[0]).length&&castOf(f[0])[0]!=='Collectif'?'Avec '+castOf(f[0]).join(', '):'',courOf(f[0]).length?(castOf(f[0]).length?' · ':'')+courOf(f[0]).map(k=>COURL[k]).filter(Boolean).join(', '):'']),
    h('div',{class:'tags'},filmTags(f),moodTags(f)),
    nt);
  const acts=h('div',{class:'acts'});
  if(opt.quick){
    acts.append(h('button',{type:'button',class:'primary',onclick:()=>scheduleFilm(f[0],opt.quick)},'Ce soir ('+dayLabel(opt.quick)+')'));
  }else{
    acts.append(h('button',{type:'button',class:'primary',onclick:()=>openDlg(f)},target?('Choisir pour le '+dayLabel(target.day)):'Programmer'));
  }
  if(st.seen)acts.append(h('button',{type:'button',onclick:()=>unmarkSeen(f[0])},'Pas vu'));
  else acts.append(h('button',{type:'button',onclick:()=>openSeenDlg(f)},'Vu ✓'));
  card.append(acts);
  return card;
}

/* ---------- dialogue Programmer / Vu ---------- */
function openDlg(f){
  if(!loaded){toast('Le planning est encore en chargement…');return}
  const {dlg,box}=dlgBox();
  const st=filmState(f[0]);
  const dflt=target?target.day:(curDay>=today()?curDay:today());
  const date=h('input',{type:'date',value:dflt,id:'p-d'});
  const opts=h('div');
  let choice='end';
  const rerender=()=>{
    opts.textContent='';
    const day=date.value;const n=plan[day];
    const L=n?layout(day).filter(x=>!x.it.seen):[];
    const pre=target&&target.replace&&target.day===day?target.replace:null;
    choice=pre?'r'+pre.i:'end';
    const mk=(val,label)=>{
      const id='p-o-'+val;
      return h('label',{class:'opt',for:id},h('input',{type:'radio',name:'p-ch',id,value:val,checked:val===choice,onchange:e=>{choice=e.target.value}}),h('span',null,label));
    };
    opts.append(mk('end',L.length||(n&&n.items.length)?'Ajouter à la suite de cette soirée':'Nouvelle soirée'));
    L.forEach(x=>opts.append(mk('r'+x.i,'Remplacer « '+(x.it.f!=null?title(byId.get(x.it.f)):x.it.sm)+' »')));
  };
  date.addEventListener('change',rerender);
  const quick=(label,off)=>h('button',{type:'button',onclick:()=>{date.value=addDays(today(),off);rerender()}},label);
  box.append(
    h('h3',null,f[1]),
    h('div',{class:'p-mute'},metaLine(f)),
    st.scheduled?h('div',{class:'p-mute'},'Déjà prévu le '+dayLabel(st.scheduled,true)+' : il sera déplacé.'):null,
    f[5]?h('div',{class:'p-mute'},'Film long : deux séances, le soir choisi et le lendemain.'):null,
    h('div',null,h('label',{for:'p-d'},'Date'),h('div',{class:'p-row'},date,quick('Aujourd’hui',0),quick('Demain',1))),
    opts,
    h('div',{class:'p-row'},h('span',{class:'p-sp'}),
      h('button',{type:'button',onclick:()=>dlg.classList.remove('on')},'Annuler'),
      h('button',{type:'button',class:'primary',onclick:()=>{
        const day=date.value;if(!/^\d{4}-\d\d-\d\d$/.test(day))return;
        dlg.classList.remove('on');
        let rep=null;
        if(choice&&choice[0]==='r'){const i=+choice.slice(1);const n=plan[day];if(n&&n.items[i])rep={day,it:n.items[i]}}
        const fromTarget=!!target;
        target=null;
        curDay=day;
        scheduleFilm(f[0],day,rep);
        if(fromTarget&&tab!=='cal')setTimeout(()=>goTab('cal'),50);
      }},'Programmer')));
  rerender();
  dlg.classList.add('on');
}
/* rattacher une séance importée à un film du catalogue */
const lfilt={cour:'',dir:'',act:'',moods:new Set(),tier:'',era:'',dur:'',kind:'',st:'all',q:'',sort:'rank'};
function titleKey(x){return norm(x).replace(/[^a-z0-9]+/g,' ').trim()}
function titleMatches(a,b){
  const x=titleKey(a),y=titleKey(b);
  if(!x||!y)return false;
  return x===y||(' '+x+' ').includes(' '+y+' ')||(' '+y+' ').includes(' '+x+' ');
}
function openLinkDlg(day,it){
  if(!loaded){toast('Le planning est encore en chargement…');return}
  const {dlg,box}=dlgBox(true);
  box.classList.add('add');
  let pick=null;
  lfilt.q=itemTitle(it);
  if(!visibleFilms(lfilt).length)lfilt.q=itemTitle(it).replace(/^(finir|fin de|suite de)\s+/i,'');
  if(!visibleFilms(lfilt).length)lfilt.q='';
  const list=h('div',{class:'p-addgrid'});
  const cnt=h('span',{class:'p-mute'});
  const ok=h('button',{type:'button',class:'primary',disabled:true},'Valider');
  const fb=h('button',{type:'button'},'Filtrer');
  const q=h('input',{type:'search',placeholder:'Rechercher','aria-label':'Rechercher',value:lfilt.q,oninput:e=>{lfilt.q=e.target.value;clearTimeout(q._t);q._t=setTimeout(draw,150)}});
  const lbl=()=>{ok.disabled=pick==null;const n=activeCount(lfilt);fb.textContent=n?'Filtrer ('+n+')':'Filtrer'};
  function draw(){
    list.textContent='';
    const L=visibleFilms(lfilt);
    const fr=document.createDocumentFragment();
    L.forEach(f=>{
      const t=h('div',{class:'p-mini'+(pick===f[0]?' on':''),onclick:()=>{pick=pick===f[0]?null:f[0];list.querySelectorAll('.p-mini.on').forEach(e=>e.classList.remove('on'));if(pick!=null)t.classList.add('on');lbl()}},
        h('div',{class:'p-pw'},posterEl(f,false),h('span',{class:'p-check'},'✓')),
        h('div',{class:'tt'},f[1]),h('div',{class:'mm'},f[3]+' · '+(f[8]?fmtDur(f[8]):'?')));
      fr.append(t);
    });
    list.append(fr);
    cnt.textContent=L.length+' film'+(L.length>1?'s':'');
    if(!L.length)list.append(h('div',{class:'p-mute',style:'grid-column:1/-1'},'Aucun film avec ces filtres.'));
    lbl();
  }
  const fbox=h('div',{class:'p-fbox hide'},filterControls(lfilt,draw,true));
  fb.onclick=()=>fbox.classList.toggle('hide');
  ok.onclick=()=>{
    if(pick==null)return;
    const f=byId.get(pick);
    if(titleMatches(itemTitle(it),f[1])){linkItem(day,it,f);return}
    openLinkConfirm(day,it,f);
  };
  box.append(
    h('h3',{style:'margin:0'},'Rattacher « '+itemTitle(it)+' » à un film'),
    h('div',{class:'p-row p-bar'},q,fb),
    h('div',{class:'p-row'},cnt),
    fbox,list,
    h('div',{class:'p-row p-foot'},h('span',{class:'p-sp'}),ok));
  dlg.classList.add('on');
  draw();
}
function openLinkConfirm(day,it,f){
  const {dlg,box}=dlgBox();
  box.append(
    h('h3',null,'Les titres ne correspondent pas'),
    h('div',null,'La séance s’appelle « '+itemTitle(it)+' », le film choisi est « '+f[1]+' » ('+f[2]+', '+f[3]+').'),
    h('div',{class:'p-mute',style:'margin-top:6px'},'Veux-tu le rattacher quand même ?'),
    h('div',{class:'p-row'},h('span',{class:'p-sp'}),
      h('button',{type:'button',onclick:()=>openLinkDlg(day,it)},'Choisir un autre film'),
      h('button',{type:'button',class:'primary',onclick:()=>linkItem(day,it,f)},'Valider quand même')));
  dlg.classList.add('on');
}
function linkItem(day,it,f){
  closeDlg();
  mutate('Séance rattachée à « '+f[1]+' »',t=>{it.f=f[0];t.add(day)},[day]);
}
function openSeenDlg(f){
  if(!loaded){toast('Le planning est encore en chargement…');return}
  const {dlg,box}=dlgBox();
  const date=h('input',{type:'date',value:today(),id:'p-sd'});
  let keep=false;
  const note=h('div',{class:'p-seennote'});
  const drawNote=()=>{
    note.textContent='';
    const days=allEntries().filter(x=>x.it.f===f[0]&&!x.it.raw&&!x.it.seen&&x.day>date.value).map(x=>x.day);
    if(!days.length)return;
    const lbl=days.map(d=>dayLabel(d));
    const when=lbl.length>1?lbl.slice(0,-1).join(', ')+' et '+lbl[lbl.length-1]:lbl[0];
    const seg=h('div',{class:'p-seg'});
    [[true,'Oui'],[false,'Non']].forEach(([v,l])=>seg.append(h('button',{type:'button',class:'p-mood'+(keep===v?' on':''),'aria-pressed':keep===v?'true':'false',onclick:()=>{keep=v;drawNote()}},l)));
    note.append(h('div',{class:'p-mute'},'Ce film est aussi prévu '+(days.length>1?'les ':'le ')+when+(when.endsWith('.')?'':'.')+' Souhaitez-vous conserver '+(days.length>1?'ces séances':'cette séance')+' ?'),seg);
  };
  date.onchange=date.oninput=drawNote;
  box.append(h('h3',null,'Marquer « vu »'),h('div',{class:'p-mute'},f[1]+' — '+metaLine(f)),
    h('div',null,h('label',{for:'p-sd'},'Vu le'),date),
    note,
    h('div',{class:'p-row'},h('span',{class:'p-sp'}),
      h('button',{type:'button',onclick:()=>dlg.classList.remove('on')},'Annuler'),
      h('button',{type:'button',class:'primary',onclick:()=>{const d=date.value;if(!/^\d{4}-\d\d-\d\d$/.test(d))return;const k=keep&&allEntries().some(x=>x.it.f===f[0]&&!x.it.raw&&!x.it.seen&&x.day>d);dlg.classList.remove('on');markSeen(f[0],d,k)}},'Enregistrer')));
  drawNote();
  dlg.classList.add('on');
}
function openMoveDlg(day,it){
  const {dlg,box}=dlgBox();
  const date=h('input',{type:'date',value:day,id:'p-md'});
  box.append(h('h3',null,'Déplacer cette séance'),h('div',null,h('label',{for:'p-md'},'Nouvelle date'),date),
    h('div',{class:'p-row'},h('span',{class:'p-sp'}),
      h('button',{type:'button',onclick:()=>dlg.classList.remove('on')},'Annuler'),
      h('button',{type:'button',class:'primary',onclick:()=>{const d=date.value;if(!/^\d{4}-\d\d-\d\d$/.test(d))return;dlg.classList.remove('on');curDay=d;moveToDay(day,it,d)}},'Déplacer')));
  dlg.classList.add('on');
}
/* fermeture d'une modale : clic en dehors ou Échap (pas de bouton « Fermer ») */
function closeDlg(){
  const d=$('#p-dlg');if(!d||!d.classList.contains('on'))return;
  d.classList.remove('on');const c=d._onClose;d._onClose=null;if(c)c();
}
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeDlg()});
function dlgBox(wide){
  const dlg=$('#p-dlg'),box=dlg.querySelector('.box');dlg._onClose=null;box.textContent='';box.className='box'+(wide?' wide':'');
  dlg.style.alignItems='';box.style.marginTop='';box.style.maxHeight='';
  box.append=(...k)=>Element.prototype.append.apply(box,k.filter(x=>x!=null&&x!==false));
  return {dlg,box};
}
/* fige le haut de la modale : si son contenu s'allonge, elle descend sans remonter */
function pinTop(dlg,box){
  const top=Math.max(0,Math.round(box.getBoundingClientRect().top-16));
  dlg.style.alignItems='flex-start';box.style.marginTop=top+'px';box.style.maxHeight='calc(100% - '+top+'px)';
}
function openFreeDlg(day){
  const {dlg,box}=dlgBox();
  const ti=h('input',{type:'text',id:'p-ft',placeholder:'Titre de la séance'});
  const s=h('input',{type:'time',value:'16:00',id:'p-fs'}),e=h('input',{type:'time',value:'18:00',id:'p-fe'});
  box.append(h('h3',null,'Ajouter une séance libre'),h('div',{class:'p-mute'},'Pour un film hors catalogue. Elle sera exportée telle quelle.'),
    h('div',null,h('label',{for:'p-ft'},'Titre'),ti),
    h('div',{class:'p-row'},h('div',null,h('label',{for:'p-fs'},'Début'),s),h('div',null,h('label',{for:'p-fe'},'Fin'),e)),
    h('div',{class:'p-row'},h('span',{class:'p-sp'}),
      h('button',{type:'button',onclick:()=>dlg.classList.remove('on')},'Annuler'),
      h('button',{type:'button',class:'primary',onclick:()=>{const t=ti.value.trim();if(!t||!s.value||!e.value||e.value<=s.value){toast('Titre et heures valides, svp.');return}dlg.classList.remove('on');addFree(day,t,s.value,e.value)}},'Ajouter')));
  dlg.classList.add('on');
}

/* ---------- bloc d'une soirée ---------- */
function itemTitle(it){
  if(it.f!=null){const f=byId.get(it.f);return f[1]+(it.p?' — partie '+it.p+'/2':'')}
  return (it.sm||'').replace(/^(🎬|🎞️)\s*/,'').replace(/\s*\([^()]*,\s*\d{4}\)\s*$/,'');
}
function itemSub(it){
  if(it.f!=null){const f=byId.get(it.f);return f[2]+' · '+f[3]+' · '+fmtDur(filmDur(f,it.p))}
  const m=/\(([^()]*,\s*\d{4})\)\s*$/.exec(it.sm||'');return m?m[1]:'';
}
/* étiquettes du film : DOC, muet, courants, ambiances */
function traitTags(f){
  const t=[];
  if(f[4])t.push(h('span',{class:'p-tag doc'},'DOC'));
  if(isSilent(f))t.push(h('span',{class:'p-tag'},'muet'));
  courOf(f[0]).map(k=>COURL[k]).filter(Boolean).forEach(l=>t.push(h('span',{class:'p-tag cour'},l)));
  return t.concat(moodTags(f));
}
/* étiquettes de situation : vu / commencé (le « prévu » est porté par le bouton, le rang n'est plus affiché) */
function statusTags(f){
  const st=filmState(f[0]);
  const t=[];
  if(!st.seen&&st.partlySeen)t.push(h('span',{class:'p-tag seen'},'Commencé'));
  return t;
}
function nightTags(f){return traitTags(f)}
const LOCK_SVG={
  closed:'<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2.2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  open:'<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2.2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/></svg>'
};
function lockButton(day,n){
  const locked=n.items.every(isLocked);
  const b=h('button',{type:'button',class:'p-soft p-lockbtn',onclick:()=>toggleLock(day)});
  const ic=h('span',{class:'p-ic'});ic.innerHTML=locked?LOCK_SVG.closed:LOCK_SVG.open;
  b.setAttribute('aria-label',locked?'Déverrouiller':'Verrouiller');
  b.append(ic,h('span',{class:'p-locktxt'},locked?'Déverrouiller':'Verrouiller'));
  return b;
}
function renderNight(day,active){
  const n=plan[day];
  const isPast=day<today();
  const wrap=h('div',{class:'p-night'+(active?' p-active':'')+(day===today()?' p-today':''),'data-day':day});
  const empty=!n||!n.items.length;
  if(empty){
    if(isPast)wrap.append(h('div',{class:'p-mute',style:'padding:6px 0'},'Jour sans film.'));
    else wrap.append(h('div',{class:'p-empty',role:'button',tabindex:'0',onclick:()=>openAddDlg(day),onkeydown:e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openAddDlg(day)}}},
      h('div',null,'Cliquez pour ajouter un film')));
  }else{
    layout(day).forEach(x=>{
      const it=x.it;
      const f=it.f!=null?byId.get(it.f):null;
      const cs=f?castOf(f[0]):[];
      const withCast=f&&cs.length&&cs[0]!=='Collectif'?['Avec ',...nameLinks(cs,f)]:null;
      let acts=null,nt=null,tags=null;
      if(active){
        const first=x.i===0&&day<=today();
        if(!it.seen)acts=h('div',{class:'acts'},
          h('button',{type:'button',class:it.seen?'':'p-soft',title:it.seen?'Retirer « vu »':'Marquer comme vu',onclick:()=>toggleItem(day,it)},it.seen?'Vu ✓':'Vu'),
          h('button',{type:'button',class:'p-soft p-arr',disabled:first,onclick:()=>moveItem(day,it,-1),'aria-label':'Monter',title:first?'Impossible de remonter dans le passé':'Monter'},'↑'),
          h('button',{type:'button',class:'p-soft p-arr',onclick:()=>moveItem(day,it,1),'aria-label':'Descendre',title:'Descendre'},'↓'),
          h('button',{type:'button',class:'p-soft',onclick:()=>openMoveDlg(day,it)},'Déplacer'),
          h('button',{type:'button',class:'p-soft',onclick:()=>removeItem(day,it)},'Retirer'));
        if(f){nt=h('div',{class:'p-nt'},f[7]||'Pas de fiche pour ce film.');tags=h('div',{class:'p-tg'},nightTags(f))}
        else nt=h('div',{class:'p-nt p-unlinked'},h('div',{class:'p-mute'},'Ce film n’est rattaché à aucun film du catalogue.'),
          h('button',{type:'button',class:'p-soft',onclick:()=>openLinkDlg(day,it)},'Sélectionner un film'));
      }
      wrap.append(h('div',{class:'p-it film'+(it.seen?' seen':'')},
        f?h('div',{class:'pc'},timeCell(day,x,active),miniPoster(f)):null,
        h('div',{class:'bd'},
          f?null:timeCell(day,x,active),
          h('div',{class:'tt'},itemTitle(it)),
          f?h('div',{class:'p-mute'},dirLinks(f),' · '+f[3]+' · '+fmtDur(filmDur(f,it.p))):h('div',{class:'p-mute'},itemSub(it)),
          f&&withCast?h('div',{class:'p-mute'},withCast):null,
          tags,nt,acts)));
    });
  }
  if(active&&!isPast){
    const foot=h('div',{class:'p-nfoot'});
    if(!empty)foot.prepend(h('button',{type:'button',class:'p-addbtn',onclick:()=>openAddDlg(day)},'Ajouter un film'));
    if(foot.childNodes.length)wrap.append(foot);
  }
  return wrap;
}
/* modale « Ajouter un film » : petit catalogue, recherche, filtres, sélection multiple */
function openAddDlg(day){
  if(!loaded){toast('Le planning est encore en chargement…');return}
  const {dlg,box}=dlgBox(true);
  box.classList.add('add');
  const picked=new Set();
  afilt.st='free';
  const list=h('div',{class:'p-addgrid'});
  const cnt=h('span',{class:'p-mute'});
  const ok=h('button',{type:'button',class:'primary'},'Valider');
  const fb=h('button',{type:'button'},'Filtrer');
  const q=h('input',{type:'search',placeholder:'Rechercher','aria-label':'Rechercher',value:afilt.q,oninput:e=>{afilt.q=e.target.value;clearTimeout(q._t);q._t=setTimeout(draw,150)}});
  const lbl=()=>{ok.textContent=picked.size?'Valider ('+picked.size+')':'Valider';ok.disabled=!picked.size;const n=activeCount(afilt);fb.textContent=n?'Filtrer ('+n+')':'Filtrer'};
  function draw(){
    list.textContent='';
    const L=visibleFilms(afilt);
    const fr=document.createDocumentFragment();
    L.forEach(f=>{
      const poster=posterEl(f,false);
      const on=picked.has(f[0]);
      const t=h('div',{class:'p-mini'+(on?' on':''),onclick:()=>{if(picked.has(f[0]))picked.delete(f[0]);else picked.add(f[0]);t.classList.toggle('on');lbl()}},
        h('div',{class:'p-pw'},poster,h('span',{class:'p-check'},'✓')),
        h('div',{class:'tt'},f[1]),h('div',{class:'mm'},f[3]+' · '+(f[8]?fmtDur(f[8]):'?')));
      fr.append(t);
    });
    list.append(fr);
    cnt.textContent=L.length+' film'+(L.length>1?'s':'');
    if(!L.length)list.append(h('div',{class:'p-mute',style:'grid-column:1/-1'},'Aucun film avec ces filtres.'));
    lbl();
  }
  const fbox=h('div',{class:'p-fbox hide'},filterControls(afilt,draw,true));
  const sw=h('input',{type:'checkbox',id:'p-sw',onchange:e=>{afilt.st=e.target.checked?'todo':'free';draw()}});
  const swl=h('label',{class:'p-switch',for:'p-sw'},sw,h('span',{class:'p-track'}),h('span',{class:'p-swt'},'Afficher les films déjà prévus'));
  fb.onclick=()=>fbox.classList.toggle('hide');
  ok.onclick=()=>{
    if(!picked.size)return;
    dlg.classList.remove('on');
    curDay=day;
    scheduleFilms([...picked],day);
  };
  box.append(
    h('h3',{style:'margin:0'},'Ajouter un film'),
    h('div',{class:'p-row p-bar'},q,fb),
    h('div',{class:'p-row'},cnt,h('span',{class:'p-sp'}),swl),
    fbox,
    list,
    h('div',{class:'p-row p-foot'},
      h('button',{type:'button',onclick:()=>openFreeDlg(day)},'Séance libre'),
      h('span',{class:'p-sp'}),ok));
  dlg.classList.add('on');
  draw();
}
function pickIdeas(){
  const base=FILMS.filter(f=>{
    const st=filmState(f[0]);if(st.seen)return false;
    if(!metaMatch(f,mf))return false;
    if(moodPick.size){const m=MOODS[f[0]]||'';let ok=false;for(const k of moodPick)if(m.includes(k))ok=true;if(!ok)return false}
    return true;
  });
  base.sort((a,b)=>{const ra=ranks.get(a[0]),rb=ranks.get(b[0]);return (ra?ra.pos:99999)-(rb?rb.pos:99999)});
  return base;
}
function courOptions(){
  const n={};FILMS.forEach(f=>courOf(f[0]).forEach(k=>{n[k]=(n[k]||0)+1}));
  return [['','Tous les courants'],...Object.keys(COURL).filter(k=>n[k]).sort((a,b)=>COURL[a].localeCompare(COURL[b],'fr')).map(k=>[k,COURL[k]+' ('+n[k]+')'])];
}
function metaControls(o,withEra,onChange){
  const grid=h('div',{class:'p-filters'});
  if(withEra)grid.append(sel('Époque',ERAS,o.era,v=>{o.era=v;onChange()}));
  grid.append(
    sel('Courant',courOptions(),o.cour,v=>{o.cour=v;onChange()}),
    namePicker('Tous les cinéastes',()=>nameOpts('dir',FILMS.filter(f=>metaMatch(f,Object.assign({},o,{dir:''})))),o.dir,v=>{o.dir=v;onChange()}),
    namePicker('Tous les acteurs',()=>nameOpts('act',FILMS.filter(f=>metaMatch(f,Object.assign({},o,{act:''})))),o.act,v=>{o.act=v;onChange()}));
  return grid;
}
function renderIdeas(){
  const wrap=h('div',{class:'p-panel'});
  wrap.append(h('h3',{style:'margin-top:0'},'Selon mon humeur'));
  const chips=h('div',{class:'p-moods'});
  MOOD_KEYS.forEach(k=>chips.append(h('button',{type:'button',class:'p-mood'+(moodPick.has(k)?' on':''),onclick:()=>{moodPick.has(k)?moodPick.delete(k):moodPick.add(k);ideas=null;render()}},MOOD_LABELS[k])));
  wrap.append(chips);
  wrap.append(metaControls(mf,true,()=>{ideas=null;render()}));
  if(mf.era||mf.cour||mf.dir||mf.act)wrap.append(h('div',{class:'p-row',style:'margin-bottom:6px'},h('button',{type:'button',onclick:()=>{mf.era=mf.cour=mf.dir=mf.act='';ideas=null;render()}},'Effacer les filtres')));
  const base=pickIdeas();
  if(!ideas){
    // 5 idées : 3 parmi les mieux classées, 2 tirées au hasard dans les 60 premières
    const top=base.slice(0,3);
    const pool=base.slice(3,60).sort(()=>Math.random()-.5).slice(0,2);
    ideas=[...top,...pool].map(f=>f[0]);
  }
  wrap.append(h('div',{class:'p-row',style:'margin-bottom:8px'},
    h('span',{class:'p-mute'},base.length+' film'+(base.length>1?'s':'')+' correspondent'+(moodPick.size||mf.era||mf.cour||mf.dir||mf.act?'':' (aucun filtre)')),
    h('span',{class:'p-sp'}),
    h('button',{type:'button',onclick:()=>{ideas=null;render()}},'Autres idées'),
    h('button',{type:'button',onclick:()=>{if(!base.length)return;const f=base[Math.floor(Math.random()*Math.min(base.length,80))];ideas=[f[0]];render()}},'Surprends-moi')));
  ideas.forEach(id=>{const f=byId.get(id);if(f&&!filmState(id).seen)wrap.append(filmCard(f,{quick:curDay}))});
  if(!ideas.length)wrap.append(h('div',{class:'p-mute'},'Aucun film ne correspond.'));
  return wrap;
}
/* ---------- onglet « Catalogue » ---------- */
function sel(name,opts,val,on){
  const s=h('select',{'aria-label':name,onchange:e=>on(e.target.value)});
  opts.forEach(([v,l])=>s.append(h('option',{value:v,selected:String(v)===String(val)},l)));
  return s;
}
function activeCount(F){
  let n=F.moods.size;['tier','era','dur','cour','dir','act','kind'].forEach(k=>{if(F[k]!=='')n++});
  if(F!==afilt&&F!==lfilt&&F!==tfilt&&F.st!=='all')n++;
  return n;
}
/* liste déroulante avec recherche : noms présents dans les films sélectionnés */
function namePicker(allLabel,getOpts,value,onPick){
  const root=h('div',{class:'p-pick'});
  const btn=h('button',{type:'button',class:'p-pickbtn','aria-expanded':'false'},h('span',{class:'p-pickv'},value||allLabel));
  const q=h('input',{type:'search',placeholder:'Rechercher','aria-label':'Rechercher'});
  const list=h('div',{class:'p-picklist'});
  const panel=h('div',{class:'p-pickpanel hide'},q,list);
  let opts=[];
  const draw=()=>{
    list.textContent='';
    const v=norm(q.value.trim());
    const item=(name,label,n)=>h('button',{type:'button',class:'p-pickit'+((name||'')===(value||'')?' on':''),onclick:()=>{value=name;btn.firstChild.textContent=name||allLabel;close();onPick(name)}},h('span',null,label),n!=null?h('span',{class:'p-mute'},n):null);
    if(!v)list.append(item('',allLabel,null));
    const L=opts.filter(o=>!v||norm(o[0]).includes(v));
    L.forEach(o=>list.append(item(o[0],o[0],o[1])));
    if(!L.length)list.append(h('div',{class:'p-mute',style:'padding:8px 10px'},'Aucun résultat'));
  };
  const open=()=>{opts=getOpts();q.value='';draw();panel.classList.remove('hide');root.classList.add('open');btn.setAttribute('aria-expanded','true');list.scrollTop=0};
  const close=()=>{panel.classList.add('hide');root.classList.remove('open');btn.setAttribute('aria-expanded','false')};
  q.oninput=draw;
  btn.onclick=()=>panel.classList.contains('hide')?open():close();
  root.append(btn,panel);
  return root;
}
/* noms (réalisateurs ou acteurs) des films qui passent les autres filtres, avec leur nombre de films */
function nameOpts(kind,films){
  const n=new Map();
  films.forEach(f=>{
    const s=kind==='dir'?names(f[2]):new Set(castOf(f[0]));
    s.forEach(x=>{if(x&&x.toLowerCase()!=='collectif')n.set(x,(n.get(x)||0)+1)});
  });
  return [...n.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'fr'));
}
function filterControls(F,onChange,noState){
  const root=h('div');
  const moods=h('div',{class:'p-moods'});
  const draw=()=>{moods.textContent='';MOOD_KEYS.forEach(k=>moods.append(h('button',{type:'button',class:'p-mood'+(F.moods.has(k)?' on':''),onclick:()=>{F.moods.has(k)?F.moods.delete(k):F.moods.add(k);draw();onChange()}},MOOD_LABELS[k])))};
  draw();
  const tierOpts=[['','Tous les rangs'],...TIER_NAMES.map((n,i)=>[i,(i+1)+' · '+n]),['none','Non classés']];
  let t1=null,t2=null;
  const grid=h('div',{class:'p-filters'},
    noState?null:sel('État',[['all','Tous'],['todo','À voir ou programmé'],['free','À voir, non programmé'],['sched','Programmé'],['seen','Déjà vus']],F.st,v=>{F.st=v;onChange()}),
    sel('Rang',tierOpts,F.tier,v=>{F.tier=v;onChange()}),
    sel('Époque',[['','Toutes les époques'],['muet','Muet'],['1930','Années 30'],['1940','1940–1959'],['1960','1960–1979'],['1980','1980 et après']],F.era,v=>{F.era=v;onChange()}),
    sel('Durée',[['','Toutes durées'],['90','90 min max'],['120','2 h max'],['150','2 h 30 max'],['long','Plus de 2 h 30']],F.dur,v=>{F.dur=v;onChange()}),
    sel('Courant',courOptions(),F.cour,v=>{F.cour=v;onChange()}),
    namePicker('Tous les cinéastes',()=>nameOpts('dir',visibleFilms(Object.assign({},F,{dir:''}))),F.dir,v=>{F.dir=v;onChange()}),
    namePicker('Tous les acteurs',()=>nameOpts('act',visibleFilms(Object.assign({},F,{act:''}))),F.act,v=>{F.act=v;onChange()}),
    sel('Genre',[['','Fiction et docs'],['fiction','Fiction'],['doc','Documentaires']],F.kind,v=>{F.kind=v;onChange()}),
    sel('Tri',[['rank','Par classement'],['dur','Par durée'],['year','Par année'],['title','Par titre']],F.sort,v=>{F.sort=v;onChange()}));
  root.append(moods,grid);
  return root;
}
function openFilters(F,onChange){
  const {dlg,box}=dlgBox(true);
  const cnt=h('span',null);
  const upd=()=>{cnt.textContent='Voir '+visibleFilms(F).length+' films'};
  const ctl=filterControls(F,()=>{upd();onChange()});
  upd();
  box.append(h('h3',null,'Filtrer'),ctl,
    h('div',{class:'p-row'},
      h('button',{type:'button',onclick:()=>{Object.assign(F,{cour:'',dir:'',act:'',tier:'',era:'',dur:'',kind:'',st:F===afilt?'free':'all',sort:'rank'});F.moods.clear();onChange();openFilters(F,onChange)}},'Réinitialiser'),
      h('span',{class:'p-sp'}),
      h('button',{type:'button',class:'primary',onclick:()=>{dlg.classList.remove('on');onChange()}},cnt)));
  dlg.classList.add('on');
}
function renderCatalog(){
  const root=h('div',{style:target?'padding-top:16px':''});
  if(target){
    root.append(h('div',{class:'p-panel p-warn p-row'},
      h('span',null,target.replace?'Choisis le film qui remplace le précédent, pour le '+dayLabel(target.day,true)+'.':'Choisis un film pour le '+dayLabel(target.day,true)+'.'),
      h('span',{class:'p-sp'}),h('button',{type:'button',onclick:()=>{target=null;render()}},'Annuler')));
  }
  const q=h('input',{type:'search',id:'p-q',placeholder:'Rechercher',value:filt.q,'aria-label':'Rechercher',oninput:e=>{filt.q=e.target.value;clearTimeout(q._t);q._t=setTimeout(renderList,150)}});
  const fb=h('button',{type:'button',id:'p-fb',onclick:()=>openFilters(filt,()=>{renderList();const b=$('#p-fb');if(b)b.textContent=filtLabel()})},filtLabel());
  root.append(
    h('div',{class:'p-sticky p-opaque p-row p-bar p-catbar'},q,h('b',{id:'p-count',class:'p-count'}),fb,h('button',{type:'button',onclick:()=>openPosters()},'API')),
    h('div',{id:'p-list',class:'p-grid'}));
  return root;
}
function filtLabel(){const n=activeCount(filt);return n?'Filtrer ('+n+')':'Filtrer'}
function renderKeepFocus(){render()}
function renderList(){
  const L=visibleFilms(filt);const box=$('#p-list');if(!box)return;box.textContent='';
  const cnt=$('#p-count');if(cnt)cnt.textContent=L.length+' film'+(L.length>1?'s':'');
  const fr=document.createDocumentFragment();
  L.forEach(f=>fr.append(filmTile(f)));
  box.append(fr);
  if(!L.length)box.append(h('div',{class:'p-mute',style:'grid-column:1/-1'},'Aucun film avec ces filtres.'));
}

/* ---------- onglet « Séances » ---------- */
function calScroll(){
  const b=body();if(!b)return;
  const el=b.querySelector('.p-cal[data-day="'+addDays(today(),-2)+'"]')||b.querySelector('.p-cal.today');
  if(el)el.scrollIntoView({block:'start'});else b.scrollTop=0;
}
function updateYear(){
  const b=body();const bar=b&&b.querySelector('.p-calbar');if(!bar)return;
  const lab=b.querySelector('#p-year');if(!lab)return;
  const y=bar.getBoundingClientRect().bottom;
  const rows=b.querySelectorAll('.p-cal');
  let lo=0,hi=rows.length-1,res=null;
  while(lo<=hi){const m=(lo+hi)>>1;if(rows[m].getBoundingClientRect().bottom>y){res=rows[m];hi=m-1}else lo=m+1}
  if(res)lab.textContent=res.dataset.day.slice(0,4);
}
/* ligne dépliée : titres sur une seule ligne, « +X » pour les films entièrement masqués */
function fitRows(){
  const b=body();if(!b)return;
  b.querySelectorAll('.p-cal.hasctl').forEach(row=>{
    const fin=row.querySelector('.fin'),more=row.querySelector('.fmore');if(!fin||!more)return;
    const ft=[...fin.querySelectorAll('.ft')];
    const hidden=()=>{const r=fin.getBoundingClientRect();return ft.filter(x=>x.getBoundingClientRect().left>=r.right-1).length};
    more.textContent='+'+ft.length;
    let hcount=hidden();
    more.textContent=hcount?'+'+hcount:'';
    hcount=hidden();
    more.textContent=hcount?'+'+hcount:'';
  });
}
window.addEventListener('resize',()=>{fitRows()});
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>fitRows());
function renderCal(){
  const root=h('div');
  const days=Object.keys(plan).sort();
  const first=days.length&&days[0]<today()?days[0]:today();
  const lastD=days.length&&days[days.length-1]>today()?days[days.length-1]:today();
  const s=first.slice(0,7)+'-01';
  const [ey,em]=lastD.split('-').map(Number);
  const e=ey+'-'+pad(em)+'-'+pad(new Date(ey,em,0).getDate());
  root.append(h('div',{class:'p-sticky p-row p-calbar'},
    h('b',{id:'p-year',class:'p-year'},first.slice(0,4)),
    h('button',{type:'button',class:'p-soft p-todaybtn',onclick:()=>{calScroll();updateYear()}},'Aujourd’hui'),h('span',{class:'p-sp'}),
    h('button',{type:'button',class:'p-soft',onclick:()=>{const q=()=>{const e=body()&&body().querySelector('.p-cal.today');return e?e.getBoundingClientRect().top:null};const t0=q();if(calAll){calAll=false;calOpen=null;calHide.clear()}else{calAll=true;calHide.clear()}render();const t1=q();if(t0!=null&&t1!=null)body().scrollTop+=t1-t0}},calAll?'Tout replier':'Tout déplier'),
    h('div',{class:'p-calact'},h('button',{type:'button',onclick:openSync},'Synchroniser'),h('button',{type:'button',onclick:openBackup},'Sauvegarde'),h('button',{type:'button',onclick:openExport},'Exporter'),MPA?h('button',{type:'button','data-pub':'1',class:ghDirty()?'primary':'',onclick:openPublish},'Publier',ghDirty()?h('span',{class:'p-dot'}):null):null)));
  const list=h('div');
  for(let day=s;day<=e;day=addDays(day,1)){
    const n=plan[day];
    const fin=h('div',{class:'fin'}),f=h('div',{class:'f'},fin,h('span',{class:'fmore'}));
    if(n&&n.items.length)layout(day).forEach((x,i)=>{
      if(i)fin.append(' · ');
      fin.append(h('span',{class:'ft'+(x.it.seen?' s':'')},itemTitle(x.it)));
    });else fin.append(day<today()?'':'—');
    const has=!!(n&&n.items.length),isT=day===today(),canOpen=has||day>=today();
    const open=canOpen&&(isT||(calAll&&has?!calHide.has(day):calOpen===day));
    const toggle=()=>{
      if(!canOpen){return}
      if(isT)return;
      const top0=row.getBoundingClientRect().top;
      if(calAll&&has){if(calHide.has(day))calHide.delete(day);else calHide.add(day)}
      else calOpen=calOpen===day?null:day;
      render();
      const bd=body(),r2=bd&&bd.querySelector('.p-cal[data-day="'+day+'"]');
      if(r2)bd.scrollTop+=r2.getBoundingClientRect().top-top0;
    };
    const lab=isT?'Ce soir':day===addDays(today(),-1)?'Hier':day===addDays(today(),1)?'Demain':dayLabel(day);
    const withCtl=open&&has;
    const row=h('div',{class:'p-cal'+(isT?' today':'')+(has?'':' empty')+(open?' open':'')+(withCtl?' hasctl':''),'data-day':day,'aria-expanded':canOpen&&!isT?(open?'true':'false'):null,onclick:toggle},h('div',{class:'d'},lab),f,
      withCtl?h('div',{class:'p-rowctl',onclick:e=>e.stopPropagation()},lockButton(day,n),
        h('button',{type:'button',class:'p-soft',onclick:()=>{if(Object.keys(plan).some(d=>d>=day))shiftFrom(day,1)}},'+ 1 jour'),
        h('button',{type:'button',class:'p-soft',disabled:canShiftBack(day)?null:'disabled',title:canShiftBack(day)?'Avance ce jour et les suivants d’un jour (réunit avec la veille si elle a des films)':'Possible à partir de demain',onclick:()=>{if(canShiftBack(day))shiftFrom(day,-1)}},'− 1 jour')):null);
    if(open)list.append(h('div',{class:'p-daybox'+(isT?' p-todaybox':'')},row,renderNight(day,true)));
    else list.append(row);
  }
  setTimeout(fitRows,0);
  [...list.children].forEach((c,i,a)=>{if(i&&c.classList.contains('p-daybox')&&a[i-1].classList.contains('p-cal'))a[i-1].classList.add('nodiv')});
  root.append(list);
  return root;
}
function openExport(){
  const {dlg,box}=dlgBox(true);
  box.append(renderExport());
  dlg.classList.add('on');
}
const markExported=ok=>{if(!ok)return;try{localStorage.setItem('ics-exported',icsSig())}catch(e){}if(currentPage()==='programmation'&&tab==='cal')render()};
function canShareFile(){
  try{return MPA&&!!navigator.share&&!!navigator.canShare&&navigator.canShare({files:[new File(['x'],'x.ics',{type:'text/calendar'})]})}catch(e){return false}
}
function renderExport(){
  const root=h('div');
  const evs=buildEvents();
  const seen=allEntries().filter(x=>x.it.seen).length;
  const out=h('div',{id:'p-exout'});
  root.append(h('h3',{style:'margin-top:0'},'Exporter le calendrier'),
    MPA?h('div',{class:'p-panel',style:'margin-bottom:10px'},
      h('div',null,'S’abonner (iPhone, Mac) : plus rien à importer'),
      h('div',{class:'p-mute',style:'margin-top:6px'},'Le calendrier « '+FEED_NAME+' » apparaît tout seul et se met à jour à chaque « Publier ». Il est en lecture seule. Supprime d’abord l’ancien calendrier « films » pour éviter les doublons.'),
      h('div',{class:'p-row',style:'margin-top:10px'},
        h('button',{type:'button',class:'primary',onclick:()=>{location.href=FEED_WEBCAL}},'S’abonner au calendrier'),
        h('button',{type:'button',onclick:async()=>{try{await navigator.clipboard.writeText(FEED_WEBCAL);out.textContent='Lien copié.'}catch(e){out.textContent=FEED_WEBCAL}}},'Copier le lien'))):null,
    h('div',{class:'p-panel'},
      h('div',null,evs.length+' séances, dont '+seen+' déjà vues : elles restent toutes dans le fichier.'),
      h('div',{class:'p-mute',style:'margin-top:6px'},'Pour importer sans doublons : dans Calendrier, supprime d’abord l’ancien calendrier « films », puis ouvre ce fichier. N’importe jamais deux versions ensemble.'),
      h('div',{class:'p-row',style:'margin-top:10px'},
        h('button',{type:'button',class:MPA?'':'primary',onclick:async()=>{const ok=await saveFile('programme-cinema.ics',wrapCal(buildEvents()),out);markExported(ok)}},'Télécharger tout le programme (.ics)'),
        canShareFile()?h('button',{type:'button',onclick:async()=>{
          const f=new File([wrapCal(buildEvents())],'programme-cinema.ics',{type:'text/calendar'});
          try{await navigator.share({files:[f],title:'Programme cinéma'});out.textContent='';markExported(true)}
          catch(e){if(!(e&&e.name==='AbortError'))out.textContent='Le partage n’a pas fonctionné sur cet appareil. Utilise le bouton de téléchargement.'}
        }},'Envoyer… (mail, Fichiers)'):null),
      canShareFile()?h('div',{class:'p-mute',style:'margin-top:8px'},'Sur iPhone, « Envoyer… » ouvre le menu de partage : choisis « Enregistrer dans Fichiers », Mail, AirDrop, etc. sans passer par l’ajout direct au calendrier.'):null),
    h('div',{style:'margin-top:12px'},out));
  return root;
}
function openBackup(){
  const {dlg,box}=dlgBox(true);
  const out=h('div');
  box.append(backupPanel(out),h('div',{style:'margin-top:12px'},out));
  dlg.classList.add('on');
}
/* sauvegarde / restauration de toutes les données (classement + planning) */
function backupData(){
  const tl=window.__tlState?window.__tlState():null;
  const months=[...new Set(Object.keys(plan).map(d=>d.slice(0,7)))].sort();
  const planning={};months.forEach(mk=>{planning[mk]=monthDoc(mk)});
  return {kind:'cine-backup',v:3,at:Date.now(),tierlistDir:tl?{tiers:tl.tiers.map(a=>a.join(',')),n:tl.n}:null,tierlistFilms:(tlf.seq||Object.keys(tlf.moves||{}).length||tlf.period.from||tlf.period.to)?{seq:(tlf.seq||[]).map(a=>a.join(',')),moves:tlf.moves,at:tlf.at,period:tlf.period}:null,tierlist:oldTier,top:{ids:topIds.slice()},planning,posters};
}
function backupPanel(out){
  const msg=h('div',{class:'p-mute',style:'margin-top:8px'});
  const file=h('input',{type:'file',accept:'.json,application/json',style:'display:none',onchange:async e=>{
    const f=e.target.files[0];if(!f)return;
    let d=null;try{d=JSON.parse(await f.text())}catch(err){}
    if(!d||d.kind!=='cine-backup'||!d.planning){msg.textContent='Ce fichier n’est pas une sauvegarde reconnue.';return}
    const nm=Object.keys(d.planning).length;
    msg.textContent='';
    msg.append(h('div',null,'Sauvegarde du '+new Date(d.at).toLocaleString('fr-FR')+' : '+((d.tierlistDir||d.tierlist)?'classement + ':'')+nm+' mois de planning. Elle remplacera ce qui est enregistré ici.'),
      h('button',{type:'button',class:'primary',style:'margin-top:6px',onclick:()=>restoreBackup(d,msg)},'Remplacer mes données par cette sauvegarde'));
  }});
  return h('div',null,h('h3',{style:'margin:0 0 12px'},'Sauvegarde de mes données'),
    h('div',{class:'p-panel'},
      h('div',{class:'p-mute'},'Un fichier avec ton classement et ton planning (films vus compris). Utile pour garder une copie ou passer d’un appareil à l’autre.'),
      h('div',{class:'p-row',style:'margin-top:10px'},
        h('button',{type:'button',onclick:()=>saveFile('cinema-sauvegarde-'+today()+'.json',JSON.stringify(backupData()),out)},'Télécharger une sauvegarde'),
        h('button',{type:'button',onclick:()=>file.click()},'Restaurer depuis un fichier'),
        h('button',{type:'button',onclick:async()=>{
          try{const r=await fetch((MPA?'../':'')+'seed.json',{cache:'no-cache'});if(!r.ok)throw 0;const d=await r.json();
            if(!d||d.kind!=='cine-backup')throw 0;
            msg.textContent='';msg.append(h('div',null,'Données du site, version du '+new Date(d.at).toLocaleString('fr-FR')+'. Elles remplaceront ce qui est enregistré ici.'),
              h('button',{type:'button',class:'primary',style:'margin-top:6px',onclick:()=>restoreBackup(d,msg)},'Remplacer mes données par celles du site'))}
          catch(e){msg.textContent='Pas de données publiées sur le site.'}
        }},'Charger les données du site'),file),msg));
}
async function restoreBackup(d,msg){
  if(!db){msg.textContent='Base indisponible, réessaie.';return}
  try{
    msg.textContent='Restauration…';
    const old=new Set(Object.keys(plan).map(x=>x.slice(0,7)));
    for(const mk of Object.keys(d.planning))await db.doc('planning/'+mk).set(d.planning[mk]);
    for(const mk of old)if(!d.planning[mk])await db.doc('planning/'+mk).set({nights:{},v:1});
    if(d.tierlist)await db.doc('tierlist/state').set({tiers:d.tierlist.tiers,n:d.tierlist.n,at:Date.now()});
    await db.doc('tierlist/films').set(d.tierlistFilms?{seq:d.tierlistFilms.seq,moves:d.tierlistFilms.moves||{},at:Date.now(),period:d.tierlistFilms.period||{from:null,to:null}}:{seq:[],moves:{},at:Date.now(),period:{from:null,to:null}});
    if(d.tierlistDir)await db.doc('tierlist/dir').set({tiers:d.tierlistDir.tiers,n:d.tierlistDir.n,at:Date.now()});
    if(d.top&&Array.isArray(d.top.ids))await db.doc('top/state').set({ids:topClean(d.top.ids),at:Date.now()});
    try{if(d.posters&&Object.keys(d.posters).length)localStorage.setItem('posters-v1',JSON.stringify(Object.assign({},posters,d.posters)))}catch(e){}
    try{localStorage.removeItem('tierlist-v1');localStorage.removeItem('tierlist-dir-v1');localStorage.removeItem('tierlist-films-v1');localStorage.removeItem('planning-v1')}catch(e){}
    msg.textContent='C’est restauré. Rechargement…';
    setTimeout(()=>location.reload(),600);
  }catch(e){msg.textContent='La restauration a échoué : '+(e&&e.message||e)}
}


/* ---------- publication sur le site (GitHub) : le même planning sur tous les appareils ----------
   Le jeton GitHub reste dans le navigateur de cet appareil (localStorage « gh-token »), jamais dans le dépôt ni dans les sauvegardes. */
const GH={repo:'websitecreatorsupreme/film',file:'seed.json',branch:'main'};
let ghRemoteAt=0;
const ghTok=()=>{try{return localStorage.getItem('gh-token')||''}catch(e){return ''}};
const ghNum=k=>{try{return +localStorage.getItem(k)||0}catch(e){return 0}};
const ghSet=(k,v)=>{try{if(v==null)localStorage.removeItem(k);else localStorage.setItem(k,String(v))}catch(e){}};
const ghDirty=()=>{try{return localStorage.getItem('sync-dirty')==='1'}catch(e){return false}};
/* met à jour le bouton « Publier » (blanc + point) dès que l'état « non publié » change */
function refreshPubBtn(){
  document.querySelectorAll('[data-pub]').forEach(btn=>{
    const d=ghDirty();btn.classList.toggle('primary',d);
    const dot=btn.querySelector('.p-dot');
    if(d&&!dot){const sp=document.createElement('span');sp.className='p-dot';btn.append(sp)}
    else if(!d&&dot)dot.remove();
  });
}
window.addEventListener('sync-dirty',refreshPubBtn);
setInterval(refreshPubBtn,1500);
const ghUrlOf=f=>'https://api.github.com/repos/'+GH.repo+'/contents/'+f;
const ghUrl=ghUrlOf(GH.file);
const GH_FEED='programme.ics',FEED_URL='https://websitecreatorsupreme.github.io/film/'+GH_FEED;
const FEED_WEBCAL=FEED_URL.replace(/^https:/,'webcal:');
const ghHead=(extra)=>{const t=ghTok();return Object.assign({Accept:'application/vnd.github+json'},t?{Authorization:'Bearer '+t}:{},extra||{})};
async function ghGet(){
  const r=await fetch(ghUrl+'?ref='+GH.branch+'&t='+Date.now(),{cache:'no-store',headers:ghHead()});
  if(r.status===401)throw new Error('401');
  if(r.status===403||r.status===429)throw new Error('limit');
  if(r.status===404)return {sha:null,data:null};
  if(!r.ok)throw new Error('http '+r.status);
  const j=await r.json();
  let txt;
  if(j.content)txt=decodeURIComponent(escape(atob(j.content.replace(/\s/g,''))));
  else{const rr=await fetch(j.download_url+'?t='+Date.now(),{cache:'no-store'});txt=await rr.text()}
  let data=null;try{data=JSON.parse(txt)}catch(e){}
  ghRemoteAt=data&&data.at||0;
  return {sha:j.sha,data};
}
async function ghPublish(){
  if(!db)throw new Error('db');
  if(dirty.size)await flush();
  const cur=await ghGet();
  const snap=backupData();
  const enc=btoa(unescape(encodeURIComponent(JSON.stringify(snap))));
  const r=await fetch(ghUrl,{method:'PUT',headers:ghHead({'Content-Type':'application/json'}),
    body:JSON.stringify({message:'Planning et classement mis à jour depuis l’appli',content:enc,sha:cur.sha||undefined,branch:GH.branch})});
  if(r.status===401||r.status===403)throw new Error('401');
  if(r.status===404)throw new Error('404');
  if(r.status===409||r.status===422)throw new Error('409');
  if(!r.ok)throw new Error('http '+r.status);
  ghSet('sync-pulled',snap.at);ghSet('sync-dirty',0);ghRemoteAt=snap.at;
  // calendrier d'abonnement : si cette étape échoue, le planning est quand même publié
  snap.feedOk=false;
  try{
    let sha;
    const g=await fetch(ghUrlOf(GH_FEED)+'?ref='+GH.branch+'&t='+Date.now(),{cache:'no-store',headers:ghHead()});
    if(g.ok){const j=await g.json();sha=j.sha}
    const body=btoa(unescape(encodeURIComponent(feedIcs())));
    const r2=await fetch(ghUrlOf(GH_FEED),{method:'PUT',headers:ghHead({'Content-Type':'application/json'}),
      body:JSON.stringify({message:'Calendrier d’abonnement mis à jour depuis l’appli',content:body,sha:sha||undefined,branch:GH.branch})});
    if(r2.ok){snap.feedOk=true;try{localStorage.setItem('ics-exported',icsSig())}catch(e){}}
  }catch(e){}
  return snap;
}
async function ghApply(d,msg){
  await restoreBackup(d,msg);
  ghSet('sync-pulled',d.at);ghSet('sync-dirty',0);
}
/* à l'ouverture : si cet appareil n'a rien de non publié, on prend la version publiée si elle est plus récente */
async function ghAutoPull(){
  if(!MPA||!ghNum('sync-pulled')||ghDirty())return;
  if(Date.now()-ghNum('sync-checked')<45000)return;
  ghSet('sync-checked',Date.now());
  try{
    const cur=await ghGet();
    if(cur.data&&cur.data.kind==='cine-backup'&&cur.data.planning&&cur.data.at>ghNum('sync-pulled')&&!ghDirty())await ghApply(cur.data,{});
  }catch(e){}
}
const ghErr=e=>{const m=String(e&&e.message||e);
  if(m==='401')return 'GitHub refuse le jeton : vérifie qu’il est valide et qu’il a le droit « Contents : Read and write » sur le dépôt film.';
  if(m==='404')return 'Dépôt introuvable avec ce jeton : il doit donner accès au dépôt film.';
  if(m==='409')return 'Le site a été modifié entre-temps. Réessaie dans un instant.';
  if(m==='limit')return 'GitHub limite les requêtes pour le moment. Réessaie dans quelques minutes.';
  return 'Impossible de joindre GitHub ('+m+'). Vérifie ta connexion.'};
function openPublish(){
  const {dlg,box}=dlgBox(true);
  const wrap=h('div');box.append(wrap);dlg.classList.add('on');
  const doPull=async(msg,busy,redraw)=>{
    busy(true);msg.textContent='Vérification…';
    try{
      const cur=await ghGet();
      if(!cur.data||cur.data.kind!=='cine-backup'){msg.textContent='Rien n’a encore été publié.';busy(false);return}
      msg.textContent='';
      msg.append(h('div',null,'Version du '+new Date(cur.data.at).toLocaleString('fr-FR')+'. Elle remplacera ce qui est enregistré ici'+(ghDirty()?' (y compris tes modifications non publiées).':'.')),
        h('div',{class:'p-row',style:'margin-top:8px'},h('button',{type:'button',class:'primary',onclick:()=>{busy(true);ghApply(cur.data,msg)}},'Remplacer mes données'),h('button',{type:'button',onclick:()=>redraw()},'Annuler')));
      busy(false);
    }catch(e){msg.textContent=ghErr(e);busy(false)}
  };
  const draw=()=>{
    wrap.textContent='';
    wrap.append(h('h3',{style:'margin:0 0 12px'},'Publier sur le site'));
    if(!ghTok()){
      const inp=h('input',{type:'password',placeholder:'Jeton GitHub',autocomplete:'off',style:'flex:1 1 auto;min-width:0'});
      const msg=h('div',{class:'p-mute',style:'margin-top:8px'});
      const go=()=>{const v=inp.value.trim();if(!v){msg.textContent='Colle ton jeton.';return}try{localStorage.setItem('gh-token',v)}catch(e){}draw()};
      wrap.append(h('div',{class:'p-panel'},
        h('div',null,'Pour avoir le même planning sur tous tes appareils, colle ici un jeton GitHub. Il reste sur cet appareil : il faut le coller une fois sur chacun.'),
        h('ol',{class:'p-mute',style:'margin:10px 0 0;padding-left:20px;line-height:1.5'},
          h('li',null,'Ouvre ',h('a',{href:'https://github.com/settings/personal-access-tokens/new',target:'_blank',rel:'noopener',style:'color:inherit;text-decoration:underline'},'github.com/settings/personal-access-tokens/new')),
          h('li',null,'Donne-lui un nom (« Ciné »), choisis une date d’expiration.'),
          h('li',null,'« Repository access » : seulement le dépôt « film ».'),
          h('li',null,'« Permissions » → « Contents » : Read and write.'),
          h('li',null,'« Generate token », copie-le et colle-le ci-dessous.')),
        h('div',{class:'p-row p-keyrow',style:'margin-top:12px;flex-wrap:nowrap'},inp,h('button',{type:'button',class:'primary',onclick:go},'Activer')),
        h('div',{class:'p-mute',style:'margin-top:14px'},'Pas besoin de jeton pour seulement récupérer la version déjà publiée :'),
        h('div',{class:'p-row',style:'margin-top:8px'},h('button',{type:'button',onclick:()=>doPull(msg,b=>wrap.querySelectorAll('button').forEach(x=>x.disabled=b),draw)},'Récupérer la version publiée')),msg));
      inp.addEventListener('keydown',e=>{if(e.key==='Enter')go()});
      return;
    }
    const stat=h('div',{class:'p-mute'},'Vérification…');
    const msg=h('div',{style:'margin-top:10px'});
    const refresh=async()=>{
      const pull=ghNum('sync-pulled');
      stat.textContent='';
      stat.append(h('div',null,'Cet appareil : '+(ghDirty()?'des modifications ne sont pas encore publiées.':(pull?'tout est publié.':'jamais synchronisé.'))));
      try{
        const cur=await ghGet();
        const at=cur.data&&cur.data.at;
        stat.append(h('div',null,'Version publiée : '+(at?new Date(at).toLocaleString('fr-FR'):'aucune')+'.'));
        if(at&&pull&&at>pull)stat.append(h('div',{style:'margin-top:4px;color:#fff'},'Une version plus récente a été publiée depuis un autre appareil.'+(ghDirty()?' Publier ici l’écraserait.':'')));
      }catch(e){stat.append(h('div',null,ghErr(e)))}
    };
    const busy=b=>{wrap.querySelectorAll('button').forEach(x=>x.disabled=b)};
    wrap.append(h('div',{class:'p-panel'},
      stat,
      h('div',{class:'p-mute',style:'margin-top:8px'},'Publier envoie ton planning et ton classement au site, et met à jour le calendrier auquel ton iPhone est abonné. Tes autres appareils récupèrent les données à leur prochaine ouverture, tant qu’ils n’ont pas de modifications non publiées.'),
      h('div',{class:'p-row',style:'margin-top:12px'},
        h('button',{type:'button',class:'primary',onclick:async()=>{
          busy(true);msg.textContent='Publication…';
          try{
            const cur=await ghGet();
            const pull=ghNum('sync-pulled');
            if(pull&&cur.data&&cur.data.at>pull){
              msg.textContent='';
              msg.append(h('div',null,'Un autre appareil a publié une version plus récente ('+new Date(cur.data.at).toLocaleString('fr-FR')+'). La publier d’ici l’écrase.'),
                h('div',{class:'p-row',style:'margin-top:8px'},h('button',{type:'button',class:'primary',onclick:async()=>{busy(true);msg.textContent='Publication…';try{const sn=await ghPublish();msg.textContent='C’est publié.'+(sn.feedOk?'':' Le calendrier d’abonnement n’a pas pu être mis à jour.');draw()}catch(e){msg.textContent=ghErr(e);busy(false)}}},'Publier quand même'),
                  h('button',{type:'button',onclick:()=>draw()},'Annuler')));
              busy(false);return;
            }
            const sn=await ghPublish();msg.textContent='C’est publié. Tes autres appareils le récupèrent à leur prochaine ouverture.'+(sn.feedOk?' Le calendrier d’abonnement est à jour.':' Le calendrier d’abonnement n’a pas pu être mis à jour.');if(sn.feedOk&&currentPage()==='programmation'&&tab==='cal')render();
            refresh();busy(false);
          }catch(e){msg.textContent=ghErr(e);busy(false)}
        }},'Publier mes données'),
        h('button',{type:'button',onclick:()=>doPull(msg,busy,draw)},'Récupérer la version publiée'),
        h('button',{type:'button',class:'p-soft',onclick:()=>{try{localStorage.removeItem('gh-token')}catch(e){}draw()}},'Changer le jeton')),
      msg));
    refresh();
  };
  draw();
}

/* ---------- rendu général ---------- */
let lastTab=null;
function render(){
  const root=body();if(!root)return;
  if(currentPage()==='tierlist'){markChipsSeen();return}
  const sc=root.scrollTop;
  root.textContent='';
  if(failed){root.append(h('div',{class:'p-panel p-warn'},'Le planning n’a pas pu être chargé. Recharge la page pour réessayer.'));return}
  if(!loaded){root.append(h('div',{class:'p-mute'},'Chargement du planning…'));return}
  if(tab==='catalog'){root.append(renderCatalog());renderList()}
  else if(tab==='top')root.append(renderTop());
  else root.append(renderCal());
  if(tab==='cal'&&lastTab!=='cal')calScroll();
  else if(tab!=='catalog')root.scrollTop=sc;
  if(tab==='cal'){root.onscroll=()=>requestAnimationFrame(updateYear);updateYear()}else root.onscroll=null;
  lastTab=tab;
  saveNav();
  markChipsSeen();
}
function markChipsSeen(){
  const s={};
  Object.values(plan).forEach(n=>n.items.forEach(it=>{if(it.f==null)return;const e=s[it.f]||(s[it.f]={any:0,all:1});e.any=1;if(!it.seen)e.all=0}));
  document.querySelectorAll('.chip[data-id]').forEach(c=>{
    if(c.classList.contains('dir')){const d=DIRS.find(x=>x.k===c.dataset.id);c.classList.toggle('seen',!!(d&&d.f.length&&d.f.every(id=>filmState(id).seen)));return}
    const e=s[c.dataset.id];c.classList.toggle('seen',!!(e&&e.any&&e.all))});
}
window.__progMark=()=>markChipsSeen();
function buildShell(){
  const p=$('#prog');
  p.textContent='';
  p.append(h('div',{id:'p-body'}));
  const dlg=h('div',{id:'p-dlg',role:'dialog','aria-modal':'true',onclick:e=>{if(e.target.id==='p-dlg')closeDlg()}},h('div',{class:'box'}));
  const dirs=[...new Set(FILMS.flatMap(f=>[...names(f[2])]))].filter(n=>n!=='collectif').sort((a,b)=>a.localeCompare(b,'fr'));
  const cnt={};FILMS.forEach(f=>castOf(f[0]).forEach(a=>{cnt[a]=(cnt[a]||0)+1}));
  const acts=Object.keys(cnt).filter(a=>a!=='Collectif').sort((a,b)=>cnt[b]-cnt[a]||a.localeCompare(b,'fr'));
  const dl1=h('datalist',{id:'p-dl-dir'},dirs.map(d=>h('option',{value:d})));
  const dl2=h('datalist',{id:'p-dl-act'},acts.map(a=>h('option',{value:a})));
  const toastEl=h('div',{id:'p-toast',role:'status'});
  document.body.append(dlg,toastEl,dl1,dl2);
  /* flou de l'arrière-plan : filtre sur la page (fiable), piloté par l'état des modales */
  const syncBlur=()=>document.body.classList.toggle('p-modal',[...document.querySelectorAll('#p-dlg,#dlg')].some(e=>e.classList.contains('on')));
  document.querySelectorAll('#p-dlg,#dlg').forEach(e=>new MutationObserver(syncBlur).observe(e,{attributes:true,attributeFilter:['class']}));
  const hb=$('#hidesn');
  if(hb){
    const apply=()=>{const on=localStorage.getItem('tl-hide-seen')==='1';document.body.classList.toggle('hide-seen',on);hb.textContent=on?'Afficher les films vus':'Masquer les films vus'};
    hb.onclick=()=>{try{localStorage.setItem('tl-hide-seen',localStorage.getItem('tl-hide-seen')==='1'?'0':'1')}catch(e){}apply()};
    apply();
  }
}

/* ---------- chargement ---------- */
/* retire du planning les films qui ne sont plus au catalogue (ex. un film supprimé) ; renvoie les jours modifiés */
function pruneOrphans(p){
  const ch=[];
  Object.keys(p).forEach(d=>{const n=p[d];if(!n||!Array.isArray(n.items))return;
    if('cap' in n)delete n.cap;
    const k=n.items.filter(it=>it.f==null||byId.has(it.f));
    if(k.length!==n.items.length){n.items=k;ch.push(d)}});
  return ch;
}
function applySnapshot(snap){
  const np={};
  snap.docs.forEach(d=>{
    const data=d.data();if(!data||!data.nights)return;
    Object.keys(data.nights).forEach(day=>{const n=data.nights[day];if(n&&Array.isArray(n.items))np[day]=JSON.parse(JSON.stringify(n))});
  });
  const gone=pruneOrphans(np);
  plan=np;planVer++;
  gone.forEach(d=>touch(d));
}
let started=false;
async function start(){
  if(started)return;started=true;
  computeRanks();render();
  const t=setTimeout(()=>{if(!loaded){
    // base indisponible : on retombe sur la copie de cet appareil
    try{const l=JSON.parse(localStorage.getItem('planning-v1')||'null');if(l){pruneOrphans(l);plan=l;planVer++}}catch(e){}
    if(Object.keys(plan).length){loaded=true;status('Hors ligne : copie de cet appareil');}else failed=true;
    render();
  }},14000);
  try{
    db=await claude.use('db');
  }catch(e){db=null}
  setTimeout(ghAutoPull,1500);
  if(db)topLoad().then(()=>{if(currentPage()==='top'&&loaded)render()});
  if(db)tlLoad().then(()=>{computeRanks();if(currentPage()!=='tierlist'&&loaded)render()});
  try{posters=Object.assign(JSON.parse(localStorage.getItem('posters-v1')||'{}'),posters)}catch(e){}
  if(!db){
    clearTimeout(t);
    try{const l=JSON.parse(localStorage.getItem('planning-v1')||'null');if(l){pruneOrphans(l);plan=l;planVer++}}catch(e){}
    try{topIds=topClean(JSON.parse(localStorage.getItem('top-v1')||'null'))}catch(e){}
    topLoaded=true;
    loaded=Object.keys(plan).length>0;failed=!loaded;status('Base indisponible');render();return;
  }
  let first=true;
  db.collection('planning').onSnapshot(snap=>{
    if(dirty.size||saving)return;
    if(first&&snap.metadata&&snap.metadata.fromCache&&snap.empty)return; // pas de réponse définitive
    first=false;
    applySnapshot(snap);
    clearTimeout(t);loaded=true;failed=false;
    if(!statusTxt)status('Enregistré');
    render();
  },err=>{clearTimeout(t);if(!loaded){failed=true;render()}});
}

/* ---------- onglet « TOP » : mes 10 films préférés ---------- */
const TOP_N=10;
let topIds=Array(TOP_N).fill(null), topLoaded=false;
function topClean(a){
  const r=Array(TOP_N).fill(null);
  (Array.isArray(a)?a:[]).slice(0,TOP_N).forEach((v,i)=>{if(v!=null&&byId.has(+v)&&!r.includes(+v))r[i]=+v});
  return r;
}
async function topLoad(){
  try{const s=await db.doc('top/state').get();if(s&&s.exists){const d=s.data();topIds=topClean(d&&d.ids)}}catch(e){}
  topLoaded=true;
}
function topSave(){
  try{localStorage.setItem('top-v1',JSON.stringify(topIds))}catch(e){}
  if(!db)return;
  Promise.resolve().then(()=>db.doc('top/state').set({ids:topIds.slice(),at:Date.now()})).catch(()=>toast('Le TOP n’a pas pu être enregistré.'));
}
function topMove(i,t){
  if(t<0||t>=TOP_N||t===i)return;
  const [v]=topIds.splice(i,1);topIds.splice(t,0,v);
  topSave();render();
}
function topText(){
  const L=['Mon TOP 10'];
  topIds.forEach((id,i)=>{const f=id!=null?byId.get(id):null;L.push((i+1)+'. '+(f?f[1]+' ('+f[2]+', '+f[3]+')':'—'))});
  return L.join('\n');
}
async function topCopy(){
  const t=topText();let ok=false;
  try{await navigator.clipboard.writeText(t);ok=true}catch(e){}
  if(!ok){
    try{const ta=h('textarea',{style:'position:fixed;top:0;left:0;opacity:0'});ta.value=t;document.body.append(ta);ta.focus();ta.select();ok=document.execCommand('copy');ta.remove()}catch(e){}
  }
  toast(ok?'Le classement a bien été copié dans le presse-papier':'La copie n’a pas fonctionné sur cet appareil.');
}
const GRAB_SVG='<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" fill="currentColor"><circle cx="7" cy="4.5" r="1.6"/><circle cx="13" cy="4.5" r="1.6"/><circle cx="7" cy="10" r="1.6"/><circle cx="13" cy="10" r="1.6"/><circle cx="7" cy="15.5" r="1.6"/><circle cx="13" cy="15.5" r="1.6"/></svg>';
function topSlot(i,id,list){
  const f=id!=null?byId.get(id):null;
  const el=h('div',{class:'p-slot'+(f?' full':''),'data-i':i,tabindex:0,role:'button','aria-label':'Choisir le film n° '+(i+1),
    onclick:e=>{if(e.target.closest('.p-grab'))return;openTopDlg(i)},
    onkeydown:e=>{if(e.target===el&&(e.key==='Enter'||e.key===' ')){e.preventDefault();openTopDlg(i)}}});
  el.append(h('span',{class:'p-rk'},String(i+1)));
  if(!f){el.append(h('span',{class:'p-tempty'},'Choisir un film'));return el}
  const g=h('button',{type:'button',class:'p-grab','aria-label':'Déplacer « '+f[1]+' » (flèches haut et bas)',title:'Glisser pour réordonner',
    onpointerdown:e=>topDrag(e,i,list,g),
    onkeydown:e=>{
      if(e.key==='ArrowUp'||e.key==='ArrowDown'){
        e.preventDefault();e.stopPropagation();
        const t=i+(e.key==='ArrowUp'?-1:1);
        if(t<0||t>=TOP_N)return;
        topMove(i,t);
        setTimeout(()=>{const n=document.querySelector('.p-slot[data-i="'+t+'"] .p-grab');if(n)n.focus()},0);
      }else if(e.key==='Enter'||e.key===' ')e.stopPropagation();
    }});
  g.innerHTML=GRAB_SVG;
  el.append(h('div',{class:'p-tpost'},posterEl(f,false)),
    h('div',{class:'p-tinfo'},h('div',{class:'p-tt'},f[1]),h('div',{class:'p-tm'},f[2]+' · '+f[3])),g);
  return el;
}
/* glisser-déposer : la ligne suit le doigt, les autres s'écartent ; au relâchement l'ordre est enregistré */
function topDrag(e,i,list,handle){
  if(e.pointerType==='mouse'&&e.button!==0)return;
  e.preventDefault();e.stopPropagation();
  const slots=[...list.children],el=slots[i],sc=body();
  const H=slots.length>1?slots[1].offsetTop-slots[0].offsetTop:96;
  const startY=e.clientY,startScroll=sc.scrollTop;
  let lastY=startY,t=i,raf=0;
  el.classList.add('drag');document.body.classList.add('p-dragging');
  try{handle.setPointerCapture(e.pointerId)}catch(err){}
  const apply=()=>{
    const dy=lastY-startY+(sc.scrollTop-startScroll);
    const d=Math.max(-i*H,Math.min((slots.length-1-i)*H,dy));
    el.style.transform='translateY('+d+'px)';
    t=Math.max(0,Math.min(slots.length-1,Math.round(i+d/H)));
    slots.forEach((s,k)=>{
      if(k===i)return;
      let sh=0;if(i<t&&k>i&&k<=t)sh=-H;else if(i>t&&k<i&&k>=t)sh=H;
      s.style.transform=sh?'translateY('+sh+'px)':'';
    });
    slots.forEach((s,k)=>{const r=s.querySelector('.p-rk');if(r)r.textContent=String((k===i?t:(i<t&&k>i&&k<=t)?k-1:(i>t&&k<i&&k>=t)?k+1:k)+1)});   // numéros mis à jour en direct
  };
  const loop=()=>{
    const r=sc.getBoundingClientRect();
    if(lastY<r.top+56)sc.scrollTop-=10;else if(lastY>r.bottom-56)sc.scrollTop+=10;
    apply();raf=requestAnimationFrame(loop);
  };
  const move=ev=>{lastY=ev.clientY};
  const end=ev=>{
    cancelAnimationFrame(raf);
    window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',end);window.removeEventListener('pointercancel',end);
    document.body.classList.remove('p-dragging');
    const go=ev.type!=='pointercancel'&&t!==i;
    slots.forEach((s,k)=>{s.style.transform='';s.classList.remove('drag');const r=s.querySelector('.p-rk');if(r)r.textContent=String(k+1)});
    if(go)topMove(i,t);
  };
  window.addEventListener('pointermove',move);window.addEventListener('pointerup',end);window.addEventListener('pointercancel',end);
  raf=requestAnimationFrame(loop);
}
function renderTop(){
  const root=h('div',{class:'p-top'});
  const list=h('div',{class:'p-toplist'});
  topIds.forEach((id,i)=>list.append(topSlot(i,id,list)));
  root.append(h('div',{class:'p-tophead'},h('h2',null,'Mon TOP 10'),h('button',{type:'button',class:'p-copy',onclick:topCopy},'Copier')),list);
  return root;
}
/* modale de choix : la même que « Ajouter un film », mais un seul film, et seuls les films vus au départ */
function openTopDlg(slot){
  if(!loaded||!topLoaded){toast('Les données sont encore en chargement…');return}
  const {dlg,box}=dlgBox(true);
  box.classList.add('add');
  Object.assign(tfilt,{cour:'',dir:'',act:'',tier:'',era:'',dur:'',kind:'',st:'seen',q:'',sort:'rank'});tfilt.moods.clear();
  const list=h('div',{class:'p-addgrid'});
  const cnt=h('span',{class:'p-mute'});
  const fb=h('button',{type:'button'},'Filtrer');
  const q=h('input',{type:'search',placeholder:'Rechercher','aria-label':'Rechercher',oninput:e=>{tfilt.q=e.target.value;clearTimeout(q._t);q._t=setTimeout(draw,150)}});
  const lbl=()=>{const n=activeCount(tfilt);fb.textContent=n?'Filtrer ('+n+')':'Filtrer'};
  function draw(){
    list.textContent='';
    const L=visibleFilms(tfilt).filter(f=>!topIds.includes(f[0]));
    const fr=document.createDocumentFragment();
    L.forEach(f=>{
      fr.append(h('div',{class:'p-mini',tabindex:0,role:'button',onclick:()=>pick(f[0]),onkeydown:e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();pick(f[0])}}},
        h('div',{class:'p-pw'},posterEl(f,false)),
        h('div',{class:'tt'},f[1]),h('div',{class:'mm'},f[3]+' · '+(f[8]?fmtDur(f[8]):'?'))));
    });
    list.append(fr);
    cnt.textContent=L.length+' film'+(L.length>1?'s':'');
    if(!L.length)list.append(h('div',{class:'p-mute',style:'grid-column:1/-1'},
      tfilt.st==='seen'&&!activeCount(tfilt)&&!tfilt.q.trim()?'Aucun film vu à choisir pour l’instant. Active « Afficher les films non vus » pour piocher dans tout le catalogue.':'Aucun film avec ces filtres.'));
    lbl();
  }
  function pick(id){
    topIds[slot]=id;
    topSave();dlg.classList.remove('on');render();
  }
  const fbox=h('div',{class:'p-fbox hide'},filterControls(tfilt,draw,true));
  const sw=h('input',{type:'checkbox',id:'p-sw-top',onchange:e=>{tfilt.st=e.target.checked?'all':'seen';draw()}});
  const swl=h('label',{class:'p-switch',for:'p-sw-top'},sw,h('span',{class:'p-track'}),h('span',{class:'p-swt'},'Afficher les films non vus'));
  fb.onclick=()=>fbox.classList.toggle('hide');
  box.append(
    h('h3',{style:'margin:0'},'Choisir le film n° '+(slot+1)),
    h('div',{class:'p-row p-bar'},q,fb),
    h('div',{class:'p-row'},cnt,h('span',{class:'p-sp'}),swl),
    fbox,
    list,
    topIds[slot]!=null?h('div',{class:'p-row p-foot'},
      h('button',{type:'button',onclick:()=>{topIds[slot]=null;topSave();dlg.classList.remove('on');render()}},'Retirer de mon TOP'),h('span',{class:'p-sp'})):null);
  dlg.classList.add('on');
  draw();
}

/* ---------- pages : programmation, catalogue, tierlist, top ---------- */
const PAGES=[['programmation','Séances','cal'],['catalogue','Catalogue','catalog'],['tierlist','Tierlist',null],['top','TOP','top']];
const MPA=!!(document.body&&document.body.dataset.page);   // site : une adresse par page ; artefact : #ancre
function currentPage(){
  const s=MPA?document.body.dataset.page:(location.hash||'').replace('#','');
  return PAGES.some(x=>x[0]===s)?s:'programmation';
}
function pageHref(slug){return MPA?'../'+slug+'/':'#'+slug}
function saveNav(){try{sessionStorage.setItem('p-nav',JSON.stringify({target,curDay,calMonth}))}catch(e){}}
function restoreNav(){
  try{const s=JSON.parse(sessionStorage.getItem('p-nav')||'null');if(s){target=s.target||null;if(s.curDay)curDay=s.curDay;if(s.calMonth)calMonth=s.calMonth}}catch(e){}
}
function goTab(k){
  saveNav();flush();
  const slug=PAGES.find(x=>x[2]===k)[0];
  if(MPA)location.href='../'+slug+'/';else location.hash='#'+slug;
}
function route(){
  const page=currentPage();
  const pg=PAGES.find(x=>x[0]===page);
  const prog=page!=='tierlist';
  document.body.classList.toggle('v-programme',prog);
  document.querySelectorAll('#nav a').forEach(a=>{const on=a.dataset.p===page;a.classList.toggle('on',on);if(on)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
  document.title=pg[1];
  if(prog)tab=pg[2];
  computeRanks();
  if(prog){render()}
}
function buildNav(){
  const nav=$('#nav');if(!nav)return;nav.textContent='';
  PAGES.forEach(([slug,label])=>nav.append(h('a',{href:pageHref(slug),'data-p':slug},label)));
}
function init(){
  restoreNav();
  buildNav();
  buildShell();
  window.addEventListener('hashchange',()=>{if(!MPA){restoreNav();route()}});
  window.addEventListener('tl-films',()=>{if(currentPage()!=='tierlist'&&loaded)render()});
  window.addEventListener('tl-state',()=>{computeRanks();if(currentPage()!=='tierlist'&&loaded)render()});
  window.addEventListener('pagehide',()=>{if(dirty.size)flush();saveNav()});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&dirty.size)flush()});
  route();
  start();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
