(globalThis as any).__PRUEBAS_ARCA = true;
(globalThis as any).Deno = { env: { get: () => 'x' }, serve: () => {} };
import * as A from './arca.ts';
import { DB } from './falso.ts';
import forge from 'node-forge';
const ok = (c: boolean, m: string) => { console.log(c ? 'OK   ' : 'FALLA', m); if (!c) process.exitCode = 1; };

// ---- ARCA simulada: lleva la cuenta por tipo de comprobante y guarda lo que recibe ----
const ultimo: Record<number, number> = { 1: 100, 6: 200, 11: 300 }; const pedidos: string[] = [];
const sobre = (c: string) => `<?xml version="1.0"?><soap:Envelope xmlns:soap="x"><soap:Body>${c}</soap:Body></soap:Envelope>`;
(globalThis as any).fetch = async (url: string, init: any) => {
  const body = String(init?.body || ''); const op = (init?.headers?.SOAPAction || '').split('/').pop();
  if (op === 'FECompUltimoAutorizado') { const t = +body.match(/<CbteTipo>(\d+)/)![1]; return new Response(sobre(`<FECompUltimoAutorizadoResponse><FECompUltimoAutorizadoResult><CbteNro>${ultimo[t]}</CbteNro></FECompUltimoAutorizadoResult></FECompUltimoAutorizadoResponse>`)); }
  if (op === 'FECAESolicitar') {
    pedidos.push(body); const t = +body.match(/<CbteTipo>(\d+)/)![1], n = +body.match(/<CbteDesde>(\d+)/)![1]; ultimo[t] = n;
    return new Response(sobre(`<FECAESolicitarResponse><FECAESolicitarResult><FeCabResp><Resultado>A</Resultado></FeCabResp><FeDetResp><FECAEDetResponse><Resultado>A</Resultado><CAE>7${String(t).padStart(2, '0')}${String(n).padStart(11, '0')}</CAE><CAEFchVto>20261215</CAEFchVto></FECAEDetResponse></FeDetResp></FECAESolicitarResult></FECAESolicitarResponse>`));
  }
  throw new Error('fetch inesperado ' + op);
};
// ---- base ----
const { clavePem } = await A.generarClaveYCsr('20123456786', 'Hugo', 'gscom');
const claveF = forge.pki.privateKeyFromPem(clavePem), certF = forge.pki.createCertificate();
certF.publicKey = forge.pki.setRsaPublicKey(claveF.n, claveF.e); certF.serialNumber = '01';
certF.validity.notBefore = new Date(Date.now() - 864e5); certF.validity.notAfter = new Date(Date.now() + 365 * 864e5);
certF.setSubject([{ name: 'commonName', value: 'x' }]); certF.setIssuer([{ name: 'commonName', value: 'x' }]); certF.sign(claveF, forge.md.sha256.create());
const certPem = forge.pki.certificateToPem(certF);
DB.arca_emisores.push({ id: 1, nombre: 'RI', cuit: '20123456786', razon_social: 'Comercio RI', entorno: 'produccion', pto_venta: 4, condicion: 'Responsable Inscripto', activo: true },
  { id: 2, nombre: 'Mono', cuit: '27222222228', razon_social: 'Mono', entorno: 'produccion', pto_venta: 5, condicion: 'Monotributo', activo: true });
for (const id of [1, 2]) {
  DB.arca_credenciales.push({ emisor_id: id, entorno: 'produccion', clave_privada: clavePem, certificado: certPem });
  DB.arca_tokens.push({ emisor_id: id, entorno: 'produccion', servicio: 'wsfe', token: 'T', sign: 'S', vence: new Date(Date.now() + 36e5).toISOString() });
}
let nv = 100; const venta = (total: number, extra: any = {}) => { const id = ++nv; DB.ventas.push({ id, cliente_id: 7, total, anulada: false, facturacion: 'pendiente', factura_nro: '', ...extra }); return id; };
const G = (a = 21) => ({ tipo: 'gravado', alicuota: a });
const L = (desc: string, cant: number, precio: number, iva: any) => ({ desc, cant, precio, iva });
const RI_RECEPTOR = { doc_tipo: 80, doc_nro: '30500010912', nombre: 'Cliente SA', cond_iva: 1 };   // CUIT válido
const CF = { doc_tipo: 99, doc_nro: '', nombre: '', cond_iva: 5 };
const uid = () => crypto.randomUUID();
const emitir = async (c: any, emisor = 1) => { const r = await A.manejar(new Request('http://x', { method: 'POST', body: JSON.stringify({ accion: 'emitir', emisor_id: emisor, ...c }) })); return { st: r.status, ...(await r.json()) }; };
const ultimoPedido = () => pedidos[pedidos.length - 1];
const n = (xml: string, tag: string) => +(xml.match(new RegExp(`<${tag}>([\\d.]+)</${tag}>`))?.[1] ?? NaN);

