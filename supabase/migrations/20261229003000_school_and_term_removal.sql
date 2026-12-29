-- A paused deletion can be retried after a failed Storage request, but never reopened.
alter table public.aos_campuses
  add column deleting boolean not null default false check (not deleting or not active),
  add column reset_revision integer not null default 0,
  add constraint reserved_primary_id check (id <> '00000000-0000-0000-0000-000000000000');

-- Only the authenticated proprietor endpoint supplies actor. Never accept a schema,
-- file path, account identifier or group id from the caller.
create function public.delete_group_school(actor uuid, cid uuid, expected_revision integer,
  expected_kind text, confirmed_name text) returns jsonb
language plpgsql security definer set search_path='' set lock_timeout='4s' as $$
declare
  c public.aos_campuses%rowtype;
  batch jsonb;
  accounts uuid[];
  leads uuid[];
begin
  select s.* into c from public.aos_campuses s join public.aos_groups g on g.id=s.group_id
  where s.id=cid and g.owner_id=actor and (g.independent or exists (
    select from public.profiles where id=actor and active and role='Administrator'))
  for update of s;
  if not found then raise insufficient_privilege; end if;
  if c.revision is distinct from expected_revision or c.kind is distinct from expected_kind
    or c.name is distinct from confirmed_name then raise sqlstate 'PT409'; end if;

  if c.kind='hosted' then
    select array_agg(account) into accounts from public.aos_school_accounts where school=cid;
    if exists(select from auth.users where id=any(accounts) and
      (raw_app_meta_data->>'aos_school' is distinct from cid::text or
       raw_app_meta_data->>'aos_portal' is distinct from 'school-v1')) then
      raise exception 'School account mismatch';
    end if;
    if not c.deleting then
      update public.aos_campuses set active=false,deleting=true where id=cid;
    end if;
    -- Storage objects must go through its API, including encrypted recovery chunks.
    select jsonb_agg(f) into batch from (
      select bucket_id,name from storage.objects
      where (bucket_id in ('student-photos','aos-recovery') and split_part(name,'/',1)=cid::text)
         or (bucket_id in ('school-website-assets','learning-files') and
             split_part(name,'/',1) in (select a::text from unnest(accounts) a))
      limit 500
    ) f;
    if batch is not null then return jsonb_build_object('files',batch); end if;

    execute format('drop schema %I cascade',private.campus_schema(cid));
    delete from private.recovery_points where school=cid;
    delete from private.recovery_files where school=cid;
    delete from private.recovery_events where school=cid;
    delete from private.school_versions where school=cid;
    delete from private.register_receipts where school=cid;
    delete from public.aos_school_years where school=cid;
    delete from public.aos_school_grants where school=cid;
    delete from public.aos_learning_outcomes where school=cid;
    delete from public.aos_exam_reviews where school=cid;
    delete from auth.users where id=any(accounts);
  end if;
  select array_agg(account_id) into leads from public.aos_group_access where campus_id=cid;
  delete from public.aos_group_access where campus_id=cid;
  delete from auth.users where id=any(leads) and raw_app_meta_data->>'aos_portal'='groups-v1'
    and not exists(select from public.aos_groups where owner_id=auth.users.id);
  delete from public.aos_group_reports where campus_id=cid;
  delete from public.aos_campuses where id=cid;
  insert into public.aos_group_events(group_id,actor,event,subject)
    values(c.group_id,actor,case when c.kind='linked' then 'Unlinked' else 'Deleted' end,c.name);
  return '{"deleted":true}';
end $$;
revoke all on function public.delete_group_school(uuid,uuid,integer,text,text) from public,anon,authenticated;
grant execute on function public.delete_group_school(uuid,uuid,integer,text,text) to service_role;

-- Rotate the workspace cycle to reject queued pre-reset saves. Carry forward
-- class signatures, which are shared by all three terms of this year.
create function public.reset_school_term(actor uuid, cid uuid, expected_revision bigint,
  school_year_label text, selected_term integer) returns bigint
language plpgsql security definer set search_path='' set lock_timeout='4s' as $$
declare
  ns text:='public';
  rev bigint;
  allowed boolean;
  current_year_label text;
  cycle uuid:=gen_random_uuid();
  term_key text:=selected_term::text;
  grant_keys text[];
