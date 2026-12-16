// One-shot round trip, only for the self-contained fictional benchmark.
// Only authenticated ciphertext survives between snapshot and restore in RAM.
import {spawnSync} from 'node:child_process'
import {randomBytes,createCipheriv,createDecipheriv} from 'node:crypto'
import assert from 'node:assert/strict'
const target='reglab_restore_'+randomBytes(6).toString('hex')
const docker=(project,args,input)=>{
  const result=spawnSync('docker',['--context','desktop-linux','compose','-f','tests/bench.yaml','-p',project,...args],{
    windowsHide:true,input,maxBuffer:600*1024*1024,stdio:['pipe','pipe','inherit']})
  if(result.status!==0)throw Error('Mislukte herstelstap '+args[0])
  return result.stdout
}
const source=args=>docker('reglab_bench',args)
const dest=(args,input)=>docker(target,args,input)
const pg=['exec','-T','db']
const sql=[...pg,'psql','-U','postgres','-d','reglab_synthetic','-Atc']
const check=[...sql,`SELECT (SELECT count(*) FROM dossier),(SELECT count(*) FROM dossier_version WHERE published),
(SELECT count(*) FROM document WHERE key_version='local-1'),(SELECT count(*) FROM import_item WHERE state='new'),
(SELECT count(*) FROM import_history),(SELECT count(*) FROM audit_log),
(SELECT count(*) FROM document d JOIN dossier_version v ON v.id=d.version_id JOIN import_item i ON i.id=v.item_id JOIN dossier c ON c.id=v.dossier_id WHERE c.rlm||'.zip'=i.source_name),
has_table_privilege('rl_app','audit_log','DELETE'),has_table_privilege('rl_reader','audit_log','SELECT')`]
assert.equal(source([...sql,'select phase from import_batch']).toString().trim(),'done')
const expected=source(check)
console.log('Voor herstel',expected.toString().trim())
assert.match(expected.toString(),/^15000\|15000\|60000\|15000\|30000\|\d+\|60000\|f\|t/)
const key=randomBytes(32)
function snapshot(cmd){
  const iv=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',key,iv)
  const data=cipher.update(source(cmd))
  cipher.final()
  const tag=cipher.getAuthTag()
  console.log('Versleutelde bytes',data.length)
  return ()=>{
    const decipher=createDecipheriv('aes-256-gcm',key,iv)
    decipher.setAuthTag(tag)
    const result=decipher.update(data)
    decipher.final()
    return result
  }
}
const capture=folder=>snapshot(['exec','-T','importer','tar','czf','-','-C',folder,'.'])
const keys=capture('/run/secrets'),files=capture('/data')
const database=snapshot([...pg,'pg_dump','-Fc','--exclude-table-data=dev_session','-U','postgres','reglab_synthetic'])
console.log('Leeg doel',target)
const run=['run','--rm','--no-deps','-T','importer']
dest([...run,'tar','xzf','-','-C','/run/secrets'],keys())
dest([...run,'tar','xzf','-','-C','/data'],files())
dest(['up','-d','--wait','db'])
dest([...run,'node','--input-type=module','-e',`
import pg from 'pg'
import {secret,connection} from './lib/guard.mjs'
const db=new pg.Client(connection('db'))
await db.connect()
for(const role of ['reader','app','document','importer']){
  const pw=secret(role)
  if(!/^[a-f0-9]{64}$/.test(pw))throw Error()
  await db.query("CREATE ROLE rl_"+role+" LOGIN PASSWORD '"+pw+"'")
}
await db.end()`])
dest([...pg,'pg_restore','-e','-U','postgres','-d','reglab_synthetic'],database())
assert.deepEqual(dest(check),expected)
console.log('Tellingen en rechten gelijk')
dest(['up','-d','documents','web'])
await new Promise(r=>setTimeout(r,7000))
console.log(dest([...run,'node','tests/load.mjs','verify']).toString())
console.log('Herstel geslaagd')
dest(['stop'])
