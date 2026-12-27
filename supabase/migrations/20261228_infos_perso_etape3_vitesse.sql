-- Mêmes droits que les étapes 1 et 2, calculés une fois par requête au lieu d'une fois par ligne
-- (les « (select …) » sont évalués une seule fois par Postgres).
create or replace view public.member_cards
with (security_barrier = true) as
select
  p.id,
  case
    when p.parent_id is null
      or p.id = (select auth.uid())
      or p.parent_id = (select auth.uid())
      or (select public.is_upside_admin())
      or ((select public.my_role()) = 'admin' and p.studio_id is not distinct from (select public.my_studio_id()))
    then p.full_name
    else split_part(btrim(p.full_name), ' ', 1)
  end as full_name,
  p.gender,
  p.avatar_url
from public.profiles p
where p.id = (select auth.uid())
   or p.parent_id = (select auth.uid())
   or (select public.is_upside_admin())
   or ((select public.i_am_approved()) and p.studio_id is not distinct from (select public.my_studio_id()));

alter policy profiles_select_private on public.profiles using (
  id = (select auth.uid())
  or parent_id = (select auth.uid())
  or id = (select public.my_parent_id())
  or parent_id = (select public.my_parent_id())
  or coach_id = (select auth.uid())
  or (select public.is_upside_admin())
  or ((select public.my_role()) = 'admin' and studio_id is not distinct from (select public.my_studio_id()))
);

alter policy wod_scores_select_v3 on public.wod_scores using (
  athlete_id = (select auth.uid())
  or (select public.is_upside_admin())
  or ((select public.my_role()) = 'admin' and public.studio_of(athlete_id) is not distinct from (select public.my_studio_id()))
  or ((select public.i_am_approved()) and studio_id is not distinct from (select public.my_studio_id())
      and public.is_shared_session(session_id))
);

alter policy session_notes_select_v3 on public.session_notes using (
  athlete_id = (select auth.uid())
  or (select public.is_upside_admin())
  or ((select public.my_role()) = 'admin' and public.studio_of(athlete_id) is not distinct from (select public.my_studio_id()))
  or ((select public.i_am_approved()) and public.is_shared_session(session_id)
      and public.studio_of(athlete_id) is not distinct from (select public.my_studio_id()))
);
