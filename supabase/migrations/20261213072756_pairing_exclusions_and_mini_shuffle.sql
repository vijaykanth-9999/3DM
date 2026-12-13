begin;
set local lock_timeout='5s';
select 1 from public.event_settings where id=1 for update;

alter table public.event_settings add column avoid_mutual_pairs boolean not null default true;
create table private.pairing_exclusions(
 person_a uuid not null references public.participants(id) on delete cascade,
 person_b uuid not null references public.participants(id) on delete cascade,
 primary key(person_a,person_b),
 check(person_a < person_b)
);
alter table private.pairing_exclusions enable row level security;
revoke all on table private.pairing_exclusions from public,anon,authenticated,service_role;
update public.event_settings set avoid_mutual_pairs=false where id=1 and assignments_locked and exists(
 select 1 from public.assignments a join public.characters c on c.id=a.character_id
 join public.assignments b on b.participant_id=c.original_owner_id
 join public.characters d on d.id=b.character_id where d.original_owner_id=a.participant_id
);

create function private.pairing_editable() returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 perform private.editable();
 if exists(select 1 from public.assignments a left join public.email_logs l on l.assignment_id=a.id where a.locked or l.id is not null) then raise exception 'Cannot change pairing rules or shuffle after any email attempt; use the existing reset workflow if appropriate'; end if;
end $$;
revoke all on function private.pairing_editable() from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.validation()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
 with matches as (select a.participant_id giver,c.original_owner_id receiver from public.assignments a join public.characters c on c.id=a.character_id), counts as (select (select count(*) from public.participants) n,(select count(*) from public.characters) c,(select count(*) from public.assignments) a,
 (select count(*) from public.assignments a join public.characters c on c.id=a.character_id where c.original_owner_id=a.participant_id) self_count,
 (select count(*)-count(distinct participant_id)+count(*)-count(distinct character_id) from public.assignments) duplicates,
 not exists(select 1 from public.participants p join public.admin_profiles d on d.email=p.email) excluded,
 not exists(select 1 from public.characters where character_clue='Classic Secret Santa' and character_name like 'Person %') mystery_ready,
 (select count(*) from matches m join private.pairing_exclusions e on e.person_a=least(m.giver,m.receiver) and e.person_b=greatest(m.giver,m.receiver)) blocked_matches,
 (select count(*) from matches m join matches r on r.giver=m.receiver and r.receiver=m.giver where m.giver<m.receiver) mutual_pairs,
 (select avoid_mutual_pairs from public.event_settings where id=1) avoid_mutual)
 select jsonb_build_object('participants',n,'characters',c,'assignments',a,'self_assignments',self_count,'duplicates',duplicates,'unassigned',n-a,'unused',c-a,'organizer_excluded',excluded,'mystery_ready',mystery_ready,'blocked_matches',blocked_matches,'mutual_pairs',mutual_pairs,'valid',n>=2 and n=c and n=a and self_count=0 and duplicates=0 and excluded and mystery_ready and blocked_matches=0 and (not avoid_mutual or mutual_pairs=0)) from counts;
$function$;
CREATE OR REPLACE FUNCTION private.admin_snapshot()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
begin perform private.require_admin(); return jsonb_build_object(
 'settings',(select to_jsonb(s) from public.event_settings s where id=1), 'validation',private.validation(),
 'participants',coalesce((select jsonb_agg(to_jsonb(q) order by q.employee_name) from (select p.id,p.employee_name,p.email,c.character_name,c.character_clue from public.participants p left join public.characters c on c.original_owner_id=p.id) q),'[]'::jsonb),
 'pairing_exclusions',coalesce((select jsonb_agg(jsonb_build_object('person_a',person_a,'person_b',person_b) order by person_a,person_b) from private.pairing_exclusions),'[]'::jsonb),
 'assignments',coalesce((select jsonb_agg(to_jsonb(q) order by q.giver) from (select a.id,a.participant_id,a.locked,a.assigned_at,p.employee_name giver,p.email giver_email,r.employee_name recipient,r.id recipient_id,c.character_name,c.character_clue,coalesce(e.email_status,'pending') email_status,e.sent_at,e.delivered_at,e.error_message from public.assignments a join public.participants p on p.id=a.participant_id join public.characters c on c.id=a.character_id join public.participants r on r.id=c.original_owner_id left join public.email_logs e on e.assignment_id=a.id) q),'[]'::jsonb),
 'audit',coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at desc) from (select action,details as detail,created_at from public.audit_logs order by created_at desc,id desc limit 100) q),'[]'::jsonb)); end $function$;

