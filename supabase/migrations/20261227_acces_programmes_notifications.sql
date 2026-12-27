-- Sécurité : accès aux programmes + envoi de notifications.

-- 1) programme_access
--    Avant : un athlète pouvait s'ajouter (ou prolonger) l'accès à n'importe quel programme payant.
--    Après : les accès payants viennent du serveur (webhooks Stripe, clé service) ou d'un admin du studio.
--    L'athlète garde la lecture de ses accès (access_select_own) et peut seulement activer
--    un programme GRATUIT et actif de son propre studio.
drop policy if exists programme_access_admin_v2 on public.programme_access;
drop policy if exists programme_access_write on public.programme_access;
drop policy if exists programme_access_admin_v3 on public.programme_access;
drop policy if exists programme_access_claim_free on public.programme_access;

create policy programme_access_admin_v3 on public.programme_access
  for all to authenticated
  using (public.manages_studio((select p.studio_id from public.programmes p where p.id = programme_access.programme_id)))
  with check (public.manages_studio((select p.studio_id from public.programmes p where p.id = programme_access.programme_id)));

create policy programme_access_claim_free on public.programme_access
  for insert to authenticated
  with check (
    athlete_id = auth.uid()
    and exists (
      select 1 from public.programmes p
      where p.id = programme_access.programme_id
        and p.is_free and p.is_active
        and p.studio_id is not distinct from public.my_studio_id()
    )
  );

-- 2) notify_user
--    Avant : appelable par l'API, même sans compte, avec le texte et le lien de son choix.
--    Après : réservé aux triggers SECURITY DEFINER et au serveur.
revoke execute on function public.notify_user(uuid, text, text, text, text, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.notify_user(uuid, text, text, text, text, text, uuid, uuid) to service_role;
