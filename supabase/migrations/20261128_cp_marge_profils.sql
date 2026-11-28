-- Profil PC / VC : marge de performance (+5 %) sur le test 3′ ou 12′,
-- et accès des admins UDT à tous les profils réalisés.

-- 1) Marge : % ajouté au résultat brut (value3 / value12 restent les valeurs saisies).
--    cp / wprime / ratio sont calculés sur les valeurs avec marge.
alter table public.cp_tests
  add column if not exists adj3 numeric not null default 0,
  add column if not exists adj12 numeric not null default 0;
alter table public.cp_tests drop constraint if exists cp_tests_adj_chk;
alter table public.cp_tests add constraint cp_tests_adj_chk
  check (adj3 between 0 and 20 and adj12 between 0 and 20);

-- 2) Synchro depuis une séance : garde la marge et la modalité corrigées par le coach
--    quand l'athlète modifie son score.
create or replace function public.cp_sync_from_score()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  r wod_scores; t text; mc boolean; md text; parts text[]; tk int;
  k1 text; v1 numeric; k2 text; v2 numeric; a3 numeric; a12 numeric; cpv numeric;
  d3 date; d12 date; note text; o record; pm text; pa3 numeric; pa12 numeric; e3 numeric; e12 numeric;
begin
  begin
    if tg_op = 'DELETE' then
      delete from cp_tests where athlete_id = old.athlete_id and notes like 'auto:%' and notes like '%' || old.session_id::text || '%';
      return old;
    end if;
    r := new;
    select title, multi_score into t, mc from personal_sessions where id = r.session_id;
    if t is null then select title, multi_score into t, mc from sessions where id = r.session_id; end if;
    if t is null or upper(t) not like '%CRITIQUE%' then return new; end if;
    md := coalesce(cp_modality(t), cp_modality(r.score_text));
    select modality, adj3, adj12 into pm, pa3, pa12 from cp_tests
     where athlete_id = r.athlete_id and notes like 'auto:%' and notes like '%' || r.session_id::text || '%'
     order by created_at desc limit 1;
    delete from cp_tests where athlete_id = r.athlete_id and notes like 'auto:%' and notes like '%' || r.session_id::text || '%';
    if md is null then return new; end if;
    parts := string_to_array(coalesce(r.score_text,''), '|');
    tk := case when t ~ '\m12(:00|''|′| ?MIN)' then 12 when t ~ '(^|[^0-9])3(:00|''|′| ?MIN)' then 3 else null end;

    if tk is null then
      if coalesce(array_length(parts,1),0) < 2 then return new; end if;
      select kind, val into k1, v1 from cp_score_part(parts[1]);
      select kind, val into k2, v2 from cp_score_part(parts[2]);
      a3 := cp_to_value(md, k1, v1, 3); a12 := cp_to_value(md, k2, v2, 12);
      d3 := coalesce(r.done_at, r.created_at::date); d12 := d3;
      note := 'auto:' || r.session_id::text;
    else
      select kind, val into k1, v1 from cp_score_part(parts[1]);
      select w.session_id, w.score_text, coalesce(w.done_at, w.created_at::date) dd into o
      from wod_scores w
      left join personal_sessions ps on ps.id = w.session_id
      left join sessions s on s.id = w.session_id
      where w.athlete_id = r.athlete_id and w.session_id <> r.session_id
        and upper(coalesce(ps.title, s.title)) like '%CRITIQUE%'
        and coalesce(cp_modality(coalesce(ps.title, s.title)), cp_modality(w.score_text)) = md
        and case when tk = 3 then coalesce(ps.title, s.title) ~ '\m12(:00|''|′| ?MIN)'
                 else coalesce(ps.title, s.title) ~ '(^|[^0-9])3(:00|''|′| ?MIN)' end
        and abs(coalesce(w.done_at, w.created_at::date) - coalesce(r.done_at, r.created_at::date)) <= 42
      order by coalesce(w.done_at, w.created_at::date) desc limit 1;
      if o is null then return new; end if;
      select kind, val into k2, v2 from cp_score_part(split_part(o.score_text, '|', 1));
      if tk = 3 then
        a3 := cp_to_value(md, k1, v1, 3); a12 := cp_to_value(md, k2, v2, 12);
        d3 := coalesce(r.done_at, r.created_at::date); d12 := o.dd;
        note := 'auto:' || r.session_id::text || '+' || o.session_id::text;
      else
        a12 := cp_to_value(md, k1, v1, 12); a3 := cp_to_value(md, k2, v2, 3);
        d12 := coalesce(r.done_at, r.created_at::date); d3 := o.dd;
        note := 'auto:' || o.session_id::text || '+' || r.session_id::text;
      end if;
      if pm is null then
        select modality, adj3, adj12 into pm, pa3, pa12 from cp_tests
         where athlete_id = r.athlete_id and notes like 'auto:%' and notes like '%' || o.session_id::text || '%'
         order by created_at desc limit 1;
      end if;
      delete from cp_tests where athlete_id = r.athlete_id and notes like 'auto:%' and notes like '%' || o.session_id::text || '%';
    end if;

    if not (a3 > 0 and a12 > 0 and a3 > a12) then return new; end if;
    pa3 := coalesce(pa3, 0); pa12 := coalesce(pa12, 0);
    e3 := a3 * (1 + pa3 / 100.0);
    e12 := a12 * (1 + pa12 / 100.0);
    if not (e3 > e12) then e3 := a3; e12 := a12; pa3 := 0; pa12 := 0; end if;
    cpv := (e12 * 12 - e3 * 3) / 9;
    if not (cpv > 0) then return new; end if;
    insert into cp_tests (athlete_id, created_by, modality, date3, value3, date12, value12, cp, wprime, ratio, notes, adj3, adj12)
    values (r.athlete_id, coalesce(auth.uid(), r.athlete_id), coalesce(pm, md), d3, round(a3,2), d12, round(a12,2), round(cpv,2),
            round(case when coalesce(pm, md) = 'run' then (e3 - cpv) * 50 else (e3 - cpv) * 180 end),
            round(e12 / e3 * 100, 1), note, pa3, pa12);
  exception when others then
    raise warning 'cp_sync_from_score: %', sqlerrm;
  end;
  return coalesce(new, old);
