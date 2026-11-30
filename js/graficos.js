// =====================================================================
// GScom — gráficos de evolución, dibujados a mano en SVG (sin librerías).
// Pautas: un solo eje por gráfico, columnas finas con la punta redondeada y 2 px de aire entre tramos,
// líneas de 2 px, grilla finita, leyenda cuando hay 2 o más series, ventanita con los valores al pasar
// el mouse o al enfocar con el teclado (siempre existe también la vista en tabla), y colores validados.
// =====================================================================

export const GRANULARIDADES = [['dia', 'Diario'], ['sem', 'Semanal'], ['mes', 'Mensual'], ['tri', 'Trimestral'], ['anio', 'Anual']];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MESES_LARGO = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const p2 = n => String(n).padStart(2, '0');

// ---------- Períodos ----------
export function inicioPeriodo(fecha, g) {
  const d = new Date(fecha); d.setHours(0, 0, 0, 0);
  if (g === 'dia') return d;
  if (g === 'sem') { d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; }   // la semana empieza el lunes
  if (g === 'mes') return new Date(d.getFullYear(), d.getMonth(), 1);
  if (g === 'tri') return new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3, 1);
  return new Date(d.getFullYear(), 0, 1);
}
function siguiente(d, g) {
  const y = d.getFullYear(), m = d.getMonth(), dia = d.getDate();
  return g === 'dia' ? new Date(y, m, dia + 1) : g === 'sem' ? new Date(y, m, dia + 7) : g === 'mes' ? new Date(y, m + 1, 1) : g === 'tri' ? new Date(y, m + 3, 1) : new Date(y + 1, 0, 1);
}
const dm = d => `${p2(d.getDate())}/${p2(d.getMonth() + 1)}`;
const dmy = d => `${dm(d)}/${d.getFullYear()}`;
function etiquetas(ini, fin, g) {
  const ultimo = new Date(fin.getFullYear(), fin.getMonth(), fin.getDate() - 1);
  if (g === 'dia') return [dm(ini), ini.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })];
  if (g === 'sem') return [dm(ini), `Semana del ${dm(ini)} al ${dmy(ultimo)}`];
  if (g === 'mes') return [`${MESES[ini.getMonth()]} ${String(ini.getFullYear()).slice(2)}`, `${MESES_LARGO[ini.getMonth()][0].toUpperCase()}${MESES_LARGO[ini.getMonth()].slice(1)} ${ini.getFullYear()}`];
  if (g === 'tri') { const t = Math.floor(ini.getMonth() / 3) + 1; return [`T${t} ${String(ini.getFullYear()).slice(2)}`, `${t}.º trimestre ${ini.getFullYear()} (${MESES[ini.getMonth()]}–${MESES[ini.getMonth() + 2]})`]; }
  return [String(ini.getFullYear()), String(ini.getFullYear())];
}
// Lista de períodos que cubre desde → hasta (incluye los vacíos, así el eje del tiempo no tiene saltos)
export function generarPeriodos(desde, hasta, g) {
  const out = []; let ini = inicioPeriodo(desde, g);
  while (ini <= hasta) {
    const fin = siguiente(ini, g), [corta, larga] = etiquetas(ini, fin, g);
    out.push({ ini, fin, t0: ini.getTime(), t1: fin.getTime(), corta, larga, parcial: ini < desde || fin > hasta });
    ini = fin;
  }
  return out;
}
// Si hay demasiados períodos para que se lea bien, pasa al siguiente más grande
export function granularidadLegible(desde, hasta, g, max = 120) {
  const orden = GRANULARIDADES.map(x => x[0]);
  let i = Math.max(0, orden.indexOf(g));
  while (i < orden.length - 1 && generarPeriodos(desde, hasta, orden[i]).length > max) i++;
  return orden[i];
}
export function indiceDe(periodos, fecha) {
  const t = fecha instanceof Date ? fecha.getTime() : new Date(fecha).getTime();
  let a = 0, b = periodos.length - 1;
  while (a <= b) { const m = (a + b) >> 1, p = periodos[m]; if (t < p.t0) b = m - 1; else if (t >= p.t1) a = m + 1; else return m; }
  return -1;
}

