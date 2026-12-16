import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture} from '../workers/fixture.mjs'
import {parse,unpack} from '../workers/parser.mjs'
import {zipSync} from 'fflate'
const {files}=await fixture('00201')
const main='oprichting_lindehaven.pdf',zip='RLM202600201.zip'
const pack=data=>unpack(Buffer.from(zipSync(data)))
test('Geen, leeg en dubbel hoofdrapport blijven buiten publicatie',async()=>{
  for(const sample of [{'1_test.pdf':files[main]},{[main]:new Uint8Array()},{...files,'extra.pdf':files[main]}])
    assert.equal((await parse(await pack(sample),zip)).reason,'report')
})
test('Lege bijlage blijft gekoppeld, gelijke inhoud onder twee namen blijft behouden',async()=>{
  const data=await pack({...files,'4_leeg.pdf':new Uint8Array(),'5_kopie.pdf':files['1_uittreksel.pdf']})
  const {dossier}=await parse(data,zip)
  assert.equal(data.length,6)
  assert.equal(data.filter(x=>x.unreadable).length,1)
  assert.equal(dossier.office,'00201')
  assert.equal(dossier.parties[0].name,'Zéphyr Voorbeeld B.V.')
  assert.equal(dossier.parties[1].role,'Wederpartij')
})
test('Onveilige ZIP-paden, type, aantal, expansie, dubbele namen en nep-DOCX',async()=>{
  for(const name of ['../test.pdf','/test.pdf','x/test.pdf','y.exe','C:test.pdf','OPRICHTING_LINDEHAVEN.PDF'])
    await assert.rejects(pack({...files,[name]:files[main]}))
  await assert.rejects(pack({...files,'4_image.png':files[main]}))
  await assert.rejects(pack(Object.fromEntries(Array.from({length:101},(_,i)=>[i+'_a.pdf',files[main]]))))
  await assert.rejects(pack({'test.pdf':new Uint8Array(500000)}))
  assert.equal((await parse(await pack({...files,'2_bevindingen.docx':zipSync({'other.txt':new Uint8Array()})}),zip)).reason,'attachment')
})
