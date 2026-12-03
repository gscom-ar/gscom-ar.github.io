// Pruebas del cálculo de IVA (js/iva.js): casos concretos y miles de comprobantes al azar. Se corre con:  node tools/prueba-iva.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const aqui = path.dirname(fileURLToPath(import.meta.url));
const I = await import('data:text/javascript;base64,' + Buffer.from(fs.readFileSync(path.join(aqui, '../js/iva.js'), 'utf8')).toString('base64'));
let fallas = 0;
const ok = (c, m) => { console.log(c ? 'OK   ' : 'FALLA', m); if (!c) { fallas++; process.exitCode = 1; } };
const casi = (a, b) => Math.abs(a - b) < 1e-9;
const G = (pct = 21) => ({ tipo: 'gravado', alicuota: pct });

// ---- casos concretos ----
let r = I.calcularIva([{ cant: 1, precio: 121, iva: G() }]);
ok(r.neto === 100 && r.iva === 21 && r.total === 121 && r.redondeo === 0, '121 al 21% → neto 100, IVA 21, exacto');
r = I.calcularIva([{ cant: 2, precio: 60.5, iva: G() }]);
ok(r.neto === 100 && r.iva === 21 && r.total === 121, '2 × 60,50 al 21%');
r = I.calcularIva([{ cant: 1, precio: 110.5, iva: G(10.5) }]);
ok(r.neto === 100 && r.iva === 10.5 && r.total === 110.5 && r.porAlicuota[0].id === 4, '110,50 al 10,5% → neto 100, IVA 10,50 (id 4)');
r = I.calcularIva([{ cant: 1, precio: 100, iva: G() }]);
ok(Math.abs(r.total - 100) <= 0.01 + 1e-9 && casi(r.neto + r.iva, r.total) && Math.abs(r.redondeo) <= 0.01 + 1e-9, `100,00 al 21% no parte exacto: neto ${r.neto}, IVA ${r.iva}, total ${r.total} (redondeo ${r.redondeo})`);
r = I.calcularIva([{ cant: 1, precio: 100, iva: G() }, { cant: 1, precio: 50, iva: { tipo: 'exento' } }, { cant: 1, precio: 30, iva: { tipo: 'no_gravado' } }, { cant: 1, precio: 110.5, iva: G(10.5) }]);
ok(r.exento === 50 && r.noGravado === 30 && r.porAlicuota.length === 2 && casi(r.total, r.neto + r.iva + r.exento + r.noGravado), 'mezcla 21 % + 10,5 % + exento + no gravado');
// descuento global repartido entre grupos
r = I.calcularIva([{ cant: 1, precio: 121, iva: G() }, { cant: 1, precio: 110.5, iva: G(10.5) }, { cant: 1, precio: 100, iva: { tipo: 'exento' } }], { descuento: 33.1 });
ok(casi(r.lineas.reduce((s, l) => s + l.descuento, 0), 33.1), 'el descuento se reparte sin perder centavos');
ok(Math.abs(r.total - (331.5 - 33.1)) <= 0.02 + 1e-9, `total con descuento ≈ ${331.5 - 33.1}: ${r.total}`);
// tributos
r = I.calcularIva([{ cant: 1, precio: 121, iva: G() }], { tributos: [{ id: 7, desc: 'Perc. IIBB Santa Fe', base: 100, alicuota: 3 }, { id: 99, desc: 'Tasa', base: 0, alicuota: 0, importe: 5 }] });
ok(r.tributos === 8 && r.total === 129 && r.tributosDetalle[0].importe === 3, 'tributos: percepción 3% sobre 100 + tasa fija 5 → total 129');
// errores
const falla = fn => { try { fn(); return null; } catch (e) { return e.message; } };
ok(/alícuota/.test(falla(() => I.calcularIva([{ cant: 1, precio: 10, iva: G(15) }])) || ''), 'alícuota inexistente → error');
ok(/descuento/.test(falla(() => I.calcularIva([{ cant: 1, precio: 10, iva: G() }], { descuento: 11 })) || ''), 'descuento mayor al total → error');
ok(/líneas/.test(falla(() => I.calcularIva([])) || ''), 'sin líneas → error');
ok(/cantidad/.test(falla(() => I.calcularIva([{ cant: 0, precio: 10, iva: G() }])) || ''), 'cantidad 0 → error');
// tipo de comprobante
ok(I.tipoComprobante('Monotributo', 5) === 11 && I.tipoComprobante('Monotributo', 1) === 11, 'emisor Monotributo → siempre C (11)');
ok(I.tipoComprobante('Responsable Inscripto', 1) === 1 && I.tipoComprobante('Responsable Inscripto', 6) === 1 && I.tipoComprobante('Responsable Inscripto', 5) === 6 && I.tipoComprobante('Responsable Inscripto', 4) === 6, 'RI → A para RI y Monotributo; B para consumidor final y exento');
ok(I.NOTAS[1].credito === 3 && I.NOTAS[6].credito === 8 && I.NOTAS[11].credito === 13 && I.NOTAS[1].debito === 2 && I.NOTAS[6].debito === 7, 'notas de crédito y débito: A 3/2, B 8/7, C 13/12');
// partición exacta cuando existe, para muchos totales
let sinExacto = 0, total = 0;
for (let c = 100; c <= 300000; c += 7) { const { base, iva } = I.dividirIva(c, 21); total++; if (base + iva !== c) sinExacto++; if (Math.abs(base + iva - c) > 1 || iva !== I.ivaDe(base, 21)) { ok(false, `partición inválida ${c}`); break; } }
console.log(`   (${sinExacto} de ${total} totales al 21% no tienen partición exacta; todos quedan a ≤ 1 centavo)`);

