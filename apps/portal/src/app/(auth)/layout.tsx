import { AuthShell } from '@gaf/ui';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthShell product="Client portal" pitchTitle="Your ships and certificates"
      pitchText="See certificates, audit results and benchmarks for your fleet, and report CO₂ data, in one place.">
      {children}
    </AuthShell>
  );
}
