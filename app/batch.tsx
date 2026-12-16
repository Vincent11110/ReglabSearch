'use client'
import {useEffect,useState,useRef} from 'react'
import {Upload,Download} from 'lucide-react'
import {post} from './cases'

const label:Record<string,string>={upload:'Ontvangen',checking:'Proefcontrole',ready:'Controle afgerond',publishing:'Publiceren',done:'Afgerond',new:'Nieuw',version:'Nieuwe versie',unchanged:'Ongewijzigd',excluded:'Fout',review:'Te controleren',active:'Bezig',queued:'Wachtrij',checked:'Goedgekeurd',zip:'ZIP beschadigd of niet toegestaan',report:'Geen eenduidig hoofdrapport',attachment:'Controleer de bijlagenaam',name:'Verwacht RLM + cijfers + .zip',mismatch:'Afwijkend Reglab-nummer',process:'PDF of opslag controleren',conflict:'Dossiergegevens wijken af'}
type Batch={id:string,phase:string,paused:boolean,expected:number,created_at:string}
type Item={unreadable_count:number,id:string,source_name:string,state:string,step:string,reason_code:string,file_count:number,tries:number,total:number,history:{reason:string,result:string}[]}
type Data={batch:Batch,items:Item[],stats:{state:string,count:number,files:number}[]}
const fmt=(n:number)=>n.toLocaleString('nl-NL')
const queue=async(cmd:string,args={})=>(await post('queue',{cmd,...args})).json()
export function Import({find}:{find:(term:string)=>void}){
  const [batches,setB]=useState<Batch[]>([]),[id,setId]=useState(''),[data,set]=useState<Data>()
  const [files,choose]=useState<File[]>([]),[ok,confirm]=useState(false),[busy,wait]=useState(false)
  const [term,type]=useState(''),[filter,limit]=useState(''),[offset,page]=useState(0),[tick,refresh]=useState(0)
  const [error,warn]=useState(''),[sent,progress]=useState(0)
  const [uploading,setUploading]=useState(false)
  const picker=useRef<HTMLInputElement>(null)
  function select(key:string){set(undefined);page(0);limit('');type('');setId(key)}
  useEffect(()=>{
    let live=true
    queue('list').then(({batches})=>{if(live){setB(batches);if(!id&&batches.length)setId(batches[0].id)}}).catch(()=>warn('Kan batches niet ophalen.'))
    return ()=>{live=false}
  },[tick,id])
  useEffect(()=>{
    if(!id)return
    let live=true,timer:ReturnType<typeof setTimeout>
    async function poll(){
      try{
        const d=await queue('status',{id,n:offset,term,filter})
        if(!live)return
        set(d)
        if(!d.items.length&&offset)page(0)
        if(['ready','done'].includes(d.batch.phase))return
      }catch{if(live)warn('Verbinding onderbroken. Status wordt opnieuw opgehaald.')}
      if(live)timer=setTimeout(poll,1200)
    }
    void poll()
    return ()=>{live=false;clearTimeout(timer)}
  },[id,offset,term,filter,tick])
  async function run(task:()=>Promise<void>){
    wait(true);warn('')
    try{await task()}catch(e){warn(e instanceof DOMException&&e.name==='TimeoutError'?'De server reageert niet op tijd. Controleer de ontvangen ZIP’s en probeer opnieuw.':(e as Error).message)}finally{setUploading(false);wait(false);refresh(v=>v+1)}
  }
  const action=(cmd:string,item?:string)=>run(async()=>{await queue(cmd,{id,item});page(0)})
  const sample=(n:number)=>run(async()=>{
    const {name,bytes}=await (await post('example',{n})).json()
    const a=document.createElement('a');a.href='data:application/zip;base64,'+bytes;a.download=name;a.click()
  })
  const start=()=>run(async()=>{
    if(!ok||!files.length||busy)return
    progress(0);setUploading(true)
    if(files.length>15000||files.some(f=>f.size>32000000)||files.reduce((s,f)=>s+f.size,0)>16000000000)throw Error('Selectie te groot. Maximaal 15.000 ZIP’s, 32 MB per ZIP en 16 GB per batch.')
    const {id:key}=await queue('create',{n:files.length,synthetic:ok})
    select(key);progress(0)
    for(const [i,file] of files.entries()){
      const r=await fetch('/api/upload',{signal:AbortSignal.timeout(90000),method:'POST',headers:{'Content-Type':'application/octet-stream','x-batch':key,'x-ordinal':String(i+1),'x-zip-name':encodeURIComponent(file.name)},body:file})
      if(!r.ok)throw Error('Upload gestopt bij ZIP '+(i+1)+'. Verwerk de ontvangen ZIP’s of start een nieuwe selectie.')
      progress(i+1)
    }
    await queue('finish',{id:key})
    choose([]);confirm(false);if(picker.current)picker.current.value=''
  })
  const b=data?.batch,phase=b?.phase||'',finished=['ready','done'].includes(phase)
  const counts:Record<string,number>={queued:0,active:0,new:0,version:0,unchanged:0,excluded:0,review:0}
  data?.stats.forEach(s=>counts[s.state]=s.count)
  const received=Object.values(counts).reduce((a,b)=>a+b,0),attention=counts.excluded+counts.review
  const valid=counts.new+counts.version+counts.unchanged,processed=valid+attention,total=data?.items[0]?.total||0
  return <section>
    <h1>Importeren</h1>
    <p>Gebruik uitsluitend fictieve dossiers. Download één of beide voorbeelden en selecteer de ZIP’s zonder ze uit te pakken.</p>
    <div className="card">
      <div className="tools">{[1,2].map(n=><button key={n} disabled={busy} onClick={()=>sample(n)}><Download/>Voorbeeld {n}</button>)}</div>
      <form className="tools" onSubmit={e=>{e.preventDefault();void start()}}><input ref={picker} required type="file" accept=".zip" multiple disabled={busy} aria-label="ZIP-bestanden" onChange={e=>{choose(Array.from(e.target.files||[]));progress(0);warn('')}}/>
      <label><input type="checkbox" required checked={ok} disabled={busy} onChange={e=>confirm(e.target.checked)}/> Alleen fictieve gegevens</label>
      <button className="btn compact primary" type={files.length?'submit':'button'} disabled={busy} aria-busy={uploading} aria-describedby="upload-help" onClick={()=>{if(!files.length)picker.current?.click()}}><Upload/>{uploading?(sent===files.length?'Controle starten…':'Uploaden · '+sent+' / '+files.length):files.length?'Uploaden en controleren':'ZIP’s kiezen'}</button></form>
      <p id="upload-help" role="status">{uploading?'Houd dit scherm open tijdens het uploaden.':!files.length?'Kies één of meer ZIP-bestanden.':!ok?'Vink ‘Alleen fictieve gegevens’ aan om de upload te starten.':fmt(files.length)+' ZIP-bestand'+(files.length===1?'':'en')+' klaar voor upload.'}</p>
      <small>RLM gevolgd door cijfers en .zip · maximaal 32 MB per ZIP · 15.000 ZIP’s per batch.</small>
    </div>
    {error&&<p role="alert">{error}</p>}
    {!!batches.length&&<div className="tools"><label>Batch <select value={id} disabled={busy} onChange={e=>select(e.target.value)}>{batches.map(x=><option key={x.id} value={x.id}>{new Date(x.created_at).toLocaleString('nl-NL')} · {x.id.slice(0,8)}</option>)}</select></label></div>}
    {data&&b&&<>
    <div className="card">
      <div className="split"><h2>{label[phase]}{b.paused?' · Gepauzeerd':''}</h2><b>{fmt(phase==='upload'?received:processed)} / {fmt(b.expected)} ZIP’s</b></div>
      <progress max={b.expected} value={phase==='upload'?received:processed}/>
      <div className="metrics">{[['Wachtrij',counts.queued],['Actief',counts.active],['Verwerkt',processed],['Aandacht nodig',attention]].map(([k,v])=><div key={k}><small>{k}</small><strong>{fmt(+v)}</strong></div>)}</div>
      <p>{phase==='ready'||phase==='checking'?'Proefcontrole · nog niets gepubliceerd. ':''}{counts.new} nieuw · {counts.version} nieuwe versies · {counts.unchanged} ongewijzigd · {counts.excluded} fouten · {counts.review} te controleren</p>
      <small>{fmt(data.stats.reduce((s,r)=>s+r.files,0))} bestanden in gecontroleerde ZIP’s</small>
      <div className="tools">
      {phase==='upload'&&!busy&&received>0&&<button className="btn compact" onClick={()=>action('finish')}>Alleen {received} ontvangen ZIP’s controleren</button>}
      {['checking','publishing'].includes(phase)&&<button disabled={busy} className="btn compact" onClick={()=>action(b.paused?'resume':'pause')}>{b.paused?'Hervatten':'Pauzeren'}</button>}
      {phase==='ready'&&valid>0&&<button className="btn compact primary" disabled={busy} onClick={()=>action('publish')}>{valid} goedgekeurde ZIP’s publiceren</button>}
      {phase==='done'&&<button onClick={()=>find('RLM')}>Naar dossiers →</button>}</div>
    </div>
    <div className="tools"><input type="search" placeholder="Zoek ZIP-naam" aria-label="Zoek ZIP-naam" value={term} onChange={e=>{type(e.target.value);page(0)}}/>
    <select aria-label="Status" value={filter} onChange={e=>{limit(e.target.value);page(0)}}><option value="">Alle statussen</option><option value="excluded,review">Aandacht nodig</option>{Object.keys(counts).map(k=><option key={k} value={k}>{label[k]}</option>)}</select>
    <button disabled={!offset} onClick={()=>page(offset-8)}>Vorige</button>{total?offset+1:0}–{Math.min(total,offset+8)} van {fmt(total)}<button disabled={total<=offset+8} onClick={()=>page(offset+8)}>Volgende</button></div>
    <div className="card log"><table><thead><tr><th>ZIP-bestand</th><th>Status</th><th>Bestanden</th><th>Pogingen</th><th>Actie</th></tr></thead>
    <tbody>{data.items.map(i=><tr key={i.id}><td>{i.source_name}</td><td><span className={'badge '+(i.reason_code?'error':i.state==='queued'?'':'success')}>{i.step||(phase==='ready'&&i.state==='new'?'Goedgekeurd':label[i.state])}</span><small>{label[i.reason_code]}</small></td><td>{i.file_count??'–'}{i.unreadable_count>0&&<small>{i.unreadable_count} onleesbaar</small>}</td>
    <td><details><summary>{i.tries}</summary>{i.history?.map((h,j)=><small key={j}>{label[h.result]} {label[h.reason]}</small>)}</details></td>
    <td>{finished&&i.reason_code&&i.reason_code!=='name'&&<button disabled={busy} onClick={()=>action('retry',i.id)}>Opnieuw</button>}{phase==='done'&&!i.reason_code&&<button onClick={()=>find(i.source_name.slice(0,-4))}>Openen →</button>}</td></tr>)}</tbody></table></div>
    </>}
  </section>
}
