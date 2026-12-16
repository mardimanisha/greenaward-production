-- Self-repair for staff sign-ups: a signed-in staff account without a staff row (signed up before the
-- sign-up trigger existed, or the row was removed) records its own access request. It can only ever create
-- a 'Requested' row for the caller, never change roles or approve anything.

create or replace function public.request_access() returns text
language plpgsql security definer set search_path = public as $$
declare
  u      auth.users;
  meta   jsonb;
  wanted text;
begin
  select * into u from auth.users where id = auth.uid();
  if not found then return 'unknown'; end if;
  meta := coalesce(u.raw_user_meta_data, '{}'::jsonb);
  if coalesce(meta ->> 'audience', 'staff') <> 'staff' then return 'client'; end if;
  if exists (select 1 from public.staff where user_id = u.id) then return 'exists'; end if;

  wanted := meta ->> 'role';
  insert into public.staff (user_id, name, email, roles, schemes, status)
  values (
    u.id,
    coalesce(nullif(meta ->> 'name', ''), split_part(lower(u.email), '@', 1)),
    lower(u.email),
    case when wanted is not null and wanted <> 'admin' then array[wanted] else array['viewer'] end,
    coalesce((select array_agg(x) from jsonb_array_elements_text(meta -> 'schemes') x where x in ('sea','inland')), array['sea']),
    'Requested'
  )
  on conflict (email) do update
    set user_id = excluded.user_id, status = 'Requested', invited_at = current_date
    where public.staff.user_id is null and public.staff.status <> 'Invited';
  return 'requested';
end $$;

grant execute on function public.request_access() to authenticated;
