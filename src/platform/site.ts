import configPromise from '@payload-config'
import { getPayload } from 'payload'
import { headers } from 'next/headers'

import type { Tenant } from '@/payload-types'
import { isSiteLocale, locales, type SiteLocale } from './site-locales'
import { classifyPlatformHost, configuredCustomerOrigin, platformDomainsEnabled, temporarySiteOrigin } from './platform-hosts'
import { canAccessRestrictedTenantSlug, userHasRole } from '@/access/roles'
import { classifyRequestHost } from './commercial/request-host.server'
import { commercialEnabled } from './commercial/rules'
import { resolveCommercialDomainForSlug } from './commercial/domain-resolver.server'
import { optionalSiteOrigin } from './site-url'

export { isSiteLocale, locales }
export type { SiteLocale }
export { siteHref } from './site-url'

export const copy = {
  en: { home: 'Home', quickLinks: 'Quick links', viewAll: 'View all', viewAllCases: 'View all cases', viewAllNews: 'View all news', faq: 'Frequently asked questions', contactDetails: 'Contact details', solutions: 'Solutions', companyStrength: 'Company strength', coreCapabilities: 'Core capabilities', officialVideo: 'Official video', viewCompanyProfile: 'View company profile', productRange: 'Product Range', aboutModules: 'About modules', casesExhibitions: 'Cases / Exhibitions', products: 'Products', news: 'News', cases: 'Case Studies', about: 'About', blog: 'Blog', contact: 'Contact', quote: 'Get a Quote', eyebrow: 'Fastening solutions for global industry', headline: 'Reliable Fasteners for Every Connection', intro: 'Standard and custom bolts, nuts, washers and hardware components with material traceability and export-ready service.', brochure: 'Download Catalog', explore: 'Explore Products', advantages: 'Why global partners choose us', latest: 'Latest industry insights', allProducts: 'View all products', capacity: 'Manufacturing experience', standards: 'DIN / ISO / ASTM compliant', testing: 'Material traceability', markets: 'Export-ready delivery', years: '20+ years', countries: '60+ markets', knowledge: 'Knowledge center', insightsIntro: 'Practical selection guides, factory knowledge and market updates.', rfq: 'Request for quotation', rfqTitle: 'Send your fastening requirement', send: 'Send inquiry', sending: 'Sending…', sent: 'Thank you. Our export team will contact you shortly.', error: 'The inquiry could not be sent. Please try again.' },
  zh: { home: '主页', quickLinks: '快速导航', viewAll: '查看全部', viewAllCases: '查看全部案例', viewAllNews: '查看全部新闻', faq: '常见问题', contactDetails: '联系方式', solutions: '应用解决方案', companyStrength: '企业实力', coreCapabilities: '核心能力', officialVideo: '官方视频', viewCompanyProfile: '查看企业介绍', productRange: '产品分类', aboutModules: '关于我们模块', casesExhibitions: '客户案例 / 展会', products: '产品中心', news: '新闻资讯', cases: '案例中心', about: '关于我们', blog: '技术博客', contact: '联系我们', quote: '获取报价', eyebrow: '', headline: '让每一处连接都更可靠', intro: '提供标准件、非标定制、不锈钢与高强度紧固件，具备材料可追溯和出口交付能力。', brochure: '下载产品目录', explore: '查看产品', advantages: '全球客户选择我们的理由', latest: '最新行业动态', allProducts: '查看全部产品', capacity: '制造经验', standards: '符合 DIN / ISO / ASTM', testing: '材料可追溯', markets: '出口交付能力', years: '20+ 年', countries: '60+ 市场', knowledge: '知识中心', insightsIntro: '选型指南、工厂知识与市场动态。', rfq: '项目询价', rfqTitle: '提交您的紧固件需求', send: '提交询盘', sending: '提交中…', sent: '提交成功，我们的外贸团队将尽快联系您。', error: '询盘提交失败，请稍后重试。' },
  ru: { home: 'Главная', quickLinks: 'Быстрая навигация', viewAll: 'Смотреть все', viewAllCases: 'Все проекты', viewAllNews: 'Все новости', faq: 'Частые вопросы', contactDetails: 'Контактная информация', solutions: 'Решения', companyStrength: 'Мощность компании', coreCapabilities: 'Ключевые возможности', officialVideo: 'Официальное видео', viewCompanyProfile: 'О компании', productRange: 'Категории продукции', aboutModules: 'Разделы о компании', casesExhibitions: 'Проекты и выставки', products: 'Продукция', news: 'Новости', cases: 'Проекты', about: 'О компании', blog: 'Блог', contact: 'Контакты', quote: 'Запросить цену', eyebrow: 'Крепёжные решения для мировой промышленности', headline: 'Надёжный крепёж для каждого соединения', intro: 'Стандартные и заказные болты, гайки, шайбы и метизы с прослеживаемостью материалов и экспортной поддержкой.', brochure: 'Скачать каталог', explore: 'Смотреть продукцию', advantages: 'Почему нас выбирают', latest: 'Последние отраслевые материалы', allProducts: 'Вся продукция', capacity: 'Опыт производства', standards: 'DIN / ISO / ASTM', testing: 'Прослеживаемость материалов', markets: 'Экспортные поставки', years: '20+ лет', countries: '60+ рынков', knowledge: 'База знаний', insightsIntro: 'Практические руководства, знания производства и новости рынка.', rfq: 'Запрос предложения', rfqTitle: 'Отправьте требования к крепежу', send: 'Отправить запрос', sending: 'Отправка…', sent: 'Спасибо. Наша экспортная команда скоро свяжется с вами.', error: 'Не удалось отправить запрос. Повторите попытку.' },
  id: { home: 'Beranda', quickLinks: 'Navigasi cepat', viewAll: 'Lihat semua', viewAllCases: 'Lihat semua studi kasus', viewAllNews: 'Lihat semua berita', faq: 'Pertanyaan umum', contactDetails: 'Detail kontak', solutions: 'Solusi Aplikasi', companyStrength: 'Kekuatan Perusahaan', coreCapabilities: 'Kemampuan Inti', officialVideo: 'Video Resmi', viewCompanyProfile: 'Lihat profil perusahaan', productRange: 'Kategori Produk', aboutModules: 'Modul Tentang Kami', casesExhibitions: 'Proyek & Pameran', products: 'Produk', news: 'Berita', cases: 'Studi Kasus', about: 'Tentang Kami', blog: 'Blog', contact: 'Kontak', quote: 'Minta Penawaran', eyebrow: 'Solusi pengikat untuk industri global', headline: 'Fastener Andal untuk Setiap Sambungan', intro: 'Baut, mur, ring, dan komponen hardware standar maupun khusus dengan ketertelusuran material dan layanan ekspor.', brochure: 'Unduh Katalog', explore: 'Lihat Produk', advantages: 'Mengapa mitra memilih kami', latest: 'Wawasan industri terbaru', allProducts: 'Lihat semua produk', capacity: 'Pengalaman manufaktur', standards: 'Sesuai DIN / ISO / ASTM', testing: 'Ketertelusuran material', markets: 'Pengiriman ekspor', years: '20+ tahun', countries: '60+ pasar', knowledge: 'Pusat pengetahuan', insightsIntro: 'Panduan pemilihan, pengetahuan pabrik, dan pembaruan pasar.', rfq: 'Permintaan penawaran', rfqTitle: 'Kirim kebutuhan fastener Anda', send: 'Kirim pertanyaan', sending: 'Mengirim…', sent: 'Terima kasih. Tim ekspor kami akan segera menghubungi Anda.', error: 'Pertanyaan tidak dapat dikirim. Silakan coba lagi.' },
  es: { home: 'Inicio', quickLinks: 'Enlaces rápidos', viewAll: 'Ver todo', viewAllCases: 'Ver todos los proyectos', viewAllNews: 'Ver todas las noticias', faq: 'Preguntas frecuentes', contactDetails: 'Datos de contacto', solutions: 'Soluciones de aplicación', companyStrength: 'Fortaleza de la empresa', coreCapabilities: 'Capacidades principales', officialVideo: 'Video oficial', viewCompanyProfile: 'Ver perfil de la empresa', productRange: 'Categorías de productos', aboutModules: 'Módulos corporativos', casesExhibitions: 'Proyectos y ferias', products: 'Productos', news: 'Noticias', cases: 'Casos de éxito', about: 'Sobre nosotros', blog: 'Blog técnico', contact: 'Contacto', quote: 'Solicitar cotización', eyebrow: 'Soluciones de fijación para la industria global', headline: 'Fijaciones fiables para cada unión', intro: 'Pernos, tuercas, arandelas y componentes estándar o personalizados con trazabilidad de materiales y servicio de exportación.', brochure: 'Descargar catálogo', explore: 'Ver productos', advantages: 'Por qué nos eligen nuestros socios', latest: 'Últimas noticias del sector', allProducts: 'Ver todos los productos', capacity: 'Experiencia de fabricación', standards: 'Conforme a DIN / ISO / ASTM', testing: 'Trazabilidad de materiales', markets: 'Entrega para exportación', years: 'Más de 20 años', countries: 'Más de 60 mercados', knowledge: 'Centro de conocimiento', insightsIntro: 'Guías de selección, conocimientos de fábrica y novedades del mercado.', rfq: 'Solicitud de cotización', rfqTitle: 'Envíe sus requisitos de fijación', send: 'Enviar consulta', sending: 'Enviando…', sent: 'Gracias. Nuestro equipo de exportación se pondrá en contacto pronto.', error: 'No se pudo enviar la consulta. Inténtelo de nuevo.' },
  ar: { home: 'الرئيسية', quickLinks: 'روابط سريعة', viewAll: 'عرض الكل', viewAllCases: 'عرض جميع المشاريع', viewAllNews: 'عرض جميع الأخبار', faq: 'الأسئلة الشائعة', contactDetails: 'معلومات التواصل', solutions: 'الحلول التطبيقية', companyStrength: 'قوة الشركة', coreCapabilities: 'القدرات الأساسية', officialVideo: 'الفيديو الرسمي', viewCompanyProfile: 'عرض ملف الشركة', productRange: 'فئات المنتجات', aboutModules: 'أقسام الشركة', casesExhibitions: 'المشاريع والمعارض', products: 'المنتجات', news: 'الأخبار', cases: 'دراسات الحالة', about: 'من نحن', blog: 'المدونة التقنية', contact: 'اتصل بنا', quote: 'اطلب عرض سعر', eyebrow: 'حلول تثبيت للصناعة العالمية', headline: 'مثبتات موثوقة لكل وصلة', intro: 'مسامير وصواميل وغسالات ومكونات قياسية ومخصصة مع إمكانية تتبع المواد وخدمات التصدير.', brochure: 'تنزيل الكتالوج', explore: 'استكشف المنتجات', advantages: 'لماذا يختارنا شركاؤنا', latest: 'أحدث أخبار القطاع', allProducts: 'عرض جميع المنتجات', capacity: 'خبرة التصنيع', standards: 'متوافق مع DIN / ISO / ASTM', testing: 'إمكانية تتبع المواد', markets: 'تسليم جاهز للتصدير', years: 'أكثر من 20 عامًا', countries: 'أكثر من 60 سوقًا', knowledge: 'مركز المعرفة', insightsIntro: 'أدلة اختيار عملية ومعرفة المصنع وتحديثات السوق.', rfq: 'طلب عرض سعر', rfqTitle: 'أرسل متطلبات المثبتات الخاصة بك', send: 'إرسال الاستفسار', sending: 'جارٍ الإرسال…', sent: 'شكرًا لك. سيتواصل معك فريق التصدير قريبًا.', error: 'تعذر إرسال الاستفسار. يرجى المحاولة مرة أخرى.' },
  de: { home: 'Startseite', quickLinks: 'Schnellzugriff', viewAll: 'Alle ansehen', viewAllCases: 'Alle Referenzen ansehen', viewAllNews: 'Alle Nachrichten ansehen', faq: 'Häufige Fragen', contactDetails: 'Kontaktdaten', solutions: 'Anwendungslösungen', companyStrength: 'Unternehmensstärke', coreCapabilities: 'Kernkompetenzen', officialVideo: 'Offizielles Video', viewCompanyProfile: 'Unternehmensprofil ansehen', productRange: 'Produktkategorien', aboutModules: 'Unternehmensbereiche', casesExhibitions: 'Projekte & Messen', products: 'Produkte', news: 'Nachrichten', cases: 'Referenzen', about: 'Über uns', blog: 'Technischer Blog', contact: 'Kontakt', quote: 'Angebot anfordern', eyebrow: 'Befestigungslösungen für die globale Industrie', headline: 'Zuverlässige Verbindungselemente für jede Verbindung', intro: 'Normteile und kundenspezifische Schrauben, Muttern, Scheiben und Bauteile mit Materialrückverfolgbarkeit und exportgerechtem Service.', brochure: 'Katalog herunterladen', explore: 'Produkte ansehen', advantages: 'Warum globale Partner uns wählen', latest: 'Aktuelle Brancheninformationen', allProducts: 'Alle Produkte ansehen', capacity: 'Fertigungserfahrung', standards: 'Konform mit DIN / ISO / ASTM', testing: 'Materialrückverfolgbarkeit', markets: 'Exportgerechte Lieferung', years: 'Über 20 Jahre', countries: 'Über 60 Märkte', knowledge: 'Wissenszentrum', insightsIntro: 'Praktische Auswahlhilfen, Fertigungswissen und Marktneuigkeiten.', rfq: 'Angebotsanfrage', rfqTitle: 'Senden Sie Ihre Anforderungen', send: 'Anfrage senden', sending: 'Wird gesendet…', sent: 'Vielen Dank. Unser Exportteam meldet sich in Kürze.', error: 'Die Anfrage konnte nicht gesendet werden. Bitte versuchen Sie es erneut.' },
  fr: { home: 'Accueil', quickLinks: 'Liens rapides', viewAll: 'Voir tout', viewAllCases: 'Voir tous les projets', viewAllNews: 'Voir toutes les actualités', faq: 'Questions fréquentes', contactDetails: 'Coordonnées', solutions: 'Solutions', companyStrength: 'Atouts de l’entreprise', coreCapabilities: 'Capacités clés', officialVideo: 'Vidéo officielle', viewCompanyProfile: 'Voir le profil', productRange: 'Gamme de produits', aboutModules: 'Présentation', casesExhibitions: 'Projets & Salons', products: 'Produits', news: 'Actualités', cases: 'Études de cas', about: 'À propos', blog: 'Blog technique', contact: 'Contact', quote: 'Demander un devis', eyebrow: 'Solutions industrielles pour le marché mondial', headline: 'Des solutions fiables pour chaque projet', intro: 'Produits standards et sur mesure avec traçabilité des matériaux et service prêt pour l’export.', brochure: 'Télécharger le catalogue', explore: 'Voir les produits', advantages: 'Pourquoi nous choisir', latest: 'Dernières actualités', allProducts: 'Voir tous les produits', capacity: 'Expérience industrielle', standards: 'Conforme DIN / ISO / ASTM', testing: 'Traçabilité des matériaux', markets: 'Livraison export', years: '20+ ans', countries: '60+ marchés', knowledge: 'Centre de connaissances', insightsIntro: 'Guides pratiques, savoir-faire d’usine et actualités du marché.', rfq: 'Demande de devis', rfqTitle: 'Envoyez vos besoins', send: 'Envoyer la demande', sending: 'Envoi…', sent: 'Merci. Notre équipe export vous contactera bientôt.', error: 'Échec de l’envoi. Veuillez réessayer.' },
  pt: { home: 'Início', quickLinks: 'Links rápidos', viewAll: 'Ver tudo', viewAllCases: 'Ver todos os casos', viewAllNews: 'Ver todas as notícias', faq: 'Perguntas frequentes', contactDetails: 'Dados de contato', solutions: 'Soluções', companyStrength: 'Força da empresa', coreCapabilities: 'Capacidades principais', officialVideo: 'Vídeo oficial', viewCompanyProfile: 'Ver perfil da empresa', productRange: 'Categorias de produtos', aboutModules: 'Sobre a empresa', casesExhibitions: 'Projetos e feiras', products: 'Produtos', news: 'Notícias', cases: 'Casos de sucesso', about: 'Sobre nós', blog: 'Blog técnico', contact: 'Contato', quote: 'Solicitar orçamento', eyebrow: 'Soluções industriais para o mercado global', headline: 'Soluções confiáveis para cada projeto', intro: 'Produtos padrão e sob medida com rastreabilidade de materiais e atendimento para exportação.', brochure: 'Baixar catálogo', explore: 'Explorar produtos', advantages: 'Por que nos escolher', latest: 'Últimas novidades', allProducts: 'Ver todos os produtos', capacity: 'Experiência industrial', standards: 'Conforme DIN / ISO / ASTM', testing: 'Rastreabilidade de materiais', markets: 'Entrega para exportação', years: '20+ anos', countries: '60+ mercados', knowledge: 'Centro de conhecimento', insightsIntro: 'Guias práticos, conhecimento fabril e atualizações de mercado.', rfq: 'Solicitação de orçamento', rfqTitle: 'Envie sua necessidade', send: 'Enviar consulta', sending: 'Enviando…', sent: 'Obrigado. Nossa equipe de exportação entrará em contato em breve.', error: 'Não foi possível enviar a consulta. Tente novamente.' },
  ja: { home: 'ホーム', quickLinks: 'クイックリンク', viewAll: 'すべて見る', viewAllCases: 'すべての事例を見る', viewAllNews: 'すべてのニュースを見る', faq: 'よくある質問', contactDetails: 'お問い合わせ先', solutions: 'ソリューション', companyStrength: '企業の強み', coreCapabilities: 'コア技術', officialVideo: '公式動画', viewCompanyProfile: '会社概要を見る', productRange: '製品カテゴリー', aboutModules: '企業情報', casesExhibitions: '導入事例・展示会', products: '製品一覧', news: 'ニュース', cases: '導入事例', about: '会社概要', blog: '技術ブログ', contact: 'お問い合わせ', quote: 'お見積り依頼', eyebrow: '世界の産業向けソリューション', headline: '確かな品質と信頼の供給体制', intro: '標準品から特注品まで、材料トレーサビリティと輸出対応サービスで幅広くご提供します。', brochure: 'カタログをダウンロード', explore: '製品を見る', advantages: '選ばれる理由', latest: '最新の業界情報', allProducts: 'すべての製品を見る', capacity: '製造実績', standards: 'DIN / ISO / ASTM 準拠', testing: '材料トレーサビリティ', markets: '輸出対応配送', years: '20年以上', countries: '60以上の市場', knowledge: 'ナレッジセンター', insightsIntro: '選定ガイド、工場ノウハウ、最新市場動向をお届けします。', rfq: 'お見積り依頼', rfqTitle: 'ご要望をお送りください', send: '問い合わせを送信', sending: '送信中…', sent: 'ありがとうございます。担当チームより折り返しご連絡いたします。', error: '送信できませんでした。もう一度お試しください。' },
  ko: { home: '홈', quickLinks: '빠른 링크', viewAll: '전체 보기', viewAllCases: '모든 사례 보기', viewAllNews: '모든 뉴스 보기', faq: '자주 묻는 질문', contactDetails: '연락처 정보', solutions: '솔루션', companyStrength: '기업 역량', coreCapabilities: '핵심 역량', officialVideo: '공식 영상', viewCompanyProfile: '회사 소개 보기', productRange: '제품 카테고리', aboutModules: '기업 정보', casesExhibitions: '적용 사례 및 전시회', products: '제품소개', news: '뉴스', cases: '적용사례', about: '회사소개', blog: '기술블로그', contact: '문의하기', quote: '견적 요청', eyebrow: '글로벌 산업을 위한 솔루션', headline: '모든 연결을 위한 신뢰할 수 있는 품질', intro: '표준품 및 맞춤형 제품과 자재 추적성, 수출 맞춤형 서비스를 제공합니다.', brochure: '카탈로그 다운로드', explore: '제품 보기', advantages: '우리를 선택하는 이유', latest: '최신 업계 소식', allProducts: '모든 제품 보기', capacity: '제조 경험', standards: 'DIN / ISO / ASTM 준수', testing: '자재 추적성', markets: '수출 맞춤 배송', years: '20년 이상', countries: '60개국 이상', knowledge: '지식 센터', insightsIntro: '실무 가이드, 공장 노하우 및 시장 동향을 확인하세요.', rfq: '견적 요청', rfqTitle: '요구 사항을 보내주세요', send: '문의 보내기', sending: '전송 중…', sent: '감사합니다. 수출 담당 팀이 곧 연락드리겠습니다.', error: '문의를 전송하지 못했습니다. 다시 시도해 주세요.' },
} as const

