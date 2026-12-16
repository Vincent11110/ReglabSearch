import {zipSync} from 'fflate'
import {unpack,parse} from '../workers/parser.mjs'
import {fixture} from '../workers/fixture.mjs'
import {performance} from 'node:perf_hooks'
import {writeFileSync} from 'node:fs'
const example=(await fixture()).files
const title='Proefproject '
function report(i){
  const n=String(i).padStart(6,'0')
  const rows=[['Dossierinformatie'],['RegLab nummer','RLM2099'+n],['Dossiernummer',n],['Projectnaam',title+n],['Dossier aangemaakt op','03 02 2026'],['Cliëntinformatie'],['Naam vennootschap','Jansen '+n],['RegLab nummer','RLC2099'+n],['Cliëntnummer',n],['Beoordeling'],['Audit trail']]
  let stream=''
  rows.forEach((row,k)=>row.forEach((t,c)=>stream+='BT /F 11 Tf '+(35+c*255)+' '+(700-k*27)+' Td ('+t+') Tj ET\n'))
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 1 /Kids [3 0 R] >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 820] /Contents 4 0 R /Resources << /Font << /F 5 0 R >> >> >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>']
  let doc='%PDF-1.4\n',xref='xref\n0 6\n0000000000 65535 f \n'
  objects.forEach((o,j)=>{xref+=String(doc.length).padStart(10,'0')+' 00000 n \n';doc+=(j+1)+' 0 obj\n'+o+'\nendobj\n'})
  return Buffer.from(doc+xref+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+doc.length+'\n%%EOF','latin1')
}
const start=performance.now(),cases=[]
let bytes=0,files=0
for(let i=1;i<=15020;i++){
  const n=String(i).padStart(6,'0')
  const data={...example,'oprichting_lindehaven.pdf':report(i)}
  if(i>15000)for(let x=4;x<20;x++)data[x+'_extra.pdf']=example['1_uittreksel.pdf']
  const zip=Buffer.from(zipSync(data,{level:0}))
  const items=await unpack(zip,data)
  const {dossier}=await parse(items,'RLM2099'+n+'.zip')
  if(!dossier||dossier.office!==n)throw Error('Parsercontrole '+n)
  bytes+=zip.length;files+=items.length
  if(i<=15000)cases.push(dossier)
  if([1,1000,15000,15020].includes(i)) console.log({i,files,bytes,seconds:(performance.now()-start)/1000,rss:process.memoryUsage().rss})
}
writeFileSync('/bench/cases.json',JSON.stringify(cases))
