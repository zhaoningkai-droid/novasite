import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, rm, access } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { prepareStandalone } from '../scripts/build-standalone.mjs'

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'novasite-standalone-test-'))
  t.after(() => rm(root, {recursive:true,force:true}))
  const dist = path.join(root,'.next-test')
  const standalone = path.join(dist,'standalone')
  await mkdir(path.join(standalone,'.next-test','server'),{recursive:true})
  return {dist,standalone}
}

test('removes framework-copied environment files and keeps runtime output', async t => {
  const {dist,standalone} = await fixture(t)
  await writeFile(path.join(standalone,'.env'),'secret')
  await writeFile(path.join(standalone,'.env.production'),'secret')
  await writeFile(path.join(standalone,'.next-test','server','app.js'),'runtime')
  await prepareStandalone(dist)
  await assert.rejects(access(path.join(standalone,'.env')))
  await assert.rejects(access(path.join(standalone,'.env.production')))
  assert.equal(await readFile(path.join(standalone,'.next-test','server','app.js'),'utf8'),'runtime')
})

test('rejects private data and old builds anywhere in output', async t => {
  const {dist,standalone} = await fixture(t)
  const privateDir = path.join(standalone,'.next-test','server','.private')
  await mkdir(privateDir)
  await assert.rejects(prepareStandalone(dist),/Private or stale build data/)
  await rm(privateDir,{recursive:true})
  const key = path.join(standalone,'service.key')
  await writeFile(key,'secret')
  await assert.rejects(prepareStandalone(dist),/Private or stale build data/)
  await rm(key)
  await mkdir(path.join(standalone,'.next-old'))
  await assert.rejects(prepareStandalone(dist),/Private or stale build data/)
})
