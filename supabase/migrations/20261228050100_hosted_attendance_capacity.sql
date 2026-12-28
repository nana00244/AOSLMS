-- Function-only upgrade. No data rewrite or revision change.
set local lock_timeout = '5s';

create or replace function private.reflect_campus() returns trigger language plpgsql security invoker set search_path='' as $$
declare
 cid uuid:=tg_argv[0]::uuid;
 old_school public.aos_campuses%rowtype;
 admissions jsonb; roll jsonb; days jsonb; names jsonb; settings jsonb; quick jsonb;
begin
 if current_setting('aos.from_group',true)='yes' then return new;end if;
 select * into strict old_school from public.aos_campuses where id=cid for update;
 -- Build one lookup per school. A nested JSON "value" previously shadowed the pupil row.
 select jsonb_object_agg(p->>'id',p->>'admission') into admissions
 from jsonb_array_elements(old_school.records->'pupils') as pupils(p)
 where p->>'id' is not null;
 execute format($q$
 select coalesce(jsonb_agg(jsonb_build_object('id',value->>'id','room',value->>'classId','name',value->>'name',
 'admission',coalesce($1->>(value->>'id'),value->>'id'))
 order by ordinal) filter(where section='students'),'[]'),
 coalesce(jsonb_object_agg(split_part(substr(entry_key,3),'|',3)||'|'||split_part(entry_key,'|',2)||'|'||substr(entry_key,3,10),value)
 filter(where section='attendance'),'{}'),
 coalesce(jsonb_agg(value order by ordinal) filter(where section='classes'),'[]'),
 jsonb_object_agg(substr(entry_key,3),value) filter(where section='settings' and entry_key in ('o:year','o:term','o:name'))
 from %I.workspace_entries where section in ('students','attendance','classes','settings')
 $q$,tg_table_schema) into roll,days,names,settings using admissions;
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

create or replace function private.refresh_report_attendance() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if current_setting('aos.skip_report_attendance',true)='on' then return new; end if;
  with pupils as materialized (
    select value->>'id' as student_id, value->>'classId' as class_id,
      value->'classHistory' as history
    from public.workspace_entries where section='students'
  ), moves as materialized (
    select student_id, m->>'from' as former, m->>'date' as day,
      m->>'term' as term, m->>'year' as year
    from pupils cross join lateral jsonb_array_elements(history) m
  ), marks as materialized (
    select substr(e.entry_key,3,10) as day, split_part(e.entry_key,'|',2) as term,
      p.student_id, coalesce(case when p.history is not null then (
        select m->>'from' from jsonb_array_elements(p.history) m
        where m->>'date'>substr(e.entry_key,3,10)
        order by m->>'date' limit 1
      ) end, p.class_id) as class_id, e.value #>> '{}' as status
    from public.workspace_entries e
    join pupils p on p.student_id=split_part(e.entry_key,'|',3)
    -- attendance_weekdays_only validates the calendar date on insert/update.
    where e.section='attendance'
      and e.entry_key ~ '^o:[0-9-]+[|][1-3][|][^|]+$'
  ), class_days as (
    select distinct class_id, term, day from marks
  ), terms as (
    select term from class_days
    union select split_part(entry_key,'|',2) from public.workspace_entries where section='conduct'
    union select value #>> '{}' from public.workspace_entries where section='settings' and entry_key='o:term'
  ), year_moves as (
    select * from moves where year=(select value #>> '{}' from public.workspace_entries
      where section='settings' and entry_key='o:year')
  ), periods as materialized (
    select p.student_id,t.term,
      coalesce((select former from year_moves m where m.student_id=p.student_id
        and m.term>t.term order by m.day limit 1),p.class_id) as class_id,
      coalesce((select max(m.day) from year_moves m where m.student_id=p.student_id
        and m.term<=t.term),'') as start_date
    from pupils p cross join terms t
    where p.student_id is not null and t.term in ('1','2','3')
  ), recorded as (
    -- Count a pupil's own marks independently of the other pupils in the class.
    select p.student_id,p.term,count(a.status) as marked,
      count(a.status) filter(where a.status in ('Present','Late')) as attended
    from periods p join marks a on a.student_id=p.student_id and a.term=p.term
      and a.class_id=p.class_id and a.day>=p.start_date
    group by p.student_id,p.term
  ), calculated as (
    select 'o:'||p.student_id||'|'||p.term as entry_key,
      jsonb_build_object(
        'attendanceAttended',coalesce(r.attended,0)::text,
        'attendanceTotal',count(d.day)::text,
        'attendanceRecorded',coalesce(r.marked,0)::text,'attendanceSource','class-register') as totals
    from periods p
    left join class_days d on d.class_id=p.class_id and d.term=p.term and d.day>=p.start_date
    left join recorded r on r.student_id=p.student_id and r.term=p.term
    group by p.student_id,p.term,r.marked,r.attended
  )
  -- The workspace revision lock serializes writers. Avoid locking every unchanged
  -- report on every save, even for pupils in other classes.
  insert into public.workspace_entries as existing(section,entry_key,ordinal,value)
    select 'conduct',c.entry_key,0,c.totals from calculated c
    left join public.workspace_entries prior on prior.section='conduct' and prior.entry_key=c.entry_key
    where prior.entry_key is null or not (prior.value @> c.totals)
  on conflict(section,entry_key) do update set value=existing.value || excluded.value
    where existing.value is distinct from existing.value || excluded.value;
  new.document := new.document || jsonb_build_object('conduct','{}'::jsonb);
  return new;
end;
$$;

-- New schools copy the template above in private.install_campus. Replace the
-- existing copies in place too, keeping trigger bindings and grants unchanged.
do $upgrade$
declare
  ns text;
  definition text := pg_get_functiondef('private.refresh_report_attendance()'::regprocedure);
begin
  for ns in select private.campus_schema(id) from public.aos_campuses where kind='hosted' loop
    execute replace(replace(definition,'public.',ns||'.'),'private.',ns||'.');
  end loop;
end;
$upgrade$;
