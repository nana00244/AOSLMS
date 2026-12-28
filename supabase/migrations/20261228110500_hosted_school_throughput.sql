-- Preserve the service-only campus RPCs and the existing operation receipts.
set local lock_timeout='5s';

-- Keep keys only, never pupil records or marks. Two slots cover the case where
-- the next poll lands just after a second teacher has committed.
create table private.campus_register_updates (
  school uuid references public.aos_campuses(id) on delete cascade,
  slot smallint check (slot in (0,1)),
  revision bigint not null,
  marks text[] not null,
  reports text[] not null,
  primary key (school,slot),
  check (slot=revision%2)
);
alter table private.campus_register_updates enable row level security;
revoke all on private.campus_register_updates from public,anon,authenticated;
grant select,insert,update on private.campus_register_updates to service_role;

create or replace function public.campus_attendance(school_id uuid, actor_id uuid, cmd jsonb)
returns jsonb language plpgsql security invoker set search_path=''
set lock_timeout='3s' set statement_timeout='20s' as $$
declare
  ns text := private.campus_schema(school_id);
  edits jsonb := cmd->'changes';
  result jsonb;
  room text;
  term text;
  roster text[];
  patch jsonb;
  prior jsonb;
  incoming jsonb;
  totals jsonb;
  eligible boolean;
