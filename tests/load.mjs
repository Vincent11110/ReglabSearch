import http from 'node:http'
import assert from 'node:assert/strict'
if(process.env.REGLAB_ID!=='a'.repeat(32))throw Error()
const origin='http://127.0.0.1:3210'
function post(op,body,cookie=''){
  return new Promise((ok,no)=>{
    const data=JSON.stringify(body)
    const req=http.request({hostname:'web',port:3000,path:'/api/'+op,method:'POST',
      headers:{host:'127.0.0.1:3210',origin,cookie,'content-type':'application/json','content-length':Buffer.byteLength(data)}},res=>{
      const chunks=[]
      res.on('data',v=>chunks.push(v))
      res.on('end',()=>{
        if(res.statusCode!==200)return no(Error(op+' '+res.statusCode))
        if(op==='search'&&res.headers['server-timing']&&cookie!==c)server.push(Number(res.headers['server-timing'].split('=')[1]))
        ok(op==='login'?res.headers['set-cookie'][0].split(';')[0]:op==='download'?Buffer.concat(chunks):JSON.parse(Buffer.concat(chunks)))
      })
    })
    req.on('error',no)
    req.end(data)
  })
}
const start=performance.now()
const login=()=>post('login',{role:'Gebruiker'})
const c=await login()
console.log('Eerste login ms',Math.round(performance.now()-start))

const {result,total}=await post('search',{term:'Jans'},c)
console.log('Dossiers',total)
const dossier=result[0].dossier_id
const files=(await post('open',{dossier},c)).files.map(x=>x.id)
assert.equal(files.length,4)
if(process.argv[2]==='verify'){
  assert.equal(total,15000)
  const {unzipSync}=await import('fflate')
  const {fixture}=await import('../workers/fixture.mjs')
  const sample=(await fixture()).files
  for(const n of ['000001','007500','015000']){
    const {result}=await post('search',{term:'RLM2099'+n},c)
    const dossier=result[0].dossier_id
    const files=(await post('open',{dossier},c)).files.map(x=>x.id)
    const zip=unzipSync(await post('download',{dossier,files},c))
    assert.equal(Object.keys(zip).length,4)
    for(const [name,bytes] of Object.entries(zip)){
      if(name.startsWith('oprichting'))assert.ok(Buffer.from(bytes).includes('RLM2099'+n))
      else assert.deepEqual(Buffer.from(bytes),Buffer.from(sample[name]))
    }
  }
  await post('logout',{},c)
  console.log('12 documenten en 3 dossierkoppelingen geverifieerd')
  process.exit()
}
const cookies=await Promise.all(Array.from({length:20},login))
let errors=0,times=[],server=[]
async function user(cookie,i){
  for(let j=0;j<8;j++){
    const t=performance.now()
    try{
      const data=await post('search',{term:['Jans','000012','RLM2099000023','project 000','Jansen 000008'][(i+j)%5]},cookie)
      assert.ok(data.total>0)
      times.push(performance.now()-t)
    }catch{errors++}
    if(i===0&&j%2===0)assert.equal((await post('download',{dossier,files},cookie)).readUInt16LE(0),0x4b50)
  }
  await post('logout',{},cookie)
}
await Promise.all(cookies.map(user))
await post('logout',{},c)
times.sort((a,b)=>a-b)
server.sort((a,b)=>a-b)
console.log({server95:server[Math.ceil(server.length*.95)-1],errors,n:times.length,p50:times[Math.floor(times.length*.5)],p95:times[Math.ceil(times.length*.95)-1]})
