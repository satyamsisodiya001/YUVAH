import { neon } from '@neondatabase/serverless';
import { createHmac, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
const FORMS={inquiries:['name','phone','state','course','requirement','message','consent'],internships:['name','phone','email','college','course_year','track','link','motivation','message','program_id','consent'],partners:['name','phone','organisation','type','message','consent']};
const KINDS=[...Object.keys(FORMS),'notices','hostels','certificates','settings','programs'];
const out=(b,status=200,h={})=>Response.json(b,{status,headers:{'cache-control':'no-store',...h}});
const same=(a,b)=>timingSafeEqual(...[a,b].map(s=>createHash('sha256').update(String(s)).digest()));
const sign=e=>createHmac('sha256',process.env.ADMIN_SESSION_SECRET).update(String(e)).digest('hex');
const cookie=(v,age)=>({'set-cookie':`s=${v}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict`});
const authed=req=>{const [,e,m]=(req.headers.get('cookie')||'').match(/(?:^|; )s=(\d+)\.([a-f0-9]+)/)||[];return !!e&&+e>Date.now()&&same(m,sign(e))};
export default async req=>{
  try{
    const u=new URL(req.url), path=u.pathname.slice(5), kind=u.searchParams.get('kind');
    const body=req.method==='POST'?await req.json():{};
    const {ADMIN_PASSCODE:pc,ADMIN_SESSION_SECRET:sec,DATABASE_URL:db}=process.env;
    if(!pc||!sec||!db) return out({error:'Server variables are missing'},500);
    if(path==='admin-login'){
      if(!same(body.passcode,pc)) return out({error:'Wrong passcode'},401);
      const e=Date.now()+288e5; return out({ok:1},200,cookie(`${e}.${sign(e)}`,28800));
    }
    if(path==='admin-logout') return out({ok:1},200,cookie('',0));
    const sql=neon(db);
    if(path==='public'&&['notices','hostels','settings','programs'].includes(kind)){
      const rows=await sql`select id,data,created_at from records where kind=${kind} and coalesce(data->>'active','Yes')='Yes' order by coalesce(data->>'pinned','No') desc, id desc limit 100`;
      if(kind==='programs') for(const r of rows){delete r.data.link;delete r.data.note}
      return out(rows);
    }
    if(path==='status'){
      const [a]=await sql`select data from records where kind='internships' and data->>'phone'=${String(body.phone||'').trim()} and data->>'code'=${String(body.code||'').trim().toUpperCase()}`;
      if(!a) return out({error:'No application found. Check your number and code.'},404);
      const {program,status,program_id}=a.data, res={program,status};
      if(['Approved','Active'].includes(status)){
        const [p]=await sql`select data from records where kind='programs' and id=${Number(program_id)||0}`;
        res.link=p?.data.link; res.note=p?.data.note;
      }
      return out(res);
    }
    if(path==='verify'){
      const [r]=await sql`select data from records where kind='certificates' and upper(data->>'cert_id')=${(u.searchParams.get('id')||'').trim().toUpperCase()}`;
      return out(r?.data||null);
    }
    if(path==='submit'&&body.kind in FORMS){
      const d={};
      for(const k of FORMS[body.kind]) d[k]=String(body.data?.[k]??'').trim().slice(0,600);
      if(!d.name||!/^[6-9]\d{9}$/.test(d.phone)||!d.consent) return out({error:'Enter your name, a 10-digit mobile number and tick consent'},400);
      d.status=body.kind==='internships'?'Pending':'New';
      if(body.kind==='internships'){
        const [p]=await sql`select data from records where kind='programs' and id=${Number(d.program_id)||0} and data->>'active'='Yes'`;
        if(!p) return out({error:'This opening is closed'},400);
        d.program=p.data.title; d.type=p.data.type; d.code=randomBytes(4).toString('hex').toUpperCase();
      }
      await sql`insert into records(kind,data) values(${body.kind},${JSON.stringify(d)}::jsonb)`;
      return out({ok:1,code:d.code});
    }
    if(path==='admin'){
      if(!authed(req)) return out({error:'Please log in'},401);
      if(req.method==='GET'&&KINDS.includes(kind)) return out(await sql`select * from records where kind=${kind} order by id desc limit 5000`);
      const {op,id,data}=body;
      if(!KINDS.includes(body.kind)) return out({error:'Bad request'},400);
      if(op==='delete') await sql`delete from records where id=${id} and kind=${body.kind}`;
      else if(id) await sql`update records set data=${JSON.stringify(data)}::jsonb where id=${id} and kind=${body.kind}`;
      else await sql`insert into records(kind,data) values(${body.kind},${JSON.stringify(data)}::jsonb)`;
      return out({ok:1});
    }
    return out({error:'Not found'},404);
  }catch(e){console.error(e);return out({error:'Could not complete. Check for a duplicate certificate ID or try again.'},500)}
};
export const config={path:'/api/*',rateLimit:{windowLimit:40,windowSize:60,aggregateBy:['ip','domain']}};
