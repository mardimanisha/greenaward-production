-- Sample staff (no logins) so Users and roles, planning and dashboards have people to show.
-- They cannot sign in: none of them has a Supabase Auth account. Safe to run more than once.
insert into public.staff (name, email, roles, schemes, status, invited_at, last_sign_in) values
  ('Sofia Marino',   'sofia.marino@example.org',   '{cert-manager}',          '{sea}',        'Active',    '2026-01-12', '2026-11-23'),
  ('Rahul Menon',    'rahul.menon@example.org',    '{surveyor}',              '{sea}',        'Active',    '2026-02-03', '2026-11-21'),
  ('Grace Okafor',   'grace.okafor@example.org',   '{surveyor}',              '{sea}',        'Active',    '2026-02-03', '2026-11-18'),
  ('Femke de Graaf', 'femke.degraaf@example.org',  '{cert-manager,surveyor}', '{inland}',     'Active',    '2026-01-20', '2026-11-22'),
  ('Lukas Becker',   'lukas.becker@example.org',   '{surveyor}',              '{inland}',     'Active',    '2026-03-09', '2026-11-21'),
  ('Pieter Jansen',  'pieter.jansen@example.org',  '{research}',              '{sea,inland}', 'Active',    '2026-04-14', '2026-11-10'),
  ('Daan Smit',      'daan.smit@example.org',      '{cert-officer}',          '{sea,inland}', 'Active',    '2026-02-10', '2026-11-23'),
  ('Erik Lindqvist', 'erik.lindqvist@example.org', '{office-auditor}',        '{sea}',        'Active',    '2026-03-02', '2026-11-19'),
  ('Noor Hassan',    'noor.hassan@example.org',    '{viewer}',                '{sea,inland}', 'Active',    '2026-05-04', '2026-11-15'),
  ('Jan de Vries',   'jan.devries@example.org',    '{surveyor}',              '{inland}',     'Requested', '2026-11-30', null)
on conflict (email) do nothing;
