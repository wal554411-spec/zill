//<battle>
// ===== منطق القتال: نسخة واحدة تستعملها اللعبة والسيرفر (check.js يتأكد من تطابقهما) =====
const GUNS=[
 {id:'knife',n:'سكين',dmg:35,rate:.45,range:2.3,mag:0,reload:0,spread:0,auto:false},
 {id:'pistol',n:'مسدس',dmg:22,rate:.26,range:40,mag:12,reload:1.3,spread:.012,auto:false},
 {id:'pdw',n:'MP5',dmg:13,rate:.085,range:35,mag:30,reload:1.7,spread:.04,auto:true},
 {id:'carbine',n:'M4',dmg:19,rate:.13,range:55,mag:30,reload:2,spread:.018,auto:true},
 {id:'dmr',n:'قنّاصة',dmg:55,rate:.75,range:70,mag:8,reload:2.4,spread:.002,auto:false},
 {id:'lmg',n:'AK-47',dmg:22,rate:.12,range:55,mag:30,reload:2.4,spread:.03,auto:true},
 {id:'shotgun',n:'شوزن',dmg:70,rate:.9,range:14,mag:6,reload:2.8,spread:.05,auto:false},
 {id:'ar',n:'SCAR',dmg:18,rate:.1,range:50,mag:30,reload:2.1,spread:.024,auto:true},
 {id:'deagle',n:'Desert Eagle',dmg:45,rate:.42,range:45,mag:7,reload:1.8,spread:.016,auto:false}];
{const Z={pistol:[23,20,90],pdw:[25,22,100],carbine:[39,30,180],dmr:[150,120,300],lmg:[40,30,180],shotgun:[80,77,230],ar:[35,30,160],deagle:[60,50,250]};
 GUNS.forEach(g=>{g.z=Z[g.id]||[g.dmg,g.dmg,g.dmg];if(g.id==='ar')g.rate=.108;if(g.id==='deagle')g.rate=.55})}
const gunOf=i=>GUNS[i]||GUNS[0];
function battleSpawn(p,ps,env){
 let best=null,bv=-1;
 for(const r of env.rooms){const q=env.mid(r);env.pushOut(q);const v=Math.min(60,...ps.filter(o=>o!==p&&o.alive).map(o=>env.dist(q,o)))+Math.random()*8;if(v>bv){bv=v;best=q}}
 Object.assign(p,{c:false,pr:false,rl:false,x:best.x,z:best.z,hp:200,kits:3,healAt:0,alive:true,wait:0,path:[],back:0});
 env.emit({t:'spawn',i:p.i,x:+best.x.toFixed(2),z:+best.z.toFixed(2)})}
// طلقة من k بالسلاح w على v (أو -1 إن لم تصب). تعيد false إن رُفضت
function battleFire(ps,k,w,v,head,env){
 const g=GUNS[w],now=env.now();
 if(!g||!k||!k.alive)return false;
 k.next=Math.max(k.next||0,now-.3);if(k.next>now+.3)return false;k.next+=g.rate;k.w=w;
 const o=ps[v];const m={t:'shot',k:k.i,w,v:-1};
 if(o&&o!==k&&o.alive&&!(k.team>=0&&o.team===k.team)&&env.dist(k,o)<=g.range+1.5&&env.los(k,o)){
  const z=head===1||head===2?head:0;m.d=g.z[z];m.z=z;o.hp-=m.d;m.v=o.i;
  if(o.hp<=0){o.hp=0;o.alive=false;o.back=3;o.deaths=(o.deaths||0)+1;k.score=(k.score||0)+1;m.dead=true}
  m.hp=o.hp;m.sc=k.score||0}
 env.emit(m);return true}
function battleHeal(p,env){const now=env.now();if(!p||!p.alive||p.hp>=200||!(p.kits>0)||(p.healAt||0)>now)return false;
  p.hp=Math.min(200,p.hp+60);p.kits--;p.healAt=now+5;env.emit({t:'heal',i:p.i,hp:p.hp,kits:p.kits});return true}
function battleBot(p,dt,ps,env){
  if(p.hp<=110)battleHeal(p,env);
 const foes=ps.filter(o=>o!==p&&o.alive&&!(p.team>=0&&o.team===p.team));if(!foes.length)return;
 const t=foes.reduce((a,b)=>env.dist(p,b)<env.dist(p,a)?b:a),d=env.dist(p,t),g=gunOf(p.w);
 const see=d<18&&env.los(p,t);
 p.shot=(p.shot||0)-dt;p.seen=see?(p.seen||0)+dt:0;p.rp=(p.rp||0)-dt;
 if(see){p.ry=Math.atan2(t.x-p.x,t.z-p.z);
  // مهلة قبل أول طلقة ودقة محدودة حتى يبقى اللعب عادلاً
  if(p.seen>.6&&p.shot<=0){p.shot=Math.max(.35,g.rate*3);
   const hit=Math.random()<Math.max(.1,.5-d/40)*(t.c?.7:1);battleFire(ps,p,p.w,hit?t.i:-1,false,env)}}
 if(see&&d<7){p.path=[];return}
 if(p.rp<=0||!p.path.length){p.rp=1+Math.random();p.path=env.path(p,t)}
 let step=5.4*dt;
 while(p.path.length&&step>0){const q=p.path[0],l=q.tp?0:env.dist(p,q);
  if(l<=step){p.x=q.x;p.z=q.z;step-=l;p.path.shift()}
  else{if(!see)p.ry=Math.atan2(q.x-p.x,q.z-p.z);p.x+=(q.x-p.x)/l*step;p.z+=(q.z-p.z)/l*step;step=0}}}
// تعيد true عند انتهاء الجولة
function battleTick(ps,dt,goal,left,env){
 for(const p of ps){if(!p.alive){p.back-=dt;if(p.back<=0)battleSpawn(p,ps,env)}else if(!p.h&&!p.off)battleBot(p,dt,ps,env)}
 return left<=0||ps.some(p=>(p.team>=0?ps.reduce((a,o)=>a+(o.team===p.team?o.score||0:0),0):p.score||0)>=goal)}
//</battle>
module.exports={battleSpawn,battleFire,battleTick,battleHeal};
