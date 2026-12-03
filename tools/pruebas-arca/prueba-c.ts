(globalThis as any).__PRUEBAS_ARCA = true;
(globalThis as any).Deno = { env: { get: () => 'x' }, serve: () => {} };
import * as A from './arca.ts';
import { DB } from './falso.ts';
import forge from 'node-forge';
const ok = (c: boolean, m: string) => { console.log(c ? 'OK   ' : 'FALLA', m); if (!c) process.exitCode = 1; };

// ---- ARCA simulada ----
let ultimo = 41, modo = 'aprobar'; const solicitudes: string[] = []; const existe: Record<number, any> = {};
const sobre = (cuerpo: string) => `<?xml version="1.0"?><soap:Envelope xmlns:soap="x"><soap:Body>${cuerpo}</soap:Body></soap:Envelope>`;
(globalThis as any).fetch = async (url: string, init: any) => {
  const body = String(init?.body || ''); const op = (init?.headers?.SOAPAction || '').split('/').pop();
  if (op === 'FECompUltimoAutorizado') return new Response(sobre(`<FECompUltimoAutorizadoResponse><FECompUltimoAutorizadoResult><PtoVta>3</PtoVta><CbteTipo>11</CbteTipo><CbteNro>${ultimo}</CbteNro></FECompUltimoAutorizadoResult></FECompUltimoAutorizadoResponse>`));
  if (op === 'FECompConsultar') {
    const n = +body.match(/<CbteNro>(\d+)/)![1]; const e = existe[n];
    return new Response(sobre(e ? `<FECompConsultarResponse><FECompConsultarResult><ResultGet><Resultado>A</Resultado><CodAutorizacion>${e.cae}</CodAutorizacion><FchVto>20261207</FchVto><ImpTotal>${e.total}</ImpTotal></ResultGet></FECompConsultarResult></FECompConsultarResponse>`
      : `<FECompConsultarResponse><FECompConsultarResult><Errors><Err><Code>602</Code><Msg>Sin Resultados</Msg></Err></Errors></FECompConsultarResult></FECompConsultarResponse>`));
  }
  if (op === 'FECAESolicitar') {
    solicitudes.push(body);
    if (modo === 'cortar') throw new Error('socket hang up');
    const n = +body.match(/<CbteDesde>(\d+)/)![1];
    if (modo === 'rechazar') return new Response(sobre(`<FECAESolicitarResponse><FECAESolicitarResult><FeCabResp><Resultado>R</Resultado></FeCabResp><FeDetResp><FECAEDetResponse><Resultado>R</Resultado><Observaciones><Obs><Code>10015</Code><Msg>DocNro invalido</Msg></Obs></Observaciones></FECAEDetResponse></FeDetResp></FECAESolicitarResult></FECAESolicitarResponse>`));
    if (modo === 'errores') return new Response(sobre(`<FECAESolicitarResponse><FECAESolicitarResult><Errors><Err><Code>501</Code><Msg>Error interno</Msg></Err></Errors></FECAESolicitarResult></FECAESolicitarResponse>`));
    ultimo = n; const total = body.match(/<ImpTotal>([\d.]+)/)![1]; existe[n] = { cae: '7' + String(n).padStart(13, '0'), total };
    return new Response(sobre(`<FECAESolicitarResponse><FECAESolicitarResult><FeCabResp><Resultado>A</Resultado></FeCabResp><FeDetResp><FECAEDetResponse><Concepto>1</Concepto><CbteDesde>${n}</CbteDesde><Resultado>A</Resultado><CAE>${existe[n].cae}</CAE><CAEFchVto>20261207</CAEFchVto></FECAEDetResponse></FeDetResp></FECAESolicitarResult></FECAESolicitarResponse>`));
  }
  throw new Error('fetch inesperado ' + url + ' ' + op);
};
// ---- base ----
DB.arca_emisores.push({ id: 1, nombre: 'Hugo', cuit: '20123456786', razon_social: 'Hugo', entorno: 'produccion', pto_venta: 3, condicion: 'Monotributo', activo: true });
const { clavePem } = await A.generarClaveYCsr('20123456786', 'Hugo', 'gscom-homo');
const claveF = forge.pki.privateKeyFromPem(clavePem), certF = forge.pki.createCertificate();
certF.publicKey = forge.pki.setRsaPublicKey(claveF.n, claveF.e); certF.serialNumber = '01';
certF.validity.notBefore = new Date(Date.now() - 864e5); certF.validity.notAfter = new Date(Date.now() + 365 * 864e5);
certF.setSubject([{ name: 'commonName', value: 'x' }]); certF.setIssuer([{ name: 'commonName', value: 'x' }]); certF.sign(claveF, forge.md.sha256.create());
DB.arca_credenciales.push({ emisor_id: 1, entorno: 'produccion', clave_privada: clavePem, certificado: forge.pki.certificateToPem(certF) });
DB.arca_tokens.push({ emisor_id: 1, entorno: 'produccion', servicio: 'wsfe', token: 'T', sign: 'S', vence: new Date(Date.now() + 36e5).toISOString() });
const venta = (id: number, total: number, extra: any = {}) => DB.ventas.push({ id, cliente_id: 7, total, anulada: false, facturacion: 'pendiente', factura_nro: '', ...extra });
venta(10, 1500.5); venta(11, 999.99); venta(12, 500, { anulada: true }); venta(13, 800, { cliente_id: 8 }); venta(14, 300, { facturacion: 'no' });
DB.ordenes_servicio.push({ id: 20, cliente_id: 7, total_cobrado: 4000, estado: 'entregado', facturacion: 'pendiente' }, { id: 21, cliente_id: 7, total_cobrado: 100, estado: 'listo', facturacion: 'pendiente' });
DB.cc_movimientos.push({ id: 30, cliente_id: 7, tipo: 'pago', recargo: 120, anulado: false, facturacion: 'pendiente' });
const CF = { doc_tipo: 99, doc_nro: '', nombre: '', cond_iva: 5 };
const uid = () => crypto.randomUUID();
const emitir = async (c: any) => { const r = await A.manejar(new Request('http://x', { method: 'POST', body: JSON.stringify({ accion: 'emitir', emisor_id: 1, ...c }) })); return { st: r.status, ...(await r.json()) }; };

