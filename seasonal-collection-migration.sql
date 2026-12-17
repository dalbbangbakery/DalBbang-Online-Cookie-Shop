-- DalBbang Seasonal Collection: Frosty Choco
-- Safe to run after the existing DalBbang checkout migrations.
begin;

insert into public.products (id, name, unit_price, active)
values ('frosty-choco', 'Frosty Choco', 20000, true)
on conflict (id) do update
set name = excluded.name, unit_price = excluded.unit_price, active = true;

-- Voucher minimum spend uses the full subtotal, but discount is calculated
-- only against non-seasonal items. Seasonal IDs are explicitly excluded.
do $$
declare
  r record;
  v_def text;
  v_new text;
  v_old text := $old$
  select sum(p.unit_price*(x->>'quantity')::integer)::integer into v_subtotal
    from jsonb_array_elements(p_items) x join public.products p on p.id=x->>'id' and p.active=true;
$old$;
  v_replacement text := $new$
  select sum(p.unit_price*(x->>'quantity')::integer)::integer into v_subtotal
    from jsonb_array_elements(p_items) x join public.products p on p.id=x->>'id' and p.active=true;
  select coalesce(sum(p.unit_price*(x->>'quantity')::integer),0)::integer into v_eligible_subtotal
    from jsonb_array_elements(p_items) x join public.products p on p.id=x->>'id' and p.active=true
    where p.id <> 'frosty-choco';
$new$;
begin
  for r in
    select p.oid::regprocedure as signature, p.oid
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='create_order_with_promo'
      and pg_get_function_identity_arguments(p.oid) like 'p_customer_name text%'
  loop
    v_def := pg_get_functiondef(r.oid);
    if position('v_eligible_subtotal' in v_def) > 0 then continue; end if;
    v_new := replace(v_def,
      '  v_subtotal integer;',
      E'  v_subtotal integer;\n  v_eligible_subtotal integer := 0;');
    v_new := replace(v_new, v_old, v_replacement);
    v_new := replace(v_new,
      'if v_p.discount_type=''percent'' then v_discount := floor(v_subtotal * v_p.discount_value / 100.0)::integer;',
      'if v_p.discount_type=''percent'' then v_discount := floor(v_eligible_subtotal * v_p.discount_value / 100.0)::integer;');
    v_new := replace(v_new,
      'else v_discount := v_p.discount_value; end if;',
      'else v_discount := least(v_eligible_subtotal, v_p.discount_value); end if;');
    v_new := replace(v_new,
      'v_discount := least(v_subtotal,greatest(0,v_discount));',
      'v_discount := least(v_eligible_subtotal,greatest(0,v_discount));');
    if v_new = v_def or position('v_eligible_subtotal' in v_new)=0 then
      raise exception 'Could not safely patch checkout RPC %. No changes applied.', r.signature;
    end if;
    execute v_new;
  end loop;
end $$;

commit;
