/**
 * The two Client Portal workspaces. Wording, steps and programmes follow greenaward.org:
 * Sea shipping (sea-shipping/certificate-holders-ships/certification/) and Inland shipping (inland-shipping/requirements/).
 */
export type SchemeKey = 'sea' | 'inland';

export interface Step { title: string; text: string; who: 'you' | 'gaf'; office?: boolean }
/** `steps`: the programme's own steps, when they differ from the workspace's certification steps. */
export interface Programme { id: string; name: string; text: string; types: string[]; steps?: Step[] }
export interface DocLink { title: string; text: string; href: string }
export interface ShipType { id: string; name: string }

export interface Workspace {
  key: SchemeKey;
  name: string;
  short: string;
  unit: string;
  units: string;
  idLabel: string;
  idHint: string;
  idPattern: RegExp;
  audit: string;
  audits: string;
  person: string;
  /** Who does an office audit. */
  auditor: string;
  email: string;
  site: string;
  applyLabel: string;
  steps: Step[];
  programmes: Programme[];
  shipTypes: ShipType[];
  docs: DocLink[];
  parts: { id: string; name: string; hint: string }[];
  validity: string;
}

const SEA_SITE = 'https://greenaward.org/sea-shipping/';
const INLAND_SITE = 'https://greenaward.org/inland-shipping/';

/** Auditor for an office audit, otherwise Surveyor or Inspector. */
export const personFor = (W: Workspace, kind: string) => (/office/i.test(kind) ? W.auditor : W.person);

