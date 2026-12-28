// =====================================================================
// GScom — copia de seguridad manual (Mantenimiento → Exportar backup).
// Arma un ZIP en el navegador, sin pasar por ningún servidor:
//   LEEME.txt · datos.json (todas las tablas, tal como están en la base) ·
//   GScom.xlsx (lo mismo, una hoja por tabla, para mirarlo en Excel) · fotos/ · facturas/
// Solo LEE. Al crear una tabla nueva en sql/, agregarla acá.
// Afuera a propósito: arca_credenciales y arca_tokens (clave privada: ni la app puede leerlas),
// factura_celular y solicitudes_limite (temporales).
// =====================================================================

// [tabla, nombre de la hoja de Excel, clave única (para pedirla en tandas sin repetir ni saltear filas)]
export const TABLAS_BACKUP = [
  ['negocio', 'Negocio'], ['perfiles', 'Usuarios'], ['planes_pago', 'Planes de pago'],
  ['categorias', 'Categorías'], ['proveedores', 'Proveedores'], ['productos', 'Productos'],
  ['producto_codigos_proveedor', 'Códigos de proveedor', ['proveedor_id', 'codigo']],
  ['precios_historial', 'Historial de precios'], ['stock_movimientos', 'Movimientos de stock'],
  ['clientes', 'Clientes'], ['equipos', 'Equipos'],
  ['ventas', 'Ventas'], ['venta_items', 'Detalle de ventas'],
  ['ordenes_servicio', 'Service'], ['orden_items', 'Detalle de service'], ['orden_estados', 'Historial de service'], ['orden_presupuestos', 'Presupuestos'],
  ['cc_movimientos', 'Fichero'], ['cc_imputaciones', 'Imputación de cobros'],
  ['caja_movimientos', 'Caja'], ['caja_cierres', 'Cierres de caja'],
  ['compras', 'Compras'], ['compra_items', 'Detalle de compras'],
  ['pedidos', 'Pedidos'], ['pedido_items', 'Detalle de pedidos'], ['encargos', 'Encargos'],
  ['arca_emisores', 'Emisores ARCA'], ['comprobantes_arca', 'Facturas ARCA'],
  ['comprobante_items', 'Detalle de facturas', ['comprobante_id', 'origen', 'origen_id']],
  ['solicitudes_web', 'Solicitudes web'], ['tienda_config', 'Config. de la tienda'],
  ['elit_config', 'Elit - Config.'], ['elit_categorias', 'Elit - Categorías', ['categoria']], ['elit_productos', 'Elit - Catálogo'], ['elit_compras', 'Elit - Compras'],
  ['uso_ia', 'Uso de IA'],
];

const CELDA_MAX = 32767;   // tope de Excel por celda (el dato entero queda igual en datos.json)
const celda = v => v == null ? null : typeof v === 'object' ? JSON.stringify(v).slice(0, CELDA_MAX) : typeof v === 'string' ? v.slice(0, CELDA_MAX) : v;

// Archivos guardados en Supabase que mencionan los datos: fotos de productos y facturas de compra
export function archivosDe(tablas) {
  const lista = new Map();
  for (const p of tablas.productos) {
    const ruta = String(p.foto_url || '').split('/storage/v1/object/public/productos/')[1]?.split('?')[0];
    if (ruta) lista.set(`fotos/${decodeURIComponent(ruta)}`, ['productos', decodeURIComponent(ruta)]);
  }
  for (const c of tablas.compras) for (const ruta of Array.isArray(c.archivos) ? c.archivos : [])
    if (typeof ruta === 'string') lista.set(`facturas/${ruta}`, ['facturas', ruta]);
  return [...lista].map(([destino, [bucket, ruta]]) => ({ destino, bucket, ruta }));
}

