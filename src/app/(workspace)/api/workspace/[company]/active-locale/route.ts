import { NextResponse } from 'next/server'
import { getAccessibleWorkspaceCompanyBySlug } from '@/platform/workspace'
import { WORKSPACE_LOCALE_COOKIE } from '@/platform/workspace-locale'
import { isSiteLocale } from '@/platform/site-locales'
import { getMeUser } from '@/utilities/getMeUser'

function clearLocaleCookie(response: NextResponse) {
  response.cookies.set(WORKSPACE_LOCALE_COOKIE, '', {
    httpOnly: false,
    maxAge: 0,
    path: '/',
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  })
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ company: string }> },
) {
  try {
    const { user } = await getMeUser()
    if (!user) {
      return NextResponse.json({ message: '请先登录工作台。' }, { status: 401 })
    }
    const { company: slug } = await params
    const company = await getAccessibleWorkspaceCompanyBySlug(user, slug)
    if (!company) {
      return NextResponse.json({ message: '无权访问该站点。' }, { status: 403 })
    }
    const body = (await request.json().catch(() => ({}))) as { locale?: unknown }
    const locale = typeof body.locale === 'string' ? body.locale.trim() : ''
    if (!locale || locale === 'zh') {
      const response = NextResponse.json({ ok: true, locale: 'zh', managingLocale: null })
      clearLocaleCookie(response)
      return response
    }
    if (!isSiteLocale(locale) || !company.enabledLocales.includes(locale)) {
      return NextResponse.json({ message: '该语言未在当前站点启用。' }, { status: 400 })
    }
    const response = NextResponse.json({ ok: true, locale, managingLocale: locale })
    response.cookies.set(WORKSPACE_LOCALE_COOKIE, locale, {
      httpOnly: false,
      maxAge: 31536000,
      path: '/',
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
    })
    return response
  } catch {
    return NextResponse.json({ message: '切换语言站失败。' }, { status: 500 })
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ company: string }> },
) {
  try {
    const { user } = await getMeUser()
    if (!user) {
      return NextResponse.json({ message: '请先登录工作台。' }, { status: 401 })
    }
    const { company: slug } = await params
    const company = await getAccessibleWorkspaceCompanyBySlug(user, slug)
    if (!company) {
      return NextResponse.json({ message: '无权访问该站点。' }, { status: 403 })
    }
    const response = NextResponse.json({ ok: true, locale: 'zh', managingLocale: null })
    clearLocaleCookie(response)
    return response
  } catch {
    return NextResponse.json({ message: '重置语言站失败。' }, { status: 500 })
  }
}