// 1) armado del pedido
const s0 = A.armarSolicitud({ auth: '<Auth/>', pto: 3, tipo: 11, numero: 5, fecha: '2026-11-27', concepto: 1, docTipo: 99, docNro: '0', condIva: 5, total: 1500.5 });
const orden = ['Concepto', 'DocTipo', 'DocNro', 'CbteDesde', 'CbteHasta', 'CbteFch', 'ImpTotal', 'ImpTotConc', 'ImpNeto', 'ImpOpEx', 'ImpTrib', 'ImpIVA', 'MonId', 'MonCotiz', 'CondicionIVAReceptorId'];
const pos = orden.map(t => s0.indexOf(`<${t}>`)); ok(pos.every((p, i) => p > 0 && (i === 0 || p > pos[i - 1])), 'campos del pedido en el orden del esquema de ARCA');
ok(s0.includes('<ImpTotal>1500.50</ImpTotal>') && s0.includes('<ImpIVA>0.00</ImpIVA>') && !s0.includes('FchServDesde'), 'Factura C: sin IVA, 2 decimales, sin fechas de servicio');
ok(A.armarSolicitud({ auth: '', pto: 3, tipo: 11, numero: 5, fecha: '2026-11-27', concepto: 3, docTipo: 99, docNro: '0', condIva: 5, total: 1 }).includes('<FchVtoPago>20261127</FchVtoPago>'), 'con servicios agrega fechas de servicio');

