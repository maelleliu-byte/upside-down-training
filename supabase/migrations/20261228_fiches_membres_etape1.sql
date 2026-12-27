-- Confidentialité, étape 1/2 : « fiche publique » des membres.
-- Ajout seul, sans effet sur l'existant : à appliquer AVANT la mise en ligne de l'app.
--
-- member_cards = seules infos d'un membre que les autres membres du studio peuvent lire :
-- nom, sexe, photo. Pour un enfant, le prénom seul (sauf pour lui, son parent, son coach).
-- La vue lit profiles avec les droits de son propriétaire : c'est voulu, elle filtre elle-même
-- les lignes (same_studio_as) et n'expose ni email, ni naissance, ni parent, ni coach.
create or replace view public.member_cards
with (security_barrier = true) as
select
  p.id,
  case
    when p.parent_id is null
      or p.id = auth.uid()
      or p.parent_id = auth.uid()
      or public.is_staff_of(p.id)
    then p.full_name
    else split_part(btrim(p.full_name), ' ', 1)
  end as full_name,
  p.gender,
  p.avatar_url
from public.profiles p
where p.id = auth.uid()
   or p.parent_id = auth.uid()
   or public.same_studio_as(p.id);

-- Lecture seule : sans ce revoke, la vue permettrait d'écrire dans profiles sans contrôle.
revoke all on public.member_cards from public, anon, authenticated;
grant select on public.member_cards to authenticated, service_role;

notify pgrst, 'reload schema';
