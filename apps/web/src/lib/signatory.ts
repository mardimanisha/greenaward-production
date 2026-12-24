import type { SchemeKey } from '@gaf/checklist-schema';
import type { OpsState } from './ops-store';

/** The Executive Director whose name and signature go on certificates and on the ship waste report. */
export interface Signatory { name: string; image?: string; by: string; on: string }

/** The names on the example certificates, until the current name is entered in Settings. */
const DEFAULT_NAME: Record<SchemeKey, string> = { sea: 'J.A.A.J. Fransen', inland: 'S. Sachdeva' };
export const WASTE_SIGNER = 'S. Sachdeva';

export const signatoryOf = (scheme: SchemeKey | 'waste', ops: OpsState): { name: string; image?: string } => ({
  name: ops.signatory?.name || (scheme === 'waste' ? WASTE_SIGNER : DEFAULT_NAME[scheme]), image: ops.signatory?.image,
});

const load = (file: File) => new Promise<HTMLImageElement>((resolve, reject) => {
  const url = URL.createObjectURL(file), img = new Image();
  img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
  img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('This file is not a picture this browser can open. Use a PNG or JPG.')); };
  img.src = url;
});
function draw(img: HTMLImageElement, max: number, background?: string) {
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
  const x = c.getContext('2d', { willReadFrequently: true })!;
  if (background) { x.fillStyle = background; x.fillRect(0, 0, c.width, c.height); }
  x.drawImage(img, 0, 0, c.width, c.height);
  return { c, x };
}

/**
 * A scan or photo of a signature, ready for a certificate: the paper is made transparent, the empty edge is cut off and the
 * ink keeps its own colour. A signature scanned in black and white is drawn in blue ink, as Green Award asks.
 */
export async function signatureImage(file: File): Promise<string> {
  const { c, x } = draw(await load(file), 900);
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
  const light = (i: number) => 0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2];
  /* The paper is the most common light tone; ink is clearly darker, or clearly coloured. */
  const seen = new Array<number>(256).fill(0);
  for (let i = 0; i < p.length; i += 4) if (p[i + 3] > 200) seen[Math.round(light(i))]++;
  let paper = 255;
  for (let v = 128; v < 256; v++) if (seen[v] > seen[paper]) paper = v;
  let blue = 0, ink = 0, x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let i = 0; i < p.length; i += 4) {
    const l = light(i), chroma = Math.max(p[i], p[i + 1], p[i + 2]) - Math.min(p[i], p[i + 1], p[i + 2]);
    const strength = Math.min(1, Math.max(0, (paper - l - 18) / 70, (chroma - 40) / 90));
    p[i + 3] = Math.round(p[i + 3] * strength);
    if (p[i + 3] < 60) continue;
    ink++;
    if (p[i + 2] > p[i] + 25) blue++;
    const px = (i / 4) % c.width, py = Math.floor(i / 4 / c.width);
    x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
  }
  if (ink < 40) throw new Error('No signature was found in this picture. Use a clear scan on white paper.');
  if (blue < ink * 0.3) for (let i = 0; i < p.length; i += 4) { p[i] = 0; p[i + 1] = 86; p[i + 2] = 168; }
  x.putImageData(d, 0, 0);
  const out = document.createElement('canvas');
  const w = x1 - x0 + 1, h = y1 - y0 + 1, k = Math.min(1, 600 / w);
  out.width = Math.max(1, Math.round(w * k)); out.height = Math.max(1, Math.round(h * k));
  out.getContext('2d')!.drawImage(c, x0, y0, w, h, 0, 0, out.width, out.height);
  return out.toDataURL('image/png');
}

/** A photo of a receipt, made small enough to keep in this browser but still readable. */
export async function receiptImage(file: File): Promise<string> {
  return draw(await load(file), 1200, '#fff').c.toDataURL('image/jpeg', 0.6);
}
