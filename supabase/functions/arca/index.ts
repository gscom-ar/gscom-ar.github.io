// =====================================================================
// GScom — Función "arca" (Supabase Edge Function): conexión con ARCA (ex AFIP).
// Es la ÚNICA parte del sistema que conoce la clave privada y el certificado: viven en la tabla
// arca_credenciales (sin políticas: solo la lee esta función con el service role).
// Solo responde a administradores activos de GScom (con su sesión).
//
// Body JSON: { accion, ...datos }
//   estado                          → qué falta configurar en el entorno actual
//   generar_csr { forzar? }         → crea la clave privada (queda guardada, nunca sale) y devuelve el
//                                     "pedido de certificado" (CSR) que se sube a ARCA
//   guardar_certificado { certificado } → guarda el certificado que devolvió ARCA (verifica que corresponda a la clave)
//   probar                          → entra a ARCA con el certificado y lista los puntos de venta habilitados
//   emitir { items, receptor, clave } → emite una Factura (C, o A / B si el emisor es Responsable Inscripto) por lo indicado (ventas, services, recargos de cobros) y devuelve su CAE
// Todas llevan { emisor_id }: el CUIT, el punto de venta y el entorno (homologación / producción) salen de la tabla
// arca_emisores, no del pedido. Cada emisor tiene su propia clave, certificado y ticket de acceso.
// En Supabase: publicarla con "Verify JWT" ACTIVADO (es lo normal).
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2';
import forge from 'npm:node-forge@1.3.1';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
export class ErrorUsuario extends Error {}
const falla = (m: string): never => { throw new ErrorUsuario(m); };

// ---------- Direcciones de ARCA (siguen siendo *.afip.gov.ar) ----------
export const URLS = {
  homologacion: { wsaa: 'https://wsaahomo.afip.gov.ar/ws/services/LoginCms', wsfe: 'https://wswhomo.afip.gov.ar/wsfev1/service.asmx',
    padron: 'https://awshomo.afip.gov.ar/sr-padron/webservices/personaServiceA5', padronA13: 'https://awshomo.afip.gov.ar/sr-padron/webservices/personaServiceA13' },
  produccion: { wsaa: 'https://wsaa.afip.gov.ar/ws/services/LoginCms', wsfe: 'https://servicios1.afip.gov.ar/wsfev1/service.asmx',
    padron: 'https://aws.afip.gov.ar/sr-padron/webservices/personaServiceA5', padronA13: 'https://aws.afip.gov.ar/sr-padron/webservices/personaServiceA13' },
} as const;
// Servicio de ARCA para consultar el padrón (constancia de inscripción): razón social, domicilio fiscal e impuestos de un CUIT
export const SERVICIO_PADRON = 'ws_sr_constancia_inscripcion';
// Padrón A13 (solo datos de identificación: nombre y domicilios). Se consulta además de la constancia para traer todos los
// domicilios que informa ARCA, y el nombre cuando la constancia tiene observaciones y devuelve solo los avisos.
export const SERVICIO_PADRON_A13 = 'ws_sr_padron_a13';
export type Entorno = keyof typeof URLS;

// ---------- Utilidades ----------
export const soloDigitos = (s: unknown) => String(s ?? '').replace(/\D/g, '');
// CUIT/CUIL: 11 dígitos con dígito verificador (módulo 11)
export function cuitValido(cuit: string) {
  if (!/^\d{11}$/.test(cuit)) return false;
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((s, p, i) => s + p * +cuit[i], 0);
  const dv = 11 - (suma % 11);
  return (dv === 11 ? 0 : dv === 10 ? 9 : dv) === +cuit[10];
}
export const escXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const desescXml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
// La etiqueta exacta: <FchVto> no tiene que confundirse con <FchVtoPago>, ni <persona> con <personaReturn>
const etiqueta = (xml: string, tag: string) => xml.match(new RegExp(`<(?:\\w+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${tag}>`))?.[1] ?? null;
const todas = (xml: string, tag: string) => [...xml.matchAll(new RegExp(`<(?:\\w+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${tag}>`, 'g'))].map(m => m[1]);
// Fecha con la hora de Argentina (UTC-3, sin horario de verano), como pide ARCA
export function fechaArg(d: Date) {
  const a = new Date(d.getTime() - 3 * 3600_000);
  return a.toISOString().replace('Z', '').replace(/\.\d+$/, '.000') + '-03:00';
}

// ---------- Clave y pedido de certificado ----------
const aPem = (tipo: string, der: ArrayBuffer) => {
  const b64 = btoa(String.fromCharCode(...new Uint8Array(der)));
  return `-----BEGIN ${tipo}-----\n${b64.match(/.{1,64}/g)!.join('\n')}\n-----END ${tipo}-----\n`;
};
// La clave se genera con el motor nativo (rápido); forge solo arma y firma el pedido.
export async function generarClaveYCsr(cuit: string, razonSocial: string, alias: string) {
  const par = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const clavePem = aPem('PRIVATE KEY', await crypto.subtle.exportKey('pkcs8', par.privateKey));
  const clave = forge.pki.privateKeyFromPem(clavePem);
  const csr = forge.pki.createCertificationRequest();
  csr.publicKey = forge.pki.setRsaPublicKey(clave.n, clave.e);
  csr.setSubject([
    { name: 'countryName', value: 'AR' },
    { name: 'organizationName', value: razonSocial.slice(0, 60) || 'GScom' },
    { name: 'commonName', value: alias },
    { name: 'serialNumber', value: `CUIT ${cuit}` },
  ]);
  csr.sign(clave, forge.md.sha256.create());
  return { clavePem, csrPem: forge.pki.certificationRequestToPem(csr) };
}

// Verifica que el certificado sea válido, no esté vencido y corresponda a la clave guardada
export function revisarCertificado(certPem: string, clavePem: string) {
  let cert: any;
  try { cert = forge.pki.certificateFromPem(certPem.trim()); } catch { return falla('Eso no parece un certificado. Tiene que empezar con "-----BEGIN CERTIFICATE-----".'); }
  const clave = forge.pki.privateKeyFromPem(clavePem);
  if (cert.publicKey.n.toString(16) !== clave.n.toString(16)) falla('Ese certificado no corresponde al pedido que generó GScom. Tiene que ser el que ARCA te devolvió al subir el pedido de esta pantalla (si generaste otro pedido después, usá el último).');
  if (cert.validity.notAfter < new Date()) falla('Ese certificado está vencido.');
  return { vence: cert.validity.notAfter as Date, sujeto: cert.subject.getField('CN')?.value as string | undefined };
}

