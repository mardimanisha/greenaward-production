/**
 * Ports offered when planning an audit, with their ISO 3166 two-letter country code. This is reference data, not
 * client records: a port that is not on the list is typed in by hand. The place is stored on the audit as
 * "Port, CC" (for example "Rotterdam, NL").
 */
export interface Port { name: string; cc: string }

export const COUNTRIES: Record<string, string> = {
  AE: 'United Arab Emirates', AT: 'Austria', AU: 'Australia', BE: 'Belgium', BR: 'Brazil', CA: 'Canada', CH: 'Switzerland',
  CN: 'China', CY: 'Cyprus', DE: 'Germany', DK: 'Denmark', EG: 'Egypt', ES: 'Spain', FI: 'Finland', FR: 'France',
  GB: 'United Kingdom', GI: 'Gibraltar', GR: 'Greece', HK: 'Hong Kong', HR: 'Croatia', IE: 'Ireland', IN: 'India',
  IT: 'Italy', JP: 'Japan', KR: 'South Korea', LV: 'Latvia', LT: 'Lithuania', MA: 'Morocco', MT: 'Malta', MY: 'Malaysia',
  NG: 'Nigeria', NL: 'Netherlands', NO: 'Norway', OM: 'Oman', PA: 'Panama', PL: 'Poland', PT: 'Portugal', QA: 'Qatar',
  RO: 'Romania', SA: 'Saudi Arabia', SE: 'Sweden', SG: 'Singapore', TR: 'Türkiye', US: 'United States', ZA: 'South Africa',
};

export const PORTS: Port[] = [
  // Seagoing
  { name: 'Rotterdam', cc: 'NL' }, { name: 'Amsterdam', cc: 'NL' }, { name: 'Vlissingen', cc: 'NL' }, { name: 'Den Helder', cc: 'NL' },
  { name: 'Eemshaven', cc: 'NL' }, { name: 'Antwerp', cc: 'BE' }, { name: 'Zeebrugge', cc: 'BE' }, { name: 'Ghent', cc: 'BE' },
  { name: 'Hamburg', cc: 'DE' }, { name: 'Bremerhaven', cc: 'DE' }, { name: 'Wilhelmshaven', cc: 'DE' }, { name: 'Lübeck', cc: 'DE' },
  { name: 'Le Havre', cc: 'FR' }, { name: 'Marseille', cc: 'FR' }, { name: 'Dunkirk', cc: 'FR' },
  { name: 'Felixstowe', cc: 'GB' }, { name: 'Southampton', cc: 'GB' }, { name: 'London', cc: 'GB' }, { name: 'Immingham', cc: 'GB' },
  { name: 'Milford Haven', cc: 'GB' }, { name: 'Dublin', cc: 'IE' }, { name: 'Gibraltar', cc: 'GI' },
  { name: 'Algeciras', cc: 'ES' }, { name: 'Barcelona', cc: 'ES' }, { name: 'Valencia', cc: 'ES' }, { name: 'Tarragona', cc: 'ES' },
  { name: 'Bilbao', cc: 'ES' }, { name: 'Sines', cc: 'PT' }, { name: 'Lisbon', cc: 'PT' }, { name: 'Genoa', cc: 'IT' },
  { name: 'Trieste', cc: 'IT' }, { name: 'Augusta', cc: 'IT' }, { name: 'Piraeus', cc: 'GR' }, { name: 'Malta Freeport', cc: 'MT' },
  { name: 'Limassol', cc: 'CY' }, { name: 'Istanbul', cc: 'TR' }, { name: 'Constanța', cc: 'RO' }, { name: 'Gdańsk', cc: 'PL' },
  { name: 'Riga', cc: 'LV' }, { name: 'Klaipėda', cc: 'LT' }, { name: 'Gothenburg', cc: 'SE' }, { name: 'Copenhagen', cc: 'DK' },
  { name: 'Aarhus', cc: 'DK' }, { name: 'Stavanger', cc: 'NO' }, { name: 'Bergen', cc: 'NO' }, { name: 'Mongstad', cc: 'NO' },
  { name: 'Helsinki', cc: 'FI' }, { name: 'Port Said', cc: 'EG' }, { name: 'Tanger Med', cc: 'MA' }, { name: 'Jebel Ali', cc: 'AE' },
  { name: 'Fujairah', cc: 'AE' }, { name: 'Ras Tanura', cc: 'SA' }, { name: 'Ras Laffan', cc: 'QA' }, { name: 'Sohar', cc: 'OM' },
  { name: 'Mumbai', cc: 'IN' }, { name: 'Singapore', cc: 'SG' }, { name: 'Port Klang', cc: 'MY' }, { name: 'Hong Kong', cc: 'HK' },
  { name: 'Shanghai', cc: 'CN' }, { name: 'Ningbo', cc: 'CN' }, { name: 'Busan', cc: 'KR' }, { name: 'Yokohama', cc: 'JP' },
  { name: 'Durban', cc: 'ZA' }, { name: 'Lagos', cc: 'NG' }, { name: 'Santos', cc: 'BR' }, { name: 'Balboa', cc: 'PA' },
  { name: 'Houston', cc: 'US' }, { name: 'New York', cc: 'US' }, { name: 'Los Angeles', cc: 'US' }, { name: 'Vancouver', cc: 'CA' },
  { name: 'Melbourne', cc: 'AU' },
  // Inland
  { name: 'Duisburg', cc: 'DE' }, { name: 'Mannheim', cc: 'DE' }, { name: 'Köln', cc: 'DE' }, { name: 'Ludwigshafen', cc: 'DE' },
  { name: 'Nijmegen', cc: 'NL' }, { name: 'Venlo', cc: 'NL' }, { name: 'Dordrecht', cc: 'NL' }, { name: 'Moerdijk', cc: 'NL' },
  { name: 'Basel', cc: 'CH' }, { name: 'Linz', cc: 'AT' }, { name: 'Vienna', cc: 'AT' }, { name: 'Strasbourg', cc: 'FR' },
  { name: 'Liège', cc: 'BE' },
];

/** Joins a port and country code the way the audit stores them: "Rotterdam, NL", or just the port. */
export const formatPlace = (port: string, cc: string) => {
  const p = port.trim();
  const c = cc.trim().toUpperCase();
  return p ? (c ? `${p}, ${c}` : p) : '';
};

/** Splits a stored place back into port and country code. A place typed before this field existed stays whole as the port. */
export function parsePlace(place: string | null | undefined): { port: string; cc: string } {
  const s = (place ?? '').trim();
  const m = /^(.*),\s*([A-Za-z]{2})$/.exec(s);
  return m ? { port: m[1].trim(), cc: m[2].toUpperCase() } : { port: s, cc: '' };
}

/** Ports and countries an administrator added on top of the lists above. */
export interface ExtraPlaces { ports: Port[]; countries: Record<string, string> }

/** The ports offered: the list above plus the ones an administrator added. */
export const portsWith = (extra?: ExtraPlaces) => [...PORTS, ...(extra?.ports ?? []).filter((p) => !PORTS.some((x) => x.cc === p.cc && x.name.toLowerCase() === p.name.toLowerCase()))];
/** Country names by code: the list above plus the ones an administrator added. */
export const countriesWith = (extra?: ExtraPlaces): Record<string, string> => ({ ...COUNTRIES, ...(extra?.countries ?? {}) });

/** The listed port with this name (case ignored), if there is one. */
export const findPort = (name: string, extra?: ExtraPlaces) => {
  const n = name.trim().toLowerCase();
  return n ? portsWith(extra).find((p) => p.name.toLowerCase() === n) : undefined;
};
