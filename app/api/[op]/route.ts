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
async function audit(actor:string, action:string, outcome:string, ref:string, dossier:string|null=null, file:string|null=null) {
  await db().query('INSERT INTO audit_log(actor,action,outcome,correlation,dossier_id,document_ids) VALUES ($1,$2,$3,$4,$5,$6)',
    [actor,action,outcome,ref,dossier,file?[file]:[]])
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
  if(!['login','logout','audit','import','search','open','preview','download'].includes(op))return fail(404)
  const ref=randomUUID()
  let actor:string='Anoniem'
  let started=false
  let dossier:string|null=null,file:string|null=null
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
    const body=await req.json().catch(()=>null)
    if(!body)return fail(400)
    const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
    if(['open','preview','download'].includes(op)){
      if(!uuid.test(body.dossier))return fail(400)
      dossier=body.dossier
      if(op!=='open'){
        if(!uuid.test(body.file))return fail(400)
        file=body.file
      }
    }
    const headers={'x-session':req.cookies.get(cookie)!.value}
    await audit(actor,op,'started',ref,dossier,file)
    started=true
    let r:NextResponse
    if(op==='logout'){
      await db().query('DELETE FROM dev_session WHERE token_hash=$1',[sha(req.cookies.get(cookie)!.value)])
      r=json({role:null})
      r.cookies.set(cookie,'',{httpOnly:true,sameSite:'strict',path:'/',maxAge:0})
    }else if(op==='audit'){
      const events=await reader().query('SELECT recorded_at,actor,action,outcome FROM audit_log WHERE correlation<>$1 ORDER BY recorded_at DESC LIMIT 50',[ref])
      r=json({events:events.rows})
    }else if(op==='import'){
      if(!body.mode){
        const result=await db().query('SELECT count(*)::int AS batches FROM import_batch')
        r=json({batches:result.rows[0].batches,upload:false})
      }else{
        if(!['dry','publish','mismatch'].includes(body.mode))throw Error()
        const res=await fetch('http://importer:3200/'+body.mode,{method:'POST',headers,signal:AbortSignal.timeout(20000)})
        if(!res.ok){
          await audit(actor,op,'error',ref)
          return fail(res.status===409?409:503)
        }
        const data=await res.json()
        await audit(actor,op,data.reason?'denied':'success',ref)
        return json(data)
      }
    }else if(op==='search'){
      const term=String(body.term||'').trim().slice(0,100)
      const result=term.length<2?[]:(await db().query(`SELECT DISTINCT ON (dossier_id) * FROM available_cases
        WHERE strpos(lower(concat_ws(' ',title,display_name,rlm,office_number,rlc,client_number)),lower($1))>0
        ORDER BY dossier_id,role_label LIMIT 25`,[term])).rows
      r=json({result})
    }else if(op==='open'){
      const parties=(await db().query("SELECT * FROM available_cases WHERE dossier_id=$1 ORDER BY role_label",[dossier])).rows
      if(!parties.length){await audit(actor,op,'denied',ref,dossier);return fail(404)}
      const files=(await db().query("SELECT * FROM available_files WHERE dossier_id=$1 ORDER BY kind DESC,media_type",[dossier])).rows
      r=json({parties,files})
    }else{
      const meta=(await db().query("SELECT media_type FROM available_files WHERE dossier_id=$1 AND id=$2",[dossier,file])).rows[0]
      if(!meta||(op==='preview'&&!['application/pdf','image/png'].includes(meta.media_type))){
        await audit(actor,op,'denied',ref,dossier,file)
        return fail(403)
      }
      const res=await fetch('http://documents:3100/'+file,{method:'POST',headers,signal:AbortSignal.timeout(5000)})
      if(!res.ok)throw Error()
      const bytes=await res.arrayBuffer()
      r=new NextResponse(bytes,{headers:{'Content-Type':meta.media_type,'Cache-Control':'private, no-store',
        'Content-Disposition':(op==='preview'?'inline':'attachment')+"; filename*=UTF-8''"+res.headers.get('x-filename')}})
    }
    await audit(actor,op,'success',ref,dossier,file)
    return r
  }catch{
    if(started)await audit(actor,op,'error',ref,dossier,file).catch(()=>{})
    return fail(503)
  }
}
