-- One private, non-PostgREST schema per hosted school. No school rows are copied.
-- The service client is the only caller. The campus UUID is bound to Auth at creation.
create table public.aos_school_accounts(
 account uuid primary key references auth.users(id) on delete cascade,
 school uuid not null references public.aos_campuses(id),
 founder boolean not null default false
);
create unique index aos_school_first_admin on public.aos_school_accounts(school) where founder;
alter table public.aos_school_accounts enable row level security;
revoke all on public.aos_school_accounts from public,anon,authenticated,service_role;
grant select, insert on public.aos_school_accounts to service_role;
create table public.aos_school_years(
 school uuid references public.aos_campuses(id),year text,records jsonb not null,
 archived_at timestamptz default now(),primary key(school,year)
);
alter table public.aos_school_years enable row level security;
revoke all on public.aos_school_years from public,anon,authenticated,service_role;
grant select, insert on public.aos_school_years to service_role;

create or replace trigger on_auth_user_created after insert on auth.users
for each row when ((new.raw_app_meta_data->>'aos_portal') is distinct from 'groups-v1'
 and (new.raw_app_meta_data->>'aos_portal') is distinct from 'school-v1')
execute function public.handle_new_user();

create function private.campus_schema(cid uuid) returns text language sql immutable strict
set search_path='' as $$ select 'school_'||replace(cid::text,'-','') $$;
revoke all on function private.campus_schema(uuid) from public,anon,authenticated;
grant execute on function private.campus_schema(uuid) to service_role;
grant usage on schema private to service_role;

-- Changes in the full LMS invalidate stale proprietor drafts. Keep the simplified roll
-- and daily register in sync. Quick percentages are separate from formal SBA grades.
create function private.reflect_campus() returns trigger language plpgsql security invoker set search_path='' as $$
declare
 cid uuid:=tg_argv[0]::uuid;
 old_school public.aos_campuses%rowtype;
 roll jsonb; days jsonb; names jsonb; settings jsonb; quick jsonb;
begin
 if current_setting('aos.from_group',true)='yes' then return new;end if;
 select * into strict old_school from public.aos_campuses where id=cid for update;
 execute format($q$
 select coalesce(jsonb_agg(jsonb_build_object('id',value->>'id','room',value->>'classId','name',value->>'name',
 'admission',coalesce((select x->>'admission' from jsonb_array_elements($1->'pupils') x where x->>'id'=value->>'id'),value->>'id'))
 order by ordinal) filter(where section='students'),'[]'),
 coalesce(jsonb_object_agg(split_part(substr(entry_key,3),'|',3)||'|'||split_part(entry_key,'|',2)||'|'||substr(entry_key,3,10),value)
 filter(where section='attendance'),'{}'),
 coalesce(jsonb_agg(value order by ordinal) filter(where section='classes'),'[]'),
 jsonb_object_agg(substr(entry_key,3),value) filter(where section='settings' and entry_key in ('o:year','o:term','o:name'))
 from %I.workspace_entries where section in ('students','attendance','classes','settings')
 $q$,tg_table_schema) into roll,days,names,settings using old_school.records;
 quick:=old_school.records->'marks';
 if settings->>'year'<>old_school.setup->>'year' then
   insert into public.aos_school_years(school,year,records) values(cid,old_school.setup->>'year',old_school.records);
   quick:='{}';
 else
   select coalesce(jsonb_object_agg(key,value),'{}') into quick from jsonb_each(quick)
   where split_part(key,'|',1) in (select x->>'id' from jsonb_array_elements(roll) x);
 end if;
 update public.aos_campuses set revision=revision+1,changed_at=now(),
 setup=setup||settings||jsonb_build_object('classes',names),name=settings->>'name',
 records=jsonb_build_object('pupils',roll,'register',days,'marks',quick) where id=cid;
 return new;
end $$;
revoke all on function private.reflect_campus() from public,anon,authenticated;
grant execute on function private.reflect_campus() to service_role;

