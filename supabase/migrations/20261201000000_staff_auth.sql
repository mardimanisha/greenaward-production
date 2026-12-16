-- GAF platform: staff accounts, roles and approvals on top of Supabase Auth.
-- Run once in the Supabase SQL editor (or `supabase db push`). Safe to read top to bottom:
--   1. staff table        one row per Green Award staff member (signed up, invited or sample)
--   2. helper functions   who is signed in, is that person the administrator
--   3. sign-up trigger    new sign-ups become access requests; invitations activate on acceptance
--   4. row-level security only the administrator, signed in with 2FA, can change the list

create extension if not exists pgcrypto;

-- 1. Staff ------------------------------------------------------------------------------------------

create table if not exists public.staff (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid unique references auth.users (id) on delete set null,
  name          text not null,
  email         text not null unique check (email = lower(email)),
  roles         text[] not null default '{}'
                check (roles <@ array['admin','cert-manager','cert-officer','surveyor','office-auditor','research','business','viewer']),
  schemes       text[] not null default '{}' check (schemes <@ array['sea','inland']),
  status        text not null default 'Requested'
                check (status in ('Requested','Invited','Active','Declined','Deactivated')),
  invited_at    date not null default current_date,
  last_sign_in  date,
  decided_by    text,
  decided_at    date,
  -- One-time invitation token, sent in the invitation link; cleared once the invitation is accepted.
  invite_token  uuid,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- The platform has exactly one administrator.
create unique index if not exists staff_one_admin on public.staff ((true)) where 'admin' = any (roles);

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists staff_touch on public.staff;
create trigger staff_touch before update on public.staff for each row execute function public.touch_updated_at();

-- 2. Helpers ----------------------------------------------------------------------------------------

-- True when the signed-in user is the active administrator. Security definer so policies can call it
-- without recursing into the staff policies.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.staff
    where user_id = auth.uid() and status = 'Active' and 'admin' = any (roles)
  )
$$;

-- True when the current session passed the second factor (authenticator code).
create or replace function public.has_2fa() returns boolean language sql stable as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
$$;

-- Invitation page: name and email for a valid invitation token, nothing otherwise. Invitations last 7 days.
create or replace function public.invite_info(token uuid)
returns table (email text, name text)
language sql stable security definer set search_path = public as $$
  select s.email, s.name from public.staff s
  where s.invite_token = token and s.status = 'Invited' and s.invited_at > current_date - 7
$$;

-- Records the sign-in date on the user's own row.
create or replace function public.touch_sign_in() returns void
language sql security definer set search_path = public as $$
  update public.staff set last_sign_in = current_date where user_id = auth.uid()
$$;

grant execute on function public.invite_info(uuid) to anon, authenticated;
grant execute on function public.touch_sign_in() to authenticated;
grant execute on function public.is_admin() to authenticated;

-- 3. Sign-up trigger --------------------------------------------------------------------------------
-- Staff sign-ups (user metadata audience = 'staff') become an access request, or activate an invitation
-- when they carry its token. Client portal sign-ups (audience = 'client') get no staff row.
-- Nobody becomes administrator through sign-up; see the bootstrap step in supabase/README.md.

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  meta     jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  em       text  := lower(new.email);
  existing public.staff;
  wanted   text  := meta ->> 'role';
begin
  if coalesce(meta ->> 'audience', 'staff') <> 'staff' then return new; end if;

  select * into existing from public.staff where email = em;

  if found then
    if existing.user_id is not null then return new; end if;
    if existing.status = 'Invited' and existing.invite_token is not null
       and existing.invite_token::text = meta ->> 'invite_token' then
      update public.staff set user_id = new.id, status = 'Active', invite_token = null where id = existing.id;
    else
      -- A listed person signing up on their own still needs an administrator to approve them.
      update public.staff set user_id = new.id, status = 'Requested', invited_at = current_date where id = existing.id;
    end if;
    return new;
  end if;

  insert into public.staff (user_id, name, email, roles, schemes, status)
  values (
    new.id,
    coalesce(nullif(meta ->> 'name', ''), split_part(em, '@', 1)),
    em,
    case when wanted is not null and wanted <> 'admin' then array[wanted] else array['viewer'] end,
    coalesce((select array_agg(x) from jsonb_array_elements_text(meta -> 'schemes') x where x in ('sea','inland')), array['sea']),
    'Requested'
  );
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- 4. Row-level security -----------------------------------------------------------------------------

alter table public.staff enable row level security;

drop policy if exists staff_read on public.staff;
create policy staff_read on public.staff for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists staff_admin_insert on public.staff;
create policy staff_admin_insert on public.staff for insert to authenticated
  with check (public.is_admin() and public.has_2fa());

drop policy if exists staff_admin_update on public.staff;
create policy staff_admin_update on public.staff for update to authenticated
  using (public.is_admin() and public.has_2fa())
  with check (public.is_admin() and public.has_2fa());

drop policy if exists staff_admin_delete on public.staff;
create policy staff_admin_delete on public.staff for delete to authenticated
  using (public.is_admin() and public.has_2fa());

grant select, insert, update, delete on public.staff to authenticated;
