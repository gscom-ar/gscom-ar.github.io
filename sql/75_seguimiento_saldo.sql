-- =====================================================================
-- GScom — 75: saldo que ve el cliente en la página de seguimiento
-- Antes se calculaba solo con el campo "Presupuesto": si estaba vacío y el precio estaba en el
-- Detalle final, decía "No tenés saldo pendiente" aunque faltara cobrar. Ahora, sin entregar:
-- · equipo nuevo, u orden "Listo para retirar": Detalle final (si está vacío, el presupuesto);
-- · reparación en curso: el presupuesto (si no hay, el Detalle final), porque el detalle puede estar a medio cargar;
-- · sin reparación: solo el Detalle final (el presupuesto ya no corre);
-- · si todavía no hay ningún precio cargado devuelve null: la página no dice nada del saldo.
-- Entregadas: igual que antes. No modifica datos.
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
                               when o.estado = 'entregado' and coalesce(o.forma_pago_entrega,'') <> 'Cuenta corriente' then 0
                               when o.estado = 'entregado' then greatest(coalesce(o.total_cobrado, o.presupuesto, 0) - a.pagado, 0)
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
