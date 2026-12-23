-- =====================================================================
-- CATÉGORIES DE SUIVI INDIVIDUEL (Admin › Suivi individuel › Espaces perso)
-- Le staff crée ses propres catégories (ex. Personnalisé, Semi personnalisé,
-- CrossFit, Endurance) et range chaque athlète dans une catégorie.
-- Partagées par le staff d'un même studio (studio_id null = Upside Down).
-- Aucune donnée d'entraînement n'est lue ni modifiée.
-- =====================================================================
create table if not exists public.perso_categories (
  id         uuid primary key default gen_random_uuid(),
  studio_id  uuid,
  name       text not null check (length(trim(name)) between 1 and 40),
  color      text not null default '#2dd4bf' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  sort       int  not null default 0,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.perso_categories enable row level security;

create table if not exists public.perso_athlete_categories (
  athlete_id  uuid primary key references public.profiles(id) on delete cascade,
  category_id uuid not null references public.perso_categories(id) on delete cascade,
  updated_by  uuid default auth.uid(),
  updated_at  timestamptz not null default now()
);
alter table public.perso_athlete_categories enable row level security;

drop policy if exists perso_categories_staff on public.perso_categories;
create policy perso_categories_staff on public.perso_categories for all to authenticated
  using (public.is_admin_or_coach() and studio_id is not distinct from public.my_studio_id())
  with check (public.is_admin_or_coach() and studio_id is not distinct from public.my_studio_id());

drop policy if exists perso_athlete_categories_staff on public.perso_athlete_categories;
create policy perso_athlete_categories_staff on public.perso_athlete_categories for all to authenticated
  using (public.is_staff_of(athlete_id))
  with check (public.is_staff_of(athlete_id) and exists (
    select 1 from public.perso_categories c where c.id = category_id
      and c.studio_id is not distinct from public.my_studio_id()));

revoke all on public.perso_categories, public.perso_athlete_categories from anon;
grant select, insert, update, delete on public.perso_categories, public.perso_athlete_categories to authenticated;
