import {execFileSync} from 'node:child_process'
import {data,keys,repo,init,verify,exactPath} from './storage.mjs'
import path from 'node:path'

const action=process.argv[2]
const context='desktop-linux'
const docker=(args,pipe=false)=>execFileSync('docker',['--context',context,...args],{
  cwd:repo,stdio:pipe?['ignore','pipe','inherit']:'inherit',encoding:'utf8', windowsHide:true,
  env:{...process.env,COMPOSE_DISABLE_ENV_FILE:'1',COMPOSE_PROFILES:'',REGLAB_DATA:data,REGLAB_KEYS:keys,REGLAB_ID:id}
})
let id=''
function compose(...args){
  if(verify()!==id) throw Error('Opslag gewijzigd')
  docker(['compose','-f','compose.yaml','--project-name','reglab_l01',...args])
}
function mounts(){
  for(const service of ['web','documents','db','importer']){
    const cid=docker(['compose','-f','compose.yaml','-p','reglab_l01','ps','-q',service],true).trim()
    const spec=JSON.parse(docker(['inspect','--format','{{json .Mounts}}',cid],true))
    const targets={importer:['/data/documenten','/data/ontvangst'],web:[],documents:['/data/documenten'],db:['/var/lib/postgresql/data']}[service]
    if(spec.some(m=>!targets.includes(m.Destination) && !(m.Destination.startsWith('/run/secrets/')&&!m.RW)) ||
       targets.some(t=>!spec.some(m=>m.Destination===t)) ||
       (service==='documents'&&spec.some(m=>m.RW)) ||
       (service==='db'&&!spec.some(m=>m.Name==='reglab_l01_pg_'+id))) throw Error('Onverwachte containerkoppeling: '+service)
  }
}
function main(){
  exactPath(process.env.REGLAB_DATA ?? data,data)
  exactPath(process.env.REGLAB_KEYS ?? keys,keys)
  if(process.platform!=='win32'||path.basename(repo).toLowerCase()!=='reglabsearch')throw Error('Alleen voor de lokale Windows-ontwikkelmap ReglabSearch')
  if(action==='init'){
    init()
    console.log('Alleen synthetische testopslag voorbereid. Geen bronbestanden nodig.')
    return
  }
  if(!['start','stop','test','status','restart'].includes(action)) throw Error('Kies init, start, stop, test, restart of status')
  id=verify()
  const endpoint=docker(['context','inspect',context,'--format','{{.Endpoints.docker.Host}}'],true).trim()
  if(endpoint!=='npipe:////./pipe/dockerDesktopLinuxEngine') throw Error('Lokale Docker Desktop Linux-engine vereist')
  if(action==='stop')return compose('down')
  if(action==='status')return compose('ps','--all')
  if(action==='test'){
    mounts()
    docker(['run','--rm','--network','none','reglab-local:l01','npm','run','typecheck'])
    compose('exec','-T','web','node','--test','tests/runtime.test.mjs')
    execFileSync(process.execPath,['--test','tests/storage.test.mjs','tests/web.test.mjs'],{cwd:repo,stdio:'inherit'})
    return
  }
  if(action==='start')compose('build','web')
  compose('up','--detach','--wait','--wait-timeout','90',...(action==='restart'?['--force-recreate']:[]),'db')
  compose('run','--rm','--no-deps','migrate')
  compose('run','--rm','--no-deps','importer','node','workers/importer.mjs')
  compose('up','--detach','--no-deps','--force-recreate','--wait','--wait-timeout','120','documents','importer','web')
  try {mounts()} catch(e){compose('stop','web','documents','importer');throw e}
  const response=execFileSync(process.execPath,['-e',"fetch('http://127.0.0.1:3210/api/health',{signal:AbortSignal.timeout(10000)}).then(r=>r.json()).then(r=>console.log(r.ready))"],{encoding:'utf8',windowsHide:true})
  if(response.trim()!=='true')throw Error('Lokale webcontrole mislukt')
  console.log('Reglab Search | Alleen fictieve gegevens | http://127.0.0.1:3210')
}
try {main()} catch(err){console.error(err.message);process.exitCode=1}
