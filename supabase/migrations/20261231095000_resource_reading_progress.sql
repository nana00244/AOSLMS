-- Personal reading state is independent of the shared school workspace.
-- Keys are fingerprints. No document content, file URL or access token is stored.
create table public.resource_reading_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  item_key text not null check (item_key ~ '^[a-f0-9]{16}$'),
  page integer not null default 1 check (page between 1 and 1000000),
  x double precision not null default 0 check (x between 0 and 1000000000),
  y double precision not null default 0 check (y between 0 and 1000000000),
  seconds double precision not null default 0 check (seconds between 0 and 31536000),
  zoom double precision not null default 0 check (zoom between 0 and 4),
  saved_ms bigint not null check (saved_ms between 1 and 8640000000000000),
  primary key (user_id,item_key)
);
alter table public.resource_reading_progress enable row level security;
revoke all on public.resource_reading_progress from public,anon,authenticated;
grant select,insert,update on public.resource_reading_progress to authenticated;
create policy reader_owns_progress on public.resource_reading_progress
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- A delayed request from another tab must not undo a later page turn or seek.
create function private.keep_latest_reading() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.saved_ms < old.saved_ms then return null; end if;
  return new;
end;
$$;
revoke execute on function private.keep_latest_reading() from public,anon,authenticated;
create trigger keep_latest_reading before update on public.resource_reading_progress
  for each row execute function private.keep_latest_reading();
