-- Existing role helper is SECURITY DEFINER to read the caller's profile without
-- recursive profile RLS. Preserve that boundary and return no admin role at AAL1.
-- Every existing storage policy uses this helper (directly or through is_admin).
create or replace function private.current_app_role()
returns public.app_role language sql stable security definer set search_path = '' as $$
  select role from public.profiles
  where id = (select auth.uid()) and active
    and (role <> 'Administrator'::public.app_role or (
      (select auth.jwt()->>'aal') = 'aal2'
      and exists (select 1 from auth.mfa_factors f where f.user_id = (select auth.uid()) and f.status = 'verified')
    ))
$$;
revoke all on function private.current_app_role() from public, anon;
grant execute on function private.current_app_role() to authenticated, service_role;