begin
  if cmd->>'action'='context' then
    -- The context is read-only. The writer checks membership again under lock.
    if not exists(select from public.aos_campuses c join public.aos_school_accounts a on a.school=c.id
      where c.id=school_id and c.active and c.kind='hosted' and a.account=actor_id)
      then raise insufficient_privilege; end if;
    -- Include former pupils for date-based checks. Edge still authorizes every
    -- original and replacement value with the normal class rules.
    execute format($q$
      select jsonb_build_object('revision',h.revision,'profiles',jsonb_build_array(p),
        'receipts',(select coalesce(jsonb_agg(jsonb_build_object('operation_id',r.operation_id,
          'revision',r.revision)),'[]') from %1$I.workspace_save_receipts r
          where r.actor=p.id and r.operation_id in (select jsonb_array_elements_text($2)::uuid)),
        'document',jsonb_build_object(
          'students',(select coalesce(jsonb_agg(e.value-'photo' order by e.ordinal),'[]')
            from %1$I.workspace_entries e where e.section='students'
              and (p.classes ? (e.value->>'classId') or e.value ? 'classHistory')),
          'settings',(select jsonb_object_agg(substr(entry_key,3),value) from %1$I.workspace_entries where section='settings'),
          'classes',(select jsonb_agg(value order by ordinal) from %1$I.workspace_entries where section='classes'),
          'attendance',(select coalesce(jsonb_object_agg(substr(entry_key,3),value),'{}')
            from %1$I.workspace_entries where section='attendance'
              and entry_key=any(array(select 'o:'||jsonb_array_elements_text($3))))))
      from %1$I.workspace_head h cross join %1$I.profiles p
      where h.id and p.id=$1 and p.active and p.role='Teacher'
    $q$,ns) into result using actor_id,cmd->'operations',cmd->'keys';
    if result is null then raise insufficient_privilege; end if;
    return result;
  end if;

  perform 1 from public.aos_campuses c join public.aos_school_accounts a on a.school=c.id
    where c.id=school_id and c.active and c.kind='hosted' and a.account=actor_id for update of c;
  if not found then raise insufficient_privilege; end if;
  if cmd->>'action' is distinct from 'save' or jsonb_typeof(edits) is distinct from 'array'
    or jsonb_array_length(edits) > 2000 then raise insufficient_privilege; end if;

  -- Specialize one class in the current term. Deletions, mixed edits, transfers
  -- and uninitialized reports retain the complete, transfer-aware writer.
  term := split_part(edits#>>'{0,id}','|',2);
  if jsonb_array_length(edits)=0 or exists (
    select 1 from jsonb_array_elements(edits) c
    where c->>'collection' is distinct from 'attendance'
      or (c->>'id') is null or c->>'id' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}[|][1-3][|][^|]+$'
      or split_part(c->>'id','|',2)<>term
      or coalesce(c->>'after','') not in ('Present','Absent','Late','Excused')
  ) then return null; end if;

  execute format($q$
    select e.value->>'classId' from %1$I.workspace_entries e join %1$I.profiles p
      on p.id=$1 and p.active and p.role='Teacher' and p.classes ? (e.value->>'classId')
    where e.section='students' and e.entry_key='i:'||$2||':1' and e.value->>'id'=$2
      and exists(select 1 from %1$I.workspace_entries where section='settings'
        and entry_key='o:term' and value #>> '{}'=$3)
      and not exists(select 1 from %1$I.workspace_entries where section='students'
        and coalesce(value->'classHistory','[]') <> '[]'::jsonb)
  $q$,ns) into room using actor_id,split_part(edits#>>'{0,id}','|',3),term;
  if room is null then return null; end if;

  execute format($q$
    select array_agg(s.value->>'id'),bool_and(coalesce(r.value->>'attendanceSource'='class-register'
      and r.value ?& array['attendanceTotal','attendanceRecorded','attendanceAttended'],false))
    from %1$I.workspace_entries s left join %1$I.workspace_entries r
      on r.section='conduct' and r.entry_key='o:'||(s.value->>'id')||'|'||$2
    where s.section='students' and s.value->>'classId'=$1
  $q$,ns) into roster,eligible using room,term;
  if eligible is not true or exists(select 1 from jsonb_array_elements(edits) c
    where not (split_part(c->>'id','|',3)=any(roster))) then return null; end if;

  -- Reserve the revision and operation receipts with the original CAS writer.
  -- No generic map edits: this transaction applies the class in one statement.
  -- Any failure below rolls back the reservation, audit and both registers.
  perform set_config('aos.from_group','yes',true);
  execute format('select %I.commit_workspace_maps_once($1,''[]''::jsonb,$2,$3)',ns)
    into result using (cmd->>'revision')::bigint,actor_id,cmd->'operations';
  perform set_config('aos.from_group','no',true);
  if (result->>'alreadyApplied')::boolean then return result; end if;

  -- A single school day needs only the prior marks for that class and date.
  -- An unmarked pupil still gains a class day when the first mark is entered.
  if not exists (select from jsonb_array_elements(edits) c
    where left(c->>'id',13)<>left(edits#>>'{0,id}',13)) then
    execute format($q$
      select coalesce(jsonb_object_agg(split_part(entry_key,'|',3),value),'{}')
      from %I.workspace_entries where section='attendance'
        and entry_key=any(array(select $1||id from unnest($2) id))
    $q$,ns) into prior using 'o:'||left(edits#>>'{0,id}',13),roster;
    select jsonb_object_agg(split_part(c->>'id','|',3),c->'after')
      into incoming from jsonb_array_elements(edits) c;
  end if;

  execute format($q$
    insert into %I.workspace_entries as e(section,entry_key,ordinal,value)
      select 'attendance','o:'||(c->>'id'),0,c->'after' from jsonb_array_elements($1) c
    on conflict(section,entry_key) do update set value=excluded.value
      where e.value is distinct from excluded.value
  $q$,ns) using edits;

  if prior is not null then
    execute format($q$
      with class as (
        select 'o:'||id||'|'||$2 as k,
          ($3='{}'::jsonb)::int as extra_day,
          ($4 ? id and not ($3 ? id))::int as extra_mark,
          (coalesce($4->>id,'') in ('Present','Late'))::int -
          (coalesce($3->>id,'') in ('Present','Late'))::int as attended
        from unnest($1) id where $3='{}'::jsonb or $4 ? id
      )
      update %I.workspace_entries e set value=e.value||jsonb_build_object(
        'attendanceTotal',((e.value->>'attendanceTotal')::int+c.extra_day)::text,
        'attendanceRecorded',((e.value->>'attendanceRecorded')::int+c.extra_mark)::text,
        'attendanceAttended',((e.value->>'attendanceAttended')::int+c.attended)::text)
      from class c where e.section='conduct' and e.entry_key=c.k
        and (c.extra_day<>0 or c.extra_mark<>0 or c.attended<>0)
    $q$,ns) using roster,term,prior,incoming;
  else
    execute format($q$
    with marks as materialized (
      select split_part(entry_key,'|',3) as pupil, substr(entry_key,3,10) as day,
        value #>> '{}' as status from %1$I.workspace_entries
      where section='attendance' and split_part(entry_key,'|',2)=$2
        and split_part(entry_key,'|',3)=any($1) and strpos(substr(entry_key,16),'|')=0
    ), counts as (
      select 'o:'||id||'|'||$2 as k, jsonb_build_object(
        'attendanceTotal',(select count(distinct day) from marks)::text,
        'attendanceRecorded',count(status)::text,
        'attendanceAttended',(count(*) filter(where status in ('Present','Late')))::text) as fields
      from unnest($1) id left join marks on pupil=id group by id
    )
    update %1$I.workspace_entries e set value=e.value||c.fields from counts c
      where e.section='conduct' and e.entry_key=c.k and not e.value @> c.fields
  $q$,ns) using roster,term;
  end if;
  execute format($q$
    select jsonb_object_agg(substr(entry_key,3),value) from %I.workspace_entries
      where section='conduct' and entry_key=any(array(select 'o:'||id||'|'||$2 from unnest($1) id))
  $q$,ns) into totals using roster,term;

  select jsonb_object_agg(split_part(c->>'id','|',3)||'|'||term||'|'||left(c->>'id',10),c->'after')
    into patch from jsonb_array_elements(edits) c;
  perform set_config('aos.register_patch','on',true);
  update public.aos_campuses set records=jsonb_set(records,'{register}',(records->'register')||patch),
    revision=revision+1,changed_at=now() where id=school_id;
  perform set_config('aos.register_patch','off',true);
  insert into private.campus_register_updates(school,slot,revision,marks,reports)
  select school_id,((result->>'revision')::bigint%2)::smallint,(result->>'revision')::bigint,
    array(select 'o:'||(c->>'id') from jsonb_array_elements(edits) c),
    array(select 'o:'||k from jsonb_object_keys(totals) k)
  on conflict (school,slot) do update set revision=excluded.revision,
    marks=excluded.marks,reports=excluded.reports;
  return result||jsonb_build_object('conduct',totals);
end;
$$;
revoke all on function public.campus_attendance(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.campus_attendance(uuid,uuid,jsonb) to service_role;

-- Return JSON directly rather than converting a serialized snapshot back to
-- JSONB in the generic bridge. The log belongs to this same read snapshot.
create or replace function public.campus_snapshot(school_id uuid, actor_id uuid, cmd jsonb)
returns json language plpgsql stable security invoker set search_path=''
set statement_timeout='20s' as $$
declare
  ns text := private.campus_schema(school_id);
  result json;
begin
  if not exists(select 1 from public.aos_campuses c join public.aos_school_accounts a on a.school=c.id
    where c.id=school_id and c.active and c.kind='hosted' and a.account=actor_id)
    then raise insufficient_privilege; end if;
  -- Only an administrator on the same uninterrupted run of register writes
  -- can merge a partial refresh. Read actual values from this school's schema.
  if cmd->>'registerDelta'='true' and cmd->>'known_revision' is not null then
    execute format($q$
      with recent as materialized (
        select r.* from private.campus_register_updates r
        where r.school=$3 and r.revision>$1
      )
      select json_build_object('revision',h.revision,'baseRevision',$1,
        'registerDelta',json_build_object(
          'attendance',(select json_object_agg(substr(entry_key,3),value)
            from %1$I.workspace_entries where section='attendance'
              and entry_key=any(array(select unnest(marks) from recent))),
          'conduct',(select json_object_agg(substr(entry_key,3),value)
            from %1$I.workspace_entries where section='conduct'
              and entry_key=any(array(select unnest(reports) from recent))),
          'logs',(select coalesce(json_agg(l),'[]'::json) from (
            select a.id::text, a.action, coalesce(nullif(p.full_name,''),'System') as actor,
              a.created_at as date, 'Server' as type
            from %1$I.audit_log a left join %1$I.profiles p on p.id=a.actor_id
            order by a.created_at desc limit 1000
          ) l)))
      from %1$I.workspace_head h join %1$I.profiles actor on actor.id=$2
      where h.id and actor.active and actor.role='Administrator'
        and h.revision-$1 between 1 and 2
        and (select count(*) from recent where revision<=h.revision)=h.revision-$1
    $q$,ns) into result using (cmd->>'known_revision')::bigint,actor_id,school_id;
    if result is not null then return result; end if;
  end if;
  execute format($q$
    select case when h.revision=$1 then json_build_object('unchanged',true,'revision',h.revision)
    else json_build_object('revision',h.revision,
      'document',(select json_object_agg(root.key,coalesce(rows.items,root.value::json))
        from jsonb_each(h.document) root left join (
          -- The register can dwarf the roster. Aggregate it without a group
          -- or ordinal sort, preserving the workspace shape even when empty.
          select 'attendance' as section, json_object_agg(substr(entry_key,3),value) as items
          from %1$I.workspace_entries where section='attendance'
          union all
          select section, coalesce(
            json_object_agg(substr(entry_key,3),value) filter(where left(entry_key,2)='o:'),
            json_agg(value order by ordinal) filter(where left(entry_key,2)<>'o:')
          ) from %1$I.workspace_entries where section<>'attendance' group by section
        ) rows on rows.section=root.key),
      'profiles',(select json_agg(p) from %1$I.profiles p),
      'audit',case when actor.role='Administrator' then (select coalesce(json_agg(l),'[]'::json)
        from (select id,action,actor_id,created_at from %1$I.audit_log order by created_at desc limit 1000) l)
        end) end
    from %1$I.workspace_head h join %1$I.profiles actor on actor.id=$2 and actor.active where h.id
  $q$,ns) into result using (cmd->>'known_revision')::bigint,actor_id;
  if result is null then raise insufficient_privilege; end if;
  return result;
end;
$$;
revoke all on function public.campus_snapshot(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.campus_snapshot(uuid,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
