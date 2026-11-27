-- =====================================================================
-- GScom — Facturación electrónica con ARCA (ex AFIP): base de la conexión
-- Esta parte solo guarda los datos del emisor y las credenciales para hablar con ARCA.
-- La emisión de comprobantes (CAE) viene después y usa las tablas de más abajo.
-- · negocio.arca_*: datos del emisor (no son secretos) y en qué entorno trabaja:
--     'homologacion' = pruebas de ARCA (no vale como factura) | 'produccion' = real
-- · arca_credenciales: clave privada y certificado de cada entorno. SECRETO: la tabla no tiene
--   ninguna política, así que solo la lee la función "arca" de Supabase (service role); ni la app ni
--   ningún usuario, ni siquiera administrador, puede consultarla desde el navegador.
-- · arca_tokens: ticket de acceso de ARCA (dura 12 horas; ARCA no deja pedir uno nuevo mientras
--   hay uno vigente, por eso se guarda y se reutiliza).
-- Correr una sola vez en el SQL Editor de Supabase.
-- =====================================================================

alter table negocio add column if not exists arca_cuit           text not null default '';
alter table negocio add column if not exists arca_razon_social   text not null default '';
alter table negocio add column if not exists arca_condicion      text not null default 'Monotributo';
alter table negocio add column if not exists arca_pto_venta      int;
alter table negocio add column if not exists arca_entorno        text not null default 'homologacion';
alter table negocio add column if not exists arca_inicio_actividades date;
alter table negocio add column if not exists arca_domicilio      text not null default '';
alter table negocio drop constraint if exists negocio_arca_entorno_check;
alter table negocio add constraint negocio_arca_entorno_check check (arca_entorno in ('homologacion', 'produccion'));
alter table negocio drop constraint if exists negocio_arca_condicion_check;
alter table negocio add constraint negocio_arca_condicion_check check (arca_condicion in ('Monotributo', 'Responsable Inscripto'));

create table if not exists arca_credenciales (
  entorno       text primary key check (entorno in ('homologacion', 'produccion')),
  clave_privada text not null,
  csr           text,
  certificado   text,
  creado        timestamptz not null default now(),
  actualizado   timestamptz not null default now()
);
create table if not exists arca_tokens (
  entorno   text primary key check (entorno in ('homologacion', 'produccion')),
  token     text not null,
  sign      text not null,
  vence     timestamptz not null
);

-- Sin políticas = nadie con sesión puede leerlas ni escribirlas. Solo la función (service role).
alter table arca_credenciales enable row level security;
alter table arca_tokens       enable row level security;
revoke all on arca_credenciales from anon, authenticated;
revoke all on arca_tokens       from anon, authenticated;

notify pgrst, 'reload schema';
