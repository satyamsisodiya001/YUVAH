import { neon } from '@neondatabase/serverless';
import { timingSafeEqual, createHash } from 'node:crypto';

const F=(key,label,type,options=[],extra={})=>({key,label,type,options,required:true,on:true,...extra});
const hostel={showIf:{key:'hostel',value:'Yes'}};
const DEFAULTS={title:'Find your seat for 2027 with YUVAH',subtitle:'Any course, any college or university in India. Send one form and our counsellor will call you.',phone:'',open:true,fields:[
 F('name','Student name','text'),F('mobile','Mobile number','tel'),F('parent','Parent’s number','tel'),
 F('course','Course','suggest',['B.Tech','BCA','BBA','B.Com','B.Sc','BA','MBBS','B.Pharm','Nursing','LLB','MBA','MCA','M.Tech','Diploma','ITI']),
 F('college','College / university','suggest',['Not decided, please guide me']),
 F('qualification','Current qualification','select',['10th','12th appearing','12th passed','Diploma','Graduate','Postgraduate']),
 F('percentage','Percentage','percent'),
 F('hostel','Do you need a hostel?','select',['No','Yes']),
 F('hostelType','Hostel','select',['Boys hostel','Girls hostel'],hostel),
 F('room','Room type','select',['Single seater','Double seater','Triple seater'],hostel)]};

let sql, ready;
const init=()=>ready ||= (async()=>{
  sql=neon(process.env.DATABASE_URL);
  await sql`create table if not exists inquiries(id serial primary key, created_at timestamptz default now(), data jsonb not null, status text default 'New', note text default '')`;
  await sql`create table if not exists settings(id int primary key, value jsonb not null)`;
})().catch(e=>{ready=null;throw e});
const config_=async()=>(await sql`select value from settings where id=1`)[0]?.value || DEFAULTS;
const hash=s=>createHash('sha256').update(String(s)).digest();
const out=(b,status=200)=>Response.json(b,{status,headers:{'cache-control':'no-store'}});

export default async req=>{
  try{
    await init();
    if(req.method==='GET') return out(await config_());
    const b=await req.json();
    if(b.action==='submit'){
      const cfg=await config_(), d={}, v=b.data||{};
      if(!cfg.open) return out({error:'Admissions are closed right now.'},403);
      if(b.website) return out({ok:true});
      if(!b.consent) return out({error:'Please tick the consent box.'},400);
      for(const f of cfg.fields){
        if(!f.on || (f.showIf && d[f.showIf.key]!==f.showIf.value)) continue;
        const x=String(v[f.key]??'').trim().slice(0,300);
        const bad=(!x&&f.required) || (x&&(
          (f.type==='tel'&&!/^[6-9]\d{9}$/.test(x)) ||
          (f.type==='percent'&&!(Number(x)>=0&&Number(x)<=100)) ||
          (f.type==='select'&&!f.options.includes(x))));
        if(bad) return out({error:`Please check: ${f.label}`},400);
        d[f.key]=x;
      }
      const dup=await sql`select id from inquiries where data->>'mobile'=${d.mobile||''} and coalesce(data->>'course','')=${d.course||''} and created_at>now()-interval '1 day'`;
      if(dup.length) return out({ok:true,id:dup[0].id});
      const [r]=await sql`insert into inquiries(data) values(${JSON.stringify(d)}::jsonb) returning id`;
      return out({ok:true,id:r.id});
    }
    const pass=process.env.ADMIN_PASSCODE;
    if(!pass || !timingSafeEqual(hash(b.passcode),hash(pass))) return out({error:'Wrong passcode'},401);
    if(b.action==='list'){
      const q=b.q||'', like=`%${q}%`, s=b.status||'';
      const rows=await sql`select * from inquiries where (${q}::text='' or exists(select 1 from jsonb_each_text(data) e where e.value ilike ${like})) and (${s}::text='' or status=${s}) order by id desc limit ${Math.min(b.limit||50,2000)} offset ${b.offset||0}`;
      const [stats]=await sql`select count(*)::int total, count(*) filter (where (created_at at time zone 'Asia/Kolkata')::date=(now() at time zone 'Asia/Kolkata')::date)::int today, count(*) filter (where status='New')::int fresh, count(*) filter (where data->>'hostel'='Yes')::int hostel from inquiries`;
      return out({rows,stats,config:await config_()});
    }
    if(b.action==='update') await sql`update inquiries set status=${b.status}, note=${b.note} where id=${b.id}`;
    else if(b.action==='delete') await sql`delete from inquiries where id=${b.id}`;
    else if(b.action==='save') await sql`insert into settings values(1,${JSON.stringify(b.config)}::jsonb) on conflict(id) do update set value=excluded.value`;
    else return out({error:'Unknown action'},400);
    return out({ok:true});
  }catch(e){console.error(e);return out({error:'Server error. Please try again.'},500)}
};
export const config={path:'/api',rateLimit:{windowLimit:60,windowSize:60,aggregateBy:['ip','domain']}};
