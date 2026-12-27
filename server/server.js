// سيرفر ظل المحطة: كل منطق الأونلاين هنا، والهواتف ترسل حركتها وأفعالها فقط
const http=require('http'),{WebSocketServer}=require('ws');
const {setMap,L2,P,pushOut,rooms:ROOMS,mid,spots,dist,los,path}=require('./map');
const {battleSpawn,battleFire,battleTick,battleHeal}=require('./battle');
const{auth}=require('./accounts');
const friends=require('./friends');
const wallet=require('./wallet');
const R=Math.random,pick=a=>a[R()*a.length|0];
const BOTS=['سلمى','كريم','نورة','ياسين','أمين','ليلى','سامي'],rooms=new Map();
const num=(v,list,d)=>list.includes(+v)?+v:d;
const text=(v,n)=>String(v??'').replace(/[\u0000-\u001f]/g,'').trim().slice(0,n);
const tx=(ws,m)=>{if(ws.readyState===1)ws.send(JSON.stringify(m))};

const giveTeams=r=>{const n=[0,0];r.forEach(p=>{if(p.h){p.tm=p.tm?1:0;n[p.tm]++}});r.forEach(p=>{if(!p.h){p.tm=n[0]<=n[1]?0:1;n[p.tm]++}});r.forEach(p=>p.n=(p.tm?'[أحمر] ':'[أزرق] ')+p.n);return n};
class Room{
 constructor(code,pub,owner){Object.assign(this,{code,clients:[],owner,on:false,meet:false,
  cfg:{name:'غرفة '+code,pub,max:6,bots:0,mode:'classic',team:0,view:'tp',pick:-1,vote:60,kc:18,dur:150,tasks:14,map:0,frags:15}})}
 all(m){this.clients.forEach(c=>tx(c,m))}
 total(){return this.clients.length+Math.min(this.cfg.bots,this.cfg.max-this.clients.length)}
 lobby(only){const l=this.clients.map(c=>c.prof);
  if(this.on&&!only)return;
  (only?[only]:this.clients.filter(c=>!c.away)).forEach(c=>tx(c,{t:'lobby',code:this.code,l,cfg:this.cfg,me:this.clients.indexOf(c),owner:this.clients.indexOf(this.owner),on:this.on}))}
 color(want){const used=this.clients.map(c=>c.prof.s);return used.includes(want)?[0,1,2,3,4,5,6,7].find(i=>!used.includes(i)):want}
 add(ws,m){
  ws.prof={n:text(m.n,12)||'لاعب',s:this.color(num(m.s,[0,1,2,3,4,5,6,7],0)),ch:wallet.owns(ws.acc?.id,m.ch)?num(m.ch,[...Array(17).keys()],0):0,pid:text(m.pid,64),id:ws.acc?.id||''};
  ws.room=this;ws.away=false;this.clients.push(ws);ws.rid=require('crypto').randomBytes(12).toString('hex');tx(ws,{t:'rid',k:ws.rid,code:this.code});this.lobby()}
 // إعادة لاعب انقطع خلال 30 ثانية
 rejoin(ws,k,full){
  const old=this.clients.find(c=>c.rid===k);if(old){this.remove(old);old.terminate()}
  const h=this.held?.get(k);
  if(!this.on||!h||!this.ps.includes(h.p))return tx(ws,{t:'gone'});
  this.held.delete(k);clearTimeout(this.closeT);Object.assign(ws,{room:this,away:false,rid:k,prof:h.prof,p:h.p});h.p.h=true;h.p.off=false;h.p.ws=ws;this.clients.push(ws);
  if(!this.clients.includes(this.owner))this.owner=ws;
  // من أعاد فتح اللعبة يحتاج بيانات المباراة من جديد
  if(full){tx(ws,{t:'you',i:h.p.i});tx(ws,this.startMsg)}
  tx(ws,{t:'rejoined',x:h.p.x,z:h.p.z,dead:this.ps.filter(p=>!p.alive).map(p=>p.i)})}
 remove(ws){
  const i=this.clients.indexOf(ws);if(i<0)return;this.clients.splice(i,1);ws.room=null;
  if(this.on&&ws.p&&ws.rid)(this.held||(this.held=new Map())).set(ws.rid,{p:ws.p,prof:ws.prof});
  const close=()=>{if(!this.clients.length){this.stop();rooms.delete(this.code)}};
  if(!this.clients.length){if(this.on&&ws.p){const p=ws.p;ws.p=null;p.h=false;p.off=true;p.ws=null;p.path=[];p.wait=0;this.closeT=setTimeout(close,180000)}else close();return}
  if(this.owner===ws)this.owner=this.clients[0];
  if(this.cfg.pick>=this.clients.length)this.cfg.pick=-1;
  const p=ws.p;ws.p=null;
  if(this.on&&p){p.h=false;p.off=true;p.ws=null;p.path=[];p.wait=0;this.allVoted()}
  this.lobby()}
 stop(){this.on=this.meet=false;this.held=null;clearInterval(this.timer);clearTimeout(this.voteT);clearTimeout(this.outT)}
 set(m){
  const c=this.cfg;
  if('map'in m)c.map=num(m.map,[0,1],c.map);
  if('name'in m)c.name=text(m.name,20)||c.name;
  if('pub'in m)c.pub=!!m.pub;
  if('max'in m)c.max=Math.max(this.clients.length,num(m.max,[2,3,4,5,6,7,8],c.max));
  if('mode'in m&&['classic','hunt','battle'].includes(m.mode))c.mode=m.mode;
  if('team'in m)c.team=num(m.team,[0,1],c.team);
  if(c.mode!=='battle')c.max=Math.max(this.clients.length,Math.min(6,c.max));
  if('pick'in m)c.pick=num(m.pick,[-1,...this.clients.keys()],-1);
  if('vote'in m)c.vote=num(m.vote,[30,60,90],c.vote);
  if(m.view==='fp'||m.view==='tp')c.view=m.view;
  if('kc'in m)c.kc=num(m.kc,[12,18,30],c.kc);
  if('dur'in m)c.dur=num(m.dur,[90,150,240],c.dur);
  if('frags'in m)c.frags=num(m.frags,[10,15,25],c.frags);
  if('tasks'in m)c.tasks=num(m.tasks,[8,14,20],c.tasks);
  this.lobby()}
 countdown(ws){ // عدّ تنازلي يراه الجميع قبل البدء
  if(this.counting)return;
  if(this.total()<(this.cfg.mode==='classic'?4:2))return this.start(ws);
  this.counting=true;this.all({t:'count'});
  setTimeout(()=>{this.counting=false;if(this.owner===ws&&this.clients.includes(ws)){this.start(ws);this.clients.forEach(c=>c.prof.r=false)}},3000)}
 start(ws){
  const c=this.cfg,n=this.total(),min=c.mode==='classic'?4:2;
  if(this.on)return;
  if(c.mode!=='battle'&&this.clients.length>6)return tx(ws,{t:'err',m:'هذا النمط يتسع لستة لاعبين'});
  if(c.mode==='battle'&&c.team&&c.bots<1&&new Set(this.clients.map(x=>x.prof.tm?1:0)).size<2)return tx(ws,{t:'err',m:'ضع لاعبًا على الأقل في كل فريق'});
  if(n<min)return tx(ws,{t:'err',m:`هذا النمط يحتاج ${min} لاعبين على الأقل، ادعُ أصدقاءك`});
  const used=this.clients.map(x=>x.prof.s),free=[0,1,2,3,4,5,6,7].filter(i=>!used.includes(i));
  const r=[...this.clients.map(x=>({...x.prof,h:true})),...BOTS.slice(0,n-this.clients.length).map((b,i)=>({n:b,s:free[i],ch:1+(Math.random()*16|0),h:false}))];
  const tms=c.mode==='battle'&&c.team;if(tms){const k=giveTeams(r);if(k[0]>4||k[1]>4){return tx(ws,{t:'err',m:'أقصى حجم للفريق 4'})}}
  const imp=c.mode==='hunt'&&c.pick>=0?c.pick:R()*n|0;
  this.ps=r.map((x,i)=>({team:tms?x.tm:-1,n:x.n,s:x.s,h:x.h,i,x:0,z:0,ry:0,y:0,alive:true,body:false,anim:0,path:[],wait:0,score:0,rp:0,tasks:0,ws:this.clients[i]||null}));this.t0=Date.now();
  this.clients.forEach((x,i)=>{x.p=this.ps[i];x.away=false;tx(x,{t:'you',i})});
  Object.assign(this,{on:true,meet:false,imp:this.ps[imp],mode:c.mode,tl:c.dur,done:0,goal:Math.round(c.tasks*n/6),cd:c.mode==='hunt'?5:12,sabT:0,sabCd:r[imp].h?0:20,sus:{},killN:0,last:Date.now()});
  this.seats();
  if(c.mode==='hunt')Object.assign(this.imp,c.map?L2(51,22):P(576,592));
  this.held=null;clearTimeout(this.closeT);
  this.all(this.startMsg={t:'start',r,imp,map:c.map,mode:c.mode,view:c.view,kc:c.kc,dur:c.dur,tasks:c.tasks,frags:c.frags});
  if(c.mode==='battle'){this.tl=300;this.ps.forEach(p=>{p.alive=false;p.w=p.h?3:[1,2,3,6,7,8][R()*6|0]});this.ps.forEach(p=>battleSpawn(p,this.ps,this.env()))}
  this.timer=setInterval(()=>{try{this.tick()}catch(e){console.error(e)}},50)}
 env(){return{rooms:ROOMS,mid,pushOut,dist,los:(a,b)=>!(b.safe>Date.now())&&los(a,b),path,now:()=>Date.now()/1000,emit:m=>{if(m.t==='spawn'&&this.ps[m.i])this.ps[m.i].safe=Date.now()+3000;this.all(m)}}}
 seats(){setMap(this.cfg.map);const c=mid(ROOMS[0]);this.ps.forEach((p,i)=>{p.x=c.x+Math.cos(i*1.047)*3.2;p.z=c.z+Math.sin(i*1.047)*3.2;p.path=[];p.wait=1+R()*2})}
 kill(k,v){
  const hunt=this.mode==='hunt';this.all({t:'kill',k:k.i,v:v.i,n:this.killN++});
  v.alive=false;v.body=!hunt;v.anim=.001;this.cd=hunt?5:this.cfg.kc;
  if(hunt){k.score+=100;v.score+=Math.round(this.cfg.dur-this.tl)}
  this.ps.forEach(w=>{if(w.alive&&w!==k&&dist(w,v)<12&&los(w,v))this.sus[w.i]=k});
  this.check()}
 check(){
  if(!this.on||this.mode==='battle')return;
  const crew=this.ps.filter(p=>p.alive&&p!==this.imp).length;
  if(this.mode==='hunt'){if(!crew)this.end(true);return}
  if(!this.imp.alive)this.end(false);else if(crew<=1)this.end(true);else if(this.done>=this.goal)this.end(false)}
 end(impWon){
  let sc;
  if(this.mode==='hunt'){const el=this.cfg.dur-Math.max(0,this.tl);
   this.ps.forEach(p=>{if(p===this.imp){if(impWon)p.score+=Math.round(2*Math.max(0,this.tl))}else if(p.alive)p.score+=Math.round(el)+100});
   sc=this.ps.map(p=>p.score)}
  if(this.mode==='battle')sc=this.ps.map(p=>p.score);
  this.stop();this.clients.forEach(c=>{c.away=true;c.p=null});this.all({t:'end',impWon,sc});this.reward(impWon,sc)}
 // المكافأة لمباراة دامت دقيقة وفيها لاعبان مسجلان على الأقل
 reward(impWon,sc){
  const real=this.ps.filter(p=>p.ws&&p.ws.acc&&this.clients.includes(p.ws));
  if(Date.now()-this.t0<60000||new Set(real.map(p=>p.ws.acc.id)).size<2)return;
  const sum=t=>this.ps.reduce((a,p,i)=>a+(p.team===t?sc[i]:0),0);
  real.forEach(p=>{const b=this.mode==='battle';
   const win=b?(p.team>=0?sum(p.team)>=sum(1-p.team):sc[p.i]===Math.max(...sc)):(p===this.imp)===impWon;
   const n=(win?200:100)+(b?10*sc[p.i]:50*p.tasks),ws=p.ws;
   friends.record(ws.acc.id,win);
   wallet.earn(ws.acc.id,n).then(got=>tx(ws,{t:'reward',n:got})).catch(console.error)})}
 sab(){if(this.meet||this.sabCd>0||this.mode==='hunt')return;this.sabT=12;this.sabCd=35;this.all({t:'sab'})}
 meeting(by,body){
  this.meet=true;this.votes={};
  const alive=this.ps.filter(p=>p.alive),w=alive.find(p=>!p.h&&!p.off&&this.sus[p.i]?.alive),near=alive.filter(p=>p!==by&&dist(p,body)<10);
  const hint=w?`${w.n}: رأيت ${this.sus[w.i].n} يفعلها!`:near.length?`${by.n}: كان ${near[0].n} قريبًا من الجثة.`:`${by.n}: لم أر أحدًا.`;
  this.all({t:'meet',body:body.i,hint,secs:this.cfg.vote});
  this.voteT=setTimeout(()=>this.tally(),this.cfg.vote*1000);
  this.allVoted()}
 allVoted(){if(this.on&&this.meet&&!this.outT_on&&this.ps.every(q=>!q.h||!q.alive||q.i in this.votes)){clearTimeout(this.voteT);this.voteT=setTimeout(()=>this.tally(),1500)}}
 tally(){
  if(!this.meet||!this.on||this.outT_on)return;clearTimeout(this.voteT);
  const alive=this.ps.filter(p=>p.alive),t={};
  alive.forEach(p=>{let v=this.votes[p.i];
   if(!p.h&&!p.off)v=p!==this.imp&&this.sus[p.i]?.alive?this.sus[p.i].i:R()<.5?-1:pick(alive.filter(o=>o!==p)).i;
   if(v!==undefined)t[v]=(t[v]||0)+1});
  const top=Object.entries(t).sort((a,b)=>b[1]-a[1]);
  const o=top[0]&&+top[0][0]>=0&&(!top[1]||top[0][1]>top[1][1])?+top[0][0]:-1;
  if(o>=0)this.ps[o].alive=false;
  this.ps.forEach(p=>p.body=false);this.cd=15;this.sabT=0;this.seats();this.outT_on=true;
  this.all({t:'out',o});
  this.outT=setTimeout(()=>{this.meet=false;this.outT_on=false;this.check()},3000)}
 bot(p,dt){
  if(p.wait>0){p.wait-=dt;return}
  if(!p.path.length){let t=pick(spots);
   if(p===this.imp&&this.cd<=0)t=pick(this.ps.filter(o=>o!==p&&o.alive));
   p.path=path(p,t)}
  const t=p.path[0],d=t.tp?0:dist(p,t),s=(p===this.imp?4:3.3)*dt;
  if(d<=s){p.x=t.x;p.z=t.z;p.path.shift();if(!p.path.length){p.wait=2+R()*4;if(p!==this.imp&&this.done<this.goal-1&&R()<.5)this.done++}}
  else{p.x+=(t.x-p.x)/d*s;p.z+=(t.z-p.z)/d*s;p.ry=Math.atan2(t.x-p.x,t.z-p.z)}}
 huntBot(p,dt){
  const el=this.cfg.dur-this.tl;if(p===this.imp&&el<5)return;
  const prey=this.ps.filter(o=>o!==this.imp&&o.alive);p.rp-=dt;
  if(p===this.imp){if(p.rp<=0&&prey.length){p.rp=.7+R()*.5;p.path=path(p,prey.reduce((a,b)=>dist(p,b)<dist(p,a)?b:a))}}
  else{const d=dist(p,this.imp),danger=d<9||d<20&&los(p,this.imp);
   if(danger&&p.rp<=0){p.rp=1.2;p.wait=0;
    const q=ROOMS.map(mid).map(q=>({q,v:dist(q,this.imp)-dist(q,p)*.6+R()*4})).reduce((a,b)=>b.v>a.v?b:a).q;pushOut(q);p.path=path(p,q)}
   if(p.wait>0){p.wait-=dt;return}
   if(!p.path.length)p.path=path(p,pick(spots))}
  let step=7.3*dt;
  while(p.path.length&&step>0){const t=p.path[0],d=t.tp?0:dist(p,t);
   if(d<=step){p.x=t.x;p.z=t.z;step-=d;p.path.shift();if(!p.path.length&&p!==this.imp){p.wait=.5+R()*1.5;if(spots.some(k=>dist(k,p)<1)&&R()<.35)p.score+=50}}
   else{p.ry=Math.atan2(t.x-p.x,t.z-p.z);p.x+=(t.x-p.x)/d*step;p.z+=(t.z-p.z)/d*step;step=0}}}
 tick(){
  setMap(this.cfg.map);
  const now=Date.now(),dt=Math.min(.1,(now-this.last)/1000);this.last=now;
  if(!this.on||this.meet)return;
  const hunt=this.mode==='hunt',imp=this.imp;
  if(this.mode==='battle'){this.tl=Math.max(0,this.tl-dt);
   if(battleTick(this.ps,dt,this.cfg.frags,this.tl,this.env()))return this.end(false);
   return this.sendState(dt)}
  this.cd-=dt;this.sabT-=dt;this.sabCd-=dt;
  for(const p of this.ps){if(p.body)p.anim+=dt;if(!p.h&&!p.off&&p.alive)hunt?this.huntBot(p,dt):this.bot(p,dt);if(!this.on||this.meet)return}
  if(hunt){this.tl=Math.max(0,this.tl-dt);
   if(!imp.h&&!imp.off&&this.cd<=0&&this.cfg.dur-this.tl>=5){const v=this.ps.find(o=>o!==imp&&o.alive&&dist(o,imp)<2&&los(o,imp));if(v){this.kill(imp,v);if(!this.on)return}}
   if(this.tl<=0)return this.end(false)}
  else{
   if(!imp.h&&!imp.off&&imp.alive){this.sab();
    if(this.cd<=0){const v=this.ps.find(o=>o!==imp&&o.alive&&dist(o,imp)<2&&!this.ps.some(w=>w!==o&&w!==imp&&w.alive&&dist(w,imp)<9&&los(w,imp)));
     if(v){this.kill(imp,v);if(!this.on)return;imp.path=path(imp,pick(spots));imp.wait=0}}}
   for(const p of this.ps)if(!p.h&&!p.off&&p.alive&&p!==imp){const b=this.ps.find(o=>o.body&&o.anim>2&&dist(o,p)<5&&los(o,p));if(b){this.meeting(p,b);return}}}
  this.sendState(dt)}
 sendState(dt){
  if((this.netT=(this.netT||0)-dt)>0)return;this.netT=.08;
  this.all({t:'state',d:this.done,tl:this.tl,p:this.ps.map(p=>[+p.x.toFixed(2),+p.z.toFixed(2),+p.ry.toFixed(2),+p.y.toFixed(2),p.w||0,p.c?1:0,(p.pr?1:0)|(p.rl?2:0)])})}
 voice(ws,d){
  if(d.length<2||d.length>1500)return;
  const out=Buffer.concat([Buffer.from([this.clients.indexOf(ws)]),d]),dead=this.on&&this.mode!=='battle'&&ws.p&&!ws.p.alive;
  for(const c of this.clients)if(c!==ws&&c.readyState===1&&c.bufferedAmount<64000&&(!dead||c.p&&!c.p.alive))c.send(out)}
 chat(ws,m){
  const now=Date.now();if(now-(ws.lastChat||0)<600)return;ws.lastChat=now;
  const s=text(m.m,120);if(!s)return;
  const p=this.on?ws.p:null,dead=this.mode!=='battle'&&!!p&&!p.alive;
  const msg={t:'chat',n:ws.prof.n,s:ws.prof.s,m:s,dead};
  this.clients.forEach(c=>{if(!dead||c.p&&!c.p.alive)tx(c,msg)})}
 game(ws,m){
  const p=ws.p;if(!this.on||!p)return;
  if(m.t==='pos'){const x=+m.x,z=+m.z;if(p.alive&&!this.meet&&Number.isFinite(x+z)){p.x=Math.min(82,Math.max(0,x));p.z=Math.min(182,Math.max(0,z));p.ry=+m.r||0;p.y=Math.min(1,Math.max(0,+m.y||0));if(Number.isInteger(m.w)&&m.w>=0&&m.w<9)p.w=m.w;p.c=!!m.c;p.pr=!!m.pr;p.rl=!!m.rl}return}
  if(this.mode==='battle'){if(m.t==='heal')battleHeal(p,this.env());if(m.t==='fire'){p.safe=0;setMap(this.cfg.map);battleFire(this.ps,p,+m.w,+m.v,+m.h||0,this.env())}return}
  if(this.meet){if(m.t==='vote'&&p.alive&&!(p.i in this.votes)){const v=+m.v;if(v!==-1&&!this.ps[v]?.alive)return;this.votes[p.i]=v;this.allVoted()}return}
  const o=this.ps[m.t==='kill'?m.v:m.b];
  if(m.t==='kill'){if(p===this.imp&&p.alive&&o&&o!==p&&o.alive&&this.cd<=1&&dist(p,o)<4)this.kill(p,o)}
  else if(m.t==='report'){if(p.alive&&o&&o.body&&dist(p,o)<5)this.meeting(p,o)}
  else if(m.t==='task'){if(p!==this.imp){if(this.mode==='hunt'){if(p.alive)p.score+=50}else if(p.tasks<4){p.tasks++;this.done++;this.check()}}}
  else if(m.t==='sab'){if(p===this.imp)this.sab()}}
}

