import type { Vessel, WorkspaceData } from './data';

/*
 * The Ship Waste module (sea shipping only), as on greenaward.org: sea-shipping/services/ and the application form at
 * sea-shipping/ship-waste-module/. A ship is verified on board against the ten waste criteria of Regulation (EU) 2022/91;
 * with the verification report it can ask EU ports for a lower ship waste fee.
 */
export const SHIP_WASTE = 'ship-waste';
export const isShipWaste = (programme: string) => programme === SHIP_WASTE;

export const WASTE_SITE = {
  about: 'https://greenaward.org/sea-shipping/services/',
  form: 'https://greenaward.org/sea-shipping/ship-waste-module/',
  privacy: 'https://greenaward.org/privacy-statement/',
  regulation: 'https://eur-lex.europa.eu/eli/reg_impl/2022/91/oj',
};

/** Ports that use the module, as listed on greenaward.org. */
export const WASTE_PORTS = [{ name: 'Port of Rotterdam', since: '1 January 2024' }, { name: 'Port of Amsterdam', since: '1 April 2024' }];

/** The ten criteria in short. The first two are mandatory. */
export const WASTE_CRITERIA: { text: string; annex: string; mandatory?: boolean }[] = [
  { text: 'Waste is separated on board and delivered to suitable port reception facilities', annex: 'Annex V', mandatory: true },
  { text: 'Sustainable purchasing: less packaging and no single-use plastic', annex: 'Annex V', mandatory: true },
  { text: 'Alternative fuels or other energy sources, at sea or at berth', annex: 'Annex I' },
  { text: 'White Box System below 5 ppm for bilge water', annex: 'Annex I' },
  { text: 'Oily water separator below 5 ppm', annex: 'Annex I' },
  { text: 'Oily water separator below 5 ppm with alarm and automatic stop, for ships under 10,000 GT', annex: 'Annex I' },
  { text: 'All bilge water and sludge kept on board and delivered ashore', annex: 'Annex I' },
  { text: 'Sewage treatment system that meets MEPC.227(64)', annex: 'Annex IV' },
  { text: 'No sewage discharged at sea; all of it delivered ashore', annex: 'Annex IV' },
  { text: 'Reuse and recycling on board', annex: 'Annex V' },
];

/** The ship's Ship Waste module application that is still open, if any. */
export const openWaste = (d: WorkspaceData, vesselId: string) =>
  d.applications.find((a) => a.vesselId === vesselId && isShipWaste(a.programme) && (a.status === 'in-progress' || a.status === 'action'));

/** Ships that can apply: certified ships do not need to, and one open application per ship is enough. */
export const canApplyWaste = (v: Vessel, open: Set<string>) => v.status !== 'certified' && !open.has(v.id);
