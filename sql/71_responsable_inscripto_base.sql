-- =====================================================================
-- GScom — Base para facturar como RESPONSABLE INSCRIPTO (Factura A y B, con IVA discriminado)
-- Solo agrega columnas con valores por defecto: si el negocio factura como Monotributo no cambia nada.
-- · negocio.iva_discriminado: "este negocio es Responsable Inscripto". Apagado por defecto. Prende el IVA por
--   producto y hace que los reportes se calculen sin IVA.
-- · productos.iva_condicion / iva_alicuota: cómo tributa cada producto o servicio. Los precios de venta siguen
--   siendo FINALES (con IVA incluido); el neto y el IVA se calculan desde ahí.
-- Es seguro correrlo más de una vez.
-- =====================================================================

alter table negocio add column if not exists iva_discriminado boolean not null default false;

alter table productos add column if not exists iva_condicion text not null default 'gravado';
alter table productos add column if not exists iva_alicuota  numeric(4,1) not null default 21;
alter table productos drop constraint if exists productos_iva_condicion_check;
alter table productos add constraint productos_iva_condicion_check check (iva_condicion in ('gravado', 'exento', 'no_gravado'));
alter table productos drop constraint if exists productos_iva_alicuota_check;
alter table productos add constraint productos_iva_alicuota_check check (iva_alicuota in (0, 2.5, 5, 10.5, 21, 27));

notify pgrst, 'reload schema';
