import type { AuditStatus } from '@gaf/checklist-schema';
import { addDays } from './operations';
import { TODAY } from './format';

/** The numbers on the dashboard's Audits card. Each opens the audit list on exactly those audits (?group=). */
export type AuditGroup = 'progress' | 'passed' | 'soon' | 'later' | 'met' | 'notmet' | 'incomplete';

export const GROUP_LABEL: Record<AuditGroup, string> = {
  progress: 'In progress', passed: 'Date passed, not started', soon: 'Next 2 weeks', later: 'Later',
  met: 'Requirements met', notmet: 'Not met', incomplete: 'Not complete',
};
export const SCHEDULE_GROUPS: AuditGroup[] = ['progress', 'passed', 'soon', 'later'];
export const RESULT_GROUPS: AuditGroup[] = ['met', 'notmet', 'incomplete'];

/** Which group an audit is in: by its date until it is submitted, by its result after that. */
export function auditGroup(a: { status: AuditStatus; date: string }, tone: string | undefined): AuditGroup {
  if (a.status === 'In progress') return 'progress';
  if (a.status === 'Planned') return a.date < TODAY ? 'passed' : a.date <= addDays(TODAY, 14) ? 'soon' : 'later';
  return tone === 'good' ? 'met' : tone === 'bad' ? 'notmet' : 'incomplete';
}
