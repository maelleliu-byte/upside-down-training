-- =====================================================================
-- BOUTIQUE MERCH (site upsidedown-training.fr/shop) + DEVIS PRO (/pro)
-- - Le catalogue et le stock se gèrent dans Admin → Boutique (app), réservé
--   aux admins Upside Down (role = 'admin' et studio_id null).
-- - Le paiement se fait sur la page SumUp (Hosted Checkout). Les commandes et
--   les devis sont créés uniquement par les fonctions Netlify (clé service) :
--   le public ne peut ni lire ni écrire les commandes, devis ou clients.
-- - Le stock baisse au paiement confirmé (shop_mark_paid), à la vente en salle
--   (shop_sale_in_store) et se remplit à la réception (shop_receive).
-- =====================================================================

-- Admin Upside Down (superadmin natif, pas les admins des studios clients)
create or replace function public.shop_is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin' and studio_id is null);
$$;
revoke all on function public.shop_is_admin() from public;
grant execute on function public.shop_is_admin() to anon, authenticated; -- renvoie false hors connexion (utilisé par les règles de lecture)

-- ---------- Catalogue ----------
create table if not exists public.shop_products (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  name        text not null,
  category    text not null default 'tshirt',          -- tshirt | hiver | acc | autre
  price_cents integer not null check (price_cents >= 0),
  description text[] not null default '{}',            -- puces de la fiche produit
  images      text[] not null default '{}',            -- URL des photos, la 1re = vignette
  colors      jsonb  not null default '[]',            -- [{ "name": "Bleu", "image": "https://…" }]
  status      text not null default 'active' check (status in ('active','coming_soon','hidden')),
  -- active : en vente · coming_soon : visible, « Bientôt en stock », non commandable · hidden : masqué
  sort        integer not null default 100,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.shop_variants (
  id         uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.shop_products(id) on delete cascade,
  color      text not null default '',                 -- '' si le produit n'a pas de coloris
  size       text not null,                            -- S, M, 4 ans, Unique, Smarter Harder…
  size_group text not null default 'adulte' check (size_group in ('adulte','enfant','modele')),
  stock      integer not null default 0 check (stock >= 0),
  sort       integer not null default 0,
  unique (product_id, color, size)
);
create index if not exists shop_variants_product_idx on public.shop_variants(product_id);

-- ---------- Commandes ----------
create sequence if not exists public.shop_order_seq start 1;

create table if not exists public.shop_orders (
  id              uuid primary key default gen_random_uuid(),
  number          text not null unique default ('UDT-' || lpad(nextval('public.shop_order_seq')::text, 4, '0')),
  public_token    uuid not null default gen_random_uuid(),  -- lien de suivi envoyé au client
  created_at      timestamptz not null default now(),
  channel         text not null default 'web' check (channel in ('web','salle')),
  status          text not null default 'pending'
                  check (status in ('pending','paid','preparing','shipped','ready','done','cancelled','failed','expired')),
  -- pending : en attente de paiement · paid : payée, à préparer · preparing · shipped (envoyée)
  -- ready (prête au retrait) · done (retirée / livrée / vente en salle) · cancelled · failed · expired
  customer_name   text,
  email           text,
  phone           text,
  delivery        text not null default 'salle' check (delivery in ('salle','poste')),
  address         jsonb,                                  -- { line1, line2, zip, city }
  subtotal_cents  integer not null default 0,
  shipping_cents  integer not null default 0,
  total_cents     integer not null default 0,
  payment_method  text,                                   -- sumup_online | sumup_terminal | cash
  sumup_checkout_id text unique,
  sumup_transaction_code text,
  paid_at         timestamptz,
  sumup_transaction_id text,                              -- id de la transaction SumUp (pour le remboursement)
  cancel_reason   text,                                   -- ex. pièce épuisée pendant le paiement : « T-shirt SPICY · M »
  refund_status   text check (refund_status in ('pending','done','failed')),
  tracking        text,                                   -- numéro de suivi (envoi postal)
  notified_at     timestamptz,                            -- dernier email de suivi envoyé au client
  admin_note      text
);
create index if not exists shop_orders_created_idx on public.shop_orders(created_at desc);

create table if not exists public.shop_order_items (
  id               uuid primary key default gen_random_uuid(),
  order_id         uuid not null references public.shop_orders(id) on delete cascade,
  variant_id       uuid references public.shop_variants(id) on delete set null,
  product_name     text not null,
  color            text not null default '',
  size             text not null,
  unit_price_cents integer not null,
  qty              integer not null check (qty > 0)
);
create index if not exists shop_order_items_order_idx on public.shop_order_items(order_id);

-- ---------- Devis pro ----------
create table if not exists public.shop_quotes (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  structure   text not null,
  contact     text not null,
  email       text not null,
  phone       text,
  items       jsonb not null default '[]',               -- [{ "support": "T-shirts", "qty": 60 }]
  techniques  text[] not null default '{}',
  wanted_date date,
  placement   text,
  message     text,
  logo_path   text,                                      -- fichier dans le bucket privé shop-quotes
  status      text not null default 'new' check (status in ('new','sent','accepted','declined')),
  admin_note  text
);

-- ---------- Droits (RLS) ----------
alter table public.shop_products    enable row level security;
alter table public.shop_variants    enable row level security;
alter table public.shop_orders      enable row level security;
alter table public.shop_order_items enable row level security;
alter table public.shop_quotes      enable row level security;

drop policy if exists shop_products_read on public.shop_products;
create policy shop_products_read on public.shop_products for select using (status <> 'hidden' or public.shop_is_admin());
drop policy if exists shop_products_admin on public.shop_products;
create policy shop_products_admin on public.shop_products for all to authenticated
  using (public.shop_is_admin()) with check (public.shop_is_admin());

drop policy if exists shop_variants_read on public.shop_variants;
create policy shop_variants_read on public.shop_variants for select
  using (exists (select 1 from public.shop_products p where p.id = product_id and (p.status <> 'hidden' or public.shop_is_admin())));
drop policy if exists shop_variants_admin on public.shop_variants;
create policy shop_variants_admin on public.shop_variants for all to authenticated
  using (public.shop_is_admin()) with check (public.shop_is_admin());

-- Commandes, lignes et devis : admins Upside Down uniquement (création par les fonctions serveur)
drop policy if exists shop_orders_admin on public.shop_orders;
create policy shop_orders_admin on public.shop_orders for all to authenticated
  using (public.shop_is_admin()) with check (public.shop_is_admin());
drop policy if exists shop_order_items_admin on public.shop_order_items;
create policy shop_order_items_admin on public.shop_order_items for all to authenticated
  using (public.shop_is_admin()) with check (public.shop_is_admin());
drop policy if exists shop_quotes_admin on public.shop_quotes;
create policy shop_quotes_admin on public.shop_quotes for all to authenticated
  using (public.shop_is_admin()) with check (public.shop_is_admin());

revoke all on public.shop_orders, public.shop_order_items, public.shop_quotes from anon;
grant select on public.shop_products, public.shop_variants to anon;
grant select, insert, update, delete on public.shop_products, public.shop_variants,
  public.shop_orders, public.shop_order_items, public.shop_quotes to authenticated;

-- ---------- Fonctions ----------
-- Paiement confirmé (appelée par la fonction serveur après vérification auprès de SumUp).
-- Premier payé, premier servi : tout ou rien. Si une pièce de la commande n'est plus en stock
-- (prise par un autre client qui a payé avant), rien n'est retiré, la commande est annulée
-- et la fonction serveur rembourse le client.
-- Renvoie 'paid', 'sold_out' (annulée, à rembourser) ou 'already' (déjà traitée).
drop function if exists public.shop_mark_paid(uuid, text);
create or replace function public.shop_mark_paid(p_order uuid, p_tx text, p_tx_id text default null)
returns text language plpgsql security definer set search_path = public as $$
declare o shop_orders; it record; missing text[] := '{}';
begin
  select * into o from shop_orders where id = p_order for update;
  if not found then return 'already'; end if;
  if o.status not in ('pending','failed','expired') then return 'already'; end if;
  -- verrouille les tailles concernées, toujours dans le même ordre (évite les blocages croisés)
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
  update shop_variants v set stock = v.stock - i.qty
    from shop_order_items i where i.order_id = p_order and v.id = i.variant_id;
  update shop_orders set status = 'paid', paid_at = now(), payment_method = 'sumup_online',
         sumup_transaction_code = p_tx, sumup_transaction_id = p_tx_id
   where id = p_order;
  return 'paid';
end $$;
revoke all on function public.shop_mark_paid(uuid, text, text) from public, anon, authenticated;
grant execute on function public.shop_mark_paid(uuid, text, text) to service_role;

-- Vente en salle (terminal SumUp ou espèces) : crée la vente et retire du stock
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
  return o_num;
end $$;
revoke all on function public.shop_sale_in_store(uuid, int, text) from public, anon;
grant execute on function public.shop_sale_in_store(uuid, int, text) to authenticated;

-- Correction manuelle du stock (−/+ de l'admin) : ajustement relatif, jamais sous 0
create or replace function public.shop_adjust_stock(p_variant uuid, p_delta int)
returns integer language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.shop_is_admin() then raise exception 'Réservé aux admins Upside Down'; end if;
  update shop_variants set stock = greatest(0, stock + p_delta) where id = p_variant returning stock into n;
  return n;
end $$;
revoke all on function public.shop_adjust_stock(uuid, int) from public, anon;
grant execute on function public.shop_adjust_stock(uuid, int) to authenticated;

-- Réception d'une commande fournisseur : ajoute les quantités reçues et remet le produit en vente
-- p_qty : { "<variant_id>": 6, ... }
create or replace function public.shop_receive(p_product uuid, p_qty jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare k text; total int := 0; q int;
begin
  if not public.shop_is_admin() then raise exception 'Réservé aux admins Upside Down'; end if;
  for k in select jsonb_object_keys(p_qty) loop
    q := greatest(0, coalesce((p_qty ->> k)::int, 0));
    update shop_variants set stock = stock + q where id = k::uuid and product_id = p_product;
    total := total + q;
  end loop;
  update shop_products set status = 'active', updated_at = now() where id = p_product;
  return total;
end $$;
revoke all on function public.shop_receive(uuid, jsonb) from public, anon;
grant execute on function public.shop_receive(uuid, jsonb) to authenticated;

-- ---------- Photos ----------
-- Photos produits : bucket public, écriture réservée aux admins Upside Down
insert into storage.buckets (id, name, public) values ('shop','shop',true) on conflict (id) do nothing;
drop policy if exists shop_img_read on storage.objects;
create policy shop_img_read on storage.objects for select using (bucket_id = 'shop');
drop policy if exists shop_img_admin on storage.objects;
create policy shop_img_admin on storage.objects for all to authenticated
  using (bucket_id = 'shop' and public.shop_is_admin()) with check (bucket_id = 'shop' and public.shop_is_admin());

-- Logos envoyés avec les devis : bucket privé, lecture admin, dépôt par la fonction serveur
insert into storage.buckets (id, name, public) values ('shop-quotes','shop-quotes',false) on conflict (id) do nothing;
drop policy if exists shop_quotes_files_admin on storage.objects;
create policy shop_quotes_files_admin on storage.objects for select to authenticated
  using (bucket_id = 'shop-quotes' and public.shop_is_admin());

-- ---------- Catalogue de départ (repris de upsidedownmerch.sumupstore.com, décembre 2026) ----------
-- Stocks à 0 : à saisir dans Admin → Boutique avant l'ouverture.
do $$
declare
  base text := 'https://upsidedown-training.fr/img/shop/';
  A  text[] := array['S','M','L','XL','2XL'];
  A4 text[] := array['S','M','L','XL','2XL','3XL','4XL'];
  K  text[] := array['4 ans','6 ans','8 ans','10 ans','12 ans'];
  r record; pid uuid; col text; s text; i int; cols text[];
begin
  if exists (select 1 from shop_products) then return; end if;
  for r in select * from (values
    ('spicy','T-shirt SPICY','tshirt',3500,10,'active',
      array['100 % coton','Visuel dos sérigraphié : piments, médailles et wordmark SPICY','« 倒挂 » à l''avant, clin d''œil au nom Upside Down','Existe en taille adulte et enfant'],
      array['spicy-0','spicy-3','spicy-1','spicy-4'], '[]'::jsonb, A4, K),
    ('spicy-blanc','T-shirt SPICY blanc','tshirt',3500,20,'active',
      array['100 % coton, coupe standard unisexe','Visuel dos sérigraphié « Workout may cause sweating »','Existe en taille adulte et enfant'],
      array['spicy-blanc-0'], '[]'::jsonb, A, K),
    ('do-what-you-love','T-shirt Do What You Love','tshirt',3500,30,'active',
      array['Coupe oversize, bleu foncé','Sérigraphie beige « Do what you love » dans le dos, UPSIDE DOWN devant','Lavage à l''envers, 30 °C maximum'],
      array['dwyl-0','dwyl-2','dwyl-1'], '[]'::jsonb, A, null),
    ('vert-sapin','T-shirt vert sapin','tshirt',3500,40,'active',
      array['Oversize, 100 % coton','Sérigraphie UPSIDE DOWN dans le dos','Existe en taille adulte et enfant'],
      array['vert-sapin-0','vert-sapin-3','vert-sapin-1','vert-sapin-2'], '[]'::jsonb, array['S','M','L','XL','XXL'], K),
    ('vert-clair','T-shirt vert clair','tshirt',3500,50,'active',
      array['SMARTER / HARDER dans le dos, logo UPSDWN sur la poitrine','Pour un effet oversize, prendre une à deux tailles au-dessus'],
      array['vert-clair-0','vert-clair-2','vert-clair-1'], '[]'::jsonb, A4, null),
    ('lila','T-shirt lila','tshirt',3500,60,'active',
      array['UPSIDE D🌸WN, 100 % coton','Pour un effet oversize, prendre une à deux tailles au-dessus'],
      array['lila-0','lila-2','lila-1'], '[]'::jsonb, A4, null),
    ('hoodie-hiver','Hoodie hiver','hiver',7000,110,'coming_soon',
      array['Hoodie oversize pensé pour l''entraînement','Angèle porte une taille S'],
      array['hoodie-0','hoodie-1'], '[{"name":"Bleu","image":"hoodie-0"},{"name":"Noir","image":"hoodie-1"}]'::jsonb, A, null),
    ('legging-hiver','Legging hiver','hiver',4500,120,'coming_soon',
      array['Taille haute pour le maintien','Squat proof : reste opaque même en squat profond','Très stretch, 75 % nylon, 25 % élasthanne'],
      array['legging-1','legging-0','legging-2','legging-4'], '[{"name":"Violet","image":"legging-1"},{"name":"Bleu","image":"legging-0"},{"name":"Marron","image":"legging-2"}]'::jsonb, array['XS','S','M','L'], null),
    ('brassiere-hiver','Brassière hiver','hiver',4000,130,'coming_soon',
      array['Maintien moyen, coques amovibles','Assortie au legging, mêmes coloris','75 % nylon, 25 % élasthanne'],
      array['brassiere-0','brassiere-2','brassiere-3'], '[{"name":"Bleu","image":"brassiere-0"},{"name":"Violet","image":"brassiere-2"},{"name":"Marron","image":"brassiere-3"}]'::jsonb, array['S','M','L'], null),
    ('short-homme-hiver','Short homme hiver','hiver',5000,140,'coming_soon',
      array['Coloris beige, coupe pensée pour le deep squat','Ceinture élastique avec cordon intérieur','Poches zippées invisibles · 90 % polyester, 10 % élasthanne'],
      array['short-0','short-1'], '[]'::jsonb, array['S','M','L'], null),
    ('manique-hold','Manique HOLD','acc',4590,210,'active',
      array['Silicone haute adhérence : grip direct sur barre et anneaux','Sangle fine au poignet','Conçue par des coachs spécialisés en gymnastique'],
      array['hold-0'], '[]'::jsonb, array['L','XL'], null),
    ('manique-lock','Manique LOCK','acc',4590,220,'active',
      array['Caoutchouc et cuir microfibre : tenue structurée et durable','Sangle fine au poignet','Conçue par des coachs spécialisés en gymnastique'],
      array['lock-0','lock-1'], '[]'::jsonb, array['L','XL'], null),
    ('poignets','Poignets','acc',1290,230,'active',
      array['Vendus par paire','Modèles SMARTER / HARDER ou noir UPSIDE DOWN'],
      array['poignets-0','poignets-1'], '[]'::jsonb, array['Smarter Harder','Noir Upside Down'], null)
  ) as t(slug, name, cat, price, srt, st, descr, imgs, colors, sizes, kids)
  loop
    insert into shop_products (slug, name, category, price_cents, sort, status, description, images, colors)
    values (r.slug, r.name, r.cat, r.price, r.srt, r.st, r.descr,
            (select array_agg(base || x || '.jpg') from unnest(r.imgs) x),
            coalesce((select jsonb_agg(jsonb_build_object('name', e->>'name', 'image', base || (e->>'image') || '.jpg'))
                      from jsonb_array_elements(r.colors) e), '[]'::jsonb))
    returning id into pid;
    cols := coalesce((select array_agg(e->>'name') from jsonb_array_elements(r.colors) e), array['']);
    i := 0;
    foreach col in array cols loop
      foreach s in array r.sizes loop
        i := i + 1;
        insert into shop_variants (product_id, color, size, size_group, sort)
        values (pid, col, s, case when r.slug = 'poignets' then 'modele' else 'adulte' end, i);
      end loop;
      if r.kids is not null then
        foreach s in array r.kids loop
          i := i + 1;
          insert into shop_variants (product_id, color, size, size_group, sort) values (pid, col, s, 'enfant', i);
        end loop;
      end if;
    end loop;
  end loop;
end $$;
