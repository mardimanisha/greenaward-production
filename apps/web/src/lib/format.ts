import type { AnswerValue, AuditStatus, Question } from '@gaf/checklist-schema';
import type { SchemeConfig } from './schemes';

/** Prototype "today"; replace with the real date once data comes from the API. */
/** "Today" for the console. A fixed sample date for the sample data; the real date once data comes from the API (setLiveToday). */
export let TODAY = '2026-11-24';
export function setLiveToday() { TODAY = realToday(); }
/** The real date where the person is, also with the sample data: nothing is planned in the past. */
export function realToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function fmtDate(d?: string): string {
  if (!d) return '–';
  const [y, m, dd] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, dd)).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function relDays(d: string): string {
  const n = Math.round((Date.parse(d) - Date.parse(TODAY)) / 864e5);
  if (n === 0) return 'today';
  return n > 0 ? `in ${n} day${n > 1 ? 's' : ''}` : `${-n} day${n < -1 ? 's' : ''} ago`;
}

export const statusTone = (s: AuditStatus): string =>
  ({ Planned: 'neutral', 'In progress': 'brand', Submitted: 'warn', Approved: 'good' })[s] ?? 'neutral';

/** One name for each audit status on every page. */
export const statusLabel = (s: AuditStatus): string => (s === 'Submitted' ? 'Submitted for review' : s);
/** What a status means, for the tooltip on the status label. */
export const statusHelp = (s: AuditStatus): string =>
  ({ Planned: 'Has a date and a person. The requirements open once it is started.', 'In progress': 'Started. The requirements are being answered.',
    Submitted: 'Locked while a reviewer checks it.', Approved: 'Accepted. The answers can no longer change.' })[s] ?? '';

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const ANSWERS: Record<string, [AnswerValue, string][]> = {
  basic: [['yes', 'Yes'], ['no', 'No'], ['na', 'N/A']],
  ranking: [['yes', 'Complied'], ['no', 'Not complied'], ['na', 'N/A']],
  visual: [['ok', 'Satisfactory'], ['nok', 'Not satisfactory'], ['na', 'N/A']],
  inland: [['yes', 'Yes'], ['no', 'No'], ['na', 'N/A']],
};
export const answerSet = (S: SchemeConfig, q: Question) => (S.key === 'inland' ? ANSWERS.inland : ANSWERS[q.type]);
export const NEGATIVE = new Set<AnswerValue>(['no', 'nok']);
