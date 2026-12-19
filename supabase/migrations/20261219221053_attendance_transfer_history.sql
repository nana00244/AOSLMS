-- Attribute each mark to the class on that date. Keep the original register keys
-- and the existing revision trigger so undo and offline saves remain compatible.
set local lock_timeout = '5s';
select revision from public.workspace_head where id for update;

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
      p.student_id, coalesce((
        select m.former from moves m
        where m.student_id=p.student_id and m.day>substr(e.entry_key,3,10)
        order by m.day limit 1
      ), p.class_id) as class_id, e.value #>> '{}' as status
    from public.workspace_entries e
    join pupils p on p.student_id=split_part(e.entry_key,'|',3)
    where e.section='attendance' and private.is_weekday_attendance_key(e.entry_key)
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
  ), calculated as (
    select 'o:'||p.student_id||'|'||p.term as entry_key,
      jsonb_build_object(
        'attendanceAttended',(count(a.status) filter(where a.status in ('Present','Late')))::text,
        'attendanceTotal',count(d.day)::text,
        'attendanceRecorded',count(a.status)::text,'attendanceSource','class-register') as totals
    from periods p
    left join class_days d on d.class_id=p.class_id and d.term=p.term and d.day>=p.start_date
    left join marks a on a.student_id=p.student_id and a.term=p.term and a.day=d.day and a.class_id=p.class_id
    group by p.student_id,p.term
  )
  insert into public.workspace_entries as existing(section,entry_key,ordinal,value)
    select 'conduct',c.entry_key,0,c.totals from calculated c
  on conflict(section,entry_key) do update set value=existing.value || excluded.value
    where existing.value is distinct from existing.value || excluded.value;
  new.document := new.document || jsonb_build_object('conduct','{}'::jsonb);
  return new;
end;
$$;

update public.workspace_head set revision=revision+1,updated_at=now() where id;