// ---- 20.000 comprobantes al azar ----
let s = 12345; const rnd = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
const pick = a => a[Math.floor(rnd() * a.length)];
const tipos = [G(21), G(21), G(10.5), G(27), G(5), G(2.5), G(0), { tipo: 'exento' }, { tipo: 'no_gravado' }];
let malos = 0, maxRed = 0;
for (let n = 0; n < 20000 && malos < 5; n++) {
  const lineas = Array.from({ length: 1 + Math.floor(rnd() * 8) }, () => ({ cant: pick([1, 1, 2, 3, 0.5, 1.5, 10]), precio: Math.round(rnd() * 2000000) / 100, iva: pick(tipos) })).filter(l => l.cant * l.precio > 0);
  if (!lineas.length) continue;
  const aC = x => Math.round((x + Math.sign(x) * 1e-9) * 100);
  const bruto = lineas.reduce((a, l) => a + aC(l.cant * l.precio), 0);
  const desc = rnd() < 0.4 ? Math.floor(rnd() * bruto * 0.3) / 100 : 0;
  const trib = rnd() < 0.2 ? [{ id: 7, desc: 'x', base: Math.round(rnd() * 100000) / 100, alicuota: pick([1.5, 3, 5]) }] : [];
  let r; try { r = I.calcularIva(lineas, { descuento: desc, tributos: trib }); } catch (e) { malos++; console.log('error', e.message, JSON.stringify(lineas)); continue; }
  const c = x => Math.round(x * 100);
  const sumaComp = c(r.neto) + c(r.noGravado) + c(r.exento) + c(r.iva) + c(r.tributos);
  const gravados = r.porAlicuota.filter(a => a.pct > 0).length;
  const mal = [
    sumaComp !== c(r.total) ? 'total ≠ neto+no gravado+exento+IVA+tributos' : '',
    r.porAlicuota.some(a => c(a.iva) !== I.ivaDe(c(a.base), a.pct)) ? 'IVA ≠ base × alícuota' : '',
    Math.abs(c(r.redondeo)) > gravados ? `redondeo ${r.redondeo} con ${gravados} alícuotas` : '',
    c(r.lineas.reduce((a, l) => a + l.descuento, 0)) !== c(desc) ? 'descuento mal repartido' : '',
    c(r.total) !== c(r.redondeo) + (bruto - c(desc)) + c(r.tributos) ? 'redondeo no explica la diferencia' : '',
  ].filter(Boolean);
  maxRed = Math.max(maxRed, Math.abs(c(r.redondeo)));
  if (mal.length) { malos++; console.log('MAL', mal.join('; '), JSON.stringify({ lineas, desc, trib, r })); }
}
ok(malos === 0, `20.000 comprobantes al azar cierran (total, IVA por alícuota, descuento, redondeo ≤ 1 centavo por alícuota; mayor redondeo visto: ${maxRed} centavo/s)`);
console.log(fallas ? `\n${fallas} FALLAS` : '\ntodo en orden');