// ---------- WSAA: ticket de acceso ----------
export function armarLoginCms(certPem: string, clavePem: string, servicio = 'wsfe', ahora = new Date()) {
  const xml = `<?xml version="1.0" encoding="UTF-8"?><loginTicketRequest version="1.0"><header><uniqueId>${Math.floor(ahora.getTime() / 1000)}</uniqueId>` +
    `<generationTime>${fechaArg(new Date(ahora.getTime() - 10 * 60_000))}</generationTime><expirationTime>${fechaArg(new Date(ahora.getTime() + 10 * 60_000))}</expirationTime></header><service>${servicio}</service></loginTicketRequest>`;
  const cert = forge.pki.certificateFromPem(certPem), clave = forge.pki.privateKeyFromPem(clavePem);
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(xml, 'utf8');
  p7.addCertificate(cert);
  p7.addSigner({
    key: clave, certificate: cert, digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      { type: forge.pki.oids.signingTime, value: ahora },
    ],
  });
  p7.sign();
  return forge.util.encode64(forge.asn1.toDer(p7.toAsn1()).getBytes());
}
export function sobreLoginCms(cmsB64: string) {
  return `<?xml version="1.0" encoding="UTF-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:wsaa="http://wsaa.view.sua.dvadac.desein.afip.gov"><soapenv:Header/><soapenv:Body><wsaa:loginCms><wsaa:in0>${cmsB64}</wsaa:in0></wsaa:loginCms></soapenv:Body></soapenv:Envelope>`;
}
export function leerLoginCms(respuesta: string) {
  const falla_ = etiqueta(respuesta, 'faultstring');
  if (falla_) return { error: desescXml(falla_) };
  const ret = etiqueta(respuesta, 'loginCmsReturn');
  if (!ret) return { error: 'Respuesta inesperada de ARCA al pedir el acceso.' };
  const ticket = desescXml(ret);
  const token = etiqueta(ticket, 'token'), sign = etiqueta(ticket, 'sign'), vence = etiqueta(ticket, 'expirationTime');
  if (!token || !sign) return { error: 'ARCA no devolvió el ticket de acceso.' };
  return { token, sign, vence: vence ? new Date(vence) : new Date(Date.now() + 11 * 3600_000) };
}
export function mensajeWsaa(msg: string, entorno: Entorno = 'produccion', servicio = 'wsfe') {
  if (servicio === SERVICIO_PADRON_A13 && /notAuthorized|no autorizado|computador fiscal/i.test(msg)) return entorno === 'homologacion'
    ? 'Para traer el nombre y todos los domicilios de este CUIT falta autorizar el servicio "ws_sr_padron_a13" (WSASS → Crear autorización a servicio, con el alias gscomapp).'
    : 'Para traer el nombre y todos los domicilios de este CUIT falta autorizar el servicio "ws_sr_padron_a13" (Administrador de Relaciones → Nueva relación → Consulta a Padrón Alcance 13, con el alias gscomapp).';
  if (servicio === SERVICIO_PADRON && /notAuthorized|no autorizado|computador fiscal/i.test(msg)) return entorno === 'homologacion'
    ? 'El certificado de pruebas todavía no está autorizado para consultar el padrón. En ARCA, servicio "WSASS - Autogestión Certificados Homologación" → Crear autorización a servicio: elegí el alias del certificado (gscomapp), tu CUIT y el servicio "ws_sr_constancia_inscripcion".'
    : 'El certificado todavía no está autorizado para consultar el padrón. En ARCA, Administrador de Relaciones de Clave Fiscal → Nueva relación: elegí el servicio "Consulta de Constancia de Inscripción" (ws_sr_constancia_inscripcion) y, como representante (Computador Fiscal), el alias del certificado (gscomapp).';
  if (/alreadyAuthenticated/i.test(msg)) return 'ARCA indica que ya hay un acceso vigente para este certificado y no deja pedir otro hasta que venza (hasta 12 horas). Esperá un rato y probá de nuevo.';
  if (/cert\.untrusted|certificado.*no.*confi|untrusted|blacklist|bloqueado/i.test(msg)) return 'ARCA no reconoce el certificado. Revisá que lo hayas generado en el entorno correcto (el de pruebas o el real) y que sea el que devolvió ARCA.';
  if (/notAuthorized|no autorizado|computador fiscal/i.test(msg)) return entorno === 'homologacion'
    // en el entorno de pruebas la autorización se da en el mismo servicio donde se creó el certificado (WSASS), no en el Administrador de Relaciones
    ? 'El certificado de pruebas todavía no está autorizado para facturar. En ARCA, entrá al servicio "WSASS - Autogestión Certificados Homologación" → Crear autorización a servicio: elegí el alias del certificado (gscomapp), tu CUIT y el servicio "wsfe - Facturación Electrónica".'
    : 'El certificado todavía no está autorizado para facturar. En ARCA, Administrador de Relaciones de Clave Fiscal → Nueva relación: elegí el servicio "Facturación Electrónica" (WSFE) y, como representante (Computador Fiscal), el alias del certificado (gscomapp).';
  if (/expired|vencid/i.test(msg)) return 'El certificado está vencido.';
  return `ARCA rechazó el acceso: ${msg}`;
}

async function postXml(url: string, cuerpo: string, accion: string) {
  let r: Response;
  try { r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: accion }, body: cuerpo, signal: AbortSignal.timeout(25_000) }); }
  catch { return falla('No se pudo conectar con ARCA (o tardó demasiado). Probá de nuevo en un rato.'); }
  return await r.text();
}

// ---------- WSFE ----------
export const sobreWsfe = (op: string, cuerpo: string) => `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><${op} xmlns="http://ar.gov.afip.dif.FEV1/">${cuerpo}</${op}></soap:Body></soap:Envelope>`;
export const authXml = (a: { token: string; sign: string; cuit: string }) => `<Auth><Token>${escXml(a.token)}</Token><Sign>${escXml(a.sign)}</Sign><Cuit>${a.cuit}</Cuit></Auth>`;
export const erroresWsfe = (xml: string) => todas(etiqueta(xml, 'Errors') ?? '', 'Err').map(e => `${etiqueta(e, 'Code')}: ${etiqueta(e, 'Msg')}`);
export async function llamarWsfe(entorno: Entorno, op: string, cuerpo: string) {
  const xml = await postXml(URLS[entorno].wsfe, sobreWsfe(op, cuerpo), `http://ar.gov.afip.dif.FEV1/${op}`);
  const f = etiqueta(xml, 'faultstring');
  if (f) falla(`ARCA respondió con un error: ${desescXml(f)}`);
  return xml;
}
export function leerPuntosVenta(xml: string) {
  return todas(etiqueta(xml, 'ResultGet') ?? '', 'PtoVenta').map(p => ({
    numero: +(etiqueta(p, 'Nro') ?? 0), tipo: etiqueta(p, 'EmisionTipo') ?? '', bloqueado: etiqueta(p, 'Bloqueado') === 'S',
    baja: !!etiqueta(p, 'FchBaja') && etiqueta(p, 'FchBaja') !== 'NULL',
  }));
}

// ---------- Credenciales y ticket (guardados en la base) ----------
// Un ticket por emisor, entorno y servicio (el de facturar no sirve para el padrón y viceversa)
async function ticketDe(admin: any, emisorId: number, entorno: Entorno, cred: { certificado: string; clave_privada: string }, servicio = 'wsfe') {
  const { data: t } = await admin.from('arca_tokens').select('*').eq('emisor_id', emisorId).eq('entorno', entorno).eq('servicio', servicio).maybeSingle();
  if (t && new Date(t.vence).getTime() - Date.now() > 5 * 60_000) return { token: t.token as string, sign: t.sign as string };
  const resp = await postXml(URLS[entorno].wsaa, sobreLoginCms(armarLoginCms(cred.certificado, cred.clave_privada, servicio)), '');
  const r = leerLoginCms(resp);
  if ('error' in r) return falla(mensajeWsaa(r.error!, entorno, servicio));
  await admin.from('arca_tokens').upsert({ emisor_id: emisorId, entorno, servicio, token: r.token, sign: r.sign, vence: r.vence.toISOString() });
  return { token: r.token!, sign: r.sign! };
}

// ---------- Padrón: datos de un CUIT (constancia de inscripción, servicio A5) ----------
export const sobrePadron = (a: { token: string; sign: string; cuit: string }, idPersona: string) =>
  `<?xml version="1.0" encoding="UTF-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:a5="http://a5.soap.ws.server.puc.sr/"><soapenv:Header/><soapenv:Body>` +
  `<a5:getPersona_v2><token>${escXml(a.token)}</token><sign>${escXml(a.sign)}</sign><cuitRepresentada>${a.cuit}</cuitRepresentada><idPersona>${idPersona}</idPersona></a5:getPersona_v2></soapenv:Body></soapenv:Envelope>`;
// Une listas de domicilios sin repetir el mismo (aunque cambien mayúsculas o signos)
export function unirDomicilios(...listas: { tipo: string; domicilio: string }[][]) {
  const vistos = new Set<string>();
  return listas.flat().filter(d => {
    const k = d.domicilio.toUpperCase().replace(/[^A-Z0-9Ñ]/g, '');
    return !!k && !vistos.has(k) && !!vistos.add(k);
  });
}
// Lee la respuesta: nombre (razón social o apellido y nombre), domicilio fiscal y la condición frente al IVA que se deduce de sus impuestos
export function leerPadron(xml: string) {
  const f = etiqueta(xml, 'faultstring');
  if (f) return { error: desescXml(f) };
  const txt = (bloque: string | null, tag: string) => { const v = bloque ? etiqueta(bloque, tag) : null; return v == null ? '' : desescXml(v).trim(); };
  const gen = etiqueta(xml, 'datosGenerales'), errC = etiqueta(xml, 'errorConstancia');
  const fuente = gen ?? errC;
  if (!fuente) return { error: 'ARCA no devolvió datos para ese CUIT.' };
  const nombre = txt(fuente, 'razonSocial') || [txt(fuente, 'apellido'), txt(fuente, 'nombre')].filter(Boolean).join(' ');
  const dom = gen ? etiqueta(gen, 'domicilioFiscal') : null;
  const domicilio = dom ? [txt(dom, 'direccion'), [txt(dom, 'localidad'), txt(dom, 'descripcionProvincia')].filter(Boolean).join(', ')].filter(Boolean).join(' - ') : '';
  const impuestos = todas(etiqueta(xml, 'datosRegimenGeneral') ?? '', 'impuesto').map(i => +(etiqueta(i, 'idImpuesto') ?? 0));
  const mono = !!etiqueta(xml, 'datosMonotributo');
  // 20 = Monotributo, 30 = IVA (responsable inscripto), 32 = IVA exento
  const condIva = mono ? 6 : impuestos.includes(30) ? 1 : impuestos.includes(32) ? 4 : null;
  const avisos = todas(errC ?? '', 'error').map(e => desescXml(e).trim()).filter(Boolean);
  return { nombre, domicilio, domicilios: domicilio ? [{ tipo: 'FISCAL', domicilio }] : [], cond_iva: condIva, estado: txt(gen, 'estadoClave'), avisos };
}

