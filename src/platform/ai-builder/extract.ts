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
          `${idx + 1}. 产品名：${p.title} | 分类：${p.category} | 型号：${p.model || ''} | 摘要：${p.summary || ''} | 场景：${p.scenario || ''} | 详情：${p.description || ''}`,
        )
      })
    }
    if (parsed.companyInfo.length) {
      lines.push('企业基本信息（以下为客户填写内容，请核对后使用）：')
      for (const item of parsed.companyInfo) lines.push(item.label + '：' + item.value)
    }
    if (parsed.faqs.length) {
      lines.push('共识别常见问题 ' + parsed.faqs.length + ' 条（仅包含客户填写的问答）：')
      parsed.faqs.forEach((f, idx) => {
        lines.push(`${idx + 1}. Q: ${f.question} / A: ${f.answer}`)
      })
    }
    const text = lines.join('\n')
    if (text.length > MAX_EXTRACTED_CHARS)
      throw new Error(`Excel 产品资料共 ${text.length} 字符，超过单文件 ${MAX_EXTRACTED_CHARS} 字符上限。请按产品分成多个表格批次，避免末尾产品资料被截断。`)
    return { text, warnings }
  }

  if (lower.endsWith('.docx')) {
    const result = await mammoth.extractRawText({ buffer })
    if (result.messages.length) {
      warnings.push(...result.messages.map((m) => m.message).slice(0, 3))
    }
    const cleaned = (result.value || '').replace(/\n{3,}/g, '\n\n').trim()
    return {
      text: limitExtractedText(`【Word 文档：${filename}】\n${cleaned}`, filename, warnings),
      warnings,
    }
  }

  if (/\.(txt|md|csv|json)$/.test(lower)) {
    const decoded = buffer.toString('utf8').replace(/\r\n/g, '\n').trim()
    return {
      text: limitExtractedText(`【文本文件：${filename}】\n${decoded}`, filename, warnings),
      warnings,
    }
  }

  throw new Error('暂仅支持 .xlsx、.docx、.txt、.md、.csv 文档格式')
}

function limitExtractedText(text: string, filename: string, warnings: string[]): string {
  if (text.length <= MAX_EXTRACTED_CHARS) return text
  warnings.push(`${filename} 超过 ${MAX_EXTRACTED_CHARS} 字符，已截取前段内容；请拆分文件后重新上传以免遗漏后续资料。`)
  return text.slice(0, MAX_EXTRACTED_CHARS)
}
