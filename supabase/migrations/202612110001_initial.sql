begin;
create schema if not exists private;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
revoke all on schema private from public, anon, authenticated;

create table public.admin_profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 email text not null unique check (email=lower(btrim(email))), name text not null check (btrim(name)<>''),
 role text not null default 'organizer' check (role in ('organizer','hr')), created_at timestamptz not null default now()
);
create table public.event_settings (
 id int primary key default 1 check (id=1), event_name text not null default '3DM Secret Santa 2026',
 event_date timestamptz not null default '2026-12-24 18:00:00+05:30',
 gift_submission_deadline date not null default '2026-12-23', timezone text not null default 'Asia/Kolkata',
 gift_budget text not null default 'Within the agreed budget', email_sender text not null default '',
 presentation_title text not null default 'THE MYSTERY IS SOLVED!', assignments_locked boolean not null default false,
 check (gift_submission_deadline <= (event_date at time zone timezone)::date)
);
insert into public.event_settings(id) values(1);
create table public.participants (
 id uuid primary key default gen_random_uuid(), employee_name text not null check (length(btrim(employee_name)) between 1 and 150),
 email text not null unique check (email=lower(btrim(email)) and length(email)<=254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
 created_at timestamptz not null default now()
);
create table public.characters (
 id uuid primary key default gen_random_uuid(), character_name text not null check(length(btrim(character_name)) between 1 and 150),
 character_clue text not null check(length(btrim(character_clue)) between 1 and 4000),
 original_owner_id uuid not null unique references public.participants(id) on delete cascade, created_at timestamptz not null default now()
);
create unique index character_name_unique on public.characters(lower(btrim(character_name)));
create table public.assignments (
 id uuid primary key default gen_random_uuid(), participant_id uuid not null unique references public.participants(id) on delete cascade,
 character_id uuid not null unique references public.characters(id) on delete cascade, assigned_at timestamptz not null default now(), locked boolean not null default false
);
create table public.email_logs (
 id uuid primary key default gen_random_uuid(), assignment_id uuid unique references public.assignments(id) on delete set null,
 participant_id uuid references public.participants(id) on delete set null,
 email_status text not null default 'pending' check (email_status in ('pending','sending','sent','delivered','failed','uncertain','bounced','complained','delayed','suppressed')),
 attempt int not null default 0, attempt_token uuid, provider_message_id text unique, claimed_at timestamptz, sent_at timestamptz, delivered_at timestamptz,
 provider_event_at timestamptz, provider_event_rank int not null default 0, error_message text
);
create table public.gift_tracking (
 participant_id uuid primary key references public.participants(id) on delete cascade,
 gift_status text not null default 'pending' check (gift_status in ('pending','received','not received')),
 submission_date date, updated_at timestamptz not null default now(), updated_by uuid references public.admin_profiles(id) on delete set null,
 remarks text not null default '' check(length(remarks)<=1000)
);
create table public.audit_logs (
 id bigint generated always as identity primary key, admin_id uuid references public.admin_profiles(id) on delete set null,
 action text not null, detail jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create table public.webhook_events (
 event_id text primary key, provider_message_id text not null, event_type text not null, event_at timestamptz not null, created_at timestamptz not null default now()
);
create index webhook_message_idx on public.webhook_events(provider_message_id,event_at);
create index audit_time_idx on public.audit_logs(created_at desc);
create table public.admin_rate_limits (admin_id uuid not null references public.admin_profiles(id) on delete cascade, bucket text not null, window_start timestamptz not null, hits int not null, primary key(admin_id,bucket));

-- No direct table grants to browser roles, including admins. All access is through narrow, guarded RPCs.
do $$ declare t text; begin
 foreach t in array array['admin_profiles','event_settings','participants','characters','assignments','email_logs','gift_tracking','audit_logs','webhook_events','admin_rate_limits'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public, anon, authenticated',t);
 end loop;
end $$;

create function private.is_admin() returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
 select exists(select 1 from public.admin_profiles p join auth.users u on u.id=p.id where p.id=auth.uid() and u.email_confirmed_at is not null and lower(u.email)=p.email);
$$;
create function private.require_admin() returns uuid language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin if not private.is_admin() then raise exception 'Organizer access required' using errcode='42501'; end if; return auth.uid(); end $$;
create function private.log_action(p_action text,p_detail jsonb default '{}'::jsonb) returns void language sql security definer set search_path=pg_catalog,public as $$
 insert into public.audit_logs(admin_id,action,detail) values(auth.uid(),p_action,p_detail);
$$;
create function private.exclude_admin() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 perform pg_advisory_xact_lock(30122026);
 if tg_table_name='participants' then
  if exists(select 1 from public.admin_profiles where email=new.email) then raise exception 'Organizer cannot participate'; end if;
 else
  if exists(select 1 from public.participants where email=new.email) then raise exception 'Remove organizer from participant list first'; end if;
  if not exists(select 1 from auth.users where id=new.id and lower(email)=new.email and email_confirmed_at is not null) then raise exception 'Admin must reference a confirmed Auth account'; end if;
 end if; return new;
end $$;
create trigger participant_exclusion before insert or update of email on public.participants for each row execute function private.exclude_admin();
create trigger organizer_exclusion before insert or update of email,id on public.admin_profiles for each row execute function private.exclude_admin();
create function private.prevent_self() returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin if exists(select 1 from public.characters where id=new.character_id and original_owner_id=new.participant_id) then raise exception 'Self-assignment forbidden'; end if; return new; end $$;
create trigger assignment_no_self before insert or update on public.assignments for each row execute function private.prevent_self();
create function private.editable() returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin perform private.require_admin(); if (select assignments_locked from public.event_settings where id=1 for update) then raise exception 'Assignments locked; explicit reset required'; end if; end $$;
create function private.invalidate_draft() returns void language sql security definer set search_path=pg_catalog,public as $$ delete from public.assignments where id is not null; $$;

create function public.event_info() returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
 select jsonb_build_object('event_name',event_name,'event_date',event_date,'gift_submission_deadline',gift_submission_deadline,'timezone',timezone,'gift_budget',gift_budget) from public.event_settings where id=1;
$$;
create function public.my_portal() returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare result jsonb; begin
 if auth.uid() is null then raise exception 'Login required' using errcode='42501'; end if;
 if private.is_admin() then return jsonb_build_object('role','admin','name',(select name from public.admin_profiles where id=auth.uid())); end if;
 select jsonb_build_object('role','employee','name',p.employee_name,'character_name',c.character_name,'character_clue',c.character_clue,'event',public.event_info()) into result
 from auth.users u join public.participants p on p.email=lower(u.email)
 left join public.assignments a on a.participant_id=p.id and a.locked and (select assignments_locked from public.event_settings where id=1)
 left join public.characters c on c.id=a.character_id where u.id=auth.uid() and u.email_confirmed_at is not null;
 if result is null then raise exception 'Not an eligible participant' using errcode='42501'; end if; return result;
end $$;

create function private.validation() returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
 with counts as (select (select count(*) from public.participants) n,(select count(*) from public.characters) c,(select count(*) from public.assignments) a,
 (select count(*) from public.assignments a join public.characters c on c.id=a.character_id where c.original_owner_id=a.participant_id) self_count,
 (select count(*)-count(distinct participant_id)+count(*)-count(distinct character_id) from public.assignments) duplicates,
 not exists(select 1 from public.participants p join public.admin_profiles d on d.email=p.email) excluded)
 select jsonb_build_object('participants',n,'characters',c,'assignments',a,'self_assignments',self_count,'duplicates',duplicates,'unassigned',n-a,'unused',c-a,'organizer_excluded',excluded,'valid',n>=2 and n=c and n=a and self_count=0 and duplicates=0 and excluded) from counts;
$$;
create function public.admin_snapshot() returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin perform private.require_admin(); return jsonb_build_object(
 'settings',(select to_jsonb(s) from public.event_settings s where id=1), 'validation',private.validation(),
 'participants',coalesce((select jsonb_agg(to_jsonb(q) order by q.employee_name) from (select p.id,p.employee_name,p.email,c.character_name,c.character_clue,exists(select 1 from auth.users u where lower(u.email)=p.email and u.email_confirmed_at is not null) account_ready from public.participants p left join public.characters c on c.original_owner_id=p.id) q),'[]'::jsonb),
 'assignments',coalesce((select jsonb_agg(to_jsonb(q) order by q.giver) from (select a.id,a.participant_id,a.locked,a.assigned_at,p.employee_name giver,p.email giver_email,r.employee_name recipient,c.character_name,c.character_clue,coalesce(e.email_status,'pending') email_status,e.sent_at,e.delivered_at,e.error_message,coalesce(g.gift_status,'pending') gift_status,g.submission_date,coalesce(g.remarks,'') remarks from public.assignments a join public.participants p on p.id=a.participant_id join public.characters c on c.id=a.character_id join public.participants r on r.id=c.original_owner_id left join public.email_logs e on e.assignment_id=a.id left join public.gift_tracking g on g.participant_id=p.id) q),'[]'::jsonb),
 'audit',coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at desc) from (select action,detail,created_at from public.audit_logs order by id desc limit 100) q),'[]'::jsonb)); end $$;

