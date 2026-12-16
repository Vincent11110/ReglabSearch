import test from 'node:test'
import assert from 'node:assert/strict'
const origin='http://127.0.0.1:3210'
async function call(op,role,session='',source=origin){
  const res=await fetch(origin+'/api/'+op,{method:'POST',
    headers:{origin:source,'content-type':'application/json',cookie:session},body:JSON.stringify({role})})
  return {code:res.status,cookie:(res.headers.get('set-cookie')||'').split(';')[0],body:await res.json()}
}
test('Anoniem, ongeldige rol en vreemde herkomst worden geweigerd',async()=>{
  assert.equal((await call('audit')).code,401)
  assert.equal((await call('login','Onbekend')).code,400)
  assert.equal((await call('login','Beheerder','','https://example.invalid')).code,403)
})
test('De twee lokale rollen, audit en afmelding',async()=>{
  const user=await call('login','Gebruiker')
  assert.equal(user.code,200)
  assert.equal((await call('audit',null,user.cookie)).code,403)
  assert.equal((await call('import',null,user.cookie)).code,403)
  assert.equal((await call('logout',null,user.cookie)).code,200)
  assert.equal((await call('audit',null,user.cookie)).code,401)
  const admin=await call('login','Beheerder')
  assert.equal(admin.code,200)
  assert.equal((await call('import',null,admin.cookie)).body.upload,false)
  const log=await call('audit',null,admin.cookie)
  assert.equal(log.code,200)
  assert.ok(log.body.events.some(e=>e.actor==='Gebruiker'&&e.outcome==='denied'))
  assert.ok(log.body.events.some(e=>e.actor==='Beheerder'&&e.action==='login'&&e.outcome==='success'))
  assert.equal((await call('logout',null,admin.cookie)).code,200)
  assert.equal((await call('audit',null,admin.cookie)).code,401)
})
