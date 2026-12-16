'use client';

import { usePortal } from '@/components/PortalShell';
import { PageHead } from '@/components/ui';
import { PortalApplyEnv } from './apply/env';
import { InlandApplication } from './apply/InlandApplication';
import { SeaApplication } from './apply/SeaApplication';

/** "Apply for certification": the greenaward.org application form of the workspace, filled in inside the portal. */
export function NewApplication() {
  const { W } = usePortal();
  return (
    <>
      <PageHead kicker={`${W.name} · Certification`} title={W.applyLabel}
        sub={W.key === 'sea'
          ? 'Each ship is applied for Green Award certification with its own application form. After you submit, Green Award starts the initial review and lets you know if anything is missing.'
          : 'Apply for the Green Award certificate for one vessel. After you submit, Green Award checks the application and plans the inspection on board.'} />
      <PortalApplyEnv>{W.key === 'sea' ? <SeaApplication /> : <InlandApplication />}</PortalApplyEnv>
    </>
  );
}
