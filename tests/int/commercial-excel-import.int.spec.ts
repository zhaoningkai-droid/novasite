import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { parseClientWorkbook, safeImportSlug, textToLexical } from '@/platform/commercial/excel-import'

describe('commercial excel workbook import parser', () => {
  it('parses the official NovaSite collection workbook template and skips example rows', async () => {
    const path = '/Users/yunduo/Documents/ChatGPT/网站类/NovaSite客户商业版V1.0开发文档/NovaSite客户建站资料收集表.xlsx'
    const buffer = await readFile(path)
    const parsed = await parseClientWorkbook(buffer)
    expect(parsed.products).toEqual([])
    expect(parsed.faqs).toEqual([])
    expect(parsed.companyInfo).toEqual([])
    expect(parsed.warnings).toContain('没有识别到有效产品行。请确认产品名称、分类列和示例行位置。')
  })

  it('builds safe slugs and lexical rich text blocks', () => {
    expect(safeImportSlug('仿古青砖雕花 DX-01', 'prod')).toMatch(/^dx-01-[0-9a-f]{6}$/)
    expect(safeImportSlug('纯中文产品', 'prod')).toMatch(/^prod-[0-9a-f]{6}$/)
    const lexical = textToLexical('Line one\n\nLine two')
    expect(lexical.root.children).toHaveLength(2)
    expect(lexical.root.children[0].children[0].text).toBe('Line one')
  })
})
