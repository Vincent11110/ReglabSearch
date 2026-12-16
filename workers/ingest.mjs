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
async function publish(db,model,files,item,check=false){
  const d=model.dossier
  const manifest=digest(JSON.stringify(files.map(f=>[f.name,digest(f.data)]).sort()))
  const previous=(await db.query(`SELECT v.*,v.opened_on::text AS opened FROM dossier_version v JOIN dossier d ON d.id=v.dossier_id
    WHERE d.rlm=$1 ORDER BY revision DESC`,[d.rlm])).rows
  const old=previous[0]
  if(previous.some(v=>v.manifest===manifest))return 'unchanged'
  if(old){
    if(old.office_number!==d.office||old.title!==d.title||old.opened!==d.opened)return 'review'
    const parties=await db.query('SELECT role_label AS role,display_name AS name,rlc,client_number AS client FROM party WHERE version_id=$1',[old.id])
    const canonical=rows=>JSON.stringify(rows.map(r=>JSON.stringify(r,(_,v)=>v??null)).sort())
    if(canonical(parties.rows)!==canonical(d.parties))return 'review'
    if(!old.manifest){
      const hashes=await db.query("SELECT encode(fingerprint,'hex') AS hash FROM document WHERE version_id=$1",[old.id])
      if(canonical(hashes.rows.map(r=>r.hash))===canonical(files.map(f=>digest(f.data))))return 'unchanged'
      return 'review'
    }
  }
  if(check)return old?'version':'new'
  await clean()
  await mkdir(stage())
  const id=old?.dossier_id||randomUUID(),version=randomUUID()
  if(old)await db.query('UPDATE dossier_version SET published=false WHERE id=$1',[old.id])
  else await db.query('INSERT INTO dossier(id,rlm) VALUES($1,$2)',[id,d.rlm])
  await db.query('INSERT INTO dossier_version(id,dossier_id,item_id,revision,office_number,title,opened_on,published,manifest) VALUES($1,$2,$3,$7,$4,$5,$6,true,$8)',[version,id,item,d.office,d.title,d.opened,(old?.revision||0)+1,manifest])
  for(const p of d.parties)await db.query('INSERT INTO party(version_id,role_label,display_name,rlc,client_number) VALUES($1,$2,$3,$4,$5)',[version,p.role,p.name,p.rlc,p.client])
  for(const f of files){
    const object=randomUUID()
    const token=await seal(f.data,object)
    const path=stage()+'/'+object+'.jwe'
    await writeFile(path,token,{flag:'wx'})
    if(await readFile(path,'utf8')!==token)throw Error('write')
    await db.query('INSERT INTO document(version_id,kind,object_id,sealed_name,media_type,bytes,fingerprint,key_version,storage_id,unreadable) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [version,f.name===model.report?'report':'attachment',object,Buffer.from(await seal(Buffer.from(f.name),object)),f.type,f.data.length,Buffer.from(digest(f.data),'hex'),'local-1',version,!!f.unreadable])
  }
  await rename(stage(),pathFor(version))
  return old?'version':'new'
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
import {compactDecrypt} from 'jose'
import {hkdfSync} from 'node:crypto'

const inboxKey=Buffer.from(hkdfSync('sha256',secret('importer'),'reglab-l3','receipt',32))
const inbox=id=>storage('ontvangst')+'/'+id+'.jwe'
const idPattern=/^[a-f0-9-]{36}$/
const one=async(db,sql,args)=>(await db.query(sql,args)).rows[0]
async function receive(db,req,params){
  const batch=params.get('id'),ordinal=Number(params.get('n')),name=params.get('name')||''
  if(!idPattern.test(batch)||!Number.isInteger(ordinal)||ordinal<1)throw Error('input')
  const valid=/^RLM[0-9]{1,32}\.zip$/i.test(name)
  const id=randomUUID(),chunks=[]
  let size=0
  for await(const part of req){
    size+=part.length
    if(size>32000000)throw Error('size')
    chunks.push(part)
  }
  await db.query('BEGIN')
  let saved=false
  try{
    const b=await one(db,"SELECT * FROM import_batch WHERE id=$1 AND phase='upload' FOR UPDATE",[batch])
    if(!b||ordinal>b.expected)throw Error('batch')
    if(await one(db,'SELECT 1 FROM import_item WHERE batch_id=$1 AND ordinal=$2',[batch,ordinal])){
      await db.query('COMMIT')
      return {accepted:true}
    }
    if(Number(b.received_bytes)+size>16000000000)throw Error('size')
    await db.query('UPDATE import_batch SET received_bytes=received_bytes+$1 WHERE id=$2',[size,batch])
    if(valid){
      const token=await new CompactEncrypt(Buffer.concat(chunks)).setProtectedHeader({alg:'dir',enc:'A256GCM',kid:id}).encrypt(inboxKey)
      await writeFile(inbox(id),token,{flag:'wx'})
      saved=true
    }
    await db.query('INSERT INTO import_item(id,batch_id,ordinal,source_name,size_bytes,state,reason_code) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [id,batch,ordinal,valid?name.toUpperCase().replace('.ZIP','.zip'):'ZIP '+ordinal,size,valid?'queued':'excluded',valid?null:'name'])
    await db.query('COMMIT')
    return {accepted:true}
  }catch(e){await db.query('ROLLBACK');if(saved)await unlink(inbox(id)).catch(()=>{});throw e}
}
async function control(db,params){
  const cmd=params.get('cmd'),id=params.get('id'),n=Number(params.get('n'))
  if(cmd==='create'&&Number.isInteger(n)&&n>=1&&n<=15000)
    return one(db,"INSERT INTO import_batch(actor,phase,expected) VALUES('Beheerder','upload',$1) RETURNING id",[n])
  if(cmd==='list')return {batches:(await db.query("SELECT id,phase,expected,created_at FROM import_batch WHERE phase<>'demo' ORDER BY created_at DESC LIMIT 50")).rows}
  if(!idPattern.test(id))throw Error('input')
  if(cmd==='status'){
    const batch=await one(db,'SELECT id,phase,paused,expected FROM import_batch WHERE id=$1',[id])
    const stats=(await db.query('SELECT state,count(*)::int AS count,coalesce(sum(file_count),0)::int AS files FROM import_item WHERE batch_id=$1 GROUP BY state',[id])).rows
    const filter=params.get('filter')||'',term=(params.get('term')||'').slice(0,60)
    const result=await db.query(`SELECT id,source_name,ordinal,state,step,reason_code,file_count,unreadable_count,tries,count(*) OVER()::int AS total,
      (SELECT json_agg(json_build_object('result',result,'reason',reason) ORDER BY h.id) FROM import_history h WHERE h.item_id=i.id) history
      FROM import_item i WHERE batch_id=$1 AND ($2='' OR state=ANY(string_to_array($2,','))) AND strpos(lower(source_name),lower($3))>0
      ORDER BY CASE state WHEN 'active' THEN 0 WHEN 'excluded' THEN 1 WHEN 'review' THEN 2 ELSE 3 END, ordinal LIMIT 8 OFFSET $4`,
      [id,filter,term,Math.min(15000,Math.max(0,n||0))])
    return {batch,stats,items:result.rows}
  }
  await db.query('BEGIN')
  try{
    const b=await one(db,"SELECT * FROM import_batch WHERE id=$1 AND phase<>'demo' FOR UPDATE",[id])
    if(!b)throw Error('input')
    if(cmd==='finish'&&b.phase==='upload'){
      const {amount}=await one(db,'SELECT count(*)::int amount FROM import_item WHERE batch_id=$1',[id])
      if(!amount)throw Error('empty')
      await db.query("UPDATE import_batch SET phase='checking',expected=$2 WHERE id=$1",[id,amount])
    }else if(cmd==='publish'&&b.phase==='ready'){
      await db.query("UPDATE import_item SET state='queued',step=NULL WHERE batch_id=$1 AND state IN ('new','version','unchanged')",[id])
      await db.query("UPDATE import_batch SET phase='publishing',dry_run=false,paused=false WHERE id=$1",[id])
    }else if(cmd==='retry'&&['ready','done'].includes(b.phase)){
      const r=await db.query("UPDATE import_item SET state='queued',step=NULL,reason_code=NULL WHERE id=$1 AND batch_id=$2 AND state IN ('review','excluded') AND reason_code IS DISTINCT FROM 'name'",[params.get('item'),id])
      if(!r.rowCount)throw Error('input')
      await db.query("UPDATE import_batch SET phase=CASE WHEN dry_run THEN 'checking' ELSE 'publishing' END,paused=false WHERE id=$1",[id])
    }else if(['pause','resume'].includes(cmd))await db.query('UPDATE import_batch SET paused=$2 WHERE id=$1',[id,cmd==='pause'])
    else throw Error('input')
    await db.query('COMMIT')
    return {ok:true}
  }catch(e){await db.query('ROLLBACK');throw e}
}
async function processItem(db,row){
  let count=0,unreadable=0,proof=null,reason=null,state='excluded'
  const step=label=>db.query("UPDATE import_item SET step=$1 WHERE id=$2",[label,row.id])
  try{
    const p=inbox(row.id)
    if(!(await lstat(p)).isFile())throw Error('storage')
    const decoded=await compactDecrypt(await readFile(p,'utf8'),inboxKey,{keyManagementAlgorithms:['dir'],contentEncryptionAlgorithms:['A256GCM']})
    if(decoded.protectedHeader.kid!==row.id)throw Error('integrity')
    const bytes=Buffer.from(decoded.plaintext)
    proof=digest(bytes)
    if(!row.dry_run&&proof!==row.proof)throw Error('integrity')
    const files=await unpack(bytes)
    count=files.length
    await step('Hoofdrapport en PDF uitlezen')
    const model=await parse(files,row.source_name)
    unreadable=files.filter(f=>f.unreadable).length
    reason=model.reason||null
    if(!reason)await step(row.dry_run?'Identiteit controleren':'Documenten opslaan')
    await db.query('BEGIN')
    await db.query('SELECT pg_advisory_xact_lock(27002)')
    state=reason?'review':await publish(db,model,files,row.id,row.dry_run)
    if(!reason&&state==='review')reason='conflict'
  }catch(e){
    await db.query('ROLLBACK')
    state='excluded'
    reason=count?'process':'zip'
    await db.query('BEGIN')
  }
  try{
    await db.query("UPDATE import_item SET state=$1,reason_code=$2,proof=coalesce(proof,$3),file_count=$4,unreadable_count=$6,step=NULL WHERE id=$5",[state,reason,proof,count,row.id,unreadable])
    await db.query("INSERT INTO import_history(item_id,result,reason) VALUES($1,$2,$3)",[row.id,row.dry_run&&!reason?'checked':state,reason])
    await db.query("INSERT INTO audit_log(actor,action,outcome,correlation) VALUES('Beheerder','import',$1,$2)",[reason?'error':'success',row.id])
    await db.query('COMMIT')
  }catch(e){await db.query('ROLLBACK');throw e}
}
async function queue(){
  const db=await pool.connect()
  await assertInstance(db)
  const lock=await one(db,'SELECT pg_try_advisory_lock(27003) AS mine')
  if(!lock.mine)throw Error('worker')
  await db.query("UPDATE import_item SET state='queued',step=NULL WHERE state='active'")
  for(;;){
    const row=await one(db,`WITH next AS (SELECT i.id,b.dry_run FROM import_item i JOIN import_batch b ON i.batch_id=b.id
     WHERE b.phase IN ('checking','publishing') AND NOT b.paused AND i.state='queued'
     ORDER BY i.batch_id,i.ordinal LIMIT 1 FOR UPDATE OF b SKIP LOCKED)
     UPDATE import_item i SET state='active',step='ZIP uitpakken',tries=tries+1 FROM next WHERE i.id=next.id RETURNING i.*,next.dry_run`)
    if(row){await processItem(db,row);continue}
    await db.query(`UPDATE import_batch b SET phase=CASE WHEN dry_run THEN 'ready' ELSE 'done' END,paused=false
      WHERE phase IN ('checking','publishing') AND NOT EXISTS(SELECT 1 FROM import_item WHERE batch_id=b.id AND state IN ('queued','active'))`)
    await new Promise(resolve=>setTimeout(resolve,450))
  }
}
queue().catch(()=>{console.error('Wachtrij gestopt');process.exit(1)})

async function example(params){
  const number=params.get('n')==='2'?'00202':'00201'
  return {name:'RLM2026'+number+'.zip',bytes:(await fixture(number)).bytes.toString('base64')}
}
createServer(async(req,res)=>{
  const url=new URL(req.url,'http://importer'),mode=url.pathname.slice(1),params=url.searchParams
  if(req.method!=='POST'||!['queue','upload','example','dry','publish','mismatch'].includes(mode))return res.writeHead(404).end()
  let db
  try{
    db=await pool.connect()
    await assertInstance(db)
    const hash=createHash('sha256').update(req.headers['x-session']||'').digest('hex')
    const auth=await db.query("SELECT 1 FROM dev_session WHERE token_hash=$1 AND actor='Beheerder' AND expires_at>now()",[hash])
    if(!auth.rowCount)return res.writeHead(403).end()
    const result=await (mode==='queue'?control(db,params):mode==='upload'?receive(db,req,params):mode==='example'?example(params):run(db,mode))
    res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(result))
  }catch(e){
    console.error('Import geweigerd',e.code||e.name)
    res.writeHead(e.message==='dry'?409:500).end()
  }finally{db?.release()}
}).listen(3200,'0.0.0.0')
