import type { SchemeKey } from '@gaf/checklist-schema';

/**
 * More data about a ship, as kept in the Access database: tonnage, dimensions, call sign and the like. Kept in the
 * console (this browser) until the Green Award service stores them.
 */
export const SHIP_FIELDS: Record<SchemeKey, { key: string; label: string; numeric?: boolean; hint?: string }[]> = {
  sea: [
    { key: 'gt', label: 'Gross tonnage', numeric: true, hint: 'Also used by the tariff rules for invoices.' },
    { key: 'dwt', label: 'Deadweight (t)', numeric: true },
    { key: 'callSign', label: 'Call sign' },
    { key: 'mmsi', label: 'MMSI', numeric: true },
    { key: 'registry', label: 'Port of registry' },
    { key: 'classSociety', label: 'Classification society' },
    { key: 'pandi', label: 'P&I club' },
    { key: 'ism', label: 'ISM manager (DOC holder)' },
    { key: 'tech', label: 'Technical manager' },
    { key: 'yard', label: 'Shipyard' },
    { key: 'loa', label: 'Length overall (m)', numeric: true },
    { key: 'beam', label: 'Breadth (m)', numeric: true },
  ],
  inland: [
    { key: 'tonnage', label: 'Tonnage (t)', numeric: true },
    { key: 'loa', label: 'Length (m)', numeric: true },
    { key: 'beam', label: 'Breadth (m)', numeric: true },
    { key: 'draught', label: 'Draught (m)', numeric: true },
    { key: 'power', label: 'Engine power (kW)', numeric: true },
    { key: 'passengers', label: 'Passengers or beds', numeric: true },
    { key: 'registry', label: 'Place of registry' },
    { key: 'yard', label: 'Shipyard' },
  ],
};

export type ShipDetails = Record<string, string> & { updatedBy?: string; updatedOn?: string };