// 0) el CUIT de prueba es válido
ok(A.cuitValido(RI_RECEPTOR.doc_nro), 'CUIT del cliente de prueba válido');

// 1) Factura A: RI → RI, dos alícuotas
let v = venta(231.5);
let r = await emitir({ clave: uid(), items: [{ origen: 'venta', id: v, detalle: [L('Mouse', 1, 121, G(21)), L('Teclado', 1, 110.5, G(10.5))] }], receptor: RI_RECEPTOR });
ok(r.ok && r.comprobante.tipo_cbte === 1 && r.comprobante.numero === 101, 'RI → cliente RI: Factura A (tipo 1), numerada desde su propio contador: ' + (r.comprobante?.numero ?? r.error));
let x = ultimoPedido();
ok(/<CbteTipo>1<\/CbteTipo>/.test(x) && n(x, 'ImpNeto') === 200 && n(x, 'ImpIVA') === 31.5 && n(x, 'ImpTotal') === 231.5 && n(x, 'ImpTotConc') === 0 && n(x, 'ImpOpEx') === 0, 'pedido A: neto 200, IVA 31,50, total 231,50');
ok(/<Iva><AlicIva><Id>4<\/Id><BaseImp>100.00<\/BaseImp><Importe>10.50<\/Importe><\/AlicIva><AlicIva><Id>5<\/Id><BaseImp>100.00<\/BaseImp><Importe>21.00<\/Importe><\/AlicIva><\/Iva>/.test(x), 'pedido A: <Iva> con una AlicIva por alícuota (ids 4 y 5)');
const orden = ['ImpTotal', 'ImpTotConc', 'ImpNeto', 'ImpOpEx', 'ImpTrib', 'ImpIVA', 'MonId', 'MonCotiz', 'CondicionIVAReceptorId', 'Iva'];
const pos = orden.map(t => x.indexOf(`<${t}>`)); ok(pos.every((p, i) => p > 0 && (i === 0 || p > pos[i - 1])), 'pedido A: campos en el orden del esquema de ARCA');
let fila = DB.comprobantes_arca[DB.comprobantes_arca.length - 1];
ok(fila.imp_neto === 200 && fila.imp_iva === 31.5 && fila.iva.porAlicuota.length === 2 && fila.iva.modo === 'exacto', 'queda guardado el desglose (neto, IVA, alícuotas, modo)');
ok(DB.ventas.find(q => q.id === v)!.facturacion === 'emitida', 'la venta queda facturada');

// 2) Factura B: RI → consumidor final
v = venta(121);
r = await emitir({ clave: uid(), items: [{ origen: 'venta', id: v, detalle: [L('Cable', 1, 121, G(21))] }], receptor: CF });
x = ultimoPedido();
ok(r.ok && r.comprobante.tipo_cbte === 6 && r.comprobante.numero === 201 && /<CbteTipo>6</.test(x) && n(x, 'ImpNeto') === 100 && n(x, 'ImpIVA') === 21 && /<DocTipo>99</.test(x), 'RI → consumidor final: Factura B (tipo 6) con neto 100 e IVA 21 discriminados');
// RI → monotributo: A
v = venta(121); r = await emitir({ clave: uid(), items: [{ origen: 'venta', id: v, detalle: [L('Cable', 1, 121, G(21))] }], receptor: { ...RI_RECEPTOR, cond_iva: 6 } });
ok(r.ok && r.comprobante.tipo_cbte === 1, 'RI → cliente Monotributo: Factura A');
// RI → exento: B
v = venta(121); r = await emitir({ clave: uid(), items: [{ origen: 'venta', id: v, detalle: [L('Cable', 1, 121, G(21))] }], receptor: { ...RI_RECEPTOR, cond_iva: 4 } });
ok(r.ok && r.comprobante.tipo_cbte === 6, 'RI → cliente Exento: Factura B');

// 3) Exento + no gravado + gravado
v = venta(300);
r = await emitir({ clave: uid(), items: [{ origen: 'venta', id: v, detalle: [L('Libro', 1, 50, { tipo: 'exento' }), L('Reintegro', 1, 30, { tipo: 'no_gravado' }), L('Cable', 1, 121, G(21))] }], receptor: RI_RECEPTOR });
x = ultimoPedido();
ok(r.ok && n(x, 'ImpOpEx') === 50 && n(x, 'ImpTotConc') === 30 && n(x, 'ImpNeto') === 100 && n(x, 'ImpIVA') === 21 && n(x, 'ImpTotal') === 201 && (x.match(/<AlicIva>/g) || []).length === 1, 'exento 50 + no gravado 30 + gravado 121: ImpOpEx, ImpTotConc, ImpNeto, ImpIVA y total 201; un solo AlicIva');

