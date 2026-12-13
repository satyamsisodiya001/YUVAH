const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
async function api(body){
  const r=await fetch('/api',body?{method:'POST',body:JSON.stringify(body)}:undefined);
  const j=await r.json().catch(()=>({error:'Too many requests or server unavailable. Wait a minute.'}));
  if(!r.ok||j.error) throw Error(j.error||'Request failed');
  return j;
}
