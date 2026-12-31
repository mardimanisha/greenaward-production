import { consoleText, consoleTranslates } from './engine';

const ATTRS = ['title', 'placeholder', 'aria-label', 'aria-description', 'aria-valuetext', 'aria-roledescription', 'alt', 'label', 'data-label', 'data-tip'];
const SKIP = new Set(['script', 'style', 'code']);
type Props = Record<string, unknown>;

const isText = (c: unknown): c is string | number => typeof c === 'string' || typeof c === 'number';

/** Neighbouring texts are one sentence ("Back to " + name), so they are translated together. Every child keeps its place. */
function children(list: unknown[], action: boolean): unknown[] {
  const out = [...list];
  for (let i = 0; i < out.length; i++) {
    if (Array.isArray(out[i])) { out[i] = children(out[i] as unknown[], action); continue; }
    if (!isText(out[i])) continue;
    let end = i + 1;
    while (end < out.length && (isText(out[end]) || out[end] === null || out[end] === undefined || typeof out[end] === 'boolean')) end++;
    const run = out.slice(i, end).filter(isText).join('');
    const text = consoleText(run, action);
    if (text !== run) { out[i] = text; for (let k = i + 1; k < end; k++) out[k] = null; }
    i = end - 1;
  }
  return out;
}

/** The props of an HTML element with its texts in the chosen language. `translate="no"` leaves an element as it is. */
export function translateProps(type: string | null, props: Props): Props {
  if (!consoleTranslates() || (type !== null && SKIP.has(type)) || props.translate === 'no') return props;
  let next: Props | null = null;
  const set = (k: string, v: unknown) => { next ??= { ...props }; next[k] = v; };
  const c = type === 'textarea' ? undefined : props.children, action = type === 'button' || type === 'a';
  if (Array.isArray(c)) set('children', children(c, action));
  else if (isText(c)) { const t = consoleText(String(c), action); if (t !== String(c)) set('children', t); }
  // Without a value, an option's text is what the form keeps: hold on to the English one.
  if (type === 'option' && props.value === undefined && (isText(c) || Array.isArray(c))) set('value', Array.isArray(c) ? c.filter(isText).join('') : c);
  if (type !== null) for (const a of ATTRS) {
    const v = props[a];
    if (typeof v === 'string') { const t = consoleText(v); if (t !== v) set(a, t); }
  }
  return next ?? props;
}
