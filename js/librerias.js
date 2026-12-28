// Librerías de terceros guardadas en libs/ (ver libs/README.md): la app no depende de un CDN para funcionar.
// Se cargan como <script> clásico, una sola vez, cuando hacen falta; devuelve el objeto global que define cada una.
const pedidas = {};
export function libreria(archivo, nombre) {
  if (window[nombre]) return Promise.resolve(window[nombre]);
  return pedidas[archivo] ??= new Promise((ok, mal) => {
    const s = document.createElement('script');
    s.src = new URL(`../libs/${archivo}`, import.meta.url).href;
    s.onload = () => ok(window[nombre]);
    s.onerror = () => { delete pedidas[archivo]; s.remove(); mal(new Error('No se pudo cargar una parte de la app. Revisá la conexión a internet y probá de nuevo.')); };
    document.head.appendChild(s);
  });
}
