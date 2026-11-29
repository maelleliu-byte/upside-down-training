-- Publication automatique de la prog chaque semaine (ex. toute la semaine suivante visible le dimanche à 18 h)
-- + mode auto calé sur l'heure de Paris (et non UTC).

-- 1. Règle par programme : jour (1 = lundi … 7 = dimanche, de la semaine PRÉCÉDENTE) et heure (Paris)
alter table public.programmes
  add column if not exists release_dow smallint check (release_dow between 1 and 7),
  add column if not exists release_time time;

-- Heure de publication d'une semaine selon la règle du programme (null si pas de règle)
create or replace function public.programme_release_at(prog uuid, d date)
returns timestamptz
language sql stable
set search_path = public, pg_temp
as $$
  select case when p.release_dow is null or p.release_time is null or d is null then null
    else ((date_trunc('week', d)::date - 7 + p.release_dow)::timestamp + p.release_time) at time zone 'Europe/Paris'
  end
  from public.programmes p where p.id = prog;
$$;

-- 2. Mode auto : semaine en cours visible, calée sur la date de Paris
--    (avant : CURRENT_DATE en UTC → la semaine suivante n'apparaissait qu'à 1 h / 2 h du matin le lundi)
create or replace function public.is_visible_now(d date, vf timestamp with time zone)
returns boolean
language sql stable
as $$
  select case
    when vf is not null then now() >= vf
    else d <= ((now() at time zone 'Europe/Paris')::date + (7 - extract(isodow from (now() at time zone 'Europe/Paris'))::int))
  end;
$$;

-- 3. Nouvelle séance sans horaire : celui des autres séances de la semaine, sinon la règle du programme
create or replace function public.inherit_week_visible_from()
returns trigger
language plpgsql
as $$
declare
  week_start date;
  existing_vf timestamptz;
begin
  if NEW.visible_from is not null or NEW.date is null or NEW.programme_id is null then
    return NEW;
  end if;
  week_start := NEW.date - (extract(isodow from NEW.date)::int - 1);
  select s.visible_from into existing_vf
    from public.sessions s
   where s.programme_id = NEW.programme_id
     and s.date between week_start and week_start + 6
     and s.visible_from is not null
   order by s.created_at desc
   limit 1;
  NEW.visible_from := coalesce(existing_vf, public.programme_release_at(NEW.programme_id, NEW.date));
  return NEW;
end;
$$;

-- 4. Appliquer la règle à toutes les semaines pas encore commencées (droits de l'appelant : RLS admin)
create or replace function public.apply_programme_release(prog uuid)
returns integer
language plpgsql
set search_path = public, pg_temp
as $$
declare
  n integer;
  next_monday date := date_trunc('week', (now() at time zone 'Europe/Paris')::date)::date + 7;
begin
  update public.sessions s
     set visible_from = public.programme_release_at(prog, s.date)
   where s.programme_id = prog
     and s.date >= next_monday;
  get diagnostics n = row_count;
  return n;
end;
$$;
grant execute on function public.apply_programme_release(uuid) to authenticated;
grant execute on function public.programme_release_at(uuid, date) to authenticated;
