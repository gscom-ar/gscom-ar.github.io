-- =====================================================================
-- GScom — Eliminar una orden de service cargada por error
-- Solo se puede si la orden no está entregada y nunca movió plata ni stock: sin anticipos, cobros,
-- entregas (aunque después se hayan anulado) ni facturas. Si los tiene, borrarla dejaría movimientos
-- de caja, del Fichero o de stock sin su origen, así que se avisa qué tiene.
-- Se borran con ella sus ítems, su historial de estados y sus presupuestos (en cascada).
-- El cliente y su equipo quedan. El número de la orden no se vuelve a usar.
-- Este script solo crea la función: no borra nada. Es seguro correrlo más de una vez.
-- =====================================================================
create or replace function eliminar_orden(p_id bigint) returns void
language plpgsql as $$
declare o ordenes_servicio; v_cobros int; v_caja int; v_stock int; v_fact int; v_tiene text[] := '{}';
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  select * into o from ordenes_servicio where id = p_id for update;
  if not found then raise exception 'La orden no existe'; end if;
  if o.estado = 'entregado' then
    raise exception 'La orden #% ya fue entregada: no se puede eliminar. Si la entrega fue un error, anulala.', o.numero;
  end if;

  select count(*) into v_cobros from cc_movimientos    where orden_id = p_id;
  select count(*) into v_caja   from caja_movimientos  where orden_id = p_id;
  select count(*) into v_stock  from stock_movimientos where orden_id = p_id;
  select count(*) into v_fact   from comprobante_items where origen = 'service' and origen_id = p_id;

  if v_cobros > 0 then v_tiene := v_tiene || (v_cobros || ' movimiento(s) en el Fichero'); end if;
  if v_caja   > 0 then v_tiene := v_tiene || (v_caja   || ' movimiento(s) de caja'); end if;
  if v_stock  > 0 then v_tiene := v_tiene || (v_stock  || ' movimiento(s) de stock'); end if;
  if v_fact   > 0 then v_tiene := v_tiene || (v_fact   || ' factura(s) de ARCA'); end if;
  if array_length(v_tiene, 1) > 0 then
    raise exception 'No se puede eliminar la orden #%: tiene %. Esos movimientos quedan registrados aunque se hayan anulado, y no pueden quedar sin su orden.',
      o.numero, array_to_string(v_tiene, ', ');
  end if;

  delete from ordenes_servicio where id = p_id;
end $$;

revoke execute on function eliminar_orden(bigint) from public, anon;
grant  execute on function eliminar_orden(bigint) to authenticated;

notify pgrst, 'reload schema';