end $function$;

-- 3) PR « Puissance / Vitesse Critique » : la note indique la marge appliquée.
create or replace function public.cp_recompute(p_athlete uuid, p_movement uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  mv record; b3 record; b12 record; st record; is_run boolean; fmt text; v numeric; wprime numeric; k text;
begin
  select id, name into mv from movements where id = p_movement;
  if mv.id is null or mv.name not in ('Row','Ski Erg','Bike Erg','Assault Bike','Echo Bike','Run') then return; end if;
  is_run := mv.name = 'Run';
  fmt := case when is_run then 'Vitesse Critique' else 'Puissance Critique' end;
  k := case mv.name when 'Row' then 'row' when 'Ski Erg' then 'ski' when 'Bike Erg' then 'bike'
                    when 'Assault Bike' then 'assault' when 'Echo Bike' then 'echo' else 'run' end;

  delete from athlete_prs where athlete_id = p_athlete and movement_id = p_movement and format = fmt and note like 'auto:cp%';

  select * into st from cp_tests where athlete_id = p_athlete and modality = k
   order by greatest(date3, date12) desc, created_at desc limit 1;
  if st.id is not null then
    insert into athlete_prs(athlete_id, movement_id, value, recorded_at, format, note, is_coach_estimate)
    values (p_athlete, p_movement, round(st.cp, 2), greatest(st.date3, st.date12), fmt,
            'auto:cp|std|3min=' || st.value3 || '|12min=' || st.value12 || '|' || case when is_run then 'D=' else 'W=' end || round(st.wprime)
            || case when coalesce(st.adj3,0) > 0 then '|marge3=+' || st.adj3 || '%' else '' end
            || case when coalesce(st.adj12,0) > 0 then '|marge12=+' || st.adj12 || '%' else '' end, false);
    return;
  end if;

  select value, recorded_at into b3 from athlete_prs
   where athlete_id = p_athlete and movement_id = p_movement and lower(replace(format,' ','')) = 'test3min'
   order by value desc, recorded_at desc limit 1;
  select value, recorded_at into b12 from athlete_prs
   where athlete_id = p_athlete and movement_id = p_movement and lower(replace(format,' ','')) = 'test12min'
   order by value desc, recorded_at desc limit 1;
  if b3.value is null or b12.value is null or b3.value <= b12.value then return; end if;
  v := (b12.value * 12 - b3.value * 3) / 9.0;
  if v <= 0 then return; end if;
  wprime := case when is_run then (b3.value - v) * 3 / 60.0 * 1000 else (b3.value - v) * 180 end;
  insert into athlete_prs(athlete_id, movement_id, value, recorded_at, format, note, is_coach_estimate)
  values (p_athlete, p_movement, round(v, 2), greatest(b3.recorded_at, b12.recorded_at), fmt,
          'auto:cp|3min=' || b3.value || '|12min=' || b12.value || '|' || case when is_run then 'D=' else 'W=' end || round(wprime), false);
end $function$;

-- 4) Admins UDT : tous les athlètes qui ont un profil réalisé apparaissent dans le menu
--    « Athlète testé » des outils, même sans coach référent.
create or replace function public.ef_my_athletes()
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', coalesce(p.full_name, 'Athlète'),
    'n', (select count(*) from wod_scores w where w.athlete_id = p.id and w.ef is not null)) order by p.full_name), '[]'::jsonb)
  from profiles p
  where p.id <> auth.uid()
    and (p.coach_id = auth.uid()
      or (public.is_staff_of(p.id) and (
            exists (select 1 from cp_tests c where c.athlete_id = p.id)
         or exists (select 1 from endurance_tests e where e.athlete_id = p.id)
         or exists (select 1 from lv_tests l where l.athlete_id = p.id))));
