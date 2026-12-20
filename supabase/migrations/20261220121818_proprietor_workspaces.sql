-- Proprietor credentials have no school profile or school-wide role. Only the
-- server can set app_metadata. User-editable metadata is never consulted.
create or replace trigger on_auth_user_created after insert on auth.users
for each row when ((new.raw_app_meta_data->>'aos_portal') is distinct from 'groups-v1')
execute function public.handle_new_user();

create table public.aos_groups (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null unique references auth.users(id),
 independent boolean not null default false,
 name text not null check(length(name) between 2 and 100),
 created_at timestamptz not null default now()
);
create table public.aos_campuses (
 id uuid primary key, group_id uuid not null references public.aos_groups(id),
 kind text not null check(kind in ('hosted','linked')),
 name text not null, project text not null, active boolean not null default true,
 setup jsonb not null, records jsonb not null default '{"pupils":[],"register":{},"marks":{}}',
 revision integer not null default 1,
 changed_at timestamptz not null default now(), changed_by uuid not null,
 unique(group_id,project),unique(group_id,id)
);
create unique index aos_campus_names on public.aos_campuses(group_id,lower(trim(name)));
create table public.aos_group_access (
 id uuid primary key default gen_random_uuid(),group_id uuid not null references public.aos_groups(id),
 new_group boolean not null default false, campus_id uuid, label text not null, secret_hash text unique,
 issued_by uuid not null, issued_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '48 hours',
 account_id uuid unique references auth.users(id), claimed_at timestamptz, revoked_at timestamptz,
 foreign key(group_id,campus_id) references public.aos_campuses(group_id,id)
);
create table public.aos_group_reports (
 group_id uuid not null,campus_id uuid not null,source_id uuid not null,
 issued_at timestamptz not null, report jsonb not null check(report->>'scope' is not distinct from 'network'),
 recorded_by uuid not null, recorded_at timestamptz not null default now(),
 foreign key(group_id,campus_id) references public.aos_campuses(group_id,id),
 primary key(group_id,campus_id,source_id)
);
create table public.aos_group_events (
 id bigint generated always as identity primary key,group_id uuid not null references public.aos_groups(id),
 actor uuid not null, event text not null, subject text not null, at timestamptz not null default now()
);
create index aos_group_events_recent on public.aos_group_events(group_id,at desc);
-- Dedicated accounts do not have a school profile, so use one counter per Auth user.
create table public.aos_group_limits (
 account uuid primary key references auth.users(id) on delete cascade,
 minute_start timestamptz not null, requests integer not null
);
alter table public.aos_group_limits enable row level security;
revoke all on public.aos_group_limits from public,anon,authenticated,service_role;
grant select,insert,update on public.aos_group_limits to service_role;
alter table public.aos_groups enable row level security;
alter table public.aos_campuses enable row level security;
alter table public.aos_group_access enable row level security;
alter table public.aos_group_reports enable row level security;
alter table public.aos_group_events enable row level security;
revoke all on public.aos_groups,public.aos_campuses,public.aos_group_access,public.aos_group_reports,public.aos_group_events from public,anon,authenticated,service_role;
grant select,insert on public.aos_groups,public.aos_campuses,public.aos_group_access,public.aos_group_reports,public.aos_group_events to service_role;
grant update on public.aos_campuses,public.aos_group_access to service_role;

