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
// De enige route geeft uitsluitend de uitslag van de lokale zelftest.
createServer(async(req,res)=>{
  if(req.url!=='/health'||req.method!=='GET'){res.writeHead(404).end();return}
  try {await check();res.writeHead(200).end('ok')}catch{res.writeHead(503).end()}
}).listen(3100,'0.0.0.0')