-- Reuse the deployed functions, indexes and constraints; never clone tenant data.
-- All names come from fixed lists or UUIDs. Only the installation owner may run DDL.
create function private.install_campus(c public.aos_campuses) returns void language plpgsql
security definer set search_path='' set check_function_bodies=off as $$
declare
 ns text:=private.campus_schema(c.id);
 t text; src text; code text; rec record; s jsonb:=c.setup;
 site jsonb; doc jsonb; people jsonb; days jsonb; pages jsonb:='{}'; part text;
 tables text[]:=array['profiles','audit_log','workspace_head','workspace_entries','workspace_revisions',
 'workspace_save_receipts','academic_year_archives','report_remark_limits','learning_hub_lessons',
 'learning_hub_attempts','learning_hub_assignments','learning_hub_readings','learning_support_plans',
 'bece_attempts','teaching_plans','ghana_reporting_drafts','ghana_reporting_history','learner_family_entries',
 'intervention_reviews','recovery_receipts','api_request_limits','school_links','school_exchange_grants','school_network_reports'];
begin
 if c.kind<>'hosted' then return;end if;
 execute format('create schema %I',ns);
 execute format('revoke all on schema %I from public,anon,authenticated',ns);
 foreach t in array tables loop
   src:=case when t='api_request_limits' then 'private' else 'public' end;
   execute format('create table %I.%I (like %I.%I including all)',ns,t,src,t);
   execute format('alter table %I.%I enable row level security',ns,t);
 end loop;
 for rec in select r.relname,pg_get_constraintdef(f.oid) as ddl from pg_constraint f
 join pg_class r on r.oid=f.conrelid where f.contype='f' and r.relname=any(tables)
 and r.relnamespace in ('public'::regnamespace,'private'::regnamespace)
 loop
  execute format('alter table %I.%I add %s',ns,rec.relname,replace(rec.ddl,'public.',ns||'.'));
 end loop;
 for rec in select pg_get_functiondef(p.oid) ddl from pg_proc p where
 (p.pronamespace='public'::regnamespace and proname=any(array['workspace_structure','split_workspace','assemble_workspace',
 'read_workspace_snapshot_json','read_workspace_save_context','read_student_photo_context','archived_student_photos',
 'commit_workspace','commit_workspace_delta','commit_workspace_maps_once','close_academic_year','reserve_api_request',
 'reserve_report_remark','hub_activity_summary','learner_grade_sources','save_ghana_report','save_recovery_evidence',
 'sync_intervention_reviews','read_school_exchange','import_school_report']))
 or (p.pronamespace='private'::regnamespace and proname=any(array['profile_changed','publish_workspace_revision',
 'is_weekday_attendance_key','refresh_report_attendance']))
 loop
   code:=replace(replace(rec.ddl,'public.',ns||'.'),'private.',ns||'.');
   code:=replace(code,ns||'.app_role','public.app_role');
   execute replace(code,'SECURITY DEFINER','SECURITY INVOKER');
 end loop;
 execute format('create view %1$I.school_workspace with (security_invoker=true) as select id,revision,%1$I.assemble_workspace(document) document,updated_at from %1$I.workspace_head',ns);
 for rec in select pg_get_triggerdef(oid) ddl from pg_trigger where not tgisinternal and
 tgrelid in ('public.workspace_head'::regclass,'public.profiles'::regclass)
 and tgfoid in ('private.profile_changed()'::regprocedure,'private.publish_workspace_revision()'::regprocedure,'private.refresh_report_attendance()'::regprocedure)
 loop execute replace(replace(rec.ddl,'public.',ns||'.'),'private.',ns||'.'); end loop;
 execute format('revoke all on all functions in schema %I from public,anon,authenticated',ns);
 execute format('revoke all on all tables in schema %I from public,anon,authenticated',ns);
 execute format('grant usage on schema %I to service_role',ns);
 execute format('grant execute on all functions in schema %I to service_role',ns);
 execute format('grant select,insert,update,delete on all tables in schema %I to service_role',ns);
 execute format('grant usage,select on all sequences in schema %I to service_role',ns);
 foreach part in array array['home','about','learning','admissions','contact'] loop
  pages:=pages||jsonb_build_object(part,jsonb_build_object('eyebrow',c.name,'image','','blocks','[]'::jsonb,
    'title',case when part='home' then 'Welcome to '||c.name else initcap(part) end,
    'intro',case part when 'home' then (s->>'district')||' · '||(s->>'region')||', Ghana'
    when 'learning' then 'Our classes include '||(select string_agg(v,', ') from jsonb_array_elements_text(s->'classes') v)||'.'
    when 'about' then c.name||' serves the '||(s->>'district')||' community.'
    when 'admissions' then 'Contact our school office for current admission information.'
    else s->>'address' end));
 end loop;
 site:=jsonb_build_object('brandName',c.name,'brandSubtitle','School','logo','','topLineLeft',s->>'district','topLineRight',s->>'region',
 'footerNote',s->>'address','footerCopyright','© '||c.name,'lmsLabel','School sign-in','lmsPath','/','pages',pages,
 'navigation','[{"label":"Home","path":"/school"},{"label":"About","path":"/school/about"},{"label":"Learning","path":"/school/academics"},{"label":"Admissions","path":"/school/admissions"},{"label":"Contact","path":"/school/contact"}]'::jsonb);
 select coalesce(jsonb_agg(jsonb_build_object('id',v->>'id','name',v->>'name','classId',v->>'room','gender','','dob','','guardian','','phone','','status','Active','enrolled',current_date)),'[]')
 into people from jsonb_array_elements(c.records->'pupils') v;
 select coalesce(jsonb_object_agg(split_part(key,'|',3)||'|'||split_part(key,'|',2)||'|'||split_part(key,'|',1),value),'{}') into days from jsonb_each(c.records->'register');
 doc:=jsonb_build_object('version',1,'classes',s->'classes','students',people,'attendance',days,
 'settings',jsonb_build_object('name',c.name,'year',s->'year','term',s->'term','address',s->'address','email',s->'email','phone',s->'phone',
 'motto','','vacation','','reopening','','publicSite',site))||
 '{"assignments":[],"submissions":[],"grades":{},"remarks":{},"conduct":{},"verified":[],"resources":[],"periods":[],"payments":[],"expenses":[],"payroll":[],"fees":{},"studentBills":{},"studentConcessions":{},"certificates":[],"messages":[],"logs":[]}'::jsonb;
 execute format('insert into %1$I.workspace_entries select * from %1$I.split_workspace($1)',ns) using doc;
 execute format('insert into %1$I.workspace_head(document) values(%1$I.workspace_structure($1))',ns) using doc;
 execute format('insert into %I.workspace_revisions(revision) values(0) on conflict do nothing',ns);
 execute format('create trigger zz_group_projection after update on %I.workspace_head for each row execute function private.reflect_campus(%L)',ns,c.id);
