import pg from 'pg'
import {readFileSync} from 'node:fs'
import {connection,secret,development,assertInstance} from '../lib/guard.mjs'
const id=development()
const db=new pg.Client(connection('db'))
await db.connect()
try {
  await db.query('BEGIN')
  const existing=await db.query("SELECT to_regclass('public.dev_instance') AS marker")
  if(existing.rows[0].marker)await assertInstance(db)
  else {
    const other=await db.query("SELECT 1 FROM pg_tables WHERE schemaname='public' LIMIT 1")
    if(other.rowCount)throw Error('Geen lege testdatabase')
  }
  for(const name of ['app','reader','document','importer']){
    const password=secret(name)
    if(!/^[a-f0-9]{64}$/.test(password))throw Error('Ongeldige testconfiguratie')
    const found=await db.query('SELECT 1 FROM pg_roles WHERE rolname=$1',['rl_'+name])
    if(!found.rowCount)await db.query("CREATE ROLE rl_"+name+" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '"+password+"'")
  }
  await db.query(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'))
  await db.query('INSERT INTO dev_instance(marker,synthetic_only) VALUES($1,true) ON CONFLICT DO NOTHING',[id])
  await assertInstance(db)
  await db.query('COMMIT')
  console.log('L1-schema en synthetische database gecontroleerd.')
} catch {
  await db.query('ROLLBACK')
  throw Error('Inrichting testdatabase afgebroken')
} finally {await db.end()}
