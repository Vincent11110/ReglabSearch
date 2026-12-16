import { PDFDocument, rgb } from 'pdf-lib'
import { zipSync, strToU8 } from 'fflate'
import { createHash } from 'node:crypto'

export const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
const stamp=new Date('2026-01-01T00:00:00Z')
async function pdf(title, groups){
  const pdf=await PDFDocument.create()
  pdf.setCreationDate(stamp)
  pdf.setModificationDate(stamp)
  for(const rows of groups){
    const p=pdf.addPage([584,810])
    const draw=(text,x,y,size=13,color=rgb(.13,.21,.26))=>p.drawText(text,{x,y,size,color})
    draw('REGLAB    /    FICTIEVE TEST',42,755,12,rgb(0,.45,.6))
    draw(title,42,704,26)
    let y=658
    for(const [label,value] of rows){
      if(label)draw(label,42,y,14,value?rgb(.28,.35,.4):rgb(0,.45,.6))
      if(value)draw(value,276,y,14)
      y-=32
    }
    draw('Synthetisch voorbeeld     /     '+pdf.getPageCount(),42,40,11)
  }
  return new Uint8Array(await pdf.save())
}
export async function fixture(number='00123'){
  const sample=number!=='00123'
  const report=await pdf(sample?'Proefproject '+number:'Oprichting Lindehaven',[
    [['Dossierinformatie'],['RegLab nummer',sample?'RLM2026'+number:'RLM2026000123'],['Dossiernummer',number],
    ['Dossier aangemaakt op','18 11 2026'],['Projectnaam']],
    [[null,sample?'Proefproject '+number:'Oprichting Lindehaven'],['Cliëntinformatie'],['Naam vennootschap',sample?'Zéphyr Voorbeeld B.V.':'Jansen Proef B.V.'],
    ['RegLab nummer','RLC2026000007'],['Cliëntnummer',sample?number:'00007'],['Toegevoegde partijen'],
    ['Wederpartij'],['Naam vennootschap',sample?'Fictieve Haven '+number:'Lindehaven Test B.V.'],['RegLab nummer','RLC2026000019'],
    ['Cliëntnummer',sample?number:'00019'],['Beoordeling'],['Audit trail']]])
  const attachment=await pdf('Bijlage',[[['Uittreksel'],['Voorbeeld zonder echte gegevens']]])
  const docx=zipSync({
    '[Content_Types].xml':strToU8('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    '_rels/.rels':strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
    'word/document.xml':strToU8('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Fictieve bijlage met afwijkende naam</w:t></w:r></w:p></w:body></w:document>')
  },{mtime:stamp})
  const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
  const files={'oprichting_lindehaven.pdf':report,'1_uittreksel.pdf':attachment,'2_bevindingen.docx':docx,'3_test.png':image}
  return {bytes:Buffer.from(zipSync(files,{mtime:stamp})),files}
}
