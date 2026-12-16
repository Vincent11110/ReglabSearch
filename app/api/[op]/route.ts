import {zipSync} from 'fflate'
import {searchSQL} from '../../../lib/search.mjs'
let downloads:number[]=[]
let inFlight=0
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
const db = () => pools.rlApp ??= new Pool({...connection('app'),max:12})
const reader = () => pools.rlReader ??= new Pool(connection('reader'))
// Only simultaneous requests share a query. Every request retains its own authorization and audit.
const pending=new Map<string,Promise<Record<string,any>[]>>()
async function search(args:unknown[]){
  const key=JSON.stringify(args)
  const existing=pending.get(key)
  if(existing)return existing
  const result=db().query(searchSQL,args).then(q=>q.rows)
  pending.set(key,result)
  try{return await result}finally{pending.delete(key)}
}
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
async function audit(actor:string, action:string, outcome:string, ref:string, dossier:string|null=null, file:string|string[]|null=null) {
  await db().query('INSERT INTO audit_log(actor,action,outcome,correlation,dossier_id,document_ids) VALUES ($1,$2,$3,$4,$5,$6)',
    [actor,action,outcome,ref,dossier,Array.isArray(file)?file:file?[file]:[]])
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
  const {op}=await ctx.params
  if(!local(req)||req.headers.get('origin')!==origin||req.headers.get('content-type')!==(op==='upload'?'application/octet-stream':'application/json'))return fail(403)
  if(!['login','logout','audit','import','search','open','preview','download','queue','upload','example'].includes(op))return fail(404)
  const startedAt=performance.now()
  const ref=randomUUID()
  let actor:string='Anoniem'
  let started=false
  let dossier:string|null=null,file:string|string[]|null=null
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
    if(['queue','upload','example'].includes(op)){
      if(role!=='Beheerder'){await audit(actor,'import','denied',ref);return fail(role?403:401)}
      const params=new URLSearchParams()
      const upload=op==='upload'
      if(upload){
        const size=Number(req.headers.get('content-length')??-1)
        if(size<0||size>32000000)return fail(413)
        params.set('id',req.headers.get('x-batch')||'')
        params.set('n',req.headers.get('x-ordinal')||'')
        params.set('name',decodeURIComponent(req.headers.get('x-zip-name')||'').slice(0,200))
      }else{
        const data=await req.json()
        for(const k of ['id','cmd','item','n','term','filter'])if(data[k]!=null)params.set(k,String(data[k]).slice(0,160))
        if(data.cmd==='create'&&data.synthetic!==true)return fail(400)
      }
      const log=!['list','status'].includes(params.get('cmd')||'')
      if(log)await audit(actor,'import','started',ref)
      try{
        const res=await fetch('http://importer:3200/'+op+'?'+params,{method:'POST',
          headers:{'x-session':req.cookies.get(cookie)!.value},body:upload?await req.arrayBuffer():undefined,signal:AbortSignal.timeout(60000)})
        if(!res.ok)throw Error()
        const result=await res.json()
        if(log)await audit(actor,'import','success',ref)
        return json(result)
      }catch{if(log)await audit(actor,'import','error',ref);return fail(409)}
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
        if(op==='download'&&Array.isArray(body.files)){
          if(!body.files.length||body.files.length>100||new Set(body.files).size!==body.files.length||!body.files.every((id:unknown)=>typeof id==='string'&&uuid.test(id)))return fail(400)
          file=body.files
        }else{
        if(typeof body.file!=='string'||!uuid.test(body.file))return fail(400)
        file=body.file
        }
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
      const events=await reader().query('SELECT recorded_at,actor,action,outcome,dossier_id,document_ids FROM audit_log WHERE correlation<>$1 ORDER BY recorded_at DESC LIMIT 50',[ref])
      r=json({events:events.rows})
    }else if(op==='import'){
      if(!body.mode){
        const result=await db().query('SELECT count(*)::int AS batches FROM import_batch')
        r=json({batches:result.rows[0].batches,upload:true})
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
      const fields=[body.party,body.title,body.office,body.rlm,body.client,body.rlc].map(v=>String(v||'').trim().slice(0,100))
      const validDate=(v:unknown)=>!v||(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v)
      if(!validDate(body.from)||!validDate(body.to)||(body.from&&body.to&&body.from>body.to))return fail(400)
      const active=body.from||body.to||[term,...fields].some(v=>v.length>=2)
      const offset=Math.min(100000,Math.max(0,Math.floor(Number(body.offset)||0)))
      const rows=!active?[]:await search([term,body.from||null,body.to||null,body.sort||'rank',offset,...fields])
      const grouped=new Map()
      for(const row of rows){
        if(!grouped.has(row.dossier_id))grouped.set(row.dossier_id,{...row,matched:[]})
        grouped.get(row.dossier_id).matched.push({name:row.display_name,role:row.role_label})
      }
      r=json({result:[...grouped.values()],total:Number(rows[0]?.total||0)})
    }else if(op==='open'){
      const parties=(await db().query("SELECT * FROM available_cases WHERE dossier_id=$1 ORDER BY role_label",[dossier])).rows
      if(!parties.length){await audit(actor,op,'denied',ref,dossier);return fail(404)}
      const files=(await db().query("SELECT * FROM available_files WHERE dossier_id=$1 ORDER BY kind DESC,media_type",[dossier])).rows
      const result=await fetch('http://documents:3100/names/'+dossier,{method:'POST',headers,signal:AbortSignal.timeout(15000)})
      if(!result.ok)throw Error()
      const names=await result.json()
      r=json({parties,files:files.map(f=>({...f,name:names[f.id]}))})
    }else{
      const ids=Array.isArray(file)?file:[file!]
      const rows=(await db().query("SELECT * FROM available_files WHERE dossier_id=$1 AND id=ANY($2::uuid[])",[dossier,ids])).rows
      if(rows.length!==ids.length||rows.reduce((s,d)=>s+d.bytes,0)>64000000||
        (op==='preview'&&(rows[0].unreadable||!['application/pdf','image/png','image/jpeg'].includes(rows[0].media_type)))){
        await audit(actor,op,'denied',ref,dossier,file)
        return fail(403)
      }
      downloads=downloads.filter(t=>t>Date.now()-60000)
      if(downloads.length>=60||inFlight>=3){await audit(actor,op,'denied',ref,dossier,file);return fail(429)}
      downloads.push(Date.now())
      inFlight++
      try{
        const contents:Record<string,Uint8Array>=Object.create(null)
        let bytes=new ArrayBuffer(0),name=''
        for(const row of rows){
          const res=await fetch('http://documents:3100/'+row.id,{method:'POST',headers,signal:AbortSignal.any([req.signal,AbortSignal.timeout(30000)])})
          if(!res.ok)throw Error()
          name=res.headers.get('x-filename')!
          bytes=await res.arrayBuffer()
          if(!name||row.bytes!==bytes.byteLength)throw Error()
          contents[decodeURIComponent(name)]=new Uint8Array(bytes)
        }
        const archive=Array.isArray(file)
        if(archive){name='dossier-'+dossier+'.zip';bytes=Uint8Array.from(zipSync(contents,{level:0})).buffer}
        if(req.signal.aborted)throw Error()
        r=new NextResponse(bytes,{headers:{'Content-Type':archive?'application/zip':rows[0].media_type,'Cache-Control':'private, no-store',
          'Content-Disposition':(op==='preview'?'inline':'attachment')+"; filename*=UTF-8''"+name}})
      }finally{inFlight--}
    }
    await audit(actor,op,'success',ref,dossier,file)
    if(op==='search')r.headers.set('Server-Timing','app;dur='+(performance.now()-startedAt).toFixed(1))
    return r
  }catch{
    if(started)await audit(actor,op,req.signal.aborted?'interrupted':'error',ref,dossier,file).catch(()=>{})
    return fail(503)
  }
}