end $$;
revoke all on function private.install_campus(public.aos_campuses) from public,anon,authenticated,service_role;

create function private.new_campus() returns trigger language plpgsql security definer set search_path='' as $$
begin perform private.install_campus(new);return new;end $$;
revoke all on function private.new_campus() from public,anon,authenticated,service_role;
create trigger install_lms after insert on public.aos_campuses for each row when(new.kind='hosted') execute function private.new_campus();
do $$ declare c public.aos_campuses%rowtype;begin
 for c in select * from public.aos_campuses where kind='hosted' loop perform private.install_campus(c);end loop;
end $$;


-- Proprietor register edits use the same workspace revision and preserve full student profiles.
create function private.write_campus() returns trigger language plpgsql security invoker set search_path='' as $$
declare
 ns text:=private.campus_schema(new.id);
 s jsonb:=new.setup;
 doc jsonb;
 rev bigint;
 people jsonb; days jsonb;
begin
 if pg_trigger_depth()>1 or new.kind<>'hosted' then return new;end if;
 execute format('select revision,document from %I.school_workspace where id',ns) into strict rev,doc;
 select coalesce(jsonb_agg(coalesce(prev.v,jsonb_build_object('gender','','dob','','guardian','','phone','','status','Active','enrolled',current_date))||
 jsonb_build_object('id',p.v->>'id','name',p.v->>'name','classId',p.v->>'room') order by p.n),'[]')
 into people from jsonb_array_elements(new.records->'pupils') with ordinality p(v,n)
 left join jsonb_array_elements(doc->'students') prev(v) on prev.v->>'id'=p.v->>'id';
 select coalesce(jsonb_object_agg(split_part(key,'|',3)||'|'||split_part(key,'|',2)||'|'||split_part(key,'|',1),value),'{}')
 into days from jsonb_each(new.records->'register');
 doc:=doc||jsonb_build_object('students',people,'attendance',days,'classes',s->'classes',
 'settings',(doc->'settings')||jsonb_build_object('name',new.name,'year',s->'year','term',s->'term'));
 if new.setup is distinct from old.setup then
  doc:=jsonb_set(doc,'{settings}',(doc->'settings')||jsonb_build_object('address',s->'address','phone',s->'phone','email',s->'email'));
 end if;
 perform set_config('aos.from_group','yes',true);
 execute format('delete from %I.workspace_entries where section in (''students'',''attendance'',''settings'',''classes'')',ns);
 execute format('insert into %1$I.workspace_entries select * from %1$I.split_workspace($1) where section in (''students'',''attendance'',''settings'',''classes'')',ns) using doc;
 execute format('update %I.workspace_head set revision=revision+1,updated_at=now() where revision=$1 returning revision',ns) into strict rev using rev;
 perform set_config('aos.from_group','no',true);
 return new;
