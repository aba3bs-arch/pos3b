const LS_BORRADOR = 'pos3b_nomina_borrador';
const ID_NUBE = 'actual';

export const AVISO_FALTA_BORRADOR_NOMINA =
  'Para que todos los administradores vean el borrador de nómina, ejecuta supabase/fix_nomina_borrador.sql en Supabase.';

function faltaTablaBorrador(error) {
  const msg = String(error?.message || error || '').toLowerCase();
  const code = String(error?.code || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('nomina_borrador') ||
    (msg.includes('schema cache') && msg.includes('nomina_borrador'))
  );
}

export function normalizarBorradorNomina(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const inicio = raw.inicio || raw.periodo_inicio || '';
  const fin = raw.fin || raw.periodo_fin || '';
  if (!inicio || !fin) return null;
  return {
    ...raw,
    inicio,
    fin,
    lineas: Array.isArray(raw.lineas) ? raw.lineas : [],
    excluidos: Array.isArray(raw.excluidos) ? raw.excluidos : [],
    incluidos: Array.isArray(raw.incluidos) ? raw.incluidos : [],
    savedAt: Number(raw.savedAt) || 0,
    updatedBy: raw.updatedBy || raw.updated_by || '',
  };
}

export function borradorNominaTieneCalculo(draft) {
  const b = normalizarBorradorNomina(draft);
  return Boolean(b && b.lineas.length > 0);
}

/** Elige el borrador más reciente que ya tenga cálculo. */
export function elegirBorradorNomina(local, nube) {
  const a = normalizarBorradorNomina(local);
  const b = normalizarBorradorNomina(nube);
  const aOk = borradorNominaTieneCalculo(a);
  const bOk = borradorNominaTieneCalculo(b);
  if (aOk && bOk) return (b.savedAt || 0) >= (a.savedAt || 0) ? b : a;
  if (bOk) return b;
  if (aOk) return a;
  return b || a || null;
}

export function leerBorradorNomina() {
  try {
    const raw = localStorage.getItem(LS_BORRADOR);
    if (!raw) return null;
    return normalizarBorradorNomina(JSON.parse(raw));
  } catch {
    return null;
  }
}

/**
 * Guarda el borrador. No reemplaza un borrador con líneas por uno vacío del mismo periodo.
 */
export function guardarBorradorNomina(draft) {
  if (!draft) return;
  try {
    const prev = leerBorradorNomina();
    const mismoPeriodo = prev && prev.inicio === draft.inicio && prev.fin === draft.fin;
    const nuevasVacias = !Array.isArray(draft.lineas) || draft.lineas.length === 0;
    if (mismoPeriodo && nuevasVacias && prev.lineas?.length) {
      return;
    }
    const savedAt = Number(draft.savedAt) > 0 ? Number(draft.savedAt) : Date.now();
    localStorage.setItem(
      LS_BORRADOR,
      JSON.stringify({
        ...draft,
        lineas: Array.isArray(draft.lineas) ? draft.lineas : [],
        excluidos: Array.isArray(draft.excluidos) ? draft.excluidos : [],
        incluidos: Array.isArray(draft.incluidos) ? draft.incluidos : [],
        savedAt,
        updatedBy: draft.updatedBy || prev?.updatedBy || '',
      }),
    );
  } catch {
    /* quota / privado */
  }
}

export function limpiarBorradorNomina() {
  try {
    localStorage.removeItem(LS_BORRADOR);
  } catch {
    /* ignore */
  }
}

export async function leerBorradorNominaNube(supabase) {
  if (!supabase) return { draft: null, aviso: null };
  const { data, error } = await supabase
    .from('nomina_borrador')
    .select('data, updated_at, updated_by')
    .eq('id', ID_NUBE)
    .maybeSingle();
  if (error) {
    if (faltaTablaBorrador(error)) return { draft: null, aviso: AVISO_FALTA_BORRADOR_NOMINA, sinTabla: true };
    return { draft: null, error: error.message };
  }
  if (!data?.data) return { draft: null, aviso: null };
  const savedAt = Date.parse(data.updated_at) || Number(data.data.savedAt) || 0;
  return {
    draft: normalizarBorradorNomina({
      ...data.data,
      savedAt,
      updatedBy: data.updated_by || data.data.updatedBy || '',
    }),
    aviso: null,
  };
}

export async function guardarBorradorNominaNube(supabase, draft, updatedBy = '') {
  if (!supabase || !borradorNominaTieneCalculo(draft)) return { ok: true, omitido: true };
  const savedAt = Date.now();
  const payload = {
    ...normalizarBorradorNomina({ ...draft, savedAt, updatedBy }),
    savedAt,
    updatedBy: updatedBy || draft.updatedBy || '',
  };
  const updated_at = new Date(savedAt).toISOString();
  const { error } = await supabase.from('nomina_borrador').upsert({
    id: ID_NUBE,
    data: payload,
    updated_at,
    updated_by: payload.updatedBy || null,
  });
  if (error) {
    if (faltaTablaBorrador(error)) return { ok: false, aviso: AVISO_FALTA_BORRADOR_NOMINA, sinTabla: true };
    return { ok: false, error: error.message };
  }
  guardarBorradorNomina(payload);
  return { ok: true, savedAt, updated_at };
}

export async function limpiarBorradorNominaNube(supabase) {
  limpiarBorradorNomina();
  if (!supabase) return { ok: true };
  const { error } = await supabase.from('nomina_borrador').delete().eq('id', ID_NUBE);
  if (error) {
    if (faltaTablaBorrador(error)) return { ok: true, aviso: AVISO_FALTA_BORRADOR_NOMINA, sinTabla: true };
    return { ok: false, error: error.message };
  }
  return { ok: true };
}
