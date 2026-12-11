-- 37: Food insights count dishes sold inside combos.
-- A combo line's revenue is shared across its dishes in proportion to their menu prices.
create or replace function public.get_menu_item_performance(p_restaurant_id uuid, p_days integer default 30)
returns table(item_id uuid, item_name text, category text, price numeric, total_quantity bigint, total_revenue numeric, order_count bigint, last7_quantity bigint)
language sql stable
set search_path to 'public'
as $function$
  with combo_totals as (
    select ci.combo_id, sum(m.price * ci.quantity) as total
    from menu_combo_items ci join menu_items m on m.id = ci.menu_item_id
    group by ci.combo_id
  ),
  lines as (
    select oi.menu_item_id as mid, oi.quantity::numeric as qty, oi.subtotal as rev, oi.order_id
    from order_items oi
    where oi.combo_id is null and oi.menu_item_id is not null
    union all
    select ci.menu_item_id, (oi.quantity * ci.quantity)::numeric,
           oi.subtotal * (m.price * ci.quantity) / nullif(ct.total, 0), oi.order_id
    from order_items oi
    join menu_combo_items ci on ci.combo_id = oi.combo_id
    join menu_items m on m.id = ci.menu_item_id
    join combo_totals ct on ct.combo_id = oi.combo_id
    where oi.combo_id is not null
  )
  select m.id, m.name, mc.name, m.price,
    coalesce(sum(l.qty) filter (where o.id is not null), 0)::bigint,
    coalesce(round(sum(l.rev) filter (where o.id is not null), 2), 0),
    count(distinct o.id)::bigint,
    coalesce(sum(l.qty) filter (where o.created_at >= now() - interval '7 days'), 0)::bigint
  from menu_items m
  left join menu_categories mc on mc.id = m.category_id
  left join lines l on l.mid = m.id
  left join orders o on o.id = l.order_id and o.status = 'completed' and o.created_at >= now() - make_interval(days => p_days)
  where m.restaurant_id = p_restaurant_id and m.is_available
  group by m.id, m.name, mc.name, m.price
  order by 5 desc, m.name
$function$;
