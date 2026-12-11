-- =====================================================================
-- BOUTIQUE : gestion du stock (suite de 20261207_boutique.sql)
-- - Journal des mouvements de stock (shop_stock_moves) : chaque entrée ou sortie
--   garde le motif, la commande liée, la personne et le stock après le mouvement.
-- - Inventaire : saisie des quantités réelles d'un produit en une fois (shop_set_stock).
-- - Annulation d'une commande payée ou d'une vente en salle avec remise en stock (shop_cancel_order).
-- Les fonctions existantes gardent leur signature : seules les écritures du journal s'ajoutent.
-- =====================================================================

create table if not exists public.shop_stock_moves (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  variant_id   uuid references public.shop_variants(id) on delete set null,
  product_name text not null,
  color        text not null default '',
  size         text not null,
  delta        integer not null,
  stock_after  integer not null,
  reason       text not null check (reason in ('vente_web','vente_salle','reception','inventaire','correction','annulation')),
  order_id     uuid references public.shop_orders(id) on delete set null,
  note         text,
  by_name      text                                       -- admin qui a fait le mouvement (vide pour les ventes du site)
);
create index if not exists shop_stock_moves_created_idx on public.shop_stock_moves(created_at desc);
create index if not exists shop_stock_moves_variant_idx on public.shop_stock_moves(variant_id);

alter table public.shop_stock_moves enable row level security;
drop policy if exists shop_stock_moves_read on public.shop_stock_moves;
create policy shop_stock_moves_read on public.shop_stock_moves for select to authenticated using (public.shop_is_admin());
revoke all on public.shop_stock_moves from anon;
grant select on public.shop_stock_moves to authenticated;   -- écriture uniquement par les fonctions ci-dessous

