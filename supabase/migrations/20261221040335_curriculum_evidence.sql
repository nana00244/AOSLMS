-- Reuse the authenticated, revision-locked gradebook transaction and school evidence journal.
-- Existing schools and new school installations use identical scoped function bodies.
do $upgrade$
declare
  c record;
  original text;
  patched text;
  definition text;
  ns text;
  projection text := $project$
 -- Keep a single live result per teacher-approved column and learner.
 declare
   task jsonb;
   column_link record;
   cell record;
   mark jsonb;
   assessment jsonb;
   course text;
   activity text;
   points numeric;
   possible numeric;
   factor int;
   school_year text;
   author text;
   old_score public.learning_support_plans%rowtype;
   checked_at timestamptz;
   link jsonb;
 begin
   if actor_role::text in ('Teacher','Administrator') then
     select value #>> '{}' into school_year from public.workspace_entries where section='settings' and entry_key='o:year';
     select full_name into author from public.profiles where id=actor;
     for task in select d.value from jsonb_to_recordset(delta->'upserts') d(section text,value jsonb)
       where d.section='assignments'
     loop
       -- Withdrawing a mark retains its journal and removes the live score.
       update public.learning_support_plans p set
         document=jsonb_build_object('kind','withdrawn','skillId',p.document->'skillId','previous',p.document->'result',
           'reason','Column removed, reassigned or mark withdrawn','by',actor),
         updated_by=actor,updated_at=clock_timestamp()
       where p.class_id=task->>'classId' and p.document->>'kind'='check'
         and p.document#>>'{result,mapping,assignmentId}'=task->>'id'
         and p.document#>>'{result,mapping,year}'=school_year
         and (task->'skillLinks'->(p.document#>>'{result,mapping,slot}')->>'skillId' is distinct from p.document->>'skillId'
          or jsonb_typeof(task->'slotScores'->p.student_id->(p.document#>>'{result,mapping,slot}')->'score') is distinct from 'number'
          or task->'slotScores'->p.student_id->(p.document#>>'{result,mapping,slot}')->>'feedbackType' in ('absent','not_submitted'));
       activity:=case
         when task->>'category' ilike '%home%' then 'Homework'
         when task->>'category' ilike '%quiz%' then 'Quiz'
         when task->>'category' ilike '%exam%' then 'End-of-term examination'
         when task->>'category' ilike '%test%' then 'Class test'
         when task->>'category' ilike '%project%' or task->>'category' ilike '%practical%' then 'Practical assessment'
         else 'Class exercise' end;
       for column_link in select * from jsonb_each(task->'skillLinks') loop
         link:=column_link.value;
         course:=link->>'subject';
         for cell in select * from jsonb_each(task->'slotScores') loop
           mark:=cell.value->column_link.key;
           if jsonb_typeof(mark->'score') is distinct from 'number' or mark->>'feedbackType' in ('absent','not_submitted') then continue; end if;
           points:=(mark->>'score')::numeric;
           possible:=coalesce((mark->>'maxPoints')::numeric,
             (select (sl->>'maxPoints')::numeric from jsonb_array_elements(task->'slots') sl where sl->>'slotKey'=column_link.key limit 1));
           if points<0 or possible is null or possible<=0 or points>possible then raise exception 'Verify the linked column marks.'; end if;
           factor:=case when trunc(points)=points and trunc(possible)=possible then 1 else 100 end;
           if possible*factor>1000000 or round(points*factor)<>points*factor or round(possible*factor)<>possible*factor then
             raise exception 'Linked marks support up to two decimal places.';
           end if;
           select * into old_score from public.learning_support_plans p
             where p.student_id=cell.key and p.class_id=task->>'classId' and p.subject=course
             and p.document->>'kind'='check' and p.document->>'skillId'=link->>'skillId'
             and p.document#>>'{result,mapping,assignmentId}'=task->>'id'
             and p.document#>>'{result,mapping,year}'=school_year
             and p.document#>>'{result,mapping,slot}'=column_link.key for update;
           checked_at:=clock_timestamp();
           if old_score.id is not null then
             assessment:=(old_score.document->'result')||jsonb_build_object('correct',round(points*factor),'total',round(possible*factor));
             if assessment=old_score.document->'result' then continue; end if;
             update public.learning_support_plans set document=jsonb_set(document,'{result}',assessment),
               updated_by=actor,updated_at=checked_at,
               corrections=corrections||jsonb_build_array(jsonb_build_object('stage','result','before',old_score.document->'result',
                'after',assessment,'reason','Class score grid correction · '||column_link.key,'by',author,'actor',actor,'at',checked_at))
             where id=old_score.id;
           else
             assessment:=jsonb_build_object('correct',round(points*factor),'total',round(possible*factor),
               'date',least(coalesce((mark->>'updatedAt')::timestamptz::date,current_date),current_date),
               'recordedAt',checked_at,'mapping',jsonb_build_object('assignmentId',task->>'id','slot',column_link.key,
                 'year',school_year,'activity',activity,'title',left(task->>'title',200),'criterion',column_link.key));
             insert into public.learning_support_plans(id,student_id,class_id,subject,document,updated_at,updated_by)
               values(gen_random_uuid(),cell.key,task->>'classId',course,
                 jsonb_build_object('kind','check','skillId',link->>'skillId','result',assessment),checked_at,actor);
           end if;
         end loop;
       end loop;
     end loop;
   end if;
 end;
$project$;
begin
  for c in select school from private.school_versions loop
    perform private.take_school_backup(c.school,'Before linked assessment evidence');
  end loop;
  original:=pg_get_functiondef('public.commit_workspace_delta(bigint,jsonb,uuid,text,uuid)'::regprocedure);
  patched:=replace(original,'update public.workspace_head set document=delta',projection||' update public.workspace_head set document=delta');
  if patched=original then raise exception 'Unexpected gradebook function'; end if;
  execute patched;
  original:=pg_get_functiondef('public.save_recovery_evidence(uuid,uuid,jsonb,text)'::regprocedure);
  patched:=replace(original,'field:=case baseline->>''source'' when ''Diagnostic'' then ''result''',
    'field:=case coalesce(baseline#>>''{mapping,activity}'',baseline->>''source'') when ''Diagnostic'' then ''result'' when baseline#>>''{mapping,activity}'' then ''result''');
  if patched=original then raise exception 'Unexpected baseline lookup'; end if;
  patched:=replace(patched,'if changed is not null then',$protect$
    if changed is not null and (prior.document#>'{result,mapping}' ?| array['assignmentId','attemptId']) then
      raise sqlstate 'PT409';
    end if;
    if changed is not null then$protect$);
  patched:=replace(patched,'-- A regenerated operation ID',$mock$
      if payload#>>'{result,mapping,attemptId}' is not null then
        perform pg_advisory_xact_lock(hashtextextended(payload#>>'{result,mapping,attemptId}',2));
        if exists (select 1 from public.learning_support_plans p
          where p.student_id=entry->>'studentId' and p.document#>>'{result,mapping,attemptId}'=payload#>>'{result,mapping,attemptId}'
          and exists(select 1 from jsonb_array_elements(payload#>'{result,mapping,questions}') item
            where p.document#>'{result,mapping,questions}' @> jsonb_build_array(item)))
        then raise sqlstate 'PT409'; end if;
      end if;
      -- A regenerated operation ID$mock$);
  execute patched;
  for c in select school from private.school_versions where school<>'00000000-0000-0000-0000-000000000000' loop
    ns:=private.campus_schema(c.school);
    for definition in select pg_get_functiondef(p.oid) from pg_proc p
      where p.pronamespace='public'::regnamespace and p.proname in ('save_recovery_evidence','commit_workspace_delta')
    loop
      execute replace(replace(definition,'public.',ns||'.'),ns||'.app_role','public.app_role');
    end loop;
  end loop;
end $upgrade$;
