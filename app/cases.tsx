'use client'
import {useEffect,useState} from 'react'
import {Archive,Search,Download,Eye,ArrowLeft,FileText,X,ShieldCheck} from 'lucide-react'

type Party={dossier_id:string,display_name:string,role_label:string,office_number:string,rlm:string,rlc:string,client_number:string,title:string,opened:string}
type Doc={id:string,kind:string,media_type:string,bytes:number}
type Result={mode:string,reason?:string,state:string,count:number,dossier?:{title:string,rlm:string,office:string}}
async function post(op:string,data:object){
  const res=await fetch('/api/'+op,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
  if(!res.ok)throw Error(res.status===409?'Voer eerst de proefcontrole uit.':'Actie mislukt. Controleer je sessie en probeer opnieuw.')
  return res
}
export function Import({find}:{find:()=>void}){
  const [last,set]=useState<Result>()
  const [busy,wait]=useState(false)
  const [error,warn]=useState('')
  async function run(mode:string){
    wait(true);warn('')
    try{set(await (await post('import',{mode})).json())}catch(e){warn((e as Error).message)}finally{wait(false)}
  }
  return <section><h1>Dossier importeren</h1><p>Proef met één synthetische ZIP. Er worden geen lokale bestanden geopend.</p>
    <div className="card">
      <div className="row"><span className="symbol"><Archive/></span><div><h2>RLM2026000123.zip</h2><small>Hoofdrapport van twee pagina’s en drie bijlagen</small></div></div>
      <div className="row buttons">
        <button disabled={busy} className="btn compact" onClick={()=>run('dry')}>1. Proefcontrole</button>
        <button disabled={busy||last?.mode!=='dry'||!!last?.reason} className="btn compact primary" onClick={()=>run('publish')}>2. Dossier publiceren</button>
        <button disabled={busy} onClick={()=>run('mismatch')}>Afwijkend nummer testen</button>
      </div>
      <div aria-live="polite">{busy?<p>ZIP controleren en PDF uitlezen…</p>:error?<p role="alert">{error}</p>:last&&
      (last.reason?<p role="alert">Niet gepubliceerd. {last.reason==='mismatch'?'RLM2026000999.zip heeft een ander nummer dan het hoofdrapport.':'Het hoofdrapport is niet eenduidig.'}</p>:
      <div className="verdict"><h2>{last.mode==='dry'?'Controle geslaagd · niets gepubliceerd':last.state==='new'?'Dossier gepubliceerd':'Ongewijzigd · geen duplicaat gemaakt'}</h2>
      <p>{last.dossier?.title} · {last.dossier?.office} · {last.dossier?.rlm} · {last.count} documenten</p>
      {last.mode==='publish'&&<button onClick={find}><Search/>Bekijk het dossier</button>}</div>)}</div>
    </div></section>
}
export function Cases({initial}:{initial:string}){
  const [term,type]=useState(initial)
  const [results,list]=useState<Party[]>([])
  const [current,show]=useState<{parties:Party[],files:Doc[]}>()
  const [preview,view]=useState<{src:string,name:string,type:string}>()
  const [error,warn]=useState('')
  const [loading,wait]=useState(false)
  const item=current?.parties[0]
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview.src)},[preview])
  useEffect(()=>{
    let cancelled=false
    list([]);warn('')
    if(term.trim().length<2){wait(false);return}
    wait(true)
    const timer=setTimeout(async()=>{
      try{const data=await (await post('search',{term})).json();if(!cancelled)list(data.result)}
      catch(e){if(!cancelled)warn((e as Error).message)}
      finally{if(!cancelled)wait(false)}
    },180)
    return ()=>{cancelled=true;clearTimeout(timer)}
  },[term])
  async function open(id:string){
    warn('')
    try{show(await (await post('open',{dossier:id})).json())}catch(e){warn((e as Error).message)}
  }
  async function get(f:Doc,op:string){
    warn('')
    try{
      const res=await post(op,{dossier:item?.dossier_id,file:f.id})
      const name=decodeURIComponent(res.headers.get('content-disposition')!.split("''")[1])
      const src=URL.createObjectURL(await res.blob())
      if(op==='preview')view({src,name,type:f.media_type})
      else{const a=document.createElement('a');a.href=src;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(src),30000)}
    }catch(e){warn((e as Error).message)}
  }
  return <>{error&&<p role="alert">{error}</p>}
  {current&&item?<div className={preview?'dual':''}><div>
    <button onClick={()=>{view(undefined);show(undefined);warn('')}}><ArrowLeft/>Terug naar resultaten</button>
    <h1>{item.title}</h1><p>Dossier {item.office_number} · {item.rlm}</p>
    <small>Aangemaakt op {item.opened.split('-').reverse().join('-')}</small>
    <section className="card"><h2>Partijen</h2>{current.parties.map(p=><div className="entry" key={p.rlc}>
      <div><b>{p.display_name}</b><small>{p.rlc} · {p.client_number}</small></div><span className="badge">{p.role_label}</span></div>)}</section>
    <section className="card"><h2>Documenten ({current.files.length})</h2>{current.files.map(f=>{
      const format=f.media_type.includes('wordprocessing')?'DOCX':f.media_type.split('/')[1].toUpperCase()
      const title=f.kind==='report'?'Hoofdrapport':'Bijlage'
      return <div key={f.id} className="entry"><FileText/><div className="stretch"><b>{title}</b><small>{format} · {f.bytes} bytes</small></div>
      {format!=='DOCX'&&<button title="Voorbeeld" aria-label={'Bekijk '+title+' '+format} onClick={()=>get(f,'preview')}><Eye/></button>}
      <button title="Downloaden" aria-label={'Download '+title+' '+format} onClick={()=>get(f,'download')}><Download/></button></div>
    })}</section></div>
    {preview&&<aside><div className="split"><b>{preview.name}</b><button aria-label="Voorbeeld sluiten" onClick={()=>view(undefined)}><X/></button></div>
    {preview.type==='application/pdf'?<iframe title="Documentvoorbeeld" src={preview.src}/>:<img alt={preview.name} src={preview.src}/>}</aside>}</div>:
    <><div className="intro"><div><h1>Dossiers zoeken</h1><p>Zoek op partij, dossiernaam of nummer.</p></div><img src="/archief.svg" alt=""/></div>
    <section className="card"><label className="lookup"><Search/><input autoFocus aria-label="Dossier zoeken" placeholder="Bijvoorbeeld Jans of 00123" value={term} onChange={e=>type(e.target.value)}/></label>
    <p aria-live="polite">{term.trim().length<2?'Typ minimaal twee tekens.':loading?'Zoeken…':results.length?'Gevonden dossiers':'Geen vrijgegeven dossier gevonden. Controleer of de proef al is gepubliceerd.'}</p>
    {results.map(p=><button key={p.dossier_id} className="entry result" onClick={()=>open(p.dossier_id)}>
    <div><b>{p.display_name}</b><small>{p.title} · {p.office_number} · {p.rlm}</small></div><span className="badge">{p.role_label}</span></button>)}</section>
    <footer><ShieldCheck/>Uitsluitend fictieve proefgegevens</footer></>}
  </>
}
