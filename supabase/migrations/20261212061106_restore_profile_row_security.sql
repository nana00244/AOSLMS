-- Restore the original profile policy after live configuration drift.
-- Keep the existing self/admin SELECT policy and service-role writes.
alter table public.profiles enable row level security;
revoke all on table public.profiles from anon;
revoke insert, update, delete, truncate, references, trigger on table public.profiles from authenticated;
grant select on table public.profiles to authenticated;

-- This event trigger is internal DDL infrastructure, not a client RPC.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;
