// Elige la capa de datos: Supabase si está configurado, si no el modo demo.
import { SUPABASE_URL } from './config.js';

// Los demás módulos se piden con el mismo ?v=N con el que se cargó este (ver app.js), para no mezclar versiones guardadas en el navegador.
const V = new URL(import.meta.url).searchParams.get('v');
const q = V ? `?v=${V}` : '';
const mod = SUPABASE_URL ? await import('./store-supabase.js' + q) : await import('./store-demo.js' + q);
const k = await import('./constantes.js' + q);

export const store = mod.store;
export const resetDemo = mod.resetDemo || (() => {});
export const { ESTADOS, TIPOS_ORDEN, tipoOrden, estadoInfo, FORMAS_PAGO, CONDICIONES_IVA, TIPOS_EQUIPO, CUENTA_CORRIENTE, FORMAS_COBRO, numeroWhatsApp, linkWhatsApp } = k;
