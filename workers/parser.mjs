import yauzl from 'yauzl'
import {crc32} from 'node:zlib'
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs'
import {digest} from './fixture.mjs'

const types={jpg:'image/jpeg',jpeg:'image/jpeg',pdf:'application/pdf',png:'image/png',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}
export function unpack(bytes,expected){
  return new Promise((resolve,reject)=>{
    if(bytes.length>32000000)return reject(Error('size'))
    yauzl.fromBuffer(bytes,{lazyEntries:true,strictFileNames:true},(error,zip)=>{
      if(error)return reject(error)
      const files=[],seen=new Set()
      let size=0
      zip.on('error',reject)
      zip.on('end',()=>files.length&&(!expected||files.length===Object.keys(expected).length)?resolve(files):reject(Error('incomplete')))
      zip.on('entry',e=>{
        const name=e.fileName,lower=name.normalize('NFC').toLowerCase(),ext=lower.split('.').pop()
        size+=e.uncompressedSize
        if(seen.size>=100||name.length>210||/[\x00-\x1f<>"|?*]/.test(name)||((e.externalFileAttributes>>>16)&0xf000)===0xa000||seen.has(lower)||/[/\\:]/.test(name)||name.includes('..')||
           e.isEncrypted()||size>64000000||e.uncompressedSize>100*Math.max(1,e.compressedSize)||
           (expected&&!Object.hasOwn(expected,name))||!Object.hasOwn(types,ext))return reject(Error('zip'))
        seen.add(lower)
        zip.openReadStream(e,(err,stream)=>{
          if(err)return reject(err)
          const chunks=[]
          stream.on('error',reject)
          stream.on('data',chunk=>chunks.push(chunk))
          stream.on('end',()=>{
            const data=Buffer.concat(chunks)
            const magic={jpg:'ffd8ff',jpeg:'ffd8ff',pdf:'255044462d',png:'89504e470d0a1a0a',docx:'504b0304'}[ext]
            if(crc32(data)!==e.crc32||(data.length>0&&!data.subarray(0,8).toString('hex').startsWith(magic))||
              (expected&&digest(data)!==digest(expected[name])))return reject(Error('integrity'))
            files.push({name,data,type:types[ext],unreadable:!data.length})
            zip.readEntry()
          })
        })
      })
      zip.readEntry()
    })
  })
}
async function labels(bytes){
  const task=getDocument({data:Uint8Array.from(bytes),useSystemFonts:true,isEvalSupported:false,verbosity:0})
  const lines=[]
  try{
    const pdf=await task.promise
    if(pdf.numPages>500)throw Error('pages')
    for(let i=1;i<=pdf.numPages;i++){
      const page=await pdf.getPage(i)
      const items=(await page.getTextContent()).items.filter(x=>x.str?.trim())
      const rows=new Map()
      for(const item of items){
        const y=Math.round(item.transform[5])
        const row=rows.get(y)||[]
        row.push(item)
        rows.set(y,row)
      }
      for(const [,row] of [...rows].sort(([a],[b])=>b-a)){
        row.sort((a,b)=>a.transform[4]-b.transform[4])
        // Label en waarde delen een regel; de grootste x-gap in de rij is de kolomgrens.
        // Zo werkt het ook als de waardekolom niet op een vast percentage van de paginabreedte zit.
        let split=1,best=0
        for(let k=1;k<row.length;k++){
          const end=row[k-1].transform[4]+row[k-1].width
          const gap=row[k].transform[4]-end
          if(gap>best){best=gap;split=k}
        }
        const label=row.slice(0,split).map(x=>x.str).join(' ').replace(/\s+/g,' ').trim()
        const value=row.slice(split).map(x=>x.str).join(' ').replace(/\s+/g,' ').trim()
        lines.push([label,value])
      }
    }
  }finally{await task.destroy()}
  return lines
}
const HEADERS=['Dossierinformatie','Beoordeling','Audit trail']
// Sectiekoppen die een open blok afsluiten (askan also in het echte exportformaat voor).
const ENDERS=new Set(['Contactpersoon','Vertegenwoordiger','Screening','Transactie','Opmerkingen','Cliëntakkoord','Ingestuurd op','Algemene Voorwaarden','Data en Privacy verklaring','Opdrachtbevestiging','Gekoppelde medewerkers','Dienst','AML, niet-AML of DAC6','Motivatie voor Niet AML','Praktijk','Omschrijving van dienst','UBO'])
const FIELDS=['RegLab nummer','Cliëntnummer','Projectnaam','Dossiernummer','Dossier aangemaakt op','Naam vennootschap']
const EMPTY=['N.A.','Niet ingevuld','-']
const starts=(s,h)=>s===h||s.startsWith(h+' ')||s.startsWith(h+':')
export function fields(lines){
  const dossier={},parties=[]
  // Sectiekoppen mogen in de echte export op dezelfde regel staan als andere tekst (bijv. "Beoordeling Dossier: …").
  if(!HEADERS.every(h=>lines.some(([l])=>starts(l,h))))return null
  let block=null,section=null,pending=null,pendingRole=null,pendingName=null
  for(let [label,value] of lines){
    if(starts(label,'Dossierinformatie')){block=dossier;section='dossier';pending=null;continue}
    if(starts(label,'Algemene informatie')){block=dossier;section='algemeen';pending=null;continue}
    if(starts(label,'Toegevoegde partijen')){section='partijen';block=null;pending=null;continue}
    if(starts(label,'Beoordeling')||starts(label,'Audit trail'))break
    // Per toegevoegde partij staat een rij "<naam> (<rol>)"; de rol abertaal je niet zelf, die staat er al.
    const m=(label+(value?' '+value:'')).match(/^(.*)\(([^()]{1,40})\)\s*$/)
    if(m&&m[1].trim()&&!FIELDS.includes(label)){pendingName=m[1].trim();pendingRole=m[2].trim();continue}
    if(label==='Cliëntinformatie'||['Wederpartij','Overig','Cliënt'].includes(label)){
      block={role:label==='Cliëntinformatie'?(pendingRole||'Cliënt'):label,rowName:pendingName||null}
      pendingRole=null;pendingName=null;parties.push(block);section='partij';pending=null;continue
    }
    if(ENDERS.has(label)){block=null;section=null;pending=null;continue}
    if(!block)continue
    let l=label
    if(block!==dossier&&['Naam','Naam persoon','Volledige naam'].includes(l))l='Naam vennootschap'
    if(FIELDS.includes(l))pending=l
    if(pending&&value){
      if(Object.hasOwn(block,pending))return null
      block[pending]=EMPTY.includes(value)?null:value
      pending=null
    }
  }
  // Bij een partij zonder label "Naam vennootschap" (bijv. een natuurlijk persoon) is de rijnaam in "Toegevoegde partijen" de naam.
  for(const p of parties)if(!p['Naam vennootschap'])p['Naam vennootschap']=p.rowName
  const raw=dossier['Dossier aangemaakt op']
  const opened=raw?raw.split(' ').reverse().join('-'):null
  if(opened&&(!/^\d{4}-\d{2}-\d{2}$/.test(opened)||!Number.isFinite(Date.parse(opened))||new Date(opened).toISOString().slice(0,10)!==opened))return null
  if(!dossier.Projectnaam||!dossier['RegLab nummer']||!dossier.Dossiernummer||!parties.length||parties.some(p=>!p['Naam vennootschap']))return null
  return {rlm:dossier['RegLab nummer'],office:dossier.Dossiernummer,title:dossier.Projectnaam,opened,
    parties:parties.map(p=>({role:p.role,name:p['Naam vennootschap'],rlc:p['RegLab nummer'],client:p['Cliëntnummer']}))}
}
export async function parse(files,zipName){
  for(const f of files.filter(f=>f.name.toLowerCase().endsWith('.docx')&&!f.unreadable)){
    if(!await wordContainer(f.data))return {reason:'attachment'}
  }
  const candidates=files.filter(f=>f.type==='application/pdf'&&!/^\d+_/.test(f.name))
  if(candidates.length!==1)return {reason:'report'}
  if(files.some(f=>f!==candidates[0]&&!/^\d+_/.test(f.name)))return {reason:'attachment'}
  for(const f of files.filter(f=>f.type==='application/pdf'&&f!==candidates[0]&&!f.unreadable)){
    const task=getDocument({data:Uint8Array.from(f.data),useSystemFonts:true,isEvalSupported:false,verbosity:0})
    try{f.unreadable=!(await task.promise).numPages}catch{f.unreadable=true}finally{await task.destroy()}
  }
  let dossier
  try{dossier=fields(await labels(candidates[0].data))}catch{return {reason:'report'}}
  if(!dossier||!dossier.rlm)return {reason:'report'}
  if(zipName!==dossier.rlm+'.zip')return {reason:'mismatch'}
  return {dossier,report:candidates[0].name}
}

// Only inspect the directory, never interpret Word content as dossier metadata.
function wordContainer(data){
  return new Promise(resolve=>yauzl.fromBuffer(data,{lazyEntries:true,strictFileNames:true},(error,zip)=>{
    if(error)return resolve(false)
    let size=0
    const names=new Set()
    zip.on('error',()=>resolve(false))
    zip.on('end',()=>resolve(names.has('word/document.xml')&&names.has('[Content_Types].xml')))
    zip.on('entry',e=>{
      size+=e.uncompressedSize
      if(e.isEncrypted()||names.size>1000||size>64000000||names.has(e.fileName)||
        /\.(bin|zip|exe|docm|js|bat|cmd)$/i.test(e.fileName))return resolve(false)
      names.add(e.fileName)
      zip.readEntry()
    })
    zip.readEntry()
  }))
}
