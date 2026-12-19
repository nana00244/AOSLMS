-- Append-only journal. The authenticated learning-hub handler checks each
-- learner, class, subject, activity and intervention before accepting a row.
create table public.learner_family_entries (
  id uuid primary key,
  student_id text not null,
  class_id text not null,
  subject text not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  document jsonb not null check (
    jsonb_typeof(document)='object' and
    (document->>'id') is not distinct from id::text and
    (document->>'studentId') is not distinct from student_id and
    (document->>'classId') is not distinct from class_id and
    (document->>'subject') is not distinct from subject and
    coalesce(document->>'kind','') in ('Activity','Response','Conversation') and
    length(btrim(coalesce(document->>'message',''))) between 1 and 1200
  )
);
create index family_learner_history on public.learner_family_entries(student_id,created_at desc,id);
alter table public.learner_family_entries enable row level security;
revoke all on public.learner_family_entries from public,anon,authenticated,service_role;
grant select,insert on public.learner_family_entries to service_role;

-- Only the service can request an archived calculation. Retain the peer scores
-- needed for existing SBA scaling but exclude contacts, photos and file contents.
create function public.learner_grade_sources(actor uuid, pupil text)
returns table (year text, document jsonb)
language sql stable security invoker set search_path='' set statement_timeout='12s' as $$
 select a.year,jsonb_build_object(
  'classId',s->>'classId','term',a.document#>'{settings,term}',
  'grades',coalesce((select jsonb_object_agg(key,value) from jsonb_each(a.document->'grades')
    where split_part(key,'|',1)=pupil),'{}'::jsonb),
  'students',(select jsonb_agg(jsonb_build_object('id',r->>'id','classId',r->>'classId','status',r->>'status'))
    from jsonb_array_elements(a.document->'students') r where r->>'classId'=s->>'classId'),
  'assignments',coalesce((select jsonb_agg(x - 'description') from jsonb_array_elements(a.document->'assignments') x
    where x->>'classId'=s->>'classId'),'[]'::jsonb),
  'submissions',coalesce((select jsonb_agg(jsonb_build_object('assignmentId',x->>'assignmentId','studentId',x->>'studentId','score',x->'score'))
    from jsonb_array_elements(a.document->'submissions') x where x ? 'score'),'[]'::jsonb)
 )
 from public.academic_year_archives a
 cross join lateral jsonb_array_elements(a.document->'students') s
 where s->>'id'=pupil and exists(select 1 from public.profiles where id=actor and active and role='Administrator')
 order by a.year desc
$$;
revoke all on function public.learner_grade_sources(uuid,text) from public,anon,authenticated;
grant execute on function public.learner_grade_sources(uuid,text) to service_role;
