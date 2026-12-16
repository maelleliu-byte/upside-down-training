-- Boutique : agencement de la page /shop (Admin → Boutique → Vitrine)
-- Une seule ligne (id = 1) : ordre des sections, sections masquées, textes, photos et cadrage.
-- Lecture publique (la page du site la lit avec la clé anon) ; écriture réservée aux admins boutique.
create table if not exists public.shop_vitrine (
  id int primary key default 1 check (id = 1),
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);

alter table public.shop_vitrine enable row level security;

drop policy if exists shop_vitrine_read on public.shop_vitrine;
create policy shop_vitrine_read on public.shop_vitrine for select using (true);

drop policy if exists shop_vitrine_admin on public.shop_vitrine;
create policy shop_vitrine_admin on public.shop_vitrine for all to authenticated
  using (public.shop_is_admin()) with check (public.shop_is_admin());

revoke insert, update, delete, truncate on public.shop_vitrine from anon;
grant select on public.shop_vitrine to anon, authenticated;
grant insert, update on public.shop_vitrine to authenticated;

-- Contenu de départ : celui de la page au moment de la création de la vitrine
insert into public.shop_vitrine (id, config) values (1, '{
  "order": ["hero", "collection", "winter", "info", "pro"],
  "hidden": [],
  "hero": {
    "title": "Shop",
    "text": "T-shirts, collection hiver et accessoires de gym. Pensés et portés à la salle, à Besançon.",
    "button": "Voir la collection",
    "bw": true,
    "photos": [
      {"u": "https://upsidedown-training.fr/img/shop/spicy-4.jpg", "y": 30},
      {"u": "https://upsidedown-training.fr/img/shop/hoodie-0.jpg", "y": 30}
    ]
  },
  "collection": {"title": "Collection"},
  "winter": {
    "label": "Collection hiver · bientôt en stock",
    "title": "Legging, brassière, hoodie, short",
    "text": "Des pièces stretch pensées pour les WODs : squat proof, coupe deep squat, coloris violet, bleu et marron. Les précommandes sont terminées : les pièces arrivent bientôt en stock.",
    "button": "Voir la collection hiver",
    "photos": [
      {"u": "https://upsidedown-training.fr/img/shop/legging-1.jpg", "y": 50},
      {"u": "https://upsidedown-training.fr/img/shop/brassiere-0.jpg", "y": 50},
      {"u": "https://upsidedown-training.fr/img/shop/short-0.jpg", "y": 50}
    ]
  },
  "info": {"lines": [
    "Retrait gratuit chez CrossFit Sandglass, Corcelles-Ferrières",
    "Livraison 6 €, offerte dès 100 € d''achat",
    "Paiement sécurisé par SumUp",
    "Retour possible sous 14 jours · conditions de vente"
  ]},
  "pro": {
    "label": "Professionnels",
    "title": "Vos textiles à votre logo",
    "text": "Box, clubs, associations, entreprises : t-shirts, sweats, leggings, shorts, chaussettes et poignets, en flocage, sérigraphie ou broderie.",
    "link": "Voir le catalogue pro et demander un devis",
    "photos": [
      {"u": "https://upsidedown-training.fr/img/shop/vert-sapin-0.jpg", "y": 50},
      {"u": "https://upsidedown-training.fr/img/shop/dwyl-0.jpg", "y": 50},
      {"u": "https://upsidedown-training.fr/img/shop/poignets-0.jpg", "y": 50}
    ]
  }
}'::jsonb)
on conflict (id) do nothing;
