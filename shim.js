/* Remplace l'API « claude.use » de l'artefact quand le site tourne hors de Claude :
   les données sont gardées dans le navigateur (localStorage), les fichiers sont téléchargés. */
(function(){
  if(window.claude&&window.claude.use)return;
  const KEY='cine-db-v1',t0=Date.now();   // t0 : les mises en ordre faites au chargement ne comptent pas comme des modifications
  let store={};
  try{store=JSON.parse(localStorage.getItem(KEY)||'{}')||{}}catch(e){store={}}
  const subs=[];
  /* première ouverture sur cet appareil : on part des données du dépôt (seed.json) */
  const seeding=(async()=>{
    if(Object.keys(store).length)return;
    try{
      const r=await fetch((document.body&&document.body.dataset.page?'../':'')+'seed.json',{cache:'no-cache'});if(!r.ok)return;
      const d=await r.json();if(!d||d.kind!=='cine-backup')return;
      Object.keys(d.planning||{}).forEach(k=>{store['planning/'+k]=d.planning[k]});
      if(d.tierlist)store['tierlist/state']={tiers:d.tierlist.tiers,n:d.tierlist.n,at:Date.now()};
      if(d.tierlistDir)store['tierlist/dir']={tiers:d.tierlistDir.tiers,n:d.tierlistDir.n,at:Date.now()};
      if(d.tierlistFilms)store['tierlist/films']={seq:d.tierlistFilms.seq,moves:d.tierlistFilms.moves||{},at:d.tierlistFilms.at||Date.now(),period:d.tierlistFilms.period||{from:null,to:null}};
      if(d.top&&Array.isArray(d.top.ids))store['top/state']={ids:d.top.ids,at:Date.now()};
      if(d.posters&&!localStorage.getItem('posters-v1'))localStorage.setItem('posters-v1',JSON.stringify(d.posters));
      persist();
      try{localStorage.setItem('sync-pulled',String(d.at||Date.now()));localStorage.setItem('sync-dirty','0')}catch(e){}
    }catch(e){}
  })();
  const persist=()=>{localStorage.setItem(KEY,JSON.stringify(store))};
  const copy=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));
  const mk=(path)=>{const d=store[path];return {id:path.split('/').pop(),exists:d!==undefined,data:()=>copy(d),metadata:{fromCache:false,hasPendingWrites:false}}};
  const db={
    doc(path){return {path,id:path.split('/').pop(),
      async get(){return mk(path)},
      async set(d){
        const sig=x=>{if(x&&typeof x==='object'){const y=Object.assign({},x);delete y.at;return JSON.stringify(y)}return JSON.stringify(x)};
        const changed=sig(store[path])!==sig(d);
        store[path]=copy(d);persist();
        if(changed&&(/^planning\//.test(path)||/^top\//.test(path)||(/^tierlist\//.test(path)&&Date.now()-t0>5000))){try{localStorage.setItem('sync-dirty','1');window.dispatchEvent(new Event('sync-dirty'))}catch(e){}}
        subs.slice().forEach(f=>f())},
      onSnapshot(next){const f=()=>next(mk(path));subs.push(f);f();return()=>{const i=subs.indexOf(f);if(i>=0)subs.splice(i,1)}}}},
    collection(c){
      const snap=()=>{const docs=Object.keys(store).filter(k=>k.startsWith(c+'/')).map(k=>mk(k));return {docs,size:docs.length,empty:!docs.length,metadata:{fromCache:false,hasPendingWrites:false}}};
      return {async get(){return snap()},onSnapshot(next){const f=()=>next(snap());subs.push(f);f();return()=>{const i=subs.indexOf(f);if(i>=0)subs.splice(i,1)}}}}
  };
  const downloads={async save(r){
    // iPhone/iPad : un .ics en « text/calendar » s'ouvre directement dans Calendrier (et rien n'est enregistré si on ferme).
    // En « octet-stream », Safari propose de le télécharger dans Fichiers.
    const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
    const mime=/\.ics$/i.test(r.filename)?(ios?'application/octet-stream':'text/calendar;charset=utf-8'):/\.json$/i.test(r.filename)?'application/json;charset=utf-8':'text/plain;charset=utf-8';
    const blob=new Blob([r.data],{type:mime});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');a.href=url;a.download=r.filename;document.body.appendChild(a);a.click();
    setTimeout(()=>{URL.revokeObjectURL(url);a.remove()},2000);
    return {status:'saved'};
  }};
  window.claude={use:async n=>{if(n==='db'){await seeding;return db}if(n==='downloads')return downloads;throw new Error('indisponible')}};
})();
