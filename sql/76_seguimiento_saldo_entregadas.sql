-- =====================================================================
-- GScom — 76: saldo de las órdenes entregadas en la página de seguimiento
-- Si al entregar pagó una parte y el resto quedó en cuenta corriente, el link podía decir "No tenés saldo
-- pendiente"; y si quedó todo en cuenta corriente, seguía mostrando la deuda aunque después la pagara.
-- Ahora, entregada: lo que la orden dejó en el Fichero menos los cobros aplicados a ella.
-- Si el cliente tiene plata sin asignar a un concepto, no se puede asegurar acá cuánto debe de esta orden
-- (eso lo reparte la app): devuelve null y la página no afirma ningún monto.
-- Sin entregar: igual que en el 75. No modifica datos.
-- =====================================================================
create or replace function seguimiento_orden(p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'numero',               o.numero,
    'tipo',                 o.tipo,
    'cliente',              coalesce(nullif(c.nombres, ''), split_part(c.nombre, ' ', 1)),
    'equipo',               btrim(coalesce(e.tipo,'') || ' ' || coalesce(e.marca,'') || ' ' || coalesce(e.modelo,'')),
    'falla',                o.falla_reportada,
    'estado',               o.estado,
    'fecha_ingreso',        o.fecha_ingreso,
    'fecha_estimada',       o.fecha_estimada,
    'fecha_entrega',        o.fecha_entrega,
    'presupuesto',          o.presupuesto,
    'presupuesto_aprobado', o.presupuesto_aprobado,
    'anticipo_pagado',      a.pagado,
    'saldo_pendiente',      case
                               when o.estado = 'entregado' and f.debe <= 0.009 then 0
                               when o.estado = 'entregado' and (f.suelto or f.saldo_cliente < f.debe - 0.009) then null
                               when o.estado = 'entregado' then f.debe
                               when p.precio is null then null
                               else greatest(p.precio - a.pagado, 0)
                             end,
    'historial',            (select coalesce(jsonb_agg(jsonb_build_object('estado', h.estado, 'comentario', h.comentario, 'fecha', h.created_at) order by h.created_at), '[]'::jsonb)
                               from orden_estados h where h.orden_id = o.id),
    'negocio',              (select jsonb_build_object('nombre', n.nombre, 'telefono', n.telefono, 'whatsapp', n.whatsapp, 'direccion', n.direccion, 'horario', n.horario) from negocio n where n.id = 1)
  )
  from ordenes_servicio o
  join clientes c on c.id = o.cliente_id
  left join equipos e on e.id = o.equipo_id
  cross join lateral (select coalesce(-sum(m.monto), 0) as pagado from cc_movimientos m where m.orden_id = o.id and m.tipo = 'pago' and not m.anulado) a
  -- Fichero: lo que queda de esta orden, si el cliente tiene cobros (o saldo a favor manual) sin asignar, y su saldo total
  cross join lateral (select
      (select coalesce(sum(m.monto), 0) from cc_movimientos m where m.orden_id = o.id and not (m.tipo = 'pago' and m.anulado))
        - (select coalesce(sum(i.monto), 0) from cc_imputaciones i join cc_movimientos m on m.id = i.pago_id
            where i.grupo = 'orden:' || o.id and m.cliente_id = o.cliente_id and not m.anulado) as debe,
      exists (select 1 from cc_movimientos m
               where m.cliente_id = o.cliente_id and not m.anulado and m.orden_id is null and m.encargo_id is null
                 and (m.tipo = 'pago' or (m.tipo = 'ajuste' and m.manual and m.monto < 0))
                 and -m.monto - (select coalesce(sum(i.monto), 0) from cc_imputaciones i where i.pago_id = m.id) > 0.009) as suelto,
      (select coalesce(sum(m.monto), 0) from cc_movimientos m where m.cliente_id = o.cliente_id) as saldo_cliente
  ) f
  cross join lateral (select nullif(round(sum(i.cantidad * i.precio_unitario), 2), 0) as total from orden_items i where i.orden_id = o.id) d
  cross join lateral (select case
                                when o.estado = 'sin_reparacion' then d.total
                                when o.tipo = 'armado' or o.estado = 'listo' then coalesce(d.total, o.presupuesto)
                                else coalesce(o.presupuesto, d.total)
                              end as precio) p
  where o.token = p_token;
$$;
revoke execute on function seguimiento_orden(uuid) from public;
grant  execute on function seguimiento_orden(uuid) to anon, authenticated;
notify pgrst, 'reload schema';