export const sobrePadronA13 = (a: { token: string; sign: string; cuit: string }, idPersona: string) =>
  `<?xml version="1.0" encoding="UTF-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:a13="http://a13.soap.ws.server.puc.sr/"><soapenv:Header/><soapenv:Body>` +
  `<a13:getPersona><token>${escXml(a.token)}</token><sign>${escXml(a.sign)}</sign><cuitRepresentada>${a.cuit}</cuitRepresentada><idPersona>${idPersona}</idPersona></a13:getPersona></soapenv:Body></soapenv:Envelope>`;
// A13: nombre (razón social o apellido y nombre), el domicilio principal (el fiscal, o el primero que tenga) y todos los que informa
export function leerPadronA13(xml: string) {
  const f = etiqueta(xml, 'faultstring');
  if (f) return { error: desescXml(f) };
  const p = etiqueta(xml, 'persona');
  if (!p) return { error: 'ARCA no devolvió datos para ese CUIT.' };
  const txt = (b: string | null, tag: string) => { const v = b ? etiqueta(b, tag) : null; return v == null ? '' : desescXml(v).trim(); };
  // los campos propios de la persona (sin mirar adentro de los domicilios ni de otras listas)
  let plano = p;
  for (const t of ['domicilio', 'actividad', 'telefono', 'email', 'dependencia', 'claveInactivaAsociada'])
    plano = plano.replace(new RegExp(`<(?:\\w+:)?${t}[ >][\\s\\S]*?</(?:\\w+:)?${t}>`, 'g'), '');
  const nombre = txt(plano, 'razonSocial') || [txt(plano, 'apellido'), txt(plano, 'nombre')].filter(Boolean).join(' ');
  const doms = todas(p, 'domicilio');
  const armar = (d: string) => [txt(d, 'direccion'), [txt(d, 'localidad'), txt(d, 'descripcionProvincia')].filter(Boolean).join(', ')].filter(Boolean).join(' - ');
  const lista = doms.map(d => ({ tipo: txt(d, 'tipoDomicilio'), domicilio: armar(d) }));
  const fiscal = lista.findIndex(d => /FISCAL/i.test(d.tipo));
  if (fiscal > 0) lista.unshift(...lista.splice(fiscal, 1));
  const domicilios = unirDomicilios(lista);
  return { nombre, domicilio: domicilios[0]?.domicilio ?? '', domicilios, estado: txt(plano, 'estadoClave') };
}

// ---------- Emisión de comprobantes (Factura C, y A o B si el emisor es Responsable Inscripto) ----------
export const FACTURA_C = 11;

// ===== MOTOR DE IVA: copia de js/iva.js, la genera tools/sincronizar-motor-iva.mjs (no editar acá) =====
// =====================================================================
// GScom — cálculo de IVA para facturar como Responsable Inscripto (Factura A y B). Funciones puras, sin dependencias:
// las usa la pantalla y, copiadas igual, la función "arca" (hay una prueba que verifica que sean idénticas).
//
// Criterio: los precios son FINALES (con IVA incluido). Desde el total de cada grupo (por alícuota) se obtiene el
// neto y el IVA de modo que  IVA = neto × alícuota  redondeado al centavo, que es lo que valida ARCA. Todo se calcula en
// centavos enteros (nada de decimales flotantes). Si el total de un grupo no se puede partir exacto, el comprobante
// queda con una diferencia de hasta 1 centavo por alícuota, que se informa en "redondeo".
// =====================================================================

// Alícuotas de IVA (el id es el código de ARCA)
export const ALICUOTAS = [{ id: 5, pct: 21 }, { id: 4, pct: 10.5 }, { id: 6, pct: 27 }, { id: 8, pct: 5 }, { id: 9, pct: 2.5 }, { id: 3, pct: 0 }];
export const idAlicuota = (pct: any) => ALICUOTAS.find((a: any) => a.pct === +pct)?.id ?? null;
export const IVA_TIPOS = ['gravado', 'exento', 'no_gravado'];

const aCent = (n: any) => { const x = +n || 0; return Math.round((x + Math.sign(x) * 1e-9) * 100); };
const aPesos = (c: any) => c / 100;
// división entera redondeando "half up" (num y den no negativos)
const redDiv = (num: any, den: any) => Math.floor((2 * num + den) / (2 * den));

// IVA de una base (en centavos) a la alícuota pct (21, 10.5, ...)
export function ivaDe(baseCent: any, pct: any) { return redDiv(baseCent * Math.round(pct * 100), 10000); }

// Parte el total de un grupo gravado (IVA incluido, en centavos) en { base, iva }.
// Por defecto (totalFijo = false) se cumple siempre iva = ivaDe(base): si el total no se puede partir exacto, el comprobante queda
// a 1 centavo del total de las líneas. Con totalFijo = true el TOTAL no se mueve nunca (iva = total − base) y en cambio el IVA puede
// diferir 1 centavo de base × alícuota; ARCA decide cuál de las dos acepta (se prueba en el entorno de pruebas).
export function dividirIva(totalCent: any, pct: any, totalFijo: any = false) {
  if (!(pct > 0)) return { base: totalCent, iva: 0 };
  const exacto = totalCent / (1 + pct / 100), b0 = Math.round(exacto);
  if (totalFijo) return { base: b0, iva: totalCent - b0 };
  let mejor = null;
  for (let b = Math.max(0, b0 - 2); b <= b0 + 2; b++) {
    const iva = ivaDe(b, pct), dif = Math.abs(b + iva - totalCent), cerca = Math.abs(b - exacto);
    if (!mejor || dif < mejor.dif || (dif === mejor.dif && cerca < mejor.cerca)) mejor = { base: b, iva, dif, cerca };
  }
  return { base: mejor.base, iva: mejor.iva };
}

// Reparte 'monto' (centavos) entre los pesos dados en proporción, sin perder ningún centavo (mayor resto)
export function prorratear(monto: any, pesos: any) {
  const suma = pesos.reduce((s: any, p: any) => s + p, 0);
  if (!suma || !monto) return pesos.map(() => 0);
  const partes = pesos.map((p: any) => Math.floor(monto * p / suma));
  let resto = monto - partes.reduce((s: any, x: any) => s + x, 0);
  const orden = pesos.map((p: any, i: any) => [monto * p / suma - partes[i], i]).sort((a: any, b: any) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; resto > 0 && k < orden.length; k++, resto--) partes[orden[k][1]]++;
  return partes;
}

/**
 * Calcula el comprobante.
 * @param lineas  [{ desc?, cant, precio, iva: { tipo: 'gravado'|'exento'|'no_gravado', alicuota: 21 } }]   precio unitario FINAL
 * @param opciones { descuento?: monto en pesos (sobre el total con IVA, se reparte entre las líneas),
 *                   totalFijo?: true para que el total nunca difiera de la suma de las líneas (ver dividirIva),
 *                   tributos?: [{ id, desc, base, alicuota, importe }] (percepciones e impuestos aparte; importe = base × alícuota si no viene) }
 * @returns montos en pesos: { neto, noGravado, exento, iva, tributos, total, porAlicuota: [{ id, pct, base, iva }], grupos, lineas, redondeo }
 */
