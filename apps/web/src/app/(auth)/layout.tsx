import { AuthShell } from '@gaf/ui';
import { EndPreview } from '@/features/preview/EndPreview';

/** Account pages sit outside the workspace shell and do not load checklist data. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthShell product="Staff console" pitchTitle="Certification platform"
      pitchText="Audits, inspections and certificates for Seagoing and Inland shipping, in one place.">
      <EndPreview />
      {children}
    </AuthShell>
  );
}