function create(ws,m){
 if(rooms.size>=200)return tx(ws,{t:'err',m:'السيرفر ممتلئ'});
 let code;do code=String(1000+(R()*9000|0));while(rooms.has(code));
 const r=new Room(code,!!m.pub,ws);rooms.set(code,r);
 if(text(m.room,20))r.cfg.name=text(m.room,20);
 r.add(ws,m)}
function handle(ws,m){
 if(m.t==='ping')return tx(ws,{t:'pong'});
 if(m.t==='rejoin'){const x=rooms.get(String(m.code));if(x&&!ws.room)x.rejoin(ws,String(m.k),!!m.full);else tx(ws,{t:'gone'});return}
 if(m.t==='check'){const x=rooms.get(String(m.code));return tx(ws,{t:x&&x.on&&x.held?.has(String(m.k))?'alive':'gone'})}
 if(m.t==='so')return friends.social(ws,m);
 const r=ws.room;
 if(ws.acc&&(m.t==='create'||m.t==='join'))m.n=ws.acc.n;
 if(ws.acc&&m.t==='me')delete m.n;
 if(!r){
  if(m.t==='list')tx(ws,{t:'rooms',l:[...rooms.values()].filter(x=>x.cfg.pub).slice(0,30).map(x=>({code:x.code,name:x.cfg.name,c:x.clients.length,max:x.cfg.max,mode:x.cfg.mode,on:x.on}))});
  else if(m.t==='create')create(ws,m);
  else if(m.t==='join'){const x=rooms.get(String(m.code));
   if(!x)tx(ws,{t:'err',m:'لم أجد الغرفة'});else if(x.on)tx(ws,{t:'err',m:'الجولة بدأت، انتظر انتهاءها'});else if(x.clients.length>=x.cfg.max)tx(ws,{t:'err',m:'الغرفة ممتلئة'});else x.add(ws,m)}
  return}
 if(m.t==='chat')r.chat(ws,m);
 else if(m.t==='back'){ws.away=false;r.lobby(ws)}
 else if(m.t==='me'){ // جاهزية اللاعب ولون بدلته، في اللوبي فقط
  if(r.on||r.counting)return;
  if('r'in m)ws.prof.r=!!m.r;if('tm'in m)ws.prof.tm=m.tm?1:0;if('ch'in m)ws.prof.ch=wallet.owns(ws.acc?.id,m.ch)?num(m.ch,[...Array(17).keys()],0):0;if(text(m.n,12))ws.prof.n=text(m.n,12);
  const s=num(m.s,[0,1,2,3,4,5,6,7],-1);if(s>=0&&!r.clients.some(c=>c!==ws&&c.prof.s===s))ws.prof.s=s;
  r.lobby()}
 else if(['set','start','kick'].includes(m.t)){
  if(ws!==r.owner||r.on)return;
  if(m.t==='set')r.set(m);else if(m.t==='start')r.countdown(ws);
  else{const c=r.clients[m.i];if(c&&c!==ws){tx(c,{t:'kicked'});r.remove(c)}}}
 else r.game(ws,m)}

