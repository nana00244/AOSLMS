-- Serialize the correction with workspace saves. Preserve marks, trigger and ACLs.
set local lock_timeout = '5s';
select revision from public.workspace_head where id for update;

create or replace function private.refresh_report_attendance() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if current_setting('aos.skip_report_attendance', true) = 'on' then return new; end if;
  with pupils as materialized (
    select value->>'id' as student_id, value->>'classId' as class_id
    from public.workspace_entries where section='students'
  ), marks as materialized (
    select substr(e.entry_key,3,10) as day, split_part(e.entry_key,'|',2) as term,
      p.student_id, p.class_id, e.value #>> '{}' as status
    from public.workspace_entries e
    join pupils p on p.student_id=split_part(e.entry_key,'|',3)
    where e.section='attendance' and private.is_weekday_attendance_key(e.entry_key)
      and e.entry_key ~ '^o:[0-9-]+[|][1-3][|][^|]+$'
  ), class_days as (
    select class_id, term, count(distinct day) as total from marks group by class_id, term
  ), pupil_days as (
    select student_id,term,count(*) as recorded,
      count(*) filter(where status in ('Present','Late')) as attended
    from marks group by student_id,term
  ), terms as (
    select term from class_days
    union select split_part(entry_key,'|',2) from public.workspace_entries where section='conduct'
    union select value #>> '{}' from public.workspace_entries where section='settings' and entry_key='o:term'
  ), calculated as (
    select 'o:'||p.student_id||'|'||t.term as entry_key,
      jsonb_build_object('attendanceAttended',coalesce(a.attended,0)::text,
        'attendanceTotal',coalesce(d.total,0)::text,
        'attendanceRecorded',coalesce(a.recorded,0)::text,'attendanceSource','class-register') as totals
    from pupils p cross join terms t
    left join pupil_days a on a.student_id=p.student_id and a.term=t.term
    left join class_days d on d.class_id=p.class_id and d.term=t.term
    where p.student_id is not null and t.term in ('1','2','3')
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
insert into public.audit_log(actor_id,action,entity)
values(null,'Recalculated report session totals by class and term from saved registers','workspace');