create function public.admin_import(p_rows jsonb) returns int language plpgsql security definer set search_path=pg_catalog,public as $$
declare r record; pid uuid; n int; begin
 perform private.editable();
 if jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows) not between 1 and 250 then raise exception 'Import 1 to 250 records'; end if;
 if (select count(*) from public.participants)+jsonb_array_length(p_rows)>250 then raise exception 'Maximum 250 participants'; end if;
 perform private.invalidate_draft();
 for r in select * from jsonb_to_recordset(p_rows) as x(employee_name text,email text,character_name text,character_clue text) loop
 insert into public.participants(employee_name,email) values(btrim(r.employee_name),lower(btrim(r.email))) returning id into pid;
 insert into public.characters(original_owner_id,character_name,character_clue) values(pid,btrim(r.character_name),r.character_clue);
 end loop;
 n:=jsonb_array_length(p_rows); perform private.log_action('participants.import',jsonb_build_object('count',n)); return n;
end $$;
create function public.admin_edit_participant(p_id uuid,p_name text,p_email text,p_character text,p_clue text) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin perform private.editable(); perform private.invalidate_draft();
 update public.participants set employee_name=btrim(p_name),email=lower(btrim(p_email)) where id=p_id; if not found then raise exception 'Participant not found'; end if;
 update public.characters set character_name=btrim(p_character),character_clue=p_clue where original_owner_id=p_id; if not found then raise exception 'Character not found'; end if;
 perform private.log_action('participant.edit',jsonb_build_object('participant_id',p_id)); end $$;
