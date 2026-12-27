import mammoth from 'mammoth'
import { parseClientWorkbook } from '@/platform/commercial/excel-import'

const MAX_EXTRACTED_CHARS = 60_000

/** 从客户上传的 .xlsx / .docx / .txt / .md / .csv 文件中抽取纯文本供 AI 解析。 */
export async function extractDocumentText(filename: string, buffer: Buffer): Promise<{
  text: string
  warnings: string[]
}> {
  const lower = filename.toLowerCase()
  const warnings: string[] = []

  if (lower.endsWith('.xlsx')) {
    const parsed = await parseClientWorkbook(buffer)
    warnings.push(...parsed.warnings)
    const lines: string[] = [`【Excel 建站收集表：${filename}】`]
    if (parsed.products.length) {
      lines.push(`共识别产品 ${parsed.products.length} 项：`)
      parsed.products.forEach((p, idx) => {
        lines.push(
          `${idx + 1}. 产品名：${p.title} | 分类：${p.category} | 摘要：${p.summary || ''} | 关键词：${p.keywords || ''} | 详情：${p.description || ''}`,
        )
        if (p.specs.length) {
          lines.push(
            '   参数：' + p.specs.map((s) => `${s.label}:${s.value}`).join('；'),
          )
        }
      })
    }
    if (parsed.faqs.length) {
      lines.push(`共识别常见问题 ${parsed.faqs.length} 条：`)
      parsed.faqs.forEach((f, idx) => {
        lines.push(`${idx + 1}. Q: ${f.question} / A: ${f.answer}`)
      })
    }
    return { text: lines.join('\n').slice(0, MAX_EXTRACTED_CHARS), warnings }
  }

  if (lower.endsWith('.docx')) {
    const result = await mammoth.extractRawText({ buffer })
    if (result.messages.length) {
      warnings.push(...result.messages.map((m) => m.message).slice(0, 3))
    }
    const cleaned = (result.value || '').replace(/\n{3,}/g, '\n\n').trim()
    return {
      text: `【Word 文档：${filename}】\n${cleaned}`.slice(0, MAX_EXTRACTED_CHARS),
      warnings,
    }
  }

  if (/\.(txt|md|csv|json)$/.test(lower)) {
    const decoded = buffer.toString('utf8').replace(/\r\n/g, '\n').trim()
    return {
      text: `【文本文件：${filename}】\n${decoded}`.slice(0, MAX_EXTRACTED_CHARS),
      warnings,
    }
  }

  throw new Error('暂仅支持 .xlsx、.docx、.txt、.md、.csv 文档格式')
}
