-- Confidentialité, étape 2/2 : à appliquer APRÈS la mise en ligne de l'app qui lit member_cards.
--
-- Un membre validé ne lit plus que ses propres infos perso. Les autres membres passent
-- par member_cards (nom, sexe, photo). Scores et notes des séances perso : athlète et coach.

create or replace function public.my_parent_id() returns uuid
language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select parent_id from public.profiles where id = auth.uid();
$$;

-- Séance commune (programme), par opposition à une séance perso.
create or replace function public.is_shared_session(sid uuid) returns boolean
language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select exists (select 1 from public.sessions where id = sid);
$$;

-- Le coach dont l'athlète peut lire le numéro : son coach attribué, sinon le propriétaire du studio.
-- Toujours un vrai coach : coach_id est modifiable par l'athlète, il ne doit pas ouvrir
-- le numéro d'un autre athlète.
create or replace function public.is_my_coach(u uuid) returns boolean
language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select public.i_am_approved() and exists (
    select 1
      from public.profiles me
      join public.profiles c on c.id = u
     where me.id = auth.uid()
       and (c.role in ('admin', 'coach') or c.is_coach)
       and c.studio_id is not distinct from me.studio_id
       and u = coalesce(me.coach_id, (
         select s.owner_id from public.studios s
          where case when me.studio_id is null then s.slug = 'upside' else s.id = me.studio_id end
          limit 1))
  );
$$;

revoke execute on function public.my_parent_id(), public.is_shared_session(uuid), public.is_my_coach(uuid) from public, anon;
grant execute on function public.my_parent_id(), public.is_shared_session(uuid), public.is_my_coach(uuid) to authenticated, service_role;

-- 1) Profils complets (email, naissance, parent, coach…) : soi, sa famille, son coach, les admins.
drop policy if exists profiles_select_scoped on public.profiles;
drop policy if exists profiles_select_private on public.profiles;
create policy profiles_select_private on public.profiles
  for select to authenticated
  using (
    id = auth.uid()
    or parent_id = auth.uid()
    or id = public.my_parent_id()
    or parent_id = public.my_parent_id()
    or coach_id = auth.uid()
    or public.is_staff_of(id)
  );

-- 2) Numéros WhatsApp : le sien, celui de son coach ; les admins voient ceux de leur studio.
drop policy if exists coach_contacts_select_same_studio on public.coach_contacts;
drop policy if exists coach_contacts_select_private on public.coach_contacts;
create policy coach_contacts_select_private on public.coach_contacts
  for select to authenticated
  using (user_id = auth.uid() or public.is_staff_of(user_id) or public.is_my_coach(user_id));

-- 3) Scores : ceux des séances communes pour le studio, ceux des séances perso pour l'athlète et le coach.
drop policy if exists wod_scores_select_v2 on public.wod_scores;
drop policy if exists wod_scores_select_v3 on public.wod_scores;
create policy wod_scores_select_v3 on public.wod_scores
  for select to authenticated
  using (
    athlete_id = auth.uid()
    or public.is_staff_of(athlete_id)
    or (public.in_my_studio_strict(studio_id) and public.is_shared_session(session_id))
  );

-- 4) Notes de séance : même règle.
drop policy if exists session_notes_select_v2 on public.session_notes;
drop policy if exists session_notes_select_v3 on public.session_notes;
create policy session_notes_select_v3 on public.session_notes
  for select to authenticated
  using (
    athlete_id = auth.uid()
    or public.is_staff_of(athlete_id)
    or (public.same_studio_as(athlete_id) and public.is_shared_session(session_id))
  );

-- 5) Commentaires et réactions : visibles si le score l'est (la règle de wod_scores s'applique ici).
drop policy if exists score_comments_select_v2 on public.score_comments;
drop policy if exists score_comments_select_v3 on public.score_comments;
create policy score_comments_select_v3 on public.score_comments
  for select to authenticated
  using (athlete_id = auth.uid() or exists (select 1 from public.wod_scores w where w.id = score_id));

drop policy if exists score_reactions_select_v2 on public.score_reactions;
drop policy if exists score_reactions_select_v3 on public.score_reactions;
create policy score_reactions_select_v3 on public.score_reactions
  for select to authenticated
  using (athlete_id = auth.uid() or exists (select 1 from public.wod_scores w where w.id = score_id));
