// حسابات الضيوف: اسم وكلمة مرور ومعرّف من 7 أرقام
// التخزين الدائم في Upstash Redis (متغيرا البيئة)، وإلا ملف محلي يضيع عند إعادة تشغيل Render
const crypto=require('crypto'),fs=require('fs'),path=require('path');
const URL_=process.env.UPSTASH_REDIS_REST_URL,KEY=process.env.UPSTASH_REDIS_REST_TOKEN;
const FILE=path.join(__dirname,'accounts.json');
let local={};try{local=JSON.parse(fs.readFileSync(FILE))}catch(e){}
if(!URL_)console.warn('تنبيه: لا توجد قاعدة بيانات دائمة، الحسابات ستضيع عند إعادة التشغيل');
async function db(cmd){
 if(URL_){const r=await fetch(URL_,{method:'POST',headers:{Authorization:'Bearer '+KEY},body:JSON.stringify(cmd),signal:AbortSignal.timeout(8000)});
  const j=await r.json();if(j.error)throw new Error(j.error);return j.result}
 const[op,k,v,nx]=cmd;
 if(op==='GET')return local[k]??null;
 if(op==='DEL')delete local[k];else{if(nx&&k in local)return null;local[k]=v}
 fs.writeFileSync(FILE,JSON.stringify(local));return'OK'}
const hash=(p,salt)=>new Promise((ok,no)=>crypto.scrypt(p,salt,32,(e,k)=>e?no(e):ok(k.toString('hex'))));
const sha=t=>crypto.createHash('sha256').update(t).digest('hex');
const tries=new Map();setInterval(()=>tries.clear(),60000).unref();
const fail=(m,code)=>({t:'autherr',m,code});
async function auth(m,ip,cur){
 const n=String(m.n??'').replace(/[\u0000-\u001f<>]/g,'').trim(),key='zill:u:'+n.toLowerCase();
 if(m.mode==='tok'){
  const k=await db(['GET','zill:id:'+String(m.id)]),u=k&&JSON.parse(await db(['GET',k])||'null');
  if(!u||u.tok!==sha(String(m.tok)))return fail('انتهت الجلسة، سجّل الدخول من جديد','tok');
  return{t:'auth',n:u.n,id:u.id,tok:String(m.tok)}}
 const c=(tries.get(ip)||0)+1;tries.set(ip,c);
 if(c>10)return fail('محاولات كثيرة، انتظر دقيقة');
 if(m.mode==='link'||m.mode==='setpw'){
  // الربط لا يتم إلا على اتصال سجل دخوله فعلا
  const k=cur&&await db(['GET','zill:id:'+cur.id]),u=k&&JSON.parse(await db(['GET',k])||'null');
  if(!u)return fail('سجّل الدخول أولًا');
  if(m.mode==='setpw'){const p=String(m.p??'');if(u.salt)return fail('لحسابك كلمة مرور بالفعل');
   if(p.length<6||p.length>64)return fail('كلمة المرور 6 أحرف على الأقل');
   u.salt=crypto.randomBytes(16).toString('hex');u.h=await hash(p,u.salt);u.g=true;await db(['SET',k,JSON.stringify(u)]);return{t:'linked',ok:true}}
  const r=await fetch('https://zifblbkmaltzqjpzygle.supabase.co/auth/v1/user',{headers:{apikey:'sb_publishable_Z35_wnKw73ReoucHwRONZQ_K06O8poN',Authorization:'Bearer '+String(m.at)},signal:AbortSignal.timeout(8000)});
  if(!r.ok)return fail('فشل التحقق من الحساب');
  const link='zill:sb:'+(await r.json()).id,other=await db(['GET',link]);
  if(other&&other!==k&&!m.force){const o=JSON.parse(await db(['GET',other])||'null');return{t:'linked',conflict:o?.n||'حساب آخر'}}
  await db(['SET',link,k]);u.g=true;await db(['SET',k,JSON.stringify(u)]);return{t:'linked',ok:true}}
 if(m.mode==='sb'){
  const r=await fetch('https://zifblbkmaltzqjpzygle.supabase.co/auth/v1/user',{headers:{apikey:'sb_publishable_Z35_wnKw73ReoucHwRONZQ_K06O8poN',Authorization:'Bearer '+String(m.at)},signal:AbortSignal.timeout(8000)});
  if(!r.ok)return fail('فشل التحقق من الحساب');
  const s=await r.json(),link='zill:sb:'+s.id,t=crypto.randomBytes(24).toString('hex');
  let k=await db(['GET',link]),u=k&&JSON.parse(await db(['GET',k])||'null');
  if(!u){
   let base=String(s.user_metadata?.full_name||s.user_metadata?.name||'').replace(/[\u0000-\u001f<>]/g,'').trim().slice(0,12).trim();
   if(base.length<3)base='لاعب';
   u={n:base,id:'',tok:'',g:true};
   while(!await db(['SET',k='zill:u:'+u.n.toLowerCase(),JSON.stringify(u),'NX']))u.n=base.slice(0,8)+crypto.randomInt(1000,10000);
   do u.id=String(crypto.randomInt(1000000,10000000));while(!await db(['SET','zill:id:'+u.id,k,'NX']));
   await db(['SET',link,k]);
  }
  u.tok=sha(t);await db(['SET',k,JSON.stringify(u)]);
  return{t:'auth',n:u.n,id:u.id,tok:t}}
 const p=String(m.p??'');
 if(n.length<3||n.length>12)return fail('الاسم من 3 إلى 12 حرفًا');
 if(p.length<6||p.length>64)return fail('كلمة المرور 6 أحرف على الأقل');
 const tok=crypto.randomBytes(24).toString('hex');
 if(m.mode==='new'){
  const salt=crypto.randomBytes(16).toString('hex'),u={n,salt,h:await hash(p,salt),tok:sha(tok),id:''};
  // حجز الاسم أولا ثم رقم غير مستعمل
  if(!await db(['SET',key,JSON.stringify(u),'NX']))return fail('هذا الاسم مأخوذ، اختر غيره');
  do u.id=String(crypto.randomInt(1000000,10000000));while(!await db(['SET','zill:id:'+u.id,key,'NX']));
  await db(['SET',key,JSON.stringify(u)]);
  return{t:'auth',n,id:u.id,tok}}
 const u=JSON.parse(await db(['GET',key])||'null');
 if(!u||!u.salt||u.h!==await hash(p,u.salt))return fail('الاسم أو كلمة المرور غير صحيحة');
 u.tok=sha(tok);await db(['SET',key,JSON.stringify(u)]);
 return{t:'auth',n:u.n,id:u.id,tok}}
module.exports={auth,db};
