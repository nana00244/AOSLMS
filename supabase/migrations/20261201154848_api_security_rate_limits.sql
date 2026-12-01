-- Atomic, fixed-size counters shared by all Edge workers; no IP or pupil data retained.
create table private.api_request_limits (
  actor uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null,
  window_start timestamptz not null,
  requests integer not null check (requests > 0),
  primary key (actor, endpoint)
);
alter table private.api_request_limits enable row level security;
revoke all on private.api_request_limits from public, anon, authenticated;
grant usage on schema private to service_role;
grant select, insert, update on private.api_request_limits to service_role;

create function public.reserve_api_request(actor uuid, endpoint text) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare
  maximum integer;
  reserved integer;
  minute_start timestamptz := date_trunc('minute', clock_timestamp());
begin
  maximum := case endpoint
    when 'workspace' then 180
    when 'learning-hub' then 180
    when 'admin-create-user' then 30
    when 'generate-report-remark' then 20
    else null end;
  if maximum is null or not exists (
    select 1 from public.profiles p where p.id = actor and p.active
  ) then return false; end if;
  insert into private.api_request_limits as counters(actor, endpoint, window_start, requests)
  values (actor, endpoint, minute_start, 1)
  on conflict on constraint api_request_limits_pkey do update
  set window_start = excluded.window_start,
      requests = case when counters.window_start = excluded.window_start
        then counters.requests + 1 else 1 end
  where counters.window_start <> excluded.window_start or counters.requests < maximum
  returning requests into reserved;
  return reserved is not null;
end;
$$;
revoke all on function public.reserve_api_request(uuid, text) from public, anon, authenticated;
grant execute on function public.reserve_api_request(uuid, text) to service_role;
