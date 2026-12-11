-- =====================================================================
-- BOUTIQUE : codes promo (site uniquement)
-- - Un code par commande, remise sur les produits seulement (jamais sur la livraison).
-- - Remise en % ou montant fixe, limitable à certains produits, avec dates, nombre
--   d'utilisations maximum et montant minimum de panier (tous facultatifs).
-- - Les codes ne sont jamais lisibles par le public : la fonction serveur les vérifie
--   (clé service) et recalcule la remise au moment de payer.
-- - Une utilisation est comptée au paiement confirmé (shop_mark_paid) et rendue si
--   la commande est annulée depuis l'admin (shop_cancel_order).
-- =====================================================================

create table if not exists public.shop_promos (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  code        text not null unique check (code ~ '^[A-Z0-9_-]{3,30}$'),   -- en majuscules
  kind        text not null check (kind in ('percent','amount')),
  value       integer not null check (value > 0),                         -- % (1 à 100) ou centimes
  product_ids uuid[] not null default '{}',                               -- vide = tous les produits
  min_cents   integer not null default 0 check (min_cents >= 0),          -- panier minimum (produits)
  starts_at   timestamptz,
  ends_at     timestamptz,
  max_uses    integer check (max_uses is null or max_uses > 0),
  uses        integer not null default 0 check (uses >= 0),
  active      boolean not null default true,
  note        text,
  check (kind <> 'percent' or value <= 100)
);

alter table public.shop_orders add column if not exists promo_code text;
alter table public.shop_orders add column if not exists discount_cents integer not null default 0 check (discount_cents >= 0);

alter table public.shop_promos enable row level security;
drop policy if exists shop_promos_admin on public.shop_promos;
create policy shop_promos_admin on public.shop_promos for all to authenticated
  using (public.shop_is_admin()) with check (public.shop_is_admin());
revoke all on public.shop_promos from anon;
grant select, insert, update, delete on public.shop_promos to authenticated;

-- ---------- Paiement confirmé : compte l'utilisation du code ----------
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
  if o.promo_code is not null then
    update shop_promos set uses = uses + 1 where code = o.promo_code;
  end if;
  update shop_orders set status = 'paid', paid_at = now(), payment_method = 'sumup_online',
         sumup_transaction_code = p_tx, sumup_transaction_id = p_tx_id
   where id = p_order;
  return 'paid';
end $$;
revoke all on function public.shop_mark_paid(uuid, text, text) from public, anon, authenticated;
grant execute on function public.shop_mark_paid(uuid, text, text) to service_role;

-- ---------- Annulation depuis l'admin : rend l'utilisation du code ----------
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
  if o.promo_code is not null then
    update shop_promos set uses = greatest(0, uses - 1) where code = o.promo_code;
  end if;
  update shop_orders set status = 'cancelled',
         admin_note = nullif(trim(concat_ws(' · ', admin_note, nullif(trim(coalesce(p_note, '')), ''))), '')
   where id = p_order;
  return back;
end $$;
revoke all on function public.shop_cancel_order(uuid, boolean, text) from public, anon;
grant execute on function public.shop_cancel_order(uuid, boolean, text) to authenticated;
