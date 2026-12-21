-- Continue a transferred pupil's open work without moving or duplicating historical rows.
do $upgrade$
declare c record; original text; patched text; ns text;
begin
 for c in select school from private.school_versions loop
   perform private.take_school_backup(c.school,'Before learner continuity');
 end loop;
 original:=pg_get_functiondef('public.save_recovery_evidence(uuid,uuid,jsonb,text)'::regprocedure);
 patched:=replace(original,'schedule_date text;', 'schedule_date text; enrolment jsonb; rooms text[];');
 patched:=replace(patched,'select * into receipt from public.recovery_receipts',$check$
 select value into enrolment from public.workspace_entries
 where section='students' and value->>'id'=entry->>'studentId' for share;
 if enrolment is null or enrolment->>'classId' is distinct from entry->>'classId'
    or enrolment->>'status' is distinct from 'Active' then raise sqlstate 'PT409'; end if;
 rooms:=array[entry->>'classId']||array(select h->>'from' from jsonb_array_elements(enrolment->'classHistory') h where h->>'from' is not null);
 select * into receipt from public.recovery_receipts$check$);
 patched:=replace(patched,'or prior.class_id is distinct from entry->>''classId''',$carry$
 or (prior.class_id is distinct from entry->>'classId' and
     (not (prior.class_id=any(rooms)) or prior.document->>'kind'<>'support'
      or prior.document ? 'retention' or reason is not null))
 $carry$);
 patched:=replace(patched, 'payload->>''purpose''=''Gap'' or p.document->''term''','payload->>''purpose'' in (''Gap'',''Handover'') or p.document->''term''');
 -- Current decisions retain their own class and predecessor chain.
 patched:=regexp_replace(patched,
   $pattern$p[.]class_id=entry->>'classId'(?=\s+and p[.]subject=entry->>'subject'\s+and p[.]document->>'skillId')$pattern$,
   'p.class_id=any(rooms)','g');
 if position('prior.class_id=any(rooms)' in patched)=0 or regexp_count(patched,'p[.]class_id=any')<3 or position('''Gap'',''Handover''' in patched)=0
 or position('select value into enrolment' in patched)=0 then raise exception 'Unexpected evidence function'; end if;
 execute patched;
 for c in select school from private.school_versions where school<>'00000000-0000-0000-0000-000000000000' loop
   ns:=private.campus_schema(c.school);
   execute replace(replace(patched,'public.',ns||'.'),ns||'.app_role','public.app_role');
 end loop;
end $upgrade$;
