import type { SchemeKey } from '@gaf/checklist-schema';

/** All in-app links. Pages are statically exported, so record ids travel as query parameters. */
export const routes = {
  dashboard: (s: SchemeKey) => `/${s}/`,
  audits: (s: SchemeKey) => `/${s}/audits/`,
  newAudit: (s: SchemeKey, vesselId?: string) => `/${s}/audits/new/${vesselId ? `?vessel=${vesselId}` : ''}`,
  /** `focus` opens the sheet on one requirement (`q`) or ranking element (`el`) and highlights it. */
  auditSheet: (s: SchemeKey, id: string, focus?: { q?: string; el?: string }) =>
    `/${s}/audits/sheet/?id=${id}${focus?.q ? `&q=${encodeURIComponent(focus.q)}` : ''}${focus?.el ? `&el=${encodeURIComponent(focus.el)}` : ''}`,
  findings: (s: SchemeKey) => `/${s}/findings/`,
  applications: (s: SchemeKey, id?: string) => `/${s}/applications/${id ? `?id=${id}` : ''}`,
  /** `id` opens that company's details. */
  companies: (s: SchemeKey, id?: string) => `/${s}/companies/${id ? `?id=${encodeURIComponent(id)}` : ''}`,
  /** `find` opens the list filtered to that name or number. */
  ships: (s: SchemeKey, find?: string) => `/${s}/ships/${find ? `?q=${encodeURIComponent(find)}` : ''}`,
  types: (s: SchemeKey) => `/${s}/types/`,
  questions: (s: SchemeKey) => `/${s}/admin/questions/`,
  builder: (s: SchemeKey, fromId?: string) => `/${s}/admin/builder/${fromId ? `?from=${fromId}` : ''}`,
  checklists: (s: SchemeKey) => `/${s}/admin/checklists/`,
  matrix: (s: SchemeKey) => `/${s}/admin/matrix/`,
  users: (s: SchemeKey) => `/${s}/admin/users/`,
  /** Settings: the admin pages (checklists, question bank, matrix, types, users) and tariffs in one place. */
  settings: (s: SchemeKey) => `/${s}/settings/`,
  documents: (s: SchemeKey) => `/${s}/settings/documents/`,
  tariffs: (s: SchemeKey) => `/${s}/settings/tariffs/`,
  /** Survey / inspection assignment sheet (SSA, OAA): the briefing for one audit. */
  brief: (s: SchemeKey, id: string) => `/${s}/audits/brief/?id=${id}`,
  planning: (s: SchemeKey) => `/${s}/planning/`,
  /** Ships due for a survey or inspection; `when`, `type` and `state` preset its filters (see lib/due.ts). */
  due: (s: SchemeKey, f?: { when?: string; type?: string; state?: string }) => {
    const q = Object.entries(f ?? {}).filter(([, v]) => v && v !== 'all').map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join('&');
    return `/${s}/due/${q ? `?${q}` : ''}`;
  },
  reports: (s: SchemeKey) => `/${s}/reports/`,
  reportDoc: (s: SchemeKey, id: string, kind: string) => `/${s}/reports/doc/?id=${id}&kind=${kind}`,
  sync: (s: SchemeKey) => `/${s}/sync/`,
  /** `open`: a certificate to show straight away (from a ship's documents). */
  certificates: (s: SchemeKey, open?: string) => `/${s}/certificates/${open ? `?open=${encodeURIComponent(open)}` : ''}`,
  /** `open`: an invoice whose details open straight away (from a ship's documents). */
  invoices: (s: SchemeKey, tab?: 'To raise' | 'Draft' | 'Raised' | 'Paid', open?: string) => `/${s}/invoices/${tab ? `?tab=${encodeURIComponent(tab)}` : open ? `?open=${encodeURIComponent(open)}` : ''}`,
  /** Reporting: `tab` opens one report, `view` a part of it, `at` brings that row into view. */
  statistics: (s: SchemeKey, tab?: string, view?: string, at?: string) => `/${s}/statistics/${tab ? `?tab=${tab}${view ? `&view=${view}` : ''}${at ? `&at=${encodeURIComponent(at)}` : ''}` : ''}`,
  vesselReport: (s: SchemeKey, vesselId: string, tab: 'benchmark' | 'history' | 'certification' = 'benchmark') => `/${s}/statistics/vessel/?id=${encodeURIComponent(vesselId)}${tab === 'benchmark' ? '' : `&tab=${tab}`}`,
  /** The benchmark report of one company. */
  companyReport: (s: SchemeKey, company: string) => `/${s}/statistics/company/?name=${encodeURIComponent(company)}`,
  co2: (s: SchemeKey) => `/${s}/co2/`,
  /** Ship waste verification (seagoing only). `imo` opens that ship's criteria. */
  /** With an IMO number: that ship's verification under way, or its newest report. */
  /** Ports, charterers and others that give certified ships an incentive. */
  /** The certificate changes of a month, for the incentive providers. */
  monthlyList: (s: SchemeKey) => `/${s}/certificates/?tab=amendments`,
  incentives: (s: SchemeKey) => `/${s}/incentives/`,
  reminders: (s: SchemeKey) => `/${s}/reminders/`,
  shipWaste: (s: SchemeKey, imo?: string) => `/${s}/ship-waste/${imo ? `?imo=${encodeURIComponent(imo)}` : ''}`,
};

export type PageId = 'dashboard' | 'audits' | 'new' | 'findings' | 'applications' | 'companies' | 'ships' | 'types' | 'questions' | 'builder' | 'checklists' | 'matrix' | 'users'
  | 'planning' | 'due' | 'reports' | 'sync' | 'certificates' | 'invoices' | 'statistics' | 'vessel' | 'co2' | 'shipwaste' | 'incentives' | 'reminders' | 'settings' | 'documents' | 'tariffs';

/** Which sidebar item a path belongs to. */
export function pageFromPath(path: string): PageId {
  const p = path.replace(/^\/(sea|inland)/, '').replace(/\/+$/, '');
  if (p.startsWith('/audits/new')) return 'new';
  if (p.startsWith('/audits')) return 'audits';
  if (p.startsWith('/findings')) return 'findings';
  if (p.startsWith('/applications')) return 'applications';
  if (p.startsWith('/companies')) return 'companies';
  if (p.startsWith('/ships')) return 'ships';
  if (p.startsWith('/types')) return 'types';
  if (p.startsWith('/admin/questions')) return 'questions';
  if (p.startsWith('/admin/builder')) return 'builder';
  if (p.startsWith('/admin/checklists')) return 'checklists';
  if (p.startsWith('/admin/matrix')) return 'matrix';
  if (p.startsWith('/admin/users')) return 'users';
  if (p.startsWith('/statistics/vessel')) return 'vessel';
  if (p.startsWith('/ship-waste')) return 'shipwaste';
  if (p.startsWith('/settings/documents')) return 'documents';
  if (p.startsWith('/settings/tariffs')) return 'tariffs';
  if (p.startsWith('/settings')) return 'settings';
  for (const id of ['incentives', 'reminders', 'planning', 'due', 'reports', 'sync', 'certificates', 'invoices', 'statistics', 'co2'] as const) if (p.startsWith(`/${id}`)) return id;
  return 'dashboard';
}

/** The address of a page that needs no record id. */
export function pageHref(s: SchemeKey, page: PageId): string {
  if (page === 'new') return routes.newAudit(s);
  if (page === 'shipwaste') return routes.shipWaste(s);
  if (page === 'vessel') return routes.statistics(s);
  return routes[page](s);
}