$function$;

create or replace function public.pc_profile(p_athlete uuid)
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select jsonb_build_object(
    'gender', (select gender from profiles where id = p_athlete),
    'can_validate', exists (select 1 from profiles pr where pr.id = p_athlete and pr.coach_id = auth.uid())
                    or (p_athlete = auth.uid() and exists (select 1 from profiles a where a.id = auth.uid() and a.role = 'admin')),
    'can_margin', exists (select 1 from profiles pr where pr.id = p_athlete and pr.coach_id = auth.uid())
                  or public.is_staff_of(p_athlete)
                  or (p_athlete = auth.uid() and exists (select 1 from profiles a where a.id = auth.uid() and a.role = 'admin')),
    'overrides', coalesce((select jsonb_agg(jsonb_build_object('mod', o.modality, 'z2_hi', o.z2_hi, 'n', o.n_sessions,
        'at', o.validated_at, 'by', (select full_name from profiles c where c.id = o.validated_by)))
      from pc_zone_overrides o where o.athlete_id = p_athlete), '[]'::jsonb),
    'prs', coalesce((select jsonb_agg(jsonb_build_object('mv', m.name, 'format', p.format, 'value', p.value, 'date', p.recorded_at, 'note', p.note) order by p.recorded_at desc)
      from athlete_prs p join movements m on m.id = p.movement_id
      where p.athlete_id = p_athlete
        and m.name in ('Row','Ski Erg','Bike Erg','Assault Bike','Echo Bike','Run')
        and lower(replace(p.format,' ','')) in ('test3min','test12min','puissancecritique','vitessecritique')), '[]'::jsonb))
  where p_athlete = auth.uid()
     or exists (select 1 from profiles pr where pr.id = p_athlete and pr.coach_id = auth.uid())
     or public.is_staff_of(p_athlete);
$function$;
