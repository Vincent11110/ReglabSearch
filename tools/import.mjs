// Opt-in command for testers. Only the marked synthetic inbox is accepted.
import fs from 'node:fs'
import path from 'node:path'
import {data,verify} from './storage.mjs'
const origin='http://127.0.0.1:3210'
let cookie=''
async function call(op,body,headers){
  const res=await fetch(origin+'/api/'+op,{method:'POST',redirect:'error',
    headers:{origin,cookie,...(headers||{'content-type':'application/json'})},
    body:headers?body:JSON.stringify(body)})
  if(!res.ok)throw Error('Aanvraag geweigerd ('+res.status+')')
  if(op==='login')cookie=res.headers.get('set-cookie').split(';')[0]
  return res.json()
}
async function run(){
  if(process.argv[2]!=='--alleen-fictief')throw Error('Bevestig uitsluitend fictieve gegevens met --alleen-fictief')
  verify()
  const folder=path.join(data,'invoer')
  const files=fs.readdirSync(folder).filter(n=>/\.zip$/i.test(n)).sort()
  if(!files.length||files.length>15000)throw Error('Verwacht 1 tot 15.000 test-ZIP’s')
  const paths=files.map(n=>path.join(folder,n))
  const check=p=>{
    const f=fs.lstatSync(p)
    if(!f.isFile()||f.nlink!==1||fs.realpathSync.native(p)!==p||f.size>32000000)throw Error('Ongeldig testbestand')
    return f.size
  }
  if(paths.reduce((total,p)=>total+check(p),0)>16000000000)throw Error('Batch te groot')
  await call('login',{role:'Beheerder'})
  try{
    const {id}=await call('queue',{cmd:'create',n:files.length,synthetic:true})
    console.log('Batch',id)
    for(const [i,p] of paths.entries()){
      check(p)
      await call('upload',fs.readFileSync(p),{'content-type':'application/octet-stream',
        'x-batch':id,'x-ordinal':String(i+1),'x-zip-name':encodeURIComponent(files[i])})
      if((i+1)%100===0)console.log(i+1,'/',files.length)
    }
    await call('queue',{cmd:'finish',id})
    console.log('Controle gestart. Publiceer na controle in Importeren.')
  }finally{await call('logout',{})}
}
run().catch(e=>{console.error(e.code?'Fout bij de lokale testinvoer':e.message);process.exitCode=1})
