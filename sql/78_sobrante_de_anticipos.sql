-- =====================================================================
-- GScom — 78: cuando el anticipo es mayor que el total, la diferencia queda a favor del cliente
-- Antes, al entregar un service (o un encargo por Vender) se descontaba el anticipo entero aunque el total
-- fuera menor, y la diferencia desaparecía de la cuenta. Ahora ese sobrante pasa a ser saldo a favor libre:
-- se separa del pago original, sin mover la caja (la plata ya había entrado).
-- Crear estas funciones no modifica ningún movimiento. Al final hay una consulta (solo lectura) que muestra
-- las entregas anteriores donde pudo pasar.
-- =====================================================================

-- Separa p_sobra de los anticipos de una orden o de un encargo (del pago más nuevo al más viejo) y lo deja sin vincular
create or replace function liberar_sobrante_anticipo(p_orden_id bigint, p_encargo_id bigint, p_sobra numeric, p_concepto text) returns void
language plpgsql set search_path = public as $$
declare a cc_movimientos; v_resto numeric := round(p_sobra, 2);
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  for a in select * from cc_movimientos
            where tipo = 'pago' and not anulado
              and ((p_orden_id is not null and orden_id = p_orden_id) or (p_encargo_id is not null and encargo_id = p_encargo_id))
            order by fecha desc, id desc for update loop
    exit when v_resto <= 0;
    if -a.monto <= v_resto then
      update cc_movimientos set orden_id = null, encargo_id = null, concepto = p_concepto, favor_de = null, favor_concepto = null where id = a.id;
      v_resto := v_resto + a.monto;
    else
      update cc_movimientos set monto = a.monto + v_resto where id = a.id;
      insert into cc_movimientos (cliente_id, fecha, tipo, monto, concepto, forma_pago, usuario_id)
      values (a.cliente_id, a.fecha, 'pago', -v_resto, p_concepto, a.forma_pago, a.usuario_id);
      v_resto := 0;
    end if;
  end loop;
end $$;

-- Entrega de service (la del SQL 58, con el sobrante)
create or replace function entregar_orden(p_orden_id bigint, p_total numeric, p_forma_pago text, p_comentario text default '',
                                          p_nota_interna text default '', p_pagado numeric default null, p_pagos jsonb default null)
