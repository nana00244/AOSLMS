-- AOS has one school workspace per project. Keep year-end reports outside its hot document.
create table public.ghana_reporting_drafts (
  school_year text primary key check (length(btrim(school_year)) between 1 and 80),
  version bigint not null check (version > 0),
  changed_by uuid not null,
  changed_at timestamptz not null default now(),
  inputs jsonb not null check (jsonb_typeof(inputs)='object' and octet_length(inputs::text)<=3000000)
);
create table public.ghana_reporting_history (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid not null,
  school_year text not null,
  term smallint not null check (term between 1 and 3),
  as_of date not null,
  pack text not null,
  reviewed boolean not null,
  fingerprint text not null check (length(fingerprint)=64),
  snapshot jsonb not null check (jsonb_typeof(snapshot->'sheets') is not distinct from 'array'),
  unique (created_by,fingerprint)
);
create index ghana_reporting_recent on public.ghana_reporting_history(created_at desc,id desc);
alter table public.ghana_reporting_drafts enable row level security;
alter table public.ghana_reporting_history enable row level security;
revoke all on public.ghana_reporting_drafts,public.ghana_reporting_history from public,anon,authenticated,service_role;
grant select,insert,update on public.ghana_reporting_drafts to service_role;
grant select,insert on public.ghana_reporting_history to service_role;

-- Only the authenticated administrator Edge handler can call this. Recheck the
-- role and hold the workspace revision steady until the write commits.
create function public.save_ghana_report(
  actor uuid, active_year text, payload jsonb, expected bigint,
  digest_key text default null, is_reviewed boolean default false
) returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='3s' as $$
declare
  rev bigint;
  prior public.ghana_reporting_drafts%rowtype;
  saved_id uuid;
begin
  if not exists(select 1 from public.profiles where id=actor and active and role='Administrator') then
    raise exception 'Administrator required' using errcode='42501';
  end if;
  select revision into rev from public.workspace_head where id for share;
  if rev is null or active_year is null or active_year is distinct from
    (select value #>> '{}' from public.workspace_entries where section='settings' and entry_key='o:year') then
    raise exception 'Year changed' using errcode='PT409';
  end if;
  if digest_key is null then
    -- Serialize first inserts too. Repeating a write after a lost reply is harmless.
    perform pg_advisory_xact_lock(hashtextextended('ghana-report:'||active_year,0));
    select * into prior from public.ghana_reporting_drafts where school_year=active_year;
    if prior.inputs = payload then
      return jsonb_build_object('version',prior.version,'changedAt',prior.changed_at);
    end if;
    if coalesce(prior.version,0) is distinct from expected then
      raise exception 'Another device saved changes' using errcode='PT409';
    end if;
    insert into public.ghana_reporting_drafts(school_year,version,changed_by,inputs)
    values(active_year,expected+1,actor,payload)
    on conflict(school_year) do update set version=excluded.version, changed_by=actor,
      inputs=excluded.inputs, changed_at=now()
    returning * into prior;
    return jsonb_build_object('version',prior.version,'changedAt',prior.changed_at);
  end if;
  if rev is distinct from expected or payload#>>'{context,year}' is distinct from active_year then
    raise exception 'Workspace changed' using errcode='PT409';
  end if;
  insert into public.ghana_reporting_history(created_by,school_year,term,as_of,pack,reviewed,fingerprint,snapshot)
    values(actor,active_year,(payload#>>'{context,term}')::smallint,(payload#>>'{context,asOf}')::date,
      payload->>'pack',is_reviewed,digest_key,payload)
    on conflict(created_by,fingerprint) do nothing returning id into saved_id;
  if saved_id is null then
    select id into saved_id from public.ghana_reporting_history where created_by=actor and fingerprint=digest_key;
  end if;
  return jsonb_build_object('id',saved_id);
end $$;
revoke all on function public.save_ghana_report(uuid,text,jsonb,bigint,text,boolean) from public,anon,authenticated;
grant execute on function public.save_ghana_report(uuid,text,jsonb,bigint,text,boolean) to service_role;
