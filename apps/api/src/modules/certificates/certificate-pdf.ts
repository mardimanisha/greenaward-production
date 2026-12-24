import PDFDocument from 'pdfkit';
import { brandFile } from './brand-files';
import { LOGO_SHAPES } from './green-award-logo';

/** What a certificate PDF shows: one version of one certificate. Dates are yyyy-mm-dd. */
export interface CertificatePdf {
  scheme: 'sea' | 'inland';
  scope: 'ship' | 'office';
  number: string;
  /** The ship's name, or the company's for an office certificate. */
  holder: string;
  /** Ship certificates: IMO number (Seagoing) or ENI number (Inland). */
  shipRef?: string | null;
  /** Ship certificates: the company that manages the ship. */
  company?: string | null;
  /** Ship certificates: the registered owner; the managing company when the register has no other. */
  owner?: string | null;
  /** Office certificates: the company's address, one line per line. */
  address?: string | null;
  level?: string | null;
  /** Inland: the Platinum labels, each shown as its own seal. */
  platinum?: string[];
  /** Seagoing ships: one intermediate survey instead of two annual ones. */
  intermediate?: boolean;
  /** Seagoing ships: the completed annual surveys since issue, oldest first, for the endorsement block. */
  surveys?: { date: string; place?: string | null; surveyor?: string | null }[];
  issued: string;
  /** The expiry date, or the extended date when the certificate was extended. */
  validUntil: string;
  version: number;
  /** Set when the certificate was withdrawn: the PDF then says so across the top. */
  withdrawn?: string | null;
}

/** GA-S-2026-0001-v1.pdf: the certificate number and its version. */
export const certificatePdfName = (number: string, version: number) => `${number}-v${version}.pdf`;

/*
 * The layout is that of Green Award's document "Certificate specifications" (A4; 30 mm left margin, 140 mm text width; the
 * holder in bold 24 pt; label and value rows 28 pt apart; body text 9 pt on 14 pt; a 0.5 pt signature line of 65 mm; seals of
 * 35 mm) on its background artwork. Seagoing certificates always carry the silver seal. The wording is that of the current
 * Seagoing ship, Seagoing office and Inland ship certificates. Helvetica stands in for Univers, which cannot be embedded
 * without a licence.
 */
const mm = (v: number) => (v * 72) / 25.4;
const W = mm(210), H = mm(297);
const LEFT = mm(30), TEXT_W = mm(140), RIGHT = LEFT + TEXT_W;
/** Values sit centred on the middle of the text width, clear of the labels. */
const VALUE_X = mm(62), VALUE_W = mm(76);
const INK = '#000000', MUTED = '#55697A', BAD = '#B42318';
const REGULAR = 'Helvetica', BOLD = 'Helvetica-Bold';
const FOUNDATION = 'Green Award Foundation';
/** The name on the example certificates of each workspace; the waste report has its own. */
const DIRECTOR = { sea: 'J.A.A.J. Fransen', inland: 'S. Sachdeva' } as const;
/** Who signs: CERTIFICATE_SIGNER when it is set (the current Executive Director), or else the name on the examples. */
export const signerName = (scheme: 'sea' | 'inland' | 'waste') => process.env.CERTIFICATE_SIGNER?.trim() || (scheme === 'sea' ? DIRECTOR.sea : DIRECTOR.inland);
/** The Executive Director's signature (assets/brand/ed-signature.png, blue on transparent), standing on the line at x, y. */
export function drawSignature(doc: PDFKit.PDFDocument, x: number, y: number, width: number, height: number) {
  const file = brandFile('ed-signature.png');
  if (file) doc.image(file, x, y - height, { fit: [width, height], align: 'center', valign: 'bottom' });
}

