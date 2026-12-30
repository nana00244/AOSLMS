-- A pending weekly lesson is decided with its scheme. The scheme retains its
-- exact membership for review, including previously approved or taught lessons.
alter table public.teaching_plans add column review_scheme_id uuid
  check (review_scheme_id is null or status = 'submitted');

create function public.review_teaching_terms(
  p_actor uuid, p_name text, p_admin boolean, p_action text, p_items jsonb, p_feedback text
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  item jsonb;
  scheme public.teaching_plans%rowtype;
  plan public.teaching_plans%rowtype;
  ids uuid[];
  included uuid[];
  weeks jsonb;
  covered integer[];
  stamp timestamptz := clock_timestamp();
  deciding boolean := p_action in ('approve','return');
  next_status text := case p_action when 'submit' then 'submitted' when 'withdraw' then 'draft'
    when 'approve' then 'approved' when 'return' then 'returned' when 'comment' then 'submitted' end;
begin
  if next_status is null or p_actor is null or jsonb_array_length(p_items) < 1
     or (p_action in ('comment','return') and nullif(btrim(p_feedback),'') is null) then
    raise exception 'invalid review request' using errcode='22023';
  end if;
  for item in select value from jsonb_array_elements(p_items) order by value->>'id' loop
    select * into scheme from public.teaching_plans where id=(item->>'id')::uuid for update;
    if not found or scheme.document->>'kind' is distinct from 'term-scheme'
       or scheme.updated_at is distinct from (item->>'updatedAt')::timestamptz then
      raise exception 'stale term' using errcode='40001';
    end if;
    if (p_action in ('submit','withdraw') and scheme.owner_id<>p_actor)
       or (p_action not in ('submit','withdraw') and (p_admin is not true or scheme.owner_id=p_actor)) then
      raise exception 'review denied' using errcode='42501';
    end if;
    if (p_action='submit' and scheme.status not in ('draft','returned'))
       or (p_action<>'submit' and scheme.status<>'submitted') then
      raise exception 'stale term' using errcode='40001';
    end if;
    weeks := scheme.document->'scheme'->'weeks';
    ids := array(select (value->>'id')::uuid from jsonb_array_elements(item->'plans') order by 1);
    if p_action='submit' then
      included := array(select id from public.teaching_plans
        where owner_id=scheme.owner_id and school_year=scheme.school_year and term=scheme.term
          and class_id=scheme.class_id and subject=scheme.subject and id<>scheme.id
          and (document->>'week')::int between 1 and jsonb_array_length(weeks)
        order by id for update);
    else
      included := array(select value::uuid from jsonb_array_elements_text(scheme.document->'planIds') order by 1);
    end if;
    if cardinality(ids)=0 or ids<>included then
      raise exception 'changed membership' using errcode='40001';
    end if;
    covered := '{}';
    for plan in select * from public.teaching_plans where id=any(ids) order by id for update loop
      if plan.owner_id<>scheme.owner_id or plan.school_year<>scheme.school_year or plan.term<>scheme.term
        or plan.class_id<>scheme.class_id or plan.subject<>scheme.subject
        or not exists(select from jsonb_array_elements(item->'plans') v
          where (v->>'id')::uuid=plan.id and (v->>'updatedAt')::timestamptz=plan.updated_at)
        or (p_action='submit' and plan.review_scheme_id is not null)
        or (p_action<>'submit' and plan.status not in ('approved','taught')
            and plan.review_scheme_id is distinct from scheme.id) then
        raise exception 'stale lesson' using errcode='40001';
      end if;
      covered := array_append(covered,(plan.document->>'week')::integer);
    end loop;
    if cardinality(covered)<>cardinality(ids) then
      raise exception 'missing lesson' using errcode='40001';
    end if;
    if exists(select from jsonb_array_elements(weeks) with ordinality w(value,n)
       where value->>'kind' in ('Teaching','Revision') and not (n::int=any(covered))) then
      raise exception 'missing week' using errcode='22023';
    end if;
    update public.teaching_plans set
      status=next_status, updated_at=stamp,
      review_scheme_id=case when next_status='submitted' and id<>scheme.id then scheme.id end,
      document=case when id=scheme.id and p_action='submit'
                    then document||jsonb_build_object('planIds',ids) else document end,
      feedback=case when p_action='submit' then null
                    when nullif(p_feedback,'') is not null then p_feedback else feedback end,
      reviewer_id=case when deciding then p_actor when p_action<>'submit' then reviewer_id end,
      reviewer=case when deciding then p_name when p_action<>'submit' then reviewer end,
      reviewed_at=case when deciding then stamp when p_action<>'submit' then reviewed_at end,
      comments=case when id=scheme.id and nullif(p_feedback,'') is not null
                then comments||jsonb_build_array(jsonb_build_object('author',p_name,'body',p_feedback,'at',stamp))
                else comments end
    where (id=scheme.id or id=any(ids)) and status not in ('approved','taught');
  end loop;
end;
$$;
revoke all on function public.review_teaching_terms(uuid,text,boolean,text,jsonb,text) from public, anon, authenticated;
grant execute on function public.review_teaching_terms(uuid,text,boolean,text,jsonb,text) to service_role;
notify pgrst,'reload schema';
