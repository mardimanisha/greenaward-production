import { describe, expect, it } from 'vitest';
import { makeIndex, type Checklist, type Engine, type Question } from '@gaf/checklist-schema';
import { enginePoints, engineScore, inlandPoints, limitsFor, scoreAudit } from './index';

const q = (id: string, type: Question['type'], element: string, points?: number, extra: Partial<Question> = {}): Question => ({
  id, code: id, scope: 'ship', type, section: '1000', element, text: id, points, ship: ['oil'], ...extra,
});

const bank = {
  questions: [
    q('B1', 'basic', '101'),
    q('R1', 'ranking', '1200', 10),
    q('R2', 'ranking', '1200', 10),
    q('R3', 'ranking', '1200', 10, { alt: true }),
    q('R4', 'ranking', '1300', 20),
    q('V1', 'visual', '8101'),
  ],
  elements: [
    { key: 'ship|ranking|1200', code: '1200', name: 'Enclosed space entry', max: 20, min: 20 },
    { key: 'ship|ranking|1300', code: '1300', name: 'Compressor', max: 20, min: 10 },
  ],
};
const ix = makeIndex(bank);
const items = bank.questions.map((x) => x.id);
const cl: Checklist = { id: 'C', name: 'Test', version: '1', auditTypes: ['initial'], shipTypes: ['oil'], items, limits: limitsFor(ix, items), published: '2026-01-01' };
const oil = { type: 'oil' };

describe('limitsFor', () => {
  it('caps the element maximum at the bank maximum when alternatives add up to more', () => {
    expect(cl.limits['ship|ranking|1200']).toEqual({ max: 20, min: 20 });
  });
  it('lowers max and min when items are left out', () => {
    const l = limitsFor(ix, ['R1']);
    expect(l['ship|ranking|1200']).toEqual({ max: 10, min: 10 });
  });
});

describe('scoreAudit (seagoing)', () => {
  it('scores a published version with the points it had, not the ones changed later in the bank', () => {
    const later = makeIndex({ ...bank, questions: bank.questions.map((x) => (x.id === 'R4' ? { ...x, points: 5 } : x)) });
    const old = { ...cl, was: { R4: bank.questions.find((x) => x.id === 'R4')! } };
    const score = (c: Checklist) => scoreAudit('sea', later, c, { answers: { R4: { v: 'yes' } }, engines: [] }, oil).score;
    expect([score(old), score(cl)]).toEqual([20, 5]);
  });
  it('fails when a basic requirement is not met', () => {
    const r = scoreAudit('sea', ix, cl, { answers: { B1: { v: 'no' } }, engines: [] }, oil);
    expect(r.result).toBe('1 basic requirement not met');
    expect(r.tone).toBe('bad');
  });

  it('caps an element at its maximum and flags elements below minimum', () => {
    const r = scoreAudit('sea', ix, cl, {
      answers: { B1: { v: 'yes' }, R1: { v: 'yes' }, R2: { v: 'yes' }, R3: { v: 'yes' }, R4: { v: 'no' }, V1: { v: 'ok' } },
      engines: [],
    }, oil);
    const e1200 = r.els.find((e) => e.code === '1200')!;
    const e1300 = r.els.find((e) => e.code === '1300')!;
    expect(e1200.score).toBe(20);
    expect(e1200.status).toBe('pass');
    expect(e1300.status).toBe('below');
    expect(r.result).toBe('1 element below minimum');
    expect(r.score).toBe(20);
    expect(r.max).toBe(40);
  });

  it('meets the requirements when everything passes', () => {
    const r = scoreAudit('sea', ix, cl, {
      answers: { B1: { v: 'yes' }, R1: { v: 'yes' }, R2: { v: 'yes' }, R3: { v: 'no' }, R4: { v: 'yes' }, V1: { v: 'nok' } },
      engines: [],
    }, oil);
    expect(r.result).toBe('Meets the requirements');
    expect(r.visual.nok).toBe(1);
  });

  it('ignores requirements that do not apply to the ship type', () => {
    const r = scoreAudit('sea', ix, cl, { answers: {}, engines: [] }, { type: 'lng' });
    expect(r.total).toBe(0);
  });
});

describe('engine scoring (inland List A)', () => {
  const base: Engine = { name: 'E', app: 'Generator', fuel: 'Diesel (fossil)', after: 'No', nox: 'CCR 2', pm: 'CCR 2', kw: '100', hours: '100' };
  it('follows GAF score table', () => {
    expect(enginePoints(base).total).toBe(200);
    expect(enginePoints({ ...base, after: 'DPF' }).total).toBe(300);
    expect(enginePoints({ ...base, after: 'SCR+DPF' }).total).toBe(400);
    expect(enginePoints({ ...base, nox: 'EU Stage V', pm: 'EU Stage V' }).total).toBe(400);
    expect(enginePoints({ ...base, fuel: 'Battery (full electric)' }).total).toBe(600);
  });
  it('weights engines by energy share and flags an uncertified main engine', () => {
    const s = engineScore([
      { ...base, app: 'Drive', after: 'SCR+DPF', kw: '1100', hours: '3200' },
      { ...base, kw: '120', hours: '2500' },
      { ...base, app: 'Bow thruster', nox: 'CCR 1', pm: 'CCR 1', kw: '350', hours: '400' },
    ]);
    expect(s.score).toBe(371);
    expect(s.stopper).toBe(false);
    expect(engineScore([{ ...base, app: 'Drive', nox: 'Unknown' }]).stopper).toBe(true);
  });
});

describe('inland List B points', () => {
  const iq = (id: string, points: number): Question => ({ id, code: id, scope: 'ship', type: 'ranking', section: 'B10', element: 'B10', text: id, points, ship: 'all' });
  const ibank = { questions: [iq('a', 30), iq('b', 10), iq('c', 40)], elements: [{ key: 'ship|ranking|B10', code: 'B10', name: 'Fuels', max: 60 }] };
  const iix = makeIndex(ibank);
  const iitems = ibank.questions.map((x) => x.id);
  const icl: Checklist = { id: 'I', name: 'Inland', version: '1', auditTypes: ['initial'], shipTypes: ['dry'], items: iitems, limits: limitsFor(iix, iitems), published: '2026-01-01' };

  it('reads entered points, caps them at the question maximum and reads old yes/no', () => {
    expect(inlandPoints({ points: 30 }, { v: 'pts', pts: 12 })).toBe(12);
    expect(inlandPoints({ points: 30 }, { v: 'pts', pts: 99 })).toBe(30);
    expect(inlandPoints({ points: 30 }, { v: 'yes' })).toBe(30);
    expect(inlandPoints({ points: 30 }, { v: 'no' })).toBe(0);
    expect(inlandPoints({ points: 30 }, { v: 'na' })).toBeNull();
    expect(inlandPoints({ points: 30 }, undefined)).toBeNull();
  });
  it('adds entered points per element and drops N/A questions from the maximum', () => {
    const r = scoreAudit('inland', iix, icl, { answers: { a: { v: 'pts', pts: 12 }, b: { v: 'pts', pts: 0 }, c: { v: 'na' } }, engines: [] }, { type: 'dry' });
    expect(r.score).toBe(12);
    expect(r.max).toBe(40);
    expect(r.els[0].status).toBe('pass');
  });
});
