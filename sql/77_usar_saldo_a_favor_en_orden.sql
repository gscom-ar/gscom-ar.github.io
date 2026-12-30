-- =====================================================================
-- GScom — 77: usar un saldo a favor como anticipo de una orden sin entregar
-- Un pago a cuenta que el cliente dejó antes de cargar la reparación o el equipo nuevo se puede vincular a la
-- orden, todo o una parte. No se crea un cobro nuevo: el pago que ya existe pasa a ser de la orden (si se usa
-- una parte, se divide en dos). La caja no se toca: la plata ya había entrado.
-- · favor_de: de qué pago salió (él mismo, si se usó entero). Null = anticipo común.
-- · favor_concepto: el concepto que tenía, para devolvérselo si se deshace.
-- Al ejecutarlo no cambia ningún movimiento: solo agrega las dos columnas y crea las funciones.
-- =====================================================================
alter table cc_movimientos add column if not exists favor_de bigint;
alter table cc_movimientos add column if not exists favor_concepto text;

-- p_partes: [{"pago_id": 12, "monto_actual": 30000, "usar": 10000}, ...]
-- monto_actual es lo que valía el pago al armar el pedido: si cambió (otro usuario, o un reintento), no se aplica dos veces.
create or replace function usar_saldo_favor_en_orden(p_orden_id bigint, p_partes jsonb) returns void
language plpgsql set search_path = public as $$
declare o ordenes_servicio; m cc_movimientos; x record; v_usar numeric; v_total numeric := 0; v_libre numeric; v_concepto text;
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  select * into o from ordenes_servicio where id = p_orden_id for update;
  if not found then raise exception 'Orden no encontrada'; end if;
  if o.estado = 'entregado' then raise exception 'La orden ya fue entregada'; end if;
  perform 1 from clientes where id = o.cliente_id for update;   -- de a uno por cliente

  -- Lo que tiene a favor sin vincular: su saldo, sin contar los anticipos de otras órdenes o encargos ni lo cargado "sin aplicar a la deuda"
  select -(select coalesce(sum(c.monto), 0) from cc_movimientos c where c.cliente_id = o.cliente_id)
    + (select coalesce(sum(least(g.neto, 0)), 0) from (
         select sum(c.monto) as neto from cc_movimientos c
          where c.cliente_id = o.cliente_id and c.orden_id is not null and not (c.tipo = 'pago' and c.anulado) group by c.orden_id) g)
    + (select coalesce(sum(least(g.neto, 0)), 0) from (
         select sum(c.monto) as neto from cc_movimientos c join encargos e on e.id = c.encargo_id
          where c.cliente_id = o.cliente_id and c.orden_id is null and not (c.tipo = 'pago' and c.anulado)
          group by c.encargo_id, e.estado
         having not (e.estado in ('entregado', 'cancelado') and coalesce(sum(c.monto) filter (where c.tipo <> 'pago'), 0) <= 0.009)) g)
    + (select coalesce(sum(c.monto), 0) from cc_movimientos c where c.cliente_id = o.cliente_id and c.tipo = 'ajuste' and c.manual and not c.imputa_deuda)
    into v_libre;

  v_concepto := 'Anticipo orden #' || o.numero || ' (saldo a favor)';
  for x in select (y->>'pago_id')::bigint as pago_id, (y->>'monto_actual')::numeric as monto_actual, round((y->>'usar')::numeric, 2) as usar
             from jsonb_array_elements(coalesce(p_partes, '[]'::jsonb)) y order by 1 loop
    v_usar := x.usar;
    if coalesce(v_usar, 0) <= 0 then raise exception 'El monto a usar tiene que ser mayor a cero'; end if;
    select * into m from cc_movimientos where id = x.pago_id for update;
    if not found or m.cliente_id <> o.cliente_id or m.tipo <> 'pago' or m.anulado or m.orden_id is not null
       or x.monto_actual is null or abs(-m.monto - x.monto_actual) > 0.009 then
      raise exception 'El saldo a favor cambió mientras tanto: recargá la página y fijate cuánto queda';
    end if;
    if v_usar > -m.monto - (select coalesce(sum(i.monto), 0) from cc_imputaciones i where i.pago_id = m.id) + 0.009 then
      raise exception 'Ese pago ya está aplicado a otra compra: no queda tanto para usar';
    end if;
    v_total := v_total + v_usar;
    if v_usar >= -m.monto - 0.009 then
      update cc_movimientos set orden_id = o.id, encargo_id = null, favor_de = m.id, favor_concepto = m.concepto, concepto = v_concepto where id = m.id;
    else
      update cc_movimientos set monto = m.monto + v_usar where id = m.id;
      insert into cc_movimientos (cliente_id, fecha, tipo, monto, concepto, forma_pago, orden_id, usuario_id, favor_de, favor_concepto)
      values (m.cliente_id, m.fecha, 'pago', -v_usar, v_concepto, m.forma_pago, o.id, m.usuario_id, m.id, m.concepto);
    end if;
  end loop;
  if v_total <= 0 then raise exception 'Elegí cuánto usar'; end if;
  if v_total > v_libre + 0.009 then raise exception 'El cliente no tiene tanto saldo a favor sin usar: recargá la página y fijate cuánto queda'; end if;
end $$;

-- Deshacer: vuelve a quedar como saldo a favor del cliente (la caja tampoco se toca)
create or replace function devolver_a_saldo_favor(p_cc_id bigint) returns void
language plpgsql set search_path = public as $$
declare m cc_movimientos; v_estado text; v_unido bigint;
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  select o.estado into v_estado from ordenes_servicio o where o.id = (select orden_id from cc_movimientos where id = p_cc_id) for update;
  if v_estado = 'entregado' then raise exception 'Esa orden ya fue entregada: anulá la entrega primero'; end if;
  select * into m from cc_movimientos where id = p_cc_id for update;
  if not found or m.favor_de is null or m.orden_id is null or m.anulado then raise exception 'Este pago no salió de un saldo a favor'; end if;
  if m.favor_de <> m.id then
    -- era una parte: se vuelve a unir al pago original, si sigue libre
    update cc_movimientos set monto = monto + m.monto
     where id = m.favor_de and cliente_id = m.cliente_id and tipo = 'pago' and not anulado and orden_id is null returning id into v_unido;
    if v_unido is not null then delete from cc_movimientos where id = m.id; return; end if;
  end if;
  update cc_movimientos set orden_id = null, concepto = coalesce(m.favor_concepto, 'Pago a cuenta'), favor_de = null, favor_concepto = null where id = m.id;
end $$;

revoke execute on function usar_saldo_favor_en_orden(bigint, jsonb) from public, anon;
revoke execute on function devolver_a_saldo_favor(bigint) from public, anon;
grant  execute on function usar_saldo_favor_en_orden(bigint, jsonb) to authenticated;
grant  execute on function devolver_a_saldo_favor(bigint) to authenticated;
notify pgrst, 'reload schema';
