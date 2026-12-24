import PDFDocument from 'pdfkit';
import { WASTE_CRITERIA, type WasteRecord } from '@gaf/checklist-schema';
import { drawLogo, drawSignature, pdfText, signerName } from '../certificates/certificate-pdf';

const mm = (v: number) => (v * 72) / 25.4;
const W = mm(210), H = mm(297);
const INK = '#14212B', LINE = '#55585A', GREEN = '#C6DEAE', SAND = '#DED9C5', GREY = '#EEECE7', TAUPE = '#C4B59A';
const dmy = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${ymd.slice(0, 4)}`;

export const wasteReportName = (r: Pick<WasteRecord, 'imo' | 'issued'>) => `ship-waste-report-${r.imo}-${r.issued}.pdf`;

/** The verification report on one A4 page, after Green Award's template "SWM SSR" (version 1.4): the same wording, table and signatory. */
export function renderWasteReport(r: WasteRecord): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 0, info: { Title: `Ship waste verification report, IMO ${r.imo}`, Author: 'Green Award Foundation' } });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (b: Buffer) => chunks.push(b));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  // The paper's coloured corner shapes.
  doc.path(`M 0 ${mm(245)} L ${mm(92)} ${mm(283)} L ${mm(92)} ${H} L 0 ${H} Z`).fill(SAND);
  doc.path(`M ${mm(57)} ${mm(260)} L ${mm(99)} ${mm(240)} L ${W} ${mm(217)} L ${W} ${H} L ${mm(47)} ${H} Z`).fill(GREY);
  doc.path(`M ${mm(57)} ${mm(260)} L ${mm(92)} ${mm(283)} L ${mm(92)} ${H} L ${mm(47)} ${H} Z`).fill(TAUPE);
  drawLogo(doc, 165, 10, 20);

  const put = (t: string, x: number, y: number, o: PDFKit.Mixins.TextOptions & { bold?: boolean; size?: number } = {}) => {
    const { bold, size = 10, ...rest } = o;
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(INK).text(pdfText(t), x, y, rest);
  };
  put('Verification report – REGULATION (EU) 2022/91', 0, mm(40), { bold: true, size: 14, width: W, align: 'center', underline: true });
  put(`Ship name, IMO number:  ${r.name ?? '–'}, ${r.imo}`, mm(37), mm(50), { bold: true, width: mm(140) });
  put('This is to certify that the subject vessel is checked and verified by Green Award for compliance with the following mandatory and optional criteria referred to in Article 1(1) & Article 1(2), respectively of the REGULATION (EU) 2022/91:', mm(37), mm(58), { size: 9, width: mm(130) });

  const x = mm(26.5), nr = mm(10), text = mm(122), result = mm(25), full = nr + text + result;
  let y = mm(74);
  doc.lineWidth(0.6).strokeColor(LINE);
  doc.rect(x, y, full, mm(9)).stroke();
  put('List of criteria based on Regulation (EU) 2022/91', x, y + mm(2.7), { bold: true, size: 10.5, width: full, align: 'center' });
  y += mm(9);
  const row = (h: number, n: string, t: string, res: string, head = false) => {
    doc.rect(x, y, nr, h).fillAndStroke(GREEN, LINE);
    doc.rect(x + nr, y, text, h).stroke();
    doc.rect(x + nr + text, y, result, h).stroke();
    const middle = (s: string, width: number, size: number) => {
      doc.font(head ? 'Helvetica-Bold' : 'Helvetica').fontSize(size);
      return y + (h - doc.heightOfString(pdfText(s), { width })) / 2;
    };
    put(n, x, middle(n, nr, 9.5), { bold: true, size: 9.5, width: nr, align: 'center' });
    put(t, x + nr + 5, middle(t, text - 10, 9), { bold: head, size: 9, width: text - 10 });
    put(res, x + nr + text, middle(res, result, 9.5), { bold: true, size: 9.5, width: result, align: 'center' });
    y += h;
  };
  row(mm(9), 'Nr.', 'Criteria', 'Compliance', true);
  for (const c of WASTE_CRITERIA) {
    doc.font('Helvetica').fontSize(9);
    const h = Math.max(mm(9.5), doc.heightOfString(pdfText(c.text), { width: text - 10 }) + mm(4));
    row(h, String(c.n), c.text, r.met.includes(c.n) ? 'Yes' : r.na.includes(c.n) ? 'N/A' : 'No');
  }

  put(`Issue date:  ${r.issued ? dmy(r.issued) : ''}`, mm(28), mm(245));
  put(`Expiry date:  ${r.validUntil ? dmy(r.validUntil) : ''}`, mm(28), mm(251));
  doc.moveTo(mm(125), mm(243)).lineTo(mm(183), mm(243)).lineWidth(0.5).strokeColor(INK).stroke();
  drawSignature(doc, mm(128), mm(244), mm(50), mm(17));
  put('Green Award Foundation', mm(100), mm(245), { width: mm(83), align: 'right' });
  put(`${signerName('waste')} / Executive Director`, mm(100), mm(251), { width: mm(83), align: 'right' });
  put('Westerkade 7b, 3016 CL Rotterdam, Netherlands', mm(28), mm(279), { size: 8, lineBreak: false });
  put('www.greenaward.org', mm(28), mm(283), { size: 8, lineBreak: false });
  put('Ref. Code: SWM SSR / 20-03-2023 Version 1.4', mm(100), mm(282), { size: 7, width: mm(85), align: 'right' });
  doc.end();
  return done;
}
