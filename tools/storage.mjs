import fs from 'node:fs'
import path from 'node:path'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'

export const repo = fs.realpathSync.native(fileURLToPath(new URL('../', import.meta.url)))
const parent = path.dirname(repo)
export const data = path.join(parent, 'ReglabSearch-Testdata')
export const keys = path.join(parent, 'ReglabSearch-Testsleutels')
export const dirs = ['invoer','ontvangst','werk','documenten','herstel']
const secrets = ['db','app','reader','document','importer','private.pem','public.pem']
const refuse = () => { throw Error('Onveilige of onbekende opslag. Gebruik alleen de eigen synthetische testmappen naast deze repo.') }

export function exactPath(given, required) {
  if (!given || given !== required || !path.isAbsolute(given) ||
      path.dirname(given) !== parent || given === repo) refuse()
  return given
}
function checked(p, folder) {
  const stat = fs.lstatSync(p)
  if (stat.isSymbolicLink() || fs.realpathSync.native(p) !== p ||
      (folder ? !stat.isDirectory() : (!stat.isFile() || stat.nlink !== 1))) refuse()
}
function save(folder,name,value) {
  checked(folder,true)
  fs.writeFileSync(path.join(folder,name),value,{flag:'wx',mode:0o600})
}
export function init() {
  // A pre-existing path must never be adopted, scanned or overwritten.
  for (const root of [keys,data]) {
    if (fs.lstatSync(root,{throwIfNoEntry:false})) refuse()
  }
  const id = randomBytes(16).toString('hex')
  const pair = generateKeyPairSync('rsa',{modulusLength:3072,
    publicKeyEncoding:{type:'spki',format:'pem'}, privateKeyEncoding:{type:'pkcs8',format:'pem'}})
  for(const root of [keys,data]) {
    fs.mkdirSync(root,{mode:0o700})
    save(root,'.reglab-synthetic',id)
  }
  for(const dir of dirs){
    const folder=path.join(data,dir)
    fs.mkdirSync(folder,{mode:0o700})
    save(folder,'.reglab-synthetic',id)
  }
  for(const user of secrets.slice(0,5)) save(keys,user,randomBytes(32).toString('hex'))
  save(keys,'private.pem',pair.privateKey)
  save(keys,'public.pem',pair.publicKey)
  return verify()
}
export function marker(folder){
  checked(folder,true)
  const p=path.join(folder,'.reglab-synthetic')
  checked(p,false)
  const id=fs.readFileSync(p,'utf8')
  if(!/^[a-f0-9]{32}$/.test(id)) refuse()
  return id
}
export function verify() {
  const id=marker(keys)
  if(marker(data)!==id) refuse()
  for(const dir of dirs) if(marker(path.join(data,dir))!==id) refuse()
  for(const s of secrets) checked(path.join(keys,s),false)
  return id
}