create function public.admin_delete_participant(p_id uuid) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin perform private.editable(); perform private.invalidate_draft(); delete from public.participants where id=p_id; if not found then raise exception 'Participant not found'; end if; perform private.log_action('participant.delete',jsonb_build_object('participant_id',p_id)); end $$;

-- A uniformly shuffled permutation from CSPRNG sort keys, rejecting all fixed points.
-- 128 bounded trials; even for n=2 chance of exhaustion is 2^-128. Atomic on failure.
create function public.admin_clear_roster(p_confirmation text) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare n int; begin perform private.editable(); if p_confirmation is distinct from 'CLEAR ROSTER' then raise exception 'CLEAR ROSTER confirmation required'; end if;
 select count(*) into n from public.participants; perform private.invalidate_draft(); delete from public.participants where id is not null; perform private.log_action('participants.clear',jsonb_build_object('count',n)); end $$;

create function public.admin_generate() returns jsonb language plpgsql security definer set search_path=pg_catalog,public,extensions as $$
declare owners uuid[]; chars uuid[]; shuffled uuid[]; n int; trial int; ok boolean:=false; begin
 perform private.editable();
 select array_agg(p.id order by p.id),array_agg(c.id order by p.id) into owners,chars from public.participants p join public.characters c on c.original_owner_id=p.id;
 n:=coalesce(cardinality(owners),0); if n<2 or n<>(select count(*) from public.participants) or n<>(select count(*) from public.characters) or exists(select 1 from public.participants p join public.admin_profiles d on d.email=p.email) then raise exception 'Need at least two participants, one unique character each, and no organizers'; end if;
 for trial in 1..128 loop
  select array_agg(ch order by extensions.gen_random_bytes(32)) into shuffled from unnest(chars) as u(ch);
  if not exists(select 1 from generate_subscripts(chars,1) as s(i) where chars[i]=shuffled[i]) then ok:=true; exit; end if;
 end loop;
 if not ok then raise exception 'Unable to generate derangement; retry'; end if;
 perform private.invalidate_draft(); insert into public.assignments(participant_id,character_id) select owners[i],shuffled[i] from generate_subscripts(owners,1) as s(i);
 if not (private.validation()->>'valid')::boolean then raise exception 'Assignment validation failed'; end if;
 perform private.log_action('assignments.generate',jsonb_build_object('count',n)); return private.validation();