// ---------- Escala y formato ----------
const nf0 = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });
// Ejes: completo hasta 10.000 y compacto después ($ 250 mil, $ 1,5 M)
export function compacto(v) {
  const a = Math.abs(v), s = v < 0 ? '−' : '';
  if (a < 10000) return `${s}$ ${nf0.format(a)}`;
  if (a < 1e6) return `${s}$ ${nf1.format(a / 1e3)} mil`;
  if (a < 1e9) return `${s}$ ${nf1.format(a / 1e6)} M`;
  return `${s}$ ${nf1.format(a / 1e9)} mil M`;
}
export const pesos = v => `${v < 0 ? '−' : ''}$ ${nf0.format(Math.abs(Math.round(v)))}`;
// Marcas "redondas" del eje (1, 2, 2,5, 5 × 10^n)
function escala(min, max, objetivo = 4) {
  if (max === min) max = min + 1;
  const bruto = (max - min) / objetivo, pot = 10 ** Math.floor(Math.log10(bruto)), f = bruto / pot;
  const paso = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pot;
  const lo = Math.floor(min / paso) * paso, hi = Math.ceil(max / paso) * paso, marcas = [];
  for (let v = lo; v <= hi + paso / 1000; v += paso) marcas.push(Math.round(v * 1e6) / 1e6);
  return { lo, hi, marcas };
}

// ---------- Dibujo ----------
const NS = 'http://www.w3.org/2000/svg';
function svgEl(tag, attrs = {}, estilo = '') {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (estilo) e.setAttribute('style', estilo);
  return e;
}
function htmlEl(tag, clase, texto) { const e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; }

