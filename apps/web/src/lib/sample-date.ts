import { realToday } from './format';

/** The sample data was written as if today were 24 Nov 2026. */
const WRITTEN_ON = '2026-11-24';
const SHIFT = Math.round((Date.parse(realToday()) - Date.parse(WRITTEN_ON)) / 864e5);

/** A sample date moved by as many days as have passed since the sample was written, so the sample stays current. */
export function sampleDay(d: string): string {
  return new Date(Date.parse(d) + SHIFT * 864e5).toISOString().slice(0, 10);
}
