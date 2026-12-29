import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { testCatalog } from './commercial-test-catalog.mts'

const base = process.env.COMMERCIAL_TEST_ORIGIN
const url = process.env.DATABASE_URL
if (base !== 'http://localhost:3199' || !url || new URL(url).hostname !== '127.0.0.1' ||
    new URL(url).port !== '63150' || new URL(url).pathname !== '/commercial_app')
  throw new Error('Only the isolated local commercial_app is allowed')
const db = new Pool({ connectionString: url })
async function post(path: string, data: unknown, cookie = '') {
  const response = await fetch(base + path, { method: 'POST', redirect: 'manual',
    headers: { origin: base!, cookie, 'content-type': 'application/json' }, body: JSON.stringify(data) })
  return { status: response.status, data: await response.json().catch(() => null) }
}
async function login(email: string, password: string) {
  const response = await fetch(base + '/api/login', { method: 'POST', redirect: 'manual',
    headers: { origin: base! }, body: new URLSearchParams({ email, password }) })
  return { location: response.headers.get('location'), cookie: response.headers.getSetCookie().map(v => v.split(';')[0]).join('; ') }
}
try {
  const admin = (await login('admin@example.test', 'local-test-password-123')).cookie
  assert.match(admin, /payload-token=/)
  const [templateId] = await testCatalog(base)
  const suffix = randomUUID().slice(0, 12)
  const email = 'account-' + suffix + '@example.test'
  const request = { action: 'provision', requestId: randomUUID(), name: 'Account audit',
    slug: 'account-audit-' + suffix, email, templateId, plan: 'basic', tier:'activity', dealFen: 49900, locales: ['zh'] }
  const created = await post('/api/platform/commercial', request, admin)
  assert.equal(created.status, 200)
  const replay = await post('/api/platform/commercial', request, admin)
  assert.equal(replay.status, 200)
  assert.equal(replay.data.tenantId, created.data.tenantId)
  assert.equal((await post('/api/platform/commercial', { ...request, requestId: randomUUID() }, admin)).status, 409)
  const tokenOf = (value: string) => new URL(value, base).searchParams.get('token')!
  const first = tokenOf(created.data.invitation.path)
  assert.equal(replay.data.invitation, undefined)
  const digest = createHash('sha256').update(first).digest('hex')
  assert.equal((await db.query("SELECT count(*)::int n FROM platform_commercial.invites WHERE token_digest=$1 AND revoked_at IS NULL",[digest])).rows[0].n,1)
  await db.query("UPDATE platform_commercial.invites SET expires_at=now()-interval '1 minute' WHERE token_digest=$1 AND tenant_id=$2",
    [digest, created.data.tenantId])
  assert.equal((await post('/api/account/activate', { token: first, password: 'audit-password-first' })).status, 410)
  const invite = () => post('/api/platform/commercial', { action: 'invite', tenantId: created.data.tenantId, email }, admin)
  const second = await invite()
  const third = await invite()
  assert.equal(second.status, 200)
  assert.equal(third.status, 200)
  assert.equal((await post('/api/account/activate', { token: tokenOf(second.data.path), password: 'audit-password-first' })).status, 410)
  assert.equal((await post('/api/account/activate', { token: tokenOf(third.data.path), password: 'audit-password-first' })).status, 200)
  assert.equal((await post('/api/account/activate', { token: tokenOf(third.data.path), password: 'audit-password-first' })).status, 410)
  const customer = await login(email, 'audit-password-first')
  assert.match(customer.cookie, /payload-token=/)
  assert.equal((await post('/api/account/password', { current: 'incorrect', password: 'audit-password-second' }, customer.cookie)).status, 403)
  assert.equal((await post('/api/account/password', { current: 'audit-password-first', password: 'audit-password-second' }, customer.cookie)).status, 200)
  const previousSession = await fetch(base + '/api/users/me', {headers:{cookie:customer.cookie}})
  assert.equal((await previousSession.json()).user, null, 'Previous password session must be revoked')
  assert.match((await login(email, 'audit-password-first')).location || '', /error=invalid/)
  const relogin = await login(email, 'audit-password-second')
  assert.match(relogin.cookie, /payload-token=/)
  const logout = await post('/api/users/logout', {}, relogin.cookie)
  assert.equal(logout.status, 200)
  const failedRequest = { ...request, requestId: randomUUID(), slug: 'recovery-audit-' + suffix }
  assert.equal((await post('/api/platform/commercial', failedRequest, admin)).status, 409)
  assert.equal((await post('/api/platform/commercial', failedRequest, admin)).status, 409)
  const saved = (await db.query('SELECT tenant_id FROM platform_commercial.provision WHERE request_id=$1', [failedRequest.requestId])).rows[0]
  assert.equal(saved, undefined, 'Known email conflict must not create a pending company')
  const count = await db.query('SELECT count(*)::int AS count FROM tenants WHERE slug=$1', [failedRequest.slug])
  assert.equal(count.rows[0].count, 0, 'Preflight rejects before any company is created')
  console.log('Local account lifecycle passed: replay, duplicate slug, expiry, resend, activation, password change, logout, old-session revocation and orphan prevention')
} finally { await db.end() }
