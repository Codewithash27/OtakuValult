-- Admin is now a role in app_metadata (only the service role can set it), not a fixed email.
-- "Login as" now uses a one-time sign-in code from the API, so the password swap is removed.

-- 1. Put back any password still swapped by the old "Login as", then drop it.
do $$
begin
  if to_regclass('public.admin_impersonation') is not null then
    update auth.users u
    set encrypted_password = b.encrypted_password, updated_at = now()
    from public.admin_impersonation b
    where b.user_id = u.id;
  end if;
end
$$;

drop function if exists public.admin_prepare_impersonation(uuid);
drop function if exists public.admin_finish_impersonation();
drop function if exists public.admin_abort_impersonation(uuid);
drop table if exists public.admin_impersonation;

-- 2. One time: give the existing admin account the admin role.
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role": "admin"}'::jsonb
where lower(email) = 'lucifer@gmail.com';

-- 3. The admin check reads the role from the login token.
create or replace function public.admin_caller_ok()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin';
$$;

revoke all on function public.admin_caller_ok() from public, anon, authenticated;
