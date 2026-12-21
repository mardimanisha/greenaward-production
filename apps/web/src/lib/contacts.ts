import type { ContactInfo, ContactInput } from './api-data';

/* Changes to a list of contacts that is kept here instead of in the API: the same rules (always one main contact while there are any). */

export const addContact = (list: ContactInfo[], id: string, c: ContactInput): ContactInfo[] => {
  const main = c.main ?? list.length === 0;
  return [...(main ? list.map((x) => ({ ...x, main: false })) : list), { id, name: c.name, role: c.role ?? null, email: (c.email ?? '').toLowerCase(), phone: c.phone ?? null, main }];
};

export const changeContact = (list: ContactInfo[], id: string, c: Partial<ContactInput>): ContactInfo[] => list.map((x) => (x.id === id
  ? { ...x, name: c.name ?? x.name, role: c.role === undefined ? x.role : c.role || null, email: c.email?.toLowerCase() ?? x.email, phone: c.phone === undefined ? x.phone : c.phone || null, main: c.main ?? x.main }
  : c.main ? { ...x, main: false } : x));

export const removeContact = (list: ContactInfo[], id: string): ContactInfo[] => {
  const left = list.filter((x) => x.id !== id);
  if (!left.length || left.some((x) => x.main)) return left;
  const next = [...left].sort((a, b) => a.name.localeCompare(b.name))[0].id;
  return left.map((x) => (x.id === next ? { ...x, main: true, ...(x.allVessels === undefined ? {} : { allVessels: true, vesselIds: [] }) } : x));
};
