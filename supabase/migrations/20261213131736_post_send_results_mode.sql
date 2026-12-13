alter table public.event_settings add column post_send_read_only boolean not null default true;

create function private.admin_post_send_mode(p_enabled boolean) returns boolean
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 perform private.require_admin();
 if p_enabled is null then raise exception 'A valid on/off setting is required'; end if;
 perform 1 from public.event_settings where id=1 for update;
 update public.event_settings set post_send_read_only=p_enabled where id=1;
 perform private.log_action('event.post_send_mode',jsonb_build_object('enabled',p_enabled));
 return p_enabled;
end $$;

create function public.admin_post_send_mode(p_enabled boolean) returns boolean
language sql security invoker set search_path=pg_catalog,public as $$select private.admin_post_send_mode($1)$$;
revoke all on function public.admin_post_send_mode(boolean),private.admin_post_send_mode(boolean) from public,anon,authenticated,service_role;
grant execute on function public.admin_post_send_mode(boolean),private.admin_post_send_mode(boolean) to authenticated;

CREATE OR REPLACE FUNCTION private.admin_snapshot()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
begin perform private.require_admin(); return jsonb_build_object(
 'settings',(select to_jsonb(s) from public.event_settings s where id=1), 'validation',private.validation(),
 'post_send_active',coalesce((select s.post_send_read_only from public.event_settings s where id=1),true) and exists(select 1 from public.email_logs l join public.assignments a on a.id=l.assignment_id),
 'delivery_complete',exists(select 1 from public.assignments) and not exists(select 1 from public.assignments a where not exists(select 1 from public.email_logs l where l.assignment_id=a.id and l.sent_at is not null and l.email_status not in ('pending','sending','failed','uncertain'))),
 'participants',coalesce((select jsonb_agg(to_jsonb(q) order by q.employee_name) from (select p.id,p.employee_name,p.email,c.character_name,c.character_clue from public.participants p left join public.characters c on c.original_owner_id=p.id) q),'[]'::jsonb),
 'pairing_exclusions',coalesce((select jsonb_agg(jsonb_build_object('person_a',person_a,'person_b',person_b) order by person_a,person_b) from private.pairing_exclusions),'[]'::jsonb),
 'assignments',coalesce((select jsonb_agg(to_jsonb(q) order by q.giver) from (select a.id,a.participant_id,a.locked,a.assigned_at,p.employee_name giver,p.email giver_email,r.employee_name recipient,r.id recipient_id,c.character_name,c.character_clue,coalesce(e.email_status,'pending') email_status,e.sent_at,e.delivered_at,e.error_message from public.assignments a join public.participants p on p.id=a.participant_id join public.characters c on c.id=a.character_id join public.participants r on r.id=c.original_owner_id left join public.email_logs e on e.assignment_id=a.id) q),'[]'::jsonb),
 'audit',coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at desc) from (select action,details as detail,created_at from public.audit_logs order by created_at desc,id desc limit 100) q),'[]'::jsonb)); end $function$;
CREATE OR REPLACE FUNCTION private.admin_reset(p_confirmation text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare old_count int; mailed int; begin perform private.require_admin(); perform 1 from public.event_settings where id=1 for update;
 if p_confirmation is distinct from 'RESET ASSIGNMENTS' then raise exception 'RESET ASSIGNMENTS confirmation required'; end if;
 if (select post_send_read_only from public.event_settings where id=1) and exists(select 1 from public.email_logs l join public.assignments a on a.id=l.assignment_id) then raise exception 'Post-send results mode protects this draw. Turn it off in Settings before intentionally resetting.'; end if;
 if exists(select 1 from public.email_logs where assignment_id is not null and email_status in ('sending','uncertain')) then raise exception 'Resolve in-flight or uncertain email attempts before reset'; end if;
 select count(*) into old_count from public.assignments; select count(*) into mailed from public.email_logs where assignment_id is not null and sent_at is not null;
 perform set_config('app.allow_reset','true',true); delete from public.assignments where id is not null; perform set_config('app.allow_reset','false',true); delete from public.gift_tracking where id is not null; update public.event_settings set assignments_locked=false where id=1;
 perform private.log_action('assignments.reset',jsonb_build_object('previous_assignments',old_count,'previously_accepted_emails',mailed)); end $function$;
create or replace function public.admin_reset(p_confirmation text) returns void language sql security invoker set search_path=pg_catalog,public as $$select private.admin_reset($1)$$;
revoke all on function public.admin_reset(text),private.admin_reset(text) from public,anon,authenticated,service_role;
grant execute on function public.admin_reset(text),private.admin_reset(text) to authenticated;
notify pgrst, 'reload schema';
