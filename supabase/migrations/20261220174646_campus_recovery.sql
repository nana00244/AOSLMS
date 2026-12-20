-- Private recovery points. The zero UUID denotes the original installation.
-- No Auth credentials, session tokens or group invitation secrets are copied.
create table private.school_versions(school uuid primary key, version int not null, installed timestamptz default now());
create table private.recovery_key(id boolean primary key check(id), secret text not null);
insert into private.recovery_key values(true,encode(extensions.gen_random_bytes(32),'hex'));
create table private.recovery_points(
 id uuid primary key default gen_random_uuid(),school uuid not null,reason text not null,
 version int not null, created timestamptz not null default clock_timestamp(),
 verified timestamptz, restored timestamptz,operator_name text default session_user);
create index school_points on private.recovery_points(school,created desc);
create table private.recovery_data(
 point uuid references private.recovery_points on delete cascade,part text,
 sealed bytea not null, primary key(point,part));
create table private.recovery_files(
 id uuid primary key default gen_random_uuid(),school uuid not null,bucket text not null,path text not null,
 generation text not null,secret text not null default encode(extensions.gen_random_bytes(32),'hex'),
 verified timestamptz,attempted timestamptz, restore_requested boolean default false,
 unique(school,bucket,path,generation));
create table private.recovery_manifest(
 point uuid references private.recovery_points on delete cascade, file_id uuid references private.recovery_files,
 primary key(point,file_id));
create table private.recovery_events(
 school uuid,at timestamptz default clock_timestamp(),event text, point uuid,operator_name text default session_user);
create table private.recovery_dispatch(token uuid primary key,expires timestamptz,job uuid);
create table private.recovery_config(id boolean primary key check(id),endpoint text);
revoke all on private.school_versions,private.recovery_key,private.recovery_points,private.recovery_data,
 private.recovery_files,private.recovery_manifest,private.recovery_events,private.recovery_dispatch,
 private.recovery_config from public,anon,authenticated,service_role;

create function private.recovery_tables() returns text[] language sql immutable set search_path='' as $$
 select array['profiles','audit_log','workspace_head','workspace_entries','workspace_revisions',
 'workspace_save_receipts','academic_year_archives','report_remark_limits','learning_hub_lessons',
 'learning_hub_attempts','learning_hub_assignments','learning_hub_readings','learning_support_plans',
 'bece_attempts','teaching_plans','ghana_reporting_drafts','ghana_reporting_history','learner_family_entries',
 'intervention_reviews','recovery_receipts','school_links','school_exchange_grants','school_network_reports']
$$;

create function private.take_school_backup(cid uuid,why text) returns uuid
language plpgsql set search_path='' as $$
declare
 original boolean:=cid='00000000-0000-0000-0000-000000000000';
 ns text:=case when original then 'public' else private.campus_schema(cid) end;
 pass text; b uuid; part_name text; data jsonb; v int; school_row public.aos_campuses%rowtype;
begin
 if not original then
  select * into strict school_row from public.aos_campuses where id=cid and kind='hosted' for update;
 end if;
 select version into strict v from private.school_versions where school=cid;
 select secret into strict pass from private.recovery_key;
 -- Freeze all included relations in a single transaction, including non-workspace evidence.
 foreach part_name in array private.recovery_tables() loop
  execute format('lock table %I.%I in share mode',ns,part_name);
 end loop;
 insert into private.recovery_points(school,reason,version) values(cid,why,v) returning id into b;
 foreach part_name in array private.recovery_tables()||array['directory'] loop
  if part_name='directory' then
   data:=jsonb_build_object('school',cid,'campus',to_jsonb(school_row),
   'accounts',(select jsonb_agg(a) from public.aos_school_accounts a where school=cid),
   'years',(select jsonb_agg(a) from public.aos_school_years a where school=cid),
   'grants',(select jsonb_agg(a) from public.aos_school_grants a where school=cid),
   'reports',(select jsonb_agg(a) from public.aos_group_reports a where campus_id=cid),
   'receipts',(select jsonb_agg(a) from private.register_receipts a where school=cid));
  else
   execute format('select coalesce(jsonb_agg(r),''[]'') from %I.%I r',ns,part_name) into data;
  end if;
  insert into private.recovery_data values(b,part_name,extensions.pgp_sym_encrypt(
   jsonb_build_object('point',b,'part',part_name,'data',data)::text,pass,'cipher-algo=aes256,compress-algo=1'));
 end loop;
 with files as (
  select o.bucket_id,o.name,coalesce(to_jsonb(o)->>'version',to_jsonb(o)->>'updated_at','1') gen
  from storage.objects o left join public.aos_school_accounts a on a.account::text=split_part(o.name,'/',1)
  where (o.bucket_id in ('school-website-assets','learning-files') and
      case when original then a.school is null and exists(select 1 from public.profiles p where p.id::text=split_part(o.name,'/',1))
           else a.school=cid end)
   or (o.bucket_id='student-photos' and case when original then strpos(o.name,'/')=0 else split_part(o.name,'/',1)=cid::text end)
 ), added as (
 insert into private.recovery_files(school,bucket,path,generation) select cid,bucket_id,name,gen from files
 on conflict(school,bucket,path,generation) do update set generation=excluded.generation returning id)
 insert into private.recovery_manifest select b,id from added;
 insert into private.recovery_events(school,event,point) values(cid,why,b);
 return b;
