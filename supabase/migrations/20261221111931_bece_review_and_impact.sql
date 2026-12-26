-- Authenticated school and role are resolved at the Edge. No direct client access.
create table public.aos_learning_outcomes (
 school uuid not null, year text not null, term smallint not null check(term between 1 and 3),
 published_at timestamptz not null default now(), approved_by uuid not null,
 shared boolean not null default false, metrics jsonb not null check(jsonb_typeof(metrics)='object'),
 primary key(school,year,term)
);
create table public.aos_exam_reviews (
 school uuid not null, subject text not null, edition text not null,
 form smallint not null check(form between 0 and 4), reviewer uuid not null,
 reviewed_at timestamptz not null default now(), approved boolean not null,
 primary key(school,subject,edition,form,reviewer)
);
alter table public.aos_learning_outcomes enable row level security;
alter table public.aos_exam_reviews enable row level security;
revoke all on public.aos_learning_outcomes,public.aos_exam_reviews from public,anon,authenticated;
grant select,insert,update on public.aos_learning_outcomes,public.aos_exam_reviews to service_role;
