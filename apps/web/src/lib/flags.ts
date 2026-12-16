/** Country name → ISO 3166-1 alpha-2 code, for showing flags. Names come from the register as typed, so common variants are matched too. */
const ALIASES: Record<string, string> = {
  'hong kong': 'HK', 'hong kong, china': 'HK', 'united states of america': 'US', 'usa': 'US', 'uk': 'GB', 'great britain': 'GB',
  'republic of singapore': 'SG', 'russian federation': 'RU', 'korea, republic of': 'KR', 'republic of korea': 'KR', 'south korea': 'KR',
  'the netherlands': 'NL', 'holland': 'NL', 'uae': 'AE', 'viet nam': 'VN', 'czech republic': 'CZ', 'turkey': 'TR', 'türkiye': 'TR',
};
let byName: Map<string, string> | null = null;

export function countryCode(name: string | null | undefined): string | null {
  const key = (name ?? '').trim().toLowerCase();
  if (!key) return null;
  if (ALIASES[key]) return ALIASES[key];
  if (!byName) {
    byName = new Map();
    const dn = new Intl.DisplayNames('en', { type: 'region' });
    for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
      const code = String.fromCharCode(a, b);
      try { const n = dn.of(code); if (n && n !== code && !byName.has(n.toLowerCase())) byName.set(n.toLowerCase(), code); } catch { /* not a region */ }
    }
  }
  return byName.get(key.replace(/^the /, '')) ?? null;
}