export const WORKSPACES: Record<SchemeKey, Workspace> = {
  sea: {
    key: 'sea', name: 'Sea shipping', short: 'Seagoing', unit: 'Ship', units: 'Ships',
    idLabel: 'IMO number', idHint: '7 digits, for example 9734513', idPattern: /^\d{7}$/,
    audit: 'Audit or survey', audits: 'Audits and surveys', person: 'Surveyor', auditor: 'Auditor',
    email: 'info@greenaward.org', site: SEA_SITE, applyLabel: 'Apply for certification',
    steps: [
      { title: 'Application form', text: 'You fill in the application form for the ship. At least one ship is needed to start.', who: 'you' },
      { title: 'Initial review', text: 'The Green Award Certification Department reviews your application at its desk. Allow at least 2 weeks.', who: 'gaf' },
      { title: 'Office audit', text: 'Two Green Award auditors visit the DOC holder’s office for 2 days. Only for your first ship, then every 3 years.', who: 'gaf', office: true },
      { title: 'Office audit assessment', text: 'The Certification Department assesses the office audit.', who: 'gaf', office: true },
      { title: 'Ship survey', text: 'One Green Award surveyor inspects the ship on board for 1 day.', who: 'gaf' },
      { title: 'Ship survey assessment', text: 'The Certification Department assesses the ship survey.', who: 'gaf' },
      { title: 'Certificates issued', text: 'You receive the office and ship certificates. The ship is then surveyed every year.', who: 'gaf' },
    ],
    programmes: [
      { id: 'ship', name: 'Green Award ship certification', text: 'Ships and ship management companies (DOC holders) that go beyond the regulations.', types: [] },
      {
        id: 'ship-waste', name: 'Ship Waste module', text: 'Verification of one ship against the ship waste criteria of Regulation (EU) 2022/91.', types: [],
        steps: [
          { title: 'Application form', text: 'You fill in the application form for the ship.', who: 'you' },
          { title: 'Review and documents', text: 'Green Award reviews the application and asks the ISM manager, or you on their behalf, for additional documents.', who: 'gaf' },
          { title: 'Onboard verification', text: 'Green Award attends on board to verify the criteria.', who: 'gaf' },
          { title: 'Verification report', text: 'The ISM manager receives the signed verification report, valid for 3 years.', who: 'gaf' },
        ],
      },
    ],
    shipTypes: [
      { id: 'oil', name: 'Oil tanker' }, { id: 'chem', name: 'Chemical tanker' }, { id: 'oilchem', name: 'Oil/chemical tanker' },
      { id: 'lng', name: 'LNG carrier' }, { id: 'lpg', name: 'LPG carrier' }, { id: 'bulk', name: 'Bulk carrier' },
      { id: 'cement', name: 'Bulk carrier (cement carrier)' }, { id: 'gcc', name: 'Bulk carrier (general cargo)' },
      { id: 'cont', name: 'Container carrier' }, { id: 'roro', name: 'Ro-Ro cargo ship' }, { id: 'off', name: 'Offshore supply ship' },
      // Only on the Ship Waste module form.
      { id: 'passenger', name: 'Passenger ship' }, { id: 'other', name: 'Other' },
    ],
    docs: [
      { title: 'Application procedure', text: 'The seven steps from application to certificate.', href: `${SEA_SITE}certificate-holders-ships/certification/` },
      { title: 'Requirements and tariffs', text: 'Requirements per ship type, interactive checklists and the current tariffs.', href: `${SEA_SITE}certificate-holders-ships/certification/requirement-checklist/` },
      { title: 'Surveys and audits', text: 'What the office audit and the ship survey cover, and how often.', href: `${SEA_SITE}certificate-holders-ships/certification/surveys-audits/` },
      { title: 'Benefits and incentives', text: 'Incentives that ports and service providers give certified ships.', href: `${SEA_SITE}certificate-holders-ships/information/` },
      { title: 'Ship Waste module', text: 'Verification for a reduced ship waste fee in EU ports.', href: `${SEA_SITE}services/` },
    ],
    parts: [
      { id: 'basic', name: 'Basic', hint: 'ISM, MARPOL and SOLAS items. Every one must be met.' },
      { id: 'ranking', name: 'Ranking', hint: 'Weighted items with a minimum percentage to reach.' },
      { id: 'visual', name: 'Visual', hint: 'Visual inspection on board (ship survey only).' },
    ],
    validity: 'Certificates are valid for 3 years. Ships have an annual survey and a renewal survey every 3 years; the office has a renewal audit every 3 years.',
  },
  inland: {
    key: 'inland', name: 'Inland shipping', short: 'Inland', unit: 'Vessel', units: 'Vessels',
    idLabel: 'ENI number', idHint: '8 digits, for example 02334567 (terminals: the terminal code)', idPattern: /^(\d{8}|[A-Z]{3}-\d{4})$/,
    audit: 'Inspection', audits: 'Inspections', person: 'Inspector', auditor: 'Auditor',
    email: 'inlandshipping@greenaward.org', site: INLAND_SITE, applyLabel: 'Apply for certification',
    steps: [
      { title: 'Application form', text: 'You send the fully completed application form (aanmeldingsformulier) with the programme of requirements.', who: 'you' },
      { title: 'First checks', text: 'The Green Award Certification Department checks your application.', who: 'gaf' },
      { title: 'Inspection on board', text: 'A Green Award inspector plans and carries out the inspection on board or on site.', who: 'gaf' },
      { title: 'Assessment', text: 'The Certification Department assesses the inspection.', who: 'gaf' },
      { title: 'Certificate issued', text: 'You receive the Green Award certificate, valid for 3 years from the inspection date.', who: 'gaf' },
    ],
    programmes: [
      { id: 'cargo', name: 'Green Award for inland shipping 2023', text: 'Tankers, dry cargo and container ships, barges, vehicle carriers, pushers and other cargo vessels.', types: ['tanker', 'dry', 'container', 'barge', 'vehicle', 'push', 'other'] },
      { id: 'cruise', name: 'Green Award for river cruise ships 2023', text: 'Day passenger vessels and river cruise / hotel ships.', types: ['daypass', 'cruise'] },
      { id: 'terminal', name: 'Green Award for river cruise terminals 2025', text: 'Terminals where river cruise ships berth. A site, not a vessel.', types: ['terminal'] },
    ],
    shipTypes: [
      { id: 'tanker', name: 'Tanker' }, { id: 'dry', name: 'Dry cargo ship' }, { id: 'container', name: 'Container ship' },
      { id: 'barge', name: 'Barge' }, { id: 'vehicle', name: 'Vehicle carrier' }, { id: 'push', name: 'Pusher' },
      { id: 'daypass', name: 'Day passenger vessel' }, { id: 'cruise', name: 'River cruise / hotel ship' }, { id: 'other', name: 'Other' },
      { id: 'terminal', name: 'River cruise terminal' },
    ],
    docs: [
      { title: 'Programme of requirements and tariffs', text: 'Programma van Eisen, the reading guide (leeswijzer) and Tarieven per programme.', href: `${INLAND_SITE}nl/requirements/` },
      { title: 'How to become a certificate holder', text: 'The five steps from application to certificate.', href: `${INLAND_SITE}nl/` },
      { title: 'Certified vessels', text: 'The public list of Green Award certified inland vessels.', href: INLAND_SITE },
      { title: 'Incentives', text: 'Discounts on port dues, products and services for certified vessels.', href: INLAND_SITE },
    ],
    parts: [
      { id: 'a', name: 'A. Engine performance', hint: 'Points per engine, weighted by its share of energy use. A minimum score is needed.' },
      { id: 'b', name: 'B. Additional requirements', hint: 'On-board technical measures and crew behaviour. A minimum score is needed.' },
    ],
    validity: 'The certificate is valid for 3 years from the inspection date. Re-inspect before it expires to keep it.',
  },
};

export const SCHEME_KEYS: SchemeKey[] = ['sea', 'inland'];
export const isSchemeKey = (v: string): v is SchemeKey => v === 'sea' || v === 'inland';
export const typeName = (W: Workspace, id: string) => W.shipTypes.find((t) => t.id === id)?.name ?? id;
export const programmeName = (W: Workspace, id: string) => W.programmes.find((p) => p.id === id)?.name ?? id;
/** The steps an application goes through: the programme's own, or the workspace's certification steps. */
export const stepsFor = (W: Workspace, programme: string) => W.programmes.find((p) => p.id === programme)?.steps ?? W.steps;
export const programmeFor = (W: Workspace, type: string) => W.programmes.find((p) => p.types.includes(type))?.id ?? W.programmes[0].id;
