/**
 * Aviso de cambios de versión (local).
 * Se muestra a todos los usuarios aunque version.json / Netlify no disparen el overlay de build.
 * Cambia `id` en cada release importante para volver a notificar.
 */
export const RELEASE_AVISO_ACTUAL = {
  id: '2026-12-21-facial-checador',
  titulo: 'Actualización del POS',
  resumen:
    'Checador en celular con verificación facial (selfie) y enrolamiento en Usuarios. Se quitó la pestaña Checador de precios.',
  cambios: [
    'Usuarios → Rostro: enrola 2–3 selfies con consentimiento (SQL face_plantillas)',
    'En el celular, tras el PIN, verifica rostro antes de Entrada/Salida',
    'Sin pestaña Checador de precios: consulta precios en Productos',
  ],
};

const LS_VISTO = 'pos3b_release_aviso_visto';

export function releaseAvisoFueVisto(id = RELEASE_AVISO_ACTUAL.id) {
  try {
    return String(localStorage.getItem(LS_VISTO) || '') === String(id);
  } catch {
    return false;
  }
}

export function marcarReleaseAvisoVisto(id = RELEASE_AVISO_ACTUAL.id) {
  try {
    localStorage.setItem(LS_VISTO, String(id));
  } catch {
    /* ignore */
  }
}

export function debeMostrarReleaseAviso() {
  return !releaseAvisoFueVisto(RELEASE_AVISO_ACTUAL.id);
}
