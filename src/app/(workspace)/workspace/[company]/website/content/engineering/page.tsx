import { notFound } from 'next/navigation'
import {
  workspaceSettingsScope,
  settingsAdminRoles,
  revalidateWorkspaceSettings,
} from '@/platform/workspace-settings-api'
import { cover } from '@/platform/antique-tile/guide-cover'
import { SINO_TILE_SLUG, matrixPages } from '@/platform/antique-tile/content'
import { defaults, entries, validPatch } from '@/platform/antique-tile/edit-fields'
import { readEdits, saveEdits, type Patch } from '@/platform/antique-tile/edits'
import { ContentManagementTabs } from '@/platform/components/ContentManagementTabs/ContentManagementTabs'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import Editor from './Editor'
export default async function Engineering({
  params,
  searchParams,
}: {
  params: Promise<{ company: string }>
  searchParams: Promise<{ item?: string }>
}) {
  const { company } = await params
  if (company !== SINO_TILE_SLUG) notFound()
  const scope = await workspaceSettingsScope(company, settingsAdminRoles)
  if (scope.error) return <p>请使用站点管理员账号，并确认已选择当前公司。</p>
  const edits = await readEdits(scope.company.id)
  const item = (await searchParams).item || entries[0].slug
  const entry = entries.find((x) => x.slug === item)
  if (!entry) notFound()
  const saved = edits.get(item)
  async function publish(raw: Patch, revision: number) {
    'use server'
    const auth = await workspaceSettingsScope(SINO_TILE_SLUG, settingsAdminRoles)
    if (auth.error) return { error: '登录已失效、权限不足或工作公司已切换。' }
    const patch = validPatch(item, raw)
    if (!patch || !Number.isSafeInteger(revision) || revision < 0)
      return { error: '请检查必填字段、英文内容和合规表述。' }
    const updated = await saveEdits(
      (auth.payload.db as unknown as PostgresAdapter).pool,
      auth.company.id,
      auth.user.id,
      item,
      revision,
      patch,
    )
    if (!updated) return { error: '页面版本已变化或图片不可用，请核对公司图片并刷新。' }
    revalidateWorkspaceSettings(SINO_TILE_SLUG, 'content/engineering')
    return { revision: updated }
  }
  return (
    <section style={{ padding: 20 }}>
      <ContentManagementTabs active="engineering" companySlug={company} />
      <Editor
        key={item}
        entry={entry}
        entries={entries}
        original={defaults(item)}
        image={saved?.image}
        fallback={
          matrixPages.find((p) => p.slug === item)?.image ||
          `/sites/sinotile/products/${cover[item]}.webp`
        }
        initial={saved?.patch || {}}
        revision={saved?.revision || 0}
        publish={publish}
      />
    </section>
  )
}
