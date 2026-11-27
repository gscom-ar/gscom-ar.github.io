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
  homologacion: { wsaa: 'https://wsaahomo.afip.gov.ar/ws/services/LoginCms', wsfe: 'https://wswhomo.afip.gov.ar/wsfev1/service.asmx' },
  produccion: { wsaa: 'https://wsaa.afip.gov.ar/ws/services/LoginCms', wsfe: 'https://servicios1.afip.gov.ar/wsfev1/service.asmx' },
} as const;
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
const etiqueta = (xml: string, tag: string) => xml.match(new RegExp(`<(?:\\w+:)?${tag}[^>]*>([\\s\\S]*?)</(?:\\w+:)?${tag}>`))?.[1] ?? null;
const todas = (xml: string, tag: string) => [...xml.matchAll(new RegExp(`<(?:\\w+:)?${tag}[^>]*>([\\s\\S]*?)</(?:\\w+:)?${tag}>`, 'g'))].map(m => m[1]);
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
function mensajeWsaa(msg: string) {
  if (/alreadyAuthenticated/i.test(msg)) return 'ARCA indica que ya hay un acceso vigente para este certificado y no deja pedir otro hasta que venza (hasta 12 horas). Esperá un rato y probá de nuevo.';
  if (/cert\.untrusted|certificado.*no.*confi|untrusted|blacklist|bloqueado/i.test(msg)) return 'ARCA no reconoce el certificado. Revisá que lo hayas generado en el entorno correcto (el de pruebas o el real) y que sea el que devolvió ARCA.';
  if (/notAuthorized|no autorizado|computador fiscal/i.test(msg)) return 'El certificado todavía no está autorizado para facturar. En ARCA, Administrador de Relaciones de Clave Fiscal → Nueva relación: elegí el servicio "Facturación Electrónica" (WSFE) y, como representante, el alias del certificado.';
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
async function ticketDe(admin: any, emisorId: number, entorno: Entorno, cred: { certificado: string; clave_privada: string }) {
  const { data: t } = await admin.from('arca_tokens').select('*').eq('emisor_id', emisorId).eq('entorno', entorno).maybeSingle();
  if (t && new Date(t.vence).getTime() - Date.now() > 5 * 60_000) return { token: t.token as string, sign: t.sign as string };
  const resp = await postXml(URLS[entorno].wsaa, sobreLoginCms(armarLoginCms(cred.certificado, cred.clave_privada)), '');
  const r = leerLoginCms(resp);
  if ('error' in r) return falla(mensajeWsaa(r.error!));
  await admin.from('arca_tokens').upsert({ emisor_id: emisorId, entorno, token: r.token, sign: r.sign, vence: r.vence.toISOString() });
  return { token: r.token!, sign: r.sign! };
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
      const alias = `gscom-${entorno === 'produccion' ? 'prod' : 'homo'}`;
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

    return json({ error: 'Acción desconocida' }, 400);
  } catch (e) {
    if (e instanceof ErrorUsuario) return json({ error: e.message }, 400);
    console.error(e);
    return json({ error: 'No se pudo completar la operación con ARCA. Probá de nuevo.' }, 500);
  }
}

if (typeof Deno !== 'undefined' && Deno.serve && !(globalThis as any).__PRUEBAS_ARCA) Deno.serve(manejar);
