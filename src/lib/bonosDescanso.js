/**
 * Descanso del día en el plan horario (Checador → Plan): ese empleado no cobra bono ese día.
 */
import { hoyYmdNogales } from './corteCaja.js';
import { esDescansoEnPlanHorario } from './planHorario.js';
import { leerPlanHorarioLocal, sincronizarPlanHorarioDesdeNube } from './planHorarioSync.js';

/** Claves `id:<usuario>` de la plantilla que tienen descanso en el plan ese día. */
export function clavesDescansoPlanBono({ plantilla = [], plan = null, ymd } = {}) {
  const out = [];
  if (!plan || !ymd) return out;
  for (const u of plantilla || []) {
    const id = u?.id != null ? String(u.id).trim() : '';
    if (!id) continue;
    if (esDescansoEnPlanHorario(plan, id, ymd)) out.push(`id:${id}`);
  }
  return out;
}

export async function cargarDescansosHoyBono(supabase, { plantilla = [], ymd = null } = {}) {
  if (supabase) {
    try {
      await sincronizarPlanHorarioDesdeNube(supabase);
    } catch {
      /* el cache local sigue sirviendo */
    }
  }
  return clavesDescansoPlanBono({
    plantilla,
    plan: leerPlanHorarioLocal(),
    ymd: ymd || hoyYmdNogales(),
  });
}
