import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { consoleText, inEnglish, setConsoleLanguage, type ConsoleDictionary } from './engine';
import { translateProps } from './props';
import de from './de.json';
import fr from './fr.json';
import nl from './nl.json';

const DICT: Record<string, ConsoleDictionary> = { nl, de, fr };
const slots = (s: string) => (s.match(/\{\}/g) ?? []).length;
const data = JSON.parse(readFileSync(new URL('../../../../apps/web/public/data/gaf-checklists.json', import.meta.url), 'utf8')) as {
  sea: { questions: { text: string }[] }; inland: { questions: { text: string }[] };
};

afterEach(() => setConsoleLanguage('en', null));

describe('console texts', () => {
  it('has every Dutch text in German and French too, with the same number of values', () => {
    for (const [lang, d] of Object.entries(DICT)) for (const en of Object.keys(nl)) {
      expect(d[en], `${lang}: ${en}`).toBeTruthy();
      expect(slots(d[en]), `${lang}: ${en}`).toBe(slots(en));
    }
  });

  it('leaves English alone', () => {
    expect(consoleText('Save changes')).toBe('Save changes');
    const props = { children: ['Back to ', 'audit reports'] };
    expect(translateProps('a', props)).toBe(props);
  });

  it('translates whole texts, texts with values, and lists of texts', () => {
    setConsoleLanguage('de', de);
    expect(consoleText('Companies')).toBe('Unternehmen');
    expect(consoleText('5 open applications')).toBe('5 offene Anträge');
    expect(consoleText('Ship type: All')).toBe('Schiffstyp: Alle');
    expect(consoleText('  Oil tanker · 31 Dec 2026 ')).toBe('  Öltanker · 31 Dez 2026 ');
  });

  it('keeps names as they are', () => {
    for (const [lang, d] of Object.entries(DICT)) {
      setConsoleLanguage(lang, d);
      for (const name of ['Port of Rotterdam', 'Sea Pioneer', 'Bluewater Bulk Management', 'Halvorsen Tankers AS', 'GA-S-2023-0274', 'dpa@company.example', '']) expect(consoleText(name)).toBe(name);
    }
  });

  it('never shows an official Seagoing requirement half translated', () => {
    for (const [lang, d] of Object.entries(DICT)) {
      setConsoleLanguage(lang, d);
      const mixed = data.sea.questions.map((q) => q.text).filter((t) => consoleText(t) !== t && d[t] === undefined && d[t[0].toLowerCase() + t.slice(1)] === undefined);
      expect(mixed, lang).toEqual([]);
    }
  });

  it('tells the verb on a button from the status', () => {
    setConsoleLanguage('de', de);
    expect(translateProps('button', { children: 'Open' }).children).toBe('Öffnen');
    expect(translateProps('span', { children: 'Open' }).children).toBe('Offen');
  });

  it('joins neighbouring texts, keeps the place of every child and the value of an option', () => {
    setConsoleLanguage('nl', nl);
    expect(translateProps('p', { children: [3, ' ', 'ships', null] }).children).toEqual(['3 schepen', null, null, null]);
    expect(translateProps('option', { children: 'Oil tanker' })).toEqual({ children: 'Olietanker', value: 'Oil tanker' });
    expect(translateProps('p', { translate: 'no', children: 'Oil tanker' }).children).toBe('Oil tanker');
  });

  it('builds documents for clients in English', () => {
    setConsoleLanguage('fr', fr);
    expect(inEnglish(() => translateProps('b', { children: 'Oil tanker' }).children)).toBe('Oil tanker');
    expect(translateProps('b', { children: 'Oil tanker' }).children).toBe('Pétrolier');
  });
});
