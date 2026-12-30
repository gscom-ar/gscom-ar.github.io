// Lectura de códigos de barras con la cámara del celular o la tablet.
// Usa el lector que ya trae el navegador (BarcodeDetector: Chrome en Android), así que no necesita ninguna librería.

const FORMATOS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'code_93', 'itf', 'codabar'];
const PAUSA_MISMO_CODIGO = 1500;   // ms que un código tiene que salir de cuadro para volver a contarlo

let audio = null;
function pitido(mal = false) {
  try {
    audio ??= new AudioContext();
    audio.resume();
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = mal ? 220 : 1200; o.connect(g); g.connect(audio.destination);
    g.gain.setValueAtTime(0.2, audio.currentTime); g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + (mal ? 0.35 : 0.12));
    o.start(); o.stop(audio.currentTime + (mal ? 0.35 : 0.12));
  } catch { /* sin audio */ }
  navigator.vibrate?.(mal ? [80, 60, 80] : 80);
}

// alLeer(codigo, ui) puede devolver { texto, error } para mostrar qué pasó; ui.pedirCantidad() pregunta un número sin cerrar la cámara.
// continuo: la cámara queda abierta para seguir leyendo (se cierra sola si lo leído abre un formulario).
// Devuelve una promesa que termina cuando se cierra la cámara.
export function abrirCamara({ titulo = 'Escanear código', continuo = false, alLeer }) {
  return new Promise(terminar => {
    const capa = document.createElement('div');
    capa.className = 'camara';
    capa.setAttribute('role', 'dialog'); capa.setAttribute('aria-modal', 'true'); capa.setAttribute('aria-label', 'Escanear con la cámara');
    capa.innerHTML = `
      <div class="camara-barra"><b></b><button type="button" class="btn" data-luz hidden>Luz</button><button type="button" class="btn primary" data-cerrar>${continuo ? 'Listo' : 'Cancelar'}</button></div>
      <div class="camara-info" aria-live="polite">Apuntá al código de barras</div>
      <form class="camara-cant" hidden>
        <b data-nombre></b><div class="small" data-detalle></div>
        <div class="camara-cant-fila"><input class="input" type="number" min="0" step="any" inputmode="decimal" placeholder="Cantidad">
          <button type="submit" class="btn primary">Guardar</button><button type="button" class="btn" data-saltear>Saltear</button></div>
      </form>
      <div class="camara-video"><video playsinline muted></video><div class="camara-mira"></div></div>`;
    const $c = s => capa.querySelector(s);
    $c('.camara-barra b').textContent = titulo;
    const video = $c('video'), info = $c('.camara-info'), form = $c('.camara-cant'), cant = form.querySelector('input');
    document.body.appendChild(capa);
    pitidoPreparar();

    let cerrada = false, stream = null, reloj = 0, candidato = '', leido = { codigo: '', t: 0 }, responder = null;
    const decir = (texto, error = false) => { info.textContent = texto; info.classList.toggle('error', error); };
    const contestar = v => { const r = responder; responder = null; form.hidden = true; r?.(v); };
    const ui = {
      pedirCantidad: ({ titulo, detalle = '' }) => new Promise(ok => {
        if (cerrada) return ok(null);
        responder = ok; form.hidden = false; info.textContent = '';
        form.querySelector('[data-nombre]').textContent = titulo; form.querySelector('[data-detalle]').textContent = detalle;
        cant.value = ''; cant.focus();
      }),
    };
    form.onsubmit = e => { e.preventDefault(); if (cant.value.trim() !== '') contestar(cant.value.trim()); };
    form.querySelector('[data-saltear]').onclick = () => contestar(null);

    function cerrar() {
      if (cerrada) return;
      cerrada = true; clearTimeout(reloj);
      stream?.getTracks().forEach(t => t.stop());
      contestar(null);
      removeEventListener('hashchange', cerrar); document.removeEventListener('visibilitychange', alOcultar);
      capa.remove(); terminar();
    }
    const alOcultar = () => { if (document.hidden) cerrar(); };
    addEventListener('hashchange', cerrar); document.addEventListener('visibilitychange', alOcultar);
    $c('[data-cerrar]').onclick = cerrar;

    async function leer(codigo) {
      const formularios = document.querySelectorAll('.modal-bg').length;
      let r;
      try { r = await alLeer(codigo, ui); } catch (e) { r = { texto: e.message || 'No se pudo guardar', error: true }; }
      if (cerrada) return;
      pitido(!!r?.error);
      if (!continuo || document.querySelectorAll('.modal-bg').length > formularios) return cerrar();
      decir(r?.texto || `✓ ${codigo}`, r?.error);
      leido = { codigo, t: Date.now() };
    }

    // Dos lecturas seguidas iguales antes de darlo por bueno (evita códigos mal leídos con la imagen movida)
    async function mirar(detector) {
      if (cerrada) return;
      try {
        if (video.readyState >= 2) {
          const cx = video.videoWidth / 2, cy = video.videoHeight / 2;
          const distancia = b => Math.hypot(b.boundingBox.x + b.boundingBox.width / 2 - cx, b.boundingBox.y + b.boundingBox.height / 2 - cy);
          const codigo = (await detector.detect(video)).sort((a, b) => distancia(a) - distancia(b))[0]?.rawValue?.trim();
          if (codigo && codigo === leido.codigo && Date.now() - leido.t < PAUSA_MISMO_CODIGO) leido.t = Date.now();
          else if (codigo && codigo === candidato) { candidato = ''; pitidoPreparar(); await leer(codigo); }
          else candidato = codigo || '';
        }
      } catch { /* un cuadro que no se pudo analizar: se sigue con el próximo */ }
      if (!cerrada) reloj = setTimeout(() => mirar(detector), 120);
    }

    (async () => {
      try {
        const soportados = await BarcodeDetector.getSupportedFormats();
        const formats = FORMATOS.filter(f => soportados.includes(f));
        if (!formats.length) return decir('Este dispositivo no puede leer códigos de barras con la cámara.', true);
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
        if (cerrada) return stream.getTracks().forEach(t => t.stop());
        video.srcObject = stream;
        await video.play();
        const pista = stream.getVideoTracks()[0], puede = pista.getCapabilities?.() || {};
        if (puede.focusMode?.includes('continuous')) pista.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
        if (puede.torch) {
          let encendida = false;
          const luz = $c('[data-luz]');
          luz.hidden = false;
          luz.onclick = () => pista.applyConstraints({ advanced: [{ torch: !encendida }] }).then(() => { encendida = !encendida; luz.textContent = encendida ? 'Apagar luz' : 'Luz'; }).catch(() => {});
        }
        mirar(new BarcodeDetector({ formats }));
      } catch (e) {
        decir(e.name === 'NotAllowedError' ? 'No se permitió usar la cámara. Activala en los permisos del sitio (el ícono junto a la dirección).' : 'No se pudo abrir la cámara.', true);
      }
    })();
  });
}

// El navegador solo deja sonar si el audio se inicia a partir de un toque: se prepara al abrir la cámara
function pitidoPreparar() {
  try { audio ??= new AudioContext(); audio.resume(); } catch { /* sin audio */ }
}
