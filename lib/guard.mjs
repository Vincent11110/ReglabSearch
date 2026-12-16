import fs from 'node:fs'

export function development(env = process.env) {
  if (process.env.NODE_ENV === 'production' || env.NODE_ENV !== 'development' || env.REGLAB_MODE !== 'synthetic-development' ||
      !/^[a-f0-9]{32}$/.test(env.REGLAB_ID || '')) {
    throw Error('Lokale testmodus ontbreekt')
  }
  return env.REGLAB_ID
}
export function secret(key) {
  return fs.readFileSync('/run/secrets/'+key,'utf8').trim()
}
export function connection(key) {
  development()
  return {host:'db',port:5432,database:'reglab_synthetic',
    user:key==='db'?'postgres':'rl_'+key,password:secret(key),max:4,
    connectionTimeoutMillis:4000,statement_timeout:5000}
}
export async function assertInstance(db) {
  const id=development()
  const check=await db.query('SELECT 1 FROM dev_instance WHERE synthetic_only AND marker=$1',[id])
  if(check.rowCount!==1)throw Error('Onbekende database')
}
export function storage(folder) {
  const id=development()
  const root='/data/'+folder
  const p=root+'/.reglab-synthetic'
  if(fs.realpathSync(root)!==root || fs.realpathSync(p)!==p || fs.readFileSync(p,'utf8')!==id)
    throw Error('Verkeerd testvolume')
  return root
}
