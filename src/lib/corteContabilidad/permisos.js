import { normalizarRol, sesionConPrivilegiosAdmin } from '../roles.js';
import { leerPrivilegios } from '../posConfig.js';

const ROLES_OPERACION = new Set(['Cajero', 'Supervisor', 'Repartidor', 'Técnico', 'Cliente']);

/** Permisos de cortes contabilidad — aislados del Corte de caja del POS. */
export function permisosCorteContabilidad(rol, userId = null) {
  const r = normalizarRol(rol);
  const esAdmin = r === 'Administrador' || sesionConPrivilegiosAdmin(rol, userId);
  const rec = esAdmin || puedeRecoleccionCortes(rol, userId);

  let base;
  if (esAdmin) {
    base = {
      guardar: true,
      gastos: true,
      comentarios: true,
      moneda_inicial: true,
      moneda_final: true,
      faltante: true,
      fondo: true,
      caja_anterior: true,
      folio: true,
      venta: true,
      soloLectura: false,
    };
  } else if (r === 'Gerente' || ROLES_OPERACION.has(r)) {
    base = {
      guardar: true,
      gastos: true,
      comentarios: true,
      moneda_inicial: false,
      moneda_final: true,
      faltante: true,
      fondo: false,
      caja_anterior: false,
      folio: false,
      // Venta abarrotes: la llena el Corte de caja (Total sistema), no el cajero.
      venta: false,
      soloLectura: false,
    };
  } else if (r === 'Auditor') {
    base = {
      guardar: false,
      gastos: false,
      comentarios: false,
      moneda_inicial: false,
      moneda_final: false,
      faltante: false,
      fondo: false,
      caja_anterior: false,
      folio: false,
      venta: false,
      soloLectura: true,
    };
  } else {
    base = {
      guardar: false,
      gastos: false,
      comentarios: false,
      moneda_inicial: false,
      moneda_final: false,
      faltante: false,
      fondo: false,
      caja_anterior: false,
      folio: false,
      venta: false,
      soloLectura: true,
    };
  }

  if (rec && !esAdmin) {
    base.moneda_inicial = true;
    base.caja_anterior = true;
  }

  return {
    ...base,
    recoleccion: rec,
    editarTodo: esAdmin,
  };
}

/** Solo administrador, repartidor/recolector, o quien tenga el privilegio marcado. */
export function puedeRecoleccionCortes(rol, userId = null) {
  const r = normalizarRol(rol);
  if (r === 'Administrador') return true;
  // Repartidor (= Recolector) siempre puede recolectar; no depende de quitar privilegios al cajero.
  if (r === 'Repartidor') return true;
  // Socio 3B (rol Cliente): opera cierre y recolección en su espacio CE-*.
  if (r === 'Cliente') return true;
  const p = leerPrivilegios();
  const acc = p.acciones?.recoleccion_cortes || {};
  const uid = userId != null ? String(userId) : '';
  if (uid && acc.porUsuario?.[uid]) return true;
  if (acc.porRol?.[r]) return true;
  return false;
}

export function etiquetaTipoCierre(detalle) {
  const t = detalle?.tipo_cierre;
  if (t === 'recoleccion') return 'Recolección';
  if (t === 'recoleccion_temporal') return 'Recolección temporal';
  if (t === 'actualizacion') return 'Actualización';
  if (t === 'cierre_diario') return 'Corte general (24 h)';
  if (t === 'cierre_operativo') return 'Cierre operativo';
  return 'Cierre';
}

function tipoCierreTexto(rowOrDetalle) {
  return String(
    rowOrDetalle?.detalle?.tipo_cierre
    || rowOrDetalle?.tipo_cierre
    || rowOrDetalle?.turno
    || '',
  ).toLowerCase();
}

export function esRecoleccionCierre(rowOrDetalle) {
  return tipoCierreTexto(rowOrDetalle).includes('recolec');
}

/** Nombre de quien cerró el turno o registró la recolección. */
export function nombreQuienCerroORecolecto(h) {
  const n = String(
    h?.usuario_nombre
    || h?.detalle?.usuario_nombre
    || h?.detalle?.cajero
    || h?.detalle?.recolector
    || '',
  ).trim();
  return n || '—';
}

/** Etiqueta del ticket: borrador = Cajero; recolección = Recolectó; cierre = Cerró. */
export function etiquetaPersonaCierre(data) {
  if (data?.es_borrador) return 'Cajero';
  if (esRecoleccionCierre(data)) return 'Recolectó';
  return 'Cerró';
}

/** ¿Puede editar un campo operativo del corte? (cajero: moneda final, faltante, gastos) */
export function puedeEditarCorteCampo(perm, campo) {
  if (!perm || perm.soloLectura) return false;
  if (perm.editarTodo) return true;
  if (campo === 'venta') return perm.venta === true;
  if (perm[campo] === true) return true;
  if (perm.guardar && ['moneda_final', 'faltante', 'comentarios'].includes(campo)) return true;
  if (perm.gastos && campo === 'gastos') return true;
  return false;
}