end $$;

-- Verify by reconstructing typed rows in isolated temporary tables. No live writes.
create function private.stage_school_backup(cid uuid,b uuid) returns jsonb
language plpgsql set search_path='' as $$
declare
 ns text:=case when cid='00000000-0000-0000-0000-000000000000' then 'public' else private.campus_schema(cid) end;
 pass text; part_name text; data jsonb; directory jsonb; n bigint; tmp text;
begin
 perform 1 from private.recovery_points where school=cid and id=b;
 if not found then raise exception 'Wrong school or missing recovery point';end if;
 select secret into strict pass from private.recovery_key;
 foreach part_name in array private.recovery_tables()||array['directory'] loop
  select extensions.pgp_sym_decrypt(sealed,pass)::jsonb into strict data from private.recovery_data where point=b and part=part_name;
  if data->>'point' is distinct from b::text or data->>'part' is distinct from part_name then raise exception 'Invalid backup manifest';end if;
  data:=data->'data';
  if part_name='directory' then directory:=data;continue;end if;
  tmp:='restore_'||part_name;
  execute format('create temp table %I (like %I.%I including constraints including indexes) on commit drop',tmp,ns,part_name);
  execute format('insert into pg_temp.%I select * from jsonb_populate_recordset(null::%I.%I,$1)',tmp,ns,part_name) using data;
  get diagnostics n=row_count;
  if n<>jsonb_array_length(data) then raise exception 'Incomplete backup';end if;
 end loop;
 if directory->>'school' is distinct from cid::text then raise exception 'Wrong directory';end if;
 update private.recovery_points set verified=clock_timestamp() where id=b;
 insert into private.recovery_events(school,event,point) values(cid,'Restore rehearsal',b);
 return directory;
end $$;

