'use client';

import { setMockStaffDirectory } from '@gaf/auth';
import { staffAccess } from './staff';

// Until the API exists, the mock sign-in checks the staff list in this browser:
// only approved (active) staff can sign in. Remove this file when the real service is connected.
setMockStaffDirectory(staffAccess);

/** Rendered once in the root layout so the line above runs on every page, including sign-in. */
export function AuthSetup() {
  return null;
}
