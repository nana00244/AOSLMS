-- One staff member's daily acknowledgement, separate from school evidence.
-- An undo remains as a newer row so a disconnected device cannot replay an older mark.
create table public.intervention_reviews (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  staff_role text not null check (staff_role in ('Teacher','Administrator')),
  review_day date not null,
  reminder_key text not null check (reminder_key ~ '^[0-9a-f]{64}$'),
  reviewed boolean not null,
  changed_ms bigint not null,
  synced_at timestamptz not null default now(),
  primary key (owner_id,staff_role,review_day,reminder_key),
  check ((to_timestamp(changed_ms / 1000.0) at time zone 'Africa/Accra')::date = review_day)
);
alter table public.intervention_reviews enable row level security;
revoke all on public.intervention_reviews from public, anon, authenticated, service_role;
grant select, insert, update on public.intervention_reviews to service_role;

-- Only Learning Hub, after account verification and MFA, supplies the actor.
create function public.sync_intervention_reviews(
  actor uuid, scope_role text, for_day date, changes jsonb
) returns jsonb language plpgsql security invoker set search_path='' as $$
begin
  if scope_role not in ('Teacher','Administrator') or not exists (
    select 1 from public.profiles where id=actor and active and role::text=scope_role
  ) then
    raise insufficient_privilege;
  end if;
  if for_day is null or for_day > (now() at time zone 'Africa/Accra')::date
    or jsonb_typeof(changes) is distinct from 'array' or jsonb_array_length(changes)>100 then
    raise invalid_parameter_value;
  end if;
  insert into public.intervention_reviews as saved
    (owner_id,staff_role,review_day,reminder_key,reviewed,changed_ms)
    select actor,scope_role,for_day,r.key,r.reviewed,r.at
    from jsonb_to_recordset(changes) as r(key text,reviewed boolean,at bigint)
    order by r.key
  on conflict (owner_id,staff_role,review_day,reminder_key) do update
    set reviewed=excluded.reviewed, changed_ms=excluded.changed_ms, synced_at=now()
    where excluded.changed_ms>saved.changed_ms
       or (excluded.changed_ms=saved.changed_ms and saved.reviewed and not excluded.reviewed);

  return (select coalesce(jsonb_agg(jsonb_build_object(
    'key',reminder_key,'at',changed_ms,'reviewed',reviewed
  ) order by reminder_key),'[]'::jsonb) from public.intervention_reviews
  where owner_id=actor and staff_role=scope_role and review_day=for_day);
end
$$;
revoke all on function public.sync_intervention_reviews(uuid,text,date,jsonb) from public,anon,authenticated;
grant execute on function public.sync_intervention_reviews(uuid,text,date,jsonb) to service_role;
