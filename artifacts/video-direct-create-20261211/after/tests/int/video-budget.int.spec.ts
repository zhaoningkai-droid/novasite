// Scenarios: screenshot's cumulative-cost rejection; Dexin unlimited; all other companies capped at 3.
import { describe, expect, it, vi } from 'vitest'
import { videoCompanyBudgetCny, videoBudgetLabel } from '../../src/platform/video/budget-policy'
import { createVideoTenantStore } from '../../src/platform/video/store'

function fixture(slug: string) {
  const row = { id: 'test-project', tenant_id: 36, max_budget_cny: 2,
    created_at: new Date().toISOString(), updated_at: new Date().toISOString(), status: 'failed' }
  const query = vi.fn(async (sql: string, values?: unknown[]) => {
    if (sql.includes('SELECT slug FROM public.tenants')) return { rows: [{ slug }] }
    if (sql.includes('SELECT * FROM platform_video.tenant_settings')) return { rows: [] }
    if (sql.includes('INSERT INTO platform_video.projects')) return { rows: [{ ...row, max_budget_cny: values?.[9] }] }
    if (sql.includes('UPDATE platform_video.projects SET') && sql.includes('queued_action')) return { rows: [{ ...row, max_budget_cny: values?.[5] }] }
    return { rows: [row] }
  })
  return { query, store: createVideoTenantStore({ query } as never, 36, 1) }
}

describe('company video budget enforcement', () => {
  it('uses the company slug, with a safe capped default', () => {
    expect(videoCompanyBudgetCny('dexin-gujian')).toBe(0)
    expect(videoCompanyBudgetCny('another-company')).toBe(3)
    expect(videoCompanyBudgetCny('')).toBe(3)
    expect(videoBudgetLabel(0)).toBe('不设费用上限')
    expect(videoBudgetLabel(3)).toBe('预算上限 ¥3.00')
  })
  it('direct production stores run mode without an intermediate storyboard approval gate', async () => {
    const { store, query } = fixture('dexin-gujian')
    await store.createProject({ topicPrompt: '产品展示', initialAction: 'run',
      requireStoryboardReview: false, requireFinalReview: true,
      creativeBrief: { approvedCopy: { fullText: '我编辑后的文案。', paragraphs: ['我编辑后的文案。'] } } })
    const insert = query.mock.calls.find(([sql]) => sql.includes('INSERT INTO platform_video.projects'))!
    expect(insert[1]?.[8]).toBe('run')
    expect(insert[1]?.[11]).toBe(false)
    expect(insert[1]?.[12]).toBe(true)
    expect(JSON.parse(String(insert[1]?.[13])).approvedCopy.fullText).toBe('我编辑后的文案。')
  })
  for (const [slug, budget] of [['dexin-gujian', 0], ['other-company', 3]] as const) {
    it(`${slug}: settings, old tasks and newly created tasks all use company policy`, async () => {
      const { store, query } = fixture(slug)
      expect((await store.getSettings()).defaultMaxBudgetCny).toBe(budget)
      expect((await store.getProject('test-project'))?.maxBudgetCny).toBe(budget)
      expect((await store.listProjects())[0].maxBudgetCny).toBe(budget)
      expect((await store.createProject({ topicPrompt: '影壁方案', maxBudgetCny: 999 })).maxBudgetCny).toBe(budget)
      const insert = query.mock.calls.find(([sql]) => sql.includes('INSERT INTO platform_video.projects'))
      expect(insert?.[1]?.[9]).toBe(budget)
    })
    it(`${slug}: resuming an old 2-yuan task ignores a caller-supplied unlimited or inflated budget`, async () => {
      const { store, query } = fixture(slug)
      const project = await store.enqueueAction('test-project', 'run', { maxBudgetCny: 999 })
      expect(project.maxBudgetCny).toBe(budget)
      const update = query.mock.calls.find(([sql]) => sql.includes('queued_action'))
      expect(update?.[1]?.[5]).toBe(budget)
    })
  }
})
