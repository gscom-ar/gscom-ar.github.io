export const DB: Record<string, any[]> = { arca_emisores: [], arca_credenciales: [], arca_tokens: [], ventas: [], ordenes_servicio: [], cc_movimientos: [], comprobantes_arca: [], comprobante_items: [] };
const pk: Record<string, string[]> = { arca_credenciales: ['emisor_id', 'entorno'], arca_tokens: ['emisor_id', 'entorno', 'servicio'] };
let seq = 0;
function unico(nombre: string, fila: any, excepto?: any) {
  if (nombre !== 'comprobantes_arca') return false;
  return DB[nombre].some(x => x !== excepto && (
    (fila.clave && x.clave === fila.clave) ||
    (fila.numero != null && fila.estado !== 'error' && x.estado !== 'error' && x.numero === fila.numero && x.emisor_id === fila.emisor_id && x.entorno === fila.entorno && x.pto_venta === fila.pto_venta && x.tipo_cbte === fila.tipo_cbte) ||
    (fila.estado === 'pendiente' && x.estado === 'pendiente' && x.emisor_id === fila.emisor_id && x.entorno === fila.entorno && x.pto_venta === fila.pto_venta && x.tipo_cbte === fila.tipo_cbte)));
}
function tabla(nombre: string) {
  let filtros: ((r: any) => boolean)[] = [], op = 'select', datos: any = null, devolver = false;
  const filas = () => DB[nombre].filter(r => filtros.every(f => f(r)));
  const valor = (r: any, k: string) => {
    if (k.startsWith('comprobantes_arca.')) { const c = DB.comprobantes_arca.find(x => x.id === r.comprobante_id); return c?.[k.slice(18)]; }
    return r[k];
  };
  const conEmbed = (r: any) => nombre === 'comprobante_items' ? { ...r, comprobantes_arca: DB.comprobantes_arca.find(x => x.id === r.comprobante_id) } : r;
  const q: any = {
    select() { if (op !== 'select') devolver = true; return q; },
    eq(k: string, v: any) { filtros.push(r => valor(r, k) === v); return q; },
    in(k: string, v: any[]) { filtros.push(r => v.includes(valor(r, k))); return q; },
    delete() { op = 'delete'; return q; }, update(d: any) { op = 'update'; datos = d; return q; }, upsert(d: any) { op = 'upsert'; datos = d; return q; }, insert(d: any) { op = 'insert'; datos = d; return q; },
    maybeSingle() { return q.then((r: any) => ({ data: Array.isArray(r.data) ? r.data[0] ?? null : r.data, error: r.error })); },
    single() { return q.maybeSingle(); },
    then(ok: any, mal: any) {
      let r: any = { data: null, error: null };
      if (op === 'delete') DB[nombre] = DB[nombre].filter(x => !filas().includes(x));
      else if (op === 'update') { const m = filas(); const prueba = m.map(x => ({ ...x, ...datos })); if (nombre === 'comprobantes_arca' && prueba.some((p, i) => unico(nombre, p, m[i]))) r.error = { code: '23505' }; else { m.forEach(x => Object.assign(x, datos)); if (devolver) r.data = m; } }
      else if (op === 'upsert') { const k = pk[nombre]; const i = DB[nombre].findIndex(x => k.every(c => x[c] === datos[c])); if (i >= 0) Object.assign(DB[nombre][i], datos); else DB[nombre].push({ ...datos }); }
      else if (op === 'insert') {
        const lista = Array.isArray(datos) ? datos : [datos];
        for (const d of lista) { const f = { id: ++seq, creado: new Date().toISOString(), ...d }; if (unico(nombre, f)) { r.error = { code: '23505' }; break; } DB[nombre].push(f); if (devolver) r.data = f; }
      } else r = { data: filas().map(conEmbed), error: null };
      return Promise.resolve(r).then(ok, mal);
    },
  };
  return q;
}
export const createClient = () => ({ from: tabla, rpc: async () => ({ data: true, error: null }), auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) } });
