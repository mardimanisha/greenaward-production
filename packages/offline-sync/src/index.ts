/**
 * Offline outbox. A change is written to the device first, then sent. If the connection is down the change stays
 * in the outbox (and survives a page reload) and is sent, in order, when the connection is back.
 *
 * - Only the latest change per audit and question is kept (a later answer replaces an earlier one that was never sent).
 * - A change the server refuses because someone else changed that answer meanwhile (conflict) is never forced through:
 *   it is moved to `conflicts` for the person to see. Nothing is overwritten silently.
 * - Storage is an interface: the web app uses browser storage (`localStorageStore`); the field app can use SQLite.
 */

export interface OutboxOp<P = unknown> {
  /** Replaces an earlier unsent op with the same key, for example `answer:<audit>:<question>`. */
  key: string;
  /** Which audit this change belongs to; ops of one audit are sent in the order they were made. */
  group: string;
  kind: string;
  payload: P;
  /** Epoch milliseconds, when the change was made on the device. */
  at: number;
}

export interface OutboxStore {
  load(): OutboxOp[];
  save(ops: OutboxOp[]): void;
}

export interface Conflict { op: OutboxOp; message: string }

export interface OutboxState { pending: number; conflicts: Conflict[]; flushing: boolean; lastSyncedAt: number | null }

/** How `send` reports what happened, so the outbox does not depend on the HTTP library. */
export type SendOutcome = 'sent' | 'offline' | 'conflict' | 'rejected';
export interface SendResult { outcome: SendOutcome; message?: string }

export interface Outbox {
  add(op: Omit<OutboxOp, 'at'> & { at?: number }): void;
  flush(): Promise<OutboxState>;
  state(): OutboxState;
  /** Ops still waiting, optionally for one audit. */
  pendingOps(group?: string): OutboxOp[];
  dismissConflicts(): void;
  subscribe(listener: (s: OutboxState) => void): () => void;
}

export function createOutbox(store: OutboxStore, send: (op: OutboxOp) => Promise<SendResult>, now: () => number = Date.now): Outbox {
  let ops = store.load();
  let conflicts: Conflict[] = [];
  let flushing: Promise<OutboxState> | null = null;
  let lastSyncedAt: number | null = null;
  const listeners = new Set<(s: OutboxState) => void>();

  const state = (): OutboxState => ({ pending: ops.length, conflicts: [...conflicts], flushing: flushing !== null, lastSyncedAt });
  const emit = () => { const s = state(); listeners.forEach((l) => l(s)); };
  const persist = () => store.save(ops);

  async function run(): Promise<OutboxState> {
    // Work from a snapshot; new changes made while sending are picked up by the next flush.
    for (const op of [...ops]) {
      // A newer change replaced this one while an earlier op was in flight.
      const current = ops.find((o) => o.key === op.key);
      if (!current) continue;
      let r: SendResult;
      try { r = await send(current); } catch (e) { r = { outcome: 'offline', message: e instanceof Error ? e.message : undefined }; }
      if (r.outcome === 'offline') break;
      // Sent or refused: it leaves the queue (unless the person edited the same answer again while it was sending).
      const stillSame = ops.find((o) => o.key === current.key);
      if (stillSame && stillSame.at === current.at) ops = ops.filter((o) => o !== stillSame);
      if (r.outcome === 'conflict' || r.outcome === 'rejected') conflicts.push({ op: current, message: r.message ?? 'The server did not accept this change.' });
      persist();
      emit();
    }
    if (ops.length === 0) lastSyncedAt = now();
    return state();
  }

  return {
    add(op) {
      const full: OutboxOp = { ...op, at: op.at ?? now() };
      const i = ops.findIndex((o) => o.key === full.key);
      if (i >= 0) ops = ops.map((o, j) => (j === i ? full : o)); else ops = [...ops, full];
      persist();
      emit();
    },
    async flush() {
      if (flushing) return flushing;
      if (ops.length === 0) return state();
      flushing = run().finally(() => { flushing = null; emit(); });
      emit();
      return flushing;
    },
    state,
    pendingOps: (group) => (group ? ops.filter((o) => o.group === group) : [...ops]),
    dismissConflicts() { conflicts = []; emit(); },
    subscribe(l) { listeners.add(l); return () => { listeners.delete(l); }; },
  };
}

export const memoryStore = (initial: OutboxOp[] = []): OutboxStore => {
  let data = initial;
  return { load: () => data, save: (ops) => { data = ops; } };
};

/** Browser storage. Holds text only (answers, remarks, counts), so a few hundred changes stay far below the size limit. */
export function localStorageStore(key = 'gaf-outbox', storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): OutboxStore {
  return {
    load() {
      try { const raw = storage?.getItem(key); const v = raw ? JSON.parse(raw) : []; return Array.isArray(v) ? v : []; } catch { return []; }
    },
    save(ops) { try { storage?.setItem(key, JSON.stringify(ops)); } catch { /* storage full or blocked: changes stay in memory for this session */ } },
  };
}
