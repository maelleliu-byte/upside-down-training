-- =====================================================================
-- CRÉATION DE CONTENU (Admin → Création de contenu)
-- Planning de la semaine (créneaux de 30 min, une colonne par personne),
-- projets colorés (Upside, Sandglass, Privé…), banque d'idées.
-- Accès : admins Upside Down (role admin, sans studio) et gestionnaires contenu
-- (table content_members). Aucune donnée d'athlète n'est lue ni modifiée.
-- =====================================================================

-- Gestionnaires contenu : chacun a sa colonne dans le planning
create table if not exists public.content_members (
  user_id   uuid primary key references public.profiles(id) on delete cascade,
  name      text not null,
  initials  text not null default '',
  sort      int  not null default 0,
  added_at  timestamptz not null default now()
);
alter table public.content_members enable row level security;

-- Admin Upside Down natif : gère la liste des gestionnaires
create or replace function public.content_is_superadmin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin' and studio_id is null);
$$;
revoke all on function public.content_is_superadmin() from public;
grant execute on function public.content_is_superadmin() to authenticated;

-- Accès au module : admin Upside Down natif ou gestionnaire contenu
create or replace function public.content_is_member()
returns boolean language sql stable security definer set search_path = public as $$
  select public.content_is_superadmin()
      or exists (select 1 from content_members where user_id = auth.uid());
$$;
revoke all on function public.content_is_member() from public;
grant execute on function public.content_is_member() to authenticated;

drop policy if exists content_members_read on public.content_members;
create policy content_members_read on public.content_members for select to authenticated
  using (public.content_is_member());
drop policy if exists content_members_admin on public.content_members;
create policy content_members_admin on public.content_members for all to authenticated
  using (public.content_is_superadmin()) with check (public.content_is_superadmin());
revoke all on public.content_members from anon;
grant select, insert, update, delete on public.content_members to authenticated;

-- Projets : la couleur des blocs, un objectif de posts par semaine
create table if not exists public.content_projects (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  color       text not null default '#14A595' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  weekly_goal int  not null default 0 check (weekly_goal between 0 and 50),
  sort        int  not null default 0,
  archived    boolean not null default false,
  created_at  timestamptz not null default now()
);
alter table public.content_projects enable row level security;
drop policy if exists content_projects_all on public.content_projects;
create policy content_projects_all on public.content_projects for all to authenticated
  using (public.content_is_member()) with check (public.content_is_member());
revoke all on public.content_projects from anon;
grant select, insert, update, delete on public.content_projects to authenticated;

insert into public.content_projects (name, color, weekly_goal, sort)
select * from (values ('Upside', '#14A595', 4, 1), ('Sandglass', '#C9A66B', 3, 2), ('Privé', '#5E5E5E', 0, 3)) v(name, color, weekly_goal, sort)
where not exists (select 1 from public.content_projects);

-- Banque d'idées
-- stage : 0 Idée · 1 Scriptée · 2 Tournée · 3 Montée · 4 Programmée · 5 Publiée
create table if not exists public.content_ideas (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  hook        text not null default '',
  format      text not null default '',
  style       text not null default '',
  theme       text not null default '',
  project_id  uuid references public.content_projects(id) on delete set null,
  stage       int  not null default 0 check (stage between 0 and 5),
  people      uuid[] not null default '{}',
  script      text not null default '',
  links       text not null default '',
  notes       text not null default '',
  stats       jsonb not null default '{}'::jsonb,
  created_by  uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table public.content_ideas enable row level security;
drop policy if exists content_ideas_all on public.content_ideas;
create policy content_ideas_all on public.content_ideas for all to authenticated
  using (public.content_is_member()) with check (public.content_is_member());
revoke all on public.content_ideas from anon;
grant select, insert, update, delete on public.content_ideas to authenticated;
create index if not exists content_ideas_stage_idx on public.content_ideas (stage);

-- Planning : un bloc = un moment (scripting, tournage, montage, postage, bloc libre)
-- start_min / dur_min en minutes (start_min depuis minuit, par pas de 30).
-- private : seul son auteur voit le détail ; les autres voient « Occupé » (fonction content_busy).
create table if not exists public.content_slots (
  id          uuid primary key default gen_random_uuid(),
  day         date not null,
  start_min   int  not null check (start_min between 0 and 1410 and start_min % 30 = 0),
  dur_min     int  not null check (dur_min between 30 and 1440 and dur_min % 30 = 0),
  kind        text not null check (kind in ('script', 'tournage', 'montage', 'postage', 'libre')),
  title       text not null default '',
  project_id  uuid references public.content_projects(id) on delete set null,
  idea_id     uuid references public.content_ideas(id) on delete set null,
  people      uuid[] not null default '{}',
  note        text not null default '',
  done        boolean not null default false,
  private     boolean not null default false,
  created_by  uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table public.content_slots enable row level security;
drop policy if exists content_slots_read on public.content_slots;
create policy content_slots_read on public.content_slots for select to authenticated
  using (public.content_is_member() and (not private or created_by = auth.uid()));
drop policy if exists content_slots_insert on public.content_slots;
create policy content_slots_insert on public.content_slots for insert to authenticated
  with check (public.content_is_member() and created_by = auth.uid());
drop policy if exists content_slots_update on public.content_slots;
create policy content_slots_update on public.content_slots for update to authenticated
  using (public.content_is_member() and (not private or created_by = auth.uid()))
  with check (public.content_is_member() and (not private or created_by = auth.uid()));
drop policy if exists content_slots_delete on public.content_slots;
create policy content_slots_delete on public.content_slots for delete to authenticated
  using (public.content_is_member() and (not private or created_by = auth.uid()));
revoke all on public.content_slots from anon;
grant select, insert, update, delete on public.content_slots to authenticated;
create index if not exists content_slots_day_idx on public.content_slots (day);

-- Blocs privés des autres : seulement le créneau et les personnes, sans aucun détail
create or replace function public.content_busy(d1 date, d2 date)
returns table (id uuid, day date, start_min int, dur_min int, people uuid[])
language sql stable security definer set search_path = public as $$
  select s.id, s.day, s.start_min, s.dur_min, s.people
  from content_slots s
  where public.content_is_member()
    and s.private and s.created_by <> auth.uid()
    and s.day between d1 and d2;
$$;
revoke all on function public.content_busy(date, date) from public;
grant execute on function public.content_busy(date, date) to authenticated;

-- Aucun accès sans compte (Supabase donne EXECUTE à anon par défaut sur les nouvelles fonctions)
revoke execute on function public.content_busy(date, date) from anon;
revoke execute on function public.content_is_member() from anon;
revoke execute on function public.content_is_superadmin() from anon;