-- Operator-only, paused hosted school. Access is never rolled back silently.
create function private.restore_school(cid uuid,b uuid,expected_revision bigint) returns void
language plpgsql set search_path='' as $$
declare ns text:=private.campus_schema(cid); d jsonb; t text; targets text:=''; access_changed boolean; rev bigint;
begin
 perform 1 from public.aos_campuses where id=cid and kind='hosted' and not active and revision=expected_revision for update;
 if not found then raise exception 'Pause the school and verify the current revision first';end if;
 perform 1 from private.recovery_points p join private.school_versions v using(school,version)
 where p.school=cid and p.id=b and p.verified is not null and p.restored is null;
 if not found or exists(select 1 from private.recovery_manifest m join private.recovery_files f on f.id=m.file_id
 where m.point=b and (f.verified is null or f.restore_requested)) then raise exception 'Verify database and files first';end if;
 d:=private.stage_school_backup(cid,b);
 if exists(select 1 from pg_temp.restore_profiles p full join
 (select * from public.aos_school_accounts where school=cid) a on a.account=p.id
 where p.id is null or a.account is null) then raise exception 'Reconcile Auth account mappings first'; end if;
 execute format('select exists(select 1 from %I.profiles p full join pg_temp.restore_profiles b using(id)
 where to_jsonb(p) is distinct from to_jsonb(b))',ns) into strict access_changed;
 if access_changed then raise exception 'Review changed access and profiles before recovery';end if;
 perform private.take_school_backup(cid,'Before restore');
 execute format('select revision from %I.workspace_head where id',ns) into strict rev;
 -- Keep profiles, exchange grants, audit history and replay protection current.
 foreach t in array private.recovery_tables() loop
  if t=any(array['profiles','school_exchange_grants','audit_log','recovery_receipts','workspace_save_receipts','workspace_revisions']) then continue;end if;
  targets:=concat_ws(',',nullif(targets,''),format('%I.%I',ns,t));
 end loop;
 execute 'truncate table '||targets;
 foreach t in array array['workspace_entries','workspace_head','academic_year_archives','report_remark_limits',
 'learning_hub_lessons','learning_hub_assignments','learning_hub_attempts','learning_hub_readings','learning_support_plans',
 'bece_attempts','teaching_plans','ghana_reporting_drafts','ghana_reporting_history','learner_family_entries',
 'intervention_reviews','school_links','school_network_reports'] loop
  execute format('insert into %I.%I overriding system value select * from pg_temp.%I',ns,t,'restore_'||t);
 end loop;
 perform set_config('aos.from_group','yes',true);
 execute format('update %I.workspace_head set revision=$1+1,updated_at=now()',ns) using rev;
 perform set_config('aos.from_group','no',true);
 delete from public.aos_school_years where school=cid;
 insert into public.aos_school_years select * from jsonb_populate_recordset(null::public.aos_school_years,nullif(d->'years','null'));
 perform set_config('aos.register_patch','on',true);
 update public.aos_campuses set revision=revision+1,changed_at=now(),name=d#>>'{campus,name}',
 setup=d#>'{campus,setup}',records=d#>'{campus,records}' where id=cid;
 perform set_config('aos.register_patch','off',true);
 update private.recovery_points set restored=clock_timestamp() where id=b;
 insert into private.recovery_events(school,event,point) values(cid,'Restored while paused',b);
end $$;

create function private.before_school_close() returns trigger language plpgsql security definer set search_path='' as $$
begin perform private.take_school_backup(tg_argv[0]::uuid,'Before rollover');return new;end $$;
create function private.upgrade_school(cid uuid) returns void language plpgsql set search_path='' as $$
declare ns text:=case when cid='00000000-0000-0000-0000-000000000000' then 'public' else private.campus_schema(cid) end;
 v int;
begin
 insert into private.school_versions(school,version) values(cid,1) on conflict do nothing;
 select version into strict v from private.school_versions where school=cid for update;
 if v=1 then
  perform private.take_school_backup(cid,'Before upgrade');
  execute format('create trigger backup_before_close before insert on %I.academic_year_archives for each row execute function private.before_school_close(%L)',ns,cid);
  update private.school_versions set version=2,installed=now() where school=cid;
 end if;
end $$;
create function private.enrol_backup() returns trigger language plpgsql security definer set search_path='' as $$
begin perform private.upgrade_school(new.id);return new;end $$;
create trigger zz_enrol_backup after insert on public.aos_campuses for each row when(new.kind='hosted') execute function private.enrol_backup();
do $$ declare c uuid;begin
 perform private.upgrade_school('00000000-0000-0000-0000-000000000000');
 for c in select id from public.aos_campuses where kind='hosted' loop perform private.upgrade_school(c);end loop;
end $$;
revoke all on function private.take_school_backup(uuid,text), private.stage_school_backup(uuid,uuid),
 private.restore_school(uuid,uuid,bigint),private.upgrade_school(uuid),private.before_school_close(),
 private.enrol_backup(),private.recovery_tables() from public,anon,authenticated,service_role;

-- One school per invocation bounds lock duration and isolates failures.
create function private.backup_tick() returns void language plpgsql set search_path='' as $$
declare cid uuid; b uuid;
begin
 if not pg_try_advisory_xact_lock(68345723) then return;end if;
 select v.school into cid from private.school_versions v
 left join lateral (select max(at) stamp from private.recovery_events where school=v.school and event in ('Daily','Backup failed')) x on true
 where x.stamp is null or x.stamp<now()-interval '24 hours' or
 (x.stamp<now()-interval '30 minutes' and not exists(select 1 from private.recovery_points where school=v.school and created>now()-interval '24 hours' and reason='Daily'))
 order by x.stamp nulls first limit 1;
 if cid is null then return;end if;
 begin
  b:=private.take_school_backup(cid,'Daily');
  perform private.stage_school_backup(cid,b);
  -- Retain at least 14 verified daily copies plus all upgrade, rollover and operator points.
  delete from private.recovery_points where id in
  (select p.id from private.recovery_points p where p.school=cid and p.reason='Daily' and p.verified is not null
   and not exists(select 1 from private.recovery_manifest m join private.recovery_files f on f.id=m.file_id where m.point=p.id and f.verified is null)
   order by p.created desc offset 14);
 exception when others then
  insert into private.recovery_events(school,event) values(cid,'Backup failed');
  raise warning 'School backup failed for % with code %',cid,sqlstate;
 end;