// 4) Descuento (línea negativa) repartido
v = venta(200);
r = await emitir({ clave: uid(), items: [{ origen: 'venta', id: v, detalle: [L('Cable', 1, 121, G(21)), L('Mouse', 1, 110.5, G(10.5)), L('Descuento', 1, -31.5, G(21))] }], receptor: RI_RECEPTOR });
x = ultimoPedido();
ok(r.ok && Math.abs(n(x, 'ImpTotal') - 200) < 0.021 && Math.abs(n(x, 'ImpNeto') + n(x, 'ImpIVA') - n(x, 'ImpTotal')) < 0.0001, 'con descuento de 31,50 sobre 231,50: total ≈ 200 y neto + IVA = total (' + n(x, 'ImpTotal') + ')');

// 5) Total fijo
v = venta(100);
r = await emitir({ clave: uid(), items: [{ origen: 'venta', id: v, detalle: [L('Cosa', 1, 100, G(21))] }], receptor: RI_RECEPTOR, total_fijo: true });
x = ultimoPedido(); fila = DB.comprobantes_arca[DB.comprobantes_arca.length - 1];
ok(r.ok && n(x, 'ImpTotal') === 100 && fila.iva.modo === 'fijo' && Math.abs(n(x, 'ImpNeto') + n(x, 'ImpIVA') - 100) < 1e-9, 'modo total fijo: ImpTotal 100,00 exacto, neto + IVA = 100 (neto ' + n(x, 'ImpNeto') + ', IVA ' + n(x, 'ImpIVA') + ')');
v = venta(100);
r = await emitir({ clave: uid(), items: [{ origen: 'venta', id: v, detalle: [L('Cosa', 1, 100, G(21))] }], receptor: RI_RECEPTOR });
x = ultimoPedido(); ok(r.ok && n(x, 'ImpTotal') === 99.99 && n(x, 'ImpIVA') === 17.35 && n(x, 'ImpNeto') === 82.64, 'modo exacto: 100,00 al 21 % da neto 82,64 + IVA 17,35 = 99,99 (IVA = base × alícuota)');

// 6) Errores
v = venta(121);
r = await emitir({ clave: uid(), items: [{ origen: 'venta', id: v, detalle: [L('Cable', 1, 121, G(21))] }], receptor: { doc_tipo: 96, doc_nro: '30111222', nombre: 'Juan', cond_iva: 1 } });
ok(r.st === 400 && /Factura A necesita el CUIT/.test(r.error), 'Factura A con DNI → error: ' + r.error);
r = await emitir({ clave: uid(), items: [{ origen: 'venta', id: v }], receptor: RI_RECEPTOR }); ok(r.st === 400 && /Falta el detalle con el IVA/.test(r.error), 'sin detalle → error: ' + r.error);
r = await emitir({ clave: uid(), items: [{ origen: 'venta', id: v, detalle: [{ desc: 'Cable', cant: 1, precio: 121 }] }], receptor: RI_RECEPTOR }); ok(r.st === 400 && /Falta el IVA de alguna línea/.test(r.error), 'línea sin IVA → error: ' + r.error);
r = await emitir({ clave: uid(), items: [{ origen: 'venta', id: v, detalle: [L('Cable', 1, 121, G(15))] }], receptor: RI_RECEPTOR }); ok(r.st === 400 && /alícuota/.test(r.error), 'alícuota inexistente (15 %) → error: ' + r.error);
ok(DB.comprobantes_arca.filter(c => c.estado === 'pendiente').length === 0, 'ningún error dejó comprobantes colgados');

// 7) Monotributo sigue emitiendo C, sin IVA
v = venta(500);
r = await emitir({ clave: uid(), items: [{ origen: 'venta', id: v, detalle: [{ desc: 'Cosa', cant: 1, precio: 500 }] }], receptor: CF }, 2);
x = ultimoPedido();
ok(r.ok && r.comprobante.tipo_cbte === 11 && n(x, 'ImpNeto') === 500 && n(x, 'ImpIVA') === 0 && !/<Iva>/.test(x), 'emisor Monotributo: sigue siendo Factura C (neto = total, sin <Iva>)');
ok(r.comprobante.numero === 301, 'la Factura C sigue su propia numeración (301)');
// 8) los tres tipos conviven sin pisarse la numeración
ok(ultimo[1] === DB.comprobantes_arca.filter(c => c.tipo_cbte === 1 && c.estado === 'emitido').length + 100 && ultimo[6] === DB.comprobantes_arca.filter(c => c.tipo_cbte === 6 && c.estado === 'emitido').length + 200, 'la numeración de A y de B es independiente');
console.log('\nemitidas:', DB.comprobantes_arca.map(c => `${c.tipo_cbte}:${c.numero}`).join(' '));
