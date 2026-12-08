-- Le public (anon) ne fait que lire le catalogue : on retire les droits d'écriture hérités par défaut.
revoke insert, update, delete, truncate on public.shop_products, public.shop_variants from anon;
revoke all on sequence public.shop_order_seq from anon;
