'use client';

import type { ComponentProps } from 'react';
import { AuthShell } from '@gaf/ui';
import { ConsoleLanguage } from '@/lib/console-language';

/** The frame of the account and preview pages, drawn in the browser so that it follows the chosen language. */
export function AuthFrame(props: ComponentProps<typeof AuthShell>) {
  return <ConsoleLanguage><AuthShell {...props} /></ConsoleLanguage>;
}

/** The line under the sign-in form. */
export function InvitationNote() {
  return <p className="auth-note">Staff accounts are by invitation. Ask a Green Award administrator to invite you.</p>;
}
