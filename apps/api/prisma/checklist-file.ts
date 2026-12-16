import { fileURLToPath } from 'node:url';

/** GAF's checklist content, kept with the web app's public data. */
export const CHECKLIST_FILE = fileURLToPath(new URL('../../web/public/data/gaf-checklists.json', import.meta.url));
