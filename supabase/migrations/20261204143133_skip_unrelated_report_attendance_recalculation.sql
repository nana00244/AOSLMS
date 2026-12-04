-- Grade/fee/remark-only map saves cannot change register-derived attendance.
-- Retain recalculation for attendance/conduct edits and all full/delta commits.
-- DDL only: installing this optimization never runs a save or changes a row.
do $migration$
declare
  definition text;
  marker constant text := '  update public.workspace_head set revision=revision+1,updated_at=now(),';
  guard constant text := E'begin\n  with marks as materialized (';
begin
  definition := pg_get_functiondef('public.commit_workspace_maps_once(bigint,jsonb,uuid,jsonb)'::regprocedure);
  if position(marker in definition)=0 or position('where id returning revision into result;' in definition)=0 then
    raise exception 'Unexpected targeted-save definition; review before applying';
  end if;
  definition := replace(definition, marker,
    E'  perform set_config(''aos.skip_report_attendance'', case when exists (select 1 from jsonb_array_elements(changes) c where c->>''collection'' in (''attendance'',''conduct'')) then ''off'' else ''on'' end, true);\n' || marker);
  definition := replace(definition, 'where id returning revision into result;',
    E'where id returning revision into result;\n  perform set_config(''aos.skip_report_attendance'', ''off'', true);');
  execute definition;

  definition := pg_get_functiondef('private.refresh_report_attendance()'::regprocedure);
  if position(guard in definition)=0 then
    raise exception 'Unexpected report trigger definition; review before applying';
  end if;
  execute replace(definition, guard,
    E'begin\n  if current_setting(''aos.skip_report_attendance'', true) = ''on'' then return new; end if;\n  with marks as materialized (');
end;
$migration$;
notify pgrst, 'reload schema';
