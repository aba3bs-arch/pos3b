import {
  estadoDefault,
  esCierreGeneralAbarrotes,
  estadoSiRecoleccionAbarrotesNoAplicada,
  normalizarEstadoVirtual,
  detalleRecoleccionParaIe,
  prepararTrasCierreVirtual,
  prepararTrasRecoleccionVirtual,
} from './calc.js';
import {
  esAprobadorRecoleccionIe,
  recoleccionAprobadaParaIe,
} from '../contabilidadConstants.js';
import {
  TIPOS_NOTIF,
  crearNotificacion,
  marcarNotificacionAtendida,
} from '../contabilidadNotificaciones.js';
import { etiquetaTienda, equivalentesCodigoTienda, normalizarCodigoTienda } from '../../constants/sucursales.js';
import { normalizarNombreProveedorClave, registrarEntregaDesdeGastoAbarrotes } from '../proveedorEntregas.js';
import {
  aplicarMarkerSmokingComentario,
  esGastoSmokingAbarrotes,
  validarSustentoSmokingGasto,
} from './smokingSustentoInventario.js';
import { normalizarFolioTrp } from '../foliosInventario.js';
import { validarGastoManualSinFuga } from './gastoManualSinFuga.js';
import { buscarTraspasoParaGasto } from '../traspasosInventario.js';
import {
  esEmpleadoIndirectoOMain,
  textoMencionaPersonalIndirecto,
  empleadoPermitidoEnGastoCorte,
  esEmpleadoConsumoPinCorte,
} from '../empleadosVisibles.js';
import { limiteHistorialCierresCorte } from '../archivo.js';
import { esRegistroConsumo, revisarLimiteConsumo } from '../candadoCancelarConsumo.js';
import { unificarEstadosAlias } from './unificarEstadoAlias.js';

const MARKER_TRP_INV = 'TRP_INV:';

/** El Corte Abarrotes abierto refresca gastos al recibir compras / venta en ruta. */
export const EVENTO_GASTO_CORTE_ACTUALIZADO = 'pos3b-gasto-corte-actualizado';

export function emitirGastoCorteActualizado({ sucursal, modulo, gastoId = null } = {}) {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(EVENTO_GASTO_CORTE_ACTUALIZADO, {
      detail: { sucursal, modulo, gastoId, at: Date.now() },
    }));
  } catch {
    /* ignore */
  }
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function fmtMonto(n) {
  return `$${round2(n).toFixed(2)}`;
}

function parseFoliosLista(raw) {
  if (Array.isArray(raw)) return raw.map((x) => String(x || '').trim()).filter(Boolean);
  if (raw == null) return [];
  return String(raw)
    .split(/[\s,;\n]+/g)
    .map((x) => String(x || '').trim())
    .filter(Boolean);
}

/** Folio trp-{suc}-0020 (inventario_traspasos.folio). */

function parseFoliosTraspaso(raw) {
  const out = parseFoliosLista(raw).map((x) => normalizarFolioTrp(x)).filter(Boolean);
  return [...new Set(out)];
}

function esGastoTraspasoAbarrotes(modulo, gasto) {
  if (String(modulo || '').toLowerCase() !== 'abarrotes') return false;
  const raw = `${gasto?.categoria || ''} ${gasto?.subcategoria || ''} ${gasto?.comentario || ''}`;
  const k = normalizarNombreProveedorClave(raw);
  return k.includes('TRASPASO') || k.includes('ENVIO MAIN');
}

function totalTraspasoLineas(lineas, campo = 'precio') {
  const arr = Array.isArray(lineas) ? lineas : [];
  return round2(
    arr.reduce((a, l) => {
      const qty = Math.max(0, Math.floor(Number(l?.cantidad) || 0));
      const val = Number(l?.[campo]) || 0;
      return a + val * qty;
    }, 0),
  );
}

export const AVISO_FALTA_CORTES =
  'Faltan tablas de cortes contabilidad. En Supabase → SQL Editor ejecuta: supabase/fix_contabilidad_completo.sql (o solo fix_cortes_contabilidad.sql).';

export const AVISO_FALTA_SOFT_DELETE_CIERRES =
  'Para recuperar cortes borrados, en Supabase → SQL Editor ejecuta: supabase/fix_contabilidad_completo.sql (incluye soft-delete de cierres).';

/** Solo gastos del turno abierto; sin esto PostgREST corta en 1000 filas y se pierden los más nuevos. */
const FILTRO_GASTO_ABIERTO = 'cerrado.is.null,cerrado.eq.false';

const PREFIJOS = { virtual: 'V', abarrotes: 'AB', garage: 'G' };

/** Módulos de corte contable (referencia). El anti-duplicado de gastos aplica solo a Abarrotes. */
export const MODULOS_CORTE = ['virtual', 'abarrotes', 'garage'];

const ETIQUETA_MODULO_CORTE = {
  virtual: 'Corte Virtual',
  abarrotes: 'Corte Abarrotes',
  garage: 'Corte Garage',
};

export function etiquetaModuloCorte(modulo) {
  const m = String(modulo || '').toLowerCase();
  return ETIQUETA_MODULO_CORTE[m] || String(modulo || 'corte').toUpperCase();
}

