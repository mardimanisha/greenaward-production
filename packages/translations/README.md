# @gaf/translations

Interface text and the Inland checklist in English, German and French.

- `src/ui.ts`: interface text by key. English is the source; `{name}` marks a value filled in at run time.
- `src/inland-checklist.ts`: German and French for every Inland requirement, prompt and element, keyed by question id.
- `translate(lang, key, vars)`, `questionText(lang, question)`, `elementName(lang, code, name)`.

The console's language switch (top bar, EN/DE/FR) is in `apps/web/src/lib/i18n.ts`; the choice is kept in the browser. Translated so far: the sidebar, the audit sheet toolbar, requirement cards (answers, tags, remark, photo, finding) and element headers. Other screens still show English.

**The German and French texts are drafts and must be checked by Green Award** before inspectors rely on them, especially the requirement texts.

Tests (`npm run test --workspace @gaf/translations`) check that every key has all three languages with the same placeholders, and that every Inland requirement and element in `apps/web/public/data/gaf-checklists.json` has a translation.
