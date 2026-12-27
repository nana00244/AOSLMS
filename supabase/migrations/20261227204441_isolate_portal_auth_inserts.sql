-- Auth can insert the email before it writes app_metadata. Both portal namespaces
-- are reserved by accountRules and the proprietor registration endpoint.
create or replace trigger on_auth_user_created after insert on auth.users
for each row when (
  (new.raw_app_meta_data->>'aos_portal') is distinct from 'groups-v1'
  and (new.raw_app_meta_data->>'aos_portal') is distinct from 'school-v1'
  and new.raw_app_meta_data->>'aos_school' is null
  and lower(coalesce(new.email,'')) not like '%@groups.aoslms.invalid'
  and lower(coalesce(new.email,'')) not like '%.schools.aoslms.invalid'
)
execute function public.handle_new_user();