export async function armarBackup(store, { conArchivos = true, avisar = () => {} } = {}) {
  avisar('Preparando…');
  let XLSX, fflate;
  try {
    [XLSX, fflate] = await Promise.all([import('https://fastly.jsdelivr.net/npm/xlsx@0.18.5/+esm'), import('https://fastly.jsdelivr.net/npm/fflate@0.8.2/+esm')]);
  } catch { throw new Error('No se pudo preparar el backup. Revisá la conexión a internet y probá de nuevo.'); }

  const fecha = new Date(), tablas = {};
  for (const [i, [tabla, nombre, clave]] of TABLAS_BACKUP.entries()) {
    avisar(`Datos: ${nombre} (${i + 1} de ${TABLAS_BACKUP.length})…`);
    try { tablas[tabla] = await store.filasBackup(tabla, clave || ['id']); }
    catch (e) { throw new Error(`No se hizo el backup: falló "${nombre}" (${e.message})`); }
  }
  // Sin permiso la base no da error: devuelve vacío. Un backup vacío que parece bueno es peor que ninguno.
  if (!tablas.negocio.length) throw new Error('No se hizo el backup: la base no devolvió los datos. Volvé a iniciar sesión y probá de nuevo.');

  const zip = {}, faltan = [];
  const archivos = conArchivos ? archivosDe(tablas) : [];
  let hechos = 0, proximo = 0;
  const bajar = async () => {
    while (proximo < archivos.length) {
      const a = archivos[proximo++];
      try { zip[a.destino] = [new Uint8Array(await (await store.archivoBackup(a.bucket, a.ruta)).arrayBuffer()), { level: 0 }]; }   // ya vienen comprimidos
      catch (e) { console.error(a.destino, e); faltan.push(a.destino); }
      avisar(`Fotos y facturas: ${++hechos} de ${archivos.length}…`);
    }
  };
  await Promise.all(Array.from({ length: 6 }, bajar));

  avisar('Armando el archivo…');
  await new Promise(r => setTimeout(r, 30));   // deja que se vea el aviso antes del trabajo pesado
  const libro = XLSX.utils.book_new();
  for (const [tabla, nombre] of TABLAS_BACKUP) {
    const filas = tablas[tabla], cols = [...new Set(filas.flatMap(f => Object.keys(f)))];
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([cols.length ? cols : ['(sin datos)'], ...filas.map(f => cols.map(c => celda(f[c])))]), nombre);
  }
  const registros = Object.values(tablas).reduce((s, f) => s + f.length, 0), bajados = archivos.length - faltan.length;
  zip['GScom.xlsx'] = [new Uint8Array(XLSX.write(libro, { type: 'array', bookType: 'xlsx', compression: true })), { level: 0 }];
  zip['datos.json'] = fflate.strToU8(JSON.stringify({ app: 'GScom', formato: 1, generado: fecha.toISOString(), tablas }));
  zip['LEEME.txt'] = fflate.strToU8('\ufeff' + [
    `Backup de GScom - ${fecha.toLocaleString('es-AR')}`, '',
    'GScom.xlsx   Todos los datos, una hoja por tema. Para consultarlos con Excel.',
    'datos.json   Los mismos datos, completos y tal como están en la base. Es el que sirve para restaurar.',
    conArchivos ? 'fotos/       Fotos de los productos.\r\nfacturas/    Archivos de las facturas de compra.' : 'Las fotos y los archivos de facturas NO están: se eligió hacer el backup sin ellos.', '',
    'No incluye las contraseñas de los usuarios ni los certificados de ARCA.',
    'Tiene datos de clientes, costos y cuentas (y las claves de los equipos en service): guardalo en un lugar seguro.', '',
    ...(faltan.length ? ['ATENCIÓN: no se pudieron bajar estos archivos:', ...faltan.map(f => '  ' + f), ''] : []),
    'Registros por tema:', ...TABLAS_BACKUP.map(([t, n]) => `  ${n}: ${tablas[t].length}`),
  ].join('\r\n'));
  const bytes = await new Promise((ok, mal) => fflate.zip(zip, (e, d) => e ? mal(e) : ok(d)));
  const dos = n => String(n).padStart(2, '0');
  return {
    blob: new Blob([bytes], { type: 'application/zip' }), registros, archivos: bajados, faltan,
    nombre: `GScom backup ${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())} ${dos(fecha.getHours())}${dos(fecha.getMinutes())}.zip`,
  };
}
