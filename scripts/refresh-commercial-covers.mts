import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from '@playwright/test'
import { originalDemoPath } from '../src/platform/commercial/original-preview'

const TEMPLATE_KEYS = [
  'power-engineering-v1',
  'precision-light-v1',
  'executive-industrial-pro-v1',
  'atelier-industry-v1',
  'allynav-v1',
  'interior-575-v1',
  'power-705-v1',
  'autoparts-571-v1',
  'machinery-710-v1',
  'solar-test-655-v1',
  'plush-607-v1',
  'plush-712-v1',
  'trinasolar-energy-v1',
  'spec-supply-v1',
] as const

const BASE_URL = (process.env.BASE_URL || 'http://127.0.0.1:3100').replace(/\/$/, '')
const OUT_DIR = path.resolve(process.cwd(), 'docs/evidence/customer-v1/v1.5-covers')

async function main() {
  await mkdir(OUT_DIR, { recursive: true })
  const browser = await chromium.launch()
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const report: Array<{
    key: string
    url: string
    status: number | null
    desktopOverflow: boolean
    mobileOverflow: boolean
    consoleErrors: string[]
    coverFile: string
  }> = []

  try {
    for (let i = 0; i < TEMPLATE_KEYS.length; i++) {
      const key = TEMPLATE_KEYS[i]
      const demoPath = originalDemoPath(key, 'zh')
      if (!demoPath) throw new Error(`Missing demo path for ${key}`)
      const url = `${BASE_URL}${demoPath}`
      const page = await context.newPage()
      const consoleErrors: string[] = []
      page.on('pageerror', (err) => consoleErrors.push(err.message))

      await page.setViewportSize({ width: 1440, height: 1000 })
      const res = await page.goto(url, { waitUntil: 'networkidle', timeout: 30_000 }).catch(() => null)
      const status = res?.status() ?? null
      await page.waitForTimeout(400)

      const desktopOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
      )
      const code = String(i + 1).padStart(3, '0')
      const coverFile = `${code}-${key}.png`
      await page.screenshot({ path: path.join(OUT_DIR, coverFile), fullPage: false })

      await page.setViewportSize({ width: 390, height: 844 })
      await page.waitForTimeout(200)
      const mobileOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
      )

      report.push({ key, url, status, desktopOverflow, mobileOverflow, consoleErrors, coverFile })
      await page.close()
      console.log(`[${code}] ${key} -> HTTP ${status} | desktopOverflow=${desktopOverflow} | mobileOverflow=${mobileOverflow}`)
    }
  } finally {
    await browser.close()
  }

  await writeFile(path.join(OUT_DIR, 'audit-report.json'), JSON.stringify(report, null, 2))
  console.log(`Saved ${report.length} covers and audit-report.json to ${OUT_DIR}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
