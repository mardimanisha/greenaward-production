'use client';

/**
 * Front-end data store. Loads GAF's checklist data, seeds sample records and keeps changes in this
 * browser. When the API is ready, replace load/update here with API calls; pages stay the same.
 */
import { setEngineConfig } from '@gaf/scoring-engine';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { matrixToday } from '@/lib/assignments';
import { authService, readSession, supabaseConfigured, ApiError } from '@gaf/auth';
import { makeIndex, type BankIndex, type ChecklistData, type IncentiveProvider, type SchemeKey } from '@gaf/checklist-schema';
import { migrateSaved, seed, type PlatformData, type SchemeData } from './seed';
import { readJson, writeStorage } from './storage';
import { SCHEMES, type SchemeConfig, type User } from './schemes';
import { findStaff, loadStaff, toUser, type RoleId } from './staff';
import { previewUser, readPreview, REVIEW_SITE, startPreview } from './preview';
import { loadApiScheme, takeEmailedNote, type ApiScheme, type Company, type GhgList } from './api-data';
import { realToday, setLiveToday } from './format';
import { useOps } from './ops-store';
import { loadSnapshot, saveSnapshot } from './snapshots';
import { saveForOffline } from './offline';
import { loadRealRegister, realRegisterAvailable, RealRegisterContext, useRealRegister, type RealRegisters } from './public-register';

/* Per day: the sample dates follow today (lib/sample-date), so a copy saved on an earlier day is set aside. */
const STORE_PREFIX = 'gaf-web-data-v3-';
const STORE_KEY = `${STORE_PREFIX}${realToday()}`;
const dropOldCopies = () => {
  try { Object.keys(localStorage).filter((k) => k.startsWith('gaf-web-data-') && k !== STORE_KEY).forEach((k) => localStorage.removeItem(k)); } catch { /* storage blocked */ }
};

/** True when audits and the register come from the Green Award API (Supabase sign-in on, not the role preview). */
export const useApiData = () => supabaseConfigured && !readPreview();

interface PlatformContextValue {
  data: PlatformData;
  /** Per workspace: ships and the people who can take audits, from the API. Null while the console uses sample data. */
  remote: Partial<Record<SchemeKey, Pick<ApiScheme, 'vessels' | 'auditors' | 'companies' | 'shipTypes' | 'certs' | 'amendmentsSent' | 'invs' | 'ghg' | 'incentives' | 'missing'>>> | null;
  /** Changes the register lists after the API saved something (a new ship, an edited company). */
  setRegister: (scheme: SchemeKey, fn: (r: Pick<ApiScheme, 'vessels' | 'companies'>) => Pick<ApiScheme, 'vessels' | 'companies'>) => void;
  /** Replaces the workspace's certificates (and the sent months) after the API changed one. */
  setCertificates: (scheme: SchemeKey, fn: (c: { certs: ApiScheme['certs']; amendmentsSent: ApiScheme['amendmentsSent'] }) => { certs: ApiScheme['certs']; amendmentsSent: ApiScheme['amendmentsSent'] }) => void;
  /** Replaces the workspace's invoices after the API changed one. */
  setInvoices: (scheme: SchemeKey, invs: ApiScheme['invs']) => void;
  /** Changes the yearly GHG records (Seagoing) after the API changed one. */
  setGhg: (fn: (g: GhgList) => GhgList) => void;
  /** Puts one incentive provider in the list after the API saved it. */
  setIncentive: (p: IncentiveProvider) => void;
  indexes: Record<SchemeKey, BankIndex>;
  user: User;
  update: (scheme: SchemeKey, fn: (sd: SchemeData) => SchemeData) => void;
  reset: () => void;
  /** A short message. Errors stay until the person closes them. */
  toast: (message: string, kind?: 'error') => void;
  /** Role preview only: look at the console as another role at once, keeping the loaded data (no page reload). */
  switchRole: (role: RoleId) => void;
}

const PlatformContext = createContext<PlatformContextValue | null>(null);

