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
export const idAlicuota = pct => ALICUOTAS.find(a => a.pct === +pct)?.id ?? null;
export const IVA_TIPOS = ['gravado', 'exento', 'no_gravado'];

const aCent = n => { const x = +n || 0; return Math.round((x + Math.sign(x) * 1e-9) * 100); };
const aPesos = c => c / 100;
// división entera redondeando "half up" (num y den no negativos)
const redDiv = (num, den) => Math.floor((2 * num + den) / (2 * den));

// IVA de una base (en centavos) a la alícuota pct (21, 10.5, ...)
export function ivaDe(baseCent, pct) { return redDiv(baseCent * Math.round(pct * 100), 10000); }

// Parte el total de un grupo gravado (IVA incluido, en centavos) en { base, iva }.
// Por defecto (totalFijo = false) se cumple siempre iva = ivaDe(base): si el total no se puede partir exacto, el comprobante queda
// a 1 centavo del total de las líneas. Con totalFijo = true el TOTAL no se mueve nunca (iva = total − base) y en cambio el IVA puede
// diferir 1 centavo de base × alícuota; ARCA decide cuál de las dos acepta (se prueba en el entorno de pruebas).
export function dividirIva(totalCent, pct, totalFijo = false) {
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
export function prorratear(monto, pesos) {
  const suma = pesos.reduce((s, p) => s + p, 0);
  if (!suma || !monto) return pesos.map(() => 0);
  const partes = pesos.map(p => Math.floor(monto * p / suma));
  let resto = monto - partes.reduce((s, x) => s + x, 0);
  const orden = pesos.map((p, i) => [monto * p / suma - partes[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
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
export function calcularIva(lineas, opciones = {}) {
  if (!Array.isArray(lineas) || !lineas.length) throw new Error('El comprobante no tiene líneas.');
  const base = lineas.map((l, i) => {
    const tipo = l.iva?.tipo ?? 'gravado', pct = tipo === 'gravado' ? +(l.iva?.alicuota ?? 21) : 0;
    if (!IVA_TIPOS.includes(tipo)) throw new Error(`La línea ${i + 1} tiene una condición de IVA desconocida.`);
    if (tipo === 'gravado' && idAlicuota(pct) == null) throw new Error(`La línea ${i + 1} tiene una alícuota de IVA que no existe (${l.iva?.alicuota}).`);
    const cant = +l.cant, precio = +l.precio;
    if (!(cant > 0) || !Number.isFinite(precio) || precio < 0) throw new Error(`La línea ${i + 1} tiene cantidad o precio inválido.`);
    return { ...l, tipo, pct, totalCent: aCent(cant * precio) };
  });
  const bruto = base.reduce((s, l) => s + l.totalCent, 0), desc = aCent(opciones.descuento);
  if (desc < 0 || desc > bruto) throw new Error('El descuento no puede ser negativo ni mayor al total.');
  const dLinea = prorratear(desc, base.map(l => l.totalCent));
  const lineasC = base.map((l, i) => ({ ...l, descCent: dLinea[i], netoCent: l.totalCent - dLinea[i] }));

  // grupos: cada alícuota gravada, y los exentos y no gravados
  const grupos = new Map();
  for (const l of lineasC) {
    const clave = l.tipo === 'gravado' ? `g${l.pct}` : l.tipo;
    const g = grupos.get(clave) || { clave, tipo: l.tipo, pct: l.pct, totalCent: 0 };
    g.totalCent += l.netoCent; grupos.set(clave, g);
  }
  let neto = 0, iva = 0, exento = 0, noGravado = 0;
  const porAlicuota = [], salida = [];
  for (const g of [...grupos.values()].sort((a, b) => a.clave.localeCompare(b.clave, undefined, { numeric: true }))) {
    if (g.tipo === 'exento') { exento += g.totalCent; salida.push({ clave: g.clave, tipo: g.tipo, total: aPesos(g.totalCent), base: aPesos(g.totalCent), iva: 0 }); continue; }
    if (g.tipo === 'no_gravado') { noGravado += g.totalCent; salida.push({ clave: g.clave, tipo: g.tipo, total: aPesos(g.totalCent), base: aPesos(g.totalCent), iva: 0 }); continue; }
    const { base: b, iva: i } = dividirIva(g.totalCent, g.pct, !!opciones.totalFijo);
    neto += b; iva += i;
    porAlicuota.push({ id: idAlicuota(g.pct), pct: g.pct, base: aPesos(b), iva: aPesos(i) });
    salida.push({ clave: g.clave, tipo: g.tipo, pct: g.pct, total: aPesos(b + i), base: aPesos(b), iva: aPesos(i) });
  }
  const tributosL = (opciones.tributos || []).map(t => {
    const importe = t.importe != null && t.importe !== '' ? aCent(t.importe) : redDiv(aCent(t.base) * Math.round((+t.alicuota || 0) * 100), 10000);
    if (!(importe >= 0)) throw new Error('Un tributo tiene un importe inválido.');
    return { id: +t.id, desc: String(t.desc || '').trim(), base: aPesos(aCent(t.base)), alicuota: +t.alicuota || 0, importe: aPesos(importe), _c: importe };
  });
  const trib = tributosL.reduce((s, t) => s + t._c, 0);
  const total = neto + noGravado + exento + iva + trib;
  const redondeo = total - trib - (bruto - desc);
  return {
    neto: aPesos(neto), noGravado: aPesos(noGravado), exento: aPesos(exento), iva: aPesos(iva), tributos: aPesos(trib), total: aPesos(total),
    porAlicuota, grupos: salida, tributosDetalle: tributosL.map(({ _c, ...t }) => t), redondeo: aPesos(redondeo),
    lineas: lineasC.map(l => ({ desc: l.desc, cant: +l.cant, precio: +l.precio, tipo: l.tipo, pct: l.pct, total: aPesos(l.totalCent), descuento: aPesos(l.descCent), neto: aPesos(l.netoCent) })),
  };
}

// Las líneas de importe negativo (descuento, bonificación) no son un producto: se toman como un descuento sobre el total, que se reparte
// entre las demás líneas. Devuelve { lineas: las positivas, descuento: monto en pesos }.
export function separarDescuentos(lineas) {
  const pos = [], neg = [];
  for (const l of lineas) (aCent((+l.cant) * (+l.precio)) < 0 ? neg : pos).push(l);
  return { lineas: pos, descuento: aPesos(-neg.reduce((s, l) => s + aCent((+l.cant) * (+l.precio)), 0)) };
}

// Reparte la base y el IVA de cada grupo entre sus líneas (para imprimir el precio sin IVA y el IVA de cada renglón).
// Las partes suman EXACTO la base y el IVA del grupo. Devuelve las líneas del cálculo con { base, iva } agregados.
export function desglosarLineas(calc) {
  const salida = calc.lineas.map(l => ({ ...l, base: 0, iva: 0 }));
  for (const g of calc.grupos) {
    const idx = [];
    salida.forEach((l, i) => { if ((l.tipo === 'gravado' ? 'g' + l.pct : l.tipo) === g.clave) idx.push(i); });
    const pesos = idx.map(i => aCent(salida[i].neto));
    const bases = prorratear(aCent(g.base), pesos), ivas = prorratear(aCent(g.iva), pesos);
    idx.forEach((i, k) => { salida[i].base = aPesos(bases[k]); salida[i].iva = aPesos(ivas[k]); });
  }
  return salida;
}

// ---------- Tipo de comprobante ----------
// Emisor Monotributo: Factura C. Emisor Responsable Inscripto: A si el cliente es Responsable Inscripto o Monotributista, B para el resto
// (consumidor final, exento, no categorizado...). Los números son los códigos de ARCA (condición IVA del receptor).
const COND_RECEPTOR_CON_A = [1, 6, 13, 16];   // IVA Responsable Inscripto, Responsable Monotributo, Monotributista Social, Monotributo Trabajador Independiente Promovido
export function tipoComprobante(condicionEmisor, condIvaReceptor) {
  if (condicionEmisor !== 'Responsable Inscripto') return 11;
  return COND_RECEPTOR_CON_A.includes(+condIvaReceptor) ? 1 : 6;
}
// Notas de crédito y de débito de cada tipo de factura, y su letra
export const NOTAS = { 1: { credito: 3, debito: 2 }, 6: { credito: 8, debito: 7 }, 11: { credito: 13, debito: 12 } };
export const LETRA = { 1: 'A', 2: 'A', 3: 'A', 6: 'B', 7: 'B', 8: 'B', 11: 'C', 12: 'C', 13: 'C' };
export const CODIGO_FORMULARIO = { 1: '001', 2: '002', 3: '003', 6: '006', 7: '007', 8: '008', 11: '011', 12: '012', 13: '013' };
export const NOMBRE_TIPO = { 1: 'FACTURA', 2: 'NOTA DE DÉBITO', 3: 'NOTA DE CRÉDITO', 6: 'FACTURA', 7: 'NOTA DE DÉBITO', 8: 'NOTA DE CRÉDITO', 11: 'FACTURA', 12: 'NOTA DE DÉBITO', 13: 'NOTA DE CRÉDITO' };
