-- =====================================================================
-- GScom — Facturación ARCA con VARIOS emisores (cada uno con su CUIT, certificado y punto de venta)
-- Antes había un solo emisor, guardado en negocio.arca_*. Ahora cada emisor es una fila de
-- arca_emisores, y la clave privada / el certificado / el ticket de acceso pasan a ser de cada emisor.
-- · Si ya habías cargado el CUIT en Ajustes, se migra solo como primer emisor (con su pedido de
--   certificado o certificado, si ya los habías generado).
-- · Los emisores no se borran: se dan de baja (activo = false) para que no aparezcan al elegir quién factura.
-- · El CUIT de un emisor no se puede cambiar después de generar su pedido de certificado (el certificado
--   lleva el CUIT adentro): para otro CUIT, se crea otro emisor.
-- Es seguro correrlo más de una vez. Requiere haber corrido el 64.
-- =====================================================================

create table if not exists arca_emisores (
  id                 bigint generated always as identity primary key,
  nombre             text not null,                       -- como se ve al elegir quién factura (ej: "Hugo")
  cuit               text not null unique check (cuit ~ '^[0-9]{11}$'),
  razon_social       text not null default '',
  domicilio          text not null default '',
  inicio_actividades date,
  pto_venta          int,
  entorno            text not null default 'homologacion' check (entorno in ('homologacion', 'produccion')),
  condicion          text not null default 'Monotributo' check (condicion in ('Monotributo', 'Responsable Inscripto')),
  activo             boolean not null default true,
  creado             timestamptz not null default now()
);
alter table arca_emisores enable row level security;
drop policy if exists arca_emisores_leer on arca_emisores;
drop policy if exists arca_emisores_crear on arca_emisores;
drop policy if exists arca_emisores_editar on arca_emisores;
create policy arca_emisores_leer   on arca_emisores for select to authenticated using (es_usuario_activo());
create policy arca_emisores_crear  on arca_emisores for insert to authenticated with check (es_usuario_activo());
create policy arca_emisores_editar on arca_emisores for update to authenticated using (es_usuario_activo()) with check (es_usuario_activo());
revoke all on arca_emisores from anon;
grant select, insert, update on arca_emisores to authenticated;

-- El emisor que ya estaba cargado en Ajustes pasa a ser el primero
insert into arca_emisores (nombre, cuit, razon_social, domicilio, inicio_actividades, pto_venta, entorno)
select coalesce(nullif(trim(n.arca_razon_social), ''), 'Principal'), regexp_replace(n.arca_cuit, '\D', '', 'g'), n.arca_razon_social,
       n.arca_domicilio, n.arca_inicio_actividades, n.arca_pto_venta, n.arca_entorno
  from negocio n
 where n.id = 1 and regexp_replace(n.arca_cuit, '\D', '', 'g') ~ '^[0-9]{11}$'
   and not exists (select 1 from arca_emisores);

-- Clave, certificado y ticket pasan a ser de cada emisor
alter table arca_credenciales add column if not exists emisor_id bigint references arca_emisores(id) on delete cascade;
alter table arca_tokens       add column if not exists emisor_id bigint references arca_emisores(id) on delete cascade;
update arca_credenciales set emisor_id = (select min(id) from arca_emisores) where emisor_id is null;
update arca_tokens       set emisor_id = (select min(id) from arca_emisores) where emisor_id is null;
delete from arca_credenciales where emisor_id is null;
delete from arca_tokens       where emisor_id is null;
alter table arca_credenciales alter column emisor_id set not null;
alter table arca_tokens       alter column emisor_id set not null;
alter table arca_credenciales drop constraint if exists arca_credenciales_pkey;
alter table arca_credenciales add primary key (emisor_id, entorno);
alter table arca_tokens       drop constraint if exists arca_tokens_pkey;
alter table arca_tokens       add primary key (emisor_id, entorno);

-- El CUIT no cambia una vez generado el pedido de certificado
create or replace function arca_emisor_cuit_fijo() returns trigger language plpgsql as $$
begin
  if new.cuit <> old.cuit and exists (select 1 from arca_credenciales where emisor_id = old.id) then
    raise exception 'Este emisor ya tiene un pedido de certificado con su CUIT: para otro CUIT, creá otro emisor';
  end if;
  return new;
end $$;
drop trigger if exists arca_emisor_cuit_fijo on arca_emisores;
create trigger arca_emisor_cuit_fijo before update on arca_emisores for each row execute function arca_emisor_cuit_fijo();

notify pgrst, 'reload schema';
select id, nombre, cuit, entorno, pto_venta from arca_emisores order by id;
