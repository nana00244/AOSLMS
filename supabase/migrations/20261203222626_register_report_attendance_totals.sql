-- Serialize the backfill with all application saves. Never alter teacher register marks.
select revision from public.workspace_head where id for update;

create table private.report_attendance_recovery as
select entry_key, value, now() as captured_at from public.workspace_entries where section='conduct';
alter table private.report_attendance_recovery enable row level security;
revoke all on private.report_attendance_recovery from public, anon, authenticated;
grant select on private.report_attendance_recovery to service_role;

-- All application write RPCs advance workspace_head after writing their records.
-- Recalculate once per commit, before its existing realtime revision is published.
create function private.refresh_report_attendance() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  with marks as materialized (
    select substr(split_part(entry_key,'|',1),3) as day,
      split_part(entry_key,'|',2) as term,
      split_part(entry_key,'|',3) as student_id, value #>> '{}' as status
    from public.workspace_entries
    where section='attendance' and private.is_weekday_attendance_key(entry_key)
  ), school_days as (
    select term,count(distinct day) as total from marks group by term
  ), pupil_days as (
    select student_id,term,count(*) as recorded,
      count(*) filter(where status in ('Present','Late')) as attended
    from marks group by student_id,term
  ), terms as (
    select term from school_days
    union select split_part(entry_key,'|',2) from public.workspace_entries where section='conduct'
    union select value #>> '{}' from public.workspace_entries where section='settings' and entry_key='o:term'
  ), pupils as (
    select distinct value->>'id' as student_id from public.workspace_entries where section='students'
  ), calculated as (
    select 'o:'||p.student_id||'|'||t.term as entry_key,
      jsonb_build_object('attendanceAttended',coalesce(a.attended,0)::text,
        'attendanceTotal',coalesce(d.total,0)::text,
        'attendanceRecorded',coalesce(a.recorded,0)::text,'attendanceSource','register') as totals
    from pupils p cross join terms t
    left join pupil_days a on a.student_id=p.student_id and a.term=t.term
    left join school_days d on d.term=t.term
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
revoke all on function private.refresh_report_attendance() from public,anon,authenticated;
grant execute on function private.refresh_report_attendance() to service_role;
create trigger refresh_report_attendance before update of revision on public.workspace_head
for each row execute function private.refresh_report_attendance();

-- Correct every existing report and invalidate cached snapshots in the same transaction.
update public.workspace_head set revision=revision+1,updated_at=now() where id;
insert into public.audit_log(actor_id,action,entity)
values(null,'Recalculated report attendance from full-term register and recorded school session days','workspace');