// 2) validaciones
let r = await emitir({ items: [{ origen: 'venta', id: 10 }], receptor: CF }); ok(r.st === 400 && /clave/.test(r.error), 'sin clave: ' + r.error);
r = await emitir({ clave: uid(), items: [], receptor: CF }); ok(/qué comprobantes/.test(r.error), 'sin items');
r = await emitir({ clave: uid(), items: [{ origen: 'venta', id: 12 }], receptor: CF }); ok(/anulada/.test(r.error), 'venta anulada: ' + r.error);
r = await emitir({ clave: uid(), items: [{ origen: 'venta', id: 14 }], receptor: CF }); ok(/no está pendiente/.test(r.error), 'venta que no se factura: ' + r.error);
r = await emitir({ clave: uid(), items: [{ origen: 'venta', id: 10 }, { origen: 'venta', id: 13 }], receptor: CF }); ok(/mismo cliente/.test(r.error), 'distintos clientes: ' + r.error);
r = await emitir({ clave: uid(), items: [{ origen: 'service', id: 21 }], receptor: CF }); ok(/no se entregó/.test(r.error), 'service sin entregar');
r = await emitir({ clave: uid(), items: [{ origen: 'cobro', id: 30, monto: 999 }], receptor: CF }); ok(/no es válido/.test(r.error), 'recargo mayor al cobrado: ' + r.error);
r = await emitir({ clave: uid(), items: [{ origen: 'venta', id: 10, monto: 1 }], receptor: { doc_tipo: 80, doc_nro: '20111111111', cond_iva: 6 } }); ok(/CUIT del cliente no es válido/.test(r.error), 'CUIT inválido: ' + r.error);
r = await emitir({ clave: uid(), items: [{ origen: 'venta', id: 10 }], receptor: { doc_tipo: 99, cond_iva: 1 } }); ok(/Consumidor final/.test(r.error), 'CF con otra condición');
ok(DB.comprobantes_arca.length === 0 && solicitudes.length === 0, 'ninguna validación fallida llegó a ARCA ni dejó filas');

// 3) emisión aprobada (el monto sale de la base, aunque la pantalla mande otro)
const k1 = uid();
r = await emitir({ clave: k1, items: [{ origen: 'venta', id: 10, monto: 1 }, { origen: 'venta', id: 11 }], receptor: { doc_tipo: 96, doc_nro: '30.111.222', nombre: 'Juan Pérez', cond_iva: 5 } });
ok(r.ok && r.comprobante.numero === 42 && r.comprobante.numero_completo === '0003-00000042' && r.comprobante.cae.startsWith('7') && r.comprobante.estado === 'emitido', 'aprobada: ' + JSON.stringify(r.comprobante || r));
ok(Math.abs(r.comprobante.imp_total - 2500.49) < 1e-9 && /<ImpTotal>2500.49</.test(solicitudes[0]) && /<DocNro>30111222</.test(solicitudes[0]) && /<DocTipo>96</.test(solicitudes[0]), 'el total se calcula en el servidor: 1500.50 + 999.99');
ok(DB.ventas.filter(v => [10, 11].includes(v.id)).every(v => v.facturacion === 'emitida' && v.factura_nro === '0003-00000042'), 'las ventas quedaron "emitida" con su número');
ok(DB.comprobante_items.length === 2, 'items vinculados al comprobante');

// 4) reintento del mismo intento: no emite otra
const antes = solicitudes.length;
r = await emitir({ clave: k1, items: [{ origen: 'venta', id: 10 }, { origen: 'venta', id: 11 }], receptor: CF });
ok(r.ok && r.comprobante.numero === 42 && solicitudes.length === antes, 'mismo intento devuelve la misma factura sin pedir otro CAE');
// 5) ya facturada
r = await emitir({ clave: uid(), items: [{ origen: 'venta', id: 10 }], receptor: CF }); ok(/no está pendiente|ya tiene una factura/.test(r.error), 'no se factura dos veces: ' + r.error);
DB.ventas.find(v => v.id === 10)!.facturacion = 'pendiente';   // aunque alguien la vuelva a poner pendiente a mano
r = await emitir({ clave: uid(), items: [{ origen: 'venta', id: 10 }], receptor: CF }); ok(/ya tiene una factura de ARCA/.test(r.error), 'bloqueo aunque se la marque pendiente a mano: ' + r.error);
DB.ventas.find(v => v.id === 10)!.facturacion = 'emitida';