export function calcularIva(lineas: any, opciones: any = {}) {
  if (!Array.isArray(lineas) || !lineas.length) throw new Error('El comprobante no tiene líneas.');
  const base = lineas.map((l: any, i: any) => {
    const tipo = l.iva?.tipo ?? 'gravado', pct = tipo === 'gravado' ? +(l.iva?.alicuota ?? 21) : 0;
    if (!IVA_TIPOS.includes(tipo)) throw new Error(`La línea ${i + 1} tiene una condición de IVA desconocida.`);
    if (tipo === 'gravado' && idAlicuota(pct) == null) throw new Error(`La línea ${i + 1} tiene una alícuota de IVA que no existe (${l.iva?.alicuota}).`);
    const cant = +l.cant, precio = +l.precio;
    if (!(cant > 0) || !Number.isFinite(precio) || precio < 0) throw new Error(`La línea ${i + 1} tiene cantidad o precio inválido.`);
    return { ...l, tipo, pct, totalCent: aCent(cant * precio) };
  });
  const bruto = base.reduce((s: any, l: any) => s + l.totalCent, 0), desc = aCent(opciones.descuento);
  if (desc < 0 || desc > bruto) throw new Error('El descuento no puede ser negativo ni mayor al total.');
  const dLinea = prorratear(desc, base.map((l: any) => l.totalCent));
  const lineasC = base.map((l: any, i: any) => ({ ...l, descCent: dLinea[i], netoCent: l.totalCent - dLinea[i] }));

  // grupos: cada alícuota gravada, y los exentos y no gravados
  const grupos = new Map();
  for (const l of lineasC) {
    const clave = l.tipo === 'gravado' ? `g${l.pct}` : l.tipo;
    const g = grupos.get(clave) || { clave, tipo: l.tipo, pct: l.pct, totalCent: 0 };
    g.totalCent += l.netoCent; grupos.set(clave, g);
  }
  let neto = 0, iva = 0, exento = 0, noGravado = 0;
  const porAlicuota = [], salida = [];
  for (const g of [...grupos.values()].sort((a: any, b: any) => a.clave.localeCompare(b.clave, undefined, { numeric: true }))) {
    if (g.tipo === 'exento') { exento += g.totalCent; salida.push({ clave: g.clave, tipo: g.tipo, total: aPesos(g.totalCent), base: aPesos(g.totalCent), iva: 0 }); continue; }
    if (g.tipo === 'no_gravado') { noGravado += g.totalCent; salida.push({ clave: g.clave, tipo: g.tipo, total: aPesos(g.totalCent), base: aPesos(g.totalCent), iva: 0 }); continue; }
    const { base: b, iva: i } = dividirIva(g.totalCent, g.pct, !!opciones.totalFijo);
    neto += b; iva += i;
    porAlicuota.push({ id: idAlicuota(g.pct), pct: g.pct, base: aPesos(b), iva: aPesos(i) });
    salida.push({ clave: g.clave, tipo: g.tipo, pct: g.pct, total: aPesos(b + i), base: aPesos(b), iva: aPesos(i) });
  }
  const tributosL = (opciones.tributos || []).map((t: any) => {
    const importe = t.importe != null && t.importe !== '' ? aCent(t.importe) : redDiv(aCent(t.base) * Math.round((+t.alicuota || 0) * 100), 10000);
    if (!(importe >= 0)) throw new Error('Un tributo tiene un importe inválido.');
    return { id: +t.id, desc: String(t.desc || '').trim(), base: aPesos(aCent(t.base)), alicuota: +t.alicuota || 0, importe: aPesos(importe), _c: importe };
  });
  const trib = tributosL.reduce((s: any, t: any) => s + t._c, 0);
  const total = neto + noGravado + exento + iva + trib;
  const redondeo = total - trib - (bruto - desc);
  return {
    neto: aPesos(neto), noGravado: aPesos(noGravado), exento: aPesos(exento), iva: aPesos(iva), tributos: aPesos(trib), total: aPesos(total),
    porAlicuota, grupos: salida, tributosDetalle: tributosL.map(({ _c, ...t }: any) => t), redondeo: aPesos(redondeo),
    lineas: lineasC.map((l: any) => ({ desc: l.desc, cant: +l.cant, precio: +l.precio, tipo: l.tipo, pct: l.pct, total: aPesos(l.totalCent), descuento: aPesos(l.descCent), neto: aPesos(l.netoCent) })),
  };
}

// Las líneas de importe negativo (descuento, bonificación) no son un producto: se toman como un descuento sobre el total, que se reparte
// entre las demás líneas. Devuelve { lineas: las positivas, descuento: monto en pesos }.
export function separarDescuentos(lineas: any) {
  const pos = [], neg = [];
  for (const l of lineas) (aCent((+l.cant) * (+l.precio)) < 0 ? neg : pos).push(l);
  return { lineas: pos, descuento: aPesos(-neg.reduce((s: any, l: any) => s + aCent((+l.cant) * (+l.precio)), 0)) };
}

// Reparte la base y el IVA de cada grupo entre sus líneas (para imprimir el precio sin IVA y el IVA de cada renglón).
// Las partes suman EXACTO la base y el IVA del grupo. Devuelve las líneas del cálculo con { base, iva } agregados.
export function desglosarLineas(calc: any) {
  const salida = calc.lineas.map((l: any) => ({ ...l, base: 0, iva: 0 }));
  for (const g of calc.grupos) {
    const idx = [];
    salida.forEach((l: any, i: any) => { if ((l.tipo === 'gravado' ? 'g' + l.pct : l.tipo) === g.clave) idx.push(i); });
    const pesos = idx.map((i: any) => aCent(salida[i].neto));
    const bases = prorratear(aCent(g.base), pesos), ivas = prorratear(aCent(g.iva), pesos);
    idx.forEach((i: any, k: any) => { salida[i].base = aPesos(bases[k]); salida[i].iva = aPesos(ivas[k]); });
  }
  return salida;
}

// ---------- Tipo de comprobante ----------
// Emisor Monotributo: Factura C. Emisor Responsable Inscripto: A si el cliente es Responsable Inscripto o Monotributista, B para el resto
// (consumidor final, exento, no categorizado...). Los números son los códigos de ARCA (condición IVA del receptor).
const COND_RECEPTOR_CON_A = [1, 6, 13, 16];   // IVA Responsable Inscripto, Responsable Monotributo, Monotributista Social, Monotributo Trabajador Independiente Promovido
export function tipoComprobante(condicionEmisor: any, condIvaReceptor: any) {
  if (condicionEmisor !== 'Responsable Inscripto') return 11;
  return COND_RECEPTOR_CON_A.includes(+condIvaReceptor) ? 1 : 6;
}
// Notas de crédito y de débito de cada tipo de factura, y su letra
export const NOTAS = { 1: { credito: 3, debito: 2 }, 6: { credito: 8, debito: 7 }, 11: { credito: 13, debito: 12 } };
export const LETRA = { 1: 'A', 2: 'A', 3: 'A', 6: 'B', 7: 'B', 8: 'B', 11: 'C', 12: 'C', 13: 'C' };
export const CODIGO_FORMULARIO = { 1: '001', 2: '002', 3: '003', 6: '006', 7: '007', 8: '008', 11: '011', 12: '012', 13: '013' };
export const NOMBRE_TIPO = { 1: 'FACTURA', 2: 'NOTA DE DÉBITO', 3: 'NOTA DE CRÉDITO', 6: 'FACTURA', 7: 'NOTA DE DÉBITO', 8: 'NOTA DE CRÉDITO', 11: 'FACTURA', 12: 'NOTA DE DÉBITO', 13: 'NOTA DE CRÉDITO' };
// ===== FIN DEL MOTOR DE IVA =====

export const hoyArg = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const aFchArca = (iso: string) => iso.replace(/-/g, '');
const imp = (n: number) => (Math.round(n * 100) / 100).toFixed(2);
export const numeroCompleto = (pto: number, nro: number) => `${String(pto).padStart(4, '0')}-${String(nro).padStart(8, '0')}`;
const COND_IVA_RECEPTOR = [1, 4, 5, 6, 7, 15];   // RI, Exento, Consumidor final, Monotributo, No categorizado, No alcanzado
// Condición de venta: solo se imprime en la factura (ARCA no la pide en el WebService). Las mismas opciones que en ARCA.
export const CONDICIONES_VENTA = ['Contado', 'Cuenta Corriente', 'Tarjeta de Débito', 'Tarjeta de Crédito', 'Transferencia Bancaria', 'Otros medios de pago electrónico', 'Cheque', 'Otra'];
const EN_CURSO_MS = 45_000;                        // pasado este tiempo, un comprobante "pendiente" se averigua con ARCA

