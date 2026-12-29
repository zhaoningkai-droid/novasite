/** Resolve the customer's configured required fields consistently on client and server. */
export function inquiryRequiredFields(configured: Record<string, boolean> = {}) {
  return {
    phone: false,
    company: false,
    ...configured,
    name: true,
    email: true,
    message: true,
  }
}

/** The English SinoTile microsite uses a two-field RFQ. Other tenants keep the existing defaults. */
export function tenantInquiryRequiredFields(siteSlug: string, configured: Record<string, boolean> = {}) {
  return siteSlug === 'sinotile-sourcing'
    ? { name: false, phone: false, company: false, email: true, message: true }
    : inquiryRequiredFields(configured)
}

/** Shared client/server limits; form controls must not promise longer inputs. */
export const inquiryTextLimits = {
  site: 80,
  name: 120,
  email: 200,
  phone: 80,
  company: 180,
  address: 300,
  message: 4000,
  product: 160,
  country: 100,
  capacity: 80,
  sourcePage: 500,
  utmSource: 120,
  utmCampaign: 120,
} as const
