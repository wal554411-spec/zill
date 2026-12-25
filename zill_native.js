// دخول غوغل الأصلي: قائمة الحسابات داخل التطبيق. شغّله داخل مجلد zill
const fs=require('fs'),out={};
const read=f=>out[f]??(out[f]=fs.readFileSync(f,'utf8'));
function swap(f,find,put){const s=read(f);if(!s.includes(find))throw new Error('لم أجد الموضع في '+f+': '+find.slice(0,50));out[f]=s.replace(find,()=>put)}
if(read('index.html').includes('function googleNative(')){console.log('مطبّق من قبل');process.exit(0)}

const fn=`async function googleNative(msg){
 const S=window.Capacitor?.Plugins?.SocialLogin;if(!S)return msg('هذا الدخول يعمل داخل تطبيق APK فقط');
 socialMsg=msg;msg('⏳ اختر حسابك…');
 try{
  await S.initialize({google:{webClientId:'49932956184-0skfmgfa0irtfajb01sh6d825c1cg0vl.apps.googleusercontent.com'}});
  const a=await S.login({provider:'google',options:{style:'standard'}});
  const r=await fetch(SBURL+'/auth/v1/token?grant_type=id_token',{method:'POST',headers:{apikey:SBKEY,'Content-Type':'application/json'},body:JSON.stringify({provider:'google',id_token:a.result.idToken})});
  const j=await r.json();if(!j.access_token)return msg('Supabase: '+(j.msg||j.error_description||r.status));
  logging=true;msg('⏳ جارٍ الاتصال…');
  const go=()=>send({t:'auth',mode:'sb',at:j.access_token});hostConn?go():connect(go);
 }catch(e){msg('فشل الدخول: '+(e?.message||e))}
}
`;
swap('index.html','async function social(provider,msg){',fn+"async function social(provider,msg){\n if(provider==='google')return googleNative(msg);");

const y='.github/workflows/apk.yml';
swap(y,'@capacitor/browser@7','@capacitor/browser@7 @capgo/capacitor-social-login@7');
swap(y,'--web-dir=www\n',`--web-dir=www
          node -e 'const f="capacitor.config.json",fs=require("fs"),c=JSON.parse(fs.readFileSync(f));c.plugins={SocialLogin:{providers:{google:true,facebook:false,apple:false,twitter:false}}};fs.writeFileSync(f,JSON.stringify(c))'
`);
for(const f in out)fs.writeFileSync(f,out[f]);
console.log('تم ✅');
