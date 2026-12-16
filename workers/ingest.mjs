import pg from 'pg'
import {createServer} from 'node:http'
import {randomUUID,createHash} from 'node:crypto'
import {CompactEncrypt,importSPKI} from 'jose'
import {mkdir,readFile,writeFile,rename,readdir,unlink,rmdir,lstat} from 'node:fs/promises'
import {connection,secret,storage,assertInstance} from '../lib/guard.mjs'
import {fixture,digest} from './fixture.mjs'
import {parse,unpack} from './parser.mjs'

const pool=new pg.Pool(connection('importer'))
const key=await importSPKI(secret('public'),'RSA-OAEP-256')
const seal=async(data,id)=>new CompactEncrypt(data).setProtectedHeader({alg:'RSA-OAEP-256',enc:'A256GCM',kid:id}).encrypt(key)
const good='RLM2026000123.zip'
const pathFor=id=>storage('documenten')+'/'+id
// Alleen deze eigen stagingmap mag na een afgebroken transactie worden hergebruikt.
const stage=()=>pathFor('synthetisch-l2')
async function clean(){
  const p=stage()
  const st=await lstat(p).catch(e=>{if(e.code!=='ENOENT')throw e})
  if(st){
    if(!st.isDirectory())throw Error('storage')
    for(const name of await readdir(p)){
      if(!/^[a-f0-9-]{36}\.jwe$/.test(name))throw Error('storage')
      await unlink(p+'/'+name)
    }
    await rmdir(p)
  }
}
async function publish(db,model,files,item){
  const d=model.dossier
  const existing=await db.query('SELECT id FROM dossier WHERE rlm=$1',[d.rlm])
  if(existing.rowCount)return 'unchanged'
  await clean()
  await mkdir(stage())
  const id=randomUUID(),version=randomUUID()
  await db.query('INSERT INTO dossier(id,rlm) VALUES($1,$2)',[id,d.rlm])
  await db.query('INSERT INTO dossier_version(id,dossier_id,item_id,revision,office_number,title,opened_on,published) VALUES($1,$2,$3,1,$4,$5,$6,true)',[version,id,item,d.office,d.title,d.opened])
  for(const p of d.parties)await db.query('INSERT INTO party(version_id,role_label,display_name,rlc,client_number) VALUES($1,$2,$3,$4,$5)',[version,p.role,p.name,p.rlc,p.client])
  for(const f of files){
    const object=randomUUID()
    const token=await seal(f.data,object)
    const path=stage()+'/'+object+'.jwe'
    await writeFile(path,token,{flag:'wx'})
    if(await readFile(path,'utf8')!==token)throw Error('write')
    await db.query('INSERT INTO document(version_id,kind,object_id,sealed_name,media_type,bytes,fingerprint,key_version) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
      [version,f.name===model.report?'report':'attachment',object,Buffer.from(await seal(Buffer.from(f.name),object)),f.type,f.data.length,Buffer.from(digest(f.data),'hex'),'local-1'])
  }
  await rename(stage(),pathFor(id))
  return 'new'
}
async function run(db,mode){
  const {bytes,files:expected}=await fixture()
  const files=await unpack(bytes,expected)
  const model=await parse(files,mode==='mismatch'?'RLM2026000999.zip':good)
  const proof=digest(bytes)
  await db.query('BEGIN')
  try{
    await db.query('SELECT pg_advisory_xact_lock(27002)')
    if(mode==='publish'){
      const prior=await db.query("SELECT 1 FROM import_item JOIN import_batch b ON b.id=batch_id WHERE dry_run AND reason_code=$1 AND state='new'",[proof])
      if(!prior.rowCount||model.reason)throw Error('dry')
    }
    const batch=(await db.query("INSERT INTO import_batch(actor,dry_run) VALUES('Beheerder',$1) RETURNING id",[mode!=='publish'])).rows[0].id
    const item=(await db.query("INSERT INTO import_item(batch_id,ordinal) VALUES($1,1) RETURNING id",[batch])).rows[0].id
    const state=model.reason?'review':mode==='publish'?await publish(db,model,files,item):'new'
    await db.query('UPDATE import_item SET state=$1, reason_code=$2 WHERE id=$3',[state,model.reason||proof,item])
    await db.query('COMMIT')
    return {state,mode,reason:model.reason,dossier:model.dossier,count:files.length}
  }catch(e){await db.query('ROLLBACK');throw e}
}
createServer(async(req,res)=>{
  const mode=req.url.slice(1)
  if(req.method!=='POST'||!['dry','publish','mismatch'].includes(mode))return res.writeHead(404).end()
  let db
  try{
    db=await pool.connect()
    await assertInstance(db)
    const hash=createHash('sha256').update(req.headers['x-session']||'').digest('hex')
    const auth=await db.query("SELECT 1 FROM dev_session WHERE token_hash=$1 AND actor='Beheerder' AND expires_at>now()",[hash])
    if(!auth.rowCount)return res.writeHead(403).end()
    const result=await run(db,mode)
    res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(result))
  }catch(e){
    console.error('Synthetische import:',e.code||e.name,e.stack?.split('\n')[1])
    res.writeHead(e.message==='dry'?409:500).end()
  }finally{db?.release()}
}).listen(3200,'0.0.0.0')