// Pedido de CAE: el orden de los campos es el que exige el esquema de ARCA (WSDL de FECAESolicitar).
// Factura C: sin IVA (neto = total). Factura A y B: 'ri' trae el cálculo del motor (neto, IVA por alícuota, exento, no gravado, tributos).
export function armarSolicitud(p: { auth: string; pto: number; tipo: number; numero: number; fecha: string; concepto: number; docTipo: number; docNro: string;
  condIva: number; total: number; ri?: any; asoc?: { tipo: number; pto: number; nro: number; cuit: string; fecha: string } }) {
  const t = p.ri ? { total: p.ri.total, conc: p.ri.noGravado, neto: p.ri.neto, ex: p.ri.exento, trib: p.ri.tributos, iva: p.ri.iva } : { total: p.total, conc: 0, neto: p.total, ex: 0, trib: 0, iva: 0 };
  const tribXml = p.ri?.tributosDetalle?.length ? `<Tributos>${p.ri.tributosDetalle.map((x: any) => `<Tributo><Id>${x.id}</Id><Desc>${escXml(String(x.desc || '').slice(0, 80))}</Desc><BaseImp>${imp(x.base)}</BaseImp><Alic>${imp(x.alicuota)}</Alic><Importe>${imp(x.importe)}</Importe></Tributo>`).join('')}</Tributos>` : '';
  const ivaXml = p.ri?.porAlicuota?.length ? `<Iva>${p.ri.porAlicuota.map((a: any) => `<AlicIva><Id>${a.id}</Id><BaseImp>${imp(a.base)}</BaseImp><Importe>${imp(a.iva)}</Importe></AlicIva>`).join('')}</Iva>` : '';
  const serv = p.concepto !== 1 ? `<FchServDesde>${aFchArca(p.fecha)}</FchServDesde><FchServHasta>${aFchArca(p.fecha)}</FchServHasta><FchVtoPago>${aFchArca(p.fecha)}</FchVtoPago>` : '';
  const asoc = p.asoc ? `<CbtesAsoc><CbteAsoc><Tipo>${p.asoc.tipo}</Tipo><PtoVta>${p.asoc.pto}</PtoVta><Nro>${p.asoc.nro}</Nro><Cuit>${p.asoc.cuit}</Cuit><CbteFch>${aFchArca(p.asoc.fecha)}</CbteFch></CbteAsoc></CbtesAsoc>` : '';
  return `${p.auth}<FeCAEReq><FeCabReq><CantReg>1</CantReg><PtoVta>${p.pto}</PtoVta><CbteTipo>${p.tipo}</CbteTipo></FeCabReq><FeDetReq><FECAEDetRequest>` +
    `<Concepto>${p.concepto}</Concepto><DocTipo>${p.docTipo}</DocTipo><DocNro>${p.docNro}</DocNro><CbteDesde>${p.numero}</CbteDesde><CbteHasta>${p.numero}</CbteHasta><CbteFch>${aFchArca(p.fecha)}</CbteFch>` +
    `<ImpTotal>${imp(t.total)}</ImpTotal><ImpTotConc>${imp(t.conc)}</ImpTotConc><ImpNeto>${imp(t.neto)}</ImpNeto><ImpOpEx>${imp(t.ex)}</ImpOpEx><ImpTrib>${imp(t.trib)}</ImpTrib><ImpIVA>${imp(t.iva)}</ImpIVA>` +
    `${serv}<MonId>PES</MonId><MonCotiz>1</MonCotiz><CondicionIVAReceptorId>${p.condIva}</CondicionIVAReceptorId>${asoc}${tribXml}${ivaXml}</FECAEDetRequest></FeDetReq></FeCAEReq>`;
}
const fchIso = (s: string | null) => s && /^\d{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : null;
const msgs = (xml: string, grupo: string, item: string) => todas(etiqueta(xml, grupo) ?? '', item).map(e => `${etiqueta(e, 'Code')}: ${etiqueta(e, 'Msg')}`);
export function leerCae(xml: string) {
  const det = etiqueta(xml, 'FECAEDetResponse') ?? '';
  return { resultado: etiqueta(det, 'Resultado') ?? etiqueta(etiqueta(xml, 'FeCabResp') ?? '', 'Resultado'), cae: etiqueta(det, 'CAE'), vto: fchIso(etiqueta(det, 'CAEFchVto')),
    observaciones: msgs(det, 'Observaciones', 'Obs'), errores: msgs(xml, 'Errors', 'Err') };
}
export function leerUltimo(xml: string) { const n = etiqueta(xml, 'CbteNro'); return { nro: n == null ? null : +n, errores: msgs(xml, 'Errors', 'Err') }; }
export function leerConsulta(xml: string) {
  const g = etiqueta(xml, 'ResultGet');
  return g ? { existe: !!etiqueta(g, 'CodAutorizacion'), resultado: etiqueta(g, 'Resultado'), cae: etiqueta(g, 'CodAutorizacion'), vto: fchIso(etiqueta(g, 'FchVto')), total: +(etiqueta(g, 'ImpTotal') ?? 0),
      fecha: fchIso(etiqueta(g, 'CbteFch')), docTipo: +(etiqueta(g, 'DocTipo') ?? 0), docNro: etiqueta(g, 'DocNro') ?? '', errores: [] as string[] }
    : { existe: false, resultado: null, cae: null, vto: null, total: 0, fecha: null, docTipo: 0, docNro: '', errores: msgs(xml, 'Errors', 'Err') };
}

// Detalle de un comprobante tal como se dejó al emitir (se puede cambiar texto, cantidad y precio, quitar o agregar
// líneas). Es lo que se factura: el importe de ese comprobante en la factura es la suma de sus líneas, aunque no
// coincida con lo cobrado (a veces se factura de menos, de más o redondeado). null = el detalle no es válido.
export function detalleLibre(d: unknown) {
  if (!Array.isArray(d) || !d.length || d.length > 60) return null;
  const lineas = d.map((l: any) => {
    const cant = Math.round(Number(l?.cant) * 1000) / 1000, precio = Math.round(Number(l?.precio) * 100) / 100;
    const iva = l?.iva && typeof l.iva === 'object' ? { tipo: String(l.iva.tipo), alicuota: Number(l.iva.alicuota ?? 0) } : null;
    return { desc: String(l?.desc ?? '').trim().slice(0, 200), cant, precio, sub: Math.round(cant * precio * 100) / 100, ...(iva ? { iva } : {}) };
  });
  if (lineas.some(l => !l.desc || !Number.isFinite(l.cant) || !(l.cant > 0) || !Number.isFinite(l.precio) || Math.abs(l.precio) > 1e10)) return null;
  const total = Math.round(lineas.reduce((s, l) => s + l.sub, 0) * 100) / 100;
  return total > 0 ? { lineas, total } : null;
}

const TABLAS = { venta: 'ventas', service: 'ordenes_servicio', cobro: 'cc_movimientos' } as const;
// Marca lo cubierto por el comprobante como facturado (con su número): así Facturas y todo lo anterior sigue funcionando igual.
// Solo las facturas REALES: una de prueba (homologación) no tiene validez fiscal, así que la venta/service/cobro sigue pendiente de facturar.
async function marcarEmitido(admin: any, compId: number, pto: number, nro: number, entorno: Entorno) {
  if (entorno !== 'produccion') return;
  const { data: items } = await admin.from('comprobante_items').select('origen, origen_id').eq('comprobante_id', compId);
  const f = { facturacion: 'emitida', factura_nro: numeroCompleto(pto, nro), factura_fecha: new Date().toISOString() };
  for (const it of items ?? []) await admin.from(TABLAS[it.origen as keyof typeof TABLAS]).update(f).eq('id', it.origen_id);
}

// Un comprobante "pendiente" que quedó sin respuesta (se cortó la conexión): se le pregunta a ARCA si llegó a autorizarlo
async function resolverPendiente(admin: any, emisor: any, cred: any, row: any) {
  if (Date.now() - new Date(row.creado).getTime() < EN_CURSO_MS) return row;
  const entorno: Entorno = row.entorno;
  const tk = await ticketDe(admin, emisor.id, entorno, cred);
  const xml = await llamarWsfe(entorno, 'FECompConsultar', `${authXml({ ...tk, cuit: soloDigitos(emisor.cuit) })}<FeCompConsReq><CbteTipo>${row.tipo_cbte}</CbteTipo><CbteNro>${row.numero}</CbteNro><PtoVta>${row.pto_venta}</PtoVta></FeCompConsReq>`);
  const c = leerConsulta(xml);
  const ahora = new Date().toISOString();
  if (c.existe && c.resultado !== 'R' && Math.abs(c.total - +row.imp_total) < 0.005) {
    const { data } = await admin.from('comprobantes_arca').update({ estado: 'emitido', cae: c.cae, cae_vto: c.vto, error: null, actualizado: ahora }).eq('id', row.id).eq('estado', 'pendiente').select().maybeSingle();
    await marcarEmitido(admin, row.id, row.pto_venta, row.numero, entorno);
    return data ?? { ...row, estado: 'emitido', cae: c.cae, cae_vto: c.vto };
  }
  // ARCA no tiene ese número: no se emitió
  const { data } = await admin.from('comprobantes_arca').update({ estado: 'error', error: 'ARCA no llegó a autorizarla (se cortó la conexión).', actualizado: ahora }).eq('id', row.id).eq('estado', 'pendiente').select().maybeSingle();
  return data ?? { ...row, estado: 'error' };
}

const publico = (r: any) => ({ id: r.id, emisor_id: r.emisor_id, entorno: r.entorno, tipo_cbte: r.tipo_cbte, pto_venta: r.pto_venta, numero: r.numero, numero_completo: r.numero ? numeroCompleto(r.pto_venta, r.numero) : null,
  estado: r.estado, fecha_cbte: r.fecha_cbte, imp_total: +r.imp_total, cae: r.cae, cae_vto: r.cae_vto, error: r.error });

export async function emitirFactura(admin: any, emisor: any, cred: any, cuerpo: any, usuarioId: string | null) {
  if (!emisor.activo) falla('Ese emisor está dado de baja.');
  const esRI = emisor.condicion === 'Responsable Inscripto';   // Monotributo: Factura C. Responsable Inscripto: A o B, con el IVA discriminado
  if (!emisor.pto_venta) falla('A este emisor le falta elegir el punto de venta (Ajustes → Facturación electrónica → Probar conexión).');
  if (!cred?.certificado) falla('A este emisor le falta cargar el certificado (Ajustes → Facturación electrónica).');
  const entorno: Entorno = emisor.entorno === 'produccion' ? 'produccion' : 'homologacion';
  const cuit = soloDigitos(emisor.cuit), pto = +emisor.pto_venta;
  const clave = String(cuerpo.clave || '');
  if (!/^[0-9a-f-]{36}$/i.test(clave)) falla('Falta la clave del intento (recargá la página y probá de nuevo).');

  // 1) El mismo intento reintentado (doble clic, se cortó la respuesta): no se emite otra vez
  const { data: previo } = await admin.from('comprobantes_arca').select('*').eq('clave', clave).maybeSingle();
  if (previo) {
    let p = previo;
    if (p.estado === 'pendiente') p = await resolverPendiente(admin, emisor, cred, p);
    if (p.estado === 'emitido') return publico(p);
    if (p.estado === 'error') await admin.from('comprobantes_arca').update({ clave: null }).eq('id', p.id);   // no se emitió: se vuelve a intentar desde cero
    else falla('La factura sigue en proceso de confirmación con ARCA. No la repitas: esperá un minuto y volvé a tocar Emitir, que se verifica sola.');
  }

  // 3) Receptor
  const r = cuerpo.receptor ?? {};
  const docTipo = Number(r.doc_tipo), condIva = Number(r.cond_iva);
  let docNro = soloDigitos(r.doc_nro);
  if (![80, 96, 99].includes(docTipo)) falla('Elegí el tipo de documento del cliente.');
  if (!COND_IVA_RECEPTOR.includes(condIva)) falla('Elegí la condición frente al IVA del cliente.');
  if (docTipo === 99) { docNro = '0'; if (condIva !== 5) falla('Un consumidor final sin identificar va con condición "Consumidor final".'); }
  else if (docTipo === 80 && !cuitValido(docNro)) falla('El CUIT del cliente no es válido.');
  else if (docTipo === 96 && !/^\d{6,9}$/.test(docNro)) falla('El DNI del cliente no es válido.');
  const nombre = String(r.nombre || '').trim().slice(0, 100) || (docTipo === 99 ? 'Consumidor Final' : '');
  const domicilio = String(r.domicilio || '').trim().slice(0, 200);
  const condVenta = CONDICIONES_VENTA.includes(String(cuerpo.condicion_venta)) ? String(cuerpo.condicion_venta) : 'Contado';
  // Tipo de comprobante: Monotributo emite C; Responsable Inscripto emite A (a Responsables Inscriptos y Monotributistas) o B (al resto)
  const tipoCbte = tipoComprobante(emisor.condicion, condIva);
  if (tipoCbte === 1 && !(docTipo === 80 && cuitValido(docNro))) falla('La Factura A necesita el CUIT del cliente (es Responsable Inscripto o Monotributista).');

  // 1b) Otro comprobante de este emisor todavía en curso: o se resuelve (si quedó colgado, se le pregunta a ARCA) o hay que esperar.
  //      Va antes de controlar duplicados: un intento anterior que se cortó puede haber quedado autorizado.
  const { data: enCurso } = await admin.from('comprobantes_arca').select('*').eq('emisor_id', emisor.id).eq('entorno', entorno).eq('pto_venta', pto).eq('tipo_cbte', tipoCbte).eq('estado', 'pendiente');
  for (const e of enCurso ?? []) { const x = await resolverPendiente(admin, emisor, cred, e); if (x.estado === 'pendiente') falla('Hay otra factura emitiéndose en este momento. Esperá unos segundos y probá de nuevo.'); }

  // 2) Qué se factura: los montos salen de la base, no de lo que mande la pantalla
  const pedidos: any[] = Array.isArray(cuerpo.items) ? cuerpo.items : [];
  if (!pedidos.length || pedidos.length > 100) falla('Elegí qué comprobantes se facturan.');
  const clavesVistas = new Set<string>(); const items: { origen: keyof typeof TABLAS; id: number; monto: number; cliente_id: number | null; detalle: any }[] = [];
  for (const p of pedidos) {
    const origen = String(p?.origen) as keyof typeof TABLAS, id = Number(p?.id);
    if (!(origen in TABLAS) || !Number.isInteger(id) || id <= 0) falla('Hay un comprobante que no se reconoce.');
    if (clavesVistas.has(`${origen}${id}`)) falla('Hay un comprobante repetido.');
    clavesVistas.add(`${origen}${id}`);
    const campos = origen === 'venta' ? 'id, cliente_id, total, anulada, facturacion' : origen === 'service' ? 'id, cliente_id, total_cobrado, estado, facturacion' : 'id, cliente_id, tipo, recargo, anulado, facturacion';
    const { data: r } = await admin.from(TABLAS[origen]).select(campos).eq('id', id).maybeSingle();
    if (!r) falla(`No se encontró ${origen === 'venta' ? 'la venta' : origen === 'service' ? 'el service' : 'el cobro'} #${id}.`);
    if (r.facturacion !== 'pendiente') falla(`${origen === 'venta' ? 'La venta' : origen === 'service' ? 'El service' : 'El cobro'} #${id} no está pendiente de facturar.`);
    const det = p.detalle != null ? detalleLibre(p.detalle) : null;
    if (p.detalle != null && !det) falla(`El detalle de ${origen === 'venta' ? 'la venta' : origen === 'service' ? 'el service' : 'el cobro'} #${id} no es válido: cada línea necesita descripción y cantidad, y el total tiene que ser mayor que cero.`);
    let monto = 0;
    if (origen === 'venta') { if (r.anulada) falla(`La venta #${id} está anulada.`); monto = +r.total; }
    else if (origen === 'service') { if (r.estado !== 'entregado') falla(`El service #${id} todavía no se entregó.`); monto = +r.total_cobrado; }
    else {
      if (r.tipo !== 'pago' || r.anulado || !(+r.recargo > 0)) falla(`El cobro #${id} no tiene un recargo para facturar.`);
      monto = Math.round(Number(p.monto) * 100) / 100;
      if (!det && (!(monto > 0) || monto > +r.recargo + 0.009)) falla(`El monto a facturar del cobro #${id} no es válido.`);
    }
    if (det) monto = det.total;   // se factura lo que dice el detalle
    monto = Math.round(monto * 100) / 100;
    if (!(monto > 0)) falla(`${origen === 'venta' ? 'La venta' : 'El service'} #${id} no tiene un importe para facturar.`);
    items.push({ origen, id, monto, cliente_id: r.cliente_id ?? null, detalle: det ? det.lineas : null });
  }
  if (new Set(items.map(i => i.cliente_id ?? 0)).size > 1) falla('Solo se pueden juntar en una factura comprobantes del mismo cliente.');
  // ya facturado con ARCA (por si la pantalla estaba desactualizada). Solo cuentan las del mismo entorno: las de prueba no
  // impiden la factura real. En pruebas se puede repetir la misma venta; solo se frena si hay una en curso.
  const { data: yaFact } = await admin.from('comprobante_items').select('origen, origen_id, comprobantes_arca!inner(estado, tipo_cbte, entorno)')
    .in('origen_id', items.map(i => i.id)).in('comprobantes_arca.estado', entorno === 'produccion' ? ['pendiente', 'emitido'] : ['pendiente'])
    .in('comprobantes_arca.tipo_cbte', [1, 6, 11]).eq('comprobantes_arca.entorno', entorno);
  const dup = (yaFact ?? []).find((y: any) => items.some(i => i.origen === y.origen && i.id === y.origen_id));
  if (dup) {
    const que = `${dup.origen === 'venta' ? 'La venta' : dup.origen === 'service' ? 'El service' : 'El cobro'} #${dup.origen_id}`;
    falla(dup.comprobantes_arca?.estado === 'pendiente' ? `${que} tiene una factura en proceso de confirmación con ARCA. Esperá un minuto y volvé a intentar.` : `${que} ya tiene una factura de ARCA.`);
  }
  let total = Math.round(items.reduce((s, i) => s + i.monto, 0) * 100) / 100;
  // Factura A y B: el IVA se calcula sobre las líneas (cada una trae su alícuota o si es exenta / no gravada); los importes negativos
  // (descuentos, bonificaciones) bajan el total de todas las demás en proporción. Los precios son finales (con IVA incluido).
  let calc: any = null;
  if (esRI) {
    const lineasRI = items.flatMap(i => i.detalle ?? falla('Falta el detalle con el IVA de cada línea: recargá la pantalla y probá de nuevo.'));
    if (lineasRI.some((l: any) => !l.iva)) falla('Falta el IVA de alguna línea.');
    try {
      const sep = separarDescuentos(lineasRI.map((l: any) => ({ cant: l.cant, precio: l.precio, iva: l.iva })));
      calc = calcularIva(sep.lineas, { descuento: sep.descuento, totalFijo: !!cuerpo.total_fijo });
    } catch (e) { falla((e as Error).message); }
    total = calc.total;
  }

  // Concepto de la factura (1 Productos, 2 Servicios, 3 Productos y Servicios): el que se eligió en la pantalla; si no llega, se deduce
  // (con algún service entregado, "Productos y Servicios")
  const conceptoElegido = Number(cuerpo.concepto);
  const concepto = [1, 2, 3].includes(conceptoElegido) ? conceptoElegido : items.some(i => i.origen === 'service') ? 3 : 1;
  const fecha = hoyArg();

  // 5) Número: el siguiente al último autorizado en ARCA
  const tk = await ticketDe(admin, emisor.id, entorno, cred);
  const auth = authXml({ ...tk, cuit });
  const ult = leerUltimo(await llamarWsfe(entorno, 'FECompUltimoAutorizado', `${auth}<PtoVta>${pto}</PtoVta><CbteTipo>${tipoCbte}</CbteTipo>`));
  if (ult.nro == null) falla(`ARCA no informó el último número autorizado${ult.errores.length ? `: ${ult.errores.join(' · ')}` : ''}.`);
  const numero = ult.nro + 1;

  // 6) Se anota "pendiente" ANTES de pedir el CAE (si se corta la conexión, después se averigua)
  const { data: fila, error: errIns } = await admin.from('comprobantes_arca').insert({ emisor_id: emisor.id, entorno, tipo_cbte: tipoCbte, pto_venta: pto, numero, estado: 'pendiente', fecha_cbte: fecha,
    concepto, receptor_doc_tipo: docTipo, receptor_doc_nro: docNro, receptor_nombre: nombre, receptor_cond_iva: condIva, receptor_domicilio: domicilio, condicion_venta: condVenta, cliente_id: items[0].cliente_id, imp_total: total, clave,
    // Factura A y B: el desglose queda guardado (neto, IVA por alícuota...) para imprimirla y para el Libro IVA
    ...(esRI ? { imp_neto: calc.neto, imp_no_gravado: calc.noGravado, imp_exento: calc.exento, imp_iva: calc.iva, imp_tributos: calc.tributos, iva: { modo: cuerpo.total_fijo ? 'fijo' : 'exacto', porAlicuota: calc.porAlicuota } } : {}) }).select().single();
  if (errIns) { if (errIns.code === '23505') falla('Hay otra factura emitiéndose en este momento. Esperá unos segundos y probá de nuevo.'); throw errIns; }
  const { error: errItems } = await admin.from('comprobante_items').insert(items.map(i => ({ comprobante_id: fila.id, origen: i.origen, origen_id: i.id, monto: i.monto, detalle: i.detalle })));
  if (errItems) { await admin.from('comprobantes_arca').delete().eq('id', fila.id); throw errItems; }

  // 7) Pedido de CAE
  let xml: string;
  try {
    const resp = await fetch(URLS[entorno].wsfe, { method: 'POST', headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: 'http://ar.gov.afip.dif.FEV1/FECAESolicitar' },
      body: sobreWsfe('FECAESolicitar', armarSolicitud({ auth, pto, tipo: tipoCbte, numero, fecha, concepto, docTipo, docNro, condIva, total, ri: esRI ? calc : undefined })), signal: AbortSignal.timeout(45_000) });
    xml = await resp.text();
  } catch {
    return falla('No se pudo confirmar con ARCA si la factura se emitió. No la repitas: esperá un minuto y volvé a tocar Emitir, que se verifica sola.');
  }
  const c = leerCae(xml);
  const ahora = new Date().toISOString();
  if (c.resultado === 'A' && c.cae) {
    const { data: ok } = await admin.from('comprobantes_arca').update({ estado: 'emitido', cae: c.cae, cae_vto: c.vto, resultado: { observaciones: c.observaciones }, actualizado: ahora }).eq('id', fila.id).select().single();
    await marcarEmitido(admin, fila.id, pto, numero, entorno);
    return { ...publico(ok), observaciones: c.observaciones };
  }
  const motivo = [...c.errores, ...c.observaciones].join(' · ');
  if (c.resultado === 'R' || c.errores.length) {
    await admin.from('comprobantes_arca').update({ estado: 'error', error: motivo || 'ARCA rechazó el comprobante.', resultado: { observaciones: c.observaciones, errores: c.errores }, actualizado: ahora }).eq('id', fila.id);
    return falla(`ARCA no autorizó la factura: ${motivo || 'sin detalle'}`);
  }
  // respuesta que no se entiende: queda pendiente y se verifica después
  return falla('ARCA respondió algo inesperado y no se pudo confirmar la factura. No la repitas: esperá un minuto y volvé a tocar Emitir, que se verifica sola.');
}

