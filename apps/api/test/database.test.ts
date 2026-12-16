import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDatabase } from '../src/database/seed';
import { createTestDatabase, loadChecklistData, type TestDatabase } from './support/database';

describe('database schema and seed', () => {
  let t: TestDatabase;
  beforeAll(async () => { t = await createTestDatabase(); }, 60_000);
  afterAll(() => t?.close());

  it('builds from empty and fills with GAF content', async () => {
    const data = await loadChecklistData();
    const res = await seedDatabase(t.prisma, data);
    expect(res.seeded).toBe(true);
    expect(res.counts).toMatchObject({
      questions: data.sea.questions.length + data.inland.questions.length,
      elements: data.sea.elements.length + data.inland.elements.length,
      sections: data.sea.sections.length,
      checklists: 3,
      vessels: 18,
    });
    const items = await t.prisma.checklistItem.count();
    expect(items).toBe(data.sea.questions.length + data.inland.questions.length);
    expect(await t.prisma.checklist.count({ where: { status: 'Published' } })).toBe(3);
  }, 60_000);

  it('does nothing when run a second time', async () => {
    expect(await seedDatabase(t.prisma, await loadChecklistData())).toEqual({ seeded: false });
  });

  it('tags every record with its scheme', async () => {
    expect(await t.prisma.question.count({ where: { scheme: 'inland' } })).toBe(63);
    const inlandCl = await t.prisma.checklist.findFirstOrThrow({ where: { scheme: 'inland' }, include: { items: { include: { question: true } } } });
    expect(inlandCl.items.every((i) => i.question.scheme === 'inland')).toBe(true);
  });

  it('fills the matrix: oil tanker office audit uses CLS01', async () => {
    const cell = await t.prisma.assignment.findFirstOrThrow({
      where: { scheme: 'sea', shipType: { code: 'oil' }, auditType: { code: 'office' } },
      include: { checklist: true },
    });
    expect(cell.checklist?.key).toBe('CLS01');
  });

  it('refuses changes to a published checklist and its items', async () => {
    const cl = await t.prisma.checklist.findFirstOrThrow({ where: { key: 'CLS01' }, include: { items: { take: 1 } } });
    await expect(t.prisma.checklist.update({ where: { id: cl.id }, data: { name: 'Changed' } })).rejects.toThrow(/cannot be changed/);
    await expect(t.prisma.checklistItem.update({
      where: { checklistId_questionId: { checklistId: cl.id, questionId: cl.items[0].questionId } }, data: { text: 'Changed' },
    })).rejects.toThrow(/cannot be changed/);
    await expect(t.prisma.checklist.delete({ where: { id: cl.id } })).rejects.toThrow(/cannot be changed/);
  });

  it('allows retiring a published checklist', async () => {
    const cl = await t.prisma.checklist.findFirstOrThrow({ where: { key: 'CLI01' } });
    await t.prisma.checklist.update({ where: { id: cl.id }, data: { status: 'Retired' } });
    await expect(t.prisma.checklist.update({ where: { id: cl.id }, data: { status: 'Published' } })).rejects.toThrow(/cannot be changed/);
  });

  it('keeps the audit log add-only', async () => {
    const row = await t.prisma.auditLog.create({ data: { action: 'test', entity: 'test' } });
    await expect(t.prisma.auditLog.update({ where: { id: row.id }, data: { action: 'edited' } })).rejects.toThrow(/cannot be changed/);
    await expect(t.prisma.auditLog.delete({ where: { id: row.id } })).rejects.toThrow(/cannot be changed/);
  });

  it('allows only one administrator', async () => {
    await t.prisma.staff.create({ data: { name: 'Admin One', email: 'admin1@example.com', roles: ['admin'], schemes: ['sea', 'inland'], status: 'Active' } });
    await expect(t.prisma.staff.create({ data: { name: 'Admin Two', email: 'admin2@example.com', roles: ['admin'], schemes: ['sea'] } })).rejects.toThrow();
    await expect(t.prisma.staff.create({ data: { name: 'Upper', email: 'Upper@Example.com', roles: ['viewer'], schemes: ['sea'] } })).rejects.toThrow();
  });
});