// 6) rechazo de ARCA
modo = 'rechazar';
r = await emitir({ clave: uid(), items: [{ origen: 'service', id: 20 }], receptor: CF });
ok(r.st === 400 && /no autorizó.*10015/.test(r.error), 'rechazada: ' + r.error);
ok(DB.ordenes_servicio.find(o => o.id === 20)!.facturacion === 'pendiente', 'el service sigue pendiente tras el rechazo');
ok(/<Concepto>3</.test(solicitudes[solicitudes.length - 1]), 'service va como concepto 3 (productos y servicios)');
modo = 'errores'; r = await emitir({ clave: uid(), items: [{ origen: 'service', id: 20 }], receptor: CF }); ok(/501/.test(r.error), 'error de ARCA: ' + r.error);
ok(DB.comprobantes_arca.filter(c => c.estado === 'pendiente').length === 0, 'no queda nada colgado');
modo = 'aprobar'; const k2 = uid();
r = await emitir({ clave: k2, items: [{ origen: 'service', id: 20 }], receptor: CF }); ok(r.ok && r.comprobante.numero === 43, 'el número 43 se reutiliza tras rechazos: ' + (r.comprobante?.numero ?? r.error));

// 7) se corta la conexión y ARCA SÍ autorizó
DB.cc_movimientos.push({ id: 31, cliente_id: 7, tipo: 'pago', recargo: 50, anulado: false, facturacion: 'pendiente' });
modo = 'cortar'; const k3 = uid();
r = await emitir({ clave: k3, items: [{ origen: 'cobro', id: 31, monto: 50 }], receptor: CF }); ok(r.st === 400 && /No se pudo confirmar/.test(r.error), 'corte: ' + r.error);
const pend = DB.comprobantes_arca.find(c => c.clave === k3)!; ok(pend.estado === 'pendiente' && pend.numero === 44, 'queda pendiente con su número (44)');
r = await emitir({ clave: k3, items: [{ origen: 'cobro', id: 31, monto: 50 }], receptor: CF }); ok(/sigue en proceso/.test(r.error), 'reintento inmediato: espera: ' + r.error);
r = await emitir({ clave: uid(), items: [{ origen: 'venta', id: 13 }], receptor: CF }); ok(/otra factura emitiéndose/.test(r.error), 'otra emisión mientras tanto espera: ' + r.error);
existe[44] = { cae: '71111111111111', total: '50.00' };       // ARCA la había autorizado
pend.creado = new Date(Date.now() - 120_000).toISOString();   // pasó el tiempo de espera
r = await emitir({ clave: k3, items: [{ origen: 'cobro', id: 31, monto: 50 }], receptor: CF });
ok(r.ok && r.comprobante.estado === 'emitido' && r.comprobante.cae === '71111111111111' && r.comprobante.numero === 44, 'recuperada: ARCA ya la tenía, se completa sin emitir otra');
ok(DB.cc_movimientos.find(m => m.id === 31)!.facturacion === 'emitida', 'el cobro queda facturado');