end $$;
create function public.admin_lock(p_confirmation text) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin perform private.editable(); if p_confirmation is distinct from 'LOCK' or not (private.validation()->>'valid')::boolean then raise exception 'Valid assignments and LOCK confirmation required'; end if;
 update public.assignments set locked=true where locked=false; update public.event_settings set assignments_locked=true where id=1;
 perform private.log_action('assignments.lock',private.validation()); end $$;
create function public.admin_reset(p_confirmation text) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare old_count int; mailed int; begin perform private.require_admin(); perform 1 from public.event_settings where id=1 for update;
 if p_confirmation is distinct from 'RESET ASSIGNMENTS' then raise exception 'RESET ASSIGNMENTS confirmation required'; end if;
 if exists(select 1 from public.email_logs where assignment_id is not null and email_status in ('sending','uncertain')) then raise exception 'Resolve in-flight or uncertain email attempts before reset'; end if;
 select count(*) into old_count from public.assignments; select count(*) into mailed from public.email_logs where assignment_id is not null and sent_at is not null;
 delete from public.assignments where id is not null; delete from public.gift_tracking where id is not null; update public.event_settings set assignments_locked=false where id=1;
 perform private.log_action('assignments.reset',jsonb_build_object('previous_assignments',old_count,'previously_accepted_emails',mailed)); end $$;
create function public.admin_gift(p_id uuid,p_status text,p_date date,p_remarks text) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin perform private.require_admin(); if not (select assignments_locked from public.event_settings where id=1 for update) then raise exception 'Lock assignments first'; end if;
 if p_status is null or p_status not in ('pending','received','not received') or (p_status='received' and p_date is null) or (p_status<>'received' and p_date is not null) or p_date>current_date+1 then raise exception 'Invalid gift status or submission date'; end if;
 if not exists(select 1 from public.assignments where participant_id=p_id) then raise exception 'Assignment not found'; end if;
 insert into public.gift_tracking(participant_id,gift_status,submission_date,remarks,updated_by) values(p_id,p_status,p_date,coalesce(p_remarks,''),auth.uid()) on conflict(participant_id) do update set gift_status=excluded.gift_status,submission_date=excluded.submission_date,remarks=excluded.remarks,updated_at=now(),updated_by=auth.uid();
 perform private.log_action('gift.update',jsonb_build_object('participant_id',p_id,'status',p_status)); end $$;
