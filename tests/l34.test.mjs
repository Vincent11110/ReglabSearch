import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
const origin='http://127.0.0.1:3210'
let cookie=''
async function call(op,body={},status=200){
  const res=await fetch(origin+'/api/'+op,{method:'POST',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(body)})
  assert.equal(res.status,status,op+' '+res.status)
  if(res.headers.has('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0]
  return res
}
const json=async(op,body)=> (await call(op,body)).json()
const search=async term=>(await json('search',{term})).result

const command=(cmd,args)=>json('queue',{cmd,...args})
async function status(id,phase){
  for(let i=0;i<80;i++){
    const r=await command('status',{id})
    if(r.batch.phase===phase)return r
    await new Promise(resolve=>setTimeout(resolve,300))
  }
  throw Error('Batch niet gereed')
}
async function upload(samples){
  const {id}=await command('create',{n:samples.length,synthetic:true})
  for(const [i,s] of samples.entries()){
    const r=await fetch(origin+'/api/upload',{method:'POST',headers:{origin,cookie,'content-type':'application/octet-stream','x-batch':id,'x-ordinal':String(i+1),'x-zip-name':s.name},body:Buffer.from(s.bytes,'base64')})
    assert.equal(r.status,200)
  }
  await command('pause',{id})
  await command('finish',{id})
  assert.equal((await command('status',{id})).batch.paused,true)
  await command('resume',{id})
  return id
}
test('L3 en L4 · upload, herstel, publicatie, zoeken, rechten en download',async()=>{
  await json('login',{role:'Beheerder'})
  try{
    const first=await json('example',{n:1}),second=await json('example',{n:2})
    const variants=JSON.parse(execFileSync('docker',['--context','desktop-linux','exec','reglab_l01-importer-1','node','--input-type=module','-e',
      `import {fixture} from './workers/fixture.mjs';import {zipSync} from 'fflate'
      const {files}=await fixture('00333')
      console.log(JSON.stringify([1,2].map(n=>({name:'RLM202600333.zip',bytes:Buffer.from(zipSync({...files,[n+3+'_extra.pdf']:new Uint8Array()})).toString('base64')}))))`],{encoding:'utf8'}))
    for(const [index,sample] of variants.entries()){
      const batch=await upload([sample])
      await status(batch,'ready')
      await command('publish',{id:batch})
      const [row]=(await status(batch,'done')).items
      assert.equal(row.unreadable_count,1)
      assert.ok(['unchanged',index?'version':'new'].includes(row.state),row.state)
    }
    const id=await upload([first,second,{...first,bytes:'YmFk'},{...first,name:'RLM99999999.zip'}])
    let {items}=await status(id,'ready')
    assert.equal(items.length,4)
    assert.equal(items.filter(i=>i.state==='excluded').length,1)
    assert.equal(items.filter(i=>i.reason_code==='mismatch').length,1)
    assert.equal(items.filter(i=>i.file_count===4).length,3)
    const item=items.find(i=>i.state==='excluded').id
    await command('retry',{id,item})
    assert.equal((await status(id,'ready')).items.find(i=>i.id===item).history.length,2)
    await command('publish',{id})
    const done=await status(id,'done')
    assert.equal(done.items.filter(i=>['new','unchanged'].includes(i.state)).length,2)
    const single=await upload([first])
    await status(single,'ready')
    await command('publish',{id:single})
    assert.equal((await status(single,'done')).items[0].state,'unchanged')
    await json('logout')
    await json('login',{role:'Gebruiker'})
    await call('queue',{cmd:'list'},403)
    const find=async filters=>(await json('search',filters)).result
    const criteria={office:'00201',title:'Proefpro',party:'Zéph',rlm:'RLM202600201',from:'2026-11-18',to:'2026-11-18'}
    assert.equal((await find(criteria)).length,1)
    assert.equal((await find({...criteria,term:'Haven'})).length,1)
    assert.equal((await find({...criteria,office:'00202'})).length,0)
    assert.equal((await find({...criteria,from:'2026-11-17',to:'2026-11-17'})).length,0)
    assert.equal((await find({office:'00201',client:'00201',rlc:'RLC2026000007'}))[0].role_label,'Cliënt')
    assert.equal((await find({office:'00201',party:'Haven',rlc:'RLC2026000007'})).length,0)
    assert.equal((await find({office:'00201',party:'Haven'}))[0].role_label,'Wederpartij')
    assert.equal((await find({office:'2'})).length,0)
    await call('search',{from:'2026-02-31'},400)
    const hits=await search('Zéph')
    assert.equal(hits.filter(h=>['00201','00202'].includes(h.office_number)).length,2)
    assert.equal((await search('RLM202600333')).length,1)
    assert.equal((await json('search',{term:'Zéph',from:'2026-11-19'})).total,0)
    const [a,b]=hits.filter(h=>['00201','00202'].includes(h.office_number)).map(h=>h.dossier_id)
    const docs=async dossier=>(await json('open',{dossier})).files.map(f=>f.id)
    const all=await docs(a),other=await docs(b)
    assert.equal(all.length,4)
    await call('download',{dossier:a,files:[all[0],other[0]]},403)
    for(const files of [all.slice(0,2),all]){
      const r=await call('download',{dossier:a,files})
      assert.equal(r.headers.get('content-type'),'application/zip')
      const zip=Buffer.from(await r.arrayBuffer())
      assert.equal(zip.readUInt16LE(zip.length-12),files.length)
    }
    await json('logout')
    await json('login',{role:'Beheerder'})
    assert.ok((await json('audit')).events.some(e=>e.dossier_id===a&&e.document_ids.length===4&&e.outcome==='success'))
  }finally{await json('logout')}
})