end $$;
revoke all on function private.write_campus() from public,anon,authenticated;
grant execute on function private.write_campus() to service_role;
create trigger write_group_register after update of records,setup on public.aos_campuses for each row
when(new.records is distinct from old.records or new.setup is distinct from old.setup) execute function private.write_campus();

create function public.campus_site(school_id uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
 if not exists(select 1 from public.aos_campuses where id=school_id and active and kind='hosted') then return null;end if;
 execute format('select value from %I.workspace_entries where section=''settings'' and entry_key=''o:publicSite''',private.campus_schema(school_id)) into result;
 return result;
end $$;

-- Auth administration happens only after membership and assurance checks at the Edge.
-- Bind an Auth id once and insert its local profile in the same transaction.
create function public.campus_account(school_id uuid, actor uuid, uid uuid, details jsonb, first_admin boolean)
returns boolean language plpgsql security invoker set search_path='' as $$
declare ns text:=private.campus_schema(school_id); authorised boolean; g uuid; h jsonb;
begin
 select group_id into strict g from public.aos_campuses where id=school_id and active and kind='hosted' for update;
 if first_admin then
   h:=public.manage_aos_group(actor,'{"action":"home"}');
   if h->>'role' not in ('Owner','Proprietor') or (h->>'id')::uuid is distinct from g or
    details->>'role' is distinct from 'Administrator' then raise insufficient_privilege;end if;
 else
   execute format('select exists(select 1 from %I.profiles where id=$1 and active and role=''Administrator'')',ns) into authorised using actor;
   if not authorised then raise insufficient_privilege;end if;
 end if;
 insert into public.aos_school_accounts(account,school,founder) values(uid,school_id,first_admin);
 execute format('insert into %I.profiles(id,full_name,email,username,role,active,student_id,classes,class_allowed_subjects)
 values($1,$2->>''full_name'',$2->>''email'',$2->>''username'',($2->>''role'')::public.app_role,
 ($2->>''active'')::boolean,$2->>''student_id'',coalesce($2->''classes'',''[]''::jsonb),coalesce($2->''class_allowed_subjects'',''{}''::jsonb))',ns)
 using uid,details;
 if first_admin then
 insert into public.aos_group_events(group_id,actor,event,subject) values(g,actor,'School administrator activated',details->>'full_name');
 end if;
 return true;
end $$;

-- Private schemas never need to be exposed to PostgREST. Only server-built queries
-- can reach this bridge. Quote identifiers and bind values, including jsonb arrays.
create function public.campus_query(school_id uuid,actor_id uuid,cmd jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
 ns text:=private.campus_schema(school_id);
 tbl text:=cmd->>'table_name'; op text:=cmd->>'op'; fn text:=cmd->>'fn';
 attrs text; cols text; body text; res jsonb; item jsonb; key text; col text;
 predicate text:='true'; sorting text:=''; i integer:=0; cast_type text;
begin
 perform 1 from public.aos_campuses c join public.aos_school_accounts a on a.school=c.id
 where c.id=school_id and c.kind='hosted' and c.active and a.account=actor_id for update of c;
 if not found then raise insufficient_privilege;end if;
 if op='rpc' then
   if fn is null or fn not in ('reserve_api_request','reserve_report_remark','commit_workspace_delta','commit_workspace_maps_once',
   'read_workspace_snapshot_json','read_student_photo_context','read_workspace_save_context','archived_student_photos',
   'close_academic_year','hub_activity_summary','learner_grade_sources','save_ghana_report',
   'sync_intervention_reviews','save_recovery_evidence','import_school_report') then raise insufficient_privilege;end if;
   if cmd->'args' ? 'actor' and (cmd#>>'{args,actor}')::uuid is distinct from actor_id then raise insufficient_privilege;end if;
   select string_agg(format('%I %s',p.proargnames[n],format_type(p.proargtypes[n-1],null)),',' order by n),
    string_agg(format('%I => a.%I',p.proargnames[n],p.proargnames[n]),',' order by n)
   into attrs,cols from pg_proc p cross join lateral generate_series(1,p.pronargs) n
   where p.pronamespace=ns::regnamespace and p.proname=fn and (cmd->'args') ? p.proargnames[n];
   body:=format('select %s from jsonb_to_record($1) as a(%s) cross join lateral %I.%I(%s) as v',
     case when fn='learner_grade_sources' then 'coalesce(jsonb_agg(v),''[]'')' else 'to_jsonb(v)' end,attrs,ns,fn,cols);
   execute body into res using cmd->'args';return res;
 end if;
 if tbl is null or tbl not in ('profiles','audit_log','school_workspace','workspace_entries','workspace_save_receipts',
 'academic_year_archives','learning_hub_assignments','learning_hub_lessons','learning_hub_attempts',
 'learning_hub_readings','learning_support_plans','bece_attempts','teaching_plans','ghana_reporting_drafts',
 'ghana_reporting_history','learner_family_entries','school_links','school_exchange_grants','school_network_reports')
 then raise insufficient_privilege;end if;
 for item in select value from jsonb_array_elements(cmd->'filters') loop
   key:=item->>'key';
   col:=case when key like '%->>%' then format('(%I->>%L)',split_part(key,'->>',1),split_part(key,'->>',2)) else format('%I',key) end;
   if item->>'type'='shared' and tbl='teaching_plans' then
    predicate:=predicate||format(' and (shared or owner_id=%L::uuid)',actor_id);
   elsif item->>'type'='in' then
    predicate:=predicate||format(' and %s::text in (select jsonb_array_elements_text($1->''filters''->%s->''val''))',col,i);
   elsif item->'val'='null' then predicate:=predicate||format(' and %s is null',col);
   else
    -- An unknown literal is coerced to the column type (including timestamptz).
    predicate:=predicate||format(' and %s=%L',col,item->>'val');
   end if;
   i:=i+1;
 end loop;
 for item in select value from jsonb_array_elements(cmd->'orders') loop
  sorting:=sorting||case when sorting='' then ' order by ' else ',' end||format('%I %s',item->>'key',case when item->>'desc'='true' then 'desc' else 'asc' end);
 end loop;
 if op='select' then
   body:=format('select * from %I.%I where %s%s limit %s offset %s',ns,tbl,predicate,sorting,
      least(1000,coalesce((cmd->>'count')::int,1000)),coalesce((cmd->>'start')::int,0));
 else
   if op in ('insert','upsert','update') then
    select string_agg(format('%I',k),',' order by k) into cols from jsonb_object_keys(cmd->'values') k;
    attrs:=format('select %s from jsonb_populate_record(null::%I.%I,$1->''values'')',cols,ns,tbl);
   end if;
   if op in ('insert','upsert') then
    body:=format('insert into %I.%I(%s) %s%s returning *',ns,tbl,cols,attrs,case when op='upsert' then ' on conflict do nothing' else '' end);
   elsif op='update' and i>0 then
    body:=format('update %I.%I set (%s)=(%s) where %s returning *',ns,tbl,cols,attrs,predicate);
   elsif op='delete' and i>0 and tbl='teaching_plans' then
    body:=format('delete from %I.%I where %s returning *',ns,tbl,predicate);
   else raise insufficient_privilege;end if;
 end if;
 execute 'with results as ('||body||') select coalesce(jsonb_agg(results),''[]'') from results' into res using cmd;
 return res;
end $$;
revoke all on function public.campus_site(uuid),public.campus_query(uuid,uuid,jsonb),public.campus_account(uuid,uuid,uuid,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.campus_site(uuid),public.campus_query(uuid,uuid,jsonb),public.campus_account(uuid,uuid,uuid,jsonb,boolean) to service_role;

-- School uploads always stay in the authenticated uploader's folder. Private
-- downloads still require the projected LMS resource and a local uploader.
create function private.campus_upload_role() returns text language plpgsql stable security definer set search_path='' as $$
declare cid uuid; r text;
begin
 select a.school into cid from public.aos_school_accounts a join public.aos_campuses c on c.id=a.school
 where a.account=auth.uid() and c.active;
 if cid is null then return null;end if;
 execute format('select role::text from %I.profiles where id=$1 and active',private.campus_schema(cid)) into r using auth.uid();
 if (r='Administrator' or exists(select 1 from auth.mfa_factors where user_id=auth.uid() and status='verified'))
 and coalesce(auth.jwt()->>'aal','')<>'aal2' then return null;end if;
 return r;
end $$;
revoke all on function private.campus_upload_role() from public,anon,authenticated;
grant execute on function private.campus_upload_role() to authenticated;
create policy "Hosted LMS scoped uploads" on storage.objects for insert to authenticated
with check ((storage.foldername(name))[1]=(select auth.uid())::text and (
 (bucket_id='learning-files' and (select private.campus_upload_role()) in ('Administrator','Teacher','Student'))
 or (bucket_id='school-website-assets' and (select private.campus_upload_role())='Administrator')
));

-- A campus grant is served by this installation, but only the issuing campus
-- can list or revoke it. The directory stores just the digest and school id.
create table public.aos_school_grants(
 digest_key text primary key,school uuid not null references public.aos_campuses(id)
);
alter table public.aos_school_grants enable row level security;
revoke all on public.aos_school_grants from public,anon,authenticated,service_role;
grant select,insert on public.aos_school_grants to service_role;
create function public.read_campus_exchange(digest_key text,requested_scope text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare cid uuid; answer jsonb;
begin
 select g.school into cid from public.aos_school_grants g join public.aos_campuses c on c.id=g.school
 where g.digest_key=$1 and c.active;
 if cid is null then return null;end if;
 execute format('select %I.read_school_exchange($1,$2)',private.campus_schema(cid)) into answer using digest_key,requested_scope;
 return answer;
end $$;
revoke all on function public.read_campus_exchange(text,text) from public,anon,authenticated;
grant execute on function public.read_campus_exchange(text,text) to service_role;
notify pgrst,'reload schema';
