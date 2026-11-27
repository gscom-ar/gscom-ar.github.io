-- =====================================================================
-- GScom — Factura con el mismo formato y datos que la de ARCA
-- · arca_emisores.ingresos_brutos: el N° de Ingresos Brutos del emisor (va en el encabezado).
-- · comprobantes_arca.receptor_domicilio y condicion_venta: el domicilio del cliente y la
--   condición de venta (Contado, Cuenta Corriente, etc.) quedan guardados con cada factura
--   al emitirla, así la factura se reimprime siempre igual aunque después cambie la ficha del cliente.
-- Correr ANTES de publicar la nueva versión de la función "arca".
-- =====================================================================
alter table arca_emisores     add column if not exists ingresos_brutos    text not null default '';
alter table comprobantes_arca add column if not exists receptor_domicilio text not null default '';
alter table comprobantes_arca add column if not exists condicion_venta    text not null default '';
notify pgrst, 'reload schema';
