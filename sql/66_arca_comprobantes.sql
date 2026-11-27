-- =====================================================================
-- GScom — Facturación ARCA: comprobantes emitidos (Factura C, y después notas de crédito)
-- · comprobantes_arca: una fila por cada intento de emitir. Se crea "pendiente" ANTES de pedir el CAE
--   (con el número que corresponde) y se completa con la respuesta de ARCA: así, si se corta la conexión
--   justo en ese momento, después se puede averiguar si ARCA llegó a autorizarla (no se pierden números ni se duplican).
-- · comprobante_items: qué venta / service / recargo de cobro cubre cada comprobante (una factura puede cubrir varios).
-- · Solo la función "arca" (service role) escribe acá. La app solo puede leer.
-- Al emitir, la función marca cada venta/service/cobro como facturacion = 'emitida' con su número (0003-00000012),
-- así la pantalla Facturas y todo lo que ya existía sigue funcionando igual.
-- Requiere haber corrido el 64 y el 65.
-- =====================================================================

create table if not exists comprobantes_arca (
  id               bigint generated always as identity primary key,
  emisor_id        bigint not null references arca_emisores(id),
  entorno          text   not null check (entorno in ('homologacion', 'produccion')),
  tipo_cbte        int    not null,                 -- 11 = Factura C, 13 = Nota de crédito C
  pto_venta        int    not null,
  numero           int,                             -- el que se pidió a ARCA (último autorizado + 1)
  estado           text   not null default 'pendiente' check (estado in ('pendiente', 'emitido', 'error')),
  fecha_cbte       date   not null,
  concepto         int    not null default 1,       -- 1 productos, 2 servicios, 3 ambos
  receptor_doc_tipo int   not null,                 -- 80 CUIT, 96 DNI, 99 consumidor final
  receptor_doc_nro  text  not null default '0',
  receptor_nombre   text  not null default '',
  receptor_cond_iva int   not null default 5,
  cliente_id       bigint references clientes(id) on delete set null,
  imp_total        numeric(14,2) not null check (imp_total > 0),
  cae              text,
  cae_vto          date,
  error            text,
  resultado        jsonb,
  anula_a          bigint references comprobantes_arca(id),   -- para notas de crédito: la factura que anulan
  clave            uuid unique,                     -- el mismo intento reintentado no emite dos veces
  creado           timestamptz not null default now(),
  actualizado      timestamptz not null default now()
);
-- Un número no se repite dentro de un mismo punto de venta y tipo
create unique index if not exists uq_comprobantes_arca_numero
  on comprobantes_arca (emisor_id, entorno, pto_venta, tipo_cbte, numero) where numero is not null and estado <> 'error';
-- Solo uno "en curso" a la vez por emisor/punto de venta/tipo: así los números salen en orden y sin saltos
create unique index if not exists uq_comprobantes_arca_en_curso
  on comprobantes_arca (emisor_id, entorno, pto_venta, tipo_cbte) where estado = 'pendiente';
create index if not exists idx_comprobantes_arca_cliente on comprobantes_arca (cliente_id, fecha_cbte desc);

create table if not exists comprobante_items (
  comprobante_id bigint not null references comprobantes_arca(id) on delete cascade,
  origen         text   not null check (origen in ('venta', 'service', 'cobro')),
  origen_id      bigint not null,
  monto          numeric(14,2) not null,
  primary key (comprobante_id, origen, origen_id)
);
create index if not exists idx_comprobante_items_origen on comprobante_items (origen, origen_id);

alter table comprobantes_arca enable row level security;
alter table comprobante_items enable row level security;
drop policy if exists comprobantes_arca_leer on comprobantes_arca;
drop policy if exists comprobante_items_leer on comprobante_items;
create policy comprobantes_arca_leer on comprobantes_arca for select to authenticated using (es_usuario_activo());
create policy comprobante_items_leer on comprobante_items for select to authenticated using (es_usuario_activo());
revoke all on comprobantes_arca, comprobante_items from anon;
revoke insert, update, delete on comprobantes_arca, comprobante_items from authenticated;
grant select on comprobantes_arca, comprobante_items to authenticated;

notify pgrst, 'reload schema';
