-- =====================================================================
-- GScom — Consulta del padrón de ARCA (razón social, domicilio y condición frente al IVA por CUIT)
-- El ticket de acceso de ARCA es por servicio: el de facturar (wsfe) no sirve para consultar
-- el padrón (ws_sr_constancia_inscripcion). Por eso arca_tokens pasa a guardar uno por
-- emisor, entorno Y servicio. Los tickets que ya existen quedan como de "wsfe".
-- Correr ANTES de publicar la nueva versión de la función "arca".
-- =====================================================================
alter table arca_tokens add column if not exists servicio text not null default 'wsfe';
alter table arca_tokens drop constraint if exists arca_tokens_pkey;
alter table arca_tokens add primary key (emisor_id, entorno, servicio);
notify pgrst, 'reload schema';
