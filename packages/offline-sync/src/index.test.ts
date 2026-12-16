import { describe, expect, it } from 'vitest';
import { createOutbox, localStorageStore, memoryStore, type OutboxOp, type SendResult } from './index';

const op = (key: string, payload: unknown = key, group = 'A1') => ({ key, group, kind: 'answer', payload });

describe('outbox', () => {
  it('keeps changes while offline and sends them in order when back online', async () => {
    let online = false;
    const sent: string[] = [];
    const box = createOutbox(memoryStore(), async (o) => { if (!online) return { outcome: 'offline' }; sent.push(o.key); return { outcome: 'sent' }; });
    box.add(op('q1')); box.add(op('q2'));
    expect((await box.flush()).pending).toBe(2);
    online = true;
    const s = await box.flush();
    expect(sent).toEqual(['q1', 'q2']);
    expect(s.pending).toBe(0);
    expect(s.lastSyncedAt).not.toBeNull();
  });

  it('keeps only the latest change per question', async () => {
    const sent: unknown[] = [];
    const box = createOutbox(memoryStore(), async (o) => { sent.push(o.payload); return { outcome: 'sent' }; });
    box.add(op('q1', 'Yes')); box.add(op('q1', 'No')); box.add(op('q1', 'N/A'));
    expect(box.state().pending).toBe(1);
    await box.flush();
    expect(sent).toEqual(['N/A']);
  });

  it('stops at the first offline result and keeps the rest', async () => {
    let calls = 0;
    const box = createOutbox(memoryStore(), async () => { calls++; return calls === 1 ? { outcome: 'sent' } : { outcome: 'offline' }; });
    box.add(op('q1')); box.add(op('q2')); box.add(op('q3'));
    const s = await box.flush();
    expect(s.pending).toBe(2);
    expect(calls).toBe(2);
  });

  it('treats a thrown error as offline', async () => {
    const box = createOutbox(memoryStore(), async () => { throw new Error('fetch failed'); });
    box.add(op('q1'));
    expect((await box.flush()).pending).toBe(1);
  });

  it('moves a conflict aside instead of overwriting, and carries on', async () => {
    const results: Record<string, SendResult> = { q1: { outcome: 'conflict', message: 'Changed by someone else' }, q2: { outcome: 'sent' } };
    const box = createOutbox(memoryStore(), async (o) => results[o.key]);
    box.add(op('q1')); box.add(op('q2'));
    const s = await box.flush();
    expect(s.pending).toBe(0);
    expect(s.conflicts).toHaveLength(1);
    expect(s.conflicts[0].message).toBe('Changed by someone else');
    box.dismissConflicts();
    expect(box.state().conflicts).toHaveLength(0);
  });

  it('survives a reload: a new outbox reads what the old one stored', async () => {
    const backing = new Map<string, string>();
    const storage = { getItem: (k: string) => backing.get(k) ?? null, setItem: (k: string, v: string) => { backing.set(k, v); } };
    createOutbox(localStorageStore('t', storage), async () => ({ outcome: 'offline' })).add(op('q1', 'Yes'));
    const sent: OutboxOp[] = [];
    const box = createOutbox(localStorageStore('t', storage), async (o) => { sent.push(o); return { outcome: 'sent' }; });
    expect(box.state().pending).toBe(1);
    await box.flush();
    expect(sent[0].payload).toBe('Yes');
    expect(backing.get('t')).toBe('[]');
  });

  it('does not lose an answer edited again while its earlier version was being sent', async () => {
    let release!: () => void;
    const sent: unknown[] = [];
    const box = createOutbox(memoryStore(), async (o) => { sent.push(o.payload); await new Promise<void>((r) => { release = r; }); return { outcome: 'sent' }; });
    box.add({ ...op('q1', 'Yes'), at: 1 });
    const flush = box.flush();
    await Promise.resolve();
    box.add({ ...op('q1', 'No'), at: 2 });
    release();
    await flush;
    expect(box.state().pending).toBe(1);
    expect(box.pendingOps()[0].payload).toBe('No');
  });

  it('ignores corrupt stored data', () => {
    const storage = { getItem: () => '{not json', setItem: () => undefined };
    expect(createOutbox(localStorageStore('t', storage), async () => ({ outcome: 'sent' })).state().pending).toBe(0);
  });
});
