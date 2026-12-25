import { writeFile } from 'node:fs/promises'
import { legacyTemplates } from '../src/platform/legacy-template-catalog'
import { newTemplates } from '../src/platform/new-templates/registry'
const entries = [...legacyTemplates, ...newTemplates]
const rows = entries.map((t, i) => `| ${String(i + 1).padStart(3, '0')} | ${t.key} | ${t.name} | ${'industry' in t ? t.industry : 'legacy'} | 待审核 | 需核对匿名演示、移动端、客户数据替换及素材授权 |`)
const report = `# 模板代码注册盘点

来源为本地代码注册表，共 ${entries.length} 条。编号为建议值，尚未写入数据库。数据库记录、浏览器表现和素材许可需另行核验。默认不公开。

| 建议编号 | key | 名称 | 行业 | 状态 | 待核 |
|---|---|---|---|---|---|
${rows.join('\n')}

重复 key 数量 ${entries.length - new Set(entries.map(t => t.key)).size}。
`
await writeFile('docs/evidence/customer-v1/step-01/registry-audit.md', report)
