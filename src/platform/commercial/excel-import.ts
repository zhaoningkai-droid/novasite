import { createHash } from 'node:crypto'

export interface ImportedProductRow {
  category: string
  title: string
  model: string
  summary: string
  description: string
  scenario: string
}

export interface ImportedFaqRow {
  question: string
  answer: string
}

export interface ParsedClientWorkbook {
  products: ImportedProductRow[]
  faqs: ImportedFaqRow[]
  warnings: string[]
}

function cellText(value: unknown): string {
  if (value == null) return ''
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  return String(value).trim()
}

export function textToLexical(text: string) {
  const paragraphs = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  const children = (paragraphs.length ? paragraphs : ['']).map((line) => ({
    type: 'paragraph',
    version: 1,
    direction: 'ltr' as const,
    format: '' as const,
    indent: 0,
    children: [
      {
        type: 'text',
        version: 1,
        text: line,
        detail: 0,
        format: 0,
        mode: 'normal' as const,
        style: '',
      },
    ],
  }))
  return {
    root: {
      type: 'root',
      version: 1,
      direction: 'ltr' as const,
      format: '' as const,
      indent: 0,
      children,
    },
  }
}

export function safeImportSlug(input: string, prefix: string): string {
  const ascii = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36)
  const hash = createHash('sha1').update(input).digest('hex').slice(0, 6)
  return ascii ? `${ascii}-${hash}` : `${prefix}-${hash}`
}

export async function parseClientWorkbook(buffer: Buffer): Promise<ParsedClientWorkbook> {
  const { default: readExcel } = await import('read-excel-file/node')
  const sheets = await readExcel(buffer)
  const warnings: string[] = []
  const products: ImportedProductRow[] = []
  const faqs: ImportedFaqRow[] = []

  const productSheet = sheets.find((s) => s.sheet.includes('产品清单')) || sheets[2]
  if (productSheet) {
    for (let i = 1; i < productSheet.data.length; i++) {
      const row = productSheet.data[i] || []
      const seq = cellText(row[0])
      const category = cellText(row[1])
      const title = cellText(row[2])
      const model = cellText(row[3])
      const summary = cellText(row[4])
      const description = cellText(row[5])
      const scenario = cellText(row[6])

      if (seq.includes('示例') || (!title && !category)) continue
      if (!title) {
        warnings.push(`产品清单第 ${i + 1} 行缺少产品名称，已跳过`)
        continue
      }
      if (products.length >= 100) {
        warnings.push('产品数量超过单次上限 100 条，超出部分未读取')
        break
      }
      products.push({
        category: category || '默认分类',
        title: title.slice(0, 200),
        model: model.slice(0, 100),
        summary: summary.slice(0, 500),
        description: [description, scenario ? `适用场景：${scenario}` : ''].filter(Boolean).join('\n\n') || summary || title,
        scenario: scenario.slice(0, 300),
      })
    }
  } else {
    warnings.push('未找到“产品清单”工作表')
  }

  const faqSheet = sheets.find((s) => s.sheet.includes('FAQ') || s.sheet.includes('案例')) || sheets[3]
  if (faqSheet) {
    for (let i = 1; i < faqSheet.data.length; i++) {
      const row = faqSheet.data[i] || []
      const kind = cellText(row[0])
      const question = cellText(row[1])
      const answer = cellText(row[2])
      if (kind.includes('示例') || (!question && !answer)) continue
      if (!kind.toUpperCase().startsWith('FAQ')) continue
      if (!question || !answer) {
        warnings.push(`案例与FAQ第 ${i + 1} 行问答不完整，已跳过`)
        continue
      }
      if (faqs.length >= 50) {
        warnings.push('FAQ 数量超过单次上限 50 条，超出部分未读取')
        break
      }
      faqs.push({
        question: question.slice(0, 300),
        answer: answer.slice(0, 4000),
      })
    }
  }

  return { products, faqs, warnings }
}