export const getSite = async (slug: string, locale: SiteLocale): Promise<Tenant | null> => {
  const payload = await getPayload({ config: configPromise })
  const isRestricted = !canAccessRestrictedTenantSlug(null, slug)
  const requestHeaders = platformDomainsEnabled() || isRestricted ? await headers() : null
  if (isRestricted) {
    if (!requestHeaders) return null
    const { user } = await payload.auth({ headers: requestHeaders })
    if (!user || !canAccessRestrictedTenantSlug(user, slug) || (user.expiresAt && new Date(user.expiresAt).getTime() <= Date.now())) {
      return null
    }
  }
  const entry = platformDomainsEnabled() && requestHeaders ? await classifyRequestHost(requestHeaders.get('host')) : null
  if (entry && entry.kind !== 'admin' && (entry.kind !== 'tenant' || entry.slug !== slug)) return null
  const result = await payload.find({
    collection: 'tenants',
    depth: 1,
    limit: 1,
    locale,
    overrideAccess: true,
    // A paused customer site must not remain publicly reachable through its preview URL.
    where: { and: [{ slug: { equals: slug } }, entry?.kind === 'tenant' ? { status: { equals: 'published' } } : { status: { not_equals: 'suspended' } }] },
  })
  const site = result.docs[0] ?? null
  if (site && site.status !== 'published' && (entry?.kind === 'admin' || commercialEnabled())) {
    const authHeaders=requestHeaders || await headers()
    const { user } = await payload.auth({ headers: authHeaders })
    const assigned = user?.tenants?.some((row) => (typeof row.tenant === 'number' ? row.tenant : row.tenant?.id) === site.id)
    if (!user || (!userHasRole(user, ['super-admin']) && !assigned) || (user.expiresAt && new Date(user.expiresAt).getTime() <= Date.now())) return null
  }
  if (site) {
    const primary = await resolveCommercialDomainForSlug(slug)
    if (primary) Object.assign(site, { commercialPrimaryHost: primary })
  }
  return site
}