// ---- modo "total fijo": el total nunca se mueve ----
let m2 = 0, difIva = 0;
for (let n = 0; n < 20000 && m2 < 5; n++) {
  const lineas = Array.from({ length: 1 + Math.floor(rnd() * 6) }, () => ({ cant: pick([1, 1, 2, 3, 0.5, 10]), precio: Math.round(rnd() * 2000000) / 100, iva: pick(tipos) })).filter(l => l.cant * l.precio > 0);
  if (!lineas.length) continue;
  const aC = x => Math.round((x + Math.sign(x) * 1e-9) * 100), bruto = lineas.reduce((a, l) => a + aC(l.cant * l.precio), 0);
  const desc = rnd() < 0.4 ? Math.floor(rnd() * bruto * 0.3) / 100 : 0;
  const r = I.calcularIva(lineas, { descuento: desc, totalFijo: true }), c = x => Math.round(x * 100);
  const malo = [c(r.total) !== bruto - c(desc) ? 'total movido' : '', c(r.redondeo) !== 0 ? 'redondeo ≠ 0' : '',
    c(r.neto) + c(r.noGravado) + c(r.exento) + c(r.iva) !== c(r.total) ? 'no suma' : '',
    r.porAlicuota.some(a => Math.abs(c(a.iva) - I.ivaDe(c(a.base), a.pct)) > 1) ? 'IVA a más de 1 centavo de base × alícuota' : ''].filter(Boolean);
  r.porAlicuota.forEach(a => { difIva = Math.max(difIva, Math.abs(c(a.iva) - I.ivaDe(c(a.base), a.pct))); });
  if (malo.length) { m2++; console.log('MAL (total fijo)', malo.join('; ')); }
}
ok(m2 === 0, `modo total fijo: 20.000 comprobantes, el total no se mueve nunca y el IVA queda a ≤ ${difIva} centavo de base × alícuota`);
console.log(fallas ? `\n${fallas} FALLAS` : '\ntodo en orden (con total fijo)');

// ---- descuentos y reparto por línea (para imprimir) ----
{
  const sep = I.separarDescuentos([{ cant: 1, precio: 100 }, { cant: 2, precio: -10 }, { cant: 1, precio: 50 }]);
  ok(sep.lineas.length === 2 && sep.descuento === 20, 'separarDescuentos: las líneas negativas pasan a ser un descuento (20)');
  let malos3 = 0;
  for (let n = 0; n < 5000 && malos3 < 3; n++) {
    const lineas = Array.from({ length: 1 + Math.floor(rnd() * 6) }, () => ({ cant: pick([1, 2, 3, 0.5]), precio: Math.round(rnd() * 500000) / 100 + 0.01, iva: pick(tipos) }));
    const bruto = lineas.reduce((a, l) => a + Math.round((l.cant * l.precio + 1e-9) * 100), 0);
    const r = I.calcularIva(lineas, { descuento: rnd() < 0.4 ? Math.floor(rnd() * bruto * 0.2) / 100 : 0, totalFijo: rnd() < 0.5 }), des = I.desglosarLineas(r), c = x => Math.round(x * 100);
    const sb = des.reduce((a, l) => a + c(l.base), 0), si = des.reduce((a, l) => a + c(l.iva), 0), sn = des.reduce((a, l) => a + c(l.neto), 0);
    const gb = r.grupos.reduce((a, g) => a + c(g.base), 0), gi = r.grupos.reduce((a, g) => a + c(g.iva), 0);
    if (sb !== gb || si !== gi || des.some(l => l.base < 0 || l.iva < 0) || sn !== bruto - c(r.lineas.reduce((a, l) => a + l.descuento, 0))) { malos3++; console.log('MAL desglose', JSON.stringify({ lineas, sb, gb, si, gi })); }
  }
  ok(malos3 === 0, 'desglosarLineas: las líneas suman exacto la base y el IVA de cada grupo (5.000 comprobantes)');
}
// ---- la copia del motor en la función de ARCA tiene que estar al día ----
{
  const { execFileSync } = await import('node:child_process');
  let sincronizada = true;
  try { execFileSync(process.execPath, [path.join(aqui, 'sincronizar-motor-iva.mjs'), '--verificar'], { stdio: 'pipe' }); } catch { sincronizada = false; }
  ok(sincronizada, 'el motor de IVA de la función de ARCA es idéntico a js/iva.js (si falla: node tools/sincronizar-motor-iva.mjs)');
}
console.log(fallas ? `\n${fallas} FALLAS en total` : '\ntodo en orden');