// Estructura común: leyenda (si hay 2+ series), SVG y ventanita
function armar(cont, { series, alto, resumen }) {
  cont.replaceChildren();
  cont.classList.add('viz');
  if (series.length > 1) {
    const ley = htmlEl('div', 'viz-leyenda');
    series.forEach(s => { const it = htmlEl('span'); const sw = htmlEl('i'); sw.style.background = s.color; it.append(sw, document.createTextNode(s.nombre)); ley.append(it); });
    cont.append(ley);
  }
  const W = Math.max(280, Math.round(cont.clientWidth || 600));
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${alto}`, width: W, height: alto, role: 'img', 'aria-label': resumen });
  const tip = htmlEl('div', 'viz-tip'); tip.setAttribute('role', 'status');
  cont.append(svg, tip);
  return { svg, tip, W };
}
function ejes(svg, { W, alto, m, esc, formato }) {
  const pw = W - m.l - m.r, ph = alto - m.t - m.b;
  const y = v => m.t + ph * (1 - (v - esc.lo) / (esc.hi - esc.lo));
  esc.marcas.forEach(v => {
    svg.append(svgEl('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }, `stroke:${v === 0 ? 'var(--viz-axis)' : 'var(--viz-grid)'};stroke-width:1`));
    const t = svgEl('text', { x: m.l - 8, y: y(v) + 4, 'text-anchor': 'end' }, 'fill:var(--viz-muted);font-size:11px');
    t.textContent = formato(v); svg.append(t);
  });
  return { pw, ph, y };
}
function etiquetasX(svg, { periodos, m, pw, alto }) {
  const banda = pw / periodos.length, paso = Math.max(1, Math.ceil(54 / banda));
  periodos.forEach((p, i) => {
    if (i % paso) return;
    const t = svgEl('text', { x: m.l + banda * (i + 0.5), y: alto - 9, 'text-anchor': 'middle' }, 'fill:var(--viz-muted);font-size:11px');
    t.textContent = p.corta; svg.append(t);
  });
  return banda;
}
// Ventanita: encabezado (período), una fila por serie (valor fuerte + nombre) y, si se pide, el total
function mostrarTip(cont, tip, { periodo, filas, total, extras = [], x, W }) {
  tip.replaceChildren();
  const h = htmlEl('div', 'viz-tip-h', periodo.larga); tip.append(h);
  if (periodo.parcial) tip.append(htmlEl('div', 'viz-tip-n', 'período incompleto'));
  filas.forEach(f => {
    const r = htmlEl('div', 'viz-tip-r'); const k = htmlEl('span', 'viz-key'); k.style.background = f.color;
    r.append(k, htmlEl('b', 'v', f.valor), htmlEl('span', 'n', f.nombre)); tip.append(r);
  });
  if (total) { const r = htmlEl('div', 'viz-tip-r viz-tip-t'); r.append(htmlEl('b', 'v', total.valor), htmlEl('span', 'n', total.nombre)); tip.append(r); }
  extras.forEach(t => tip.append(htmlEl('div', 'viz-tip-n', t)));
  tip.style.opacity = '1';
  const w = tip.offsetWidth, izq = x + 14 + w > W ? x - w - 14 : x + 14;
  tip.style.left = `${Math.max(0, izq)}px`; tip.style.top = '30px';
}
const ocultarTip = tip => { tip.style.opacity = '0'; };

// Columnas: una serie (puede tener valores negativos) o varias apiladas (valores positivos)
export function dibujarColumnas(cont, { periodos, series, formato = pesos, alto = 270, totalNombre = 'Total', resumen = '', extras = null }) {
  const redibujar = () => dibujarColumnas(cont, { periodos, series, formato, alto, totalNombre, resumen, extras });
  observar(cont, redibujar);
  const { svg, tip, W } = armar(cont, { series, alto, resumen });
  const apilado = series.length > 1, n = periodos.length;
  const totales = periodos.map((_, i) => series.reduce((s, x) => s + Math.max(0, x.valores[i]), 0));
  const max = Math.max(0, ...(apilado ? totales : series[0].valores)), min = Math.min(0, ...(apilado ? [0] : series[0].valores));
  const esc = escala(min, max || 1);
  const m = { t: 12, r: 12, b: 30, l: 62 };
  const { pw, y } = ejes(svg, { W, alto, m, esc, formato: compacto });
  const banda = etiquetasX(svg, { periodos, m, pw, alto }), bw = Math.max(2, Math.min(24, banda * 0.66));
  const fondo = svgEl('rect', { y: m.t, height: alto - m.t - m.b, width: banda, rx: 4 }, 'fill:var(--viz-hover);opacity:0'); svg.append(fondo);
  const r = Math.min(4, bw / 2);
  periodos.forEach((p, i) => {
    const x = m.l + banda * (i + 0.5) - bw / 2;
    let base = 0;
    series.forEach((s, k) => {
      const v = Math.max(0, apilado ? s.valores[i] : s.valores[i] > 0 ? s.valores[i] : 0);
      const neg = !apilado && s.valores[i] < 0;
      if (!v && !neg) return;
      const a = neg ? 0 : base, b = neg ? s.valores[i] : base + v;
      let yTop = y(Math.max(a, b)), yBot = y(Math.min(a, b));
      if (k > 0 && apilado && yBot - yTop > 4) yBot -= 2;          // 2 px de aire entre tramos
      const h = yBot - yTop; if (h <= 0.5) { base += v; return; }
      const ultimo = !apilado || series.slice(k + 1).every(z => !(z.valores[i] > 0));
      const rr = Math.min(r, h);
      let d;
      if (!ultimo) d = `M${x},${yBot}V${yTop}H${x + bw}V${yBot}Z`;
      else if (neg) d = `M${x},${yTop}H${x + bw}V${yBot - rr}Q${x + bw},${yBot} ${x + bw - rr},${yBot}H${x + rr}Q${x},${yBot} ${x},${yBot - rr}Z`;
      else d = `M${x},${yBot}V${yTop + rr}Q${x},${yTop} ${x + rr},${yTop}H${x + bw - rr}Q${x + bw},${yTop} ${x + bw},${yTop + rr}V${yBot}Z`;
      svg.append(svgEl('path', { d }, `fill:${s.color}`));
      base += v;
    });
  });
  // zonas de hover/foco: más grandes que la marca (toda la banda)
  periodos.forEach((p, i) => {
    const cx = m.l + banda * (i + 0.5);
    const filas = series.map(s => ({ color: s.color, nombre: s.nombre, valor: formato(s.valores[i]) }));
    const total = apilado ? { nombre: totalNombre, valor: formato(totales[i]) } : null;
    const hit = svgEl('rect', { x: cx - banda / 2, y: m.t, width: banda, height: alto - m.t - m.b, tabindex: 0, 'aria-label': `${p.larga}: ${filas.map(f => `${f.nombre} ${f.valor}`).join(', ')}` }, 'fill:transparent;outline:none');
    const on = () => { fondo.setAttribute('x', cx - banda / 2); fondo.style.opacity = '1'; mostrarTip(cont, tip, { periodo: p, filas, total, extras: extras ? extras(i) : [], x: cx, W }); };
    const off = () => { fondo.style.opacity = '0'; ocultarTip(tip); };
    hit.addEventListener('pointerenter', on); hit.addEventListener('pointermove', on); hit.addEventListener('pointerleave', off);
    hit.addEventListener('focus', on); hit.addEventListener('blur', off);
    svg.append(hit);
  });
}

// Línea con área suave (una serie): cruz vertical que se pega al período más cercano y valor directo al final
export function dibujarLinea(cont, { periodos, serie, formato = pesos, alto = 270, resumen = '' }) {
  const redibujar = () => dibujarLinea(cont, { periodos, serie, formato, alto, resumen });
  observar(cont, redibujar);
  const series = [serie];
  const { svg, tip, W } = armar(cont, { series, alto, resumen });
  const vals = serie.valores, n = periodos.length;
  const esc = escala(Math.min(0, ...vals), Math.max(1, ...vals));
  const m = { t: 16, r: 16, b: 30, l: 62 };
  const { pw, y } = ejes(svg, { W, alto, m, esc, formato: compacto });
  const banda = etiquetasX(svg, { periodos, m, pw, alto });
  const px = i => m.l + banda * (i + 0.5);
  const pts = vals.map((v, i) => [px(i), y(v)]);
  if (n > 1) {
    svg.append(svgEl('path', { d: `M${pts.map(p => p.join(',')).join('L')}L${px(n - 1)},${y(0)}L${px(0)},${y(0)}Z` }, `fill:${serie.color};opacity:.10`));
    svg.append(svgEl('path', { d: `M${pts.map(p => p.join(',')).join('L')}`, fill: 'none' }, `stroke:${serie.color};stroke-width:2;stroke-linejoin:round;stroke-linecap:round`));
  }
  const cruz = svgEl('line', { y1: m.t, y2: alto - m.b }, 'stroke:var(--viz-axis);stroke-width:1;opacity:0'); svg.append(cruz);
  const punto = svgEl('circle', { r: 4 }, `fill:${serie.color};stroke:var(--viz-surface);stroke-width:2;opacity:0`); svg.append(punto);
  // valor directo en el último punto (el resto está en el eje, la ventanita y la tabla)
  const [ux, uy] = pts[n - 1];
  svg.append(svgEl('circle', { cx: ux, cy: uy, r: 4 }, `fill:${serie.color};stroke:var(--viz-surface);stroke-width:2`));
  const et = svgEl('text', { x: Math.min(ux, W - m.r), y: uy - 10, 'text-anchor': ux > W - 90 ? 'end' : 'middle' }, 'fill:var(--viz-ink);font-size:12px;font-weight:600');
  et.textContent = formato(vals[n - 1]); svg.append(et);
  periodos.forEach((p, i) => {
    const cx = px(i);
    const filas = [{ color: serie.color, nombre: serie.nombre, valor: formato(vals[i]) }];
    const hit = svgEl('rect', { x: cx - banda / 2, y: m.t, width: banda, height: alto - m.t - m.b, tabindex: 0, 'aria-label': `${p.larga}: ${serie.nombre} ${filas[0].valor}` }, 'fill:transparent;outline:none');
    const on = () => { cruz.setAttribute('x1', cx); cruz.setAttribute('x2', cx); cruz.style.opacity = '1'; punto.setAttribute('cx', cx); punto.setAttribute('cy', y(vals[i])); punto.style.opacity = '1'; mostrarTip(cont, tip, { periodo: p, filas, x: cx, W }); };
    const off = () => { cruz.style.opacity = '0'; punto.style.opacity = '0'; ocultarTip(tip); };
    hit.addEventListener('pointerenter', on); hit.addEventListener('pointermove', on); hit.addEventListener('pointerleave', off);
    hit.addEventListener('focus', on); hit.addEventListener('blur', off);
    svg.append(hit);
  });
}

// Vuelve a dibujar cuando cambia el ancho del contenedor (girar el celular, achicar el menú)
function observar(cont, redibujar) {
  cont.__redibujar = redibujar;
  if (cont.__ro || !window.ResizeObserver) return;
  let ancho = cont.clientWidth;
  cont.__ro = new ResizeObserver(() => {
    if (!cont.isConnected) { cont.__ro.disconnect(); return; }
    if (Math.abs(cont.clientWidth - ancho) < 2) return;
    ancho = cont.clientWidth; cont.__redibujar();
  });
  cont.__ro.observe(cont);
}
