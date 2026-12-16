'use client'

import {useEffect,useState} from 'react'
import {ArrowRight, Archive, ClipboardList, Database, DatabaseZap, FileLock2, FolderClosed, HardDrive, LockKeyhole, LogOut, RefreshCw, ShieldCheck, UserRound, Upload} from 'lucide-react'
import {cva} from 'class-variance-authority'

type Role='Gebruiker'|'Beheerder'
type Panel='Dossiers'|'Importeren'|'Audittrail'
type Entry={recorded_at:string,actor:string,action:string,outcome:string}
const button=cva('btn',{variants:{variant:{primary:'primary',ghost:'ghost'}}})
const labels:Record<string,string>={login:'Aanmelden',logout:'Afmelden',import:'Importtoegang controleren',audit:'Audittrail raadplegen',denied:'Geweigerd',success:'Geslaagd',started:'Gestart',error:'Fout'}
const nav=[['Dossiers',FolderClosed],['Importeren',Upload],['Audittrail',ClipboardList]] as const

async function request(path:string,body?:object){
  const res=await fetch('/api/'+path,{method:body?'POST':'GET',cache:'no-store',
    ...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})})
  if(!res.ok)throw Error(String(res.status))
  return res.json()
}
export default function Local(){
  const [role,setRole]=useState<Role|null>(null)
  const [busy,setBusy]=useState(true)
  const [error,setError]=useState('')
  const [screen,setScreen]=useState<Panel>('Dossiers')
  const [events,setEvents]=useState<Entry[]>([])
  const [count,setCount]=useState(0)
  async function run(task:()=>Promise<void>){
    setBusy(true);setError('')
    try {await task()}catch(e){
      if(e instanceof Error&&e.message==='401'){setRole(null);setEvents([]);setError('Je sessie is verlopen. Meld je opnieuw aan.')}
      else setError('De lokale controle is mislukt. Controleer de testomgeving en vernieuw de pagina.')
    }finally{setBusy(false)}
  }
  useEffect(()=>{
    if(!role)void run(async()=>{await request('health');setRole((await request('session')).role)})
    const check=setInterval(()=>{void request('session').then(r=>{
      if(r.role!==role){setRole(r.role);setEvents([]);setScreen('Dossiers')}
    }).catch(()=>{setRole(null);setEvents([])})},30000)
    return ()=>clearInterval(check)
  },[role])
  const login=(r:Role)=>run(async()=>{setRole((await request('login',{role:r})).role);setScreen('Dossiers')})
  const logout=()=>run(async()=>{await request('logout',{});setEvents([]);setRole(null)})
  const open=(p:Panel)=>run(async()=>{
    if(p==='Audittrail')setEvents((await request('audit',{})).events)
    if(p==='Importeren')setCount((await request('import',{})).batches)
    if(p==='Dossiers')await request('health')
    setScreen(p)
  })
  const notice=error?<p role="alert">{error}</p>:null
  if(!role)return <main className="login">
    <section className="art">
      <div className="full"><img src="/trip-full.jpg" alt="TRIP Advocaten Notarissen"/></div>
      <img className="illustration" src="/archief.svg" alt=""/>
      <div><h1>Vind het juiste dossier<br/>in een paar tellen.</h1><p>Doorzoek het Reglab-archief en neem de documenten<br/>mee die je nodig hebt.</p></div>
    </section>
    <section className="choose"><div className="box">
      <div className="brand"><span className="symbol"><ShieldCheck/></span><b>Reglab <em>Search</em></b></div>
      <h1>Lokaal inloggen</h1>
      <p>Kies een testrol om de lokale omgeving te bekijken. Deze sessie blijft 30 minuten geldig.</p>
      <button disabled={busy} className={button({variant:'primary'})} onClick={()=>login('Gebruiker')}><UserRound/>Als gebruiker testen<ArrowRight/></button>
      <button disabled={busy} className={button()} onClick={()=>login('Beheerder')}><ShieldCheck/>Als beheerder testen<ArrowRight/></button>
      <small aria-live="polite">{busy?'Verbinding controleren…':'Lokale testomgeving · Alleen fictieve gegevens'}</small>
      {notice}
    </div></section>
  </main>
  return <>
    <header><div className="wrap">
      <div className="brand"><img src="/trip.svg" alt="TRIP"/><b>Reglab <em>Search</em></b></div>
      <nav>{nav.slice(0,role==='Beheerder'?3:1).map(([p,Icon])=>
        <button key={p} disabled={busy} onClick={()=>open(p)} aria-current={p===screen?'page':undefined}><Icon/>{p}</button>
      )}</nav>
      <span className="session"><span className="badge">Lokaal</span>{role}</span>
      <button aria-label="Afmelden" title="Afmelden" disabled={busy} onClick={logout}><LogOut/></button>
    </div></header>
    <main className="content">
      {notice}
      {screen==='Dossiers'&&<>
        <div className="intro"><div><h1>Dossiers</h1><p>Je bent lokaal aangemeld als {role.toLowerCase()}.</p></div><img src="/archief.svg" alt=""/></div>
        <section className="card">
          <div className="split"><h2>Lokale testomgeving</h2><button disabled={busy} onClick={()=>open('Dossiers')}><RefreshCw/>Opnieuw testen</button></div>
          <div className="checks">{([[Database,'PostgreSQL','Testdatabase bereikbaar'],[FileLock2,'Documentdienst','Twee testbestanden geverifieerd'],[LockKeyhole,'Toegangscontrole','Testrol actief']] as const).map(([Icon,label,detail])=>{
            return <div key={label}><span className="symbol"><Icon/></span><div><b>{label}</b><small>{detail}</small></div></div>
          })}</div>
        </section>
        <section className="empty"><Archive/><h2>Nog geen dossiers</h2><p>In deze eerste fase kun je de testrollen en beveiliging controleren. Zoeken en documenten openen volgen bij de eerste proefimport.</p></section>
      </>}
      {screen==='Importeren'&&<>
        <h1>Importeren</h1>
        <section className="card"><div className="split"><h2>Toegang gecontroleerd</h2><span className="badge">Beheerder</span></div>
        <div className="empty"><HardDrive/><h2>{count} importbatches</h2><p>De rolcontrole werkt. Bestanden toevoegen is in deze fase uitgeschakeld. Gebruik hier geen echte cliëntdocumenten.</p></div></section>
      </>}
      {screen==='Audittrail'&&<>
        <div className="split"><h1>Audittrail</h1><button className="btn compact" disabled={busy} onClick={()=>open('Audittrail')}><RefreshCw/>Vernieuwen</button></div>
        <p>De 50 recentste gebeurtenissen in de lokale testdatabase.</p>
        <div className="card log"><table><thead><tr>{['Datum en tijd','Rol','Handeling','Uitkomst'].map(h=><th key={h}>{h}</th>)}</tr></thead>
          <tbody>{events.map((e,i)=><tr key={i}><td>{new Date(e.recorded_at).toLocaleString('nl-NL',{timeZone:'Europe/Amsterdam'})}</td>
          <td>{e.actor}</td><td>{labels[e.action]??e.action}</td><td><span className={'badge '+e.outcome}>{labels[e.outcome]}</span></td></tr>)}</tbody>
        </table></div></>}
      <footer><DatabaseZap/>Lokale ontwikkeling · Uitsluitend synthetische gegevens</footer>
    </main>
  </>
}
