// الأصدقاء: طلبات وحذف وحظر ودعوة. لكل لاعب سجل {av,f,in,b}
const{db}=require('./accounts');
const wallet=require('./wallet');
const online=new Map(); // id -> اتصال الأصدقاء
let status=()=>null;const setStatus=f=>status=f; // أين الصديق: في فريق أو في جولة
const asked=new Map(); // طلبات الانضمام المعلقة: "الطالب>المطلوب" -> وقت الانتهاء
const tx=(ws,m)=>{if(ws&&ws.readyState===1)ws.send(JSON.stringify(m))};
const load=async id=>({likes:0,m:0,w:0,ch:0,av:0,f:[],in:[],b:[],...JSON.parse(await db(['GET','zill:s:'+id])||'{}')});
const save=(id,s)=>db(['SET','zill:s:'+id,JSON.stringify(s)]);
async function card(id){
 const k=await db(['GET','zill:id:'+id]),u=k&&JSON.parse(await db(['GET',k])||'null');
 if(!u)return null;const s=await load(id);return{id,n:u.n,av:s.av,fr:s.fr|0,bn:s.bn|0,on:online.has(id),st:status(id)}}
async function state(ws){
 const me=ws.acc.id,s=await load(me),w=await wallet.load(me),list=async a=>(await Promise.all(a.map(card))).filter(Boolean);
 tx(ws,{t:'so',coins:w.c,own:w.own,av:s.av,fr:s.fr|0,bn:s.bn|0,friends:await list(s.f),reqs:await list(s.in),blocked:await list(s.b)})}
const drop=(a,x)=>a.filter(i=>i!==x);
async function run(ws,m){
 const me=ws.acc.id,id=String(m.id??'');
 if(m.op==='me')return state(ws);
 if(m.op==='profile')return profile(ws,/^\d{7}$/.test(id)?id:me);
 if(m.op==='buy'){await wallet.buy(me,m.i);return state(ws)}
 const s=await load(me);
 if(m.op==='av'){if('ch'in m&&wallet.owns(me,m.ch))s.ch=m.ch|0;if('av'in m)s.av=Math.min(4,Math.max(0,m.av|0));if('fr'in m)s.fr=Math.min(4,Math.max(0,m.fr|0));if('bn'in m)s.bn=Math.min(5,Math.max(0,m.bn|0));await save(me,s);return state(ws)}
 if(!/^\d{7}$/.test(id)||id===me)return tx(ws,{t:'so',note:'معرّف غير صالح'});
 const c=await card(id);if(!c)return tx(ws,{t:'so',note:'لا يوجد لاعب بهذا المعرّف'});
 if(m.op==='like'){
  // إعجاب واحد لكل لاعب في اليوم، وعشرون إعجابا على الأكثر
  const day=new Date().toISOString().slice(0,10);if(s.ld!==day){s.ld=day;s.lk=[]}
  if(s.lk.includes(id))return tx(ws,{t:'so',note:'أعجبت به اليوم'});
  if(s.lk.length>=20)return tx(ws,{t:'so',note:'انتهت إعجابات اليوم'});
  const t=await load(id);if(t.b.includes(me))return;
  s.lk.push(id);t.likes++;await save(me,s);await save(id,t);
  tx(online.get(id),{t:'so',note:ws.acc.n+' أعجب بملفك'});return profile(ws,id)}
 if(m.op==='find')return tx(ws,{t:'so',found:{id,n:c.n,av:c.av}});
 const o=await load(id);
 const link=()=>{s.in=drop(s.in,id);o.in=drop(o.in,me);if(!s.f.includes(id))s.f.push(id);if(!o.f.includes(me))o.f.push(me)};
 const unlink=()=>{s.f=drop(s.f,id);o.f=drop(o.f,me);s.in=drop(s.in,id);o.in=drop(o.in,me)};
 let note='';
 if(m.op==='add'){
  if(s.b.includes(id))note='أزل الحظر أولًا';
  else if(s.f.includes(id))note='أنتما صديقان بالفعل';
  else if(s.f.length>=50)note='قائمتك ممتلئة';
  else if(s.in.includes(id)){link();note='صرتما صديقين'}
  else{note='أُرسل الطلب';if(!o.b.includes(me)&&!o.in.includes(me)&&o.in.length<30){o.in.push(me);tx(online.get(id),{t:'so',freq:{id:me,n:ws.acc.n}})}}}
 else if(m.op==='accept'){if(s.in.includes(id)&&s.f.length<50&&o.f.length<50)link()}
 else if(m.op==='reject')s.in=drop(s.in,id);
 else if(m.op==='remove')unlink();
 else if(m.op==='block'){unlink();if(!s.b.includes(id)&&s.b.length<100)s.b.push(id)}
 else if(m.op==='unblock')s.b=drop(s.b,id);
 else if(m.op==='joinreq'){
  if(!s.f.includes(id))return;const to=online.get(id);
  if(!to)return tx(ws,{t:'so',note:c.n+' غير متصل الآن'});
  asked.set(me+'>'+id,Date.now()+60000);tx(to,{t:'so',joinreq:{id:me,n:ws.acc.n}});return tx(ws,{t:'so',note:'أُرسل طلب الانضمام'})}
 else if(m.op==='joinok'){
  // لا يُقبل إلا طلب أُرسل فعلا ولم تنته مدته
  const k=id+'>'+me,code=String(m.code);if(!(asked.get(k)>Date.now())||!/^\d{4}$/.test(code)||!s.f.includes(id))return;
  asked.delete(k);tx(online.get(id),{t:'so',joinok:{n:ws.acc.n,code}});return}
 else if(m.op==='invite'){
  const code=String(m.code),to=online.get(id);
  if(!s.f.includes(id)||!/^\d{4}$/.test(code))return;
  if(!to)return tx(ws,{t:'so',note:c.n+' غير متصل الآن'});
  tx(to,{t:'so',invite:{n:ws.acc.n,code}});return tx(ws,{t:'so',note:'أُرسلت الدعوة'})}
 else return;
 await save(me,s);await save(id,o);
 if(note)tx(ws,{t:'so',note});
 await state(ws);if(online.has(id))await state(online.get(id))}
