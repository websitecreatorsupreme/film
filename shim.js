/* Remplace l'API « claude.use » de l'artefact quand le site tourne hors de Claude :
   les données sont gardées dans le navigateur (localStorage), les fichiers sont téléchargés. */
(function(){
  if(window.claude&&window.claude.use)return;
  const KEY='cine-db-v1';
  let store={};
  try{store=JSON.parse(localStorage.getItem(KEY)||'{}')||{}}catch(e){store={}}
  const subs=[];
  const persist=()=>{localStorage.setItem(KEY,JSON.stringify(store))};
  const copy=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));
  const mk=(path)=>{const d=store[path];return {id:path.split('/').pop(),exists:d!==undefined,data:()=>copy(d),metadata:{fromCache:false,hasPendingWrites:false}}};
  const db={
    doc(path){return {path,id:path.split('/').pop(),
      async get(){return mk(path)},
      async set(d){store[path]=copy(d);persist();subs.slice().forEach(f=>f())},
      onSnapshot(next){const f=()=>next(mk(path));subs.push(f);f();return()=>{const i=subs.indexOf(f);if(i>=0)subs.splice(i,1)}}}},
    collection(c){
      const snap=()=>{const docs=Object.keys(store).filter(k=>k.startsWith(c+'/')).map(k=>mk(k));return {docs,size:docs.length,empty:!docs.length,metadata:{fromCache:false,hasPendingWrites:false}}};
      return {async get(){return snap()},onSnapshot(next){const f=()=>next(snap());subs.push(f);f();return()=>{const i=subs.indexOf(f);if(i>=0)subs.splice(i,1)}}}}
  };
  const downloads={async save(r){
    const mime=/\.ics$/i.test(r.filename)?'text/calendar;charset=utf-8':/\.json$/i.test(r.filename)?'application/json;charset=utf-8':'text/plain;charset=utf-8';
    const blob=new Blob([r.data],{type:mime});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');a.href=url;a.download=r.filename;document.body.appendChild(a);a.click();
    setTimeout(()=>{URL.revokeObjectURL(url);a.remove()},2000);
    return {status:'saved'};
  }};
  window.claude={use:async n=>{if(n==='db')return db;if(n==='downloads')return downloads;throw new Error('indisponible')}};
})();