export const getBaseURL = (site: Tenant, slug: string): string => {
  const commercialHost = (site as Tenant & { commercialPrimaryHost?: string }).commercialPrimaryHost
  if (commercialHost) return 'https://' + commercialHost
  const custom = configuredCustomerOrigin(slug)
  if (slug === 'sinotile-sourcing' && site.slug === slug) {
    const origin = custom || optionalSiteOrigin(site.primaryDomain)
    if (origin) {
      const host = new URL(origin).hostname
      if (/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host) && !/(^|\.)(localhost|local|test|invalid|trycloudflare\.com)$/i.test(host)) return `https://${host}`
    }
    return 'https://www.sinotilesourcing.com'
  }
  if (custom) return custom
  const temporary = temporarySiteOrigin(slug)
  if (temporary) return temporary
  const primary = optionalSiteOrigin(site.primaryDomain)
  if (primary) return primary
  return `${process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3100'}/s/${slug}`
}

export const jsonLD = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c')

export const isSiteSuspended = async (slug: string): Promise<boolean> => {
  const payload = await getPayload({ config: configPromise })
  const result = await payload.find({
    collection: 'tenants',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    select: { status: true },
    where: { and: [{ slug: { equals: slug } }, { status: { equals: 'suspended' } }] },
  })
  return Boolean(result.docs[0])
}
