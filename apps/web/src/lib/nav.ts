import type { PageId } from './routes';

/** Menu groups, in menu order (UX spec A1). The page header's breadcrumb uses the same groups. */
export type NavGroup = 'work' | 'audits' | 'certification' | 'register' | 'insights' | 'settings';

export const PAGE_GROUP: Record<PageId, NavGroup> = {
  dashboard: 'work', applications: 'work', planning: 'work',
  audits: 'audits', new: 'audits', due: 'audits', reports: 'audits', findings: 'audits', sync: 'audits',
  invoices: 'certification', certificates: 'certification', shipwaste: 'certification', reminders: 'certification',
  companies: 'register', ships: 'register', incentives: 'register',
  statistics: 'insights', vessel: 'insights', co2: 'insights',
  settings: 'settings', questions: 'settings', builder: 'settings', checklists: 'settings', matrix: 'settings', users: 'settings', types: 'settings', documents: 'settings', tariffs: 'settings',
};

/** Admin pages reached from the Settings page instead of their own menu entries. */
export const SETTINGS_PAGES: PageId[] = ['questions', 'builder', 'checklists', 'matrix', 'types', 'users', 'documents', 'tariffs'];

/** Where a breadcrumb's first step leads: the first of these pages the person may open. */
export const GROUP_HOME: Record<NavGroup, PageId[]> = {
  work: ['dashboard'], audits: ['audits', 'due', 'reports', 'findings'], certification: ['certificates', 'invoices', 'shipwaste'],
  register: ['ships', 'companies', 'incentives'], insights: ['statistics', 'co2'], settings: ['settings'],
};

/** Pages one level deeper: the page between the group and the page itself. */
export const PARENT: Partial<Record<PageId, { id: PageId; label: string }>> = {
  vessel: { id: 'statistics', label: 'Reporting' }, builder: { id: 'checklists', label: 'Checklists' },
};
