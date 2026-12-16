import {generateKeyPairSync,randomBytes,randomUUID,hkdfSync} from 'node:crypto'
import {mkdirSync,writeFileSync} from 'node:fs'
import {CompactEncrypt} from 'jose'
import pg from 'pg'
import {secret,connection,storage,assertInstance} from '../lib/guard.mjs'
if(process.env.REGLAB_ID!=='a'.repeat(32))throw Error('Alleen benchmark')
if(process.argv[2]==='init'){
  const pair=generateKeyPairSync('rsa',{modulusLength:2048,publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}})
  for(const name of ['app','db','reader','document','importer','public','private'])
    writeFileSync('/run/secrets/'+name,pair[name+'Key']||randomBytes(32).toString('hex'),{flag:'wx'})
  for(const dir of ['ontvangst','documenten']){
    mkdirSync('/data/'+dir)
    writeFileSync('/data/'+dir+'/.reglab-synthetic',process.env.REGLAB_ID,{flag:'wx'})
  }
  process.exit()
}
import {zipSync} from 'fflate'
import {unpack,parse} from '../workers/parser.mjs'
import {fixture} from '../workers/fixture.mjs'
import {performance} from 'node:perf_hooks'

const example=(await fixture()).files
const title='Proefproject '
function report(i){
  const n=String(i).padStart(6,'0')
  const rows=[['Dossierinformatie'],['RegLab nummer','RLM2099'+n],['Dossiernummer',n],['Projectnaam',title+n],['Dossier aangemaakt op','03 02 2026'],['Cliëntinformatie'],['Naam vennootschap','Jansen '+n],['RegLab nummer','RLC2099'+n],['Cliëntnummer',n],['Beoordeling'],['Audit trail']]
  let stream=''
  rows.forEach((row,k)=>row.forEach((t,c)=>stream+='BT /F 11 Tf '+(35+c*255)+' '+(700-k*27)+' Td ('+t+') Tj ET\n'))
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 1 /Kids [3 0 R] >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 820] /Contents 4 0 R /Resources << /Font << /F 5 0 R >> >> >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>']
  let doc='%PDF-1.4\n',xref='xref\n0 6\n0000000000 65535 f \n'
  objects.forEach((o,j)=>{xref+=String(doc.length).padStart(10,'0')+' 00000 n \n';doc+=(j+1)+' 0 obj\n'+o+'\nendobj\n'})
  return Buffer.from(doc+xref+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+doc.length+'\n%%EOF','latin1')
}

const db=new pg.Client(connection('importer'))
await db.connect()
await assertInstance(db)
const n=15000
const key=Buffer.from(hkdfSync('sha256',secret('importer'),'reglab-l3','receipt',32))
const batch=(await db.query("INSERT INTO import_batch(actor,phase,expected) VALUES('Beheerder','upload',$1) RETURNING id",[n])).rows[0].id
const start=Date.now()
for(let i=1;i<=n;i++){
  const id=randomUUID(),name='RLM2099'+String(i).padStart(6,'0')+'.zip'
  const zip=zipSync({...example,'oprichting_lindehaven.pdf':report(i)},{level:0})
  const token=await new CompactEncrypt(zip).setProtectedHeader({alg:'dir',enc:'A256GCM',kid:id}).encrypt(key)
  writeFileSync(storage('ontvangst')+'/'+id+'.jwe',token,{flag:'wx'})
  await db.query('INSERT INTO import_item(id,batch_id,ordinal,source_name,size_bytes) VALUES($1,$2,$3,$4,$5)',[id,batch,i,name,zip.length])
}
console.log('seed ms',Date.now()-start)
await db.query("UPDATE import_batch SET phase='checking' WHERE id=$1",[batch])
await db.end()