end $$;

-- The worker receives a single-use random ticket. Only the service client can
-- redeem it. The database chooses the object and key, never the HTTP caller.
insert into storage.buckets(id,name,public,file_size_limit) values('aos-recovery','aos-recovery',false,55000000);
create function private.file_tick() returns void language plpgsql set search_path='' as $$
declare endpoint_url text; ticket uuid:=gen_random_uuid(); target uuid;
begin
 delete from private.recovery_dispatch where expires<now();
 select endpoint into endpoint_url from private.recovery_config;
 if endpoint_url is null then return;end if;
 select id into target from private.recovery_files f where
 (restore_requested or verified is null or verified<now()-interval '30 days')
 and (attempted is null or attempted<now()-interval '10 minutes')
 and exists(select 1 from private.recovery_manifest where file_id=f.id)
 order by restore_requested desc,attempted nulls first limit 1 for update skip locked;
 if target is null then return;end if;
 insert into private.recovery_dispatch values(ticket,now()+interval '2 minutes',target);
 update private.recovery_files set attempted=now() where id=target;
 perform net.http_post(url:=endpoint_url,body:='{}'::jsonb,headers:=jsonb_build_object('x-backup-ticket',ticket),timeout_milliseconds:=100000);
end $$;
create function public.claim_backup_file(ticket uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare target uuid; f private.recovery_files%rowtype;
begin
 delete from private.recovery_dispatch where token=ticket and expires>now() returning job into target;
 select * into strict f from private.recovery_files where id=target;
 if f.verified is null and not exists(select 1 from storage.objects o where bucket_id=f.bucket and name=f.path
 and coalesce(to_jsonb(o)->>'version',to_jsonb(o)->>'updated_at','1')=f.generation)
 then raise sqlstate 'PT409';end if;
 return to_jsonb(f);
end $$;
create function public.confirm_backup_file(file_id uuid,attempt timestamptz) returns void language plpgsql security invoker set search_path='' as $$
begin
 update private.recovery_files set verified=now(),restore_requested=false where id=file_id and attempted=attempt;
 if not found then raise sqlstate 'PT409';end if;
end $$;
grant select, delete on private.recovery_dispatch to service_role;
grant select,update(verified,restore_requested) on private.recovery_files to service_role;
create function public.school_backup_health(cid uuid) returns jsonb language sql security invoker set search_path='' as $$
 select jsonb_build_object('version',v.version,'last',p.created,'checked',p.verified,'reason',p.reason,
 'failed',exists(select 1 from private.recovery_events where school=cid and event='Backup failed' and at>coalesce(p.created,'-infinity')),
 'waiting',(select count(*) from private.recovery_manifest m join private.recovery_files f on f.id=m.file_id where m.point=p.id and (f.verified is null or f.restore_requested)))
 from private.school_versions v left join lateral
 (select id,created,verified,reason from private.recovery_points where school=cid order by created desc limit 1) p on true
 where v.school=cid
$$;
grant select on private.school_versions,private.recovery_events,private.recovery_points,private.recovery_manifest to service_role;
revoke all on function private.backup_tick(),private.file_tick(),public.claim_backup_file(uuid),
 public.confirm_backup_file(uuid,timestamptz),public.school_backup_health(uuid) from public,anon,authenticated;
grant execute on function public.claim_backup_file(uuid),public.confirm_backup_file(uuid,timestamptz),
 public.school_backup_health(uuid) to service_role;

-- Local PostgreSQL test engines lack the hosted scheduler and HTTP extensions.
do $$ begin
 if exists(select 1 from pg_available_extensions where name='pg_cron') then
  create extension if not exists pg_cron;
  create extension if not exists pg_net with schema extensions;
  perform cron.schedule('aos-school-backups','*/5 * * * *','select private.backup_tick()');
  perform cron.schedule('aos-school-files','* * * * *','select private.file_tick() from generate_series(1,12)');
 end if;
end $$;
