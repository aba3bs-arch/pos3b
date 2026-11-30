/**
 * Quién recibe cada Web Push.
 * - Asalto: usuario_ids (indirectos MAIN) + admin/gerente.
 * - Con usuario_ids (p. ej. cobro de crédito al vendedor): solo esos ids, cualquier rol.
 * - Sin ids: Admin/Gerente (comportamiento histórico).
 */

export function filtrarSuscripcionesPush(subs, {
  esAsalto = false,
  idsSet = new Set(),
  excluirDisp = '',
} = {}) {
  const excluir = excluirDisp != null ? String(excluirDisp) : '';
  const ids = idsSet instanceof Set ? idsSet : new Set(idsSet || []);

  return (subs || []).filter((s) => {
    if (excluir && s.dispositivo_id != null && String(s.dispositivo_id) === excluir) {
      return false;
    }
    const r = String(s.rol || '').toLowerCase();
    const uid = s.usuario_id != null ? String(s.usuario_id).toLowerCase() : '';

    if (esAsalto) {
      if (uid && ids.has(uid)) return true;
      if (!r) return true;
      return r.includes('admin') || r.includes('gerente') || r.includes('indirect');
    }

    if (ids.size > 0) {
      return Boolean(uid && ids.has(uid));
    }

    if (!r) return true;
    return r.includes('admin') || r.includes('gerente');
  });
}
