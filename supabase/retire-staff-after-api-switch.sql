-- Run once in the Supabase SQL Editor, only after the console works with the Green Award API
-- (sign-in, sign-up, an invitation and Users and roles tried). Staff accounts then live in the API (schema gaf).
-- Not in migrations/ on purpose, so it is never applied by accident.
--
-- Stops the old sign-up trigger and removes the old staff functions. The old table is kept, renamed and closed
-- to browsers, in case anything needs to be looked up. To undo: rename it back and re-run the two migration files.

drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user();
drop function if exists public.request_access();
drop function if exists public.invite_info(uuid);
drop function if exists public.touch_sign_in();

alter table if exists public.staff rename to staff_retired_20261204;
revoke all on public.staff_retired_20261204 from anon, authenticated;
-- Its row-level security stays on with no rules left, so nobody reads it through Supabase's table API.
drop policy if exists staff_read on public.staff_retired_20261204;
drop policy if exists staff_admin_insert on public.staff_retired_20261204;
drop policy if exists staff_admin_update on public.staff_retired_20261204;
drop policy if exists staff_admin_delete on public.staff_retired_20261204;
drop trigger if exists staff_touch on public.staff_retired_20261204;
drop function if exists public.touch_updated_at();

drop function if exists public.is_admin();
drop function if exists public.has_2fa();
