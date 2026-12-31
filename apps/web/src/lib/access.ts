/**
 * What each staff role may see and do in the console. A person with several roles gets all of their rights.
 * Roles and permissions live in @gaf/access, which the API enforces; the console only hides what a person cannot use.
 */
import type { Audit } from '@gaf/checklist-schema';
import type { PageId } from './routes';
import type { Permission } from '@gaf/access';

export { ROLE_PERMISSIONS, permissionsFor, type Permission } from '@gaf/access';

interface Who { name: string; perms: Permission[] }

export const can = (u: Who, p: Permission) => u.perms.includes(p);

/** Audits a person can open: all of them, or only the ones assigned to them. */
/** Whether this person goes on the audit: the one it is assigned to, or someone added to attend with them. */
export const attends = (a: Pick<Audit, 'person' | 'team'>, name: string) => a.person === name || !!a.team?.includes(name);
export const seesAudit = (u: Who, a: Audit) => can(u, 'audits.viewAll') || (can(u, 'audits.fillOwn') && attends(a, u.name));
export const visibleAudits = <T extends Audit>(u: Who, audits: T[]) => audits.filter((a) => seesAudit(u, a));

/** Whether a person may change answers on this audit. */
export const canFill = (u: Who, a: Audit) => can(u, 'audits.fillAny') || (can(u, 'audits.fillOwn') && attends(a, u.name));

const PAGE_RULES: Record<PageId, (u: Who) => boolean> = {
  dashboard: () => true,
  audits: (u) => can(u, 'audits.viewAll') || can(u, 'audits.fillOwn'),
  new: (u) => can(u, 'audits.plan'),
  findings: (u) => can(u, 'findings.view'),
  applications: (u) => can(u, 'applications.view'),
  companies: (u) => can(u, 'register.view'),
  ships: (u) => can(u, 'register.view'),
  // Ship and audit types: only the administrator works with them.
  types: (u) => can(u, 'checklists.manage'),
  questions: (u) => can(u, 'checklists.manage'),
  builder: (u) => can(u, 'checklists.manage'),
  checklists: (u) => can(u, 'checklists.manage'),
  matrix: (u) => can(u, 'checklists.manage'),
  users: (u) => can(u, 'users.manage'),
  planning: (u) => can(u, 'audits.plan') || can(u, 'planning.own'),
  /** Ships due for a survey or inspection: surveyors and inspectors as well as the certification team. */
  due: (u) => can(u, 'audits.plan') || can(u, 'planning.own'),
  reports: (u) => can(u, 'reports.write') || can(u, 'audits.review') || can(u, 'audits.plan'),
  sync: (u) => can(u, 'audits.fillOwn'),
  certificates: (u) => can(u, 'certificates.view'),
  incentives: (u) => can(u, 'certificates.view'),
  reminders: (u) => can(u, 'certificates.view'),
  invoices: (u) => can(u, 'invoices.view'),
  statistics: (u) => can(u, 'results.view'),
  /** A vessel's benchmark and history (results or all audits), and its certification record (certificates). */
  vessel: (u) => can(u, 'results.view') || can(u, 'audits.viewAll') || can(u, 'certificates.view'),
  /** CO₂ registrations (Inland) are hidden for everyone. To show them: results.view or certificates.view. */
  co2: () => false,
  /** Set-up pages, and the scheme documents everyone who looks up Green Award's rules needs. */
  settings: (u) => can(u, 'checklists.manage') || can(u, 'users.manage') || can(u, 'tariffs.manage') || can(u, 'library.view'),
  documents: (u) => PAGE_RULES.settings(u),
  tariffs: (u) => can(u, 'invoices.view') || can(u, 'tariffs.manage'),
  shipwaste: (u) => can(u, 'register.view') || can(u, 'certificates.view') || can(u, 'results.view'),
};
/** Pages that exist in one workspace only. */
export const PAGE_SCHEME: Partial<Record<PageId, 'sea' | 'inland'>> = { co2: 'inland', shipwaste: 'sea' };
export const canOpen = (u: Who, page: PageId) => PAGE_RULES[page](u);
