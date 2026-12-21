-- Extend the existing evidence journal in place. The same function is cloned for future schools.
do $backup$
declare c record;
begin
  for c in select school from private.school_versions loop
    perform private.take_school_backup(c.school,'Before intervention scheduling');
  end loop;
end $backup$;

create or replace function public.save_recovery_evidence(actor uuid, operation uuid, entry jsonb, reason text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  schedule_date text;
  calendar jsonb;
  move jsonb;
  old_due text;
  new_due text;
  step text;
  predecessor uuid;
  latest timestamptz;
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
  -- Check newly scheduled dates against the school's current calendar on offline replay.
  if payload->>'kind'='decision' or payload ? 'moves' or payload ? 'teachOn' then
    select jsonb_object_agg(entry_key,value) into calendar from public.workspace_entries
      where section='settings' and entry_key in ('o:vacation','o:reopening','o:schoolClosures');
  end if;
  select * into prior from public.learning_support_plans where id=target for update;
  if found then
    if payload->>'kind'='decision' or prior.updated_at is distinct from (entry->>'updatedAt')::timestamptz
       or prior.student_id is distinct from entry->>'studentId'
       or prior.class_id is distinct from entry->>'classId'
       or prior.subject is distinct from entry->>'subject'
       or prior.document->>'kind' is distinct from payload->>'kind'
       or prior.document->>'skillId' is distinct from payload->>'skillId'
    then raise sqlstate 'PT409'; end if;
    history:=prior.corrections;
    if prior.document->'moves' is distinct from payload->'moves' then
      foreach field in array array['teachOn','reassessOn','retainOn'] loop
        schedule_date:=payload->>field;
        if prior.document->>field is distinct from schedule_date and
          (extract(isodow from schedule_date::date)>5 or calendar->'o:schoolClosures' ? schedule_date or
           (schedule_date>=calendar->>'o:vacation' and schedule_date<calendar->>'o:reopening'))
        then raise sqlstate 'PT409'; end if;
      end loop;
    end if;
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
    elsif prior.document->'moves' is distinct from payload->'moves' then
      -- Rescheduling appends exactly one entry. It cannot also record attendance or a mark.
      move:=payload->'moves'->-1;
      if not (prior.document ? 'deliveredOn') then
        step:='Teach';
        old_due:=coalesce(prior.document->>'teachOn',prior.document->>'reviewedOn');
        new_due:=payload->>'teachOn';
      elsif not (prior.document ? 'reassessment') then
        step:='Reassessment';
        old_due:=prior.document->>'reassessOn';
        new_due:=payload->>'reassessOn';
      else
        step:='Retention';
        old_due:=prior.document->>'retainOn';
        new_due:=payload->>'retainOn';
      end if;
      if reason is not null or payload->>'kind'<>'support' or prior.document ? 'retention'
        or move is null or jsonb_typeof(payload->'moves')<>'array'
        or (payload->'moves') - (-1) is distinct from coalesce(prior.document->'moves','[]'::jsonb)
        or (prior.document-array['moves','teachOn','reassessOn','retainOn']) is distinct from
           (payload-array['moves','teachOn','reassessOn','retainOn'])
        or (step<>'Teach' and prior.document->'teachOn' is distinct from payload->'teachOn')
        or (step='Retention' and prior.document->'reassessOn' is distinct from payload->'reassessOn')
        or move->>'stage' is distinct from step or move->>'from' is distinct from old_due
        or move->>'to' is distinct from new_due or move->>'by' is distinct from actor::text
        or coalesce(move->>'reason','')='' or new_due is null or new_due<=old_due
        or move->>'on' is null or move->>'on'>=new_due or (move->>'on')::date>current_date
        or extract(isodow from new_due::date)>5
      then raise sqlstate 'PT409'; end if;
    elsif reason is not null or prior.document=payload
      or (prior.document->'deliveredOn' is not distinct from payload->'deliveredOn' and
          prior.document->'reassessOn' is distinct from payload->'reassessOn')
      or (prior.document->'deliveredOn' is not distinct from payload->'deliveredOn' and
          prior.document->'reassessment' is not distinct from payload->'reassessment' and
          prior.document->'retainOn' is distinct from payload->'retainOn')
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
    if payload->>'kind'='decision' or payload ? 'teachOn' then
      foreach field in array array['start','review','teachOn','reassessOn','retainOn'] loop
        schedule_date:=payload->>field;
        if schedule_date is not null and
          (extract(isodow from schedule_date::date)>5 or calendar->'o:schoolClosures' ? schedule_date or
           (schedule_date>=calendar->>'o:vacation' and schedule_date<calendar->>'o:reopening'))
        then raise sqlstate 'PT409'; end if;
      end loop;
    end if;
    if payload->>'kind'='decision' then
      perform pg_advisory_xact_lock(hashtextextended((entry->>'studentId')||(payload->>'skillId'),1));
      if payload->'year' is distinct from (select value from public.workspace_entries where section='settings' and entry_key='o:year')
        or payload->>'term' is distinct from (select value #>> '{}' from public.workspace_entries where section='settings' and entry_key='o:term')
        or not exists (select 1 from public.profiles where id=(payload->>'ownerId')::uuid and active and role::text in ('Teacher','Administrator'))
      then raise sqlstate 'PT409'; end if;
      select p.id into predecessor from public.learning_support_plans p
       where p.student_id=entry->>'studentId' and p.class_id=entry->>'classId' and p.subject=entry->>'subject'
        and p.document->>'kind'='decision' and p.document->>'skillId'=payload->>'skillId'
        and p.document->>'purpose'=payload->>'purpose' and p.document->'year'=payload->'year'
        and (payload->>'purpose'='Gap' or p.document->'term'=payload->'term')
       order by p.updated_at desc limit 1;
      if predecessor is distinct from (payload->>'previousId')::uuid then raise sqlstate 'PT409'; end if;
      select t.at_time into latest from (
        select (r->>'date')::date as day,(r->>'recordedAt')::timestamptz as at_time
        from public.learning_support_plans p cross join lateral
          (values(p.document->'result'),(p.document->'reassessment'),(p.document->'retention')) as scores(r)
        where p.student_id=entry->>'studentId' and p.class_id=entry->>'classId' and p.subject=entry->>'subject'
          and p.document->>'skillId'=payload->>'skillId' and r is not null
        union all
        select (a.created_at at time zone 'UTC')::date,a.created_at from public.learning_hub_attempts a
          where a.student_id=entry->>'studentId' and a.lesson_id=payload->>'skillId'
      ) t where t.day<=current_date order by t.day desc,t.at_time desc limit 1;
      if latest is distinct from (payload->>'evidenceAt')::timestamptz or
        (payload->>'purpose'='Gap' and latest is null) then raise sqlstate 'PT409'; end if;
    elsif payload->>'kind'='check' then
      -- A regenerated operation ID must not create the same marked event twice.
      perform pg_advisory_xact_lock(hashtextextended((entry->>'studentId')||(payload->>'skillId'),1));
      if exists (select 1 from public.learning_support_plans p
        where p.student_id=entry->>'studentId' and p.class_id=entry->>'classId'
        and p.subject=entry->>'subject' and p.document->>'skillId'=payload->>'skillId'
        and p.document->'result'->>'recordedAt'=payload->'result'->>'recordedAt')
      then raise sqlstate 'PT409'; end if;
    else
      if (payload ? 'ownerId' and payload->>'ownerId' is distinct from actor::text) or payload ?| array['moves','deliveredOn','reassessment','retention']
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

do $schools$
declare c record;
  definition text:=pg_get_functiondef('public.save_recovery_evidence(uuid,uuid,jsonb,text)'::regprocedure);
begin
  for c in select school from private.school_versions where school<>'00000000-0000-0000-0000-000000000000' loop
    execute replace(definition,'public.',private.campus_schema(c.school)||'.');
  end loop;
end $schools$;
