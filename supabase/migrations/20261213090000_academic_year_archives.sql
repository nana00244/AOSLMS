-- The active year keeps the existing term-based keys. Closing it moves the complete
-- academic record out of the hot workspace before those keys can be used again.
create table public.academic_year_archives (
  year text primary key,
  archived_at timestamptz not null default now(),
  archived_by uuid not null,
  document jsonb not null
);
alter table public.academic_year_archives enable row level security;
revoke all on public.academic_year_archives from public, anon, authenticated;
grant select, insert on public.academic_year_archives to service_role;

create function public.close_academic_year(
  expected_revision bigint, actor uuid, current_year_label text, next_year_label text,
  vacation_date date, reopening_date date
) returns bigint language plpgsql security invoker set search_path = ''
set lock_timeout='3s' set statement_timeout='30s' as $$
declare
  rev bigint;
  source_doc jsonb;
  next_settings jsonb;
begin
  select revision into rev from public.workspace_head where id for update;
  if rev is distinct from expected_revision then
    raise exception 'Conflict: records changed. Reload and try again.' using errcode='PT409';
  end if;
  if not exists (select 1 from public.profiles where id=actor and active and role='Administrator') then
    raise exception 'Only an active administrator can close an academic year';
  end if;
  if nullif(btrim(current_year_label),'') is null or next_year_label is null
     or next_year_label !~ '^[0-9]{4}/[0-9]{4}$'
     or right(next_year_label,4)::int <> left(next_year_label,4)::int + 1
     or left(next_year_label,4)::int <= coalesce(substring(current_year_label from '[0-9]{4}')::int,0)
     or exists (select 1 from public.academic_year_archives where year=next_year_label)
     or vacation_date is null or reopening_date is null or reopening_date <= vacation_date then
    raise exception 'Check the next academic year and dates';
  end if;

  select document into source_doc from public.school_workspace where id;
  if source_doc #>> '{settings,year}' is distinct from current_year_label then
    raise exception 'Academic year changed';
  end if;
  -- Keep reports independent of later class moves, student edits and school branding.
  insert into public.academic_year_archives(year, archived_by, document)
  select current_year_label, actor, jsonb_object_agg(key, value)
    from jsonb_each(source_doc)
    where key in ('version','settings','students','classes','assignments','submissions',
                  'grades','remarks','conduct','verified','attendance');

  -- Legacy payments did not always carry a year. Never count them again next year.
  update public.workspace_entries set value=jsonb_set(value,'{year}',to_jsonb(current_year_label))
   where section='payments' and coalesce(value->>'year','')='';
  delete from public.workspace_entries where section in
    ('grades','remarks','conduct','verified','attendance','assignments','submissions');
  next_settings := jsonb_build_object(
    'year', next_year_label, 'term', 1, 'academicCycleId', gen_random_uuid(),
    'vacation', vacation_date, 'reopening', reopening_date
  );
  insert into public.workspace_entries(section,entry_key,ordinal,value)
    select 'settings','o:'||key,0,value from jsonb_each(next_settings)
    on conflict(section,entry_key) do update set value=excluded.value;
  -- There is no attendance left to aggregate in the new cycle.
  perform set_config('aos.skip_report_attendance','on',true);
  update public.workspace_head set revision=revision+1,updated_at=now()
    where id returning revision into rev;
  perform set_config('aos.skip_report_attendance','off',true);
  insert into public.audit_log(actor_id,action,entity)
    values(actor,'Archived '||current_year_label||' and opened '||next_year_label,'workspace');
  return rev;
end;
$$;
revoke all on function public.close_academic_year(bigint,uuid,text,text,date,date) from public,anon,authenticated;
grant execute on function public.close_academic_year(bigint,uuid,text,text,date,date) to service_role;
-- A pupil's earlier photo may no longer be on the active roster. Only the
-- administrator's historical reports can use this fallback.
create function public.archived_student_photos(actor uuid, refs jsonb)
returns jsonb language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_agg(distinct s->>'photo'),'[]'::jsonb)
  from public.academic_year_archives a
  cross join lateral jsonb_array_elements(a.document->'students') as s
  where refs ? (s->>'photo') and exists(
    select 1 from public.profiles where id=actor and active and role='Administrator'
  );
$$;
revoke all on function public.archived_student_photos(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.archived_student_photos(uuid,jsonb) to service_role;
notify pgrst,'reload schema';
