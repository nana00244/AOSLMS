-- The Edge Function supplies only pupils, lessons and assignments in the actor's scope.
-- Limit by a small roster batch, never by the number of attempts a pupil may save.
create or replace function public.hub_activity_summary(
  pupil_ids text[], lesson_ids text[], assignment_ids uuid[]
) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with ranked as (
    select a.*,
      row_number() over by_pupil as recent_rank,
      row_number() over by_skill as skill_rank,
      count(*) over totals as attempts,
      sum(a.score) over totals as score_sum
    from public.learning_hub_attempts a
    where a.student_id = any(pupil_ids)
      and a.lesson_id = any(lesson_ids)
      and (a.assignment_id is null or a.assignment_id = any(assignment_ids))
    window
      by_pupil as (partition by a.student_id order by a.created_at desc, a.id desc),
      totals as (partition by a.student_id, a.lesson_id, a.assignment_id),
      by_skill as (totals order by a.created_at desc, a.id desc)
  )
  select jsonb_build_object(
    'attempts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'student_id', student_id, 'lesson_id', lesson_id,
        'assignment_id', assignment_id, 'created_at', created_at,
        'correct', correct, 'total', total, 'score', score,
        -- Only the latest attempt carries group totals. Older recent entries are display-only.
        'attempt_count', case when skill_rank = 1 then attempts else 0 end,
        'score_sum', case when skill_rank = 1 then score_sum else 0 end
      )) from ranked where skill_rank = 1 or recent_rank <= 15
    ), '[]'::jsonb),
    'readings', coalesce((
      select jsonb_agg(to_jsonb(r)) from public.learning_hub_readings r
      where r.student_id = any(pupil_ids)
        and r.lesson_id = any(lesson_ids)
        and (r.assignment_id is null or r.assignment_id = any(assignment_ids))
    ), '[]'::jsonb)
  );
$$;
revoke all on function public.hub_activity_summary(text[], text[], uuid[]) from public, anon, authenticated;
grant execute on function public.hub_activity_summary(text[], text[], uuid[]) to service_role;

-- Staff-authored learning plans and learner submissions are separate from workspace exports.
create table public.learning_support_plans (
  id uuid primary key,
  student_id text not null,
  class_id text not null,
  subject text not null,
  document jsonb not null check (jsonb_typeof(document) = 'object'),
  updated_by uuid not null,
  updated_at timestamptz not null default now()
);
create index support_plan_class on public.learning_support_plans(class_id,student_id);
create unique index support_plan_open on public.learning_support_plans(class_id,student_id,(document->>'skillId'))
  where document->>'kind' = 'support' and document->'retention' is null;
create table public.bece_attempts (
  id uuid primary key,
  student_id text not null,
  class_id text not null,
  subject text not null,
  submitted_at timestamptz not null default now(),
  document jsonb not null check (jsonb_typeof(document) = 'object'),
  marks jsonb,
  feedback text,
  marked_at timestamptz,
  marked_by uuid
);
create index bece_learner_history on public.bece_attempts(student_id,submitted_at desc);
create index bece_class_history on public.bece_attempts(class_id,submitted_at desc);
alter table public.learning_support_plans enable row level security;
alter table public.bece_attempts enable row level security;
revoke all on public.learning_support_plans, public.bece_attempts from public, anon, authenticated;
grant select,insert,update on public.learning_support_plans, public.bece_attempts to service_role;
notify pgrst,'reload schema';
