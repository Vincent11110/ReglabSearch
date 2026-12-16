import {createHash} from "node:crypto"
import {compactDecrypt,importPKCS8} from 'jose'
import {readFileSync,lstatSync} from 'node:fs'
import {createServer} from 'node:http'
import pg from 'pg'
import {assertInstance,connection,storage,secret,development} from '../lib/guard.mjs'
const id=development()
const db=new pg.Pool(connection('document'))
const key=await importPKCS8(secret('private'),'RSA-OAEP-256')
const options={keyManagementAlgorithms:['RSA-OAEP-256'],contentEncryptionAlgorithms:['A256GCM']}
async function check(){
  await assertInstance(db)
  for(const i of [1,2]){
    const p=storage('documenten')+'/controle-'+i+'.jwe'
    if(!lstatSync(p).isFile())throw Error('Verkeerd bestand')
    const token=readFileSync(p,'utf8')
    const {plaintext}=await compactDecrypt(token,key,options)
    if(Buffer.from(plaintext).toString()!=='SYNTHETISCH-'+id+'-'+i)throw Error('Controle mislukt')
    const fields=token.split('.')
    fields[3]=(fields[3][0]==='A'?'B':'A')+fields[3].slice(1)
    let refused=false
    try {await compactDecrypt(fields.join('.'),key,options)}catch {refused=true}
    if(!refused)throw Error('Integriteitscontrole mislukt')
  }
}
await check()

createServer(async(req,res)=>{
  try{
    if(req.url==='/health'&&req.method==='GET'){await check();return res.writeHead(200).end('ok')}
    if(req.method!=='POST'||!/^\/(names\/)?[0-9a-f-]{36}$/.test(req.url))return res.writeHead(404).end()
    await assertInstance(db)
    const hash=createHash('sha256').update(req.headers['x-session']||'').digest('hex')
    if(req.url.startsWith('/names/')){
      const {rows}=await db.query(`SELECT d.id,d.object_id,d.sealed_name FROM document d JOIN dossier_version v ON d.version_id=v.id
        WHERE v.dossier_id=$1 AND v.published AND EXISTS (SELECT 1 FROM dev_session WHERE token_hash=$2 AND expires_at>now())`,[req.url.slice(7),hash])
      if(!rows.length)return res.writeHead(403).end()
      const names={}
      for(const row of rows){
        const decoded=await compactDecrypt(row.sealed_name.toString(),key,options)
        if(decoded.protectedHeader.kid!==row.object_id)throw Error()
        names[row.id]=Buffer.from(decoded.plaintext).toString()
      }
      return res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(names))
    }
    const result=await db.query(`SELECT d.*, v.dossier_id FROM document d JOIN dossier_version v ON v.id=d.version_id
      WHERE d.id=$1 AND v.published AND EXISTS (SELECT 1 FROM dev_session WHERE token_hash=$2 AND expires_at>now())`,[req.url.slice(1),hash])
    if(!result.rowCount)return res.writeHead(403).end()
    const row=result.rows[0]
    const path=storage('documenten')+'/'+(row.storage_id||row.dossier_id)+'/'+row.object_id+'.jwe'
    if(!lstatSync(path).isFile())throw Error('storage')
    const {plaintext,protectedHeader}=await compactDecrypt(readFileSync(path,'utf8'),key,options)
    const name=await compactDecrypt(row.sealed_name.toString(),key,options)
    if(protectedHeader.kid!==row.object_id||name.protectedHeader.kid!==row.object_id||
      !createHash('sha256').update(plaintext).digest().equals(row.fingerprint))throw Error('integrity')
    res.writeHead(200,{'Content-Type':row.media_type,'X-Filename':encodeURIComponent(Buffer.from(name.plaintext).toString())}).end(plaintext)
  }catch{res.writeHead(503).end()}
}).listen(3100,'0.0.0.0')
