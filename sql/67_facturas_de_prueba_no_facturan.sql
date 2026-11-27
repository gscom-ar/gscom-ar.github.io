-- =====================================================================
-- GScom — Las facturas de PRUEBA de ARCA (homologación) no facturan nada
-- Hasta ahora, al emitir una factura en el entorno de pruebas, la venta / service / cobro
-- quedaba marcado como facturado con ese número de prueba (que no tiene validez fiscal).
-- La función "arca" ya no lo hace; esto devuelve a "pendiente de facturar" lo que
-- hayan marcado las facturas de prueba emitidas antes del cambio.
-- Solo toca lo que todavía tiene el número de la factura de prueba (si después se
-- facturó de verdad, no se cambia). Las facturas de prueba quedan registradas igual.
-- Al final muestra cuántos se devolvieron a pendiente.
-- =====================================================================
with prueba as (
  select i.origen, i.origen_id,
         lpad(c.pto_venta::text, 4, '0') || '-' || lpad(c.numero::text, 8, '0') as nro
    from comprobante_items i
    join comprobantes_arca c on c.id = i.comprobante_id
   where c.entorno = 'homologacion' and c.estado = 'emitido' and c.numero is not null
),
v as (
  update ventas t set facturacion = 'pendiente', factura_nro = '', factura_fecha = null
    from prueba p where p.origen = 'venta' and t.id = p.origen_id and t.facturacion = 'emitida' and t.factura_nro = p.nro
  returning t.id
),
s as (
  update ordenes_servicio t set facturacion = 'pendiente', factura_nro = '', factura_fecha = null
    from prueba p where p.origen = 'service' and t.id = p.origen_id and t.facturacion = 'emitida' and t.factura_nro = p.nro
  returning t.id
),
k as (
  update cc_movimientos t set facturacion = 'pendiente', factura_nro = '', factura_fecha = null
    from prueba p where p.origen = 'cobro' and t.id = p.origen_id and t.facturacion = 'emitida' and t.factura_nro = p.nro
  returning t.id
)
select (select count(*) from v) as ventas, (select count(*) from s) as services, (select count(*) from k) as cobros;
