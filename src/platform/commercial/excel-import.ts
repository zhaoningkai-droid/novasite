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
  companyInfo: Array<{ label: string; value: string }>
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
  const companyInfo: Array<{ label: string; value: string }> = []
  const normalize = (value: unknown) => cellText(value).replace(/\s+/g, '').toLocaleLowerCase()
  const findColumn = (headers: string[], patterns: RegExp[]) =>
    headers.findIndex((header) => patterns.some((pattern) => pattern.test(header)))

  const productSheet = sheets.find((sheet) => sheet.sheet.includes('产品'))
  if (productSheet) {
    const headerIndex = productSheet.data.findIndex((row) => {
      const headers = row.map(normalize)
      return findColumn(headers, [/具体产品名称/, /^产品名称$/, /产品名称/]) >= 0 &&
        findColumn(headers, [/产品分类/, /产品大类/]) >= 0
    })
    if (headerIndex >= 0) {
      const headerCells = productSheet.data[headerIndex]
      const headers = headerCells.map(normalize)
      const columns = {
        category: findColumn(headers, [/产品分类/, /产品大类/]),
        title: findColumn(headers, [/具体产品名称/, /^产品名称$/, /产品名称/]),
        model: findColumn(headers, [/产品型号/, /^型号$/, /型号/]),
        summary: findColumn(headers, [/一句话简介/, /产品简介/, /简要描述/]),
        detail: findColumn(headers, [/详细描述/, /产品描述/]),
        scenario: findColumn(headers, [/使用场景/, /应用场景/]),
      }
      for (let i = headerIndex + 1; i < productSheet.data.length; i++) {
        const row = productSheet.data[i] || []
        if (row.some((cell) => /^(示例|example)(行)?$/i.test(cellText(cell)))) continue
        const title = cellText(row[columns.title])
        if (!title || /示例|填写|产品名称/.test(title)) continue
        if (products.length >= 100) {
          warnings.push('产品数量超过单次上限 100 条，超出部分未读取')
          break
        }
        const excluded = new Set(Object.values(columns).filter((value) => value >= 0))
        const otherFacts = headerCells
          .map((label, index) => ({ label: cellText(label), value: cellText(row[index]), index }))
          .filter((item) => item.label && item.value && !excluded.has(item.index))
        products.push({
          category: columns.category >= 0 ? cellText(row[columns.category]).slice(0, 120) || '待确认分类' : '待确认分类',
          title: title.slice(0, 200),
          model: columns.model >= 0 ? cellText(row[columns.model]).slice(0, 100) : '',
          summary: columns.summary >= 0 ? cellText(row[columns.summary]).slice(0, 500) : '',
          description: [
            columns.detail >= 0 ? cellText(row[columns.detail]) : '',
            columns.scenario >= 0 && cellText(row[columns.scenario]) ? '应用场景：' + cellText(row[columns.scenario]) : '',
            ...otherFacts.map((item) => item.label + '：' + item.value),
          ].filter(Boolean).join('\n'),
          scenario: columns.scenario >= 0 ? cellText(row[columns.scenario]).slice(0, 300) : '',
        })
      }
    }
  }
  if (!products.length) warnings.push('没有识别到有效产品行。请确认产品名称、分类列和示例行位置。')

  const faqSheet = sheets.find((sheet) => sheet.sheet.includes('常见问题') || sheet.sheet.includes('FAQ'))
  if (faqSheet) {
    const headerIndex = faqSheet.data.findIndex((row) => {
      const headers = row.map(normalize)
      return findColumn(headers, [/^问题$/, /常见问题/, /客户问题/]) >= 0 &&
        findColumn(headers, [/^回答$/, /标准回答/, /解答/]) >= 0
    })
    if (headerIndex >= 0) {
      const headers = faqSheet.data[headerIndex].map(normalize)
      const questionIndex = findColumn(headers, [/^问题$/, /常见问题/, /客户问题/])
      const answerIndex = findColumn(headers, [/^回答$/, /标准回答/, /解答/])
      for (let i = headerIndex + 1; i < faqSheet.data.length; i++) {
        const row = faqSheet.data[i] || []
        const question = cellText(row[questionIndex])
        const answer = cellText(row[answerIndex])
        if (!question || !answer || /^(例|示例|填写)/.test(question)) continue
        if (faqs.length >= 50) {
          warnings.push('FAQ 数量超过单次上限 50 条，超出部分未读取')
          break
        }
        faqs.push({ question: question.slice(0, 300), answer: answer.slice(0, 4000) })
      }
    }
  }

  const companySheet = sheets.find((sheet) => sheet.sheet.includes('企业基本信息'))
  if (companySheet) {
    const headerIndex = companySheet.data.findIndex((row) => {
      const headers = row.map(normalize)
      return findColumn(headers, [/具体收集项/, /收集项目/]) >= 0 &&
        findColumn(headers, [/请填写内容/, /收集内容/]) >= 0
    })
    if (headerIndex >= 0) {
      const headers = companySheet.data[headerIndex].map(normalize)
      const labelIndex = findColumn(headers, [/具体收集项/, /收集项目/])
      const valueIndex = findColumn(headers, [/请填写内容/, /收集内容/])
      for (let i = headerIndex + 1; i < companySheet.data.length; i++) {
        const row = companySheet.data[i] || []
        const label = cellText(row[labelIndex])
        const value = cellText(row[valueIndex])
        if (label && value && !/填写|示例|请在此/.test(value))
          companyInfo.push({ label: label.slice(0, 200), value: value.slice(0, 4000) })
      }
    }
  }
  return { products, faqs, companyInfo, warnings }
}
