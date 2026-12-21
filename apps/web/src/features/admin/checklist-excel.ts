/** The working document of a checklist version: every requirement in its order, with columns to write proposals in. */
import { elKey, secKey, type BankIndex, type Checklist } from '@gaf/checklist-schema';
import { questionsOf } from '@/lib/checklists';
import { fmtDate, TODAY } from '@/lib/format';
import { atName, shipList, typeName, type SchemeConfig } from '@/lib/schemes';
import { downloadXlsx, type Cell, type Sheet } from '@/lib/xlsx';

export function exportChecklist(S: SchemeConfig, ix: BankIndex, c: Checklist) {
  const sea = S.key === 'sea';
  type Col = Sheet['columns'][number] & { of?: (q: ReturnType<typeof questionsOf>[number], i: number) => Cell };
  const cols: Col[] = [
    { title: 'No.', width: 6, of: (_, i) => i + 1 },
    ...(sea ? [{ title: 'Part', width: 10, of: (q) => S.parts.find((p) => p.id === q.type)?.name ?? q.type }] as Col[] : []),
    { title: 'Section', width: 26, of: (q) => { const s = sea ? ix.sec.get(secKey(q)) : ix.el.get(elKey(q)); return s ? `${s.code} ${s.name}` : q.section; } },
    { title: 'Element', width: 28, of: (q) => { if (!sea) return q.subElement; const e = ix.el.get(elKey(q)); return e ? `${e.code} ${e.name}` : q.element; } },
    { title: 'Code', width: 11, of: (q) => q.code },
    { title: 'Requirement', width: 60, of: (q) => q.text },
    { title: 'Question interpretation', width: 40, of: (q) => q.interpretation },
    ...(sea ? [{ title: 'Inspection focus', width: 30, of: (q) => q.guidance }] as Col[] : []),
    { title: 'Points', width: 8, of: (q) => (q.type === 'ranking' ? q.points ?? 0 : null) },
    { title: sea ? 'Element maximum' : 'Section maximum', width: 11, of: (q) => c.limits[elKey(q)]?.max },
    ...(sea ? [
      { title: 'Element minimum', width: 11, of: (q) => c.limits[elKey(q)]?.min },
      { title: 'Interview', width: 24, of: (q) => (q.interview?.length ? q.interview : ix.el.get(elKey(q))?.roles ?? []).join(', ') },
    ] as Col[] : []),
    { title: 'Applies to', width: 22, of: (q) => shipList(S, q.ship) },
    { title: 'Tags', width: 18, of: (q) => (q.tags ?? []).join(', ') },
    { title: 'Proposal', width: 12, input: true, options: ['Keep', 'Change', 'Move', 'Remove', 'Add'] },
    { title: 'Proposed text', width: 50, input: true },
    { title: 'Proposed points', width: 10, input: true },
    { title: 'Comment', width: 36, input: true },
  ];
  const info: Cell[][] = [
    ['Checklist', c.name], ['Version', c.version], [`${S.audit} types`, c.auditTypes.map((a) => atName(S, a)).join(', ')], [`${S.unit} types`, c.shipTypes.map((t) => typeName(S, t)).join(', ')],
    ['Published', fmtDate(c.published)], ['Requirements', c.items.length], ['Exported on', fmtDate(TODAY)],
    ['How to use', 'Write proposals in the yellow columns. To add a requirement, use an empty row at the bottom and choose Add. This file is a working document: nothing in it changes the checklist. Agreed changes are made in the question bank and the checklist builder.'],
    ...(!sea && c.engine ? [['Part A', 'Engine performance is a fixed module of every Inland checklist and is not in this list.']] : []),
  ];
  downloadXlsx(`${c.name.replace(/[^\w]+/g, '-').replace(/^-|-$/g, '')}-v${c.version.replace(/\s+/g, '-')}.xlsx`, [
    { name: 'Checklist', columns: cols, rows: questionsOf(ix, c).map((q, i) => cols.map((x) => x.of?.(q, i))) },
    { name: 'About', columns: [{ title: 'About this file', width: 20 }, { title: '', width: 90 }], rows: info },
  ]);
}