create or replace function private.admin_generate() returns jsonb language plpgsql security definer set search_path=pg_catalog,public,extensions as $$
declare owners uuid[]; chars uuid[]; shuffled uuid[]; receivers uuid[]; n int; trial int; ok boolean:=false; avoid boolean;
begin
 perform private.pairing_editable();
 select array_agg(p.id order by p.id),array_agg(c.id order by p.id) into owners,chars from public.participants p join public.characters c on c.original_owner_id=p.id;
 n:=coalesce(cardinality(owners),0);
 if n<2 or n<>(select count(*) from public.participants) or n<>(select count(*) from public.characters) or exists(select 1 from public.participants p join public.admin_profiles d on d.email=p.email) then raise exception 'Need at least two participants, one unique character each, and no organizers'; end if;
 select avoid_mutual_pairs into avoid from public.event_settings where id=1;
 if avoid and n=2 then raise exception 'Two people necessarily draw each other. Add a third person or turn off Avoid mutual matches.'; end if;
 for trial in 1..512 loop
  select array_agg(ch order by extensions.gen_random_bytes(32)) into shuffled from unnest(chars) as u(ch);
  select array_agg(owners[array_position(chars,ch)] order by ord) into receivers from unnest(shuffled) with ordinality as u(ch,ord);
  if not exists(select 1 from generate_subscripts(owners,1) s(i) where owners[i]=receivers[i])
     and not exists(select 1 from generate_subscripts(owners,1) s(i) join private.pairing_exclusions e on e.person_a=least(owners[i],receivers[i]) and e.person_b=greatest(owners[i],receivers[i]))
     and (not avoid or not exists(select 1 from generate_subscripts(owners,1) s(i) where receivers[array_position(owners,receivers[i])]=owners[i])) then ok:=true; exit; end if;
 end loop;
 if not ok then raise exception 'No valid random draw found after 512 attempts. Review exclusions or retry. Existing matches are unchanged.'; end if;
 perform private.invalidate_draft();
 insert into public.assignments(participant_id,character_id) select owners[i],shuffled[i] from generate_subscripts(owners,1) s(i);
 if not (private.validation()->>'valid')::boolean then raise exception 'Assignment validation failed'; end if;
 perform private.log_action('assignments.generate',jsonb_build_object('count',n)); return private.validation();
end $$;

create function private.admin_pairing_rule(p_person_a uuid,p_person_b uuid,p_exclude boolean) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare a uuid; b uuid;
begin
 perform private.pairing_editable();
 if p_person_a is null or p_person_b is null or p_person_a=p_person_b or p_exclude is null then raise exception 'Choose two different people'; end if;
 a:=least(p_person_a,p_person_b);b:=greatest(p_person_a,p_person_b);
 if (select count(*) from public.participants where id in(a,b))<>2 then raise exception 'Both people must belong to the current roster'; end if;
 if p_exclude then
  if (select count(*) from private.pairing_exclusions)>=500 and not exists(select 1 from private.pairing_exclusions where person_a=a and person_b=b) then raise exception 'Maximum 500 exclusion rules'; end if;
  insert into private.pairing_exclusions(person_a,person_b) values(a,b) on conflict do nothing;
 else delete from private.pairing_exclusions where person_a=a and person_b=b; end if;
 perform private.log_action('pairing.exclusion',jsonb_build_object('person_a',a,'person_b',b,'excluded',p_exclude));
 return private.validation();
end $$;
create function private.admin_pairing_options(p_avoid_mutual boolean) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 perform private.pairing_editable();
 if p_avoid_mutual is null then raise exception 'Pairing option required'; end if;
 update public.event_settings set avoid_mutual_pairs=p_avoid_mutual where id=1;
 perform private.log_action('pairing.options',jsonb_build_object('avoid_mutual_pairs',p_avoid_mutual));
 return private.validation();
