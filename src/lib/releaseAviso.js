/**
 * Aviso de cambios de versión (local).
 * Se muestra a todos los usuarios aunque version.json / Netlify no disparen el overlay de build.
 * Cambia `id` en cada release importante para volver a notificar.
 */
export const RELEASE_AVISO_ACTUAL = {
  id: '2026-12-21-facial-checador',
  titulo: 'Actualización del POS',
  resumen:
    'Checador con verificación de rostro (selfie) en celular o PC con webcam. El rostro se registra una vez en Usuarios subiendo una foto.',
  cambios: [
    'Usuarios → Rostro: sube 1–3 fotos del empleado (SQL face_plantillas)',
    'Tras el PIN, verifica rostro antes de Entrada/Salida (celular o webcam)',
    'Sirve en todas las tiendas: no hay que tomar foto en cada sucursal',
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
