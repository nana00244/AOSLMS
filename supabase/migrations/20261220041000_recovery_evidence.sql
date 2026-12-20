-- An acknowledgement and its school record commit together. Keep the exact
-- request to distinguish a network retry from reusing an operation ID.
alter table public.learning_support_plans add column corrections jsonb not null default '[]'::jsonb;
create table public.recovery_receipts (
 actor uuid not null, operation_id uuid not null, plan_id uuid not null,
 request jsonb not null, saved_at timestamptz not null, primary key(actor,operation_id)
);
alter table public.recovery_receipts enable row level security;
revoke all on public.recovery_receipts from public,anon,authenticated,service_role;
grant select,insert on public.recovery_receipts to service_role;

create function public.save_recovery_evidence(actor uuid, operation uuid, entry jsonb, reason text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  prior public.learning_support_plans%rowtype;
  saved public.learning_support_plans%rowtype;
  receipt public.recovery_receipts%rowtype;
  request_body jsonb:=jsonb_build_object('plan',entry,'reason',reason);
  payload jsonb:=entry->'document';
  target uuid:=(entry->>'id')::uuid;
  stamp timestamptz;
  history jsonb:='[]'::jsonb;
  field text;
  changed text;
  before_score jsonb;
  after_score jsonb;
  reviewer text;
  baseline jsonb:=payload->'baseline';
begin
  select full_name into reviewer from public.profiles where id=actor and active and role::text in ('Teacher','Administrator');
  if not found then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text||operation::text,0));
  select * into receipt from public.recovery_receipts as r where r.actor=$1 and r.operation_id=$2;
  if found then
    if receipt.request<>request_body then raise sqlstate 'PT409'; end if;
    select * into strict saved from public.learning_support_plans where id=receipt.plan_id;
    if saved.updated_at<>receipt.saved_at then raise sqlstate 'PT409'; end if;
    return to_jsonb(saved);
  end if;
  select * into prior from public.learning_support_plans where id=target for update;
  if found then
    if prior.updated_at is distinct from (entry->>'updatedAt')::timestamptz
       or prior.student_id is distinct from entry->>'studentId'
       or prior.class_id is distinct from entry->>'classId'
       or prior.subject is distinct from entry->>'subject'
       or prior.document->>'kind' is distinct from payload->>'kind'
       or prior.document->>'skillId' is distinct from payload->>'skillId'
    then raise sqlstate 'PT409'; end if;
    history:=prior.corrections;
    stamp:=greatest(clock_timestamp(),prior.updated_at+interval '1 microsecond');
    -- Only explicit, reasoned corrections can change an existing score.
    foreach field in array array['result','reassessment','retention'] loop
      if prior.document ? field and prior.document->field is distinct from payload->field then
        if changed is not null or not (payload ? field)
           or ((prior.document->field) - 'correct' - 'missedIds') is distinct from ((payload->field) - 'correct' - 'missedIds')
           or prior.document->field->'correct' = payload->field->'correct'
        then raise sqlstate 'PT409'; end if;
        changed:=field;
        before_score:=prior.document->field;
        after_score:=payload->field;
      end if;
    end loop;
    if changed is not null then
      if length(trim(coalesce(reason,''))) not between 3 and 500
        or (prior.document-changed) is distinct from (payload-changed)
      then raise sqlstate 'PT409'; end if;
      history:=history||jsonb_build_array(jsonb_build_object('stage',changed,'before',before_score,
        'after',after_score,'reason',reason,'by',reviewer,'actor',actor,'at',stamp));
    elsif reason is not null or prior.document=payload
      or (prior.document-array['deliveredOn','reassessOn','retainOn','reassessment','retention']) is distinct from
         (payload-array['deliveredOn','reassessOn','retainOn','reassessment','retention'])
      or (prior.document ? 'deliveredOn' and (prior.document->'deliveredOn' is distinct from payload->'deliveredOn'
         or prior.document->'reassessOn' is distinct from payload->'reassessOn'))
      or (prior.document ? 'reassessment' and prior.document->'retainOn' is distinct from payload->'retainOn')
    then raise sqlstate 'PT409'; end if;
    update public.learning_support_plans set document=payload,updated_at=stamp,updated_by=actor,corrections=history
      where id=target returning * into saved;
  else
    if entry ? 'updatedAt' or reason is not null then raise sqlstate 'PT409'; end if;
    if payload->>'kind'='check' then
      -- A regenerated operation ID must not create the same marked event twice.
      perform pg_advisory_xact_lock(hashtextextended((entry->>'studentId')||(payload->>'skillId'),1));
      if exists (select 1 from public.learning_support_plans p
        where p.student_id=entry->>'studentId' and p.class_id=entry->>'classId'
        and p.subject=entry->>'subject' and p.document->>'skillId'=payload->>'skillId'
        and p.document->'result'->>'recordedAt'=payload->'result'->>'recordedAt')
      then raise sqlstate 'PT409'; end if;
    else
      if payload ?| array['deliveredOn','reassessment','retention']
        or trim(reviewer) is distinct from payload->>'reviewedBy'
      then raise sqlstate 'PT409'; end if;
      -- An offline approval must still match evidence for this learner and skill.
      if baseline->>'source'='Learning Hub' then
        if not exists (select 1 from public.learning_hub_attempts a
          where a.student_id=entry->>'studentId' and a.lesson_id=payload->>'skillId'
          and a.created_at=(baseline->>'recordedAt')::timestamptz
          and (a.created_at at time zone 'UTC')::date=(baseline->>'date')::date
          and a.correct=(baseline->>'correct')::int and a.total=(baseline->>'total')::int)
        then raise sqlstate 'PT409'; end if;
      else
        field:=case baseline->>'source' when 'Diagnostic' then 'result'
           when 'Reassessment' then 'reassessment' when 'Retention' then 'retention' end;
        if not exists (select 1 from public.learning_support_plans p
          where p.student_id=entry->>'studentId' and p.class_id=entry->>'classId'
          and p.subject=entry->>'subject' and p.document->>'skillId'=payload->>'skillId'
          and p.document->field = (baseline - array['source','studentId','skillId']) for share)
        then raise sqlstate 'PT409'; end if;
      end if;
    end if;
    stamp:=clock_timestamp();
    insert into public.learning_support_plans(id,student_id,class_id,subject,document,updated_at,updated_by)
      values(target,entry->>'studentId',entry->>'classId',entry->>'subject',payload,stamp,actor)
      returning * into saved;
  end if;
  insert into public.recovery_receipts(actor,operation_id,plan_id,request,saved_at)
    values(actor,operation,target,request_body,stamp);
  return to_jsonb(saved);
end
$$;
revoke all on function public.save_recovery_evidence(uuid,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.save_recovery_evidence(uuid,uuid,jsonb,text) to service_role;
