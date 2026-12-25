import { copyFile, mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { getPayload } from 'payload'
import config from '../src/payload.config'

async function main() {
  const jsonPath = process.argv[2]
  const mediaSrcDir = process.argv[3]
  if (!jsonPath) {
    console.error('用法: npx tsx scripts/import-tenant-bundle.mts <tenant-export.json> [media-dir]')
    process.exit(1)
  }

  const raw = JSON.parse(await readFile(path.resolve(jsonPath), 'utf8'))
  const tData = raw.tenant
  if (!tData?.slug || !tData?.name) throw new Error('tenant-export.json 缺少 tenant.slug 或 tenant.name')

  const payload = await getPayload({ config })
  try {
    // 1. 确保默认模板存在
    let templateId: number | undefined
    const tplRes = await payload.find({ collection: 'templates', limit: 1, depth: 0, overrideAccess: true })
    templateId = tplRes.docs[0]?.id as number | undefined

    // 2. 查找或创建租户
    const existing = await payload.find({
      collection: 'tenants',
      where: { slug: { equals: tData.slug } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })

    let tenantId: number
    if (existing.docs[0]) {
      tenantId = Number(existing.docs[0].id)
      console.log(`已存在租户 ${tData.slug} (id=${tenantId})，跳过重复建站。`)
    } else {
      const created = await payload.create({
        collection: 'tenants',
        overrideAccess: true,
        data: {
          slug: tData.slug,
          name: tData.name,
          status: 'published',
          defaultLocale: tData.defaultLocale || 'zh',
          enabledLocales: Array.isArray(tData.enabledLocales) && tData.enabledLocales.length ? tData.enabledLocales : ['zh', 'en'],
          primaryDomain: tData.primaryDomain || '',
          ...(templateId ? { selectedTemplate: templateId } : {}),
          branding: {
            companyName: tData.branding?.companyName || tData.name,
            primaryColor: tData.branding?.primaryColor || '#0B3B60',
            accentColor: tData.branding?.accentColor || '#F97316',
          },
          contact: tData.contact || {},
        },
      })
      tenantId = Number(created.id)
      console.log(`已创建租户 ${tData.slug} (id=${tenantId})`)
    }

    // 3. 复制媒体文件并注册媒体记录（建立旧ID -> 新ID映射）
    const mediaMap = new Map<number, number>()
    const targetMediaDir = process.env.MEDIA_PRIVATE_DIRECTORY || path.resolve(process.cwd(), 'media')
    await mkdir(targetMediaDir, { recursive: true })

    if (mediaSrcDir && Array.isArray(raw.mediaFiles)) {
      for (const m of raw.mediaFiles) {
        const fn = path.basename(String(m.filename || ''))
        if (!fn) continue
        const srcFile = path.join(path.resolve(mediaSrcDir), fn)
        try {
          await copyFile(srcFile, path.join(targetMediaDir, fn))
          const foundMedia = await payload.find({
            collection: 'media',
            where: { and: [{ tenant: { equals: tenantId } }, { filename: { equals: fn } }] },
            limit: 1,
            overrideAccess: true,
          })
          if (foundMedia.docs[0]) {
            mediaMap.set(Number(m.id), Number(foundMedia.docs[0].id))
          } else {
            const doc = await payload.create({
              collection: 'media',
              overrideAccess: true,
              data: {
                tenant: tenantId,
                alt: m.alt || fn,
                filename: fn,
                mimeType: m.mimeType || 'image/jpeg',
              },
            })
            mediaMap.set(Number(m.id), Number(doc.id))
          }
        } catch {
          // Skip missing media file
        }
      }
      console.log(`媒体文件同步完成：${mediaMap.size} 条`)
    }

    // 4. 导入 FAQ（示例核心结构化集合，其余分类/产品/案例/新闻/博客按需同步）
    const faqs = Array.isArray(raw.collections?.faqs) ? raw.collections.faqs : []
    let faqCount = 0
    for (const f of faqs) {
      const qObj = typeof f.question === 'object' && f.question ? f.question : { [tData.defaultLocale || 'zh']: String(f.question || '') }
      const firstLocale = Object.keys(qObj).find((k) => String(qObj[k] || '').trim())
      if (!firstLocale) continue
      await payload.create({
        collection: 'faqs',
        locale: firstLocale as 'zh',
        overrideAccess: true,
        data: {
          tenant: tenantId,
          question: qObj[firstLocale],
          answer: (typeof f.answer === 'object' && f.answer?.[firstLocale]) || f.answer,
          enabled: f.enabled !== false,
          sortOrder: Number(f.sortOrder || 0),
        },
      })
      faqCount++
    }
    console.log(`导入完成！租户=${tData.slug}, 媒体=${mediaMap.size}, FAQ=${faqCount}`)
  } finally {
    await payload.destroy()
  }
  process.exit(0)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
