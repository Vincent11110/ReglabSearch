'use client'
import {useEffect,useState} from 'react'
import {Search,Download,Eye,ArrowLeft,FileText,X,ShieldCheck} from 'lucide-react'

type Party={matched:{name:string,role:string}[],dossier_id:string,display_name:string,role_label:string,office_number:string,rlm:string,rlc:string,client_number:string,title:string,opened:string}
type Doc={name:string,id:string,kind:string,media_type:string,bytes:number,unreadable:boolean}
export async function post(op:string,data:object){
  const res=await fetch('/api/'+op,{signal:AbortSignal.timeout(75000),method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
  if(!res.ok)throw Error(res.status===429?'Downloadlimiet bereikt. Probeer het over een minuut opnieuw.':res.status===409?'Controleer de batchstatus en vernieuw de pagina.':'Actie mislukt. Controleer je sessie en probeer opnieuw.')
  return res
}
export function Cases({initial}:{initial:string}){
  const [term,type]=useState(initial)
  const [from,since]=useState(''),[to,until]=useState(''),[sort,order]=useState('rank')
  const [offset,page]=useState(0),[total,count]=useState(0),[selected,select]=useState<string[]>([])
  const [position,remember]=useState(0)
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
      try{const data=await (await post('search',{term,from,to,sort,offset})).json();if(!cancelled){list(data.result);count(data.total)}}
      catch(e){if(!cancelled)warn((e as Error).message)}
      finally{if(!cancelled)wait(false)}
    },180)
    return ()=>{cancelled=true;clearTimeout(timer)}
  },[term,from,to,sort,offset])
  async function open(id:string){
    warn('')
    try{remember(window.scrollY);select([]);show(await (await post('open',{dossier:id})).json());window.scrollTo(0,0)}catch(e){warn((e as Error).message)}
  }
  async function get(f:Doc,op:string,files?:string[]){
    warn('')
    try{
      const res=await post(op,{dossier:item?.dossier_id,file:files?undefined:f.id,files})
      const name=decodeURIComponent(res.headers.get('content-disposition')!.split("''")[1])
      const src=URL.createObjectURL(await res.blob())
      if(op==='preview')view({src,name,type:f.media_type})
      else{const a=document.createElement('a');a.href=src;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(src),30000)}
    }catch(e){warn((e as Error).message)}
  }
  return <>{error&&<p role="alert">{error}</p>}
  {current&&item?<div className={preview?'dual':''}><div>
    <button onClick={()=>{view(undefined);show(undefined);warn('');requestAnimationFrame(()=>window.scrollTo(0,position))}}><ArrowLeft/>Terug naar resultaten</button>
    <h1>{item.title}</h1><p>Dossier {item.office_number} · {item.rlm}</p>
    <small>Aangemaakt op {item.opened?.split('-').reverse().join('-')||'onbekend'}</small>
    <section className="card"><h2>Partijen</h2>{current.parties.map((p,i)=><div className="entry" key={i}>
      <div><b>{p.display_name}</b><small>{p.rlc} · {p.client_number}</small></div><span className="badge">{p.role_label}</span></div>)}</section>
    <section className="card"><h2>Documenten ({current.files.length})</h2><div className="tools">{[false,true].map(all=>{
      const group=current.files.filter(f=>all||selected.includes(f.id))
      return <button key={String(all)} className="btn compact" disabled={!group.length} onClick={()=>get(group[0],'download',group.map(f=>f.id))}><Download/>{all?'Alles':'Selectie'} als ZIP · {group.length} · {Math.ceil(group.reduce((s,f)=>s+f.bytes,0)/1024)} kB</button>
    })}</div>{current.files.map((f,i)=>{
      const format=f.media_type.includes('wordprocessing')?'DOCX':f.media_type.split('/')[1].toUpperCase()
      const title=f.kind==='report'?'Hoofdrapport':'Bijlage '+i
      return <div key={f.id} className="entry"><input type="checkbox" aria-label={title} checked={selected.includes(f.id)} onChange={e=>select(e.target.checked?[...selected,f.id]:selected.filter(x=>x!==f.id))}/><FileText/><div className="stretch"><b>{f.name||title}</b><small>{title} · {format} · {f.bytes} bytes {f.unreadable&&"· Onleesbaar"}</small></div>
      {!f.unreadable&&format!=='DOCX'&&<button title="Voorbeeld" aria-label={'Bekijk '+title+' '+format} onClick={()=>get(f,'preview')}><Eye/></button>}
      <button title="Downloaden" aria-label={'Download '+title+' '+format} onClick={()=>get(f,'download')}><Download/></button></div>
    })}</section></div>
    {preview&&<aside><div className="split"><b>{preview.name}</b><button aria-label="Voorbeeld sluiten" onClick={()=>view(undefined)}><X/></button></div>
    {preview.type==='application/pdf'?<iframe title="Documentvoorbeeld" src={preview.src}/>:<img alt={preview.name} src={preview.src}/>}</aside>}</div>:
    <><div className="intro"><div><h1>Dossiers zoeken</h1><p>Zoek op partij, dossiernaam of nummer.</p></div><img src="/archief.svg" alt=""/></div>
    <section className="card"><label className="lookup"><Search/><input autoFocus aria-label="Dossier zoeken" placeholder="Bijvoorbeeld Jans of 00123" value={term} onChange={e=>{type(e.target.value);page(0)}}/></label>
    <div className="tools">
      <label>Vanaf <input type="date" value={from} max={to} onChange={e=>{since(e.target.value);page(0)}}/></label>
      <label>Tot en met <input type="date" min={from} value={to} onChange={e=>{until(e.target.value);page(0)}}/></label>
      <label>Sorteren <select value={sort} onChange={e=>{order(e.target.value);page(0)}}><option value="rank">Relevantie</option><option value="naam">Dossiernaam</option><option value="nummer">Dossiernummer</option><option value="datum">Nieuwste eerst</option><option value="oud">Oudste eerst</option></select></label>
    </div>
    <p aria-live="polite">{term.trim().length<2?'Typ minimaal twee tekens.':loading?'Zoeken…':results.length?total+' dossiers gevonden':'Geen vrijgegeven dossier gevonden. Controleer of de proef al is gepubliceerd.'}</p>
    {results.map(p=><button key={p.dossier_id} className="entry result" onClick={()=>open(p.dossier_id)}>
    <div><b>{p.title}</b><small>{p.office_number} · {p.rlm} · {p.opened?.split('-').reverse().join('-')}</small></div><div>{p.matched.map((m,i)=><div className="match" key={i}>{m.name} <span className="badge">{m.role}</span></div>)}</div></button>)}
    {results.length>0&&total>25&&<div className="tools"><button disabled={!offset} onClick={()=>page(offset-25)}>Vorige</button>{offset+1}–{offset+results.length} van {total}<button disabled={offset+25>=total} onClick={()=>page(offset+25)}>Volgende</button></div>}</section>
    <footer><ShieldCheck/>Uitsluitend fictieve proefgegevens</footer></>}
  </>
}
