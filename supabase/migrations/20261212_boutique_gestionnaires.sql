-- =====================================================================
-- BOUTIQUE : gestionnaires boutique
-- Des comptes qui ne sont pas admins Upside Down (athlètes, par ex.) peuvent gérer
-- la Boutique (stock, commandes, devis, mouvements), sans aucun autre droit admin.
-- La liste est tenue par les admins Upside Down (role admin, sans studio).
-- =====================================================================

create table if not exists public.shop_managers (
  user_id  uuid primary key references public.profiles(id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.shop_managers enable row level security;

-- Admin Upside Down natif (sert à gérer la liste des gestionnaires)
create or replace function public.shop_is_superadmin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin' and studio_id is null);
$$;
revoke all on function public.shop_is_superadmin() from public;
grant execute on function public.shop_is_superadmin() to anon, authenticated;

-- Accès Boutique : admin Upside Down natif ou gestionnaire boutique
create or replace function public.shop_is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select public.shop_is_superadmin()
      or exists (select 1 from shop_managers where user_id = auth.uid());
$$;
revoke all on function public.shop_is_admin() from public;
grant execute on function public.shop_is_admin() to anon, authenticated;

drop policy if exists shop_managers_read on public.shop_managers;
create policy shop_managers_read on public.shop_managers for select to authenticated
  using (user_id = auth.uid() or public.shop_is_superadmin());
drop policy if exists shop_managers_admin on public.shop_managers;
create policy shop_managers_admin on public.shop_managers for all to authenticated
  using (public.shop_is_superadmin()) with check (public.shop_is_superadmin());
revoke all on public.shop_managers from anon;
grant select, insert, delete on public.shop_managers to authenticated;