export function PlatformProvider({ children, loading }: { children: ReactNode; loading: ReactNode }) {
  const [raw, setRaw] = useState<ChecklistData | null>(null);
  const [data, setData] = useState<PlatformData | null>(null);
  const [error, setError] = useState<string | null>(null);
  /* The engine table the admins edited in the question bank scores every audit. */
  setEngineConfig(data?.inland.engineCfg);
  const [toastMsg, setToast] = useState<{ text: string; error: boolean } | null>(null);
  const setToastMsg = useCallback((text: string, error = false) => setToast({ text, error }), []);
  const [signedIn, setUser] = useState<User | null>(null);
  const [preview, setPreview] = useState<RoleId | null>(null);
  const [remote, setRemote] = useState<PlatformContextValue['remote']>(null);
  const [remoteError, setRemoteError] = useState<string | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const scheme: SchemeKey = pathname.startsWith('/inland') ? 'inland' : 'sea';
  // Role preview (local development only): a sample person with the chosen role instead of the signed-in user.
  const user = useMemo(() => (preview ? previewUser(preview, scheme) : signedIn), [preview, scheme, signedIn]);

  // Workspace pages need a signed-in, approved staff member. Their roles and workspaces come from Users and roles.
  useEffect(() => {
    let live = true;
    void (async () => {
      const role = readPreview();
      if (role) { setPreview(role); return; }
      const session = readSession();
      // With Supabase sign-in, the account (roles, workspaces) comes from the API, which refuses anyone not active.
      if (session) await loadStaff();
      if (!live) return;
      const staff = session?.audience === 'staff' ? findStaff(session.email) : undefined;
      if (staff?.status === 'Active') { setUser(toUser(staff)); return; }
      if (session) await authService.signOut();
      // A review build sends people to the role picker: the client looks at the console without an account.
      router.replace(REVIEW_SITE ? '/preview/' : '/sign-in/');
    })();
    return () => { live = false; };
  }, [router]);

  useEffect(() => {
    fetch('/data/gaf-checklists.json')
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() as Promise<ChecklistData>; })
      .then((json) => { setRaw(json); const saved = readJson<PlatformData>(STORE_KEY); setData(saved ? migrateSaved(saved, seed(json)) : seed(json)); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  // Role preview built with NEXT_PUBLIC_PREVIEW_DATA=live: ships, companies and certificates from the database (public-register.ts).
  const [real, setReal] = useState<RealRegisters | null>(realRegisterAvailable ? null : {});
  useEffect(() => {
    if (!preview || real) return;
    let live = true;
    void Promise.allSettled((['sea', 'inland'] as const).map(async (k) => [k, await loadRealRegister(k)] as const)).then((all) => {
      if (!live) return;
      const ok = all.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
      if (ok.length < all.length) setToastMsg('The register could not be loaded from the Green Award database. Showing sample ships and companies. Reload the page to try again.', true);
      setReal(Object.fromEntries(ok));
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview]);

  // With the API on, audits, checklists and the register replace the sample ones once the person is known.
  const apiOn = supabaseConfigured && !preview;
  const userId = signedIn?.id;
  useEffect(() => {
    if (!apiOn || !signedIn || !data || remote) return;
    let live = true;
    void (async () => {
      try {
        // Online: load and keep a copy on this device. No connection: use the last copy, if there is one.
        let savedAt: number | null = null;
        const loaded = await Promise.all(signedIn.schemes.map(async (k) => {
          const key = `${signedIn.id}:${k}`;
          try {
            const r = await loadApiScheme(k);
            void saveSnapshot(key, r);
            return [k, r] as const;
          } catch (e) {
            const snap = e instanceof ApiError && e.status === 0 ? await loadSnapshot<ApiScheme>(key) : null;
            if (!snap) throw e;
            savedAt = Math.min(savedAt ?? snap.savedAt, snap.savedAt);
            return [k, snap.value] as const;
          }
        }));
        if (!live) return;
        if (savedAt) setToastMsg(`No connection. Showing the copy saved on this device on ${new Date(savedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}. Answers you enter are sent when you are back online.`);
        else saveForOffline();
        setLiveToday(); // real dates (due in 14 days, trailing 12 months) once the data is real
        setData((d) => (d ? { ...d, ...Object.fromEntries(loaded.map(([k, r]) => [k, { ...d[k], ...r.patch }])) } : d));
        setRemote(Object.fromEntries(loaded.map(([k, r]) => [k, { vessels: r.vessels, auditors: r.auditors, companies: r.companies, shipTypes: r.shipTypes, certs: r.certs, amendmentsSent: r.amendmentsSent, invs: r.invs, ghg: r.ghg, incentives: r.incentives, missing: r.missing }])));
      } catch (e) {
        if (live) setRemoteError(e instanceof ApiError ? e.message : 'The audits could not be loaded.');
      }
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiOn, userId, !!data]);

  // Audits live on the server in API mode: only the sample parts (applications and so on) are kept in this browser.
  useEffect(() => { if (data && !apiOn) { dropOldCopies(); writeStorage(STORE_KEY, JSON.stringify(data)); } }, [data, apiOn]);
  useEffect(() => {
    // Confirmations go away by themselves, the longer ones later. An error stays until it is closed.
    if (!toastMsg || toastMsg.error) return;
    const t = setTimeout(() => setToast(null), Math.min(12_000, Math.max(4200, toastMsg.text.length * 70)));
    return () => clearTimeout(t);
  }, [toastMsg]);

  const seaBank = data?.sea;
  const inlandBank = data?.inland;
  const indexes = useMemo(() => (seaBank && inlandBank ? { sea: makeIndex(seaBank), inland: makeIndex(inlandBank) } : null),
    // Rebuild only when the bank itself changes, not on every answer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [seaBank?.questions, seaBank?.elements, inlandBank?.questions, inlandBank?.elements]);

  const update = useCallback((scheme: SchemeKey, fn: (sd: SchemeData) => SchemeData) => {
    setData((d) => (d ? { ...d, [scheme]: fn(d[scheme]) } : d));
  }, []);
  const setRegister = useCallback((scheme: SchemeKey, fn: (r: Pick<ApiScheme, 'vessels' | 'companies'>) => Pick<ApiScheme, 'vessels' | 'companies'>) => {
    setRemote((r) => (r?.[scheme] ? { ...r, [scheme]: { ...r[scheme]!, ...fn(r[scheme]!) } } : r));
  }, []);
  const setCertificates = useCallback<PlatformContextValue['setCertificates']>((scheme, fn) => {
    setRemote((r) => (r?.[scheme] ? { ...r, [scheme]: { ...r[scheme]!, ...fn({ certs: r[scheme]!.certs, amendmentsSent: r[scheme]!.amendmentsSent }) } } : r));
  }, []);
  const setInvoices = useCallback<PlatformContextValue['setInvoices']>((scheme, invs) => {
    setRemote((r) => (r?.[scheme] ? { ...r, [scheme]: { ...r[scheme]!, invs } } : r));
  }, []);
  const setGhg = useCallback<PlatformContextValue['setGhg']>((fn) => {
    setRemote((r) => (r?.sea?.ghg ? { ...r, sea: { ...r.sea, ghg: fn(r.sea.ghg) } } : r));
  }, []);
  const setIncentive = useCallback<PlatformContextValue['setIncentive']>((p) => {
    setRemote((r) => (r?.[p.scheme]?.incentives ? { ...r, [p.scheme]: { ...r[p.scheme]!, incentives: [...r[p.scheme]!.incentives!.filter((x) => x.id !== p.id), p] } } : r));
  }, []);
  const switchRole = useCallback((role: RoleId) => { startPreview(role); setPreview(role); }, []);
  const reset = useCallback(() => {
    if (raw) { setData(seed(raw)); setToastMsg('Sample data reset. Checklist content reloaded from the GAF files.'); }
  }, [raw, setToastMsg]);

  if (error) {
    return <div className="boot"><div className="notice" role="alert"><b>Could not load the checklist data.</b> {error}. Reload the page to try again.</div></div>;
  }
  if (remoteError) {
    return <div className="boot"><div className="notice" role="alert"><b>Could not load audits from the Green Award service.</b> {remoteError} Reload the page to try again.</div></div>;
  }
  if (!data || !indexes || !user || (apiOn && !preview && !remote) || (preview && !real)) return <>{loading}</>;

  return (
    <PlatformContext.Provider value={{ data, remote, setRegister, setCertificates, setInvoices, setGhg, setIncentive, indexes, user, update, reset, switchRole, toast: (m, kind) => setToastMsg(m + takeEmailedNote(), kind === 'error') }}>
      <RealRegisterContext.Provider value={preview ? real ?? {} : {}}>{children}</RealRegisterContext.Provider>
      {toastMsg ? (
        <div className={`toast${toastMsg.error ? ' err' : ''}`} role={toastMsg.error ? 'alert' : 'status'}>
          <span>{toastMsg.text}</span>
          {toastMsg.error ? <button type="button" onClick={() => setToast(null)}>Close</button> : null}
        </div>
      ) : null}
    </PlatformContext.Provider>
  );
}

export function usePlatform() {
  const ctx = useContext(PlatformContext);
  if (!ctx) throw new Error('usePlatform must be used inside PlatformProvider');
  return ctx;
}

/** Everything a workspace page needs: scheme config, its data, its index and the store actions. */
export interface WorkspaceProps {
  S: SchemeConfig;
  sd: SchemeData;
  ix: BankIndex;
  user: User;
  update: (fn: (sd: SchemeData) => SchemeData) => void;
  toast: (message: string, kind?: 'error') => void;
  /** True when audits are saved in the Green Award API; screens then call it (api-data.ts) instead of only changing local data. */
  remote: boolean;
  /** Who can take an audit here, with their sign-in ids (API mode only). */
  auditors: { userId: string; name: string }[];
  companies: Company[];
  /** Updates this workspace's ships and companies after the API saved a change. */
  setRegister: (fn: Parameters<PlatformContextValue['setRegister']>[1]) => void;
  setCertificates: (fn: Parameters<PlatformContextValue['setCertificates']>[1]) => void;
  setInvoices: (invs: ApiScheme['invs']) => void;
  setGhg: PlatformContextValue['setGhg'];
  setIncentive: PlatformContextValue['setIncentive'];
}

/** The vessel and inspection types an admin edited, or the built-in list. */
const withTypes = (scheme: SchemeKey, e: { shipTypes?: SchemeConfig['shipTypes']; auditTypes?: SchemeConfig['auditTypes'] }) => ({
  shipTypes: e.shipTypes ?? SCHEMES[scheme].shipTypes,
  auditTypes: e.auditTypes ?? SCHEMES[scheme].auditTypes,
});

export function useWorkspace(scheme: SchemeKey): WorkspaceProps {
  const { data, remote, setRegister, setCertificates, setInvoices, setGhg, setIncentive, indexes, user, update, toast } = usePlatform();
  const registered = data[scheme].registered;
  const shipEdits = data[scheme].shipEdits;
  const typeEdits = { shipTypes: data[scheme].shipTypes, auditTypes: data[scheme].auditTypes };
  const api = remote?.[scheme];
  const realReg = useRealRegister(scheme);
  // The register is the starting list plus ships accepted from applications; with the API on, the API's register.
  const S = useMemo(
    () => (api
      ? { ...SCHEMES[scheme], ...withTypes(scheme, { ...typeEdits, shipTypes: typeEdits.shipTypes ?? api.shipTypes }), vessels: api.vessels, people: api.auditors.map((a) => a.name), certs: api.certs, amendmentsSent: api.amendmentsSent, invs: api.invs, ghg: api.ghg, incentives: api.incentives, missing: api.missing }
      : realReg
        // Role preview with the real register: the database's ships and certificates. The sample ships stay, as former
        // ships, only so the sample audits and applications still open; lists and counts leave them out.
        ? { ...SCHEMES[scheme], ...withTypes(scheme, { ...typeEdits, shipTypes: typeEdits.shipTypes ?? realReg.shipTypes }), certs: realReg.certs,
          vessels: [...realReg.vessels, ...registered, ...SCHEMES[scheme].vessels.map((v) => ({ ...v, active: false }))].map((v) => (shipEdits?.[v.id] ? { ...v, ...shipEdits[v.id] } : v)) }
        : { ...SCHEMES[scheme], ...withTypes(scheme, typeEdits), vessels: [...SCHEMES[scheme].vessels, ...registered].map((v) => (shipEdits?.[v.id] ? { ...v, ...shipEdits[v.id] } : v)) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scheme, registered, shipEdits, api, realReg, typeEdits.shipTypes, typeEdits.auditTypes],
  );
  // Checklist versions whose start date has come count as assigned.
  const own = data[scheme];
  /* Signed in: who else attends is kept in this browser until the API stores them. */
  const { ops } = useOps();
  const plan = ops.auditPlan;
  const sd = useMemo(() => {
    const m = matrixToday(own);
    return api && plan && Object.keys(plan).length ? { ...m, audits: m.audits.map((a) => (plan[a.id] ? { ...a, ...plan[a.id] } : a)) } : m;
  }, [own, api, plan]);
  return {
    S,
    sd,
    ix: indexes[scheme],
    user,
    update: (fn) => update(scheme, fn),
    toast,
    remote: !!api,
    auditors: api?.auditors ?? [],
    companies: api?.companies ?? [],
    setRegister: (fn) => setRegister(scheme, fn),
    setCertificates: (fn) => setCertificates(scheme, fn),
    setInvoices: (invs) => setInvoices(scheme, invs),
    setGhg,
    setIncentive,
  };
}