-- Check membership and version inside the same transaction as every mutation.
create function public.manage_aos_group(actor uuid, cmd jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 op text:=cmd->>'action';
 gid uuid;
 cid uuid:=(cmd->>'campus')::uuid;
 grp public.aos_groups%rowtype;
 membership public.aos_group_access%rowtype;
 item public.aos_campuses%rowtype;
 root boolean;
 lead uuid;
 label text;
 output jsonb:='{}';
 entry jsonb:=cmd->'entry';
begin
 if op='claim' then
   update public.aos_group_access set account_id=actor,claimed_at=now(),secret_hash=null
    where secret_hash=cmd->>'hash' and account_id is null and revoked_at is null and expires_at>clock_timestamp()
    returning * into membership;
   if not found then raise insufficient_privilege; end if;
   if membership.new_group then
     insert into public.aos_groups(owner_id,name,independent) values(actor,membership.label,true) returning * into grp;
     update public.aos_group_access set account_id=null, revoked_at=now() where id=membership.id;
     insert into public.aos_group_events(group_id,actor,event,subject) values(grp.id,actor,'Group created',grp.name);
   end if;
   insert into public.aos_group_events(group_id,actor,event,subject) values(membership.group_id,actor,'Account activated',membership.label);
   return output;
 end if;
 select * into grp from public.aos_groups where owner_id=actor;
 root:=found;
 if (root and not grp.independent) or op='create' then
   if not exists(select 1 from public.profiles where id=actor and role='Administrator' and active)
    then raise insufficient_privilege; end if;
 end if;
 if op='create' then
   insert into public.aos_groups(owner_id,name) values(actor,cmd->>'name') returning * into grp;
   insert into public.aos_group_events(group_id,actor,event,subject) values(grp.id,actor,'Group created',grp.name);
   return jsonb_build_object('id',grp.id);
 end if;
 if not root then
   select * into membership from public.aos_group_access where account_id=actor and revoked_at is null for share;
   if not found then
     if op='home' and exists(select 1 from public.profiles where id=actor and role='Administrator' and active)
     then return jsonb_build_object('setup',true);end if;
     raise insufficient_privilege;
   end if;
   lead:=membership.campus_id;
   select * into strict grp from public.aos_groups where id=membership.group_id;
   if not grp.independent and not exists(select 1 from public.profiles where id=grp.owner_id and role='Administrator' and active)
     then raise insufficient_privilege;end if;
 end if;
 gid:=grp.id;
 insert into public.aos_group_limits as l(account,minute_start,requests)
 values(actor,date_trunc('minute',clock_timestamp()),1)
 on conflict(account) do update set minute_start=excluded.minute_start,
 requests=case when l.minute_start=excluded.minute_start then l.requests+1 else 1 end
 where l.minute_start<>excluded.minute_start or l.requests<120;
 if not found then raise sqlstate 'PT429';end if;
 if op='home' then
   return jsonb_build_object('id',gid,'name',grp.name,'canSponsor',root and not grp.independent,'role',case when root then 'Owner' when lead is null then 'Proprietor' else 'Campus lead' end,
    'campuses',coalesce((select jsonb_agg((to_jsonb(c)-'records'-'changed_by')||jsonb_build_object('learners',jsonb_array_length(c.records->'pupils')) order by c.name)
       from public.aos_campuses c where c.group_id=gid and (lead is null or (c.id=lead and c.active))),'[]'),
    'reports',coalesce((select jsonb_agg(jsonb_build_object('id',r.source_id,'issuedAt',r.issued_at,'report',r.report) order by r.issued_at desc)
       from public.aos_group_reports r join public.aos_campuses c on c.id=r.campus_id and c.group_id=r.group_id where r.group_id=gid and c.active and (lead is null or c.id=lead)),'[]'),
    'access',case when root then coalesce((select jsonb_agg(to_jsonb(a)-'secret_hash' order by a.issued_at desc) from public.aos_group_access a where a.group_id=gid),'[]') else '[]'::jsonb end,
    'events',case when lead is null then coalesce((select jsonb_agg(to_jsonb(e) order by e.at desc) from (select event,subject,at from public.aos_group_events where group_id=gid order by at desc limit 30)e),'[]') else '[]'::jsonb end);
 end if;
 if lead is not null and (cid is distinct from lead or op not in ('open','save','publish')) then raise insufficient_privilege; end if;
 if op='invite' then
    if not root or (cid is not null and not exists(select 1 from public.aos_campuses where group_id=gid and id=cid and active and kind='hosted')) then raise insufficient_privilege; end if;
    if (cmd->>'independent')::boolean and (grp.independent or cid is not null) then raise insufficient_privilege;end if;
    insert into public.aos_group_access(group_id,campus_id,label,secret_hash,issued_by,new_group)
    values(gid,cid,cmd->>'label',cmd->>'hash',actor,coalesce((cmd->>'independent')::boolean,false)) returning * into membership;
    label:=membership.label;output:=jsonb_build_object('expires',membership.expires_at);
 elsif op='revoke' then
    if not root then raise insufficient_privilege; end if;
    update public.aos_group_access set revoked_at=now(),secret_hash=null
    where group_id=gid and id=(cmd->>'id')::uuid and revoked_at is null returning * into membership;
    if not found then raise insufficient_privilege; end if;
    label:=membership.label;
 elsif op='register' then
    label:=cmd->'setup'->>'name';
    insert into public.aos_campuses(id,group_id,kind,name,project,setup,changed_by)
    values(cid,gid,'hosted',label,cmd->>'project',cmd->'setup',actor);
    output:=jsonb_build_object('id',cid);
 elsif op='link' then
    label:=entry->'report'->>'school';
    insert into public.aos_campuses(id,group_id,kind,name,project,setup,changed_by)
    values(gen_random_uuid(),gid,'linked',label,entry->'report'->>'project',jsonb_build_object('site',entry->'report'->>'site'),actor)
    on conflict(group_id,project) do nothing;
    select * into item from public.aos_campuses where group_id=gid and project=entry->'report'->>'project' and active and kind='linked' for update;
    if not found or label<>item.name or item.setup->>'site'<>entry->'report'->>'site' then raise sqlstate 'PT409';end if;
    cid:=item.id;
 else
    select * into item from public.aos_campuses where group_id=gid and id=cid for update;
    if not found then raise insufficient_privilege;end if;
    if op='open' then
      if not item.active or item.kind<>'hosted' then raise insufficient_privilege; end if;
      return to_jsonb(item)-'changed_by';
    end if;
    if item.revision is distinct from (cmd->>'revision')::integer then raise sqlstate 'PT409'; end if;
    label:=item.name;
    if op='toggle' then
      update public.aos_campuses set active=(cmd->>'active')::boolean,revision=revision+1,changed_at=now(),changed_by=actor where id=cid;
      op:=case when (cmd->>'active')::boolean then 'Resumed' else 'Paused' end;
    elsif not item.active or item.kind<>'hosted' then raise insufficient_privilege;
    elsif op='save' then
      update public.aos_campuses set records=cmd->'records',revision=revision+1,changed_at=now(),changed_by=actor where id=cid returning revision into item.revision;
      output:=jsonb_build_object('revision',item.revision);
    elsif op='edit' then
      label:=cmd->'setup'->>'name';
      update public.aos_campuses set setup=cmd->'setup',name=label,revision=revision+1,changed_at=now(),changed_by=actor where id=cid;
    elsif op<>'publish' then raise insufficient_privilege; end if;
 end if;
 if op in ('link','publish') then
   if item.project is distinct from entry->'report'->>'project' then raise insufficient_privilege;end if;
   insert into public.aos_group_reports(group_id,campus_id,source_id,issued_at,report,recorded_by)
     values(gid,cid,(entry->>'id')::uuid,(entry->>'issuedAt')::timestamptz,entry->'report',actor)
     on conflict do nothing;
   if not found then return '{"duplicate":true}'::jsonb; end if;
 end if;
 insert into public.aos_group_events(group_id,actor,event,subject) values(gid,actor,op,label);
 return output;
end $$;
revoke all on function public.manage_aos_group(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.manage_aos_group(uuid,jsonb) to service_role;