returns void language plpgsql as $$
declare o ordenes_servicio; v_anticipos numeric; v_restante numeric; v_pagado numeric; v_pagos jsonb; v_recargo numeric := 0; p record;
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  select * into o from ordenes_servicio where id = p_orden_id for update;
  if o.estado = 'entregado' then raise exception 'La orden ya fue entregada'; end if;
  if p_pagado is not null and p_pagado < 0 then raise exception 'El monto pagado no puede ser negativo'; end if;

  select coalesce(-sum(monto), 0) into v_anticipos from cc_movimientos
   where orden_id = p_orden_id and tipo = 'pago' and not anulado;
  -- Dejó más que el total: la diferencia sigue siendo del cliente (saldo a favor libre)
  if v_anticipos > round(coalesce(p_total, 0), 2) then
    perform liberar_sobrante_anticipo(p_orden_id, null, v_anticipos - round(coalesce(p_total, 0), 2), 'Sobrante del anticipo de la orden #' || o.numero);
    v_anticipos := round(coalesce(p_total, 0), 2);
  end if;
  v_restante := greatest(coalesce(p_total, 0) - v_anticipos, 0);

  -- Pago combinado (o un solo medio con recargo): varias partes que van a caja; lo que falta queda en cuenta corriente
  if p_pagos is not null and jsonb_typeof(p_pagos) = 'array' and jsonb_array_length(p_pagos) > 0 then
    if exists (select 1 from jsonb_array_elements(p_pagos) x
                where coalesce(x->>'forma_pago', '') in ('', 'Cuenta corriente') or coalesce((x->>'monto')::numeric, 0) <= 0) then
      raise exception 'Cada medio de pago tiene que tener su forma (no cuenta corriente) y un monto mayor a 0';
    end if;
    if exists (select 1 from jsonb_array_elements(p_pagos) x
                where coalesce((x->>'recargo')::numeric, 0) < 0 or coalesce((x->>'recargo')::numeric, 0) >= (x->>'monto')::numeric
                   or (coalesce((x->>'recargo')::numeric, 0) > 0 and x->>'forma_pago' not in ('Débito', 'Crédito', 'Mercado Pago'))) then
      raise exception 'El recargo no es válido (solo va con débito, crédito o Mercado Pago)';
    end if;
    v_recargo := recargo_de_pagos(p_pagos);
    select jsonb_agg(parte_de_pago(x)), sum(round((x->>'monto')::numeric, 2)) - v_recargo
      into v_pagos, v_pagado from jsonb_array_elements(p_pagos) x;
    if v_pagado > v_restante + 0.01 then
      raise exception 'Los medios de pago suman % (sin recargo) y el saldo a cobrar es %', v_pagado, v_restante;
    end if;
    v_pagado := least(v_pagado, v_restante);
    if jsonb_array_length(v_pagos) = 1 then
      p_forma_pago := v_pagos->0->>'forma_pago';
      if v_recargo = 0 then v_pagos := null; end if;
    else p_forma_pago := (select string_agg(x->>'forma_pago', ' + ') from jsonb_array_elements(v_pagos) x); end if;
  else
    v_pagado := case when p_forma_pago = 'Cuenta corriente' then 0 else least(coalesce(p_pagado, v_restante), v_restante) end;
  end if;

  insert into stock_movimientos (producto_id, cantidad, tipo, orden_id, nota)
  select producto_id, -cantidad, 'service', p_orden_id, 'Orden #' || o.numero
    from orden_items where orden_id = p_orden_id and producto_id is not null;

  -- Cancela contablemente los anticipos ya cobrados (quedan "aplicados" a esta orden)
  if v_anticipos > 0 then
    insert into cc_movimientos (cliente_id, tipo, monto, concepto, orden_id)
    values (o.cliente_id, 'cargo', v_anticipos, 'Service orden #' || o.numero || ' (aplica anticipo)', p_orden_id);
  end if;
  -- Lo que paga ahora entra a caja (una entrada por cada medio de pago, con su recargo)
  if v_pagos is not null then
    for p in select x->>'forma_pago' as forma, (x->>'monto')::numeric as monto from jsonb_array_elements(v_pagos) x loop
      insert into caja_movimientos (tipo, concepto, monto, forma_pago, orden_id)
      values ('ingreso', 'Service orden #' || o.numero, p.monto, p.forma, p_orden_id);
    end loop;
  elsif v_pagado > 0 then
    insert into caja_movimientos (tipo, concepto, monto, forma_pago, orden_id)
    values ('ingreso', 'Service orden #' || o.numero, v_pagado, p_forma_pago, p_orden_id);
  end if;
  -- Lo que no paga queda como deuda en su cuenta corriente
  if v_restante - v_pagado > 0 then
    insert into cc_movimientos (cliente_id, tipo, monto, concepto, orden_id)
    values (o.cliente_id, 'cargo', v_restante - v_pagado,
            'Service orden #' || o.numero || case when v_pagado > 0 then ' (saldo)' else '' end, p_orden_id);
  end if;

  -- total_cobrado y pagado_entrega incluyen el recargo (así la anulación revierte lo mismo que entró)
  update ordenes_servicio set total_cobrado = p_total + v_recargo, recargo_entrega = v_recargo,
    forma_pago_entrega = coalesce(p_forma_pago, ''), pagado_entrega = v_pagado + v_recargo, pagos_entrega = v_pagos,
    notas_internas = case when nullif(p_nota_interna, '') is null then notas_internas
      else coalesce(nullif(notas_internas, '') || E'\n', '') || p_nota_interna end
   where id = p_orden_id;
  perform cambiar_estado_orden(p_orden_id, 'entregado', p_comentario);
end $$;

