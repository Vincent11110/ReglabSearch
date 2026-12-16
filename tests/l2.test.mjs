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

test('L2: proefcontrole, nummerconflict, publicatie en vier downloads',async()=>{
  const expected=JSON.parse(execFileSync('docker',['--context','desktop-linux','exec','reglab_l01-importer-1','node','--input-type=module','-e',
    "import {fixture,digest} from './workers/fixture.mjs';const f=await fixture();console.log(JSON.stringify(Object.fromEntries(Object.entries(f.files).map(([k,v])=>[k,digest(v)]))))"],{encoding:'utf8'}))
  await json('login',{role:'Beheerder'})
  try{
    const before=(await search('00123')).length
    const mismatch=await json('import',{mode:'mismatch'})
    assert.equal(mismatch.reason,'mismatch')
    assert.equal((await search('RLM2026000999')).length,0)
    const dry=await json('import',{mode:'dry'})
    assert.equal(dry.dossier.office,'00123')
    assert.equal(dry.dossier.opened,'2026-11-18')
    assert.equal(dry.dossier.parties.length,2)
    assert.equal((await search('00123')).length,before)
    const publish=await json('import',{mode:'publish'})
    assert.equal(publish.state,before?'unchanged':'new')
    assert.equal((await json('import',{mode:'publish'})).state,'unchanged')
    console.log('Treffers vóór publicatie:',before,'eerste publicatie:',publish.state)
    await json('logout')
    await json('login',{role:'Gebruiker'})
    await call('import',{mode:'publish'},403)
    for(const term of ['Jans','00123','00019','RLM2026000123','RLC2026000007'])assert.equal((await search(term)).filter(p=>p.rlm==='RLM2026000123').length,1)
    const party=(await search('00019')).find(p=>p.rlm==='RLM2026000123')
    assert.equal(party.role_label,'Wederpartij')
    const dossier=party.dossier_id
    const {files}=await json('open',{dossier})
    assert.equal(files.length,4)
    for(const file of files){
      const params={dossier,file:file.id}
      const res=await call('download',params)
      const name=decodeURIComponent(res.headers.get('content-disposition').split("''")[1])
      const bytes=Buffer.from(await res.arrayBuffer())
      assert.equal(createHash('sha256').update(bytes).digest('hex'),expected[name])
      delete expected[name]
      if(file.kind==='report')assert.deepEqual(Buffer.from(await (await call('preview',params)).arrayBuffer()),bytes)
      if(file.media_type.includes('wordprocessing'))await call('preview',params,403)
    }
    assert.equal(Object.keys(expected).length,0)
    await call('download',{dossier:'00000000-0000-0000-0000-000000000000',file:files[0].id},403)
    await json('logout')
    await json('login',{role:'Beheerder'})
    const {events}=await json('audit')
    for(const action of ['import','search','open','preview','download'])assert.ok(events.some(e=>e.action===action&&e.outcome==='success'),action)
  }finally{await json('logout')}
})
