/**
 * CRUD de plantillas faciales en Supabase (`face_plantillas`).
 */

import { DIM_FACE_API, MODELO_FACE_API, promedioEmbeddings } from './embedding.js';

export const AVISO_FALTA_FACE_PLANTILLAS =
  'Ejecuta supabase/fix_face_plantillas.sql en Supabase para habilitar el enrolamiento facial.';

function dispositivoLocalLite() {
  try {
    if (typeof localStorage === 'undefined') return null;
    let id = localStorage.getItem('pos3b_dispositivo_id');
    if (!id) {
      id = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `dev-${Date.now()}`;
      localStorage.setItem('pos3b_dispositivo_id', id);
    }
    return id;
  } catch {
    return null;
  }
}

function faltaTabla(error) {
  const msg = String(error?.message || '').toLowerCase();
  return (
    error?.code === '42P01'
    || msg.includes('face_plantillas')
    || (msg.includes('schema cache') && msg.includes('face_plantillas'))
    || (msg.includes('relation') && msg.includes('face_plantillas'))
  );
}

function filaAPlantilla(row) {
  if (!row) return null;
  const embedding = Array.isArray(row.embedding)
    ? row.embedding.map((n) => Number(n))
    : [];
  let extras = row.embeddings_extra;
  if (typeof extras === 'string') {
    try {
      extras = JSON.parse(extras);
    } catch {
      extras = [];
    }
  }
  return {
    usuario_id: row.usuario_id,
    modelo: row.modelo || '',
    dim: Number(row.dim) || embedding.length,
    embedding,
    embeddings_extra: Array.isArray(extras) ? extras : [],
    preview_data_url: row.preview_data_url || null,
    consentimiento_at: row.consentimiento_at || null,
    enrolled_by: row.enrolled_by || null,
    dispositivo_id: row.dispositivo_id || null,
    enrolled_at: row.enrolled_at || null,
    updated_at: row.updated_at || null,
  };
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} usuarioId
 */
export async function obtenerPlantillaFacial(supabase, usuarioId) {
  const uid = String(usuarioId || '').trim();
  if (!supabase || !uid) return { ok: false, plantilla: null, error: 'Sin usuario.' };
  const { data, error } = await supabase
    .from('face_plantillas')
    .select('*')
    .eq('usuario_id', uid)
    .maybeSingle();
  if (error) {
    if (faltaTabla(error)) return { ok: false, plantilla: null, error: AVISO_FALTA_FACE_PLANTILLAS, sinTabla: true };
    return { ok: false, plantilla: null, error: error.message || 'No se pudo leer la plantilla.' };
  }
  return { ok: true, plantilla: filaAPlantilla(data) };
}

/**
 * Guarda / reemplaza plantilla a partir de 1–3 descriptores (selfies o fotos).
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {{
 *   usuarioId: string,
 *   embeddings: number[][],
 *   previewDataUrl?: string,
 *   consentimientoAt: string|Date,
 *   enrolledBy?: string|null,
 *   modelo?: string,
 * }} args
 */
export async function guardarPlantillaFacial(supabase, {
  usuarioId,
  embeddings,
  previewDataUrl,
  consentimientoAt,
  enrolledBy = null,
  modelo = MODELO_FACE_API,
} = {}) {
  const uid = String(usuarioId || '').trim();
  if (!supabase || !uid) return { ok: false, error: 'Datos incompletos.' };
  const list = (embeddings || []).filter((e) => Array.isArray(e) && e.length === DIM_FACE_API);
  if (!list.length) {
    return { ok: false, error: 'Se necesita al menos 1 foto válida del rostro.' };
  }
  if (list.length > 3) list.length = 3;

  const primary = promedioEmbeddings(list);
  if (!primary) return { ok: false, error: 'No se pudieron combinar las fotos.' };

  const extras = list.map((e) => [...e]);
  const now = new Date().toISOString();
  const consentimiento = consentimientoAt
    ? new Date(consentimientoAt).toISOString()
    : now;

  const row = {
    usuario_id: uid,
    modelo: String(modelo || MODELO_FACE_API),
    dim: DIM_FACE_API,
    embedding: primary,
    embeddings_extra: extras,
    preview_data_url: previewDataUrl && String(previewDataUrl).startsWith('data:image/')
      ? String(previewDataUrl)
      : null,
    consentimiento_at: consentimiento,
    enrolled_by: enrolledBy ? String(enrolledBy) : null,
    dispositivo_id: dispositivoLocalLite(),
    enrolled_at: now,
    updated_at: now,
  };

  const { data, error } = await supabase
    .from('face_plantillas')
    .upsert(row, { onConflict: 'usuario_id' })
    .select('*')
    .maybeSingle();

  if (error) {
    if (faltaTabla(error)) return { ok: false, error: AVISO_FALTA_FACE_PLANTILLAS, sinTabla: true };
    return { ok: false, error: error.message || 'No se pudo guardar la plantilla.' };
  }
  return { ok: true, plantilla: filaAPlantilla(data || row) };
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} usuarioId
 */
export async function borrarPlantillaFacial(supabase, usuarioId) {
  const uid = String(usuarioId || '').trim();
  if (!supabase || !uid) return { ok: false, error: 'Sin usuario.' };
  const { error } = await supabase.from('face_plantillas').delete().eq('usuario_id', uid);
  if (error) {
    if (faltaTabla(error)) return { ok: false, error: AVISO_FALTA_FACE_PLANTILLAS, sinTabla: true };
    return { ok: false, error: error.message || 'No se pudo borrar.' };
  }
  return { ok: true };
}

/**
 * Lista ids con plantilla (para badges en Usuarios).
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string[]} usuarioIds
 */
export async function mapPlantillasPorUsuarios(supabase, usuarioIds = []) {
  const ids = [...new Set((usuarioIds || []).map((id) => String(id || '').trim()).filter(Boolean))];
  if (!supabase || !ids.length) return { ok: true, map: new Map() };
  const { data, error } = await supabase
    .from('face_plantillas')
    .select('usuario_id, modelo, enrolled_at, preview_data_url')
    .in('usuario_id', ids);
  if (error) {
    if (faltaTabla(error)) return { ok: false, map: new Map(), error: AVISO_FALTA_FACE_PLANTILLAS, sinTabla: true };
    return { ok: false, map: new Map(), error: error.message };
  }
  const map = new Map();
  for (const r of data || []) {
    if (r.modelo !== MODELO_FACE_API) continue;
    map.set(String(r.usuario_id), {
      enrolled_at: r.enrolled_at,
      preview_data_url: r.preview_data_url || null,
    });
  }
  return { ok: true, map };
}
