import { AuthFrame } from '@/features/staff-access/AuthFrame';

/** Role preview pages sit outside the workspace shell, like the account pages. */
export default function PreviewLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthFrame product="Staff console" pitchTitle="Role preview" home="/preview/" homeLabel="choose a role"
      pitchText="Look at the console as each role sees it, with sample data.">
      {children}
    </AuthFrame>
  );
}
