-- The authenticated Edge handler validates types, dates, names and subjects.
-- Group membership, the active period and old values are checked under the same lock.
create table private.register_receipts (
 school uuid references public.aos_campuses(id), actor uuid, operation uuid,
 fingerprint bytea not null, answer jsonb not null, saved_at timestamptz default now(),
 primary key(school,actor,operation)
);
alter table private.register_receipts enable row level security;
revoke all on private.register_receipts from public,anon,authenticated;
grant select,insert on private.register_receipts to service_role;

-- The patch writer updates affected LMS entries directly. Keep the original
-- full projection for legacy clients and school setup changes.
drop trigger write_group_register on public.aos_campuses;
create trigger write_group_register after update of records,setup on public.aos_campuses for each row
when(current_setting('aos.register_patch',true) is distinct from 'on' and
 (new.records is distinct from old.records or new.setup is distinct from old.setup))
execute function private.write_campus();

create function public.patch_campus_register(actor uuid,cmd jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
 cid uuid:=(cmd->>'campus')::uuid;
 ns text:=private.campus_schema(cid);
 op uuid:=(cmd->>'operation')::uuid;
 signature bytea:=sha256(convert_to(cmd::text,'UTF8'));
 receipt private.register_receipts%rowtype;
 w jsonb; data jsonb; people jsonb; roster jsonb; admissions jsonb;
 e jsonb; k text; pid text; part text; prior jsonb; val jsonb; entry text;
 rejected jsonb:='[]'; changes jsonb:='{}'; marks jsonb:='{}';
 rev bigint; base bigint; result jsonb; pos bigint; applied boolean:=false;
begin
 w:=public.manage_aos_group(actor,jsonb_build_object('action','open','campus',cid));
 select * into receipt from private.register_receipts r where r.school=cid and r.actor=$1 and r.operation=op;
 if found then
  if receipt.fingerprint<>signature then raise sqlstate 'PT409'; end if;
  return receipt.answer;
 end if;
 if w->'setup'->'year' is distinct from cmd->'year' or w->'setup'->'term' is distinct from cmd->'term'
  or jsonb_array_length(cmd->'edits') not between 1 and 500 then raise sqlstate 'PT409'; end if;
 data:=w->'records'; people:=data->'pupils'; base:=(w->>'revision')::bigint; rev:=base;
 select coalesce(jsonb_object_agg(v->>'id',n-1),'{}'),
 coalesce(jsonb_object_agg(lower(v->>'admission'),v->>'id'),'{}')
 into roster,admissions from jsonb_array_elements(people) with ordinality p(v,n);
 -- Lock workspace before any entry writes. A failed transaction leaves no receipt.
 execute format('select revision from %I.workspace_head where id for update',ns);
 for e in select value from jsonb_array_elements(cmd->'edits') loop
  k:=e->>'key'; part:=e->>'section'; val:=e->'after'; pid:=split_part(k,'|',1);
  pos:=(roster->>pid)::bigint;
  if part='pupils' then
   prior:=people->pos::int;
  elsif part in ('marks','register') and split_part(k,'|',2)=cmd->>'term' then
   prior:=data->part->k;
  else raise sqlstate 'PT409'; end if;
  if coalesce(prior,'null')=val then continue;end if;
  if coalesce(prior,'null')<>e->'before' or
   (part<>'pupils' and (pos is null or people->pos::int->>'room'<>cmd->>'room')) or
   (part='pupils' and (val->>'id'<>pid or val->>'room'<>cmd->>'room'
   or not (w->'setup'->'classes' ? (val->>'room'))
   or (pos is null and jsonb_array_length(people)>=5000)
   or (admissions->>lower(val->>'admission'))<>pid)) then
    rejected:=rejected||jsonb_build_array(part||':'||k);continue;
  end if;
  applied:=true;
  if part='pupils' then
   if pos is null then
    pos:=jsonb_array_length(people); roster:=roster||jsonb_build_object(pid,pos);
   else admissions:=admissions-lower(prior->>'admission'); end if;
   admissions:=admissions||jsonb_build_object(lower(val->>'admission'),pid);
   people:=jsonb_set(people,array[pos::text],val);
   execute format($q$insert into %I.workspace_entries as rowdata(section,entry_key,ordinal,value)
    values('students','i:'||$1||':1',$2,jsonb_build_object('id',$1,'name',$3,'classId',$4,
     'gender','','dob','','guardian','','phone','','status','Active','enrolled',current_date))
    on conflict(section,entry_key) do update set value=rowdata.value||jsonb_build_object('name',$3,'classId',$4)$q$,ns)
    using pid,pos+1,val->>'name',val->>'room';
  elsif part='register' then
   changes:=changes||jsonb_build_object(k,val);
   entry:='o:'||split_part(k,'|',3)||'|'||split_part(k,'|',2)||'|'||pid;
   if val='null' then
    execute format('delete from %I.workspace_entries where section=''attendance'' and entry_key=$1',ns) using entry;
   else
    execute format('insert into %I.workspace_entries values(''attendance'',$1,0,$2)
      on conflict(section,entry_key) do update set value=excluded.value',ns) using entry,val;
   end if;
  else marks:=marks||jsonb_build_object(k,val);end if;
 end loop;
 if applied then
  data:=jsonb_build_object('pupils',people,
   'register',case when changes='{}' then data->'register' else jsonb_strip_nulls((data->'register')||changes) end,
   'marks',jsonb_strip_nulls((data->'marks')||marks));
  perform set_config('aos.register_patch','on',true);
  update public.aos_campuses set records=data,revision=revision+1,changed_at=now(),changed_by=actor where id=cid returning revision into rev;
  perform set_config('aos.register_patch','off',true);
  perform set_config('aos.from_group','yes',true);
  execute format('update %I.workspace_head set revision=revision+1,updated_at=now() where id',ns);
  perform set_config('aos.from_group','no',true);
  insert into public.aos_group_events(group_id,actor,event,subject) values((w->>'group_id')::uuid,actor,'Register updated',w->>'name');
 end if;
 result:=jsonb_build_object('operation',op,'base',base,'revision',rev,'conflicts',rejected);
 insert into private.register_receipts(school,actor,operation,fingerprint,answer) values(cid,actor,op,signature,result);
 return result;
end $$;
revoke all on function public.patch_campus_register(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.patch_campus_register(uuid,jsonb) to service_role;
