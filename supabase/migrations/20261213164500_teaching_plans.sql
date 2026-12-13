-- The learning-hub service checks the school profile, subject, class and workflow.
create table public.teaching_plans (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  author text not null,
  school_year text not null,
  term smallint not null check (term between 1 and 3),
  class_id text not null,
  subject text not null,
  document jsonb not null check (jsonb_typeof(document) = 'object'),
  status text not null default 'draft' check (status in ('draft','submitted','returned','approved','taught')),
  reviewer_id uuid check (reviewer_id <> owner_id),
  reviewer text,
  feedback text,
  reviewed_at timestamptz,
  taught_on date,
  shared boolean not null default false,
  comments jsonb not null default '[]'::jsonb check (jsonb_typeof(comments) = 'array'),
  updated_at timestamptz not null default now(),
  check (not shared or status in ('approved','taught')),
  check (status not in ('approved','taught','returned') or (reviewer_id is not null and reviewed_at is not null)),
  check ((status = 'taught') = (taught_on is not null))
);
create index teaching_plan_term on public.teaching_plans (school_year, term, id);
alter table public.teaching_plans enable row level security;
revoke all on public.teaching_plans from public, anon, authenticated;
grant select,insert,update,delete on public.teaching_plans to service_role;
notify pgrst,'reload schema';
