-- Each AOS installation owns its own database and authentication service.
-- A network hub only imports school-level, reviewed summaries.
create table public.school_links (
 project text primary key check (project ~ '^[a-z]{20}$'),
 school_name text not null, site text not null unique,
 active boolean not null default true,
 added_by uuid not null, added_at timestamptz not null default now(),
 changed_by uuid, changed_at timestamptz
);
create table public.school_exchange_grants (
 id uuid primary key default gen_random_uuid(),
 scope text not null check (scope in ('network','education','emis','accounting')),
 recipient text not null check (length(recipient) between 2 and 100),
 snapshot jsonb not null check(jsonb_typeof(snapshot)='object' and octet_length(snapshot::text)<1000000),
 secret_hash text unique not null check(secret_hash ~ '^[a-f0-9]{64}$'),
 issued_by uuid not null, issued_at timestamptz not null default now(),
 expires_at timestamptz not null, revoked_at timestamptz, revoked_by uuid,
 last_read timestamptz, read_count int not null default 0,
 check(expires_at > issued_at and expires_at <= issued_at + interval '31 days'),
 check(snapshot->>'scope' is not distinct from scope)
);
create table public.school_network_reports (
 project text not null references public.school_links(project), source_id uuid not null,
 issued_at timestamptz not null, snapshot jsonb not null,
 imported_at timestamptz not null default now(), imported_by uuid not null,
 primary key(project,source_id),
 check(snapshot->>'scope' is not distinct from 'network' and snapshot->>'project' is not distinct from project
       and octet_length(snapshot::text)<4096)
);
create index school_exchange_recent on public.school_exchange_grants(issued_at desc);
create index school_network_recent on public.school_network_reports(issued_at desc);
alter table public.school_links enable row level security;
alter table public.school_exchange_grants enable row level security;
alter table public.school_network_reports enable row level security;
revoke all on public.school_links,public.school_exchange_grants,public.school_network_reports from public,anon,authenticated,service_role;
grant select,insert on public.school_links,public.school_exchange_grants,public.school_network_reports to service_role;
grant update(active,changed_at,changed_by) on public.school_links to service_role;
grant update(last_read,read_count,revoked_at,revoked_by) on public.school_exchange_grants to service_role;

-- A single transaction checks expiry, revocation, issuer, scope and usage.
create function public.read_school_exchange(digest_key text, requested_scope text)
returns jsonb language sql security invoker set search_path='' as $$
 update public.school_exchange_grants g set last_read=clock_timestamp(), read_count=read_count+1
 where secret_hash=digest_key and scope=requested_scope and revoked_at is null
 and expires_at>clock_timestamp() and read_count<1000
 and exists(select 1 from public.profiles where id=g.issued_by and active and role='Administrator')
 returning jsonb_build_object('id',g.id,'issuedAt',g.issued_at,'report',g.snapshot)
$$;
revoke all on function public.read_school_exchange(text,text) from public,anon,authenticated;
grant execute on function public.read_school_exchange(text,text) to service_role;

-- Register the originating installation and its first report together.
create function public.import_school_report(actor uuid, envelope jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare
 payload jsonb:=envelope->'report';
 ref text:=payload->>'project';
begin
 if not exists(select 1 from public.profiles where id=actor and active and role='Administrator')
 then raise insufficient_privilege; end if;
 insert into public.school_links(project,school_name,site,added_by)
 values(ref,payload->>'school',payload->>'site',actor) on conflict do nothing;
 perform 1 from public.school_links where project=ref and active and school_name=payload->>'school'
 and site=payload->>'site' for share;
 if not found then raise sqlstate 'PT409'; end if;
 insert into public.school_network_reports(project,source_id,issued_at,snapshot,imported_by)
 values(ref,(envelope->>'id')::uuid,(envelope->>'issuedAt')::timestamptz,payload,actor)
 on conflict do nothing;
 return found;
end $$;
revoke all on function public.import_school_report(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.import_school_report(uuid,jsonb) to service_role;
