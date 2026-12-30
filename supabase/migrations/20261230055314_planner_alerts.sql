-- Review alerts are committed or rolled back with the planner change.
create table public.planner_alerts (
  id uuid primary key default gen_random_uuid(),
  campus_id uuid references public.aos_campuses(id) on delete cascade,
  recipient uuid not null,
  plan_id uuid not null,
  event text not null check (event in ('submitted','approved','returned','comment')),
  is_scheme boolean not null,
  school_year text not null,
  term smallint not null,
  week smallint,
  class_id text not null,
  subject text not null,
  author text not null,
  created_at timestamptz not null default clock_timestamp(),
  read_at timestamptz
);
create index planner_alert_inbox on public.planner_alerts(recipient,campus_id,created_at desc);
create index planner_alert_source on public.planner_alerts(plan_id,campus_id);
alter table public.planner_alerts enable row level security;
revoke all on public.planner_alerts from public,anon,authenticated;
grant select,update on public.planner_alerts to service_role;

create function private.planner_alert() returns trigger language plpgsql
security definer set search_path='' as $$
declare
  campus uuid := case when tg_table_schema <> 'public' then substring(tg_table_schema from 8)::uuid end;
  kind text;
  recipients uuid[];
begin
  if tg_op='DELETE' then
    delete from public.planner_alerts where plan_id=old.id and campus_id is not distinct from campus;
    return old;
  end if;
  -- A full term generates one alert, regardless of how many lessons it contains.
  if new.review_scheme_id is not null or old.review_scheme_id is not null then return new; end if;
  if old.status='submitted' and new.status<>'submitted' then
    delete from public.planner_alerts where plan_id=new.id and event='submitted'
      and campus_id is not distinct from campus;
  end if;
  if new.status='submitted' and old.status<>'submitted' then
    kind := 'submitted';
    execute format('select array_agg(id) from %I.profiles where active and role=''Administrator'' and id<>$1',tg_table_schema)
      into recipients using new.owner_id;
  elsif old.status='submitted' and new.status in ('returned','approved') then
    kind := new.status;
  elsif new.status='submitted' and old.status='submitted' and
    (new.feedback is distinct from old.feedback or new.comments is distinct from old.comments) then
    kind := 'comment';
  elsif new.shared and jsonb_array_length(new.comments)>jsonb_array_length(old.comments)
    and new.comments->-1->>'author' is distinct from new.author then
    kind := 'comment';
  else return new;
  end if;
  if kind<>'submitted' then recipients:=array[new.owner_id]; end if;
  insert into public.planner_alerts(campus_id,recipient,plan_id,event,is_scheme,school_year,term,week,class_id,subject,author)
    select campus,uid,new.id,kind,coalesce(new.document->>'kind'='term-scheme',false),
      new.school_year,new.term,(new.document->>'week')::smallint,new.class_id,new.subject,new.author
      from unnest(recipients) uid;
  return new;
end $$;
revoke all on function private.planner_alert() from public,anon,authenticated;
create trigger planner_alert after update or delete on public.teaching_plans
  for each row execute function private.planner_alert();

-- Hosted schools use separate tables and profiles. Install after the LMS tables exist.
create function private.install_planner_alerts(cid uuid) returns void
language plpgsql security definer set search_path='' as $$
declare ns text:=private.campus_schema(cid);
begin
  execute format('alter table %I.teaching_plans add column if not exists review_scheme_id uuid',ns);
  execute format('create trigger planner_alert after update or delete on %I.teaching_plans for each row execute function private.planner_alert()',ns);
end $$;
revoke all on function private.install_planner_alerts(uuid) from public,anon,authenticated;
create function private.setup_planner_alerts() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  perform private.install_planner_alerts(new.id);
  return new;
end $$;
revoke all on function private.setup_planner_alerts() from public,anon,authenticated;
create trigger setup_planner_alerts after insert on public.aos_campuses
  for each row when(new.kind='hosted') execute function private.setup_planner_alerts();
do $$ declare c record; begin
  for c in select id from public.aos_campuses where kind='hosted' loop
    perform private.install_planner_alerts(c.id);
  end loop;
end $$;
notify pgrst,'reload schema';
