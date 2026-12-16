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
      const page=await pdf.getPage(i),pageWidth=page.view[2]
      const items=(await page.getTextContent()).items
      const rows=new Map()
      for(const item of items.filter(x=>x.str?.trim()).sort((a,b)=>a.transform[4]-b.transform[4])){
        const y=Math.round(item.transform[5]),col=item.transform[4]<pageWidth*.42?0:1
        const row=rows.get(y)||['','']
        row[col]=(row[col]+' '+item.str).trim()
        rows.set(y,row)
      }
      for(const [,row] of [...rows].sort(([a],[b])=>b-a))lines.push(row)
    }
  }finally{await task.destroy()}
  return lines
}
export function fields(lines){
  const dossier={},parties=[]
  let block,pending
  const headers=new Set(lines.map(([k])=>k))
  if(!['Dossierinformatie','Beoordeling','Audit trail'].every(k=>headers.has(k)))return null
  for(let [label,value] of lines){
    if(['Naam','Naam persoon','Volledige naam'].includes(label))label='Naam vennootschap'
    if(label==='Dossierinformatie')block=dossier
    if(['Cliëntinformatie','Wederpartij','Overig','Cliënt'].includes(label)&&!(label==='Cliëntinformatie'&&block?.role&&!block['Naam vennootschap'])){
      block={role:label==='Cliëntinformatie'?'Cliënt':label}
      parties.push(block)
    }
    if(['Toegevoegde partijen','Beoordeling','Audit trail'].includes(label))block=null
    if(!block)continue
    if(['RegLab nummer','Cliëntnummer','Projectnaam','Dossiernummer','Dossier aangemaakt op','Naam vennootschap'].includes(label))pending=label
    if(pending&&value){
      if(Object.hasOwn(block,pending))return null
      block[pending]=['N.A.','Niet ingevuld'].includes(value)?null:value
      pending=null
    }
  }
  const raw=dossier['Dossier aangemaakt op']
  const opened=raw?raw.split(' ').reverse().join('-'):null
  if(opened&&(!/^\d{4}-\d{2}-\d{2}$/.test(opened)||!Number.isFinite(Date.parse(opened))||new Date(opened).toISOString().slice(0,10)!==opened))return null
  if(!dossier.Projectnaam||!parties.length||parties.some(p=>!p['Naam vennootschap']))return null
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