// 8) se corta y ARCA NO autorizó
modo = 'cortar'; const k4 = uid(); ultimo = 44;
r = await emitir({ clave: k4, items: [{ origen: 'venta', id: 13 }], receptor: CF });
const p4 = DB.comprobantes_arca.find(c => c.clave === k4)!; ok(p4.estado === 'pendiente' && p4.numero === 45, 'pendiente #45');
p4.creado = new Date(Date.now() - 120_000).toISOString(); modo = 'aprobar'; delete existe[45];
r = await emitir({ clave: uid(), items: [{ origen: 'venta', id: 13 }], receptor: CF });   // una emisión nueva limpia el colgado
ok(DB.comprobantes_arca.find(c => c.clave === k4)!.estado === 'error' && r.ok && r.comprobante.numero === 45, 'el colgado se descarta y el número 45 se reutiliza: ' + (r.comprobante?.numero ?? r.error));
console.log('\nsolicitudes enviadas a ARCA:', solicitudes.length, '| comprobantes:', DB.comprobantes_arca.map(c => `${c.numero}:${c.estado}`).join(' '));

// 9) reintentar con la misma clave tras un rechazo vuelve a intentar (no queda atado al error anterior)
DB.ventas.push({ id: 15, cliente_id: 9, total: 250, anulada: false, facturacion: 'pendiente', factura_nro: '' });
modo = 'rechazar'; const k5 = uid(); const n0 = solicitudes.length;
r = await emitir({ clave: k5, items: [{ origen: 'venta', id: 15 }], receptor: CF }); ok(/no autorizó/.test(r.error), 'primer intento rechazado');
modo = 'aprobar';
r = await emitir({ clave: k5, items: [{ origen: 'venta', id: 15 }], receptor: CF }); ok(r.ok && solicitudes.length === n0 + 2 && r.comprobante.estado === 'emitido', 'mismo intento tras el rechazo vuelve a pedirse y sale: ' + (r.comprobante?.numero_completo ?? r.error));

// 10) concepto elegido a mano o automático
DB.ventas.push({ id: 16, cliente_id: 11, total: 300, anulada: false, facturacion: 'pendiente', factura_nro: '' });
DB.ventas.push({ id: 17, cliente_id: 12, total: 400, anulada: false, facturacion: 'pendiente', factura_nro: '' });
DB.ventas.push({ id: 18, cliente_id: 13, total: 500, anulada: false, facturacion: 'pendiente', factura_nro: '' });
DB.ordenes_servicio.push({ id: 22, cliente_id: 14, total_cobrado: 900, estado: 'entregado', facturacion: 'pendiente' });
const concDe = () => +solicitudes[solicitudes.length - 1].match(/<Concepto>(\d)</)[1];
r = await emitir({ clave: uid(), items: [{ origen: 'venta', id: 16 }], receptor: CF }); ok(r.ok && concDe() === 1, 'sin concepto: venta sola → Productos (1)');
r = await emitir({ clave: uid(), items: [{ origen: 'venta', id: 17 }], receptor: CF, concepto: 3 }); ok(r.ok && concDe() === 3 && /<FchServDesde>/.test(solicitudes[solicitudes.length - 1]), 'venta con concepto 3 elegido → Productos y Servicios, con fechas de servicio');
r = await emitir({ clave: uid(), items: [{ origen: 'venta', id: 18 }], receptor: CF, concepto: 2 }); ok(r.ok && concDe() === 2, 'concepto 2 elegido → Servicios');
r = await emitir({ clave: uid(), items: [{ origen: 'service', id: 22 }], receptor: CF }); ok(r.ok && concDe() === 3, 'sin concepto: service → Productos y Servicios (3)');
DB.ventas.push({ id: 19, cliente_id: 15, total: 100, anulada: false, facturacion: 'pendiente', factura_nro: '' });
r = await emitir({ clave: uid(), items: [{ origen: 'venta', id: 19 }], receptor: CF, concepto: 9 }); ok(r.ok && concDe() === 1, 'concepto inválido (9) → se ignora y usa el automático');
const filaC = DB.comprobantes_arca.find(c => c.imp_total === 300); ok(filaC?.concepto === 1, 'queda guardado el concepto en el comprobante');
