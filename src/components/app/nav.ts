import type { Permission } from '@/modules/workspaces/rbac'

export interface NavItem { key: string; label: string; href: string; permission?: Permission }
export interface NavGroup { label: string; items: NavItem[] }

export const NAV: NavGroup[] = [
  { label: 'Storage', items: [
    { key: 'dashboard', label: 'Dashboard', href: '/app' },
    { key: 'storage', label: 'Storage explorer', href: '/app/storage', permission: 'bucket.read' },
    { key: 'uploads', label: 'Upload manager', href: '/app/uploads', permission: 'object.read' },
    { key: 'links', label: 'Signed links', href: '/app/links', permission: 'link.read' },
    { key: 'lifecycle', label: 'Lifecycle rules', href: '/app/lifecycle', permission: 'lifecycle.read' },
  ] },
  { label: 'Insight', items: [
    { key: 'analytics', label: 'Analytics', href: '/app/analytics', permission: 'analytics.read' },
    { key: 'audit', label: 'Audit log', href: '/app/audit', permission: 'audit.read' },
  ] },
  { label: 'Talk', items: [
    { key: 'notifications', label: 'Notifications', href: '/app/notifications' },
    { key: 'inbox', label: 'Inbox', href: '/app/inbox', permission: 'support.use' },
  ] },
  { label: 'Account', items: [
    { key: 'settings', label: 'Settings', href: '/app/settings/profile' },
    { key: 'help', label: 'Help and support', href: '/app/help' },
  ] },
]
