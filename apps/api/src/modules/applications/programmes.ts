import type { SchemeKey } from '@gaf/checklist-schema';

/**
 * The Ship Waste module (Regulation (EU) 2022/91): a ship is verified on board against ten waste criteria and its ISM
 * manager gets a verification report, valid for 3 years. It is applied for like a certification, but it is separate from
 * it: no office audit, no certificate, its own steps, and a ship can have both applications open at once.
 * Steps: 0 application form, 1 review and documents, 2 onboard verification, 3 verification report.
 */
export const SHIP_WASTE = 'ship-waste';
export const isShipWaste = (programme: string) => programme === SHIP_WASTE;

/** Programmes clients can apply for: Seagoing has certification and the Ship Waste module, Inland has three certifications. */
export const PROGRAMMES: Record<SchemeKey, readonly string[]> = { sea: ['ship', SHIP_WASTE], inland: ['cargo', 'cruise', 'terminal'] };

/** Applications on the same track as this one: another open one of these stands in its way. */
export const sameTrack = (programme: string) => (isShipWaste(programme) ? SHIP_WASTE : { not: SHIP_WASTE });

/** The step an application moves to once Green Award's first review is passed. */
export function stageAfterReview(scheme: SchemeKey, programme: string, officeNeeded: boolean) {
  if (isShipWaste(programme) || scheme === 'inland') return 2;
  // Sea: the office steps are skipped while the company's office certificate is still valid.
  return officeNeeded ? 2 : 4;
}
