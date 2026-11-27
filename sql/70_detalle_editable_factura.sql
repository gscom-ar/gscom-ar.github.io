-- =====================================================================
-- GScom — Detalle de la factura editable al emitir
-- Al emitir en ARCA se ve el detalle de cada venta / service (sus productos o trabajos) y se
-- puede cambiar el texto de cada línea. Ese detalle queda guardado con la factura
-- (comprobante_items.detalle: [{desc, cant, precio, sub}, …]) y es el que sale impreso.
-- ARCA no recibe el detalle: solo el total, que no cambia.
-- Correr ANTES de publicar la nueva versión de la función "arca".
-- =====================================================================
alter table comprobante_items add column if not exists detalle jsonb;
notify pgrst, 'reload schema';