function normalizarTxtGasto(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Huella para detectar el mismo gasto capturado dos veces en Abarrotes. */
export function huellaGastoCorte(gasto) {
  return {
    categoria: normalizarTxtGasto(gasto?.categoria),
    subcategoria: normalizarTxtGasto(gasto?.subcategoria),
    monto: round2(gasto?.monto),
    usuario_id: gasto?.usuario_id != null && gasto.usuario_id !== '' ? String(gasto.usuario_id) : '',
  };
}

const RE_FOLIO_CMP = /\bCMP-[A-Z0-9]+(?:-[A-F0-9]{6,12})?/gi;

function baseFolioCmp(f) {
  return String(f || '').toUpperCase().replace(/-(ME|MC|E|C|M)$/, '');
}

/** El gasto ya está ligado a otra compra (otro folio CMP) distinta a `folioPropio`. */
export function gastoLigadoAOtroFolioCompra(gasto, folioPropio) {
  const propio = baseFolioCmp(folioPropio);
  if (!propio) return false;
  const folios = String(gasto?.comentario || '').match(RE_FOLIO_CMP) || [];
  if (!folios.length) return false;
  return !folios.some((f) => {
    const b = baseFolioCmp(f);
    return b === propio || propio.startsWith(`${b}-`) || b.startsWith(`${propio}-`);
  });
}

function mismoGastoHuella(a, b) {
  if (!a || !b) return false;
  if (a.monto !== b.monto) return false;
  if (a.categoria !== b.categoria) return false;
  if (a.subcategoria !== b.subcategoria) return false;
  // Si ambos tienen empleado, deben coincidir; si ninguno, ok.
  if (a.usuario_id || b.usuario_id) return a.usuario_id === b.usuario_id;
  return true;
}

/**
 * Solo Corte Abarrotes: busca el mismo gasto (monto + cat + sub [+ empleado])
 * ya abierto en Abarrotes (ventana reciente).
 * Virtual y Garage no generan compras/proveedores ni folios ING/CMP — no aplica ahí.
 */
export async function buscarGastosDuplicadosEntreModulos(supabase, {
  sucursal,
  moduloOrigen,
  gasto,
  horasVentana = 48,
  folioPropio = null,
} = {}) {
  const origen = String(moduloOrigen || '').toLowerCase();
  if (origen !== 'abarrotes') return [];

  const sid = sucursalIdCorte(sucursal);
  const huella = huellaGastoCorte(gasto);
  if (!(huella.monto > 0) || !huella.categoria) return [];

  const desde = new Date(Date.now() - Math.max(1, horasVentana) * 60 * 60 * 1000).toISOString();
  const candidatos = [];

  if (!supabase) {
    try {
      const raw = localStorage.getItem(lsKey(sid, 'abarrotes', 'gastos'));
      const list = raw ? JSON.parse(raw) : [];
      for (const g of list || []) {
        if (g?.cerrado === true) continue;
        candidatos.push({ ...g, modulo: g.modulo || 'abarrotes' });
      }
    } catch {
      /* ignore */
    }
  } else {
    const { data, error } = await supabase
      .from('cortes_contabilidad_gastos')
      .select('id,modulo,categoria,subcategoria,monto,comentario,usuario_id,usuario_nombre,created_at,cerrado')
      .in('sucursal_id', sucursalesIdCorteQuery(sid))
      .eq('modulo', 'abarrotes')
      .gte('created_at', desde)
      .or(FILTRO_GASTO_ABIERTO)
      .order('created_at', { ascending: false })
      .limit(500);
    if (error) {
      // Si falla la consulta, no bloqueamos el alta (mejor UX offline/schema viejo).
      return [];
    }
    for (const g of data || []) {
      if (g?.cerrado === true) continue;
      candidatos.push(g);
    }
  }

  return candidatos.filter(
    (g) => mismoGastoHuella(huella, huellaGastoCorte(g)) && !gastoLigadoAOtroFolioCompra(g, folioPropio),
  );
}

function mensajeGastoDuplicado(duplicados, moduloDestino) {
  const lineas = (duplicados || []).slice(0, 5).map((g) => {
    const cuando = g.created_at
      ? new Date(g.created_at).toLocaleString('es-MX', {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '—';
    const emp = g.usuario_nombre ? ` · ${g.usuario_nombre}` : '';
    return `• ${g.categoria || '—'}${g.subcategoria ? ` / ${g.subcategoria}` : ''} · ${fmtMonto(g.monto)}${emp} · ${cuando}`;
  });
  return (
    `Este gasto ya está registrado en Corte Abarrotes.\n\n` +
    `${lineas.join('\n')}\n\n` +
    `No lo registres otra vez: se contaría doble en caja e IE Abarrotes.\n\n` +
    `Si realmente es otro gasto distinto, confirma para forzarlo.`
  );
}

function lsKey(sucursal, modulo, tipo) {
  const sid = normalizarCodigoTienda(sucursal) || 'MAIN';
  return `pos3b_corte_${tipo}_${modulo}_${sid}`;
}

/** Código canónico de tienda para cortes (Fusión/FUSIÓN → FUSION). */
export function sucursalIdCorte(sucursal) {
  return normalizarCodigoTienda(sucursal) || 'MAIN';
}

/** Variantes históricas + canónica para .in() en consultas. */
export function sucursalesIdCorteQuery(sucursal) {
  const sid = sucursalIdCorte(sucursal);
  const vars = equivalentesCodigoTienda(sid);
  return vars.length ? vars : [sid];
}

function cajaAnteriorDeEstado(estado) {
  return Number(estado?.caja_anterior) || 0;
}

function estadoTieneCajaChica(estado) {
  return cajaAnteriorDeEstado(estado) > 0.001
    || Number(estado?.fondo_fijo) > 0.001
    || Number(estado?.moneda_inicial) > 0.001
    || Number(estado?.venta) > 0.001;
}

/**
 * Fusión / FUSIÓN / Fusion / fusion y FUSION son la misma tienda.
 * Deja un solo estado (el más reciente; no suma ventas) en la clave canónica
 * y borra las filas con el nombre viejo para que no vuelvan a divergir.
 */
async function reclamarEstadoHuerfano(supabase, sid, modulo, estadoCanonico, updatedAtCanonico = null) {
  if (!supabase) return { estado: estadoCanonico, reclamado: false };
  const vars = sucursalesIdCorteQuery(sid).filter((v) => v !== sid);
  if (!vars.length) return { estado: estadoCanonico, reclamado: false };

  const { data, error } = await supabase
    .from('cortes_contabilidad_estado')
    .select('sucursal_id, estado, updated_at')
    .eq('modulo', modulo)
    .in('sucursal_id', vars);
  if (error || !data?.length) return { estado: estadoCanonico, reclamado: false };

  const unificado = unificarEstadosAlias(sid, [
    { sucursal_id: sid, estado: estadoCanonico, updated_at: updatedAtCanonico },
    ...data,
  ]);
  const estado = unificado.estado
    ? { ...estadoCanonico, ...unificado.estado }
    : estadoCanonico;
  const adoptoOtro = Boolean(unificado.desde && unificado.desde !== sid);
  const cajaAjena = Boolean(unificado.cajaDesde && unificado.cajaDesde !== sid && unificado.cajaDesde !== unificado.desde);

  if (adoptoOtro || cajaAjena) {
    await supabase.from('cortes_contabilidad_estado').upsert(
      {
        sucursal_id: sid,
        modulo,
        estado,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'sucursal_id,modulo' },
    );
  }
  try {
    await supabase
      .from('cortes_contabilidad_estado')
      .delete()
      .eq('modulo', modulo)
      .in('sucursal_id', unificado.variantes);
  } catch {
    /* ignore */
  }
  return {
    estado,
    reclamado: adoptoOtro || cajaAjena,
    desde: adoptoOtro ? unificado.desde : (cajaAjena ? unificado.cajaDesde : null),
  };
}

function round2Store(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function montoPositivo(n) {
  const v = Number(n);
  return Number.isFinite(v) && v > 0.001 ? round2Store(v) : null;
}

/**
 * Extrae caja chica arrastrable desde filas de cierre.
 * Tras un cierre normal, `caja_actual` es lo que debe quedar en el siguiente turno.
 * Tras una recolección, `caja_actual` es el remanente: no saltar al cierre anterior,
 * porque ese saldo ya se retiró (Fusión AB-315 $9162 → recolección → no revivir).
 * No usar `detalle.caja_anterior`: ese es el saldo al INICIO del turno cerrado.
 */
export function cajaAnteriorDesdeFilasCierre(rows) {
  for (const h of rows || []) {
    if (h?.deleted_at) continue;
    // El corte general (CGA) vive en la misma tabla, pero su caja no es la del cajero.
    if (esCierreGeneralAbarrotes(h)) continue;
    const turno = String(h.turno || h.detalle?.tipo_cierre || '').toUpperCase();
    const tipo = String(h.detalle?.tipo_cierre || '').toLowerCase();
    if (turno.includes('RECOLEC') || tipo === 'recoleccion') {
      if (h.caja_actual != null && h.caja_actual !== '') {
        const v = Number(h.caja_actual);
        if (Number.isFinite(v)) return round2Store(v);
      }
      const desdeDet = h.detalle?.caja_actual;
      if (desdeDet != null && desdeDet !== '') {
        const v = Number(desdeDet);
        if (Number.isFinite(v)) return round2Store(v);
      }
      return 0;
    }
    const d = h.detalle || {};

    // caja_actual del cierre es autoritativo (incluido 0).
    if (h.caja_actual != null && h.caja_actual !== '') {
      const v = Number(h.caja_actual);
      if (Number.isFinite(v)) return round2Store(v);
    }

    // Solo si el cierre no trae caja_actual: campos explícitos de arrastre.
    // Nunca detalle.caja_anterior (saldo inicial del turno, no el final).
    const desdeDet =
      montoPositivo(d.caja_anterior_siguiente)
      ?? montoPositivo(d.caja_chica)
      ?? montoPositivo(d.caja_actual);
    if (desdeDet != null) return desdeDet;

    // Cierre de turno sin monto usable: no mirar cierres más viejos (evitar revivir saldos).
    return null;
  }
  return null;
}

/**
 * Si no hay caja chica abierta, recupera la del último cierre o recolección
 * — típico tras migración incompleta o purga parcial.
 * Si lo último es una recolección, usa su caja_actual (el remanente), no el
 * cierre anterior: ese efectivo ya salió.
 */
async function ultimasFilasCierre(supabase, sid, modulo) {
  const vars = sucursalesIdCorteQuery(sid);
  const base = (cols) => supabase
    .from('cortes_contabilidad_cierres')
    .select(cols)
    .eq('modulo', modulo)
    .in('sucursal_id', vars)
    .order('created_at', { ascending: false })
    .limit(15);
  const { data, error } = await base('folio, caja_actual, detalle, turno, created_at, deleted_at');
  if (!error) return data || [];
  if (!faltaColumnaDeletedAt(error)) return null;
  const retry = await base('folio, caja_actual, detalle, turno, created_at');
  return retry.error ? null : retry.data || [];
}

function ultimaFilaCierreUtil(filas) {
  for (const h of filas || []) {
    if (h?.deleted_at) continue;
    if (esCierreGeneralAbarrotes(h)) continue;
    return h;
  }
  return null;
}

async function cajaAnteriorDesdeUltimoCierre(supabase, sid, modulo) {
  if (!supabase || modulo !== 'abarrotes') return null;
  const filas = await ultimasFilasCierre(supabase, sid, modulo);
  return filas ? cajaAnteriorDesdeFilasCierre(filas) : null;
}

function virtualEstaEnCeros(estado) {
  const e = estado || {};
  return !(
    round2Store(e.moneda_inicial) > 0
    || round2Store(e.moneda_inicial_turno) > 0
    || round2Store(e.moneda_final) > 0
    || round2Store(e.caja_anterior) > 0
    || round2Store(e.fondo) > 0
  );
}

/**
 * Reconstruye el estado abierto del corte Virtual a partir del último cierre o
 * recolección no eliminados (misma transición que se aplica al guardarlos).
 * Devuelve null si no hay historial utilizable.
 */
export function estadoVirtualDesdeFilasCierre(rows) {
  for (const h of rows || []) {
    if (h?.deleted_at) continue;
    const d = h.detalle || {};
    const base = estadoDefault('virtual');
    const previo = { ...base };
    for (const k of Object.keys(base)) {
      if (d[k] !== undefined) previo[k] = d[k];
    }
    const esRecoleccion = String(h.turno || d.tipo_cierre || '').toUpperCase().includes('RECOLEC');
    const tope = round2Store(previo.moneda_inicial);
    const mf = round2Store(previo.moneda_final);
    if (!(tope > 0) && !(mf > 0)) continue;
    if (esRecoleccion) return prepararTrasRecoleccionVirtual(previo);
    const caja = h.caja_actual != null && h.caja_actual !== '' ? Number(h.caja_actual) : null;
    return prepararTrasCierreVirtual(previo, {
      cajaActual: Number.isFinite(caja) ? caja : undefined,
      subtotal: Number(d.subtotal) || 0,
    });
  }
  return null;
}

async function estadoVirtualDesdeUltimoCierre(supabase, sid) {
  if (!supabase) return null;
  const filas = await ultimasFilasCierre(supabase, sid, 'virtual');
  return filas ? estadoVirtualDesdeFilasCierre(filas) : null;
}

function faltaTabla(error, hint) {
  const msg = String(error?.message || error || '').toLowerCase();
  return error?.code === '42P01' || msg.includes(hint) || (msg.includes('schema cache') && msg.includes(hint));
}

function faltaColumnaDeletedAt(error) {
  const msg = String(error?.message || error || '').toLowerCase();
  return (
    msg.includes('deleted_at') &&
    (msg.includes('does not exist') || msg.includes('could not find') || msg.includes('schema cache') || msg.includes('column'))
  );
}

async function repararVentaPosAbarrotesSiAplica(supabase, sid, modulo, estado, persistir) {
  if (String(modulo || '').toLowerCase() !== 'abarrotes') return estado;
  try {
    const { repararVentaPosEnEstado, estadoSinVentasYaCerradas } = await import('../corteCajaSyncAbarrotes.js');
    const rep = repararVentaPosEnEstado(estado);
    let next = rep.estado;
    let cambio = rep.cambio;
    if (supabase) {
      const hist = await listarCierresCorte(supabase, sid, modulo, 5);
      const sin = estadoSinVentasYaCerradas(next, hist?.data || []);
      if (sin.cambio) {
        next = sin.estado;
        cambio = true;
      }
    }
    if (!cambio) return next;
    if (persistir && supabase) {
      await supabase.from('cortes_contabilidad_estado').upsert(
        {
          sucursal_id: sid,
          modulo,
          estado: next,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'sucursal_id,modulo' },
      );
    } else if (persistir && !supabase) {
      localStorage.setItem(lsKey(sid, modulo, 'estado'), JSON.stringify(next));
    }
    return next;
  } catch {
    return estado;
  }
}

export async function cargarEstadoCorte(supabase, sucursal, modulo) {
  const sid = sucursalIdCorte(sucursal);
  const def = estadoDefault(modulo);
  if (!supabase) {
    try {
      const filas = [];
      const rawCanon = localStorage.getItem(lsKey(sid, modulo, 'estado'));
      if (rawCanon) {
        filas.push({
          sucursal_id: sid,
          estado: JSON.parse(rawCanon),
          updated_at: new Date().toISOString(),
        });
      }
      for (const v of sucursalesIdCorteQuery(sid)) {
        if (v === sid) continue;
        const alt = localStorage.getItem(`pos3b_corte_estado_${modulo}_${v}`);
        if (!alt) continue;
        filas.push({ sucursal_id: v, estado: JSON.parse(alt), updated_at: null });
      }
      const unificado = unificarEstadosAlias(sid, filas);
      let estado = unificado.estado ? { ...def, ...unificado.estado } : def;
      if (unificado.variantes.length) {
        localStorage.setItem(lsKey(sid, modulo, 'estado'), JSON.stringify(estado));
        for (const v of unificado.variantes) {
          localStorage.removeItem(`pos3b_corte_estado_${modulo}_${v}`);
        }
      }
      if (modulo === 'virtual') estado = normalizarEstadoVirtual(estado);
      estado = await repararVentaPosAbarrotesSiAplica(null, sid, modulo, estado, true);
      return { estado, soloLocal: true };
    } catch {
      return { estado: def, soloLocal: true };
    }
  }
  const { data, error } = await supabase
    .from('cortes_contabilidad_estado')
    .select('estado, updated_at')
    .eq('sucursal_id', sid)
    .eq('modulo', modulo)
    .maybeSingle();
  if (error && faltaTabla(error, 'cortes_contabilidad')) {
    return { estado: def, aviso: AVISO_FALTA_CORTES, soloLocal: true };
  }
  if (error) return { estado: def, error: error.message, lecturaFallida: true };

  let estado = { ...def, ...(data?.estado || {}) };
  const reclamo = await reclamarEstadoHuerfano(supabase, sid, modulo, estado, data?.updated_at || null);
  estado = reclamo.estado;
  let avisoRecupero = null;
  if (reclamo.reclamado) {
    avisoRecupero = `Se recuperó el estado del corte desde el registro histórico «${reclamo.desde}» → ${sid}.`;
  }

  // Abarrotes: si la recolección ya está en historial y el abierto sigue
  // con la caja de antes del retiro, descontar el efectivo recolectado.
  if (modulo === 'abarrotes') {
    const filas = await ultimasFilasCierre(supabase, sid, modulo);
    const corregido = estadoSiRecoleccionAbarrotesNoAplicada(estado, ultimaFilaCierreUtil(filas));
    if (corregido) {
      estado = corregido;
      await supabase.from('cortes_contabilidad_estado').upsert(
        {
          sucursal_id: sid,
          modulo,
          estado,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'sucursal_id,modulo' },
      );
      avisoRecupero = 'La recolección ya registrada salió de la caja chica anterior.';
    }
  }

  // Abarrotes: si sigue en 0 tras reclamar, intentar último cierre de turno.
  if (modulo === 'abarrotes' && !estadoTieneCajaChica(estado)) {
    const recuperada = await cajaAnteriorDesdeUltimoCierre(supabase, sid, modulo);
    if (recuperada != null && recuperada > 0.001) {
      estado = { ...estado, caja_anterior: recuperada };
      await supabase.from('cortes_contabilidad_estado').upsert(
        {
          sucursal_id: sid,
          modulo,
          estado,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'sucursal_id,modulo' },
      );
      avisoRecupero =
        `Caja chica de Abarrotes restaurada desde el último corte ($${recuperada.toFixed(2)}).`;
    }
  }

  if (modulo === 'virtual') {
    if (virtualEstaEnCeros(estado)) {
      const recuperado = await estadoVirtualDesdeUltimoCierre(supabase, sid);
      if (recuperado) {
        estado = { ...estado, ...recuperado };
        await supabase.from('cortes_contabilidad_estado').upsert(
          { sucursal_id: sid, modulo, estado, updated_at: new Date().toISOString() },
          { onConflict: 'sucursal_id,modulo' },
        );
        avisoRecupero = 'Corte Virtual restaurado desde el último cierre/recolección (el estado abierto estaba en ceros).';
      }
    }
    return { estado: normalizarEstadoVirtual(estado), soloLocal: false, aviso: avisoRecupero || undefined };
  }
  if (modulo === 'garage') {
    const defM = estadoDefault('garage').maquinas;
    const prev = estado.maquinas || {};
    estado.maquinas = Object.fromEntries(Object.keys(defM).map((k) => [k, Number(prev[k]) || 0]));
  }
  estado = await repararVentaPosAbarrotesSiAplica(supabase, sid, modulo, estado, true);
  return { estado, soloLocal: false, aviso: avisoRecupero || undefined };
}

export async function guardarEstadoCorte(supabase, sucursal, modulo, estado) {
  const sid = sucursalIdCorte(sucursal);
  if (!supabase) {
    localStorage.setItem(lsKey(sid, modulo, 'estado'), JSON.stringify(estado));
    return { ok: true, soloLocal: true };
  }
  const row = {
    sucursal_id: sid,
    modulo,
    estado,
    updated_at: new Date().toISOString(),
  };
  const { error } = await supabase.from('cortes_contabilidad_estado').upsert(row, { onConflict: 'sucursal_id,modulo' });
  if (error && faltaTabla(error, 'cortes_contabilidad')) {
    localStorage.setItem(lsKey(sid, modulo, 'estado'), JSON.stringify(estado));
    return { ok: true, aviso: AVISO_FALTA_CORTES, soloLocal: true };
  }
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function listarGastosTurno(supabase, sucursal, modulo) {
  const sid = sucursalIdCorte(sucursal);
  const vars = sucursalesIdCorteQuery(sid);
  if (!supabase) {
    try {
      const raw = localStorage.getItem(lsKey(sid, modulo, 'gastos'));
      return { data: raw ? JSON.parse(raw) : [] };
    } catch {
      return { data: [] };
    }
  }
  const { data, error } = await supabase
    .from('cortes_contabilidad_gastos')
    .select('*')
    .in('sucursal_id', vars)
    .eq('modulo', modulo)
    .or(FILTRO_GASTO_ABIERTO)
    .order('created_at', { ascending: true })
    .limit(5000);
  if (error && faltaTabla(error, 'cortes_contabilidad_gastos')) {
    try {
      const raw = localStorage.getItem(lsKey(sid, modulo, 'gastos'));
      return { data: raw ? JSON.parse(raw) : [], aviso: AVISO_FALTA_CORTES };
    } catch {
      return { data: [], aviso: AVISO_FALTA_CORTES };
    }
  }
  if (error) return { data: [], error: error.message };

  // Solo gastos del turno abierto (cerrado !== true; incluye null legacy).
  const abiertos = (data || []).filter((g) => g.cerrado !== true);
  // Reclamar gastos huérfanos (Fusión → FUSION) para no duplicar en el próximo insert.
  const huerfanos = abiertos.filter((g) => g.sucursal_id && g.sucursal_id !== sid);
  if (huerfanos.length) {
    try {
      await supabase
        .from('cortes_contabilidad_gastos')
        .update({ sucursal_id: sid })
        .in(
          'id',
          huerfanos.map((g) => g.id),
        );
    } catch {
      /* ignore */
    }
  }
  try {
    localStorage.setItem(lsKey(sid, modulo, 'gastos'), JSON.stringify(abiertos));
  } catch {
    /* ignore */
  }
  return { data: abiertos, error: null };
}

export async function agregarGastoTurno(supabase, sucursal, modulo, gasto, opts = {}) {
  const catUpper = String(gasto.categoria || '').toUpperCase();
  // No van a IE: recuperación inversión, envío MAIN→tienda (solo bajan caja del corte).
  const omitirIe =
    opts.omitirIe === true ||
    catUpper === 'INVERSION OFICINA' ||
    catUpper === 'ENVIO MAIN' ||
    catUpper === 'VALE MAIN';
  // Gastos de corte: sin aprobación. Solo vales y préstamos (otros módulos) requieren admin.
  const estadoAprobacion = 'aprobado';

  // Categoría EMPLEADO en cortes: personal de tienda + Misael/Luis Enrique (consumo PIN).
  // Otros indirectos / MAIN siguen bloqueados.
  // Excepción: FALTANTE a cargo del propio operador del corte (candado recargas MP / CT).
  {
    const subUpper = String(gasto.subcategoria || '').toUpperCase();
    const faltanteAOperador =
      catUpper === 'EMPLEADO'
      && subUpper.includes('FALTANTE')
      && (
        (opts.user?.id && String(gasto.usuario_id || '') === String(opts.user.id))
        || (
          opts.esCubreTurno
          && String(gasto.usuario_id || '').startsWith('ct:')
          && String(gasto.usuario_nombre || '').trim().toLowerCase()
            === String(opts.user?.nombre || opts.nombreActor || '').trim().toLowerCase()
        )
      );

    if (!faltanteAOperador) {
      const catalogo = opts.empleadosCatalogo || [];
      const paraNombres = opts.usuariosParaValidarIndirectos || catalogo;
      const empHit = catalogo.find((e) => String(e.id) === String(gasto.usuario_id || ''))
        || (gasto.usuario_nombre
          ? catalogo.find((e) => String(e.nombre || '').toLowerCase() === String(gasto.usuario_nombre).toLowerCase())
          : null);
      const permitidoExcepcion = empleadoPermitidoEnGastoCorte(
        empHit || { nombre: gasto.usuario_nombre, rol: 'Indirecto', tipo_empleado: 'indirecto' },
        { modulo },
      );
      const esIndirectoBloqueado =
        !permitidoExcepcion
        && (
          (empHit && esEmpleadoIndirectoOMain(empHit))
          || String(gasto.usuario_id || '').startsWith('indirect:')
          || String(gasto.usuario_id || '').startsWith('consumo-pin:')
          || textoMencionaPersonalIndirecto(gasto.usuario_nombre, paraNombres)
        );
      if (esIndirectoBloqueado) {
        return {
          ok: false,
          error:
            'En cortes solo se permiten empleados de tienda (directos), o Misael / Luis Enrique en consumo con su PIN.',
        };
      }
      if (textoMencionaPersonalIndirecto(gasto.comentario, paraNombres)) {
        // Permitir el nombre del propio beneficiario del gasto (Misael/Luis Enrique).
        const comentarioOk = permitidoExcepcion
          && esEmpleadoConsumoPinCorte(gasto.usuario_nombre || empHit)
          && !textoMencionaPersonalIndirecto(
            String(gasto.comentario || '').replace(
              new RegExp(String(gasto.usuario_nombre || empHit?.nombre || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'),
              '',
            ),
            paraNombres,
          );
        if (!comentarioOk) {
          return {
            ok: false,
            error:
              'No se permiten nombres de personal indirecto / MAIN en el comentario del gasto de corte.',
          };
        }
      }
    }
  }

  if (esRegistroConsumo(gasto)) {
    const tope = await revisarLimiteConsumo(supabase, {
      ...gasto,
      sucursal_id: gasto.sucursal_id || sucursal,
    });
    if (!tope.ok) return tope;
  }

  // Abarrotes: mercancía / venta en ruta no se captura a mano como «Otros» (fuga).
  if (!opts.folioCompraPropio && !opts.omitirValidacionFuga) {
    const fuga = await validarGastoManualSinFuga(supabase, { sucursal, modulo, gasto });
    if (!fuga.ok) return fuga;
  }

  // Solo Abarrotes: evita el mismo gasto (proveedores/compras) dos veces en el corte.
  // Virtual y Garage no manejan compras ni folios de inventario.
  if (
    !opts.forzarDuplicado &&
    !opts.omitirChequeoDuplicado &&
    String(modulo || '').toLowerCase() === 'abarrotes'
  ) {
    const duplicados = await buscarGastosDuplicadosEntreModulos(supabase, {
      sucursal,
      moduloOrigen: modulo,
      gasto,
      folioPropio: opts.folioCompraPropio || null,
    });
    if (duplicados.length) {
      return {
        ok: false,
        duplicado: true,
        duplicados,
        error: mensajeGastoDuplicado(duplicados, modulo),
      };
    }
  }

  let comentarioFinal = String(gasto.comentario || '');

  // Smoking (Abarrotes): exigir folio de inventario real (ING/CMP/trp) para evitar fantasmas.
  const esSmoking = esGastoSmokingAbarrotes(modulo, gasto);
  if (esSmoking && !opts.omitirSustentoSmoking) {
    const sustento = await validarSustentoSmokingGasto(supabase, {
      sucursal,
      modulo,
      gasto,
      foliosRaw: gasto.folios_inventario || gasto.foliosInventario || gasto.folio_inventario,
    });
    if (!sustento.ok) return { ok: false, error: sustento.error, smokingSinSustento: true };
    comentarioFinal = aplicarMarkerSmokingComentario(comentarioFinal, sustento.marker);
  }

  // Traspaso (Abarrotes): exigir folio trp-{suc}-XXXX del módulo Productos → Traspasos.
  const esTraspaso =
    String(modulo || '').toLowerCase() === 'abarrotes' && esGastoTraspasoAbarrotes(modulo, gasto);
  let foliosTraspaso = esTraspaso
    ? parseFoliosTraspaso(gasto.folio_traspaso || gasto.foliosTraspaso || gasto.folios_traspaso)
    : [];

  if (esTraspaso) {
    if (!foliosTraspaso.length) {
      return {
        ok: false,
        error:
          'Traspaso requiere el folio del envío (ej. trp-5-0020).\n\n' +
          'Ve a Productos → Traspasos → Recibir (o historial del traspaso) y copia el folio trp-{suc}-XXXX.',
      };
    }

    if (supabase) {
      const sid = normalizarCodigoTienda(sucursal) || 'MAIN';
      const traspasosByFolio = new Map();

      for (const folioTrp of foliosTraspaso) {
        const hallado = await buscarTraspasoParaGasto(supabase, folioTrp, sid);
        if (!hallado.ok) return { ok: false, error: hallado.error };
        traspasosByFolio.set(folioTrp, hallado.doc);
      }

      const montoGastoTrp = round2(Number(gasto.monto) || 0);
      const sumPrecio = round2(
        foliosTraspaso.reduce((a, f) => a + totalTraspasoLineas(traspasosByFolio.get(f)?.lineas, 'precio'), 0),
      );
      const sumCosto = round2(
        foliosTraspaso.reduce((a, f) => a + totalTraspasoLineas(traspasosByFolio.get(f)?.lineas, 'costo'), 0),
      );
      const cuadra =
        Math.abs(sumPrecio - montoGastoTrp) <= 0.01 || Math.abs(sumCosto - montoGastoTrp) <= 0.01;
      if (!cuadra) {
        return {
          ok: false,
          error:
            'Monto del gasto no coincide con el traspaso.\n\n' +
            `Folio(s): ${foliosTraspaso.join(', ')}\n` +
            `Valor traspaso (precio): ${fmtMonto(sumPrecio)} · costo: ${fmtMonto(sumCosto)}\n` +
            `Gasto capturado: ${fmtMonto(montoGastoTrp)}\n\n` +
            'Si fueron varios traspasos parciales, captura todos los folios trp-{suc}-XXXX hasta que cuadre.',
        };
      }

      const { data: gastosTrpPrev, error: eTrpPrev } = await supabase
        .from('cortes_contabilidad_gastos')
        .select('id,comentario')
        .in('sucursal_id', sucursalesIdCorteQuery(sid))
        .eq('modulo', modulo)
        .ilike('comentario', `%${MARKER_TRP_INV}%`)
        .limit(500);

      if (eTrpPrev) return { ok: false, error: eTrpPrev.message };

      const foliosTrpUsados = new Map();
      for (const g of gastosTrpPrev || []) {
        const str = String(g?.comentario || '');
        const up = str.toUpperCase();
        const idx = up.indexOf(MARKER_TRP_INV);
        if (idx < 0) continue;
        const rest = str.slice(idx + MARKER_TRP_INV.length);
        for (const f of parseFoliosTraspaso(rest)) {
          if (!foliosTrpUsados.has(f)) foliosTrpUsados.set(f, g.id);
        }
      }

      const trpRepetidos = foliosTraspaso.filter((f) => foliosTrpUsados.has(f));
      if (trpRepetidos.length) {
        const first = foliosTrpUsados.get(trpRepetidos[0]);
        return {
          ok: false,
          error:
            'Folio(s) trp-{suc}-XXXX ya usados en otro gasto de traspaso.\n\n' +
            `Repite: ${trpRepetidos.join(', ')}\n` +
            (first ? `Gasto existente: ${first}\n\n` : '\n\n') +
            'No se puede duplicar el gasto del mismo traspaso.',
        };
      }
    }

    const markerTrp = `${MARKER_TRP_INV}${foliosTraspaso.join(',')}`;
    comentarioFinal = comentarioFinal.trim()
      ? `${comentarioFinal.trim()} · ${markerTrp}`.toUpperCase()
      : markerTrp.toUpperCase();
  }

  const sidCanon = sucursalIdCorte(sucursal);
  const row = {
    sucursal_id: sidCanon,
    modulo,
    categoria: gasto.categoria || 'GENERAL',
    subcategoria: gasto.subcategoria || '',
    comentario: comentarioFinal || '',
    monto: Number(gasto.monto) || 0,
    usuario_id: gasto.usuario_id || null,
    usuario_nombre: gasto.usuario_nombre || null,
    cerrado: false,
    // false = pendiente de descontar en el siguiente periodo de nómina.
    descontado_nomina: gasto.descontado_nomina === true,
    estado_aprobacion: estadoAprobacion,
    solicitado_por: opts.nombreActor || null,
  };
  if (!supabase) {
    const { data: prev } = await listarGastosTurno(null, sidCanon, modulo);
    const next = [...(prev || []), { ...row, id: `local-${Date.now()}`, created_at: new Date().toISOString() }];
    localStorage.setItem(lsKey(sidCanon, modulo, 'gastos'), JSON.stringify(next));
    emitirGastoCorteActualizado({ sucursal: sidCanon, modulo });
    return { ok: true, data: next };
  }
  const { data, error } = await supabase.from('cortes_contabilidad_gastos').insert([row]).select('*').single();
  if (error && /descontado_nomina/i.test(String(error.message || ''))) {
    const slim = { ...row };
    delete slim.descontado_nomina;
    const retry = await supabase.from('cortes_contabilidad_gastos').insert([slim]).select('*').single();
    if (retry.error) return { ok: false, error: retry.error.message };
    // Matriz de entregas...
    if (String(modulo || '').toLowerCase() === 'abarrotes') {
      try {
        await registrarEntregaDesdeGastoAbarrotes(supabase, {
          sucursalId: slim.sucursal_id,
          categoria: slim.categoria,
          subcategoria: slim.subcategoria,
          fecha: retry.data?.created_at || new Date(),
        });
      } catch {
        /* no bloquea el corte */
      }
    }
    emitirGastoCorteActualizado({ sucursal: sidCanon, modulo, gastoId: retry.data?.id });
    return { ok: true, data: retry.data, omitirIe: Boolean(omitirIe) };
  }
  if (error) return { ok: false, error: error.message };
  // Matriz de entregas: si es gasto PROVEEDORES en Abarrotes, anota día + nombre.
  if (String(modulo || '').toLowerCase() === 'abarrotes') {
    try {
      await registrarEntregaDesdeGastoAbarrotes(supabase, {
        sucursalId: row.sucursal_id,
        categoria: row.categoria,
        subcategoria: row.subcategoria,
        fecha: data?.created_at || new Date(),
      });
    } catch {
      /* no bloquea el corte */
    }
  }
  // Gastos aplican en corte sin aprobación.
  // Virtual/Garage → IE solo con recolección aprobada (gastos_ids).
  // Abarrotes → IE ABARROTES al cerrar/registrar (no hay recolección en ese módulo).
  // (omitirIe = nunca van a IE: inversión oficina, envío MAIN, etc.).
  emitirGastoCorteActualizado({ sucursal: sidCanon, modulo, gastoId: data?.id });
  return { ok: true, data, omitirIe: Boolean(omitirIe) };
}

export async function aprobarGastoTurno(supabase, gastoId, { nombre } = {}) {
  if (!supabase || !gastoId) return { ok: false, error: 'Gasto inválido.' };
  const { data, error } = await supabase
    .from('cortes_contabilidad_gastos')
    .update({
      estado_aprobacion: 'aprobado',
      aprobado_por: nombre || null,
      aprobado_at: new Date().toISOString(),
    })
    .eq('id', gastoId)
    .select('*')
    .single();
  if (error) return { ok: false, error: error.message };
  await marcarNotificacionAtendida(supabase, 'cortes_contabilidad_gastos', gastoId, nombre);
  // No enviar a IE aquí: los egresos de corte viajan con la recolección aprobada.
  return { ok: true, gasto: data };
}

export async function rechazarGastoTurno(supabase, gastoId, { nombre } = {}) {
  if (!supabase || !gastoId) return { ok: false, error: 'Gasto inválido.' };
  const { error } = await supabase
    .from('cortes_contabilidad_gastos')
    .update({ estado_aprobacion: 'rechazado', aprobado_por: nombre || null, aprobado_at: new Date().toISOString() })
    .eq('id', gastoId);
  if (error) return { ok: false, error: error.message };
  await marcarNotificacionAtendida(supabase, 'cortes_contabilidad_gastos', gastoId, nombre);
  return { ok: true };
}

/** Lista gastos pendientes de aprobación (admin) para un módulo/sucursal. */
export async function listarGastosPendientesAprobacion(supabase, sucursal, modulo) {
  if (!supabase) return { data: [], error: null };
  let q = supabase
    .from('cortes_contabilidad_gastos')
    .select('*')
    .eq('estado_aprobacion', 'pendiente_admin')
    .order('created_at', { ascending: true });
  if (sucursal) q = q.in('sucursal_id', sucursalesIdCorteQuery(sucursal));
  if (modulo) q = q.eq('modulo', modulo);
  const { data, error } = await q;
  if (error) return { data: [], error: error.message };
  return { data: data || [], error: null };
}

/**
 * Aprueba todos los gastos pendientes del módulo (p. ej. virtual) y los refleja en IE.
 * Si sucursal es null, aprueba de todas las tiendas del módulo.
 */
export async function aprobarTodosGastosPendientes(supabase, { sucursal, modulo, nombre } = {}) {
  if (!supabase) return { ok: false, error: 'Sin conexión.', aprobados: 0 };
  const { data, error } = await listarGastosPendientesAprobacion(supabase, sucursal, modulo);
  if (error) return { ok: false, error, aprobados: 0 };
  if (!data.length) return { ok: true, aprobados: 0, pendientes: 0 };

  let okCount = 0;
  const fallos = [];
  for (const g of data) {
    const res = await aprobarGastoTurno(supabase, g.id, { nombre });
    if (res.ok) okCount += 1;
    else fallos.push(res.error || g.id);
  }
  return {
    ok: fallos.length === 0,
    aprobados: okCount,
    pendientes: data.length,
    error: fallos.length ? fallos[0] : null,
  };
}

export function gastoCuentaEnCorte(gasto) {
  const est = gasto?.estado_aprobacion || 'aprobado';
  return est === 'aprobado';
}

export async function eliminarGastoTurno(supabase, id, sucursal, modulo) {
  if (!supabase) {
    const { data: prev } = await listarGastosTurno(null, sucursal, modulo);
    const next = (prev || []).filter((g) => String(g.id) !== String(id));
    localStorage.setItem(lsKey(sucursal, modulo, 'gastos'), JSON.stringify(next));
    return { ok: true };
  }
  // Si el gasto venía de un RIF vencido, marcar el RIF (corte se ajusta solo al borrar).
  try {
    const { data: gasto } = await supabase
      .from('cortes_contabilidad_gastos')
      .select('id,categoria,comentario')
      .eq('id', id)
      .maybeSingle();
    if (gasto && String(gasto.categoria || '').toUpperCase() === 'FONDO_REQUERIDO') {
      const { marcarGastoRifEliminado } = await import('../rifs.js');
      await marcarGastoRifEliminado(supabase, id);
    }
  } catch {
    /* ignore */
  }
  const { error } = await supabase.from('cortes_contabilidad_gastos').delete().eq('id', id);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function actualizarGastoTurno(supabase, id, patch, sucursal, modulo) {
  if (!id) return { ok: false, error: 'Sin ID de gasto.' };
  const row = {};
  if (patch.monto != null) row.monto = Number(patch.monto) || 0;
  if (patch.categoria != null) row.categoria = String(patch.categoria).trim().toUpperCase();
  if (patch.subcategoria != null) row.subcategoria = String(patch.subcategoria).trim().toUpperCase();
  if (patch.comentario != null) row.comentario = String(patch.comentario).trim().toUpperCase();
  if (patch.usuario_id != null) row.usuario_id = patch.usuario_id;
  if (patch.usuario_nombre != null) row.usuario_nombre = patch.usuario_nombre;

  if (!supabase) {
    const { data: prev } = await listarGastosTurno(null, sucursal, modulo);
    const actual = (prev || []).find((g) => String(g.id) === String(id));
    if (actual && patch.monto != null) {
      const propuesto = { ...actual, ...row, sucursal_id: sucursal };
      if (esRegistroConsumo(propuesto)) {
        const tope = await revisarLimiteConsumo(null, propuesto, { excluirGastoId: id });
        if (!tope.ok) return tope;
      }
    }
    const next = (prev || []).map((g) => (String(g.id) === String(id) ? { ...g, ...row } : g));
    localStorage.setItem(lsKey(sucursal, modulo, 'gastos'), JSON.stringify(next));
    return { ok: true };
  }
  if (patch.monto != null) {
    const { data: actual } = await supabase
      .from('cortes_contabilidad_gastos')
      .select('id, categoria, subcategoria, usuario_id, usuario_nombre, comentario, monto')
      .eq('id', id)
      .maybeSingle();
    if (actual) {
      const propuesto = { ...actual, ...row, sucursal_id: sucursal };
      if (esRegistroConsumo(propuesto)) {
        const tope = await revisarLimiteConsumo(supabase, propuesto, { excluirGastoId: id });
        if (!tope.ok) return tope;
      }
    }
  }
  const { error } = await supabase.from('cortes_contabilidad_gastos').update(row).eq('id', id);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

/**
 * Cierra los gastos del turno abierto para que el siguiente corte arranque en $0.
 * Los registros permanecen (historial / nómina) con cerrado=true.
 * @param {string[]|null} idsOpcionales — IDs en memoria del corte actual (más fiable).
 */
export async function limpiarGastosTurno(supabase, sucursal, modulo, idsOpcionales = null) {
  const sid = sucursalIdCorte(sucursal);
  const vars = sucursalesIdCorteQuery(sid);
  try {
    localStorage.setItem(lsKey(sid, modulo, 'gastos'), '[]');
  } catch {
    /* ignore */
  }

  if (!supabase) {
    return { ok: true, count: 0, soloLocal: true };
  }

  const idsSet = new Set(
    (idsOpcionales || []).map((id) => String(id)).filter((id) => id && !id.startsWith('local-')),
  );

  // Captura también cualquier gasto abierto que no esté en memoria (otro dispositivo / race).
  const { data: rows, error: eList } = await supabase
    .from('cortes_contabilidad_gastos')
    .select('id, cerrado')
    .in('sucursal_id', vars)
    .eq('modulo', modulo)
    .or(FILTRO_GASTO_ABIERTO)
    .limit(5000);

  if (eList) {
    if (faltaTabla(eList, 'cortes_contabilidad_gastos')) {
      return { ok: true, count: 0, aviso: AVISO_FALTA_CORTES, soloLocal: true };
    }
    return { ok: false, error: eList.message, count: 0 };
  }

  for (const g of rows || []) {
    if (g.cerrado !== true) idsSet.add(String(g.id));
  }

  const ids = [...idsSet];
  if (!ids.length) return { ok: true, count: 0 };

  const { data: updated, error } = await supabase
    .from('cortes_contabilidad_gastos')
    .update({ cerrado: true })
    .in('id', ids)
    .select('id');

  if (error) return { ok: false, error: error.message, count: 0 };

  // Verificación: no debe quedar ninguno abierto en esta sucursal/módulo.
  const { data: quedan, error: eCheck } = await supabase
    .from('cortes_contabilidad_gastos')
    .select('id, cerrado')
    .in('sucursal_id', vars)
    .eq('modulo', modulo)
    .or(FILTRO_GASTO_ABIERTO)
    .limit(5000);

  if (eCheck) return { ok: false, error: eCheck.message, count: (updated || []).length };

  const abiertos = (quedan || []).filter((g) => g.cerrado !== true);
  if (abiertos.length > 0) {
    // Segundo intento por si el primer update no aplicó a todos.
    const retryIds = abiertos.map((g) => g.id);
    const { error: e2 } = await supabase
      .from('cortes_contabilidad_gastos')
      .update({ cerrado: true })
      .in('id', retryIds)
      .select('id');
    if (e2) {
      return {
        ok: false,
        error: `Quedaron ${abiertos.length} gastos abiertos: ${e2.message}`,
        count: (updated || []).length,
      };
    }
    return { ok: true, count: ids.length, retried: retryIds.length };
  }

  return { ok: true, count: (updated || ids).length };
}

/**
 * Cierra gastos huérfanos: siguen abiertos pero ya están en el detalle de un cierre.
 * Corrige turnos donde limpiarGastosTurno falló o se ignoró el error.
 *
 * Garage: gastos/faltantes se snapshottean en cierres y recolecciones temporales a propósito
 * (persisten hasta máquinas en cero). Solo una recolección definitiva (`tipo_cierre === 'recoleccion'`)
 * debe poder marcarlos como huérfanos.
 */
export function idsGastosYaCerradosEnCierres(modulo, cierres = []) {
  const ids = new Set();
  for (const c of cierres || []) {
    if (modulo === 'garage') {
      const tipo = String(c?.detalle?.tipo_cierre || '').toLowerCase();
      // Solo recolección definitiva cierra el periodo; cierre / temporal dejan gastos abiertos.
      if (tipo !== 'recoleccion') continue;
    }
    // El corte general copia todos los gastos del día, también los que el cajero aún no cierra.
    if (modulo === 'abarrotes' && esCierreGeneralAbarrotes(c)) continue;
    const lista = c?.detalle?.gastos;
    if (!Array.isArray(lista)) continue;
    for (const g of lista) {
      if (g?.id) ids.add(String(g.id));
    }
  }
  return ids;
}

export async function cerrarGastosHuerfanosTrasCierre(supabase, sucursal, modulo) {
  const sid = sucursalIdCorte(sucursal);
  const vars = sucursalesIdCorteQuery(sid);
  if (!supabase) return { ok: true, count: 0 };

  const [{ data: abiertos, error: eAb }, { data: cierres, error: eCi }] = await Promise.all([
    supabase
      .from('cortes_contabilidad_gastos')
      .select('id, cerrado')
      .in('sucursal_id', vars)
      .eq('modulo', modulo)
      .or(FILTRO_GASTO_ABIERTO)
      .limit(5000),
    supabase
      .from('cortes_contabilidad_cierres')
      .select('id, folio, turno, detalle, created_at')
      .in('sucursal_id', vars)
      .eq('modulo', modulo)
      .order('created_at', { ascending: false })
      .limit(20),
  ]);

  if (eAb || eCi) return { ok: false, error: (eAb || eCi).message, count: 0 };

  const idsEnCierres = idsGastosYaCerradosEnCierres(modulo, cierres);

  const huerfanos = (abiertos || []).filter(
    (g) => g.cerrado !== true && idsEnCierres.has(String(g.id)),
  );
  if (!huerfanos.length) return { ok: true, count: 0 };

  const ids = huerfanos.map((g) => g.id);
  const limpia = await limpiarGastosTurno(supabase, sid, modulo, ids);
  return { ok: limpia.ok, count: ids.length, error: limpia.error };
}

export async function peekFolio(supabase, sucursal, modulo) {
  const prefijo = PREFIJOS[modulo] || 'X';
  const sid = sucursalIdCorte(sucursal);
  if (!supabase) {
    const key = lsKey(sid, modulo, 'folio');
    const n = (Number(localStorage.getItem(key)) || 0) + 1;
    if (modulo === 'abarrotes') return `AB-${String(n).padStart(3, '0')}`;
    return `${prefijo}-${String(n).padStart(3, '0')}`;
  }
  const vars = sucursalesIdCorteQuery(sid);
  const { data: rows } = await supabase
    .from('cortes_contabilidad_folios')
    .select('sucursal_id, ultimo')
    .in('sucursal_id', vars)
    .eq('modulo', modulo);
  const n = Math.max(0, ...(rows || []).map((r) => Number(r.ultimo) || 0)) + 1;
  if (modulo === 'abarrotes') return `AB-${String(n).padStart(3, '0')}`;
  return `${prefijo}-${String(n).padStart(3, '0')}`;
}

export async function siguienteFolio(supabase, sucursal, modulo) {
  const prefijo = PREFIJOS[modulo] || 'X';
  const sid = sucursalIdCorte(sucursal);
  if (!supabase) {
    const key = lsKey(sid, modulo, 'folio');
    const n = (Number(localStorage.getItem(key)) || 0) + 1;
    localStorage.setItem(key, String(n));
    if (modulo === 'abarrotes') return `AB-${String(n).padStart(3, '0')}`;
    return `${prefijo}-${String(n).padStart(3, '0')}`;
  }
  const vars = sucursalesIdCorteQuery(sid);
  const { data: rows } = await supabase
    .from('cortes_contabilidad_folios')
    .select('sucursal_id, ultimo')
    .in('sucursal_id', vars)
    .eq('modulo', modulo);
  const ultimo = Math.max(0, ...(rows || []).map((r) => Number(r.ultimo) || 0)) + 1;
  await supabase.from('cortes_contabilidad_folios').upsert(
    { sucursal_id: sid, modulo, ultimo, prefijo },
    { onConflict: 'sucursal_id,modulo' },
  );
  if (modulo === 'abarrotes') return `AB-${String(ultimo).padStart(3, '0')}`;
  return `${prefijo}-${String(ultimo).padStart(3, '0')}`;
}

/** Marca el folio recién usado y devuelve el siguiente (peek). */
export async function folioTrasCierre(supabase, sucursal, modulo, folioUsado) {
  const prefijo = PREFIJOS[modulo] || 'X';
  const nUsado = Number(String(folioUsado || '').replace(/\D/g, '')) || 0;
  const sid = sucursalIdCorte(sucursal);

  if (!supabase) {
    const key = lsKey(sid, modulo, 'folio');
    const actual = Number(localStorage.getItem(key)) || 0;
    const ultimo = Math.max(actual, nUsado);
    localStorage.setItem(key, String(ultimo));
    const next = ultimo + 1;
    if (modulo === 'abarrotes') return `AB-${String(next).padStart(3, '0')}`;
    return `${prefijo}-${String(next).padStart(3, '0')}`;
  }

  const vars = sucursalesIdCorteQuery(sid);
  const { data: rows } = await supabase
    .from('cortes_contabilidad_folios')
    .select('sucursal_id, ultimo')
    .in('sucursal_id', vars)
    .eq('modulo', modulo);
  const ultimo = Math.max(nUsado, ...(rows || []).map((r) => Number(r.ultimo) || 0));
  await supabase.from('cortes_contabilidad_folios').upsert(
    { sucursal_id: sid, modulo, ultimo, prefijo },
    { onConflict: 'sucursal_id,modulo' },
  );
  const next = ultimo + 1;
  if (modulo === 'abarrotes') return `AB-${String(next).padStart(3, '0')}`;
  return `${prefijo}-${String(next).padStart(3, '0')}`;
}

export async function registrarCierreCorte(supabase, payload) {
  const rowPayload = {
    ...payload,
    sucursal_id: sucursalIdCorte(payload?.sucursal_id),
  };
  if (!supabase) {
    const key = lsKey(rowPayload.sucursal_id, rowPayload.modulo, 'historial');
    let hist = [];
    try {
      hist = JSON.parse(localStorage.getItem(key) || '[]');
    } catch {
      hist = [];
    }
    const row = { ...rowPayload, id: `local-${Date.now()}`, created_at: new Date().toISOString() };
    hist.unshift(row);
    localStorage.setItem(key, JSON.stringify(hist.slice(0, 100)));
    return { ok: true, soloLocal: true, data: row };
  }
  const { data, error } = await supabase.from('cortes_contabilidad_cierres').insert([rowPayload]).select('*').single();
  if (error && faltaTabla(error, 'cortes_contabilidad_cierres')) {
    return { ok: false, error: AVISO_FALTA_CORTES };
  }
  if (error) return { ok: false, error: error.message };
  return { ok: true, data };
}

/** Recolecciones de corte pendientes de ABB/FJBB/JLBB para pasar a IE. */
export async function listarRecoleccionesPendientesIe(supabase, { sucursal = null, limit = 80 } = {}) {
  if (!supabase) return { data: [], error: null };
  let q = supabase
    .from('cortes_contabilidad_cierres')
    .select('*')
    .eq('turno', 'RECOLECCION')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (sucursal) q = q.in('sucursal_id', sucursalesIdCorteQuery(sucursal));
  const { data, error } = await q;
  if (error) return { data: [], error: error.message };
  const pend = (data || []).filter((c) => {
    const tipo = String(c?.detalle?.tipo_cierre || c?.turno || '').toLowerCase();
    if (tipo !== 'recoleccion') return false;
    return String(c?.detalle?.estado_aprobacion || '').toLowerCase() === 'pendiente_admin';
  });
  return { data: pend, error: null };
}

export async function aprobarRecoleccionCorteIe(supabase, cierreId, { nombre } = {}) {
  if (!supabase || !cierreId) return { ok: false, error: 'Recolección inválida.' };
  if (!esAprobadorRecoleccionIe(nombre)) {
    return { ok: false, error: 'Solo ABB, FJBB o JLBB pueden aprobar la recolección hacia IE.' };
  }
  const { data: row, error: errGet } = await supabase
    .from('cortes_contabilidad_cierres')
    .select('*')
    .eq('id', cierreId)
    .maybeSingle();
  if (errGet) return { ok: false, error: errGet.message };
  if (!row) return { ok: false, error: 'Recolección no encontrada.' };
  if (recoleccionAprobadaParaIe(row)) return { ok: true, data: row, yaAprobada: true };

  const detalle = {
    ...(row.detalle || {}),
    estado_aprobacion: 'aprobado',
    aprobado_por: nombre || null,
    aprobado_at: new Date().toISOString(),
  };
  const { data, error } = await supabase
    .from('cortes_contabilidad_cierres')
    .update({ detalle })
    .eq('id', cierreId)
    .select('*')
    .single();
  if (error) return { ok: false, error: error.message };

  try {
    const { liberarGastosCorteAIeTrasRecoleccion } = await import('../contVirtualEgresos.js');
    await liberarGastosCorteAIeTrasRecoleccion(supabase, data);
  } catch {
    /* no bloquear aprobación */
  }
  await marcarNotificacionAtendida(supabase, 'cortes_contabilidad_cierres', cierreId, nombre);
  return { ok: true, data };
}

export async function rechazarRecoleccionCorteIe(supabase, cierreId, { nombre } = {}) {
  if (!supabase || !cierreId) return { ok: false, error: 'Recolección inválida.' };
  if (!esAprobadorRecoleccionIe(nombre)) {
    return { ok: false, error: 'Solo ABB, FJBB o JLBB pueden rechazar la recolección hacia IE.' };
  }
  const { data: row, error: errGet } = await supabase
    .from('cortes_contabilidad_cierres')
    .select('detalle')
    .eq('id', cierreId)
    .maybeSingle();
  if (errGet) return { ok: false, error: errGet.message };
  if (!row) return { ok: false, error: 'Recolección no encontrada.' };

  const detalle = {
    ...(row.detalle || {}),
    estado_aprobacion: 'rechazado',
    aprobado_por: nombre || null,
    aprobado_at: new Date().toISOString(),
  };
  const { error } = await supabase.from('cortes_contabilidad_cierres').update({ detalle }).eq('id', cierreId);
  if (error) return { ok: false, error: error.message };
  await marcarNotificacionAtendida(supabase, 'cortes_contabilidad_cierres', cierreId, nombre);
  return { ok: true };
}

export async function notificarRecoleccionPendienteIe(supabase, cierre) {
  if (!supabase || !cierre?.id) return { ok: true };
  const tienda = etiquetaTienda(cierre.sucursal_id || 'MAIN');
  const monto = Number(cierre?.detalle?.recoleccion_contabilidad
    ?? ((Number(cierre?.detalle?.recoleccion) || 0) + (Number(cierre?.detalle?.gastos_total) || 0))) || 0;
  return crearNotificacion(supabase, {
    sucursal_id: cierre.sucursal_id || 'MAIN',
    tipo: TIPOS_NOTIF.RECOLECCION_CORTE_IE,
    ref_tabla: 'cortes_contabilidad_cierres',
    ref_id: cierre.id,
    titulo: `Recolección pendiente IE · ${tienda}`,
    mensaje: `${cierre.usuario_nombre || 'Recolector'} · ${cierre.folio || ''} · $${monto.toFixed(2)} · requiere ABB/FJBB/JLBB`,
  });
}

function leerHistorialLocal(sucursal, modulo) {
  try {
    const raw = localStorage.getItem(lsKey(sucursal, modulo, 'historial'));
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function guardarHistorialLocal(sucursal, modulo, hist) {
  localStorage.setItem(lsKey(sucursal, modulo, 'historial'), JSON.stringify(hist || []));
}

/** Historial del cajero: en Abarrotes el corte general (CGA) no se lista ni arrastra caja. */
export function filtrarHistorialCajero(modulo, rows) {
  const lista = rows || [];
  if (String(modulo || '') !== 'abarrotes') return lista;
  return lista.filter((h) => !esCierreGeneralAbarrotes(h));
}

/** Lista cierres activos (no borrados). */
export async function listarCierresCorte(supabase, sucursal, modulo, limit = null) {
  const sid = sucursalIdCorte(sucursal);
  const vars = sucursalesIdCorteQuery(sid);
  const lim = Number.isFinite(Number(limit)) && Number(limit) > 0
    ? Math.min(500, Math.round(Number(limit)))
    : limiteHistorialCierresCorte(modulo);
  // El corte general comparte la tabla. Se pide un margen y luego se quita, para no recortar cierres del cajero.
  const limQuery = modulo === 'abarrotes' ? Math.min(500, lim + Math.ceil(lim / 2)) : lim;
  if (!supabase) {
    const hist = filtrarHistorialCajero(
      modulo,
      leerHistorialLocal(sid, modulo).filter((h) => !h?.deleted_at),
    ).slice(0, lim);
    return { data: hist };
  }
  let q = await supabase
    .from('cortes_contabilidad_cierres')
    .select('*')
    .in('sucursal_id', vars)
    .eq('modulo', modulo)
    .is('deleted_at', null)
    .is('archived_at', null)
    .order('created_at', { ascending: false })
    .limit(limQuery);
  if (q.error && String(q.error.message || '').toLowerCase().includes('archived_at')) {
    q = await supabase
      .from('cortes_contabilidad_cierres')
      .select('*')
      .in('sucursal_id', vars)
      .eq('modulo', modulo)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(limQuery);
  }
  if (q.error && faltaColumnaDeletedAt(q.error)) {
    q = await supabase
      .from('cortes_contabilidad_cierres')
      .select('*')
      .in('sucursal_id', vars)
      .eq('modulo', modulo)
      .order('created_at', { ascending: false })
      .limit(limQuery);
    return {
      data: filtrarHistorialCajero(modulo, q.data).slice(0, lim),
      error: q.error?.message || null,
      aviso: AVISO_FALTA_SOFT_DELETE_CIERRES,
    };
  }
  return {
    data: filtrarHistorialCajero(modulo, q.data).slice(0, lim),
    error: q.error?.message || null,
  };
}

/** Lista cierres en papelera (soft-delete). */
export async function listarCierresCorteEliminados(supabase, sucursal, modulo, limit = 30) {
  const sid = sucursalIdCorte(sucursal);
  const vars = sucursalesIdCorteQuery(sid);
  if (!supabase) {
    const hist = filtrarHistorialCajero(
      modulo,
      leerHistorialLocal(sid, modulo).filter((h) => !!h?.deleted_at),
    )
      .sort((a, b) => new Date(b.deleted_at || 0) - new Date(a.deleted_at || 0))
      .slice(0, limit);
    return { data: hist };
  }
  const { data, error } = await supabase
    .from('cortes_contabilidad_cierres')
    .select('*')
    .in('sucursal_id', vars)
    .eq('modulo', modulo)
    .not('deleted_at', 'is', null)
    .order('deleted_at', { ascending: false })
    .limit(limit);
  if (error && faltaColumnaDeletedAt(error)) {
    return { data: [], aviso: AVISO_FALTA_SOFT_DELETE_CIERRES };
  }
  return { data: filtrarHistorialCajero(modulo, data).slice(0, limit), error: error?.message || null };
}

export async function actualizarDetalleCierre(supabase, id, patchDetalle, sucursal, modulo) {
  if (!id) return { ok: false, error: 'Cierre inválido.' };
  if (!supabase) {
    const key = lsKey(sucursal, modulo, 'historial');
    let hist = [];
    try {
      hist = JSON.parse(localStorage.getItem(key) || '[]');
    } catch {
      hist = [];
    }
    const next = hist.map((h) =>
      String(h.id) === String(id) ? { ...h, detalle: { ...(h.detalle || {}), ...patchDetalle } } : h,
    );
    localStorage.setItem(key, JSON.stringify(next));
    return { ok: true, soloLocal: true };
  }
  const { data: row, error: errGet } = await supabase
    .from('cortes_contabilidad_cierres')
    .select('detalle')
    .eq('id', id)
    .maybeSingle();
  if (errGet) return { ok: false, error: errGet.message };
  if (!row) return { ok: false, error: 'Cierre no encontrado.' };
  const detalle = { ...(row.detalle || {}), ...patchDetalle };
  const { error } = await supabase.from('cortes_contabilidad_cierres').update({ detalle }).eq('id', id);
  if (error) return { ok: false, error: error.message };
  return { ok: true, detalle };
}

/**
 * Corrige un solo cierre. `ajuste_nomina` se resta de la caja escrita en el
 * formulario y queda anotado en el detalle. No toca otros folios ni la caja abierta.
 */
export function patchCierreHistorial(row, patch = {}) {
  const ajusteNomina = patch.ajuste_nomina != null && patch.ajuste_nomina !== ''
    ? round2Store(patch.ajuste_nomina)
    : 0;
  if (ajusteNomina > 0 && esCierreGeneralAbarrotes(row)) {
    return { error: 'El corte general no se corrige desde el historial del cajero.' };
  }

  const ventas = patch.ventas != null ? Number(patch.ventas) : undefined;
  const cajaEscrita = patch.caja_actual != null ? round2Store(patch.caja_actual) : undefined;
  const folio = patch.folio != null ? String(patch.folio).trim() : undefined;
  const comentarios = patch.comentarios != null ? String(patch.comentarios) : undefined;
  const recoleccion = patch.recoleccion != null ? Number(patch.recoleccion) : undefined;
  const gastosTotal = patch.gastos_total != null ? Number(patch.gastos_total) : undefined;
  const fechaNegocio = patch.fecha_negocio != null ? String(patch.fecha_negocio).slice(0, 10) : undefined;

  let detalle = { ...(row?.detalle || {}) };
  if (comentarios !== undefined) detalle.comentarios = comentarios;
  if (fechaNegocio !== undefined) detalle.fecha_negocio = fechaNegocio;
  if (recoleccion !== undefined || gastosTotal !== undefined) {
    const efectivo = recoleccion !== undefined
      ? recoleccion
      : Number(detalle.recoleccion ?? detalle.recoleccion_turno) || 0;
    const gastos = gastosTotal !== undefined
      ? gastosTotal
      : Number(detalle.gastos_total) || 0;
    detalle = {
      ...detalle,
      ...detalleRecoleccionParaIe({
        efectivo,
        gastosTotal: gastos,
        extras: { fecha_negocio: detalle.fecha_negocio },
      }),
    };
  }

  let caja = cajaEscrita;
  if (ajusteNomina > 0) {
    const base = cajaEscrita != null ? cajaEscrita : round2Store(row?.caja_actual);
    caja = round2Store(base - ajusteNomina);
    const nota = `Nómina descontada en este cierre: $${ajusteNomina.toFixed(2)}. No cambia la caja del cierre siguiente.`;
    const prevCom = String(detalle.comentarios || '');
    detalle = {
      ...detalle,
      ajuste_nomina_monto: round2Store(round2Store(detalle.ajuste_nomina_monto) + ajusteNomina),
      ajuste_nomina_en: new Date().toISOString(),
      ajuste_nomina_sin_arrastre: true,
      comentarios: prevCom.includes(nota) ? prevCom : [prevCom.trim(), nota].filter(Boolean).join('\n'),
    };
  }

  return {
    update: {
      ...(ventas !== undefined ? { ventas } : {}),
      ...(caja !== undefined ? { caja_actual: caja } : {}),
      ...(folio !== undefined ? { folio } : {}),
      detalle,
    },
  };
}

/** Actualiza un cierre del historial (corrección admin/gerente). Solo ese folio. */
export async function actualizarCierreCorte(supabase, id, patch, sucursal, modulo) {
  if (!id) return { ok: false, error: 'Cierre inválido.' };

  if (!supabase) {
    const key = lsKey(sucursal, modulo, 'historial');
    let hist = [];
    try {
      hist = JSON.parse(localStorage.getItem(key) || '[]');
    } catch {
      hist = [];
    }
    let errorAjuste = null;
    const next = hist.map((h) => {
      if (String(h.id) !== String(id)) return h;
      const built = patchCierreHistorial(h, patch);
      if (built.error) {
        errorAjuste = built.error;
        return h;
      }
      return { ...h, ...built.update };
    });
    if (errorAjuste) return { ok: false, error: errorAjuste };
    localStorage.setItem(key, JSON.stringify(next));
    return { ok: true, soloLocal: true, data: next.find((h) => String(h.id) === String(id)) };
  }

  const { data: row, error: errGet } = await supabase
    .from('cortes_contabilidad_cierres')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (errGet) return { ok: false, error: errGet.message };
  if (!row) return { ok: false, error: 'Cierre no encontrado.' };

  const built = patchCierreHistorial(row, patch);
  if (built.error) return { ok: false, error: built.error };

  const { data, error } = await supabase
    .from('cortes_contabilidad_cierres')
    .update(built.update)
    .eq('id', id)
    .select('*')
    .single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, data };
}

/**
 * Mueve un cierre a la papelera (soft-delete).
 * Si aún no existe la columna deleted_at, hace borrado definitivo y avisa.
 */
export async function eliminarCierreCorte(supabase, id, sucursal, modulo, meta = {}) {
  if (!id) return { ok: false, error: 'Cierre inválido.' };
  const deletedAt = new Date().toISOString();
  const deletedBy = meta.deletedBy || meta.usuario_nombre || null;
  if (!supabase) {
    const hist = leerHistorialLocal(sucursal, modulo);
    const next = hist.map((h) =>
      String(h.id) === String(id) ? { ...h, deleted_at: deletedAt, deleted_by: deletedBy } : h,
    );
    guardarHistorialLocal(sucursal, modulo, next);
    return { ok: true, soloLocal: true };
  }
  const { error } = await supabase
    .from('cortes_contabilidad_cierres')
    .update({ deleted_at: deletedAt, deleted_by: deletedBy })
    .eq('id', id);
  if (error && faltaTabla(error, 'cortes_contabilidad_cierres')) {
    return { ok: false, error: AVISO_FALTA_CORTES };
  }
  if (error && faltaColumnaDeletedAt(error)) {
    const hard = await supabase.from('cortes_contabilidad_cierres').delete().eq('id', id);
    if (hard.error) return { ok: false, error: hard.error.message, aviso: AVISO_FALTA_SOFT_DELETE_CIERRES };
    return { ok: true, definitivo: true, aviso: AVISO_FALTA_SOFT_DELETE_CIERRES };
  }
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

/** Restaura un cierre desde la papelera. */
export async function restaurarCierreCorte(supabase, id, sucursal, modulo) {
  if (!id) return { ok: false, error: 'Cierre inválido.' };
  if (!supabase) {
    const hist = leerHistorialLocal(sucursal, modulo);
    const next = hist.map((h) =>
      String(h.id) === String(id) ? { ...h, deleted_at: null, deleted_by: null } : h,
    );
    guardarHistorialLocal(sucursal, modulo, next);
    return { ok: true, soloLocal: true };
  }
  const { error } = await supabase
    .from('cortes_contabilidad_cierres')
    .update({ deleted_at: null, deleted_by: null })
    .eq('id', id);
  if (error && faltaTabla(error, 'cortes_contabilidad_cierres')) {
    return { ok: false, error: AVISO_FALTA_CORTES };
  }
  if (error && faltaColumnaDeletedAt(error)) {
    return { ok: false, error: AVISO_FALTA_SOFT_DELETE_CIERRES };
  }
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
