\set ON_ERROR_STOP on
-- Local disposable Supabase only. All rows rollback; no HTTP/email calls.
begin;
do $$ begin if exists(select 1 from public.participants) or exists(select 1 from public.admin_profiles) then raise exception 'Run this test only on an empty, disposable local database'; end if; end $$;
insert into auth.users(id,aud,role,email,email_confirmed_at,created_at,updated_at)
select ('00000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,'authenticated','authenticated',case when i=0 then 'organizer@example.invalid' when i=6 then 'outsider@example.invalid' else 'dummy'||i||'@example.invalid' end,now(),now(),now() from generate_series(0,6) i;
insert into public.admin_profiles(id,email,name) values('00000000-0000-4000-8000-000000000000','organizer@example.invalid','Dummy Organizer');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000000',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000000","role":"authenticated"}',true);
do $$ declare rows jsonb; v jsonb; blocked boolean; begin
 select jsonb_agg(jsonb_build_object('employee_name','Dummy '||i,'email','dummy'||i||'@example.invalid','character_name','Fictional Character '||i,'character_clue','Clue '||i)) into rows from generate_series(1,5) i;
 if public.admin_import(rows)<>5 then raise exception 'Import count'; end if;
 blocked:=false; begin perform public.admin_import(jsonb_build_array(jsonb_build_object('employee_name','Organizer','email','organizer@example.invalid','character_name','Organizer character','character_clue','not eligible'))); exception when others then blocked:=true; end; if not blocked then raise exception 'Organizer was imported'; end if;
 blocked:=false; begin perform public.admin_import(jsonb_build_array(rows->0)); exception when others then blocked:=true; end; if not blocked then raise exception 'Duplicate email accepted'; end if;
 blocked:=false; begin perform public.admin_import('[{"employee_name":"Duplicate","email":"duplicate@example.invalid","character_name":"fictional character 1","character_clue":"x"}]'); exception when others then blocked:=true; end; if not blocked then raise exception 'Duplicate character accepted'; end if;
 blocked:=false; begin perform public.admin_import('[{"employee_name":"Missing clue","email":"missing@example.invalid","character_name":"Missing","character_clue":" "}]'); exception when others then blocked:=true; end; if not blocked then raise exception 'Empty clue accepted'; end if;
 for i in 1..30 loop v:=public.admin_generate(); if not (v->>'valid')::boolean or (v->>'self_assignments')::int<>0 or (v->>'duplicates')::int<>0 or (v->>'assignments')::int<>5 then raise exception 'Bad derangement %',v; end if; end loop;
 if (public.admin_snapshot()->'participants'->0->>'email') is null then raise exception 'Admin visibility absent'; end if;
 perform public.admin_lock('LOCK');
 blocked:=false; begin perform public.admin_generate(); exception when others then blocked:=true; end; if not blocked then raise exception 'Locked mapping reshuffled'; end if;
 perform set_config('santa.test.assignment',public.admin_snapshot()->'assignments'->0->>'id',true);
 perform set_config('santa.test.participant',public.admin_snapshot()->'assignments'->0->>'participant_id',true);
 perform public.admin_gift(current_setting('santa.test.participant')::uuid,'received',current_date,'Dummy gift');
 if public.admin_snapshot()->'assignments'->0->>'gift_status'<>'received' then raise exception 'Gift tracking failure'; end if;
end $$;
reset role;
-- Test employee role, direct table denial, forbidden RPCs, and outsider denial.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
do $$ declare p jsonb; blocked boolean; begin
 p:=public.my_portal(); if p->>'role'<>'employee' or p->>'character_name' is null or p->>'character_name'='Fictional Character 1' or p ?| array['recipient','recipient_email','original_owner_id','assignments','participant_id'] then raise exception 'Employee payload not private or no assignment'; end if;
 blocked:=false; begin perform public.admin_snapshot(); exception when insufficient_privilege then blocked:=true; end; if not blocked then raise exception 'Admin RPC exposed'; end if;
 blocked:=false; begin perform * from public.assignments; exception when insufficient_privilege then blocked:=true; end; if not blocked then raise exception 'Direct assignment table exposed'; end if;
 blocked:=false; begin perform * from public.characters; exception when insufficient_privilege then blocked:=true; end; if not blocked then raise exception 'Direct character owner exposed'; end if;
 blocked:=false; begin perform public.service_claim(current_setting('santa.test.assignment')::uuid,'00000000-0000-4000-8000-000000000000'); exception when insufficient_privilege then blocked:=true; end; if not blocked then raise exception 'Service RPC exposed'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000006',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000006","role":"authenticated"}',true);
do $$ declare blocked boolean:=false; begin begin perform public.my_portal(); exception when insufficient_privilege then blocked:=true; end; if not blocked then raise exception 'Outsider accessed portal'; end if; end $$;
reset role;
set local role anon;
do $$ declare blocked boolean:=false; begin if public.event_info()->>'event_name' is null then raise exception 'Public event info missing'; end if; begin perform public.my_portal(); exception when insufficient_privilege then blocked:=true; end; if not blocked then raise exception 'Anonymous employee RPC access'; end if; end $$;
reset role;
-- Exercise claim/finish/delivery handling with synthetic provider IDs, not the Resend API.
set local role service_role;
do $$ declare aid uuid:=current_setting('santa.test.assignment')::uuid; organizer uuid:='00000000-0000-4000-8000-000000000000'; r jsonb; blocked boolean:=false; begin
 r:=public.service_claim(aid,organizer); if r ? 'recipient' or r ? 'original_owner_id' then raise exception 'Email payload includes recipient'; end if;
 begin perform public.service_claim(aid,organizer); exception when others then blocked:=true; end; if not blocked then raise exception 'Duplicate claim allowed'; end if;
 perform public.service_finish(aid,(r->>'token')::uuid,'failed',null,'Synthetic provider failure');
 r:=public.service_claim(aid,organizer); if (r->>'attempt')::int<>2 then raise exception 'Retry attempt incorrect'; end if;
 perform public.service_webhook('fake-webhook','fake-provider-id','email.delivered',now());
 perform public.service_finish(aid,(r->>'token')::uuid,'sent','fake-provider-id',null);
 perform public.service_webhook('fake-webhook','fake-provider-id','email.delivered',now());
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000000',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000000","role":"authenticated"}',true);
do $$ declare blocked boolean:=false; begin
 if public.admin_snapshot()->'assignments'->0->>'email_status'<>'delivered' then raise exception 'Delivery/webhook handling failed'; end if;
 begin perform public.admin_reset(''); exception when others then blocked:=true; end; if not blocked then raise exception 'Unconfirmed reset allowed'; end if;
 perform public.admin_reset('RESET ASSIGNMENTS'); if (public.admin_snapshot()->'settings'->>'assignments_locked')::boolean or jsonb_array_length(public.admin_snapshot()->'assignments')<>0 then raise exception 'Reset did not clear assignment state'; end if;
 perform public.admin_clear_roster('CLEAR ROSTER'); if jsonb_array_length(public.admin_snapshot()->'participants')<>0 then raise exception 'Roster clear failed'; end if;
end $$;
reset role;
rollback;
\echo SQL integration checks passed; all test data rolled back.
