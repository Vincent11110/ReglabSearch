// Alleen een synthetische L1-controle. Deze taak opent geen archieven.
import {CompactEncrypt,importSPKI} from 'jose'
import pg from 'pg'
import {writeFileSync,lstatSync,readFileSync} from 'node:fs'
import {assertInstance,connection,storage,secret,development} from '../lib/guard.mjs'
const id=development()
const client=new pg.Client(connection('importer'))
await client.connect()
try {
  await assertInstance(client)
  for(const folder of ['invoer','ontvangst','werk','documenten'])storage(folder)
  const key=await importSPKI(secret('public'),'RSA-OAEP-256')
  // JWE kiest voor elk object een nieuwe AES-sleutel.
  for(const i of [1,2]){
    const target=storage('documenten')+'/controle-'+i+'.jwe'
    const found=lstatSync(target,{throwIfNoEntry:false})
    if(found){
      if(!found.isFile()||found.nlink!==1)throw Error('Ongeldig controledocument')
      continue
    }
    const token=await new CompactEncrypt(Buffer.from('SYNTHETISCH-'+id+'-'+i))
      .setProtectedHeader({alg:'RSA-OAEP-256',enc:'A256GCM',kid:'local-1'}).encrypt(key)
    writeFileSync(target,token,{flag:'wx',mode:0o600})
  }
  const wrapped=[1,2].map(i=>readFileSync(storage('documenten')+'/controle-'+i+'.jwe','utf8').split('.')[1])
  if(!wrapped[0]||wrapped[0]===wrapped[1])throw Error('Ongeldige testobjecten')
  console.log('Twee afgeschermde synthetische controleobjecten aanwezig.')
} finally {await client.end()}
