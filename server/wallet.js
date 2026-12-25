// العملة والمشتريات: السيرفر وحده يقررها
const{db}=require('./accounts');
const PRICE=1000,GIFT=1000,CAP=500,SKINS=17,cache=new Map();
let chain=Promise.resolve(); // عملية واحدة في كل مرة حتى لا يُصرف الرصيد مرتين
const queue=f=>{const r=chain.then(f);chain=r.catch(()=>{});return r};
async function read(id){const w=JSON.parse(await db(['GET','zill:w:'+id])||'null')||{c:GIFT,own:[],day:'',got:0};cache.set(id,w);return w}
async function write(id,w){await db(['SET','zill:w:'+id,JSON.stringify(w)]);cache.set(id,w);return w}
const load=id=>queue(()=>read(id));
const buy=(id,i)=>queue(async()=>{const w=await read(id);
 if(!Number.isInteger(i)||i<1||i>=SKINS||w.own.includes(i)||w.c<PRICE)return w;
 return write(id,{...w,c:w.c-PRICE,own:[...w.own,i]})});
// سقف يومي للربح
const earn=(id,n)=>queue(async()=>{const w=await read(id),day=new Date().toISOString().slice(0,10),got=w.day===day?w.got:0,add=Math.max(0,Math.min(n,CAP-got));
 await write(id,{...w,c:w.c+add,day,got:got+add});return add});
const owns=(id,i)=>i===0||!!cache.get(id)?.own.includes(i);
module.exports={load,buy,earn,owns};
