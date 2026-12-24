/**
 * @gaf/access
 * What each staff role may do. A person with several roles gets all of their rights.
 * The API enforces these rules; the console uses the same list to hide what a person cannot use.
 */

export type RoleId = 'admin' | 'cert-manager' | 'cert-officer' | 'surveyor' | 'office-auditor' | 'research' | 'business' | 'finance' | 'viewer';

export const ROLE_IDS: RoleId[] = ['admin', 'cert-manager', 'cert-officer', 'surveyor', 'office-auditor', 'research', 'business', 'finance', 'viewer'];
export const isRoleId = (v: string): v is RoleId => (ROLE_IDS as string[]).includes(v);

export type Permission =
  | 'applications.view'   // see applications from ship owners and companies
  | 'applications.decide' // accept, decline or ask for more information
  | 'audits.plan'         // plan an audit and assign a surveyor
  | 'audits.viewAll'      // see every audit, not only one's own
  | 'audits.fillOwn'      // fill audits assigned to oneself, raise findings
  | 'audits.fillAny'      // fill or correct any audit
  | 'audits.review'       // approve or return submitted audits
  | 'findings.view'       // see findings (own audits only without audits.viewAll)
  | 'register.view'       // ship register and ship/audit types
  | 'register.manage'     // add and change ships and companies in the register
  | 'results.view'        // results, trends and completed-audit charts
  | 'checklists.manage'   // question bank, builder, checklists, assignment matrix
  | 'users.manage'        // users, roles and access requests
  | 'planning.own'        // own planning calendar, availability and proposed dates (surveyors)
  | 'reports.write'       // agenda, survey note and survey report for own audits
  | 'library.view'        // Green Award's own documents: scheme rules, guides, work instructions and templates
  | 'certificates.view'   // certificates, expiries, amendments
  | 'certificates.issue'  // issue or revoke certificates; send letters
  | 'certificates.ghg'    // Seagoing: give or change a certified ship's GHG label and follow it up (Research)
  | 'invoices.view'       // invoices and tariffs
  | 'invoices.manage'     // raise, export to finance, mark paid
  | 'invoices.approve'    // approve a draft invoice so it is raised (Finance; not the person who made the draft)
  | 'tariffs.manage';     // change the tariffs that new invoices use (Finance and administrators)

export const PERMISSIONS: Permission[] = [
  'applications.view', 'applications.decide', 'audits.plan', 'audits.viewAll', 'audits.fillOwn', 'audits.fillAny', 'audits.review',
  'findings.view', 'register.view', 'register.manage', 'results.view', 'checklists.manage', 'users.manage',
  'planning.own', 'reports.write', 'library.view', 'certificates.view', 'certificates.issue', 'certificates.ghg', 'invoices.view', 'invoices.manage', 'invoices.approve', 'tariffs.manage',
];

/* Field staff: ship surveyors / inland inspectors and office auditors have the same rights on their own work.
 * They also plan the ship or office audit themselves, but only for themselves ('audits.plan' without 'audits.viewAll':
 * the API and the planning screen only let them assign the audit to themselves). */
const FIELD: Permission[] = ['audits.plan', 'audits.fillOwn', 'findings.view', 'register.view', 'planning.own', 'reports.write', 'library.view'];

export const ROLE_PERMISSIONS: Record<RoleId, Permission[]> = {
  /* The administrator manages users, checklists and settings; planning is for the surveyors, inspectors, auditors and the certification team. */
  admin: PERMISSIONS.filter((p) => p !== 'audits.plan'),
  'cert-manager': ['applications.view', 'applications.decide', 'audits.plan', 'audits.viewAll', 'audits.review', 'findings.view', 'register.view', 'register.manage', 'results.view',
    'library.view', 'certificates.view', 'certificates.issue', 'certificates.ghg', 'invoices.view', 'invoices.manage'],
  'cert-officer': ['applications.view', 'applications.decide', 'audits.plan', 'audits.viewAll', 'findings.view', 'register.view', 'register.manage', 'library.view', 'certificates.view', 'certificates.issue', 'certificates.ghg', 'invoices.view'],
  surveyor: FIELD,
  'office-auditor': FIELD,
  /* Research follows up the GHG label after a ship is certified, and keeps the checklists (requirements, builder, versions). */
  research: ['checklists.manage', 'audits.viewAll', 'findings.view', 'register.view', 'results.view', 'library.view', 'certificates.view', 'certificates.ghg'],
  business: ['applications.view', 'audits.viewAll', 'register.view', 'certificates.view', 'invoices.view', 'invoices.manage'],
  /* Finance: every right concerning invoices and tariffs, plus read access to ships, certificates and applications so an invoice can be checked against what it is for. */
  finance: ['invoices.view', 'invoices.manage', 'invoices.approve', 'tariffs.manage', 'register.view', 'certificates.view', 'applications.view'],
  viewer: ['results.view'],
};

/** All permissions of a set of roles. Unknown role ids give nothing. */
export const permissionsFor = (roles: readonly string[]): Permission[] =>
  [...new Set(roles.flatMap((r) => (isRoleId(r) ? ROLE_PERMISSIONS[r] : [])))];

export const can = (u: { perms: readonly Permission[] }, p: Permission): boolean => u.perms.includes(p);
