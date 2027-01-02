/** The GHG label as a coloured chip (UX spec H2): one shade per CO2 level, with CH4 marked. */
export function GhgChip({ label }: { label: string }) {
  const tone = /level 2/i.test(label) ? 'l2' : /level 1/i.test(label) ? 'l1' : 'other';
  return <span className={`ghg-chip ${tone}`} title={`GHG label: ${label}`}>{label.replace(/;\s*/g, ' + ')}</span>;
}
