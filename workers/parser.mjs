import yauzl from 'yauzl'
import {crc32} from 'node:zlib'
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs'
import {digest} from './fixture.mjs'

const types={pdf:'application/pdf',png:'image/png',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}
export function unpack(bytes,expected){
  return new Promise((resolve,reject)=>{
    if(bytes.length>8000000)return reject(Error('size'))
    yauzl.fromBuffer(bytes,{lazyEntries:true,strictFileNames:true},(error,zip)=>{
      if(error)return reject(error)
      const files=[],seen=new Set()
      let size=0
      zip.on('error',reject)
      zip.on('end',()=>files.length===Object.keys(expected).length?resolve(files):reject(Error('incomplete')))
      zip.on('entry',e=>{
        const name=e.fileName,lower=name.toLowerCase(),ext=lower.split('.').pop()
        size+=e.uncompressedSize
        if(seen.size>=20||seen.has(lower)||/[/\\:]/.test(name)||name.includes('..')||
           e.isEncrypted()||size>16000000||e.uncompressedSize>100*Math.max(1,e.compressedSize)||
           !Object.hasOwn(expected,name)||!Object.hasOwn(types,ext))return reject(Error('zip'))
        seen.add(lower)
        zip.openReadStream(e,(err,stream)=>{
          if(err)return reject(err)
          const chunks=[]
          stream.on('error',reject)
          stream.on('data',chunk=>chunks.push(chunk))
          stream.on('end',()=>{
            const data=Buffer.concat(chunks)
            // L2 accepteert uitsluitend byte-identieke documenten uit de eigen generator.
            const magic={pdf:'255044462d',png:'89504e470d0a1a0a',docx:'504b0304'}[ext]
            if(crc32(data)!==e.crc32||!data.subarray(0,8).toString('hex').startsWith(magic)||
              digest(data)!==digest(expected[name]))return reject(Error('integrity'))
            files.push({name,data,type:types[ext]})
            zip.readEntry()
          })
        })
      })
      zip.readEntry()
    })
  })
}
async function labels(bytes){
  const task=getDocument({data:Uint8Array.from(bytes),useSystemFonts:true,isEvalSupported:false})
  const pdf=await task.promise
  const lines=[]
  try{
    for(let i=1;i<=pdf.numPages;i++){
      const items=(await (await pdf.getPage(i)).getTextContent()).items
      const rows=new Map()
      for(const item of items.filter(x=>x.str?.trim()).sort((a,b)=>a.transform[4]-b.transform[4])){
        const y=Math.round(item.transform[5]),col=item.transform[4]<250?0:1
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
  for(const [label,value] of lines){
    if(label==='Dossierinformatie')block=dossier
    if(['Cliëntinformatie','Wederpartij','Overig'].includes(label)){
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
  const candidates=files.filter(f=>f.type==='application/pdf'&&!/^\d+_/.test(f.name))
  if(candidates.length!==1)return {reason:'report'}
  const dossier=fields(await labels(candidates[0].data))
  if(!dossier||!dossier.rlm)return {reason:'report'}
  if(zipName!==dossier.rlm+'.zip')return {reason:'mismatch'}
  return {dossier,report:candidates[0].name}
}
