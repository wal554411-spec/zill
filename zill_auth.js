// يضيف الدخول بغوغل وفيسبوك عبر Supabase. شغّله داخل مجلد zill
const fs=require('fs');
const out={};
const read=f=>out[f]??(out[f]=fs.readFileSync(f,'utf8'));
function swap(f,find,put){const s=read(f);if(!s.includes(find))throw new Error('لم أجد الموضع في '+f+': '+find.slice(0,50));out[f]=s.replace(find,()=>put)}
if(read('index.html').includes('function social(')){console.log('مطبّق من قبل');process.exit(0)}

// 1) اللعبة
const client=`const SBURL='https://zifblbkmaltzqjpzygle.supabase.co',SBKEY='sb_publishable_Z35_wnKw73ReoucHwRONZQ_K06O8poN',SBBACK='com.zill.game://auth';
let socialMsg=()=>{};
async function social(provider,msg){
 const B=window.Capacitor?.Plugins?.Browser;if(!B)return msg('هذا الدخول يعمل داخل تطبيق APK فقط');
 socialMsg=msg;msg('⏳ فتح المتصفح…');
 const v=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
 const h=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v)));
 const c=btoa(String.fromCharCode(...h)).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');
 localStorage.setItem('zill_pkce',v);
 B.open({url:SBURL+'/auth/v1/authorize?provider='+provider+'&redirect_to='+encodeURIComponent(SBBACK)+'&code_challenge='+c+'&code_challenge_method=s256'}).catch(()=>msg('تعذر فتح المتصفح'));
}
window.Capacitor?.Plugins?.App?.addListener('appUrlOpen',async({url})=>{
 if(!url.startsWith(SBBACK))return;
 window.Capacitor.Plugins.Browser?.close().catch(()=>{});
 const code=new URLSearchParams(url.split('?')[1]?.split('#')[0]).get('code'),v=localStorage.getItem('zill_pkce');
 if(!code||!v)return socialMsg('لم يكتمل الدخول، حاول مجددًا');
 try{
  const r=await fetch(SBURL+'/auth/v1/token?grant_type=pkce',{method:'POST',headers:{apikey:SBKEY,'Content-Type':'application/json'},body:JSON.stringify({auth_code:code,code_verifier:v})});
  const j=await r.json();if(!j.access_token)return socialMsg('رفض Supabase الدخول، حاول مجددًا');
  localStorage.removeItem('zill_pkce');logging=true;socialMsg('⏳ جارٍ الاتصال…');
  const go=()=>send({t:'auth',mode:'sb',at:j.access_token});hostConn?go():connect(go);
 }catch(e){socialMsg('تعذر الاتصال')}
});
`;
swap('index.html','function loginScreen(',client+'function loginScreen(');
swap('index.html',"if(act==='google')return msg('الدخول بغوغل قريبًا');","if(act==='google'||act==='facebook')return social(act,msg);");

// 2) زر فيسبوك
const g='data-a=\\"google\\">المتابعة بـ Google</button>';
swap('ui/login.js',g,g+'\\n<button class=\\"b g\\" data-a=\\"facebook\\">المتابعة بـ Facebook</button>');

// 3) الخادم
const server=` if(m.mode==='sb'){
  const r=await fetch('https://zifblbkmaltzqjpzygle.supabase.co/auth/v1/user',{headers:{apikey:'sb_publishable_Z35_wnKw73ReoucHwRONZQ_K06O8poN',Authorization:'Bearer '+String(m.at)},signal:AbortSignal.timeout(8000)});
  if(!r.ok)return fail('فشل التحقق من الحساب');
  const s=await r.json(),link='zill:sb:'+s.id,t=crypto.randomBytes(24).toString('hex');
  let k=await db(['GET',link]),u=k&&JSON.parse(await db(['GET',k])||'null');
  if(!u){
   let base=String(s.user_metadata?.full_name||s.user_metadata?.name||'').replace(/[\\u0000-\\u001f<>]/g,'').trim().slice(0,12).trim();
   if(base.length<3)base='لاعب';
   u={n:base,id:'',tok:''};
   while(!await db(['SET',k='zill:u:'+u.n.toLowerCase(),JSON.stringify(u),'NX']))u.n=base.slice(0,8)+crypto.randomInt(1000,10000);
   do u.id=String(crypto.randomInt(1000000,10000000));while(!await db(['SET','zill:id:'+u.id,k,'NX']));
   await db(['SET',link,k]);
  }
  u.tok=sha(t);await db(['SET',k,JSON.stringify(u)]);
  return{t:'auth',n:u.n,id:u.id,tok:t}}
`;
swap('server/accounts.js'," const p=String(m.p??'');",server+" const p=String(m.p??'');");
swap('server/accounts.js','if(!u||u.h!==','if(!u||!u.salt||u.h!==');

// 4) بناء APK
const y='.github/workflows/apk.yml';
swap(y,'@capacitor/app@7','@capacitor/app@7 @capacitor/browser@7');
swap(y,'          cat > android/app/src/main/java',`          sed -i 's#</activity>#<intent-filter><action android:name="android.intent.action.VIEW"/><category android:name="android.intent.category.DEFAULT"/><category android:name="android.intent.category.BROWSABLE"/><data android:scheme="com.zill.game"/></intent-filter></activity>#' android/app/src/main/AndroidManifest.xml
          cat > android/app/src/main/java`);

for(const f in out)fs.writeFileSync(f,out[f]);
console.log('تم ✅');