begin
  if selected_term is null or selected_term not between 1 and 3 or nullif(trim(school_year_label),'') is null
    then raise invalid_parameter_value; end if;
  if cid is not null then
    perform 1 from public.aos_campuses c join public.aos_school_accounts a on a.school=c.id
      where c.id=cid and c.active and c.kind='hosted' and a.account=actor for update of c;
    if not found then raise insufficient_privilege; end if;
    ns:=private.campus_schema(cid);
  end if;
  execute format('select revision from %I.workspace_head where id for update',ns) into strict rev;
  execute format('select active and role=''Administrator'' from %I.profiles where id=$1 for share',ns)
    into allowed using actor;
  if allowed is not true then raise insufficient_privilege; end if;
  execute format('select value #>> ''{}'' from %I.workspace_entries where section=''settings'' and entry_key=''o:year''',ns)
    into current_year_label;
  if rev is distinct from expected_revision or current_year_label is distinct from school_year_label
    then raise sqlstate 'PT409'; end if;

  execute format($q$
    delete from %1$I.workspace_entries e where
      (section in ('attendance','grades','remarks','conduct') and split_part(entry_key,'|',2)=$1)
      or (section in ('assignments','resources','payments','studentBills')
        and value->>'term' in ($1,'Term '||$1) and coalesce(nullif(value->>'year',''),$2)=$2)
      or (section='submissions' and value->>'assignmentId' in (
        select value->>'id' from %1$I.workspace_entries where section='assignments'
        and value->>'term' in ($1,'Term '||$1) and coalesce(nullif(value->>'year',''),$2)=$2))
  $q$,ns) using term_key,school_year_label;
  -- Verified reports are a positional array. Compact keys after removing a term.
  execute format($q$
    with prior as (delete from %1$I.workspace_entries where section='verified' returning ordinal,value),
    kept as (select row_number() over(order by ordinal) n,value from prior
      where split_part(value #>> '{}','|',2)<>$1)
    insert into %1$I.workspace_entries select 'verified','p:'||n,n,value from kept
  $q$,ns) using term_key;
  execute format($q$
    update %1$I.workspace_entries set value=case entry_key
      when 'o:reportStamps' then value-($2||'|'||$1)
      else jsonb_set(value,'{cycle}',to_jsonb($3)) end
    where section='settings' and (entry_key='o:reportStamps' or
      (entry_key='o:reportSignatures' and value->>'cycle' is not distinct from
        (select value #>> '{}' from %1$I.workspace_entries where section='settings' and entry_key='o:academicCycleId')))
  $q$,ns) using term_key,school_year_label,cycle;
  execute format($q$
    insert into %I.workspace_entries values('settings','o:academicCycleId',0,to_jsonb($1))
    on conflict(section,entry_key) do update set value=excluded.value
  $q$,ns) using cycle;
  execute format('delete from %I.teaching_plans where school_year=$1 and term=$2',ns)
    using school_year_label,selected_term;
  execute format($q$
    with removed as (delete from %1$I.learning_support_plans
      where document->>'year'=$1 and document->>'term'=$2 returning id)
    delete from %1$I.recovery_receipts where plan_id in (select id from removed)
  $q$,ns) using school_year_label,term_key;
  execute format('delete from %I.ghana_reporting_history where school_year=$1 and term=$2',ns)
    using school_year_label,selected_term;
  execute format('delete from %I.ghana_reporting_drafts where school_year=$1 and inputs->>''term''=$2',ns)
    using school_year_label,term_key;
  execute format($q$
    with removed as (delete from %I.school_exchange_grants
      where snapshot#>>'{period,year}'=$1 and snapshot#>>'{period,term}'=$2 returning secret_hash)
    select array_agg(secret_hash) from removed
  $q$,ns) into grant_keys using school_year_label,term_key;
  delete from public.aos_learning_outcomes
    where school=coalesce(cid,'00000000-0000-0000-0000-000000000000') and year=school_year_label and term=selected_term;
  if cid is not null then
    delete from public.aos_school_grants where school=cid and digest_key=any(grant_keys);
    delete from public.aos_group_reports where campus_id=cid and report#>>'{period,year}'=school_year_label
      and report#>>'{period,term}'=term_key;
    delete from private.campus_register_updates where school=cid;
    delete from private.register_receipts where school=cid;
    perform set_config('aos.register_patch','on',true);
    update public.aos_campuses set records=jsonb_set(records,'{marks}',
      (select coalesce(jsonb_object_agg(key,value),'{}') from jsonb_each(records->'marks')
       where split_part(key,'|',2)<>term_key)), reset_revision=revision+1 where id=cid;
    perform set_config('aos.register_patch','off',true);
  end if;
  perform set_config('aos.skip_report_attendance','on',true);
  execute format('update %I.workspace_head set revision=revision+1,updated_at=now() where id returning revision',ns)
    into strict rev;
  perform set_config('aos.skip_report_attendance','off',true);
  execute format('insert into %I.audit_log(actor_id,action,entity) values($1,$2,''workspace'')',ns)
    using actor,'Reset '||school_year_label||' Term '||term_key;
  return rev;
end $$;
revoke all on function public.reset_school_term(uuid,uuid,bigint,text,integer) from public,anon,authenticated;
grant execute on function public.reset_school_term(uuid,uuid,bigint,text,integer) to service_role;

-- Check offline group edits under the existing register lock, before replaying receipts.
do $$
declare
  body text:=pg_get_functiondef('public.patch_campus_register(uuid,jsonb)'::regprocedure);
  marker text:='select * into receipt from private.register_receipts';
begin
  if strpos(body,marker)=0 then raise exception 'Unexpected register writer'; end if;
  execute replace(body,marker,$check$
    if coalesce((cmd->>'resetRevision')::integer,0)<>(w->>'reset_revision')::integer
      then raise sqlstate 'PT409'; end if;
    $check$||marker);
end $$;
notify pgrst,'reload schema';
