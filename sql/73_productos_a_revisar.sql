-- =====================================================================
-- GScom — Productos creados al vuelo desde Vender
-- · productos.a_revisar: el producto se cargó con datos mínimos (nombre y precio) mientras
--   se vendía; queda marcado para completarlo después desde Productos ("A revisar").
-- · agregar_codigo_extra(): suma un código de barras a un producto que ya existe, SIN
--   cambiar su código principal (para cuando el mismo producto viene con otro código).
--   Controla que ningún otro producto tenga ese código, ni como principal ni como extra.
-- =====================================================================

alter table productos add column if not exists a_revisar boolean not null default false;

create or replace function agregar_codigo_extra(p_producto_id bigint, p_codigo text) returns void
language plpgsql as $$
declare v text := btrim(coalesce(p_codigo, '')); p productos; otro text;
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  if v !~ '^[0-9A-Za-z.\-]{4,40}$' then raise exception 'El código "%" no es válido', v; end if;
  select * into p from productos where id = p_producto_id for update;
  if not found then raise exception 'El producto no existe'; end if;
  if lower(coalesce(p.codigo_barras, '')) = lower(v) or lower(v) = any (select lower(x) from unnest(p.codigos_extra) x) then return; end if;
  select nombre into otro from productos
   where id <> p_producto_id and (lower(codigo_barras) = lower(v) or lower(v) = any (select lower(x) from unnest(codigos_extra) x))
   limit 1;
  if otro is not null then raise exception 'Ese código ya lo tiene otro producto: %', otro; end if;
  update productos set codigos_extra = array_append(codigos_extra, v) where id = p_producto_id;
end $$;

revoke execute on function agregar_codigo_extra(bigint, text) from public, anon;
grant  execute on function agregar_codigo_extra(bigint, text) to authenticated;
