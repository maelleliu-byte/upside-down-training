-- =====================================================================
-- CRÉATION DE CONTENU · étape 2
-- Bibliothèque de modèles (stories, posts, pubs, guides, accroches et scripts de l'équipe),
-- commentaires sur les idées, mouvements liés à une idée.
-- Le contenu des modèles du séminaire n'est PAS dans ce fichier (le dépôt et le site sont publics) :
-- il est inséré directement dans la base et réservé à l'équipe contenu.
-- =====================================================================

-- kind : story · post · ad (pub) · guide · hook (accroche) · script
-- body : contenu selon le type (steps / hook-body-cta / hooks-probleme-solution-cta / sections / text)
-- created_by null = modèle fourni (séminaire), non supprimable depuis l'app
create table if not exists public.content_templates (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('story', 'post', 'ad', 'guide', 'hook', 'script')),
  family      text not null default '',
  name        text not null,
  label       text not null default '',
  freq        text not null default '',
  why         text not null default '',
  body        jsonb not null default '{}'::jsonb,
  source      text not null default '',
  sort        int  not null default 0,
  created_by  uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);
alter table public.content_templates enable row level security;
drop policy if exists content_templates_read on public.content_templates;
create policy content_templates_read on public.content_templates for select to authenticated
  using (public.content_is_member());
drop policy if exists content_templates_insert on public.content_templates;
create policy content_templates_insert on public.content_templates for insert to authenticated
  with check (public.content_is_member() and created_by = auth.uid());
drop policy if exists content_templates_write on public.content_templates;
create policy content_templates_write on public.content_templates for update to authenticated
  using (public.content_is_member() and created_by is not null)
  with check (public.content_is_member() and created_by is not null);
drop policy if exists content_templates_delete on public.content_templates;
create policy content_templates_delete on public.content_templates for delete to authenticated
  using (public.content_is_member() and created_by is not null);
revoke all on public.content_templates from anon;
grant select, insert, update, delete on public.content_templates to authenticated;
create index if not exists content_templates_kind_idx on public.content_templates (kind, sort);

-- Commentaires entre l'équipe, sur une idée
create table if not exists public.content_comments (
  id          uuid primary key default gen_random_uuid(),
  idea_id     uuid not null references public.content_ideas(id) on delete cascade,
  author      uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body        text not null check (length(body) between 1 and 4000),
  created_at  timestamptz not null default now()
);
alter table public.content_comments enable row level security;
drop policy if exists content_comments_read on public.content_comments;
create policy content_comments_read on public.content_comments for select to authenticated
  using (public.content_is_member());
drop policy if exists content_comments_insert on public.content_comments;
create policy content_comments_insert on public.content_comments for insert to authenticated
  with check (public.content_is_member() and author = auth.uid());
drop policy if exists content_comments_delete on public.content_comments;
create policy content_comments_delete on public.content_comments for delete to authenticated
  using (public.content_is_member() and author = auth.uid());
revoke all on public.content_comments from anon;
grant select, insert, delete on public.content_comments to authenticated;
create index if not exists content_comments_idea_idx on public.content_comments (idea_id, created_at);

-- Mouvements de la bibliothèque liés à une idée (démo, explication…)
alter table public.content_ideas add column if not exists movements uuid[] not null default '{}';
