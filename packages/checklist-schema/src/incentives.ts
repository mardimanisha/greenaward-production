/**
 * Incentive providers: the ports and service providers that give Green Award certified ships an incentive. The fields follow
 * Green Award's own list on greenaward.org, which is kept per workspace: the same provider can offer something else in Inland.
 */
import type { SchemeKey } from './index';

export const INCENTIVE_KINDS = ['Port', 'Service provider'] as const;
export type IncentiveKind = (typeof INCENTIVE_KINDS)[number];
/** What a Seagoing incentive can be for. Inland incentives are for all vessels, so they have none. */
export const INCENTIVE_SHIP_TYPES = ['Bulk carriers', 'Chemical tankers', 'Container carriers', 'LNG carriers', 'LPG carriers', 'Oil tankers', 'Ro-Ro cargo ship', 'Offshore supply ship', 'Incentive providers'] as const;

export interface IncentiveProvider {
  id: string; scheme: SchemeKey; name: string; kind: IncentiveKind;
  /** What a certified ship gets, one line per line. */
  incentive: string;
  shipTypes: string[];
  /** Postal address, one line per line, without the country. */
  address?: string; country?: string; phone?: string; website?: string; contact?: string;
  /** Anything else that goes with the address, such as a second office. */
  info?: string;
  /** Where the monthly certificate changes go, when `amendments` is on. */
  email?: string; amendments: boolean;
  /** Still gives the incentive. */
  active: boolean;
  /** For Green Award only. */
  note?: string;
  updatedOn: string; updatedBy: string;
  /** Goes up with every change, so two people cannot overwrite each other. */
  version: number;
}
