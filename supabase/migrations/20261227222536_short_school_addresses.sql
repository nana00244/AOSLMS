alter table public.aos_campuses add column slug text unique;

-- Keep the original address through edits and pauses. Serialize allocation so
-- two groups registering the same name cannot both pick the same suffix.
create function private.assign_school_address() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  base text;
  suffix integer := 1;
begin
  if new.kind <> 'hosted' then
    new.slug := null;
  elsif tg_op = 'UPDATE' and old.slug is not null then
    new.slug := old.slug;
  else
    perform pg_advisory_xact_lock(783021, 1);
    base := regexp_replace(normalize(new.name, NFKD), U&'[\0300-\036f]', '', 'g');
    base := trim(both '-' from left(regexp_replace(lower(base collate "C"), '[^a-z0-9]+', '-', 'g'), 36));
    base := coalesce(nullif(base, ''), 'school');
    new.slug := base;
    while new.slug = 'ayisatu-owen' or exists (
      select 1 from public.aos_campuses where slug = new.slug
    ) loop
      suffix := suffix + 1;
      new.slug := base || '-' || suffix;
    end loop;
  end if;
  return new;
end $$;
revoke all on function private.assign_school_address() from public, anon, authenticated, service_role;
create trigger assign_school_address before insert or update of slug on public.aos_campuses
for each row execute function private.assign_school_address();
update public.aos_campuses set slug = null where kind = 'hosted';
alter table public.aos_campuses add constraint hosted_school_address
  check ((kind = 'hosted') = (slug is not null));

-- Resolve just one public address. Legacy bookmarks can look up their short link by ID.
create function public.school_address(address_name text default null, school_id uuid default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'slug', c.slug)
  from public.aos_campuses c
  where c.kind = 'hosted' and c.active and (
    (school_id is null and c.slug = address_name)
    or (address_name is null and c.id = school_id)
  )
$$;
revoke all on function public.school_address(text,uuid) from public;
grant execute on function public.school_address(text,uuid) to anon, authenticated, service_role;
