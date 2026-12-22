import { describe, expect, it } from 'vitest';
import { PERMISSIONS, permissionsFor, ROLE_IDS } from './index';

describe('permissionsFor', () => {
  it('gives the administrator everything except planning audits', () => expect(permissionsFor(['admin']).sort()).toEqual(PERMISSIONS.filter((p) => p !== 'audits.plan').sort()));
  it('lets only surveyors, inspectors, office auditors and the certification roles plan audits', () => {
    expect(ROLE_IDS.filter((r) => permissionsFor([r]).includes('audits.plan'))).toEqual(['cert-manager', 'cert-officer', 'surveyor', 'office-auditor']);
  });
  it('does not let research issue certificates', () => expect(permissionsFor(['research'])).not.toContain('certificates.issue'));
  it('adds up several roles without repeats', () => {
    const p = permissionsFor(['surveyor', 'viewer']);
    expect(p).toContain('audits.fillOwn');
    expect(p).toContain('results.view');
    expect(new Set(p).size).toBe(p.length);
  });
  it('ignores unknown roles', () => expect(permissionsFor(['owner', 'root'])).toEqual([]));
  it('does not let a surveyor see every audit', () => expect(permissionsFor(['surveyor'])).not.toContain('audits.viewAll'));
  it('lets surveyors and office auditors plan audits (the API limits them to themselves)', () => {
    expect(permissionsFor(['surveyor'])).toContain('audits.plan');
    expect(permissionsFor(['office-auditor'])).toContain('audits.plan');
  });
  it('lets only finance and the administrator change the tariffs', () => {
    expect(ROLE_IDS.filter((r) => permissionsFor([r]).includes('tariffs.manage'))).toEqual(['admin', 'finance']);
    expect(ROLE_IDS.filter((r) => permissionsFor([r]).includes('certificates.ghg'))).toEqual(['admin', 'cert-manager', 'cert-officer', 'research']);
    // Only Finance approves a draft invoice (which raises it); the certification team prepares and sends.
    expect(ROLE_IDS.filter((r) => permissionsFor([r]).includes('invoices.approve'))).toEqual(['admin', 'finance']);
  });
  it('lets the certification team, and nobody else, review, send, extend and withdraw certificates', () => {
    expect(ROLE_IDS.filter((r) => permissionsFor([r]).includes('certificates.issue'))).toEqual(['admin', 'cert-manager', 'cert-officer']);
    expect(permissionsFor(['cert-officer'])).not.toContain('audits.review'); // approving audits stays with the manager
  });
  it('gives finance every invoice right and no audit or certificate-issuing rights', () => {
    const p = permissionsFor(['finance']);
    expect(p).toEqual(expect.arrayContaining(['invoices.view', 'invoices.manage']));
    expect(p).not.toContain('audits.plan');
    expect(p).not.toContain('certificates.issue');
    expect(p).not.toContain('users.manage');
  });
});
