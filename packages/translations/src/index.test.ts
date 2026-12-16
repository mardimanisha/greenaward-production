import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { elementName, INLAND_ELEMENTS, INLAND_QUESTIONS, NL, questionText, translate, UI } from './index';

const data = JSON.parse(readFileSync(new URL('../../../apps/web/public/data/gaf-checklists.json', import.meta.url), 'utf8')) as {
  inland: { questions: { id: string; text: string; prompt?: string }[]; elements: { code: string; name: string }[] };
};

describe('interface text', () => {
  it('has English, German and French for every key, with the same placeholders', () => {
    for (const [key, v] of Object.entries(UI)) {
      const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
      for (const lang of ['en', 'de', 'fr'] as const) expect(v[lang], `${key} ${lang}`).toBeTruthy();
      expect(vars(v.de), key).toBe(vars(v.en));
      expect(vars(v.fr), key).toBe(vars(v.en));
    }
  });

  it('has Dutch for every key, with the same placeholders, and nothing else', () => {
    const vars = (x: string) => [...x.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
    expect(Object.keys(NL).sort()).toEqual(Object.keys(UI).sort());
    for (const [key, v] of Object.entries(UI)) {
      expect(NL[key as keyof typeof UI], key).toBeTruthy();
      expect(vars(NL[key as keyof typeof UI]), key).toBe(vars(v.en));
    }
    expect(translate('nl', 'nav.findings')).toBe('Bevindingen');
  });

  it('fills placeholders', () => {
    expect(translate('de', 'nav.my', { items: 'Inspektionen' })).toBe('Meine Inspektionen');
    expect(translate('fr', 'q.points', { n: 30 })).toBe('30 pts');
    expect(translate('en', 'sheet.offlineQueued', { n: 2 })).toBe('Offline · 2 queued');
  });
});

describe('Inland checklist', () => {
  it('translates every Inland requirement and element in the checklist data, and nothing else', () => {
    const ids = data.inland.questions.map((q) => q.id).sort();
    expect(Object.keys(INLAND_QUESTIONS).sort()).toEqual(ids);
    expect(Object.keys(INLAND_ELEMENTS).sort()).toEqual(data.inland.elements.map((e) => e.code).sort());
  });

  it('keeps a translated prompt wherever the English requirement has one', () => {
    for (const q of data.inland.questions) {
      if (!q.prompt) continue;
      expect(questionText('de', q).prompt, q.id).not.toBe(q.prompt);
      expect(questionText('fr', q).prompt, q.id).not.toBe(q.prompt);
    }
  });

  it('leaves English and untranslated (Seagoing) text unchanged', () => {
    const sea = { id: 'OB-101.1', text: 'Are the Management System (MS) Manuals maintained and updated?' };
    expect(questionText('de', sea).text).toBe(sea.text);
    expect(questionText('en', data.inland.questions[0]).text).toBe(data.inland.questions[0].text);
    expect(elementName('fr', 'B10', 'Fuels')).toBe('Carburants');
    expect(elementName('de', '101', 'General')).toBe('General');
  });
});
