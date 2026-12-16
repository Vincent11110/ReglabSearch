import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import pg from 'pg'
import {connection,development,assertInstance} from '../lib/guard.mjs'

test('Geen toegang tot documenten, privésleutel, migratierechten of Docker-socket',()=>{
  for(const path of ['/data/documenten','/data/invoer','/run/secrets/private','/run/secrets/db','/var/run/docker.sock'])
    assert.equal(existsSync(path),false,path)
})
test('Geweigerde modus of ontbrekend testkenmerk',()=>{
  for(const env of [{NODE_ENV:'production'},{REGLAB_MODE:''},{REGLAB_ID:''}]){
    assert.throws(()=>development({...process.env,...env}))
  }
})
test('Auditrechten, schema, extensie en markering',async()=>{
  for(const role of ['app','reader']){
    const client=new pg.Client(connection(role))
    await client.connect()
    try{
      if(role==='app')await assertInstance(client)
      assert.equal((await client.query("SELECT 1 FROM pg_extension WHERE extname='pg_trgm'")).rowCount,1)
      for(const perm of ['SELECT','UPDATE','DELETE','TRUNCATE','TRIGGER','INSERT']){
        const result=await client.query("SELECT has_table_privilege('audit_log',$1) AS ok",[perm])
        assert.equal(result.rows[0].ok,role==='reader'&&perm==='SELECT')
      }
      const ins=await client.query("SELECT has_column_privilege('audit_log','actor','INSERT') AS ok")
      assert.equal(ins.rows[0].ok,role==='app')
      const tables=await client.query("SELECT count(*)::int AS n FROM pg_tables WHERE schemaname='public' AND tablename IN ('audit_log','dossier','dossier_version','party','document','import_batch','import_item')")
      assert.equal(tables.rows[0].n,7)
    }finally{await client.end()}
  }
})

test('Een afwijkende database-identiteit wordt geweigerd',async()=>{
  await assert.rejects(assertInstance({query:async()=>({rowCount:0})}),/Onbekende database/)
})
