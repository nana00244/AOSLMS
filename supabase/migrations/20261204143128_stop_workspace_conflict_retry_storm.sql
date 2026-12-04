-- Ordinary stale workspace revisions are application conflicts, not PostgreSQL
-- serialization failures. PostgREST 14 retries 40001 internally with the same
-- stale arguments, which cannot succeed and can exhaust compute/disk IO.
-- Change only the deliberate error code. No function is invoked, no school row
-- is updated, and existing ownership, ACLs, CAS locks and receipts are retained.
do $migration$
declare
  signature text;
  definition text;
  old_raise constant text := 'raise exception ''Conflict: records changed. Reload and try again.'' using errcode=''40001'';';
  new_raise constant text := 'raise exception ''Conflict: records changed. Reload and try again.'' using errcode=''PT409'';';
begin
  foreach signature in array array[
    'public.commit_workspace(bigint,jsonb,uuid,text)',
    'public.commit_workspace_delta(bigint,jsonb,uuid,text,uuid)',
    'public.commit_workspace_maps_once(bigint,jsonb,uuid,jsonb)'
  ] loop
    definition := pg_get_functiondef(signature::regprocedure);
    if position(old_raise in definition) = 0 then
      raise exception 'Expected stale-revision guard missing in %', signature;
    end if;
    execute replace(definition, old_raise, new_raise);
  end loop;
end;
$migration$;
notify pgrst, 'reload schema';