create function public.admin_settings(p_name text,p_date timestamptz,p_deadline date,p_timezone text,p_budget text,p_sender text,p_title text) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin perform private.editable(); if p_name is null or length(btrim(p_name)) not between 1 and 120 or p_date is null or p_deadline is null or p_timezone is null or not exists(select 1 from pg_timezone_names where name=p_timezone) or p_deadline>(p_date at time zone p_timezone)::date or length(coalesce(p_budget,''))>300 or length(coalesce(p_sender,''))>254 or length(coalesce(p_title,'')) not between 1 and 120 then raise exception 'Invalid settings'; end if;
 update public.event_settings set event_name=btrim(p_name),event_date=p_date,gift_submission_deadline=p_deadline,timezone=p_timezone,gift_budget=coalesce(p_budget,''),email_sender=coalesce(p_sender,''),presentation_title=p_title where id=1;
 perform private.log_action('event.settings'); end $$;

-- Rate-limit only expensive edge actions; browser authorization is independently enforced.
create function public.admin_rate(p_bucket text,p_limit int) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare hits_now int; aid uuid; begin aid:=private.require_admin(); if p_bucket not in ('import','provision','email','test') or p_limit not between 1 and 500 then raise exception 'Invalid rate bucket'; end if;
 -- Limit is server-defined, not caller-controlled.
 p_limit:=case p_bucket when 'import' then 10 when 'provision' then 20 when 'test' then 5 else 300 end;
 insert into public.admin_rate_limits(admin_id,bucket,window_start,hits) values(aid,p_bucket,now(),1) on conflict(admin_id,bucket) do update set hits=case when public.admin_rate_limits.window_start<now()-interval '1 minute' then 1 else public.admin_rate_limits.hits+1 end,window_start=case when public.admin_rate_limits.window_start<now()-interval '1 minute' then now() else public.admin_rate_limits.window_start end returning hits into hits_now;
 if hits_now>p_limit then raise exception 'Rate limit exceeded; try again in a minute'; end if; end $$;

-- Service role only. A row-level claim is committed before any outbound request.
create function public.service_claim(p_assignment uuid,p_admin uuid) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare r record; l public.email_logs%rowtype; begin
 if not exists(select 1 from public.admin_profiles where id=p_admin) then raise exception 'Organizer required'; end if;
 if not (select assignments_locked from public.event_settings where id=1 for update) then raise exception 'Lock assignments first'; end if;
 select a.id,a.participant_id,p.employee_name,p.email,c.character_name,c.character_clue into r from public.assignments a join public.participants p on p.id=a.participant_id join public.characters c on c.id=a.character_id where a.id=p_assignment and a.locked;
 if not found then raise exception 'Locked assignment not found'; end if;
 insert into public.email_logs(assignment_id,participant_id) values(r.id,r.participant_id) on conflict(assignment_id) do nothing;
 select * into l from public.email_logs where assignment_id=r.id for update;
 if l.email_status not in ('pending','failed') or l.attempt>=5 then raise exception 'Email already claimed, accepted, uncertain, or retry limit reached'; end if;
 update public.email_logs set email_status='sending',attempt=attempt+1,attempt_token=gen_random_uuid(),claimed_at=now(),error_message=null,provider_message_id=null,provider_event_at=null,provider_event_rank=0,sent_at=null,delivered_at=null where id=l.id returning * into l;
 insert into public.audit_logs(admin_id,action,detail) values(p_admin,'email.claim',jsonb_build_object('assignment_id',r.id,'attempt',l.attempt));
 return to_jsonb(r)||jsonb_build_object('attempt',l.attempt,'token',l.attempt_token,'event',public.event_info(),'sender',(select email_sender from public.event_settings where id=1));
