// فحص قبل الرفع: node check.js
const fs=require('fs'),vm=require('vm');
let bad=0;const fail=m=>{bad++;console.log('❌ '+m)};
const syntax=(code,name)=>{try{new vm.Script(code,{filename:name})}catch(e){fail('خطأ كتابة في '+name+': '+e.message+'\n'+e.stack.split('\n').slice(0,3).join('\n'))}};
const html=fs.readFileSync('index.html','utf8').replace(/\r/g,''),map=fs.readFileSync('server/map.js','utf8').replace(/\r/g,'');
for(const [,attr,code] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g))if(!attr.includes('src='))syntax(code,'index.html');
syntax(map,'server/map.js');
syntax(fs.readFileSync('server/server.js','utf8'),'server/server.js');
for(const f of['accounts','friends'])syntax(fs.readFileSync('server/'+f+'.js','utf8'),f+'.js');
// بيانات الخريطة يجب أن تتطابق بين اللعبة والسيرفر
const line=(s,p)=>s.split('\n').find(l=>l.startsWith(p));
for(const n of['BLOCKS','WALLS','DOORS','PROPS','rooms','vents','spots','ROOMS2','SP2','VENTS2','WT','GZ','S']){
 const a=line(html,'const '+n+'='),b=line(map,'const '+n+'=');
 const clean=l=>l.replace(/return p\}\);$/,'').trim();
 if(!a&&!b)continue;
 if(!a||!b)fail('لم أجد '+n+' في أحد الملفين');
 else if(clean(a)!==clean(b))fail(n+' مختلف بين index.html و server/map.js');
}
// منطق القتال يجب أن يتطابق
if(fs.existsSync('server/battle.js')){const core=fs.readFileSync('server/battle.js','utf8').replace(/\r/g,'').split('module.exports')[0],m=html.match(/\/\/<battle>\n([\s\S]*?)\/\/<\/battle>/);
 if(!m||m[1]!==core)fail('server/battle.js مختلف عن منطق القتال في index.html')}
console.log(bad?`يوجد ${bad} مشكلة، لا ترفع`:'✅ كل شيء سليم');
process.exit(bad?1:0);
