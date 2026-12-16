import { NextRequest, NextResponse } from 'next/server'
import { randomBytes, randomUUID, createHash } from 'node:crypto'
import { Pool } from 'pg'
import { assertInstance, connection, development } from '../../../lib/guard.mjs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
type Context = { params: Promise<{ op:string }> }
type Role = 'Gebruiker' | 'Beheerder'
const cookie = 'reglab-l01'
const origin = 'http://127.0.0.1:3210'
const sha = (token:string) => createHash('sha256').update(token).digest('hex')
const pools = globalThis as typeof globalThis & {rlApp?:Pool,rlReader?:Pool}
const db = () => pools.rlApp ??= new Pool(connection('app'))
const reader = () => pools.rlReader ??= new Pool(connection('reader'))
const json = (body:object, status=200) => NextResponse.json(body, {status,headers:{'Cache-Control':'private, no-store'}})
const fail = (status:number) => json({error:status},status)
const configured = () => {
  try {return process.env.NODE_ENV === 'development' && !!development()} catch {return false}
}
async function ready() {
  await assertInstance(db())
  const r = await fetch('http://documents:3100/health',{cache:'no-store',signal:AbortSignal.timeout(3500)})
  if(!r.ok)throw Error('Documentcontrole mislukt')
}
async function audit(actor:string, action:string, outcome:string, ref:string) {
  await db().query('INSERT INTO audit_log(actor,action,outcome,correlation) VALUES ($1,$2,$3,$4)',
    [actor,action,outcome,ref])
}
async function session(req:NextRequest):Promise<Role|null> {
  const token=req.cookies.get(cookie)?.value
  if(!token || !/^[0-9a-f]{64}$/.test(token))return null
  const result=await db().query('SELECT actor FROM dev_session WHERE token_hash=$1 AND expires_at>now()',[sha(token)])
  return result.rows[0]?.actor ?? null
}
function local(req:NextRequest){
  return req.headers.get('host')==='127.0.0.1:3210' &&
    (!req.headers.has('origin') || req.headers.get('origin')===origin) &&
    ['same-origin','none',null].includes(req.headers.get('sec-fetch-site'))
}
export async function GET(req:NextRequest,ctx:Context){
  if(!configured())return fail(404)
  const {op}=await ctx.params
  if(op!=='health'&&!local(req))return fail(403)
  try {
    if(op==='health'){await ready();return json({ready:true})}
    if(op!=='session')return fail(404)
    await assertInstance(db())
    return json({role:await session(req)})
  }catch{return fail(503)}
}
export async function POST(req:NextRequest,ctx:Context){
  if(!configured())return fail(404)
  if(!local(req)||req.headers.get('origin')!==origin||req.headers.get('content-type')!=='application/json')return fail(403)
  const {op}=await ctx.params
  if(!['login','logout','audit','import'].includes(op))return fail(404)
  const ref=randomUUID()
  let actor:string='Anoniem'
  let started=false
  try {
    await assertInstance(db())
    const role=await session(req)
    actor=role??'Anoniem'
    if(op==='login'){
      const input=await req.json().catch(()=>null)
      if(!['Gebruiker','Beheerder'].includes(input?.role)){
        await audit(actor,'login','denied',ref)
        return fail(400)
      }
      await ready()
      actor=input.role
      await audit(actor,'login','started',ref)
      started=true
      const token=randomBytes(32).toString('hex')
      await db().query('DELETE FROM dev_session WHERE expires_at<=now() OR token_hash=$1',[sha(req.cookies.get(cookie)?.value??'')])
      await db().query("INSERT INTO dev_session VALUES ($1,$2,now()+interval '30 minutes')",[sha(token),actor])
      const r=json({role:actor})
      r.cookies.set(cookie,token,{httpOnly:true,sameSite:'strict',path:'/',maxAge:1800})
      await audit(actor,'login','success',ref)
      return r
    }
    if(!role||(['audit','import'].includes(op)&&role!=='Beheerder')){
      await audit(actor,op,'denied',ref)
      return fail(role?403:401)
    }
    await audit(actor,op,'started',ref)
    started=true
    let r:NextResponse
    if(op==='logout'){
      await db().query('DELETE FROM dev_session WHERE token_hash=$1',[sha(req.cookies.get(cookie)!.value)])
      r=json({role:null})
      r.cookies.set(cookie,'',{httpOnly:true,sameSite:'strict',path:'/',maxAge:0})
    }else if(op==='audit'){
      const events=await reader().query('SELECT recorded_at,actor,action,outcome FROM audit_log WHERE correlation<>$1 ORDER BY recorded_at DESC LIMIT 50',[ref])
      r=json({events:events.rows})
    }else{
      // L1: alleen een bevoegdheidscontrole en de telling, geen upload of import.
      const result=await db().query('SELECT count(*)::int AS batches FROM import_batch')
      r=json({batches:result.rows[0].batches,upload:false})
    }
    await audit(actor,op,'success',ref)
    return r
  }catch{
    if(started)await audit(actor,op,'error',ref).catch(()=>{})
    return fail(503)
  }
}
