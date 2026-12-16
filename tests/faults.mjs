// Alleen voor de interne schaalproef, als afzonderlijk Node-proces.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {generateKeyPairSync} from 'node:crypto'
import {syncBuiltinESMExports} from 'node:module'
import http from 'node:http'
if(process.env.REGLAB_ID!=='a'.repeat(32))throw Error('Geen benchmark')
const original=fs.readFileSync
const wrong=generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'}}).privateKey
try{
  fs.readFileSync=(p,...args)=>p==='/run/secrets/private'?wrong:original(p,...args)
  syncBuiltinESMExports()
  await assert.rejects(import('../workers/documents.mjs'),e=>e.code==='ERR_JWE_DECRYPTION_FAILED')
}finally{
  fs.readFileSync=original
  syncBuiltinESMExports()
}
console.log('Onjuiste sleutel geweigerd')
const origin='http://127.0.0.1:3210'
let cookie=''
function post(op,body,abort=false){
  return new Promise((ok,no)=>{
    const req=http.request({hostname:'web',port:3000,path:'/api/'+op,method:'POST',
       headers:{host:'127.0.0.1:3210',origin,cookie,'content-type':'application/json'}},res=>{
      if(res.statusCode!==200)return no(Error(op+' '+res.statusCode))
      if(op==='login')cookie=res.headers['set-cookie'][0].split(';')[0]
      if(abort){res.destroy();ok();return}
      const chunks=[]
      res.on('data',x=>chunks.push(x))
      res.on('end',()=>ok(op==='download'?Buffer.concat(chunks):JSON.parse(Buffer.concat(chunks))))
    })
    req.on('error',no)
    req.end(JSON.stringify(body))
  })
}
await post('login',{role:'Gebruiker'})
try{
  const {result}=await post('search',{term:'RLM2099000001'})
  const dossier=result[0].dossier_id
  const files=(await post('open',{dossier})).files.map(x=>x.id)
  await post('download',{dossier,files},true)
  const zip=await post('download',{dossier,files})
  assert.equal(zip.readUInt16LE(zip.length-12),4)
  console.log('Ontvangst na headers afgebroken, nieuwe download met 4 bestanden')
}finally{await post('logout',{})}
process.exit()
