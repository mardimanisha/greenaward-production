import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { levelText, splitLevel } from '@gaf/checklist-schema';
import { renderCertificatePdf } from '../src/modules/certificates/certificate-pdf';

const cert = { scheme: 'inland' as const, scope: 'ship' as const, number: 'GA-I-2026-0001', holder: 'Amadora', shipRef: '02334567', company: 'Riverline Example', issued: '2026-04-02', validUntil: '2029-04-01', version: 1 };

describe('certificate seals', () => {
  it('draws every level, with and without Platinum labels', async () => {
    const sizes = new Set<number>();
    for (const [level, platinum] of [['Bronze', []], ['Silver', ['Operations']], ['Gold', ['Propulsion', 'Operations']]] as [string, string[]][]) {
      const pdf = Buffer.from(await renderCertificatePdf({ ...cert, level, platinum }));
      expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
      sizes.add(pdf.length);
      if (process.env.SEAL_DIR) writeFileSync(`${process.env.SEAL_DIR}/cert-${level}.pdf`, pdf);
    }
    expect(sizes.size).toBe(3);
  });
  it('reads a level from before the Platinum label had its own field', () => {
    expect(splitLevel('Platinum – Zero Emission')).toEqual({ level: '', platinum: ['Propulsion'] });
    expect(splitLevel('Platinum - Prop*/Ops*')).toEqual({ level: '', platinum: ['Propulsion', 'Operations'] });
    expect(splitLevel('Gold')).toEqual({ level: 'Gold', platinum: [] });
    expect(levelText('Gold', ['Propulsion'])).toBe('Gold + Platinum Propulsion');
  });
});
