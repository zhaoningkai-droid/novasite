import { getPayload } from 'payload'
import config from '@payload-config'
import { buildZipBuffer } from './source-export'

export async function exportDeployBundleZip(tenantId: number): Promise<{ filename: string; buffer: Buffer }> {
  const payload = await getPayload({ config })
  const tenant = await payload.findByID({ collection: 'tenants', id: tenantId, depth: 1, overrideAccess: true })
  if (!tenant) throw new Error('未找到指定客户公司')

  const [products, categories, cases, news, posts, faqs, nav] = await Promise.all([
    payload.find({ collection: 'products', where: { tenant: { equals: tenantId } }, locale: 'all', limit: 500, depth: 1, overrideAccess: true }),
    payload.find({ collection: 'product-categories', where: { tenant: { equals: tenantId } }, locale: 'all', limit: 200, depth: 0, overrideAccess: true }),
    payload.find({ collection: 'cases', where: { tenant: { equals: tenantId } }, locale: 'all', limit: 200, depth: 1, overrideAccess: true }),
    payload.find({ collection: 'news', where: { tenant: { equals: tenantId } }, locale: 'all', limit: 200, depth: 1, overrideAccess: true }),
    payload.find({ collection: 'posts', where: { tenant: { equals: tenantId } }, locale: 'all', limit: 200, depth: 1, overrideAccess: true }),
    payload.find({ collection: 'faqs', where: { tenant: { equals: tenantId } }, locale: 'all', limit: 200, depth: 0, overrideAccess: true }),
    payload.find({ collection: 'site-navigation', where: { tenant: { equals: tenantId } }, limit: 50, depth: 0, overrideAccess: true }),
  ])

  const exportPayload = {
    exportedAt: new Date().toISOString(),
    version: 'NovaSite-V1.5-Private-Bundle',
    tenant: {
      id: tenant.id,
      slug: tenant.slug,
      name: tenant.name,
      defaultLocale: tenant.defaultLocale,
      enabledLocales: tenant.enabledLocales,
      primaryDomain: tenant.primaryDomain,
      branding: tenant.branding,
      contact: tenant.contact,
      fixedPages: tenant.fixedPages,
    },
    collections: {
      productCategories: categories.docs,
      products: products.docs,
      cases: cases.docs,
      news: news.docs,
      posts: posts.docs,
      faqs: faqs.docs,
      siteNavigation: nav.docs,
    },
  }

  const domain = (tenant.primaryDomain || 'your-domain.com').replace(/^https?:\/\//i, '').replace(/\/.*$/, '')
  const slugSafe = String(tenant.slug || 'site').replace(/[^a-z0-9-_]/gi, '-')

  const envExample = [
    `# ${tenant.name} 独立私有化部署环境变量示例`,
    `PLATFORM_ROOT_DOMAIN=${domain}`,
    `PLATFORM_ADMIN_HOST=admin.${domain}`,
    `NEXT_PUBLIC_SERVER_URL=https://admin.${domain}`,
    `PLATFORM_DOMAINS_ENABLED=true`,
    `NOVASITE_COMMERCIAL_V1=true`,
    `DATABASE_URL=postgresql://novasite:REPLACE_WITH_STRONG_PASSWORD@postgres:5432/novasite`,
    `PAYLOAD_SECRET=REPLACE_WITH_64_HEX_RANDOM_SECRET`,
    `CRON_SECRET=REPLACE_WITH_64_HEX_RANDOM_SECRET`,
    `PREVIEW_SECRET=REPLACE_WITH_64_HEX_RANDOM_SECRET`,
    `MEDIA_ACCESS_CONTROL_ENABLED=true`,
    `MEDIA_PRIVATE_DIRECTORY=/srv/novasite-media`,
    `DEEPSEEK_API_KEY=OPTIONAL_FOR_AI_TRANSLATION_AND_GEO`,
    `DEEPSEEK_MODEL=deepseek-chat`,
    '',
  ].join('\n')

  const composeYml = `services:
  postgres:
    image: postgres:17-alpine
    environment:
      POSTGRES_USER: novasite
      POSTGRES_DB: novasite
      POSTGRES_PASSWORD: REPLACE_WITH_STRONG_PASSWORD
    volumes:
      - ./pgdata:/var/lib/postgresql/data
    restart: unless-stopped

  app:
    build: .
    env_file: .env
    depends_on: [postgres]
    volumes:
      - ./media:/srv/novasite-media
    ports:
      - "3000:3000"
    restart: unless-stopped

  caddy:
    image: caddy:2.11-alpine
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
    depends_on: [app]
    restart: unless-stopped

volumes:
  caddy_data:
`

  const caddyfile = `${domain}, admin.${domain} {
  reverse_proxy app:3000
}
`

  const readme = `# ${tenant.name} — 独立网站 + 管理后台私有化部署包

本压缩包专为您的企业（\`${tenant.slug}\`）生成，包含完整业务数据（多语言产品、分类、案例、新闻、博客、FAQ、导航与品牌配置）以及独立服务器部署套件。部署后即可在您自己的服务器上运行完整网站与独立管理后台，零外部依赖、零平台续费。

## 包含文件
- \`data/tenant-export.json\`：贵司全部多语言网站内容与结构化数据
- \`deploy/docker-compose.yml\`：PostgreSQL 17 + NovaSite 应用 + Caddy 自动 HTTPS 编排文件
- \`deploy/Caddyfile\`：自动签发 Let's Encrypt SSL 证书配置
- \`deploy/.env.example\`：环境变量模板

## 快速部署步骤（Ubuntu 24.04 + Docker）
1. 准备一台安装有 Docker 与 Docker Compose 的 Linux 服务器，将域名 \`${domain}\` 与 \`admin.${domain}\` 解析到服务器公网 IP。
2. 从开源仓库获取 NovaSite 运行代码：
   \`\`\`bash
   git clone https://github.com/zhaoningkai-droid/novasite.git novasite-app
   cd novasite-app
   \`\`\`
3. 将本压缩包中 \`deploy/\` 下的文件复制到 \`novasite-app/\`，复制 \`.env.example\` 为 \`.env\` 并填入随机密钥与数据库密码。
4. 启动数据库并执行迁移后启动全栈：
   \`\`\`bash
   docker compose up -d postgres
   docker compose run --rm app npx payload migrate
   docker compose up -d
   \`\`\`
5. 访问 \`https://admin.${domain}/login\` 登录您自己的独立管理后台，并在工作台内导入或维护产品与文章内容。
`

  const buffer = buildZipBuffer([
    { name: 'DEPLOY-README.md', content: readme },
    { name: 'data/tenant-export.json', content: JSON.stringify(exportPayload, null, 2) },
    { name: 'deploy/.env.example', content: envExample },
    { name: 'deploy/docker-compose.yml', content: composeYml },
    { name: 'deploy/Caddyfile', content: caddyfile },
  ])

  return {
    filename: `${slugSafe}-private-deploy-bundle.zip`,
    buffer,
  }
}
