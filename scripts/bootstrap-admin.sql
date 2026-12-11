-- Use only after creating a confirmed organizer Auth user in an authorized project.
do $$
declare organizer_email text := 'organizer@example.invalid'; organizer_name text := 'Event Organizer'; organizer_id uuid;
begin
 select id into organizer_id from auth.users where lower(email)=lower(organizer_email) and email_confirmed_at is not null;
 if organizer_id is null then raise exception 'Create and confirm the organizer in Authentication > Users first.'; end if;
 insert into public.admin_profiles(id,email,name) values(organizer_id,lower(organizer_email),organizer_name)
 on conflict(id) do update set email=excluded.email,name=excluded.name;
end $$;
