import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {writeSocialHeartbeat,metaManualReady,channelsManualReady,douyinManualReady} from '../src/platform/social/worker-status'

const directory=await mkdtemp(path.join(tmpdir(),'novasite-readiness-test-'))
process.env.SOCIAL_WORKER_STATE_DIRECTORY=directory
process.env.SOCIAL_META_ALLOW_PUBLISH='true'
process.env.SOCIAL_CHANNELS_PUBLISH_ENABLED='true'
process.env.SOCIAL_DOUYIN_PUBLISH_ENABLED='true'
process.env.SOCIAL_SAU_ALLOW_PUBLISH='true'
try {
  assert.equal(await metaManualReady(),false)
  for (const mode of ['approved','scheduled','manual'] as const) {
    await writeSocialHeartbeat('test',mode)
    assert.equal(await metaManualReady(),mode!=='approved')
    assert.equal(await channelsManualReady(),mode!=='approved')
    assert.equal(await douyinManualReady(),mode==='manual')
  }
  await writeSocialHeartbeat('test','scheduled')
  process.env.SOCIAL_META_ALLOW_PUBLISH='false'
  process.env.SOCIAL_SAU_ALLOW_PUBLISH='false'
  assert.equal(await metaManualReady(),false)
  assert.equal(await channelsManualReady(),false)
  console.log('PASS worker modes and independent platform switches')
} finally {await rm(directory,{recursive:true,force:true})}