/** dd/mm/yyyy, as on Green Award's certificates. */
const dmy = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${ymd.slice(0, 4)}`;

/** The built-in PDF fonts only have Western European letters: others lose their accent, or become "?". */
const WIN_ANSI_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
export const pdfText = (s: string) => [...s.normalize('NFC')].map((ch) => {
  const code = ch.codePointAt(0)!;
  if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || WIN_ANSI_EXTRA.has(ch) || ch === '\n') return ch;
  const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
  return base && [...base].every((b) => b.codePointAt(0)! <= 0xff) ? base : '?';
}).join('');

/** The wording under the rows, per workspace and scope. */
function statements(c: CertificatePdf): string[] {
  if (c.scheme === 'inland') {
    return [
      'has been assessed and is found to be in compliance with the Green Award requirements for inland shipping. Green Award certification demonstrates proactive implementation of measures to protect the environment.',
      `A Green Award ${c.scope === 'office' ? 'office' : 'ship'} certificate is issued under the regulations of the Green Award Foundation.`,
    ];
  }
  return [
    'has been assessed and is found to be in compliance with the Green Award requirements.',
    'Green Award certification demonstrates proactive implementation of industry best practice and internationally accepted (current and developing) legislation in safety in operations, quality management, ship arrangements and protection of the environment.',
    c.scope === 'office'
      ? 'A Green Award office certificate is issued under the regulations of the Green Award Foundation. These regulations can be found on www.greenaward.org.'
      : 'A Green Award ship certificate is only valid subject to the Green Award Office certificate for the owner/manager remaining valid and is issued under the regulations of the Green Award Foundation.',
  ];
}

/** The label and value rows under the holder's name. */
function rows(c: CertificatePdf): [string, string][] {
  const out: [string, string][] = [];
  if (c.scope === 'office') {
    if (c.address?.trim()) out.push(['Residing at', c.address.trim()]);
  } else {
    if (c.owner || c.company) out.push(['Owned by', (c.owner || c.company)!]);
    if (c.company) out.push(['Managed by', c.company]);
    if (c.shipRef) out.push([c.scheme === 'sea' ? 'IMO number' : 'ENI', c.shipRef]);
  }
  out.push(['Certificate number', c.number]);
  if (c.scheme === 'inland' && c.level) out.push(['Level', c.level]);
  return out;
}

/** The logo band on the right edge: the navy square 30 mm wide from x 180 mm, top at 118.8 mm, the swoosh fading out to the left. */
export function drawLogo(doc: PDFKit.PDFDocument, x = 180, y = 118.8, width = 30) {
  const s = mm(width) / 94;
  doc.save().translate(mm(x) - 84 * s, mm(y)).scale(s);
  for (const shape of LOGO_SHAPES) {
    if (shape.fill === 'swoosh') {
      // The SVG's gradient runs on the swoosh's bounding box (x 0.2 to 178, y 58 to 102): blue at 54 %, clear at the left.
      const g = doc.linearGradient(95.9, 84, 0.2, 84);
      g.stop(0, '#0081C5', 1).stop(1, '#0081C5', 0);
      doc.path(shape.d).fill(g, 'even-odd');
    } else {
      doc.path(shape.d).fill(shape.fill);
    }
  }
  doc.restore();
}

/** The paper: Green Award's certificate artwork, with the CERTIFICATE heading, the waves and the logo band. */
function drawPaper(doc: PDFKit.PDFDocument) {
  const art = brandFile('certificate-background.jpg');
  if (art) { doc.image(art, 0, 0, { width: W, height: H }); return; }
  // The file is missing: the same colours and logo, so a certificate can still be sent.
  const wash = doc.linearGradient(0, 0, 0, H);
  wash.stop(0, '#E8F1FA').stop(0.55, '#F0F4EE').stop(1, '#F9F8E4');
  doc.rect(0, 0, W, H).fill(wash);
  doc.font(REGULAR).fontSize(48).fillColor('#FFFFFF').text('CERTIFICATE', 0, mm(20), { width: W, align: 'center', characterSpacing: 13, lineBreak: false });
  drawLogo(doc);
}

/** Text running round a circle, centred on the given angle (degrees, 0 = top, clockwise). `inward` sets the letters' feet towards the centre. */
function circleText(doc: PDFKit.PDFDocument, text: string, cx: number, cy: number, r: number, centre: number, size: number, bottom = false, color = '#FFFFFF', spacing = 0.8) {
  doc.font(BOLD).fontSize(size).fillColor(color);
  const widths = [...text].map((ch) => doc.widthOfString(ch) + spacing);
  const total = widths.reduce((a, b) => a + b, 0);
  let pos = -total / 2;
  [...text].forEach((ch, i) => {
    const mid = pos + widths[i] / 2; pos += widths[i];
    const ang = centre + (bottom ? -1 : 1) * (mid / r) * (180 / Math.PI);
    doc.save().translate(cx, cy).rotate(ang).translate(0, -r);
    if (bottom) doc.rotate(180);
    doc.text(ch, -widths[i] / 2, bottom ? 0 : -size * 0.72, { lineBreak: false });
    doc.restore();
  });
}

/** The mark of the logo: the white parts above the words. One shape holds parts of both, so the parts in the words are left out. */
const MARK = {
  parts: LOGO_SHAPES.filter((s) => s.fill === '#FEFEFE')
    .map((s) => s.d.split(/(?=M)/).filter((d) => Number(/,(-?[\d.]+)/.exec(d)![1]) < 80).join('')).filter(Boolean),
  x: 124.3, y: 45.6, width: 66.2,
};
function drawMark(doc: PDFKit.PDFDocument, cx: number, cy: number, width: number, color: string, opacity = 1) {
  const s = width / MARK.width;
  doc.save().translate(cx - MARK.x * s, cy - MARK.y * s).scale(s).fillOpacity(opacity);
  for (const d of MARK.parts) doc.path(d).fill(color, 'nonzero');
  doc.restore();
}

/** A gradient across a circle, as light over metal. */
function metal(doc: PDFKit.PDFDocument, cx: number, cy: number, r: number, stops: readonly string[]) {
  const g = doc.linearGradient(cx - r, cy - r, cx + r, cy + r);
  [0, 0.3, 0.5, 0.72, 1].forEach((at, i) => g.stop(at, stops[i]!));
  return g;
}
const LEVEL_METAL: Record<string, { stops: readonly string[]; ink: string }> = {
  Bronze: { stops: ['#8F5F48', '#E6BFA8', '#A9745A', '#F0D3C1', '#83543F'], ink: '#6B4231' },
  Silver: { stops: ['#7B8288', '#E4E8EB', '#9BA2A8', '#F3F5F6', '#70777D'], ink: '#5B6268' },
  Gold: { stops: ['#9C7418', '#F3DC86', '#C49A2B', '#FBEEB0', '#8A6512'], ink: '#74540C' },
};

/** The medal of an Inland level, in its own colour. The same drawing as apps/web/public/brand/seal-*.svg. */
function drawLevelSeal(doc: PDFKit.PDFDocument, level: string, cx: number, cy: number, r: number) {
  const m = LEVEL_METAL[level];
  if (!m) return;
  const u = r / 17.5;
  doc.save();
  doc.circle(cx, cy, 17.2 * u).fill('#FFFFFF');
  doc.lineWidth(0.3 * u).circle(cx, cy, 17.2 * u).stroke(metal(doc, cx, cy, r, m.stops));
  doc.circle(cx, cy, 15 * u).fill(metal(doc, cx, cy, 15 * u, m.stops));
  doc.lineWidth(0.22 * u).strokeOpacity(0.55).circle(cx, cy, 12.6 * u).stroke(m.ink);
  doc.restore();
  drawMark(doc, cx + 0.16 * u, cy - 2.14 * u, 14 * u, '#FFFFFF', 0.7);
  drawMark(doc, cx, cy - 2.3 * u, 14 * u, m.ink, 0.8);
  doc.font(BOLD).fontSize(1.9 * u).fillColor(m.ink).text('GREEN AWARD', cx - r, cy + 6.5 * u, { width: 2 * r, align: 'center', characterSpacing: 0.12 * u, lineBreak: false });
}

/** The seal of a Platinum label: its name along the bottom, in blue (Propulsion) or navy (Operations). */
function drawPlatinumSeal(doc: PDFKit.PDFDocument, label: string, cx: number, cy: number, r: number) {
  const u = r / 17.5, grey = '#80868C', color = label === 'Operations' ? '#003767' : '#0081C5';
  doc.save();
  doc.circle(cx, cy, 17.4 * u).fill('#FFFFFF');
  doc.lineWidth(1.9 * u).circle(cx, cy, 14.2 * u).stroke(metal(doc, cx, cy, r, ['#9AA0A6', '#DFE3EA', '#B4B8BD', '#EEF1F6', '#A3A8AE']));
  for (const [x, c] of [[cx - 11.2 * u, color], [cx + 11.2 * u, grey]] as const) {
    doc.lineWidth(0.28 * u);
    for (const a of [0, 45, 90, 135].map((d) => (d * Math.PI) / 180)) doc.moveTo(x - u * Math.cos(a), cy - u * Math.sin(a)).lineTo(x + u * Math.cos(a), cy + u * Math.sin(a)).stroke(c);
  }
  doc.restore();
  drawMark(doc, cx, cy - 1.3 * u, 9.4 * u, '#8D9298');
  doc.font(BOLD).fontSize(1.3 * u).fillColor('#8D9298').text('GREEN AWARD', cx - r, cy + 4.6 * u, { width: 2 * r, align: 'center', lineBreak: false });
  circleText(doc, 'PLATINUM', cx, cy, 10.5 * u, 0, 2.1 * u, false, grey, 2.1 * u);
  circleText(doc, label.toUpperCase(), cx, cy, 12 * u, 180, 2.1 * u, true, color, 1.4 * u);
}

/** Writes text with its capital letters' top at y (Helvetica's ascender equals its cap height) and answers its height. */
function put(doc: PDFKit.PDFDocument, text: string, x: number, y: number, opts: PDFKit.Mixins.TextOptions & { font?: string; size?: number; color?: string } = {}) {
  const { font = REGULAR, size = 9, color = INK, ...rest } = opts;
  doc.font(font).fontSize(size).fillColor(color);
  const t = pdfText(text);
  const height = doc.heightOfString(t, { lineGap: 0, ...rest });
  doc.text(t, x, y, { lineGap: 0, ...rest });
  return height;
}

/** The surveyor's endorsement block of a Seagoing ship certificate: filled in and signed on board. */
function drawSurveys(doc: PDFKit.PDFDocument, intermediate: boolean, top: number, surveys: NonNullable<CertificatePdf['surveys']>) {
  const cols = intermediate ? ['Intermediate survey'] : ['Annual 1', 'Annual 2', 'Intermediate survey*'];
  const colX = (i: number) => LEFT + mm(30) + i * mm(37.5), colW = mm(35), row = mm(6.4);
  cols.forEach((label, i) => put(doc, label, colX(i), top, { size: 9, width: colW, align: 'center' }));
  const lines = ['Date', 'Place', 'Surveyor'];
  const line = (r: number) => top + mm(3) + (r + 1) * row;
  doc.save().lineWidth(0.5).strokeColor(MUTED);
  lines.forEach((label, r) => {
    put(doc, label, LEFT, line(r) - 9, { size: 9 });
    doc.moveTo(LEFT, line(r)).lineTo(LEFT + mm(27), line(r)).stroke();
    cols.forEach((_, i) => doc.moveTo(colX(i), line(r)).lineTo(colX(i) + colW, line(r)).stroke());
  });
  doc.restore();
  // What the completed surveys filled in: the first goes under Annual 1 (or the one intermediate survey), the second under Annual 2.
  surveys.slice(0, intermediate ? 1 : 2).forEach((sv, i) => {
    [dmy(sv.date), sv.place ?? '', sv.surveyor ?? ''].forEach((text, r) => {
      if (!text) return;
      const t = pdfText(text);
      let size = 8.5;
      doc.font(BOLD);
      while (size > 5.5 && doc.fontSize(size).widthOfString(t) > colW) size -= 0.5;
      put(doc, t, colX(i), line(r) - 9, { font: BOLD, size, width: colW, align: 'center', lineBreak: false });
    });
  });
  // The note stands to the right of the seal.
  const x = mm(67), width = mm(103);
  const h = put(doc, 'Certification is subject to verification during supplementary Green Award survey(s) as above. For the Green Award regulations see www.greenaward.org.', x, mm(256.5), { size: 6.5, width, lineGap: 1 });
  if (!intermediate) put(doc, '*After the initial certification period of three years, the Bureau may agree to carry out one intermediate survey instead of two annual surveys.', x, mm(256.5) + h + 1, { size: 6.5, width, lineGap: 1 });
}

/** One A4 page: the Green Award certificate for one version. */
export function renderCertificatePdf(c: CertificatePdf): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4', margin: 0, autoFirstPage: true,
    info: { Title: `Green Award certificate ${c.number}`, Author: FOUNDATION, Subject: `${pdfText(c.holder)}, version ${c.version}`, Creator: 'Green Award certification platform' },
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (b: Buffer) => chunks.push(b));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  drawPaper(doc);

  if (c.withdrawn) {
    const text = `WITHDRAWN FROM ${dmy(c.withdrawn)}: THIS CERTIFICATE IS NO LONGER VALID`;
    doc.save().lineWidth(1.2).strokeColor(BAD).rect(LEFT, mm(36), TEXT_W, mm(7)).stroke().restore();
    put(doc, text, LEFT, mm(38.3), { font: BOLD, size: 9, color: BAD, width: TEXT_W, align: 'center' });
  }

  put(doc, 'This is to certify that', LEFT, mm(47), { width: TEXT_W, align: 'center' });
  // The holder in 24 pt, smaller for a long name so that it stays on one or two lines.
  const holder = pdfText(c.holder);
  doc.font(BOLD);
  let size = 24;
  while (size > 14 && doc.fontSize(size).widthOfString(holder) > TEXT_W) size -= 1;
  const holderH = put(doc, holder, LEFT, mm(76), { font: BOLD, size, width: TEXT_W, align: 'center' });

  const gap = 14 - doc.font(REGULAR).fontSize(9).currentLineHeight(true);
  let y = Math.max(mm(113.5), mm(76) + holderH + mm(10));
  for (const [label, value] of rows(c)) {
    put(doc, label, LEFT, y + 0.7, { size: 9 });
    const h = put(doc, value, VALUE_X, y, { font: BOLD, size: 10, width: VALUE_W, align: 'center', lineGap: 14 - doc.font(BOLD).fontSize(10).currentLineHeight(true) });
    y += Math.max(28, h + 14);
  }
  // The wording in the same rhythm: 14 pt lines, a blank line between paragraphs.
  for (const p of statements(c)) y += Math.round(put(doc, p, LEFT, y, { size: 9, width: TEXT_W, lineGap: gap }) / 14) * 14 + 14;

  // The dates on the left; on the right the 65 mm signature line with the foundation and the Executive Director under it.
  const seaShip = c.scheme === 'sea' && c.scope === 'ship';
  const sign = Math.max(mm(seaShip ? 207 : 214.6), Math.min(y + mm(7), mm(seaShip ? 207 : 232)));
  const lineX = LEFT + mm(70);
  doc.save().lineWidth(0.5).strokeColor(INK).moveTo(lineX, sign).lineTo(lineX + mm(65), sign).stroke().restore();
  drawSignature(doc, lineX + mm(6), sign + mm(1.5), mm(53), mm(seaShip ? 15 : 19));
  const under = sign + 14 - 9 * 0.718;
  [FOUNDATION, signerName(c.scheme), 'Executive Director'].forEach((t, i) => put(doc, t, lineX, under + i * 14, { font: BOLD, size: 9 }));
  [['Issue date: ', c.issued], ['Expiry date: ', c.validUntil]].forEach(([label, on], i) => {
    put(doc, label!, LEFT, under + i * 14, { size: 9 });
    const w = doc.font(REGULAR).fontSize(9).widthOfString(label!);
    put(doc, dmy(on!), LEFT + w, under + i * 14, { font: BOLD, size: 9 });
  });
  if (seaShip) drawSurveys(doc, !!c.intermediate, sign + mm(19.5), c.surveys ?? []);

  // Seals of 35 mm, 5 mm apart, 10 mm from the bottom: silver for every Seagoing certificate; Inland the level and its Platinum labels.
  const r = mm(17.5), cy = H - mm(10) - r;
  const inlandShip = c.scheme === 'inland' && c.scope === 'ship';
  const seals: ((x: number) => void)[] = inlandShip
    ? [...(c.level && LEVEL_METAL[c.level] ? [(x: number) => drawLevelSeal(doc, c.level!, x, cy, r)] : []), ...(c.platinum ?? []).map((l) => (x: number) => drawPlatinumSeal(doc, l, x, cy, r))]
    : [(x: number) => drawLevelSeal(doc, 'Silver', x, cy, r)];
  seals.forEach((draw, i) => draw(mm(27.5) + r + i * mm(40)));

  // Which version this is, in small type under the seals.
  const version = c.version > 1 ? `Certificate ${c.number}, version ${c.version}. This version replaces the earlier versions.` : `Certificate ${c.number}, version 1.`;
  put(doc, version, LEFT, mm(288.6), { size: 6, color: MUTED, width: RIGHT - LEFT });

  doc.end();
  return done;
}