-- Encargo entregado con una venta: se aplica como mucho lo que la venta descontó
create or replace function aplicar_anticipo_encargo(p_encargo_id bigint, p_venta_id bigint) returns numeric
language plpgsql set search_path = public as $$
declare enc encargos; v_anticipos numeric; v_descuento numeric; v_etiqueta text;
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  select * into enc from encargos where id = p_encargo_id;
  if not found then return 0; end if;
  v_etiqueta := (case when enc.tipo = 'reserva' then 'Reserva N° ' else 'Encargo N° ' end) || enc.numero;
  select coalesce(-sum(monto), 0) into v_anticipos from cc_movimientos
   where encargo_id = p_encargo_id and tipo = 'pago' and not anulado;
  -- lo que queda del descuento de la venta, después de los otros encargos que entregó
  select greatest(coalesce(v.descuento, 0) - coalesce((select sum(c.monto) from cc_movimientos c
            where c.venta_id = v.id and c.encargo_id is not null and c.tipo <> 'pago'), 0), 0)
    into v_descuento from ventas v where v.id = p_venta_id;
  if v_anticipos > coalesce(v_descuento, v_anticipos) then
    perform liberar_sobrante_anticipo(null, p_encargo_id, v_anticipos - v_descuento, 'Sobrante del anticipo de ' || v_etiqueta);
    v_anticipos := v_descuento;
  end if;
  if v_anticipos > 0 then
    insert into cc_movimientos (cliente_id, tipo, monto, concepto, encargo_id, venta_id)
    values (enc.cliente_id, 'cargo', v_anticipos, v_etiqueta || ' (aplica anticipo)', p_encargo_id, p_venta_id);
  end if;
  return v_anticipos;
end $$;

revoke execute on function liberar_sobrante_anticipo(bigint, bigint, numeric, text) from public, anon;
grant  execute on function liberar_sobrante_anticipo(bigint, bigint, numeric, text) to authenticated;
revoke execute on function entregar_orden(bigint, numeric, text, text, text, numeric, jsonb) from public, anon;
grant  execute on function entregar_orden(bigint, numeric, text, text, text, numeric, jsonb) to authenticated;
revoke execute on function aplicar_anticipo_encargo(bigint, bigint) from public, anon;
grant  execute on function aplicar_anticipo_encargo(bigint, bigint) to authenticated;
notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- CONSULTA (solo lectura): entregas anteriores donde el anticipo superó lo que se cobró.
-- Si no devuelve filas, no pasó nunca. "diferencia" es lo que dejó de figurar a favor del cliente;
-- puede que en su momento se le haya devuelto en mano: revisar caso por caso.
-- ---------------------------------------------------------------------
select * from (
  select 'Service' as tipo, o.numero, c.nombre as cliente, o.fecha_entrega::date as fecha,
         coalesce(o.total_cobrado, 0) - coalesce(o.recargo_entrega, 0) as total, m.anticipos,
         round(m.anticipos - (coalesce(o.total_cobrado, 0) - coalesce(o.recargo_entrega, 0)) + m.neto, 2) as diferencia,
         (select sum(x.monto) from cc_movimientos x where x.cliente_id = c.id) as saldo_hoy
    from ordenes_servicio o join clientes c on c.id = o.cliente_id
    cross join lateral (select coalesce(-sum(x.monto) filter (where x.tipo = 'pago'), 0) as anticipos, coalesce(sum(x.monto), 0) as neto
                          from cc_movimientos x where x.orden_id = o.id and not (x.tipo = 'pago' and x.anulado)) m
   where o.estado = 'entregado' and m.anticipos > coalesce(o.total_cobrado, 0) - coalesce(o.recargo_entrega, 0) + 0.009
  union all
  select 'Encargo (venta)', v.numero, c.nombre, v.fecha::date, v.total, a.aplicado, round(a.aplicado - v.descuento, 2),
         (select sum(x.monto) from cc_movimientos x where x.cliente_id = c.id)
    from ventas v
    cross join lateral (select coalesce(sum(x.monto), 0) as aplicado, min(x.cliente_id) as cliente_id from cc_movimientos x
                         where x.venta_id = v.id and x.encargo_id is not null and x.tipo <> 'pago') a
    join clientes c on c.id = a.cliente_id
   where a.aplicado > coalesce(v.descuento, 0) + 0.009
) t where diferencia > 0.009 order by fecha desc;