const server=http.createServer((q,s)=>{s.writeHead(200,{'content-type':'text/plain; charset=utf-8'});s.end('zill server ok\n')});
const wss=new WebSocketServer({server,maxPayload:2048});
friends.setStatus(id=>{for(const r of rooms.values())if(r.clients.some(c=>!c.away&&c.acc?.id===id))return{n:r.clients.length,max:r.cfg.max,game:r.on};return null});
wss.on('connection',(ws,req)=>{
 const ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').pop().trim();
 let queue=null; // الرسائل التي تلي الدخول تنتظر نتيجته
 tx(ws,{t:'hello',app:'zill'});
 ws.alive=true;ws.on('pong',()=>ws.alive=true);ws.on('error',()=>{});
 ws.on('message',(d,bin)=>{try{if(bin)return ws.room?.voice(ws,d);const m=JSON.parse(d);if(!m||typeof m.t!=='string')return;
  if(m.t!=='auth'&&!queue)return handle(ws,m);
  const job=queue=(queue||Promise.resolve()).then(async()=>{
   if(m.t!=='auth')return handle(ws,m);
   const out=await auth(m,ip,ws.acc);if(out.t==='auth'){await wallet.load(out.id);ws.acc=out;if(m.social)friends.join(ws)}tx(ws,out)
  }).catch(e=>{console.error(e);tx(ws,{t:'autherr',m:'تعذر الوصول إلى قاعدة الحسابات'})}).then(()=>{if(queue===job)queue=null})}catch(e){console.error(e)}});
 ws.on('close',()=>{friends.leave(ws);ws.room?.remove(ws)})});
setInterval(()=>wss.clients.forEach(ws=>{if(!ws.alive)return ws.terminate();ws.alive=false;ws.ping()}),15000);
server.listen(process.env.PORT||8080,()=>console.log('zill server ready'));
