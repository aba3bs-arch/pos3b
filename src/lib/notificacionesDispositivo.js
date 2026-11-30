import { leerLogoUrl, leerNombreNegocio } from './branding.js';
import { esRolRepartidor, rolSistemaEfectivo } from './roles.js';
import { esUsuarioMainNotificable } from './buzonUsuario.js';
import { esEmpleadoIndirectoOMain } from './empleadosVisibles.js';

const notificacionesMostradas = new Set();
let swRegistroPromise = null;

export function detectarMobile() {
  if (typeof navigator === 'undefined') return false;
  const ua = String(navigator.userAgent || '');
  // Teléfonos y tablets: Android (incl. Honor/Huawei), iPhone, iPad, etc.
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Honor|Huawei|HarmonyOS|MagicOS/i.test(ua)) {
    return true;
  }
  // iPadOS 13+ a veces se presenta como Mac con pantalla táctil.
  const platform = String(navigator.platform || '');
  if (/Mac/i.test(platform) && Number(navigator.maxTouchPoints || 0) > 1) {
    return true;
  }
  return false;
}

/**
 * Android que suele cerrar Chrome en segundo plano (Honor, Huawei, Xiaomi, etc.).
 * Sin permiso de batería, el Web Push de la alarma no llega con la app cerrada.
 */
export function androidMataSegundoPlano() {
  if (typeof navigator === 'undefined') return false;
  return /Huawei|Honor|HarmonyOS|MagicOS|OPPO|vivo|Xiaomi|Redmi|POCO|Realme|HONOR/i.test(
    String(navigator.userAgent || ''),
  );
}

export function detectarIos() {
  if (typeof navigator === 'undefined') return false;
  const ua = String(navigator.userAgent || '');
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  const platform = String(navigator.platform || '');
  return /Mac/i.test(platform) && Number(navigator.maxTouchPoints || 0) > 1;
}

export function esPwaInstalada() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

/**
 * Quién puede activar alertas del dispositivo / Web Push:
 * Admin, Gerente, MAIN/indirectos (asalto) y Repartidor (aprobar cobro de crédito en ruta).
 */
export function puedeRecibirNotificacionesDispositivo(rolOrUser) {
  if (rolOrUser && typeof rolOrUser === 'object') {
    if (esUsuarioMainNotificable(rolOrUser)) return true;
    if (esEmpleadoIndirectoOMain(rolOrUser)) return true;
    return esRolRepartidor(rolOrUser.rol);
  }
  const r = rolSistemaEfectivo(rolOrUser);
  return r === 'Administrador' || r === 'Gerente' || r === 'Repartidor';
}

export function permisoNotificacionesDispositivo() {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export function notificacionesDispositivoDisponibles() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export async function registrarServiceWorkerNotificaciones() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  if (swRegistroPromise) return swRegistroPromise;
  swRegistroPromise = (async () => {
    try {
      const reg = await navigator.serviceWorker.register('/sw-notifications.js', { scope: '/' });
      await navigator.serviceWorker.ready;
      return reg;
    } catch {
      swRegistroPromise = null;
      return null;
    }
  })();
  return swRegistroPromise;
}

export async function solicitarPermisoNotificacionesDispositivo() {
  if (!notificacionesDispositivoDisponibles()) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  try {
    await registrarServiceWorkerNotificaciones();
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

function iconoNotificacion() {
  try {
    const logo = leerLogoUrl();
    if (logo && !logo.startsWith('data:')) return logo;
  } catch {
    /* ignore */
  }
  return '/logo-3b.png';
}

async function mostrarViaServiceWorker({ tag, titulo, mensaje }) {
  if (!('serviceWorker' in navigator)) return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    if (!reg?.showNotification) return false;
    await reg.showNotification(titulo || leerNombreNegocio(), {
      body: mensaje || '',
      tag,
      icon: iconoNotificacion(),
      badge: '/logo-3b.png',
      requireInteraction: true,
      silent: false,
    });
    return true;
  } catch {
    return false;
  }
}

export async function mostrarNotificacionDispositivo({ id, titulo, mensaje, onClick } = {}) {
  if (!notificacionesDispositivoDisponibles()) return false;
  if (Notification.permission !== 'granted') return false;

  const tag = id ? `pos3b-${id}` : `pos3b-${titulo}`;
  if (id && notificacionesMostradas.has(String(id))) return false;
  if (id) notificacionesMostradas.add(String(id));

  const opts = {
    tag,
    titulo: titulo || leerNombreNegocio(),
    mensaje: mensaje || '',
  };

  if (await mostrarViaServiceWorker(opts)) {
    return true;
  }

  try {
    const n = new Notification(opts.titulo, {
      body: opts.mensaje,
      tag: opts.tag,
      icon: iconoNotificacion(),
      badge: '/logo-3b.png',
      requireInteraction: true,
      silent: false,
    });
    n.onclick = () => {
      try {
        window.focus();
      } catch {
        /* ignore */
      }
      onClick?.();
      n.close();
    };
    return true;
  } catch {
    if (id) notificacionesMostradas.delete(String(id));
    return false;
  }
}

export async function enviarNotificacionPrueba(supabase = null, { user } = {}) {
  const okLocal = await mostrarNotificacionDispositivo({
    id: `prueba-${Date.now()}`,
    titulo: `${leerNombreNegocio()} — Prueba`,
    mensaje: 'Si ve esto, las alertas del dispositivo están funcionando.',
  });
  if (supabase) {
    try {
      const { dispararPushRemoto } = await import('./webPush.js');
      const uid = user?.id != null ? String(user.id) : null;
      await dispararPushRemoto(supabase, {
        id: `prueba-push-${Date.now()}`,
        titulo: `${leerNombreNegocio()} — Prueba Push`,
        mensaje: 'Web Push activo: esta alerta también llega con la app cerrada.',
        tipo: 'prueba',
        // Repartidor / destino concreto: no mandar la prueba a todos los admin.
        usuarioIds: uid ? [uid] : null,
      });
    } catch {
      /* ignore */
    }
  }
  return okLocal;
}

export function limpiarNotificacionesDispositivoMostradas() {
  notificacionesMostradas.clear();
}

/** Polling de respaldo; Realtime/eventos locales son la vía rápida. Menos Disk IO en Nano. */
export function intervaloMonitorNotificacionesMs() {
  return detectarMobile() ? 25_000 : 35_000;
}
