drop function if exists public.admin_mini_shuffle(uuid[]);
drop function if exists private.admin_mini_shuffle(uuid[]);
notify pgrst, 'reload schema';
