const LS_BORRADOR = 'pos3b_nomina_borrador';

/** Marca en `nomina_periodos.notas` para el borrador compartido (no es una nómina cerrada). */
export const ESTADO_BORRADOR_NOMINA = 'borrador';
export const NOTAS_BORRADOR_PREFIJO = 'POS3B_NOMINA_BORRADOR:';

export function normalizarBorradorNomina(o) {
  if (!o || typeof o !== 'object') return null;
  return {
    ...o,
    lineas: Array.isArray(o.lineas) ? o.lineas : [],
    excluidos: Array.isArray(o.excluidos) ? o.excluidos : [],
    incluidos: Array.isArray(o.incluidos) ? o.incluidos : [],
    savedAt: Number(o.savedAt) || 0,
  };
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
    localStorage.setItem(
      LS_BORRADOR,
      JSON.stringify({
        ...draft,
        lineas: Array.isArray(draft.lineas) ? draft.lineas : [],
        excluidos: Array.isArray(draft.excluidos) ? draft.excluidos : [],
        incluidos: Array.isArray(draft.incluidos) ? draft.incluidos : [],
        savedAt: Number(draft.savedAt) || Date.now(),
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

export function serializarBorradorNomina(draft, { savedAt = Date.now(), updatedBy = null } = {}) {
  const base = normalizarBorradorNomina(draft) || normalizarBorradorNomina({});
  return {
    v: 1,
    inicio: base.inicio || null,
    fin: base.fin || null,
    pagadorFiltro: base.pagadorFiltro ?? '',
    tipoFiltro: base.tipoFiltro ?? '',
    notasPeriodo: base.notasPeriodo || '',
    lineas: base.lineas,
    excluidos: base.excluidos,
    incluidos: base.incluidos,
    modo: base.modo === 'manual' ? 'manual' : 'automatico',
    savedAt,
    updatedBy: updatedBy || base.updatedBy || null,
  };
}

export function parsearNotasBorradorNomina(notas) {
  const raw = String(notas || '');
  if (!raw.startsWith(NOTAS_BORRADOR_PREFIJO)) return null;
  try {
    return normalizarBorradorNomina(JSON.parse(raw.slice(NOTAS_BORRADOR_PREFIJO.length)));
  } catch {
    return null;
  }
}

/** Elige el borrador más reciente entre el de este equipo y el compartido. */
export function elegirBorradorNomina(local, remoto) {
  const a = normalizarBorradorNomina(local);
  const b = normalizarBorradorNomina(remoto);
  if (a && b) return (Number(b.savedAt) || 0) >= (Number(a.savedAt) || 0) ? b : a;
  return b || a || null;
}

function faltaTablaOColumna(error) {
  const msg = String(error?.message || error || '').toLowerCase();
  return error?.code === '42P01' || msg.includes('nomina_periodos') || msg.includes('schema cache');
}

/**
 * Lee el borrador compartido en `nomina_periodos` (estado borrador).
 * No crea tablas nuevas: usa la misma tabla de nóminas cerradas.
 */
export async function cargarBorradorNominaNube(supabase) {
  if (!supabase) return { draft: null, id: null, error: null };
  const { data, error } = await supabase
    .from('nomina_periodos')
    .select('id, estado, notas, periodo_inicio, periodo_fin, created_at, created_by')
    .eq('estado', ESTADO_BORRADOR_NOMINA)
    .eq('sucursal_id', 'MAIN')
    .order('created_at', { ascending: false })
    .limit(5);
  if (error) {
    if (faltaTablaOColumna(error)) return { draft: null, id: null, error: null, sinTabla: true };
    return { draft: null, id: null, error: error.message };
  }
  const filas = data || [];
  for (const row of filas) {
    const draft = parsearNotasBorradorNomina(row.notas);
    if (draft?.inicio && draft?.fin) {
      return { draft: { ...draft, updatedBy: draft.updatedBy || row.created_by || null }, id: row.id, error: null };
    }
  }
  return { draft: null, id: filas[0]?.id || null, error: null };
}

/**
 * Publica el borrador para cualquier administrador en otro dispositivo.
 * Un solo renglón MAIN en estado borrador; el historial de cerradas no lo lista.
 */
export async function guardarBorradorNominaNube(supabase, draft, { updatedBy = null } = {}) {
  if (!supabase || !draft?.inicio || !draft?.fin) return { ok: false, error: 'Sin borrador.' };
  const prevLocal = leerBorradorNomina();
  const mismoPeriodo = prevLocal && prevLocal.inicio === draft.inicio && prevLocal.fin === draft.fin;
  const nuevasVacias = !Array.isArray(draft.lineas) || draft.lineas.length === 0;
  if (mismoPeriodo && nuevasVacias && prevLocal.lineas?.length) {
    return { ok: true, omitido: true };
  }

  const savedAt = Date.now();
  const payload = serializarBorradorNomina(draft, { savedAt, updatedBy });
  const row = {
    sucursal_id: 'MAIN',
    periodo_inicio: draft.inicio,
    periodo_fin: draft.fin,
    estado: ESTADO_BORRADOR_NOMINA,
    notas: `${NOTAS_BORRADOR_PREFIJO}${JSON.stringify(payload)}`,
    total: (payload.lineas || []).reduce((s, l) => s + (Number(l?.pago ?? l?.total) || 0), 0),
    pagador_filtro: draft.pagadorFiltro || null,
    created_by: updatedBy || null,
  };

  const actual = await cargarBorradorNominaNube(supabase);
  if (actual.error) return { ok: false, error: actual.error };
  if (actual.sinTabla) return { ok: false, error: null, sinTabla: true };

  if (actual.id) {
    const { error } = await supabase.from('nomina_periodos').update(row).eq('id', actual.id).eq('estado', ESTADO_BORRADOR_NOMINA);
    if (error) return { ok: false, error: error.message };
    // Si quedaron borradores duplicados, deja solo el que se acaba de actualizar.
    const { data: extras } = await supabase
      .from('nomina_periodos')
      .select('id')
      .eq('estado', ESTADO_BORRADOR_NOMINA)
      .eq('sucursal_id', 'MAIN')
      .neq('id', actual.id);
    const ids = (extras || []).map((r) => r.id).filter(Boolean);
    if (ids.length) await supabase.from('nomina_periodos').delete().in('id', ids);
    return { ok: true, id: actual.id, savedAt };
  }

  const { data, error } = await supabase.from('nomina_periodos').insert([row]).select('id').single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, id: data?.id || null, savedAt };
}

export async function limpiarBorradorNominaNube(supabase) {
  limpiarBorradorNomina();
  if (!supabase) return { ok: true };
  const { error } = await supabase
    .from('nomina_periodos')
    .delete()
    .eq('estado', ESTADO_BORRADOR_NOMINA)
    .eq('sucursal_id', 'MAIN');
  if (error && !faltaTablaOColumna(error)) return { ok: false, error: error.message };
  return { ok: true };
}
