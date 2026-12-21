import { AuthShell } from '@gaf/ui';

/** Role preview pages sit outside the workspace shell, like the account pages. */
export default function PreviewLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthShell product="Staff console" pitchTitle="Role preview" home="/preview/" homeLabel="choose a role"
      pitchText="Look at the console as each role sees it, with the real ship and company register.">
      {children}
    </AuthShell>
  );
}