async function profile(ws,id){
 const me=ws.acc.id,k=await db(['GET','zill:id:'+id]),u=k&&JSON.parse(await db(['GET',k])||'null');
 if(!u)return tx(ws,{t:'so',note:'لا يوجد لاعب بهذا المعرّف'});
 const t=await load(id),s=id===me?t:await load(me),day=new Date().toISOString().slice(0,10);
 tx(ws,{t:'so',profile:{id,n:u.n,av:t.av,fr:t.fr|0,bn:t.bn|0,ch:t.ch|0,likes:t.likes,m:t.m,w:t.w,on:online.has(id),st:status(id),
  liked:s.ld===day&&s.lk.includes(id),friend:s.f.includes(id),links:id===me?{g:!!u.g||!u.salt,pw:!!u.salt}:undefined}})}
let chain=Promise.resolve(); // عملية واحدة في كل مرة حتى لا تتداخل الكتابة
function social(ws,m){
 if(!ws.acc||!ws.social)return;
 const now=Date.now();if(now-(ws.soT||0)>10000){ws.soT=now;ws.soN=0}if(++ws.soN>30)return;
 chain=chain.then(()=>run(ws,m)).catch(e=>{console.error(e);tx(ws,{t:'so',note:'تعذر الوصول إلى قاعدة البيانات'})});
 return chain}
async function presence(id,on){try{for(const f of (await load(id)).f)tx(online.get(f),{t:'so',presence:{id,on}})}catch(e){console.error(e)}}
function join(ws){ws.social=true;online.set(ws.acc.id,ws);presence(ws.acc.id,true)}
function leave(ws){if(ws.social&&online.get(ws.acc.id)===ws){online.delete(ws.acc.id);presence(ws.acc.id,false)}}
// نتيجة مباراة محتسبة
const record=(id,win)=>chain=chain.then(async()=>{const s=await load(id);s.m++;if(win)s.w++;await save(id,s)}).catch(console.error);
module.exports={social,join,leave,setStatus,record};
