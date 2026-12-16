'use client'
import {useEffect,useState,useRef} from 'react'
import {Search,Download,Eye,ArrowLeft,FileText,X,ShieldCheck,FileImage,FileType2,Archive,Folder,SlidersHorizontal,RotateCcw,Zap,ChevronDown,ChevronRight} from 'lucide-react'

type Party={matched:{name:string,role:string}[],dossier_id:string,display_name:string,role_label:string,office_number:string,rlm:string,rlc:string,client_number:string,title:string,opened:string}
type Doc={name:string,id:string,kind:string,media_type:string,bytes:number,unreadable:boolean}
export async function post(op:string,data:object,signal?:AbortSignal){
  const res=await fetch('/api/'+op,{signal:signal?AbortSignal.any([signal,AbortSignal.timeout(75000)]):AbortSignal.timeout(75000),method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
  if(!res.ok)throw Error(res.status===429?'Downloadlimiet bereikt. Probeer het over een minuut opnieuw.':res.status===409?'Controleer de batchstatus en vernieuw de pagina.':'Actie mislukt. Controleer je sessie en probeer opnieuw.')
  return res
}

const blank={term:'',party:'',title:'',office:'',rlm:'',client:'',rlc:'',from:'',to:''}
const date=(v:string)=>v?.split('-').reverse().join('-')||'Onbekend'
function size(bytes:number){
  const n=bytes>=1e6?bytes/1e6:bytes>=1000?bytes/1000:bytes
  return n.toLocaleString('nl-NL',{maximumFractionDigits:1})+(bytes>=1e6?' MB':bytes>=1000?' kB':' B')
}
function DocumentIcon({file}:{file:Doc}){
  const format=file.media_type.includes('wordprocessing')?'DOCX':file.media_type.split('/')[1].toUpperCase().replace('JPEG','JPG')
  const Icon=format==='PDF'?FileText:format==='DOCX'?FileType2:FileImage
  return <span className={'doc-icon '+format}><Icon/>{format}</span>
}
export function Cases({initial}:{initial:string}){
  const [query,update]=useState({...blank,term:initial})
  const [more,expand]=useState(false),[sort,order]=useState('rank')
  const [offset,page]=useState(0),[total,count]=useState(0),[selected,select]=useState<string[]>([])
  const [position,remember]=useState(0)
  const [results,list]=useState<Party[]>([])
  const [current,show]=useState<{parties:Party[],files:Doc[]}>()
  const [preview,view]=useState<{src:string,name:string,file:Doc}>()
  const [error,warn]=useState(''),[loading,wait]=useState(false)
  const input=useRef<HTMLInputElement>(null),previewId=useRef(0)
  const invalid=!!(query.from&&query.to&&query.from>query.to)
  const active=!invalid&&Object.values(query).some(v=>v.trim().length>=2)
  const item=current?.parties[0],client=current?.parties.find(p=>p.role_label==='Cliënt')
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview.src)},[preview])
  useEffect(()=>{
    function shortcut(e:KeyboardEvent){
      if(!current&&e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!(e.target instanceof HTMLInputElement)){
        e.preventDefault();input.current?.focus()
      }
    }
    window.addEventListener('keydown',shortcut)
    return ()=>window.removeEventListener('keydown',shortcut)
  },[current])
  useEffect(()=>{
    const controller=new AbortController()
    list([]);count(0);warn('');wait(active)
    if(!active)return
    const timer=setTimeout(async()=>{
      try{
        const data=await (await post('search',{...query,sort,offset},controller.signal)).json()
        if(!controller.signal.aborted){list(data.result);count(data.total)}
      }catch(e){if(!controller.signal.aborted)warn((e as Error).message)}
      finally{if(!controller.signal.aborted)wait(false)}
    },180)
    return ()=>{controller.abort();clearTimeout(timer)}
  },[active,query,sort,offset])
  function field(key:keyof typeof blank){
    return {name:key,value:query[key],onChange:(e:React.ChangeEvent<HTMLInputElement>)=>{
      update({...query,[key]:e.target.value});page(0)
    }}
  }
  function reset(term=''){
    update({...blank,term});page(0);order('rank');expand(false);input.current?.focus()
  }
  async function open(id:string){
    warn('')
    try{remember(window.scrollY);select([]);show(await (await post('open',{dossier:id})).json());window.scrollTo(0,0)}catch(e){warn((e as Error).message)}
  }
  function closePreview(){previewId.current++;view(undefined)}
  async function get(f:Doc,op:string,files?:string[]){
    warn('')
    const requestId=op==='preview'?++previewId.current:0
    try{
      const res=await post(op,{dossier:item?.dossier_id,file:files?undefined:f.id,files})
      const name=decodeURIComponent(res.headers.get('content-disposition')!.split("''")[1])
      const blob=await res.blob()
      if(requestId&&requestId!==previewId.current)return
      const src=URL.createObjectURL(blob)
      if(op==='preview')view({src,name,file:f})
      else{const a=document.createElement('a');a.href=src;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(src),30000)}
    }catch(e){if(!requestId||requestId===previewId.current)warn((e as Error).message)}
  }
  if(current&&item){
    const files=current.files,chosen=files.filter(f=>selected.includes(f.id))
    const sum=(group:Doc[])=>size(group.reduce((s,f)=>s+f.bytes,0))
    const download=(group:Doc[])=>get(group[0],'download',group.map(f=>f.id))
    return <div className={preview?'case-view dual':'case-view'}>
      <section className="case-body">
        <button className="back" onClick={()=>{closePreview();show(undefined);warn('');requestAnimationFrame(()=>window.scrollTo(0,position))}}><ArrowLeft/>Terug naar resultaten</button>
        {error&&<p role="alert">{error}</p>}
        <div className="case-number"><Folder/>Dossier {item.office_number||item.rlm}</div>
        <h1>{client?.display_name||item.title}</h1>
        {client&&<p>{item.title}</p>}
        <dl className="facts">
          <div><dt>Dossiernummer</dt><dd>{item.office_number||'Onbekend'}</dd></div>
          <div><dt>Reglab-nummer</dt><dd>{item.rlm}</dd></div>
          <div><dt>Aanmaakdatum</dt><dd>{date(item.opened)}</dd></div>
        </dl>
        <section>
          <div className="split section-title"><h2>Documenten <span>({files.length})</span></h2>
            <button onClick={()=>select(chosen.length===files.length?[]:files.map(f=>f.id))}>{chosen.length===files.length?'Deselecteer alles':'Selecteer alles'}</button>
          </div>
          <div className="documents">{files.map(f=>{
            const canView=!f.unreadable&&!f.media_type.includes('wordprocessing')
            const opened=preview?.file.id===f.id
            const caption=<><b>{f.name}</b><small>{f.kind==='report'?'Hoofdrapport · ':''}{size(f.bytes)}{f.unreadable?' · Onleesbaar':''}</small></>
            return <div key={f.id} className={'doc-row'+(opened?' viewing':'')}>
              <input type="checkbox" aria-label={'Selecteer '+f.name} checked={selected.includes(f.id)} onChange={e=>select(e.target.checked?[...selected,f.id]:selected.filter(x=>x!==f.id))}/>
              <DocumentIcon file={f}/>
              {canView?<button className="doc-name" onClick={()=>get(f,'preview')}>{caption}</button>:<div className="doc-name">{caption}</div>}
              {canView&&<button className="icon-btn" title="Voorbeeld" aria-pressed={opened} aria-label={'Bekijk '+f.name} onClick={()=>get(f,'preview')}><Eye/></button>}
              <button className="icon-btn" title="Downloaden" aria-label={'Download '+f.name} onClick={()=>get(f,'download')}><Download/></button>
            </div>
          })}</div>
          <div className="split amounts"><span>{chosen.length} geselecteerd · {sum(chosen)}</span><span>Totaal {sum(files)}</span></div>
          <div className="downloads">
            <button className="btn" disabled={!chosen.length} onClick={()=>download(chosen)}><Download/>Download selectie ({chosen.length})</button>
            <button className="btn primary" disabled={!files.length} onClick={()=>download(files)}><Archive/>Heel dossier (ZIP)</button>
          </div>
          <small className="note"><ShieldCheck/>Inzage en downloads worden geregistreerd.</small>
        </section>
        <section className="parties"><h2>Partijen</h2>{current.parties.map((p,i)=><div className="entry" key={i}>
          <div><b>{p.display_name}</b><small>{[p.rlc,p.client_number&&'Cliëntnummer '+p.client_number].filter(Boolean).join(' · ')}</small></div><span className="badge">{p.role_label}</span></div>)}</section>
      </section>
      {preview&&<aside>
        <div className="viewer-bar"><DocumentIcon file={preview.file}/><b>{preview.name}</b>
          <button className="icon-btn" title="Downloaden" aria-label="Voorbeeld downloaden" onClick={()=>get(preview.file,'download')}><Download/></button>
          <button className="icon-btn" aria-label="Voorbeeld sluiten" onClick={closePreview}><X/></button></div>
        {preview.file.media_type==='application/pdf'?<iframe title="Documentvoorbeeld" src={preview.src+'#view=FitH&navpanes=0'}/>:<div className="picture"><img alt={preview.name} src={preview.src}/></div>}
      </aside>}
    </div>
  }
  return <section className={'finder'+(active?' searching':'')}>
    <div className="intro"><div><h1>Dossiers zoeken</h1><p>Zoek een eerder onderzoek op cliënt, dossier of Reglab-nummer.</p></div><img src="/archief.svg" alt=""/></div>
    <div className="card search-box">
      <label className="lookup"><Search/><input autoFocus ref={input} aria-label="Dossier zoeken" placeholder="Zoek op cliënt, dossiernaam of nummer…" {...field('term')}/><kbd>/</kbd></label>
      <small className="note"><Zap/>De resultaten verschijnen vanaf twee tekens. Combineer velden om gerichter te zoeken.</small>
      <div className="split section-title"><h2><SlidersHorizontal/>Zoeken per veld</h2><button onClick={()=>reset()}><RotateCcw/>Wissen</button></div>
      <div className="fields">
        <label>Cliënt- of partijnaam<input placeholder="Bijv. Jansen" {...field('party')}/></label>
        <label>Dossiernaam<input placeholder="Bijv. Oprichting" {...field('title')}/></label>
        <label>Dossiernummer<input placeholder="Bijv. 00123" {...field('office')}/></label>
        <label>Reglab-nummer<input placeholder="Bijv. RLM2026000123" {...field('rlm')}/></label>
        <label>Aanmaakdatum vanaf<input type="date" max={query.to} {...field('from')}/></label>
        <label>Aanmaakdatum t/m<input type="date" min={query.from} {...field('to')}/></label>
        {more&&<>
          <label>Cliëntnummer<input placeholder="Bijv. 00007" {...field('client')}/></label>
          <label>Reglab-partijnummer<input placeholder="Bijv. RLC2026000007" {...field('rlc')}/></label>
        </>}
      </div>
      <button className="more-fields" aria-expanded={more} onClick={()=>expand(!more)}>{more?<ChevronDown/>:<ChevronRight/>}Cliëntnummer en RLC{!more&&[query.client,query.rlc].filter(Boolean).map(v=><span className="badge" key={v}>{v}</span>)}</button>
      {invalid&&<p role="alert">De einddatum ligt voor de begindatum.</p>}
    </div>
    {error&&<p role="alert">{error}</p>}
    {!active&&!invalid&&<div className="examples"><Search/>Probeer een voorbeeld {['Jans','00123','Oprichting'].map(t=><button key={t} onClick={()=>reset(t)}>{t}</button>)}</div>}
    {active&&<section className="card results">
      <div className="split"><h2 aria-live="polite">{loading?'Zoeken…':error?'Zoeken mislukt':total===1?'1 dossier gevonden':total+' dossiers gevonden'}</h2>
      <label>Sorteren <select value={sort} onChange={e=>{order(e.target.value);page(0)}}><option value="rank">Relevantie</option><option value="naam">Dossiernaam</option><option value="nummer">Dossiernummer</option><option value="datum">Nieuwste eerst</option><option value="oud">Oudste eerst</option></select></label></div>
      {!loading&&!error&&!results.length&&<p>Geen gepubliceerd dossier gevonden. Pas je zoekvelden aan of wis de filters.</p>}
      {results.map(p=><button key={p.dossier_id} className="entry result" onClick={()=>open(p.dossier_id)}>
        <div><b>{p.title}</b><small>{[p.office_number,p.rlm,date(p.opened)].filter(Boolean).join(' · ')}</small></div>
        <div>{p.matched.map((m,i)=><div className="match" key={i}>{m.name} <span className="badge">{m.role}</span></div>)}</div>
      </button>)}
      {results.length>0&&total>25&&<div className="tools"><button disabled={!offset} onClick={()=>page(offset-25)}>Vorige</button>{offset+1}–{offset+results.length} van {total}<button disabled={offset+25>=total} onClick={()=>page(offset+25)}>Volgende</button></div>}
    </section>}
  </section>
}
