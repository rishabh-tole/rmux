// Runs the real view.js on stub globals: every menu item and what it asks for.
const vm=require('vm'),fs=require('fs'),assert=require('assert')
const signal=v=>[()=>v,n=>{v=typeof n==='function'?n(v):n}]
const nodes=[],store={},ran=[]
const node=(type,...a)=>{const o={type,a};nodes.push(o);const p=new Proxy(o,{get:(t,k)=>k in t?t[k]:k==='contextMenu'?m=>{t.menu=m;return p}:()=>p});return p}
const G={console,JSON,Date,signal,computed:f=>f,Spacer:()=>node('sp'),Divider:()=>node('div'),Circle:()=>node('c'),Icon:n=>node('icon',n),Text:t=>node('text',t),TextField:(v,o)=>node('field',v,o),
Button:(t,f)=>node('button',t,f),Menu:(t,i)=>node('menu',t,i),VStack:(o,c)=>(c.forEach(x=>{if(typeof x==='function'){live.push(x);x()}}),node('v',c)),HStack:(o,c)=>(c.forEach(x=>typeof x==='function'&&x()),node('h',c)),ZStack:c=>node('z',c),
ForEach:({items,key},f)=>{items().forEach(i=>f(()=>items().find(j=>key(j)===key(i))??i,key(i)))},
cmux:{theme:{},toast:t=>ran.push(['toast',t.message]),timer:{after:()=>{}},storage:{set:async(k,v)=>{store[k]=JSON.parse(JSON.stringify(v))},get:async()=>null},watch:()=>({value:()=>[]}),
live:(op)=>()=>op==='agent_chat.list'?[{id:'L',unread:true,workspace:'w'}]:[],state:(k,v)=>(S[k]??=signal(v)),actions:{run:async(...a)=>ran.push(a)}}}
const live=[],S={};G.globalThis=G;vm.runInNewContext(fs.readFileSync(__dirname+'/view.js','utf8'),G)
const E=G.__cmuxAppExports
;(async()=>{
const T=[{key:'claude:1',title:'A',project:'p',folder:'/p',live:'L'},{key:'codex:2',title:'B',project:'p',folder:'/p'},{key:'claude:3',title:'C',project:null,folder:null}]
await E.setThreads({threads:JSON.stringify(T)})
const draw=()=>{nodes.length=0;live.length=0;E.renderThreads();return nodes.filter(n=>n.menu).map(n=>({tap:n.a[1],items:n.menu()}))}
const flat=i=>i.flatMap(x=>x.type==='menu'?x.a[1].map(y=>[x.a[0]+' > '+y.a[0],y.a[1]]):x.type==='button'?[[x.a[0],x.a[1]]]:[])
const pick=(m,l)=>{const f=flat(m.items).find(x=>x[0]===l);assert(f,l+' in '+flat(m.items).map(x=>x[0]));f[1]()}
let m=draw();const folder=()=>draw().find(x=>flat(x.items).some(y=>y[0]==='Show in Finder')),th=(i=0)=>draw().filter(x=>flat(x.items).some(y=>y[0]==='Rename…'))[i]
console.log('folder:',flat(folder().items).map(x=>x[0]).join(' | '));console.log('thread:',flat(th().items).map(x=>x[0]).join(' | '))
const next=async f=>{const p=E.nextRequest();f();return JSON.stringify(await p)}
console.log(await next(()=>pick(folder(),'New Chat > Claude')),await next(()=>pick(folder(),'New Chat > Codex')),await next(()=>pick(folder(),'New Terminal')),await next(()=>pick(folder(),'Show in Finder')))
console.log(await next(()=>pick(th(),'Open in Tab')));
th(1).tap();assert(!ran.length,'second quick click must not open a space');assert.equal(JSON.stringify(await E.nextRequest()),'{"do":"open","key":"codex:2"}')
pick(th(1),'Open in New Space');assert.equal(ran.pop()[0],'agentChat.view')
pick(th(1),'Mark as Unread');pick(th(1),'Mark as Read');pick(th(1),'Mark as Unread')
pick(folder(),'Collapse');pick(folder(),'Expand')
pick(th(),'Rename…');let f;live.slice().forEach(x=>x());f=nodes.find(n=>n.type==='field');assert(f);f.a[1].onSubmit(' New ');assert.equal(store.marks['claude:1'].name,'New')
pick(th(),'Pin');assert(store.marks['claude:1'].pin);pick(th(),'Unpin');pick(th(),'Archive');assert(store.marks['claude:1'].archived)
pick(folder(),'Archive All Threads');assert(store.marks['codex:2'].archived&&!folder())
console.log('ok')})().catch(e=>{console.error(e);process.exit(1)})
