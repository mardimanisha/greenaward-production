import * as Dev from 'react/jsx-dev-runtime';
import type { ElementType, Key } from 'react';
import { own } from './jsx-runtime';

export type { JSX } from 'react/jsx-runtime';
export const Fragment = Dev.Fragment;

type DevJsx = (type: ElementType, props: unknown, key: Key | undefined, isStatic: boolean, source?: unknown, self?: unknown) => React.ReactElement;
const reactJsxDev = (Dev as unknown as { jsxDEV: DevJsx }).jsxDEV;

export const jsxDEV: DevJsx = (type, props, key, isStatic, source, self) =>
  reactJsxDev(type, own(type, props), key, isStatic, source, self);
