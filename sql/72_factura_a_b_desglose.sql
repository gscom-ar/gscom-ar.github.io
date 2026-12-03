-- =====================================================================
-- GScom — Factura A y B (Responsable Inscripto): desglose del IVA en cada comprobante
-- Solo agrega columnas vacías: las Facturas C (Monotributo) no las usan y no cambian.
-- Requiere haber corrido el 66 y el 71.
-- · imp_neto / imp_no_gravado / imp_exento / imp_iva / imp_tributos: los importes del comprobante, tal cual se mandaron a ARCA
--   (imp_total = neto + no gravado + exento + IVA + tributos).
-- · iva: { modo: 'exacto' | 'fijo', porAlicuota: [{ id, pct, base, iva }] }  (el modo dice cómo se redondeó, para poder reimprimir igual)
-- Se usan para imprimir la factura y, más adelante, para el Libro IVA.
-- =====================================================================

alter table comprobantes_arca add column if not exists imp_neto        numeric(14,2);
alter table comprobantes_arca add column if not exists imp_no_gravado  numeric(14,2);
alter table comprobantes_arca add column if not exists imp_exento      numeric(14,2);
alter table comprobantes_arca add column if not exists imp_iva         numeric(14,2);
alter table comprobantes_arca add column if not exists imp_tributos    numeric(14,2);
alter table comprobantes_arca add column if not exists iva             jsonb;

notify pgrst, 'reload schema';
