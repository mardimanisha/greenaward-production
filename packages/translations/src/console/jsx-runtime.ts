import * as React from 'react/jsx-runtime';
import type { ElementType, Key } from 'react';
import Link from 'next/link';
import { translateProps } from './props';

export type { JSX } from 'react/jsx-runtime';
export const Fragment = React.Fragment;

/** Translates what an element shows. A component of our own is left alone: the elements it draws come past here. Next's Link does not, so it counts as an `a`. */
export const own = (type: ElementType, props: unknown) =>
  (typeof type === 'string' || (type as unknown) === Link ? translateProps(typeof type === 'string' ? type : 'a', props as Record<string, unknown>)
    : (type as unknown) === React.Fragment ? translateProps(null, props as Record<string, unknown>) : props);

/** React's own functions, with the texts of HTML elements translated first. Set in apps/web/tsconfig.json (jsxImportSource). */
export const jsx = (type: ElementType, props: unknown, key?: Key) => React.jsx(type, own(type, props), key);
export const jsxs = (type: ElementType, props: unknown, key?: Key) => React.jsxs(type, own(type, props), key);