end $$;
create function private.apply_webhook(p_message text) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare e record; begin
 select event_type,event_at,case event_type when 'email.sent' then 1 when 'email.delivery_delayed' then 2 when 'email.delivered' then 3 else 4 end rank into e from public.webhook_events where provider_message_id=p_message order by event_at desc,case event_type when 'email.sent' then 1 when 'email.delivery_delayed' then 2 when 'email.delivered' then 3 else 4 end desc limit 1;
 if not found then return; end if;
 update public.email_logs set email_status=case e.event_type when 'email.sent' then 'sent' when 'email.delivered' then 'delivered' when 'email.delivery_delayed' then 'delayed' when 'email.bounced' then 'bounced' when 'email.complained' then 'complained' when 'email.suppressed' then 'suppressed' when 'email.failed' then 'failed' end,provider_event_at=e.event_at,provider_event_rank=e.rank,
 delivered_at=coalesce(delivered_at,(select min(event_at) from public.webhook_events where provider_message_id=p_message and event_type='email.delivered')) where provider_message_id=p_message and (provider_event_at is null or (provider_event_at,provider_event_rank)<(e.event_at,e.rank));
end $$;
create function public.service_finish(p_assignment uuid,p_token uuid,p_status text,p_message text,p_error text) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin if p_status is null or p_status not in ('sent','failed','uncertain') or (p_status='sent' and nullif(p_message,'') is null) then raise exception 'Invalid send outcome'; end if;
 update public.email_logs set email_status=p_status,provider_message_id=p_message,error_message=left(p_error,500),sent_at=case when p_status='sent' then now() else null end where assignment_id=p_assignment and attempt_token=p_token and email_status='sending'; if not found then raise exception 'Claim expired or unknown'; end if;
 if p_message is not null then perform private.apply_webhook(p_message); end if; end $$;
create function public.service_webhook(p_event text,p_message text,p_type text,p_at timestamptz) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin if p_type not in ('email.sent','email.delivered','email.delivery_delayed','email.bounced','email.complained','email.suppressed','email.failed') then return; end if;
 insert into public.webhook_events(event_id,provider_message_id,event_type,event_at) values(p_event,p_message,p_type,p_at) on conflict(event_id) do nothing;
 perform private.apply_webhook(p_message); end $$;
-- Never blindly retry an ambiguous network failure. Organizer verifies Resend logs first.
create function public.admin_reconcile(p_assignment uuid,p_confirmation text,p_outcome text,p_provider_id text) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin perform private.require_admin(); perform 1 from public.event_settings where id=1 for update;
 if p_confirmation is distinct from 'VERIFIED IN RESEND' or p_outcome is null or p_outcome not in ('sent','failed') or (p_outcome='sent' and nullif(btrim(p_provider_id),'') is null) then raise exception 'Verified provider outcome required'; end if;
 update public.email_logs set email_status=p_outcome,provider_message_id=case when p_outcome='sent' then btrim(p_provider_id) else null end,sent_at=case when p_outcome='sent' then now() else null end,error_message=case when p_outcome='failed' then 'Organizer verified not accepted' else null end where assignment_id=p_assignment and (email_status='uncertain' or (email_status='sending' and claimed_at<now()-interval '10 minutes')); if not found then raise exception 'No eligible uncertain or stale claim'; end if;
 if p_outcome='sent' then perform private.apply_webhook(btrim(p_provider_id)); end if; perform private.log_action('email.reconcile',jsonb_build_object('assignment_id',p_assignment,'outcome',p_outcome)); end $$;

-- Explicitly remove default PUBLIC execute privileges (including future migrations).
revoke execute on all functions in schema private from public,anon,authenticated;
do $$ declare f record; begin
 for f in select p.oid::regprocedure as sig,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('event_info','my_portal','admin_snapshot','admin_import','admin_edit_participant','admin_delete_participant','admin_clear_roster','admin_generate','admin_lock','admin_reset','admin_gift','admin_settings','admin_rate','admin_reconcile','service_claim','service_finish','service_webhook') loop
 execute format('revoke all on function %s from public,anon,authenticated',f.sig);
 if f.proname='event_info' then execute format('grant execute on function %s to anon,authenticated',f.sig);
 elsif f.proname like 'service\_%' escape '\' then execute format('grant execute on function %s to service_role',f.sig);
 else execute format('grant execute on function %s to authenticated',f.sig); end if;
 end loop;
end $$;
commit;
