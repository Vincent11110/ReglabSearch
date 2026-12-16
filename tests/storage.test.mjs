import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {data,keys,repo,verify,init,exactPath,marker} from '../tools/storage.mjs'

test('Alleen expliciete testlocaties buiten de repo',()=>{
  assert.equal(exactPath(data,data),data)
  assert.equal(exactPath(keys,keys),keys)
  for(const p of ['',undefined,repo,keys,path.dirname(repo),path.join(repo,'uploads'),data+'/../',data+'-andere']){
    assert.throws(()=>exactPath(p,data))
  }
  assert.throws(init)
  assert.equal(verify().length,32)
})
test('Een koppeling in de fictieve werkruimte wordt geweigerd',()=>{
  verify()
  const work=fs.mkdtempSync(path.join(data,'werk','l0-'))
  const link=path.join(work,'test')
  try {
    fs.symlinkSync(path.join(data,'herstel'),link,'junction')
    assert.throws(()=>marker(link),/Onveilige/)
    assert.throws(()=>marker(work))
  } finally {
    if(fs.lstatSync(link,{throwIfNoEntry:false})?.isSymbolicLink())fs.unlinkSync(link)
    fs.rmdirSync(work)
  }
})
