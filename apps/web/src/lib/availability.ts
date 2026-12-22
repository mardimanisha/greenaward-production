import type { SchemeConfig } from './schemes';
import type { SchemeData } from './seed';
import { sampleDay } from './sample-date';

/**
 * Sample leave and training days per surveyor until calendars come from the API.
 * Ranges are inclusive ISO dates.
 */
const LEAVE: Record<string, { from: string; to: string; reason: string }[]> = {
  'Tomás Ribeiro': [{ from: sampleDay('2026-12-07'), to: sampleDay('2026-12-11'), reason: 'On leave' }],
  'Grace Okafor': [{ from: sampleDay('2026-12-14'), to: sampleDay('2026-12-16'), reason: 'Training' }],
  'Erik Lindqvist': [{ from: sampleDay('2026-12-10'), to: sampleDay('2026-12-10'), reason: 'On leave' }, { from: sampleDay('2026-12-21'), to: sampleDay('2027-01-02'), reason: 'On leave' }],
  'Femke de Graaf': [{ from: sampleDay('2026-12-14'), to: sampleDay('2026-12-18'), reason: 'On leave' }],
  'Julien Moreau': [{ from: sampleDay('2026-12-09'), to: sampleDay('2026-12-11'), reason: 'Training' }],
};

export interface PersonDay {
  name: string;
  available: boolean;
  /** Why the person cannot take an audit that day. */
  reason?: string;
}

/** Who can take an audit on `date`: not on leave and not already booked on another audit that day. */
/** Leave and training for one person: the sample list plus days added on the Planning page. */
export const leaveOf = (name: string, extra: { person: string; from: string; to: string; reason: string }[] = []) =>
  [...(LEAVE[name] ?? []), ...extra.filter((l) => l.person === name)];

export function availabilityOn(S: SchemeConfig, sd: SchemeData, date: string, extra: { person: string; from: string; to: string; reason: string }[] = []): PersonDay[] {
  return S.people.map((name) => {
    const leave = leaveOf(name, extra).find((l) => date >= l.from && date <= l.to);
    if (leave) return { name, available: false, reason: leave.reason };
    const booked = sd.audits.find((a) => (a.person === name || !!a.team?.includes(name)) && a.date === date && a.status !== 'Approved');
    if (booked) return { name, available: false, reason: `Booked on ${booked.ref}` };
    return { name, available: true };
  });
}
