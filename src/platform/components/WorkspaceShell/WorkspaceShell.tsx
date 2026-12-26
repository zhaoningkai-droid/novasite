import type { ReactNode } from 'react'

import type { WorkspaceCompany } from '@/platform/workspace'
import { WorkspaceFrame } from './WorkspaceFrame'
import './workspace-shell.scss'

type Props = {
  children: ReactNode
  companies: WorkspaceCompany[]
  currentCompany: WorkspaceCompany
  canEditContent: boolean
  canViewSocial: boolean
  canManageSite: boolean
  canManageInquiries?: boolean
  customerMode?: boolean
  enabledModules?: string[]
  customerBrand?: { name: string; logoURL?: string }
  serviceNotice?: { level: 'warning' | 'danger'; text: string }
}

export function WorkspaceShell(props: Props) {
  return <WorkspaceFrame {...props} key={`${props.currentCompany.slug}:${props.currentCompany.defaultLocale}`} />
}