export async function manejar(req: Request) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const usuario = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
    const { data: esAdmin, error: errAuth } = await usuario.rpc('es_usuario_activo');
    if (errAuth || !esAdmin) return json({ error: 'Sin permiso' }, 403);
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    const cuerpo: any = await req.json().catch(() => ({}));
    // Cada pedido es de un emisor (un CUIT con su certificado, su punto de venta y su entorno)
    const emisorId = Number(cuerpo.emisor_id);
    if (!Number.isInteger(emisorId) || emisorId <= 0) falla('Elegí un emisor.');
    const { data: emisor } = await admin.from('arca_emisores').select('*').eq('id', emisorId).maybeSingle();
    if (!emisor) falla('Ese emisor no existe.');
    const entorno: Entorno = emisor.entorno === 'produccion' ? 'produccion' : 'homologacion';
    const cuit = soloDigitos(emisor.cuit);
    const quitarTicket = () => admin.from('arca_tokens').delete().eq('emisor_id', emisorId).eq('entorno', entorno);
    const { data: cred } = await admin.from('arca_credenciales').select('*').eq('emisor_id', emisorId).eq('entorno', entorno).maybeSingle();

    if (cuerpo.accion === 'estado') {
      let vence: string | null = null;
      if (cred?.certificado) { try { vence = revisarCertificado(cred.certificado, cred.clave_privada).vence.toISOString(); } catch { /* ya no sirve */ } }
      return json({ entorno, cuit_cargado: cuitValido(cuit), tiene_clave: !!cred, tiene_certificado: !!cred?.certificado, certificado_vence: vence, csr: cred && !cred.certificado ? cred.csr : null });
    }

    if (cuerpo.accion === 'generar_csr') {
      if (!cuitValido(cuit)) falla('Primero cargá y guardá un CUIT válido.');
      if (cred?.certificado && !cuerpo.forzar) falla('Ya hay un certificado cargado en este entorno. Si generás un pedido nuevo, el actual deja de servir.');
      const alias = 'gscomapp';   // el mismo nombre en pruebas y en producción, sin guiones (el alias del certificado en ARCA)
      const { clavePem, csrPem } = await generarClaveYCsr(cuit, emisor.razon_social || emisor.nombre || '', alias);
      await quitarTicket();
      const { error } = await admin.from('arca_credenciales').upsert({ emisor_id: emisorId, entorno, clave_privada: clavePem, csr: csrPem, certificado: null, actualizado: new Date().toISOString() });
      if (error) throw error;
      return json({ csr: csrPem, alias });
    }

    if (cuerpo.accion === 'guardar_certificado') {
      if (!cred) falla('Primero generá el pedido de certificado.');
      const pem = String(cuerpo.certificado || '').trim();
      const info = revisarCertificado(pem, cred.clave_privada);
      const { error } = await admin.from('arca_credenciales').update({ certificado: pem + '\n', actualizado: new Date().toISOString() }).eq('emisor_id', emisorId).eq('entorno', entorno);
      if (error) throw error;
      await quitarTicket();
      return json({ ok: true, vence: info.vence.toISOString() });
    }

    if (cuerpo.accion === 'probar') {
      if (!cuitValido(cuit)) falla('Primero cargá y guardá un CUIT válido.');
      if (!cred?.certificado) falla('Todavía no hay un certificado cargado en este entorno.');
      const dummy = await llamarWsfe(entorno, 'FEDummy', '');
      const servidores = ['AppServer', 'DbServer', 'AuthServer'].map(t => etiqueta(dummy, t));
      if (servidores.some(s => s !== 'OK')) falla('Los servidores de ARCA no están respondiendo bien en este momento. Probá más tarde.');
      const tk = await ticketDe(admin, emisorId, entorno, cred);
      const xml = await llamarWsfe(entorno, 'FEParamGetPtosVenta', authXml({ ...tk, cuit }));
      const errores = erroresWsfe(xml);
      const puntos = leerPuntosVenta(xml);
      if (errores.length && !puntos.length) {
        if (errores.some(e => /^602/.test(e))) return json({ ok: true, entorno, puntos: [], aviso: 'La conexión con ARCA funciona, pero este CUIT no tiene ningún punto de venta habilitado para facturar desde un sistema propio.' });
        falla(`ARCA respondió: ${errores.join(' · ')}`);
      }
      return json({ ok: true, entorno, puntos });
    }

    // Datos de un CUIT según el padrón de ARCA (con el certificado de este emisor). Solo consulta: no guarda nada.
    if (cuerpo.accion === 'padron') {
      const id = soloDigitos(cuerpo.cuit);
      if (!cuitValido(id)) falla('El CUIT no es válido.');
      if (!cuitValido(cuit)) falla('Primero cargá y guardá un CUIT válido para este emisor.');
      if (!cred?.certificado) falla('Este emisor todavía no tiene un certificado cargado en este entorno.');
      const tk = await ticketDe(admin, emisorId, entorno, cred, SERVICIO_PADRON);
      const r = leerPadron(await postXml(URLS[entorno].padron, sobrePadron({ ...tk, cuit }, id), ''));
      if ('error' in r) falla(/no existe/i.test(r.error!) ? 'ARCA no tiene registrado ese CUIT.' : `ARCA respondió: ${r.error}`);
      // Padrón A13: todos los domicilios, y el nombre si la constancia vino con observaciones y sin él.
      // Si falla, la consulta sirve igual con lo que trajo la constancia.
      try {
        const tk13 = await ticketDe(admin, emisorId, entorno, cred, SERVICIO_PADRON_A13);
        const r13 = leerPadronA13(await postXml(URLS[entorno].padronA13, sobrePadronA13({ ...tk13, cuit }, id), ''));
        if ('error' in r13) r.avisos.push(`No se pudieron traer todos los datos: ${r13.error}`);
        else {
          r.nombre = r.nombre || r13.nombre; r.domicilio = r.domicilio || r13.domicilio; r.estado = r.estado || r13.estado;
          r.domicilios = unirDomicilios(r.domicilios, r13.domicilios);
        }
      } catch (e) {
        if (!(e instanceof ErrorUsuario)) throw e;
        return json({ ok: true, cuit: id, ...r, falta_a13: e.message });
      }
      return json({ ok: true, cuit: id, ...r });
    }

    // Le pregunta a ARCA por un comprobante ya emitido (en el entorno en que se emitió) y lo compara con lo guardado. Solo consulta.
    if (cuerpo.accion === 'verificar') {
      const { data: c } = await admin.from('comprobantes_arca').select('*').eq('id', Number(cuerpo.comprobante_id)).eq('emisor_id', emisorId).maybeSingle();
      if (!c) falla('No se encontró ese comprobante.');
      if (!c.numero) falla('Ese comprobante no llegó a tener número.');
      const ent: Entorno = c.entorno === 'produccion' ? 'produccion' : 'homologacion';
      const { data: credC } = await admin.from('arca_credenciales').select('*').eq('emisor_id', emisorId).eq('entorno', ent).maybeSingle();
      if (!credC?.certificado) falla(`Este emisor ya no tiene el certificado del entorno ${ent === 'produccion' ? 'real' : 'de pruebas'}, con el que se emitió: no se puede consultar.`);
      const tk = await ticketDe(admin, emisorId, ent, credC);
      const xml = await llamarWsfe(ent, 'FECompConsultar', `${authXml({ ...tk, cuit })}<FeCompConsReq><CbteTipo>${c.tipo_cbte}</CbteTipo><CbteNro>${c.numero}</CbteNro><PtoVta>${c.pto_venta}</PtoVta></FeCompConsReq>`);
      const r = leerConsulta(xml);
      const coincide = r.existe && r.resultado !== 'R' && String(r.cae) === String(c.cae) && Math.abs(r.total - +c.imp_total) < 0.005;
      return json({ ok: true, entorno: ent, numero: numeroCompleto(c.pto_venta, c.numero), guardado: { cae: c.cae, total: +c.imp_total, fecha: c.fecha_cbte, docTipo: c.receptor_doc_tipo, docNro: c.receptor_doc_nro },
        arca: { existe: r.existe, resultado: r.resultado, cae: r.cae, vto: r.vto, total: r.total, fecha: r.fecha, docTipo: r.docTipo, docNro: r.docNro, errores: r.errores }, coincide });
    }

    if (cuerpo.accion === 'emitir') {
      const { data: u } = await usuario.auth.getUser();
      return json({ ok: true, comprobante: await emitirFactura(admin, emisor, cred, cuerpo, u?.user?.id ?? null) });
    }

    return json({ error: 'Acción desconocida' }, 400);
  } catch (e) {
    if (e instanceof ErrorUsuario) return json({ error: e.message }, 400);
    console.error(e);
    return json({ error: 'No se pudo completar la operación con ARCA. Probá de nuevo.' }, 500);
  }
}

if (typeof Deno !== 'undefined' && Deno.serve && !(globalThis as any).__PRUEBAS_ARCA) Deno.serve(manejar);
