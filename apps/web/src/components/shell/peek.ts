'use client';

import { createContext } from 'react';
import type { PageId } from '@/lib/routes';

/** Lets a page light up the sidebar item that one of its cards leads to. */
export const PeekContext = createContext<{ peek: PageId | null; setPeek: (id: PageId | null) => void }>({ peek: null, setPeek: () => {} });
