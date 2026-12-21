import { describe, expect, it } from 'vitest';
import { logoFiles } from '../src/modules/certificates/brand-files';
import { certificateSent } from '../src/mail/templates';

const names = (x: { filename: string }[]) => x.map((f) => f.filename);

describe('logo files sent with a certificate', () => {
  it('sends the logo only for a Seagoing or office certificate', () => {
    expect(names(logoFiles({ scheme: 'sea', scope: 'ship' }))).toEqual(['Green-Award-logo.png', 'Green-Award-logo.svg']);
    expect(names(logoFiles({ scheme: 'inland', scope: 'office', level: 'Gold' }))).toEqual(['Green-Award-logo.png', 'Green-Award-logo.svg']);
  });
  it('adds the level seal and Platinum seals for an Inland vessel', () => {
    expect(names(logoFiles({ scheme: 'inland', scope: 'ship', level: 'Gold', platinum: ['Propulsion'] })))
      .toEqual(['Green-Award-logo.png', 'Green-Award-logo.svg', 'Green-Award-Gold-seal.png', 'Green-Award-Platinum-Propulsion-seal.png']);
    expect(names(logoFiles({ scheme: 'inland', scope: 'ship', level: null }))).toHaveLength(2);
  });
  it('tells the client how they may use it', () => {
    const logos = logoFiles({ scheme: 'inland', scope: 'ship', level: 'Silver' });
    const m = certificateSent({ to: ['a@b.example'], scheme: 'inland', number: 'GA-I-1', holder: 'Amadora', scope: 'Vessel', level: 'Silver', issued: '2026-12-21', validUntil: '2029-12-20', version: 1, logos });
    expect(m.attachments).toHaveLength(3);
    expect(m.text).toContain('logo and level seal');
    expect(m.text).toContain('until 2029-12-20');
  });
});
