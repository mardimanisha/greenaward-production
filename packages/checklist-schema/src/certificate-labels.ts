/**
 * Levels and labels on certificates, as Green Award names them.
 * Inland (Reader's guide to the Programme of Requirements): one of three levels, and next to it a Platinum label for ships
 * that sail emission-free ('Propulsion') or whose cranes work emission-free ('Operations'). A ship can have both, or none.
 * Seagoing (GHG Label database): the CO2 level, with "CH4" added when the ship also has the methane label, or "CH4" alone. Many ships have none.
 */
export const INLAND_LEVELS = ['Bronze', 'Silver', 'Gold'] as const;
export const PLATINUM_LABELS = ['Propulsion', 'Operations'] as const;
export type PlatinumLabel = (typeof PLATINUM_LABELS)[number];
export const GHG_LABELS = ['CO2 Level 1', 'CO2 Level 2', 'CO2 Level 1; CH4', 'CO2 Level 2; CH4', 'CH4'] as const;

/** "Propulsion", "Propulsion + Operations", or empty. */
export const platinumText = (labels: readonly string[] = []): string => labels.join(' + ');
/** Level and label in one line, e.g. "Gold + Platinum Propulsion". */
export const levelText = (level?: string | null, platinum: readonly string[] = []): string =>
  [level, platinum.length ? `Platinum ${platinumText(platinum)}` : ''].filter(Boolean).join(' + ');

/** Before the Platinum label had its own field, "Platinum" was recorded as a level. The level itself is then not known. */
export function splitLevel(level: string | null | undefined): { level: string; platinum: PlatinumLabel[] } {
  const l = level ?? '';
  if (!/^platinum/i.test(l)) return { level: l, platinum: [] };
  const ops = /op(s|eration)/i.test(l);
  return { level: '', platinum: ops ? (/prop/i.test(l) ? ['Propulsion', 'Operations'] : ['Operations']) : ['Propulsion'] };
}