end $$;
create function private.admin_mini_shuffle(p_people uuid[]) returns jsonb language plpgsql security definer set search_path=pg_catalog,public,extensions as $$
declare n int; selected uuid[]; ids uuid[]; chars uuid[]; owners uuid[]; candidate uuid[]; shift int; ok boolean:=false; avoid boolean; v jsonb;
begin
 perform private.pairing_editable();
 n:=coalesce(cardinality(p_people),0);
 if n not in (2,3) or array_ndims(p_people)<>1 or (select count(distinct x) from unnest(p_people) u(x))<>n then raise exception 'Select exactly two or three different givers'; end if;
 v:=private.validation();
 if (v->>'assignments')::int<>(v->>'participants')::int or (v->>'characters')::int<>(v->>'participants')::int or (v->>'self_assignments')::int<>0 or (v->>'duplicates')::int<>0 or not (v->>'mystery_ready')::boolean or not (v->>'organizer_excluded')::boolean then raise exception 'Create a complete draw before using Mini Shuffle'; end if;
 select array_agg(a.participant_id order by a.participant_id),array_agg(a.id order by a.participant_id),array_agg(a.character_id order by a.participant_id)
 into selected,ids,chars from public.assignments a where a.participant_id=any(p_people);
 if coalesce(cardinality(selected),0)<>n then raise exception 'All selected people must have current assignments'; end if;
 select avoid_mutual_pairs into avoid from public.event_settings where id=1;
 for shift in select k from generate_series(1,n-1) u(k) order by extensions.gen_random_bytes(16) loop
  select array_agg(chars[((i-1+shift)%n)+1] order by i) into candidate from generate_series(1,n) u(i);
  select array_agg(c.original_owner_id order by u.ord) into owners from unnest(candidate) with ordinality u(ch,ord) join public.characters c on c.id=u.ch;
  if not exists(
    with matches as (
     select a.participant_id giver,c.original_owner_id receiver from public.assignments a join public.characters c on c.id=a.character_id where not(a.participant_id=any(selected))
     union all select selected[i],owners[i] from generate_series(1,n) u(i)
    )
    select 1 from matches m where m.giver=any(selected) and (
      m.giver=m.receiver or exists(select 1 from private.pairing_exclusions e where e.person_a=least(m.giver,m.receiver) and e.person_b=greatest(m.giver,m.receiver))
      or (avoid and exists(select 1 from matches rev where rev.giver=m.receiver and rev.receiver=m.giver))
    )
  ) then ok:=true; exit; end if;
 end loop;
 if not ok then raise exception 'These selected names cannot be safely reshuffled under the current rules. Try a different two or three people. Nothing changed.'; end if;
 delete from public.assignments where participant_id=any(selected);
 insert into public.assignments(id,participant_id,character_id) select ids[i],selected[i],candidate[i] from generate_series(1,n) u(i);
 perform private.log_action('assignments.mini_shuffle',jsonb_build_object('count',n,'participants',selected));
 return private.validation();
end $$;
create function public.admin_pairing_rule(p_person_a uuid,p_person_b uuid,p_exclude boolean) returns jsonb language sql security invoker set search_path=pg_catalog,public as $$select private.admin_pairing_rule($1,$2,$3)$$;
revoke all on function public.admin_pairing_rule(uuid,uuid,boolean), private.admin_pairing_rule(uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.admin_pairing_rule(uuid,uuid,boolean),private.admin_pairing_rule(uuid,uuid,boolean) to authenticated;
create function public.admin_pairing_options(p_avoid_mutual boolean) returns jsonb language sql security invoker set search_path=pg_catalog,public as $$select private.admin_pairing_options($1)$$;
revoke all on function public.admin_pairing_options(boolean), private.admin_pairing_options(boolean) from public,anon,authenticated,service_role;
grant execute on function public.admin_pairing_options(boolean),private.admin_pairing_options(boolean) to authenticated;
create function public.admin_mini_shuffle(p_people uuid[]) returns jsonb language sql security invoker set search_path=pg_catalog,public as $$select private.admin_mini_shuffle($1)$$;
revoke all on function public.admin_mini_shuffle(uuid[]), private.admin_mini_shuffle(uuid[]) from public,anon,authenticated,service_role;
grant execute on function public.admin_mini_shuffle(uuid[]),private.admin_mini_shuffle(uuid[]) to authenticated;
-- Compatibility wrappers for the repository's standalone baseline; the hosted database already has these invoker wrappers.
create or replace function public.admin_snapshot() returns jsonb language sql stable security invoker set search_path=pg_catalog,public as $select private.admin_snapshot()$;
create or replace function public.admin_generate() returns jsonb language sql security invoker set search_path=pg_catalog,public as $select private.admin_generate()$;
revoke all on function private.admin_snapshot(),private.admin_generate(),public.admin_snapshot(),public.admin_generate() from public,anon,authenticated,service_role;
grant execute on function private.admin_snapshot(),private.admin_generate(),public.admin_snapshot(),public.admin_generate() to authenticated;
commit;