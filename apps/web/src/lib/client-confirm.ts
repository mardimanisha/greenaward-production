/**
 * Inland: an inspection is only planned once the client applied again or confirmed it. This tells where a due ship stands:
 * not asked yet, reminder sent and waiting for the client, or confirmed. An application of the ship and a reminder marked as
 * sent on the Client reminders page count by themselves; the rest is recorded on the Due and overdue page.
 */
import { applicationTitle, type Application } from './applications';
import { TODAY } from './format';
import { addDays, type DueRow } from './operations';
import type { OpsState } from './ops-store';

export type ConfirmState = 'Not asked yet' | 'Awaiting client' | 'Confirmed';
export const CONFIRM_STATES: ConfirmState[] = ['Not asked yet', 'Awaiting client', 'Confirmed'];
export const CONFIRM_TONE: Record<ConfirmState, string> = { 'Not asked yet': 'neutral', 'Awaiting client': 'warn', Confirmed: 'good' };

export const confirmKey = (r: DueRow) => `${r.vessel.id}|${r.due}`;

export function confirmOf(r: DueRow, applications: Application[], ops: OpsState): { state: ConfirmState; on?: string; by?: string; application?: Application } {
  const own = ops.clientConfirm?.[confirmKey(r)];
  if (own?.confirmedOn) return { state: 'Confirmed', on: own.confirmedOn, by: own.confirmedBy };
  /* An application of the last year, made after the certificate the ship has now. */
  const app = applications.find((a) => a.kind === 'ship' && !a.shipWaste && a.status !== 'Rejected' && !!a.ship && a.ship.number.replace(/\D/g, '') === r.vessel.ref.replace(/\D/g, '')
    && a.received >= addDays(TODAY, -366) && (!r.last || a.received > r.last));
  if (app) return { state: 'Confirmed', on: app.received, by: app.contact || applicationTitle(app), application: app };
  const sent = r.certId ? Object.entries(ops.remindersSent ?? {}).filter(([k]) => k.startsWith(`certificate|${r.certId}|`)).map(([, s]) => s).sort((a, b) => b.on.localeCompare(a.on))[0] : undefined;
  const asked = [own?.askedOn ? { on: own.askedOn, by: own.askedBy } : undefined, sent ? { on: sent.on, by: sent.by } : undefined].filter((x) => !!x).sort((a, b) => b.on.localeCompare(a.on))[0];
  return asked ? { state: 'Awaiting client', ...asked } : { state: 'Not asked yet' };
}