-- Écrit une ligne du journal (interne)
create or replace function public.shop_log_move(p_variant uuid, p_delta int, p_after int, p_reason text, p_order uuid default null, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_delta = 0 then return; end if;
  insert into shop_stock_moves (variant_id, product_name, color, size, delta, stock_after, reason, order_id, note, by_name)
  select v.id, p.name, v.color, v.size, p_delta, p_after, p_reason, p_order, nullif(trim(coalesce(p_note, '')), ''),
         (select full_name from profiles where id = auth.uid())
    from shop_variants v join shop_products p on p.id = v.product_id
   where v.id = p_variant;
end $$;
revoke all on function public.shop_log_move(uuid, int, int, text, uuid, text) from public, anon, authenticated;

-- ---------- Paiement confirmé sur le site : + journal ----------
create or replace function public.shop_mark_paid(p_order uuid, p_tx text, p_tx_id text default null)
returns text language plpgsql security definer set search_path = public as $$
declare o shop_orders; it record; missing text[] := '{}';
begin
  select * into o from shop_orders where id = p_order for update;
  if not found then return 'already'; end if;
  if o.status not in ('pending','failed','expired') then return 'already'; end if;
  perform 1 from shop_variants where id in (select variant_id from shop_order_items where order_id = p_order) order by id for update;
  for it in
    select i.product_name, i.color, i.size, i.qty, v.stock
      from shop_order_items i left join shop_variants v on v.id = i.variant_id
     where i.order_id = p_order
  loop
    if it.stock is null or it.stock < it.qty then
      missing := missing || (it.product_name || case when it.color <> '' then ' ' || it.color else '' end || ' · ' || it.size);
    end if;
  end loop;
  if array_length(missing, 1) > 0 then
    update shop_orders set status = 'cancelled', paid_at = now(), payment_method = 'sumup_online',
           sumup_transaction_code = p_tx, sumup_transaction_id = p_tx_id,
           cancel_reason = array_to_string(missing, ', '), refund_status = 'pending'
     where id = p_order;
    return 'sold_out';
  end if;
  for it in select variant_id, sum(qty)::int as q from shop_order_items where order_id = p_order and variant_id is not null group by variant_id loop
    update shop_variants set stock = stock - it.q where id = it.variant_id;
    perform shop_log_move(it.variant_id, -it.q, (select stock from shop_variants where id = it.variant_id), 'vente_web', p_order);
  end loop;
  update shop_orders set status = 'paid', paid_at = now(), payment_method = 'sumup_online',
         sumup_transaction_code = p_tx, sumup_transaction_id = p_tx_id
   where id = p_order;
  return 'paid';
end $$;
revoke all on function public.shop_mark_paid(uuid, text, text) from public, anon, authenticated;
grant execute on function public.shop_mark_paid(uuid, text, text) to service_role;

-- ---------- Vente en salle : + journal ----------
create or replace function public.shop_sale_in_store(p_variant uuid, p_qty int, p_method text)
returns text language plpgsql security definer set search_path = public as $$
declare v shop_variants; pr shop_products; o_id uuid; o_num text;
begin
  if not public.shop_is_admin() then raise exception 'Réservé aux admins Upside Down'; end if;
  if p_qty is null or p_qty < 1 then raise exception 'Quantité invalide'; end if;
  if p_method not in ('sumup_terminal','cash') then raise exception 'Moyen de paiement invalide'; end if;
  select * into v from shop_variants where id = p_variant for update;
  if not found then raise exception 'Variante introuvable'; end if;
  if v.stock < p_qty then raise exception 'Stock insuffisant (% en stock)', v.stock; end if;
  select * into pr from shop_products where id = v.product_id;
  update shop_variants set stock = stock - p_qty where id = p_variant;
  insert into shop_orders (channel, status, customer_name, delivery, subtotal_cents, total_cents, payment_method, paid_at)
    values ('salle', 'done', 'Vente en salle', 'salle', pr.price_cents * p_qty, pr.price_cents * p_qty, p_method, now())
    returning id, number into o_id, o_num;
  insert into shop_order_items (order_id, variant_id, product_name, color, size, unit_price_cents, qty)
    values (o_id, v.id, pr.name, v.color, v.size, pr.price_cents, p_qty);
  perform shop_log_move(v.id, -p_qty, v.stock - p_qty, 'vente_salle', o_id);
  return o_num;
end $$;
revoke all on function public.shop_sale_in_store(uuid, int, text) from public, anon;
grant execute on function public.shop_sale_in_store(uuid, int, text) to authenticated;

-- ---------- Correction −/+ : + journal ----------
create or replace function public.shop_adjust_stock(p_variant uuid, p_delta int)
returns integer language plpgsql security definer set search_path = public as $$
declare before int; n int;
begin
  if not public.shop_is_admin() then raise exception 'Réservé aux admins Upside Down'; end if;
  select stock into before from shop_variants where id = p_variant for update;
  if not found then raise exception 'Variante introuvable'; end if;
  n := greatest(0, before + p_delta);
  update shop_variants set stock = n where id = p_variant;
  perform shop_log_move(p_variant, n - before, n, 'correction');
  return n;
end $$;
revoke all on function public.shop_adjust_stock(uuid, int) from public, anon;
grant execute on function public.shop_adjust_stock(uuid, int) to authenticated;

-- ---------- Réception fournisseur : + journal (et note facultative) ----------
drop function if exists public.shop_receive(uuid, jsonb, text);
create or replace function public.shop_receive(p_product uuid, p_qty jsonb, p_note text default null)
returns integer language plpgsql security definer set search_path = public as $$
declare k text; total int := 0; q int; n int;
begin
  if not public.shop_is_admin() then raise exception 'Réservé aux admins Upside Down'; end if;
  for k in select jsonb_object_keys(p_qty) loop
    q := greatest(0, coalesce((p_qty ->> k)::int, 0));
    if q = 0 then continue; end if;
    update shop_variants set stock = stock + q where id = k::uuid and product_id = p_product returning stock into n;
    if found then
      perform shop_log_move(k::uuid, q, n, 'reception', null, p_note);
      total := total + q;
    end if;
  end loop;
  update shop_products set status = 'active', updated_at = now() where id = p_product;
  return total;
end $$;
-- l'ancienne version à 2 arguments est remplacée par celle-ci (p_note facultatif)
drop function if exists public.shop_receive(uuid, jsonb);
revoke all on function public.shop_receive(uuid, jsonb, text) from public, anon;
grant execute on function public.shop_receive(uuid, jsonb, text) to authenticated;

-- ---------- Inventaire : quantités réelles d'un produit, saisies en une fois ----------
-- p_qty : { "<variant_id>": 12, ... } (valeurs absolues). Ne change pas le statut du produit.
create or replace function public.shop_set_stock(p_product uuid, p_qty jsonb, p_note text default null)
returns integer language plpgsql security definer set search_path = public as $$
declare k text; q int; before int; changed int := 0;
begin
  if not public.shop_is_admin() then raise exception 'Réservé aux admins Upside Down'; end if;
  for k in select jsonb_object_keys(p_qty) loop
    q := greatest(0, coalesce((p_qty ->> k)::int, 0));
    select stock into before from shop_variants where id = k::uuid and product_id = p_product for update;
    if not found or before = q then continue; end if;
    update shop_variants set stock = q where id = k::uuid;
    perform shop_log_move(k::uuid, q - before, q, 'inventaire', null, p_note);
    changed := changed + 1;
  end loop;
  update shop_products set updated_at = now() where id = p_product;
  return changed;
end $$;
revoke all on function public.shop_set_stock(uuid, jsonb, text) from public, anon;
grant execute on function public.shop_set_stock(uuid, jsonb, text) to authenticated;

-- ---------- Annulation d'une commande payée / vente en salle, avec remise en stock ----------
-- Les commandes annulées faute de stock (cancel_reason) n'ont jamais retiré de stock : refusées ici.
-- Le remboursement éventuel d'une commande du site se fait depuis SumUp.
create or replace function public.shop_cancel_order(p_order uuid, p_restock boolean default true, p_note text default null)
returns integer language plpgsql security definer set search_path = public as $$
declare o shop_orders; it record; n int; back int := 0;
begin
  if not public.shop_is_admin() then raise exception 'Réservé aux admins Upside Down'; end if;
  select * into o from shop_orders where id = p_order for update;
  if not found then raise exception 'Commande introuvable'; end if;
  if o.status not in ('paid','preparing','ready','shipped','done') or o.cancel_reason is not null then
    raise exception 'Cette commande ne peut pas être annulée ici (statut %)', o.status;
  end if;
  if p_restock then
    for it in select variant_id, sum(qty)::int as q from shop_order_items where order_id = p_order and variant_id is not null group by variant_id order by variant_id loop
      update shop_variants set stock = stock + it.q where id = it.variant_id returning stock into n;
      if found then
        perform shop_log_move(it.variant_id, it.q, n, 'annulation', p_order, p_note);
        back := back + it.q;
      end if;
    end loop;
  end if;
  update shop_orders set status = 'cancelled',
         admin_note = nullif(trim(concat_ws(' · ', admin_note, nullif(trim(coalesce(p_note, '')), ''))), '')
   where id = p_order;
  return back;
end $$;
revoke all on function public.shop_cancel_order(uuid, boolean, text) from public, anon;
grant execute on function public.shop_cancel_order(uuid, boolean, text) to authenticated;
