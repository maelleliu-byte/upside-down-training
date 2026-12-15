-- =====================================================================
-- CRÉATION DE CONTENU · semaine type
-- Chaque gestionnaire peut garder une « semaine type » (ses blocs habituels).
-- Elle se recopie dans le planning à l'ouverture de chaque nouvelle semaine
-- (si « automatique » est coché), puis la personne ajuste selon ses horaires.
-- Le contenu des semaines types n'est PAS dans ce fichier (dépôt public) :
-- chacun l'enregistre depuis l'app. Aucune donnée d'athlète n'est lue ni modifiée.
-- =====================================================================

-- blocks : [{ wd: 0..6 (lundi = 0), start_min, dur_min, kind, title, project_id, private }]
create table if not exists public.content_week_templates (
  user_id     uuid primary key references public.profiles(id) on delete cascade,
  blocks      jsonb not null default '[]'::jsonb check (jsonb_typeof(blocks) = 'array'),
  auto        boolean not null default true,
  from_week   date,
  updated_at  timestamptz not null default now()
);
alter table public.content_week_templates enable row level security;
drop policy if exists content_week_templates_own on public.content_week_templates;
create policy content_week_templates_own on public.content_week_templates for all to authenticated
  using (public.content_is_member() and user_id = auth.uid())
  with check (public.content_is_member() and user_id = auth.uid());
revoke all on public.content_week_templates from anon;
grant select, insert, update, delete on public.content_week_templates to authenticated;

-- Semaines déjà remplies (pour ne jamais recopier deux fois, même si la personne a tout supprimé)
create table if not exists public.content_week_applied (
  user_id     uuid not null references public.profiles(id) on delete cascade,
  week        date not null,
  applied_at  timestamptz not null default now(),
  primary key (user_id, week)
);
alter table public.content_week_applied enable row level security;
drop policy if exists content_week_applied_own on public.content_week_applied;
create policy content_week_applied_own on public.content_week_applied for all to authenticated
  using (public.content_is_member() and user_id = auth.uid())
  with check (public.content_is_member() and user_id = auth.uid());
revoke all on public.content_week_applied from anon;
grant select, insert, update, delete on public.content_week_applied to authenticated;
