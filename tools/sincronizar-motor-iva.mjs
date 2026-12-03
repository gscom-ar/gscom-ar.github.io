// Copia el motor de IVA (js/iva.js) a la función de ARCA (supabase/functions/arca/index.ts), que se publica como UN solo archivo.
// El cálculo tiene que ser idéntico en la pantalla y en la función, por eso no se escribe dos veces: se edita js/iva.js y se corre
//   node tools/sincronizar-motor-iva.mjs
// (con --verificar solo comprueba que la copia esté al día; lo usa tools/prueba-iva.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGEN = path.join(raiz, 'js/iva.js'), DESTINO = path.join(raiz, 'supabase/functions/arca/index.ts');
const INI = '// ===== MOTOR DE IVA: copia de js/iva.js, la genera tools/sincronizar-motor-iva.mjs (no editar acá) =====';
const FIN = '// ===== FIN DEL MOTOR DE IVA =====';

// La función se escribe en TypeScript: el mismo código, con los parámetros marcados como "any"
const anotar = ps => {
  ps = ps.trim();
  if (!ps) return ps;
  if (ps.startsWith('{') || ps.startsWith('[')) return `${ps}: any`;
  return ps.split(',').map(p => { p = p.trim(); const m = p.match(/^(\w+)\s*(=.*)?$/); return m ? `${m[1]}: any${m[2] ? ` ${m[2]}` : ''}` : p; }).join(', ');
};
export function aTypeScript(js) {
  return js.replace(/\r\n/g, '\n')
    .replace(/^export function (\w+)\(([^)]*)\)/gm, (_, n, ps) => `export function ${n}(${anotar(ps)})`)
    .replace(/\(([^()]*)\)\s*=>/g, (_, ps) => `(${anotar(ps)}) =>`)
    .replace(/(^|[^\w.)\]'"`$])(\w+)\s*=>/gm, (_, pre, p) => `${pre}(${p}: any) =>`);
}
export function bloque() {
  const js = fs.readFileSync(ORIGEN, 'utf8');
  return `${INI}\n${aTypeScript(js).trim()}\n${FIN}`;
}
export function aplicar(ts, bloqueNuevo) {
  const a = ts.indexOf(INI), b = ts.indexOf(FIN);
  if (a < 0 || b < a) throw new Error('No encuentro las marcas del motor de IVA en la función de ARCA.');
  return ts.slice(0, a) + bloqueNuevo + ts.slice(b + FIN.length);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const ts = fs.readFileSync(DESTINO, 'utf8'), crlf = ts.includes('\r\n');
  const limpio = ts.replace(/\r\n/g, '\n'), nuevo = aplicar(limpio, bloque());
  if (process.argv.includes('--verificar')) {
    if (nuevo !== limpio) { console.error('La copia del motor de IVA en la función de ARCA está desactualizada: corré  node tools/sincronizar-motor-iva.mjs'); process.exit(1); }
    console.log('El motor de IVA de la función de ARCA está al día.');
  } else {
    fs.writeFileSync(DESTINO, crlf ? nuevo.replace(/\n/g, '\r\n') : nuevo);
    console.log(nuevo === limpio ? 'Sin cambios: ya estaba al día.' : 'Motor de IVA copiado a la función de ARCA.');
  }
}
