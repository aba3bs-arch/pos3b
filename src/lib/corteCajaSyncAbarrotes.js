/**
 * Al guardar/corregir Corte de caja, empuja el Total sistema (neto registrado)
 * al campo «venta» del Corte Abarrotes abierto (misma sucursal).
 *
 * Un turno = una clave. Si ese monto ya está en el campo, guardar o corregir
 * lo actualiza. No se vuelve a sumar.
 * Un turno que ya se cerró en Abarrotes no regresa al corte abierto.
 */

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function sumaMapa(map) {
  return round2(
    Object.values(map || {}).reduce((a, v) => a + (Number(v) || 0), 0),
  );
}

/** Fecha de negocio Nogales; no usar slice UTC de un timestamptz (≥17:00 salta de día). */
export function ymdClaveVentaPos(fecha) {
  const s = String(fecha || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // Datetime sin zona: conservar el calendario escrito (tests / inputs locales).
  if (/^\d{4}-\d{2}-\d{2}T/.test(s) && !/[zZ]|[+-]\d{2}:?\d{2}$/.test(s)) {
    return s.slice(0, 10);
  }
  if (!s) return '';
  try {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString('en-CA', { timeZone: 'America/Hermosillo' });
    }
  } catch {
    /* ignore */
  }
  return s.slice(0, 10);
}

/**
 * Familia estable del turno (diurno / nocturno / …).
 * «Turno diurno», «diurno» y mayúsculas son el mismo turno.
 */
export function turnoCanonVentaPos(turnoId, turnoNombre = '') {
  const id = String(turnoId || '').trim();
  const idl = id.toLowerCase();
  const nom = String(turnoNombre || id).toLowerCase();
  if (idl === 'diurno' || nom.includes('diurno')) return 'diurno';
  if (idl === 'nocturno' || nom.includes('nocturn')) return 'nocturno';
  if (idl === 'manana' || idl === 'mañana' || nom.includes('mañana') || nom.includes('manana')) return 'manana';
  if (idl === 'tarde' || nom.includes('tarde')) return 'tarde';
  if (idl === 'noche' || nom.includes('noche')) return 'noche';
  return id || 'sin-turno';
}

function parseClaveVentaPos(clave) {
  const raw = String(clave || '').trim();
  const pipe = raw.indexOf('|');
  if (pipe < 0) return { fecha: '', turnoId: raw };
  return { fecha: raw.slice(0, pipe), turnoId: raw.slice(pipe + 1) };
}

/** Clave estable por fecha+turno (corregir reemplaza, no duplica). */
export function claveVentaPosCorteCaja({ fecha, turnoId, turnoNombre } = {}) {
  const f = ymdClaveVentaPos(fecha);
  const t = turnoCanonVentaPos(turnoId, turnoNombre);
  return `${f}|${t}`;
}

export function canonicalizarClaveVentaPos(clave, turnoNombre = '') {
  const { fecha, turnoId } = parseClaveVentaPos(clave);
  if (!fecha && !turnoId) return '';
  return claveVentaPosCorteCaja({ fecha, turnoId, turnoNombre });
}

/**
 * Unifica alias del mismo turno. No suma: si «diurno» y «Turno diurno»
 * aparecen juntos, queda un solo monto (el de la clave canónica, o el último).
 */
export function compactarMapaVentaPos(map = {}) {
  const next = {};
  if (!map || typeof map !== 'object' || Array.isArray(map)) return next;
  for (const [k, v] of Object.entries(map)) {
    const ck = canonicalizarClaveVentaPos(k);
    if (!ck || ck.startsWith('|')) continue;
    next[ck] = round2(v);
  }
  return next;
}

function turnoDeClaveVentaPos(clave) {
  const { turnoId } = parseClaveVentaPos(clave);
  return turnoCanonVentaPos(turnoId, turnoId);
}

function diasEntreClavesVenta(a, b) {
  const fa = parseClaveVentaPos(a).fecha;
  const fb = parseClaveVentaPos(b).fecha;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fa) || !/^\d{4}-\d{2}-\d{2}$/.test(fb)) return 99;
  const da = Date.parse(`${fa}T00:00:00Z`);
  const db = Date.parse(`${fb}T00:00:00Z`);
  if (!Number.isFinite(da) || !Number.isFinite(db)) return 99;
  return Math.abs(Math.round((db - da) / 86400000));
}

/**
 * El mismo turno no se cuenta dos veces (fecha de negocio y fecha calendario,
 * o un cierre de más temprano que dejó el mismo dinero).
 * Se queda la clave que se está guardando.
 */
function quitarMismoTurnoDuplicado(map, clave, { ventaCampo = 0, monto = 0 } = {}) {
  const next = { ...map };
  const turno = turnoDeClaveVentaPos(clave);
  if (!turno) return next;
  for (const k of Object.keys(next)) {
    if (k === clave || turnoDeClaveVentaPos(k) !== turno) continue;
    if (diasEntreClavesVenta(clave, k) > 1) continue;
    const otro = round2(next[k]);
    const mismoDinero = Math.abs(otro - monto) < 0.01
      || Math.abs(otro - ventaCampo) < 0.01
      || Math.abs(ventaCampo - (otro + monto)) < 0.01;
    if (mismoDinero) delete next[k];
  }
  return next;
}

function mapasVentaPosIguales(a, b) {
  const ka = Object.keys(a || {});
  const kb = Object.keys(b || {});
  if (ka.length !== kb.length) return false;
  return ka.every((k) => round2(a[k]) === round2(b[k]));
}

/**
 * Repara un estado ya duplicado (alias de turno o venta = 2× el corte).
 * Si el mapa está vacío, no toca una venta capturada a mano.
 */
export function repararVentaPosEnEstado(estado = {}) {
  const raw = estado.venta_pos_por_corte;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length === 0) {
    return { estado: { ...estado }, cambio: false };
  }
  let compact = compactarMapaVentaPos(raw);
  const grupos = {};
  for (const k of Object.keys(compact)) {
    const turno = turnoDeClaveVentaPos(k);
    if (!grupos[turno]) grupos[turno] = [];
    grupos[turno].push(k);
  }
  for (const keys of Object.values(grupos)) {
    if (keys.length < 2) continue;
    keys.sort();
    const conservar = keys[keys.length - 1];
    for (const k of keys) {
      if (k === conservar) continue;
      if (diasEntreClavesVenta(conservar, k) > 1) continue;
      delete compact[k];
    }
  }
  const sumaRaw = sumaMapa(raw);
  const suma = sumaMapa(compact);
  const prev = round2(estado.venta);
  const unTurno = Object.keys(compact).length === 1;
  const keysCambiaron = !mapasVentaPosIguales(raw, compact);
  let venta = prev;
  let ventaCambio = false;
  if (Object.keys(compact).length > 0) {
    if (Math.abs(prev - sumaRaw) < 0.01 && Math.abs(sumaRaw - suma) > 0.009) {
      venta = suma;
      ventaCambio = true;
    } else if (unTurno && Math.abs(prev - 2 * suma) < 0.01) {
      venta = suma;
      ventaCambio = true;
    } else if (Math.abs(prev - suma) < 0.01) {
      venta = suma;
    }
  }
  const cambio = keysCambiaron || ventaCambio;
  return {
    estado: {
      ...estado,
      venta_pos_por_corte: compact,
      venta,
    },
    cambio,
  };
}

/**
 * Arma el mapa a partir de cortes de caja: un monto por fecha+turno (el más reciente).
 */
export function mapaVentaPosDesdeCortes(cortes = []) {
  const latestTs = {};
  const map = {};
  for (const c of cortes || []) {
    const fecha = ymdClaveVentaPos(c.fecha);
    if (!fecha) continue;
    const clave = claveVentaPosCorteCaja({
      fecha,
      turnoId: c.turno_id || c.turnoId,
      turnoNombre: c.turno_nombre || c.turnoNombre,
    });
    const ts = new Date(c.corregido_at || c.updated_at || c.created_at || c.hora || 0).getTime();
    const t = Number.isFinite(ts) ? ts : 0;
    if (latestTs[clave] != null && t < latestTs[clave]) continue;
    latestTs[clave] = t;
    map[clave] = round2(c.total_ventas ?? c.totalVentas);
  }
  return map;
}

/**
 * Actualiza el mapa venta_pos_por_corte.
 * El mismo turno se reemplaza. Si el campo ya trae una venta capturada a mano
 * (no coincide con la suma de los cortes), esa captura se sustituye por el
 * Total sistema: no se le suma encima.
 * @param {object} estado
 * @param {{ clave?: string, fecha?: string, turnoId?: string, turnoNombre?: string, totalVentas?: number, clavesReemplazar?: string[] }} aporte
 */
export function aplicarVentaPosEnEstadoAbarrotes(estado = {}, aporte = {}) {
  const clave = canonicalizarClaveVentaPos(
    String(aporte.clave || claveVentaPosCorteCaja(aporte) || '').trim(),
    aporte.turnoNombre,
  );
  if (!clave) return { ...estado };
  const baseMap = compactarMapaVentaPos(estado.venta_pos_por_corte);
  for (const old of aporte.clavesReemplazar || []) {
    const ck = canonicalizarClaveVentaPos(old, aporte.turnoNombre);
    if (ck) delete baseMap[ck];
    if (old) delete baseMap[old];
  }
  const ventaCampo = round2(estado.venta);
  const turno = turnoDeClaveVentaPos(clave);
  let sumaOtros = 0;
  let sumaEste = 0;
  for (const [k, v] of Object.entries(baseMap)) {
    const parte = round2(v);
    if (turnoDeClaveVentaPos(k) === turno) sumaEste = round2(sumaEste + parte);
    else sumaOtros = round2(sumaOtros + parte);
  }
  const sumaAntes = round2(sumaOtros + sumaEste);
  const monto = round2(aporte.totalVentas ?? aporte.efectivoEsperado);
  // Captura a mano: el campo no es la suma de los cortes ni solo los otros turnos.
  const capturaManual = ventaCampo > 0.009
    && Math.abs(ventaCampo - sumaAntes) > 0.009
    && Math.abs(ventaCampo - sumaOtros) > 0.009;
  let map = quitarMismoTurnoDuplicado(baseMap, clave, { ventaCampo, monto });
  if (capturaManual) {
    // Lo que dejaron en el campo (celular / cálculo de recolección) se sustituye
    // por este Total sistema. No se suma a los turnos que ya estaban.
    map = {};
  }
  map[clave] = monto;
  return {
    ...estado,
    venta_pos_por_corte: map,
    venta: sumaMapa(map),
  };
}

/**
 * Suma el ajuste del candado (opción registrar venta) a la venta de abarrotes
 * para el cierre/ticket, sin esperar a guardar el Corte de caja.
 */
export function aplicarAjusteRecargaMpEnVentaAbarrotes(estado = {}, montoAjuste, {
  fecha,
  turnoId,
  turnoNombre,
} = {}) {
  const monto = round2(montoAjuste);
  if (!(monto > 0.009)) {
    return { ...estado, venta: round2(estado.venta) };
  }
  const map = compactarMapaVentaPos(estado.venta_pos_por_corte);
  if (Object.keys(map).length > 0) {
    const clave = claveVentaPosCorteCaja({ fecha, turnoId, turnoNombre });
    map[clave] = round2((Number(map[clave]) || 0) + monto);
    return {
      ...estado,
      venta_pos_por_corte: map,
      venta: sumaMapa(map),
    };
  }
  return {
    ...estado,
    venta: round2((Number(estado.venta) || 0) + monto),
  };
}

function esCierreGeneralFila(row) {
  const tipo = String(row?.detalle?.tipo_cierre || '').toLowerCase();
  if (tipo === 'cierre_diario') return true;
  if (/^CGA-\d/i.test(String(row?.folio || '').trim())) return true;
  const turno = String(row?.turno || '').trim().toLowerCase();
  return turno === 'corte general';
}

/** Recolección / temporal: no cierra la venta del turno; no debe restar del vivo. */
function esRecoleccionFila(row) {
  const tipo = String(row?.detalle?.tipo_cierre || '').toLowerCase();
  return tipo === 'recoleccion' || tipo === 'recoleccion_temporal';
}

/**
 * Solo cierres operativos de cajero cuentan para «venta ya aplicada».
 * Corte general y recolecciones no restan del Total sistema en vivo.
 */
function cierresQueAplicanVenta(cierres = []) {
  return [...(cierres || [])].filter((c) => c && !esCierreGeneralFila(c) && !esRecoleccionFila(c));
}

function turnoCierreCanon(cierre) {
  const id = cierre?.turno_id || cierre?.turnoId || cierre?.detalle?.turno_id || '';
  const nom = cierre?.turno || cierre?.turno_nombre || cierre?.detalle?.turno_nombre || '';
  if (!String(id).trim() && !String(nom).trim()) return '';
  return turnoCanonVentaPos(id, nom);
}

/**
 * ¿El turno de la clave ya había terminado a la hora del cierre?
 * Evita que un cierre nocturno a las 07:10 “se trague” el diurno recién arrancado.
 */
function turnoDeClaveYaTerminadoEn(clave, atDate) {
  const { turnoId } = parseClaveVentaPos(clave);
  const t = turnoDeCatalogo(turnoId, []);
  if (!t?.hora_inicio || !t?.hora_fin) return true;
  const ini = String(t.hora_inicio).slice(0, 5);
  const fin = String(t.hora_fin).slice(0, 5);
  const [hi, mi] = ini.split(':').map(Number);
  const [hf, mf] = fin.split(':').map(Number);
  const d = atDate instanceof Date ? atDate : new Date(atDate || Date.now());
  if (Number.isNaN(d.getTime())) return true;
  // Misma lógica que turnos.horaEnTurno (Nogales).
  let parts;
  try {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Hermosillo',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(d);
  } catch {
    return true;
  }
  const hora = Number(parts.find((p) => p.type === 'hour')?.value);
  const minuto = Number(parts.find((p) => p.type === 'minute')?.value);
  const ahora = (Number.isFinite(hora) ? hora : 0) * 60 + (Number.isFinite(minuto) ? minuto : 0);
  const a = (hi || 0) * 60 + (mi || 0);
  const b = (hf || 0) * 60 + (mf || 0);
  const enTurno = a < b ? (ahora >= a && ahora < b) : (ahora >= a || ahora < b);
  return !enTurno;
}

/**
 * Un cierre de otro turno no cuenta montos de una clave cuyo turno aún corre
 * (caso 3B2: nocturno cierra a las 07:xx y el mapa ya traía ventas del diurno).
 * Un cierre del mismo turno, o de un turno ya terminado, sí cuenta (caso 3B5).
 */
function montoAplicadoDeCierreParaClave(cierre, clave, monto) {
  const v = round2(monto);
  if (!(v > 0.009)) return 0;
  const turnoClave = turnoDeClaveVentaPos(clave);
  const turnoCierre = turnoCierreCanon(cierre);
  if (!turnoCierre || !turnoClave || turnoCierre === turnoClave) return v;
  const at = new Date(cierre?.created_at || cierre?.hora || Date.now());
  if (turnoDeClaveYaTerminadoEn(clave, at)) return v;
  return 0;
}

function subconjuntoQueSuma(map, venta) {
  const entries = Object.entries(map);
  const n = entries.length;
  if (!n || n > 8) return null;
  const target = round2(venta);
  for (let mask = 1; mask < (2 ** n); mask += 1) {
    let suma = 0;
    const keys = [];
    for (let i = 0; i < n; i += 1) {
      if ((mask & (2 ** i)) === 0) continue;
      suma = round2(suma + entries[i][1]);
      keys.push(entries[i][0]);
    }
    if (Math.abs(suma - target) < 0.01) return new Set(keys);
  }
  return null;
}

/**
 * Cuánto de cada clave entró de verdad a la venta del cierre (la que mueve la caja).
 * Si el cierre no trae venta, el mapa completo cuenta (cortes viejos).
 * Si la venta solo cubre una parte del mapa, el resto no se cerró.
 */
export function montosAplicadosDeDetalle(detalle = {}) {
  const map = compactarMapaVentaPos(detalle?.venta_pos_por_corte);
  const keys = Object.keys(map);
  if (!keys.length) return {};
  const ventaRaw = detalle?.venta;
  if (ventaRaw == null || ventaRaw === '') return { ...map };
  const venta = round2(ventaRaw);
  const suma = sumaMapa(map);
  if (Math.abs(venta - suma) < 0.01) return { ...map };
  const exactos = keys.filter((k) => Math.abs(round2(map[k]) - venta) < 0.01);
  if (exactos.length === 1) {
    const out = {};
    for (const k of keys) out[k] = k === exactos[0] ? round2(map[k]) : 0;
    return out;
  }
  const subset = subconjuntoQueSuma(map, venta);
  if (subset) {
    const out = {};
    for (const k of keys) out[k] = subset.has(k) ? round2(map[k]) : 0;
    return out;
  }
  return { ...map };
}

/**
 * Si el cierre no trajo venta_pos_por_corte (cierres viejos / mapa vacío),
 * sintetiza una clave fecha|turno para que decidirVivoEnCursoAbarrotes
 * no crea que el saliente «nunca se cerró».
 */
function claveSinteticaCierreOperativo(cierre) {
  const det = cierre?.detalle || {};
  const map = compactarMapaVentaPos(det.venta_pos_por_corte);
  if (Object.keys(map).length) return '';
  const venta = round2(det.venta ?? cierre?.ventas);
  if (!(venta > 0.009)) return '';
  const turnoId = det.turno_sesion?.id || det.turno_id || cierre?.turno_id || '';
  const turnoNombre = det.turno_sesion?.nombre || det.turno_nombre
    || cierre?.turno || cierre?.turno_nombre || '';
  const canon = turnoCanonVentaPos(turnoId, turnoNombre);
  if (!canon || canon === 'sin-turno') return '';

  let fecha = ymdClaveVentaPos(det.fecha || cierre?.fecha || '');
  if (!fecha && cierre?.created_at) {
    fecha = ymdClaveVentaPos(cierre.created_at);
    // Nocturno cerrado en la mañana: fecha de negocio = día en que empezó.
    if ((canon === 'nocturno' || canon === 'noche') && fecha) {
      const t = turnoDeCatalogo(canon, det.turno_sesion ? [det.turno_sesion] : []);
      try {
        const at = new Date(cierre.created_at);
        const parts = new Intl.DateTimeFormat('en-US', {
          timeZone: 'America/Hermosillo',
          hour: 'numeric',
          minute: 'numeric',
          hourCycle: 'h23',
        }).formatToParts(at);
        const hour = Number(parts.find((p) => p.type === 'hour')?.value || 0);
        const minute = Number(parts.find((p) => p.type === 'minute')?.value || 0);
        const nowMin = hour * 60 + minute;
        const [hi, mi] = String(t.hora_inicio || '19:00').split(':').map(Number);
        const iniMin = (hi || 0) * 60 + (mi || 0);
        if (nowMin < iniMin) {
          const [y, m, d] = fecha.split('-').map(Number);
          const prev = new Date(Date.UTC(y, m - 1, d - 1));
          fecha = prev.toISOString().slice(0, 10);
        }
      } catch {
        /* keep fecha */
      }
    }
  }
  if (!fecha) return '';
  return claveVentaPosCorteCaja({ fecha, turnoId: canon, turnoNombre });
}

/** Lo ya metido en algún cierre operativo. Corte general y recolecciones no cuentan. */
export function montosAplicadosEnCierres(cierres = []) {
  const aplicados = {};
  for (const c of cierresQueAplicanVenta(cierres)) {
    let parte = montosAplicadosDeDetalle(c.detalle);
    if (!Object.keys(parte).length) {
      const ck = claveSinteticaCierreOperativo(c);
      const venta = round2(c?.detalle?.venta ?? c?.ventas);
      if (ck && venta > 0.009) parte = { [ck]: venta };
    }
    for (const [k, v] of Object.entries(parte)) {
      const cuenta = montoAplicadoDeCierreParaClave(c, k, v);
      if (!(cuenta > 0.009)) continue;
      aplicados[k] = Math.max(round2(aplicados[k] || 0), cuenta);
    }
  }
  return aplicados;
}

/**
 * Total sistema de caja que todavía no entró a un cierre de abarrotes.
 * La diferencia (corrección posterior) también queda pendiente.
 */
export function ventaPendientePorCorteCaja(cortes = [], cierres = []) {
  const caja = mapaVentaPosDesdeCortes(cortes);
  const aplicados = montosAplicadosEnCierres(cierres);
  const pendiente = {};
  for (const [k, total] of Object.entries(caja)) {
    const falta = round2(total - (aplicados[k] || 0));
    if (falta > 0.009) pendiente[k] = falta;
  }
  return pendiente;
}

/**
 * Tarjeta del corte de caja que entra junto con una venta que el cierre no tomó.
 * Si el cierre ya había metido parte de esa venta, la tarjeta no se vuelve a sumar.
 */
export function tarjetaPendientePorCorteCaja(cortes = [], pendiente = {}, cierres = []) {
  const aplicados = montosAplicadosEnCierres(cierres);
  const latest = {};
  for (const c of cortes || []) {
    const clave = claveVentaPosCorteCaja({
      fecha: c.fecha,
      turnoId: c.turno_id || c.turnoId,
      turnoNombre: c.turno_nombre || c.turnoNombre,
    });
    if (!clave || !pendiente[clave]) continue;
    if (round2(aplicados[clave]) > 0.009) continue;
    const ts = new Date(c.corregido_at || c.updated_at || c.created_at || c.hora || 0).getTime();
    const t = Number.isFinite(ts) ? ts : 0;
    if (latest[clave] && t < latest[clave].t) continue;
    latest[clave] = { t, elec: round2(c.electronico) };
  }
  return round2(Object.values(latest).reduce((a, v) => a + v.elec, 0));
}

/** Pone en el corte abierto la venta de caja que el cierre anterior no alcanzó a tomar. */
export function aplicarPendienteEnEstadoAbierto(estado = {}, pendiente = {}, tarjetaExtra = 0) {
  const keys = Object.keys(pendiente || {});
  if (!keys.length) return { estado, cambio: false };
  const map = compactarMapaVentaPos(estado.venta_pos_por_corte);
  const ventaCampo = round2(estado.venta);
  const sumaMap = sumaMapa(map);
  const capturaManual = ventaCampo > 0.009 && Math.abs(ventaCampo - sumaMap) > 0.009;
  if (capturaManual) return { estado, cambio: false };
  let cambio = false;
  for (const k of keys) {
    const v = round2(pendiente[k]);
    const actual = round2(map[k]);
    if (actual > 0.009 && actual + 0.009 >= v) continue;
    if (Math.abs(actual - v) < 0.01) continue;
    map[k] = v;
    cambio = true;
  }
  if (!cambio) return { estado: { ...estado, venta_pos_por_corte: map }, cambio: false };
  // Pago tarjeta es captura manual del cajero: no sumar electrónico de caja.
  void tarjetaExtra;
  return {
    estado: {
      ...estado,
      venta_pos_por_corte: map,
      venta: sumaMapa(map),
      tarjeta: round2(estado.tarjeta),
    },
    cambio: true,
  };
}

/** Claves de venta del último cierre de cajero que sí entraron a su venta. */
export function clavesVentaPosCerradas(cierres = []) {
  const lista = cierresQueAplicanVenta(cierres);
  lista.sort((a, b) => {
    const ta = new Date(a?.created_at || 0).getTime();
    const tb = new Date(b?.created_at || 0).getTime();
    return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
  });
  const ultimo = lista[0];
  if (!ultimo) return new Set();
  const aplicados = montosAplicadosDeDetalle(ultimo.detalle);
  const out = new Set();
  for (const [k, v] of Object.entries(aplicados)) {
    if (montoAplicadoDeCierreParaClave(ultimo, k, v) > 0.009) out.add(k);
  }
  return out;
}

export function turnoVentaYaCerrado(clave, cierres = []) {
  const ck = canonicalizarClaveVentaPos(clave);
  if (!ck) return false;
  return clavesVentaPosCerradas(cierres).has(ck);
}

/**
 * Quita del corte abierto las ventas que ya se cerraron en Abarrotes.
 * Si el campo era la suma (turno cerrado + turno nuevo), se queda solo lo abierto.
 */
export function estadoSinVentasYaCerradas(estado = {}, cierres = []) {
  const cerradas = clavesVentaPosCerradas(cierres);
  const map = compactarMapaVentaPos(estado.venta_pos_por_corte);
  if (!cerradas.size) {
    return { estado: { ...estado, venta_pos_por_corte: map }, cambio: false };
  }
  let quitado = 0;
  let cambio = false;
  for (const k of Object.keys(map)) {
    if (!cerradas.has(k)) continue;
    quitado = round2(quitado + (Number(map[k]) || 0));
    delete map[k];
    cambio = true;
  }
  if (!cambio) {
    return { estado: { ...estado, venta_pos_por_corte: map }, cambio: false };
  }
  const restante = sumaMapa(map);
  const prev = round2(estado.venta);
  const eraSuma = Math.abs(prev - round2(restante + quitado)) < 0.01
    || Math.abs(prev - quitado) < 0.01;
  return {
    estado: {
      ...estado,
      venta_pos_por_corte: map,
      venta: eraSuma ? restante : prev,
    },
    cambio: true,
  };
}

/**
 * Carga el estado abierto de abarrotes, aplica el Total sistema del corte de caja y guarda.
 * No debe tumbar el guardado del corte de caja si falla.
 */
export async function sincronizarVentaAbarrotesDesdeCorteCaja(supabase, {
  sucursal,
  fecha,
  turnoId,
  turnoNombre,
  totalVentas,
  /** @deprecated usar totalVentas (Total sistema) */
  efectivoEsperado,
  electronico = 0,
  clavesReemplazar = [],
} = {}) {
  if (!sucursal) {
    return { ok: false, skipped: true, error: 'Sin sucursal' };
  }
  const clave = claveVentaPosCorteCaja({ fecha, turnoId, turnoNombre });
  try {
    const { cargarEstadoCorte, guardarEstadoCorte, listarCierresCorte } = await import('./corteContabilidad/store.js');
    const cargado = await cargarEstadoCorte(supabase, sucursal, 'abarrotes');
    if (cargado?.lecturaFallida) {
      return { ok: false, error: cargado.error || 'No se pudo leer el corte de abarrotes' };
    }
    const baseRep = repararVentaPosEnEstado(cargado?.estado || {}).estado;
    let cierres = [];
    try {
      const hist = await listarCierresCorte(supabase, sucursal, 'abarrotes', 5);
      cierres = hist?.data || [];
    } catch {
      cierres = [];
    }
    const base = estadoSinVentasYaCerradas(baseRep, cierres).estado;
    const aplicados = montosAplicadosEnCierres(cierres);
    const ya = round2(aplicados[clave] || 0);
    const nuevo = round2(totalVentas ?? efectivoEsperado);
    const falta = round2(nuevo - ya);
    // Ese turno ya salió completo en un cierre: no lo vuelvas a meter.
    if (ya > 0.009 && falta <= 0.009) {
      return {
        ok: true,
        skipped: true,
        motivo: 'turno_ya_cerrado',
        clave,
        venta: round2(base.venta),
      };
    }
    const yaEnAbierto = round2((base.venta_pos_por_corte || {})[clave]);
    const next = aplicarVentaPosEnEstadoAbarrotes(
      base,
      {
        clave,
        fecha,
        turnoId,
        turnoNombre,
        totalVentas: ya > 0.009 ? falta : nuevo,
        clavesReemplazar,
      },
    );
    // Pago tarjeta es solo manual: no mandar electrónico del corte de caja.
    void electronico;
    void yaEnAbierto;
    next.tarjeta = round2(base.tarjeta);
    const guardado = await guardarEstadoCorte(supabase, sucursal, 'abarrotes', next);
    if (!guardado?.ok) {
      return { ok: false, error: guardado?.error || 'No se pudo guardar venta en abarrotes' };
    }
    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent(EVENTO_VENTA_ABARROTES_VIVO, {
          detail: { sucursal, estado: next, cambio: true, origen: 'corte_caja' },
        }));
      } catch { /* ignore */ }
    }
    return {
      ok: true,
      clave,
      venta: next.venta,
      soloLocal: !!guardado.soloLocal,
      aviso: guardado.aviso,
      estado: next,
    };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
}

/**
 * Al abrir Abarrotes, copia el Total sistema del corte de caja que todavía
 * no está en un cierre (o la diferencia si después lo corrigieron).
 */
export async function hidratarVentaAbarrotesDesdeCortesCaja(supabase, sucursal, estado, cierres = []) {
  if (!supabase || !sucursal) return { estado, cambio: false };
  try {
    const { consultarCortes, addDaysYmd, hoyYmdNogales } = await import('./corteCaja.js');
    const hoy = hoyYmdNogales();
    const desde = addDaysYmd(hoy, -2);
    const res = await consultarCortes(supabase, { sucursal, desde, limit: 40 });
    const cortes = (res?.data || []).filter((c) => {
      const f = ymdClaveVentaPos(c.fecha);
      return f && f >= desde;
    });
    const pendiente = ventaPendientePorCorteCaja(cortes, cierres);
    // Solo hidrata Venta total; Pago tarjeta lo escribe el cajero a mano.
    return aplicarPendienteEnEstadoAbierto(estado, pendiente, 0);
  } catch (err) {
    return { estado, cambio: false, error: err?.message || String(err) };
  }
}

/**
 * Total sistema en vivo del turno actual (mismas ventas que ve Corte de caja),
 * sin esperar a guardar el corte de caja.
 */
export async function cargarAporteVentaPosEnVivo(supabase, { sucursal, fecha, turno } = {}) {
  if (!supabase || !sucursal) {
    return { ok: false, skipped: true, error: 'Sin sucursal' };
  }
  try {
    const { fechaCorteSugerida } = await import('./corteCaja.js');
    const { cargarDiaCaja, resumirMovimientosCaja } = await import('./movimientosCaja.js');
    const { leerTurnos, turnoActual, nombreTurnoLegible } = await import('./turnos.js');
    // Turnos de ESTA sucursal (no el cache global / otra tienda de la caja).
    const t = turno || turnoActual(leerTurnos(sucursal));
    if (!t?.id) {
      return { ok: false, skipped: true, error: 'Sin turno' };
    }
    const ymd = fecha || fechaCorteSugerida(t);
    const dia = await cargarDiaCaja(supabase, { sucursal, fecha: ymd, turno: t });
    if (dia?.error) {
      return { ok: false, error: String(dia.error) };
    }
    const resumen = resumirMovimientosCaja(dia?.ventas || [], dia?.cancelaciones || []);
    return {
      ok: true,
      fecha: ymd,
      turnoId: t.id,
      turnoNombre: nombreTurnoLegible(t) || t.nombre || t.id,
      totalVentas: round2(resumen.total),
      electronico: round2(resumen.electronico),
      tickets: Number(resumen.ticketsBruto) || 0,
    };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
}

/**
 * Aplica el Total sistema en vivo al estado abierto de Abarrotes
 * (debe verse ANTES del cierre manual).
 * Misma clave fecha|turno que al guardar Corte de caja; no pisa captura manual
 * ni turnos ya cerrados en Abarrotes. Recolecciones / cierres de otro turno
 * que aún corre no cuentan como «ya cerrado» (ver montosAplicadosEnCierres).
 * No escribe Pago tarjeta: ese campo es solo captura manual del cajero.
 */
export function aplicarVentaPosEnVivoEnEstado(estado = {}, aporte = {}, cierres = []) {
  if (!aporte || aporte.ok === false) {
    return { estado: { ...estado }, cambio: false };
  }
  const clave = canonicalizarClaveVentaPos(
    String(aporte.clave || claveVentaPosCorteCaja(aporte) || '').trim(),
    aporte.turnoNombre,
  );
  if (!clave) return { estado: { ...estado }, cambio: false };

  const baseRep = repararVentaPosEnEstado(estado).estado;
  const base = estadoSinVentasYaCerradas(baseRep, cierres).estado;
  const aplicados = montosAplicadosEnCierres(cierres);
  const ya = round2(aplicados[clave] || 0);
  const nuevo = round2(aporte.totalVentas ?? aporte.efectivoEsperado);
  const falta = round2(nuevo - ya);
  if (ya > 0.009 && falta <= 0.009) {
    return { estado: base, cambio: false, motivo: 'turno_ya_cerrado' };
  }

  const mapAntes = compactarMapaVentaPos(base.venta_pos_por_corte);
  const ventaCampo = round2(base.venta);
  const sumaMap = sumaMapa(mapAntes);
  const capturaManual = ventaCampo > 0.009 && Math.abs(ventaCampo - sumaMap) > 0.009;
  if (capturaManual) {
    return { estado: base, cambio: false, motivo: 'captura_manual' };
  }

  const montoAplicar = ya > 0.009 ? falta : nuevo;
  const next = aplicarVentaPosEnEstadoAbarrotes(base, {
    clave,
    fecha: aporte.fecha,
    turnoId: aporte.turnoId,
    turnoNombre: aporte.turnoNombre,
    totalVentas: montoAplicar,
  });

  // Pago tarjeta es captura manual: nunca escribir electrónico del POS.
  next.tarjeta = round2(base.tarjeta);

  const ventaCambio = Math.abs(round2(next.venta) - round2(base.venta)) > 0.009;
  const mapaCambio = !mapasVentaPosIguales(mapAntes, compactarMapaVentaPos(next.venta_pos_por_corte));
  if (!ventaCambio && !mapaCambio) {
    return { estado: base, cambio: false };
  }
  return { estado: next, cambio: true, clave, venta: next.venta };
}

/** Turnos que el corte abierto todavía no cerró, más el turno en curso. */
export function clavesDeVentaAbierta(estado = {}, claveActual = '') {
  const map = compactarMapaVentaPos(estado?.venta_pos_por_corte);
  const out = Object.keys(map);
  const actual = canonicalizarClaveVentaPos(claveActual);
  if (actual && !out.includes(actual)) out.push(actual);
  return out;
}

/**
 * Aplica varios totales del POS (un turno cada uno).
 * El turno en curso debe ir al final (orden estable al aplicar aportes).
 */
export function aplicarAportesVentaPosEnVivo(estado = {}, aportes = [], cierres = []) {
  let actual = estado;
  let cambio = false;
  for (const aporte of aportes) {
    if (!aporte || aporte.ok === false) continue;
    const r = aplicarVentaPosEnVivoEnEstado(actual, aporte, cierres);
    actual = r.estado;
    if (r.motivo === 'captura_manual') {
      return { estado: actual, cambio: false, motivo: 'captura_manual' };
    }
    if (r.cambio) cambio = true;
  }
  return { estado: actual, cambio, motivo: cambio ? null : 'sin_cambio' };
}

/**
 * Deja en el mapa solo la clave indicada (reloj en vivo, o turno a entregar
 * antes del cierre). Quita cualquier otra para no sumar turnos ajenos.
 */
export function estadoSoloClaveReloj(estado = {}, claveClock = '') {
  const map = compactarMapaVentaPos(estado.venta_pos_por_corte);
  const ck = canonicalizarClaveVentaPos(claveClock) || claveClock;
  const keys = Object.keys(map);
  const soloReloj = keys.length === 0 || (keys.length === 1 && keys[0] === ck);
  if (soloReloj) {
    return { estado: { ...estado, venta_pos_por_corte: map }, cambio: false };
  }
  const v = ck && ck in map ? round2(map[ck]) : 0;
  return {
    estado: {
      ...estado,
      venta_pos_por_corte: ck && ck in map ? { [ck]: v } : {},
      venta: v,
    },
    cambio: true,
  };
}

function turnoDeCatalogo(turnoId, turnos = []) {
  const canon = turnoCanonVentaPos(turnoId, turnoId);
  const found = (turnos || []).find((t) => turnoCanonVentaPos(t.id, t.nombre) === canon);
  if (found?.hora_inicio && found?.hora_fin) return found;
  if (canon === 'nocturno' || canon === 'noche') {
    return { id: canon, nombre: 'Turno nocturno', hora_inicio: '19:00', hora_fin: '07:00' };
  }
  if (canon === 'tarde') {
    return { id: 'tarde', nombre: 'Tarde', hora_inicio: '14:00', hora_fin: '22:00' };
  }
  if (canon === 'manana') {
    return { id: 'manana', nombre: 'Mañana', hora_inicio: '06:00', hora_fin: '14:00' };
  }
  return { id: canon || 'diurno', nombre: 'Turno diurno', hora_inicio: '07:00', hora_fin: '19:00' };
}

export const EVENTO_VENTA_ABARROTES_VIVO = 'pos3b-abarrotes-venta-vivo';

/**
 * Lee ventas del turno en curso y actualiza Venta total del corte
 * Abarrotes abierto. Pensado para realtime/polling mientras la vista está abierta.
 */
export async function sincronizarVentaAbarrotesDesdePosEnVivo(supabase, {
  sucursal,
  estado,
  cierres = [],
  fecha,
  turno,
  persistir = true,
} = {}) {
  if (!supabase || !sucursal) {
    return { ok: false, skipped: true, error: 'Sin sucursal', estado };
  }
  const aporte = await cargarAporteVentaPosEnVivo(supabase, { sucursal, fecha, turno });
  if (!aporte?.ok) {
    return {
      ok: false,
      skipped: !!aporte?.skipped,
      error: aporte?.error,
      estado,
    };
  }
  let estadoBase = estado;
  let cierresBase = cierres;
  if (!estadoBase) {
    try {
      const { cargarEstadoCorte, listarCierresCorte } = await import('./corteContabilidad/store.js');
      const cargado = await cargarEstadoCorte(supabase, sucursal, 'abarrotes');
      if (cargado?.lecturaFallida) {
        return { ok: false, error: cargado.error || 'No se pudo leer abarrotes', estado };
      }
      estadoBase = cargado?.estado || {};
      if (!cierresBase?.length) {
        const hist = await listarCierresCorte(supabase, sucursal, 'abarrotes', 5);
        cierresBase = hist?.data || [];
      }
    } catch (err) {
      return { ok: false, error: err?.message || String(err), estado };
    }
  }
  const aplicado = aplicarVentaPosEnVivoEnEstado(estadoBase, aporte, cierresBase);
  if (!aplicado.cambio) {
    return {
      ok: true,
      cambio: false,
      motivo: aplicado.motivo,
      estado: aplicado.estado,
      aporte,
    };
  }
  if (persistir) {
    try {
      const { guardarEstadoCorte } = await import('./corteContabilidad/store.js');
      const guardado = await guardarEstadoCorte(supabase, sucursal, 'abarrotes', aplicado.estado);
      if (!guardado?.ok) {
        return {
          ok: false,
          error: guardado?.error || 'No se pudo guardar venta en vivo',
          estado: aplicado.estado,
          aporte,
        };
      }
    } catch (err) {
      return { ok: false, error: err?.message || String(err), estado: aplicado.estado, aporte };
    }
  }
  return {
    ok: true,
    cambio: true,
    estado: aplicado.estado,
    venta: aplicado.venta,
    clave: aplicado.clave,
    aporte,
  };
}

/**
 * Clave fecha|turno de la sesión abierta de Abarrotes (turno_sesion).
 * Si el mapa ya trae esa familia de turno, reutiliza su fecha.
 */
export function claveSesionAbarrotes(estado = {}, turnos = [], fechaSugeridaFn = null) {
  const sesion = estado?.turno_sesion;
  if (!sesion?.id && !sesion?.nombre) return '';
  const canon = turnoCanonVentaPos(sesion.id, sesion.nombre);
  const map = compactarMapaVentaPos(estado.venta_pos_por_corte);
  for (const k of Object.keys(map)) {
    if (turnoDeClaveVentaPos(k) === canon) return k;
  }
  const t = {
    ...turnoDeCatalogo(canon, turnos),
    id: sesion.id || canon,
    nombre: sesion.nombre || sesion.id || canon,
    hora_inicio: sesion.hora_inicio || undefined,
    hora_fin: sesion.hora_fin || undefined,
  };
  const fecha = typeof fechaSugeridaFn === 'function' ? fechaSugeridaFn(t) : '';
  if (!fecha) return '';
  return claveVentaPosCorteCaja({
    fecha,
    turnoId: t.id,
    turnoNombre: t.nombre || t.id,
  });
}

/**
 * Quita del abierto una clave (p. ej. el turno en curso del reloj que aún
 * no debe verse hasta cerrar Abarrotes).
 */
export function estadoSinClaveVentaPos(estado = {}, clave) {
  const ck = canonicalizarClaveVentaPos(clave);
  if (!ck) return { estado: { ...estado }, cambio: false };
  const map = compactarMapaVentaPos(estado.venta_pos_por_corte);
  if (!(ck in map)) return { estado: { ...estado, venta_pos_por_corte: map }, cambio: false };
  const quitado = round2(map[ck]);
  delete map[ck];
  const prev = round2(estado.venta);
  const sumaAntes = round2(sumaMapa({ ...map, [ck]: quitado }));
  const eraSuma = Math.abs(prev - sumaAntes) < 0.01;
  return {
    estado: {
      ...estado,
      venta_pos_por_corte: map,
      venta: eraSuma ? sumaMapa(map) : prev,
    },
    cambio: true,
  };
}

/**
 * Al persistir el sync: aplica solo venta/mapa/turno del cálculo sobre el
 * estado fresco. Pago tarjeta, caja chica anterior, recolección y folio
 * quedan del fresco. Un poll que arrancó antes de recolectar no debe
 * devolver el efectivo ya retirado a caja chica anterior.
 */
export function fusionarVentaPosSobreFresco(base = {}, next = {}, { vivoEnCurso = false } = {}) {
  const ventaNext = next?.venta;
  const venta = ventaNext != null && ventaNext !== ''
    ? round2(ventaNext)
    : round2(base.venta);
  const mapNext = next?.venta_pos_por_corte;
  return {
    ...base,
    venta,
    venta_pos_por_corte: mapNext != null
      ? compactarMapaVentaPos(mapNext)
      : compactarMapaVentaPos(base.venta_pos_por_corte),
    turno_sesion: next?.turno_sesion !== undefined ? next.turno_sesion : base.turno_sesion,
    _abarrotes_vivo_en_curso: !!vivoEnCurso,
    tarjeta: round2(base.tarjeta),
  };
}

/**
 * ¿El abierto puede mostrar el vivo del turno del reloj?
 * Regla: el vivo solo corre DESPUÉS de cerrar el corte de Abarrotes.
 * - Tras cerrar Abarrotes (permitirTurnoEnCurso o saliente en historial): sí.
 * - Saliente sin cierre de Abarrotes: no (Venta = turno a entregar), aunque ya
 *   tenga corte de caja; la caja solo fija el monto del saliente.
 */
export function decidirVivoEnCursoAbarrotes({
  permitirTurnoEnCurso = false,
  flagVivoEnCurso = false,
  claveEntrega = '',
  claveClock = '',
  cierres = [],
} = {}) {
  if (permitirTurnoEnCurso) return true;
  const haySalienteDistinto = !!(claveEntrega && claveClock && claveEntrega !== claveClock);
  if (!haySalienteDistinto) {
    return flagVivoEnCurso === true;
  }
  const ck = canonicalizarClaveVentaPos(claveEntrega) || claveEntrega;
  const aplicados = montosAplicadosEnCierres(cierres);
  const entregaYaCerrada = round2(aplicados[ck] || 0) > 0.009;
  // 3B10/3B5: flag pegado + diurno colado, pero saliente aún no cerrado → forzar entrega.
  if (!entregaYaCerrada) return false;
  // Saliente ya cerrado en Abarrotes → vivo del reloj.
  // No exigir el flag: un poll en carrera pudo apagarlo al pisar el folio nuevo
  // (Fusión AB-287); con el cierre en historial debe autorepararse.
  return true;
}

/**
 * Poll iniciado ANTES del cierre puede calcular saliente con estado viejo y, al
 * persistir, pisar el folio nuevo (flag true / venta vivo) y apagar el flag.
 * Si el fresco ya permite vivo, no reinyectar saliente.
 */
export function abortarPersistSalientePorFresco({
  vivoCalculado = false,
  permitirTurnoEnCurso = false,
  estadoFresco = {},
  estadoBase = {},
  claveEntrega = '',
  claveClock = '',
  cierresFrescos = [],
} = {}) {
  if (vivoCalculado || permitirTurnoEnCurso) return false;
  const flagFresco = estadoFresco?._abarrotes_vivo_en_curso === true;
  const vivoFresco = decidirVivoEnCursoAbarrotes({
    permitirTurnoEnCurso: false,
    flagVivoEnCurso: flagFresco,
    claveEntrega,
    claveClock,
    cierres: cierresFrescos,
  });
  if (vivoFresco) return true;
  // Cierre ganó la carrera: folio nuevo + flag, aunque el historial aún no llegue.
  const folioBase = String(estadoBase?.folio || '').trim();
  const folioFresco = String(estadoFresco?.folio || '').trim();
  if (flagFresco && folioFresco && folioBase && folioFresco !== folioBase) {
    return true;
  }
  return false;
}

/**
 * Mientras Abarrotes no se cierre: Venta total = Total sistema del
 * **turno a entregar** (saliente). El turno en curso del reloj no entra.
 * Tras cerrar Abarrotes (flag / permitirTurnoEnCurso): vivo del en curso.
 * Corte de caja también fija su Total sistema por otra vía.
 */
export async function sincronizarVentaAbiertaDesdePos(supabase, {
  sucursal,
  persistir = true,
  /** Solo true tras cerrar Abarrotes (folio nuevo). */
  permitirTurnoEnCurso = false,
  /**
   * Al cerrar el corte abierto: ignora desbloqueo por caja/flag y fija el
   * saliente (el cierre debe guardar la venta a entregar, no el diurno en vivo).
   */
  forzarSaliente = false,
} = {}) {
  if (!supabase || !sucursal) {
    return { ok: false, skipped: true, error: 'Sin sucursal' };
  }
  let estadoBase = {};
  let cierresBase = [];
  try {
    const { cargarEstadoCorte, listarCierresCorte } = await import('./corteContabilidad/store.js');
    const cargado = await cargarEstadoCorte(supabase, sucursal, 'abarrotes');
    if (cargado?.lecturaFallida) {
      return { ok: false, error: cargado.error || 'No se pudo leer abarrotes' };
    }
    estadoBase = cargado?.estado || {};
    const hist = await listarCierresCorte(supabase, sucursal, 'abarrotes', 20);
    cierresBase = hist?.data || [];
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }

  let turnos = [];
  let turnoEntrega = null;
  let turnoReloj = null;
  try {
    // Horarios de ESTA sucursal desde nube (evita desfase 3B7 20–08 vs cache de otra tienda).
    try {
      const { sincronizarTurnosDesdeNube } = await import('./turnosSync.js');
      await sincronizarTurnosDesdeNube(supabase, sucursal);
    } catch { /* LS / plantilla local */ }
    const { leerTurnos, turnoEnEntrega, turnoActual } = await import('./turnos.js');
    turnos = leerTurnos(sucursal) || [];
    turnoEntrega = turnoEnEntrega(turnos) || null;
    turnoReloj = turnoActual(turnos) || null;
  } catch {
    turnos = [];
  }

  const { fechaCorteTurnoAEntregar, consultarCortes } = await import('./corteCaja.js');
  const clock = await cargarAporteVentaPosEnVivo(supabase, { sucursal });
  const claveClock = clock?.ok ? claveVentaPosCorteCaja(clock) : '';

  let claveEntrega = '';
  let turnoEntHoras = null;
  if (turnoEntrega?.id) {
    const tEnt = turnoDeCatalogo(turnoEntrega.id, turnos);
    turnoEntHoras = {
      ...tEnt,
      id: turnoEntrega.id,
      nombre: turnoEntrega.nombre || tEnt.nombre,
      hora_inicio: turnoEntrega.hora_inicio || tEnt.hora_inicio,
      hora_fin: turnoEntrega.hora_fin || tEnt.hora_fin,
    };
    // Diurno en madrugada del nocturno → fecha de ayer (no hoy tras medianoche).
    const fechaEnt = fechaCorteTurnoAEntregar(turnoEntHoras, turnoReloj);
    claveEntrega = claveVentaPosCorteCaja({
      fecha: fechaEnt,
      turnoId: turnoEntrega.id,
      turnoNombre: turnoEntrega.nombre || tEnt.nombre,
    });
  }

  // ¿El saliente ya tiene corte de caja? Solo fija el monto (el vivo espera al cierre de Abarrotes).
  let salienteTieneCorteCaja = false;
  let totalCajaSaliente = 0;
  if (claveEntrega && turnoEntrega) {
    try {
      const { fecha: fEnt } = parseClaveVentaPos(claveEntrega);
      const resC = await consultarCortes(supabase, {
        sucursal,
        desde: fEnt,
        hasta: fEnt,
        limit: 40,
      });
      const canonEnt = turnoCanonVentaPos(turnoEntrega.id, turnoEntrega.nombre);
      let bestTs = -1;
      for (const c of resC?.data || []) {
        const ck = claveVentaPosCorteCaja({
          fecha: c.fecha,
          turnoId: c.turno_id || c.turnoId,
          turnoNombre: c.turno_nombre || c.turnoNombre,
        });
        const mismoTurno = ck === claveEntrega
          || (
            ymdClaveVentaPos(c.fecha) === fEnt
            && turnoCanonVentaPos(c.turno_id || c.turnoId, c.turno_nombre || c.turnoNombre) === canonEnt
          );
        if (!mismoTurno) continue;
        const ts = new Date(c.corregido_at || c.updated_at || c.created_at || c.hora || 0).getTime();
        const t = Number.isFinite(ts) ? ts : 0;
        if (t < bestTs) continue;
        bestTs = t;
        salienteTieneCorteCaja = true;
        totalCajaSaliente = round2(c.total_ventas ?? c.totalVentas);
      }
    } catch { /* sin caja → POS */ }
  }

  // Solo tras cerrar Abarrotes → vivo del reloj (el corte de caja no lo arranca).
  // Antes: saliente distinto aún no liquidado → forzar entrega.
  // forzarSaliente (path de cierre): siempre entrega, aunque caja ya exista.
  const vivoEnCursoPermitido = forzarSaliente
    ? false
    : decidirVivoEnCursoAbarrotes({
      permitirTurnoEnCurso,
      flagVivoEnCurso: estadoBase._abarrotes_vivo_en_curso === true,
      claveEntrega,
      claveClock,
      cierres: cierresBase,
    });

  let baseTrabajo = { ...estadoBase };
  let quitoClock = false;
  let next = baseTrabajo;
  let motivo = 'sin_cambio';

  if (!vivoEnCursoPermitido && claveEntrega && turnoEntrega && turnoEntHoras) {
    // Forzar Venta total = Total sistema del turno a entregar (caja fija, si no POS).
    baseTrabajo = {
      ...baseTrabajo,
      turno_sesion: {
        id: turnoEntrega.id,
        nombre: turnoEntrega.nombre || turnoEntHoras.nombre,
        hora_inicio: turnoEntHoras.hora_inicio,
        hora_fin: turnoEntHoras.hora_fin,
      },
      _abarrotes_vivo_en_curso: false,
    };
    // Venta = SOLO el turno a entregar: fuera el reloj y cualquier turno viejo que
    // la hidratación de cortes de caja reinyecte (3B10/3B7: nocturno del 15 cuyo
    // cierre manual no dejó desglose → $663/$599 sumados al diurno).
    {
      const solo = estadoSoloClaveReloj(baseTrabajo, claveEntrega);
      if (solo.cambio) quitoClock = true;
      baseTrabajo = {
        ...solo.estado,
        turno_sesion: baseTrabajo.turno_sesion,
        _abarrotes_vivo_en_curso: false,
      };
    }

    let totalEntrega = 0;
    let desdeCaja = false;
    // 1) Corte de caja del saliente = fuente fija (evita desfase POS vs caja, p. ej. 3B7).
    if (salienteTieneCorteCaja) {
      totalEntrega = totalCajaSaliente;
      desdeCaja = true;
    } else {
      // 2) Sin corte de caja: Total sistema del POS con el horario de la tienda.
      const apEnt = await cargarAporteVentaPosEnVivo(supabase, {
        sucursal,
        fecha: parseClaveVentaPos(claveEntrega).fecha,
        turno: turnoEntHoras,
      });
      if (apEnt?.ok) totalEntrega = round2(apEnt.totalVentas);
    }

    const mapAbierto = compactarMapaVentaPos(baseTrabajo.venta_pos_por_corte);
    const yaSaliente = round2(mapAbierto[claveEntrega] || 0);
    const ventaCampo = round2(baseTrabajo.venta);
    const sumaMap = sumaMapa(mapAbierto);
    const capturaManual = ventaCampo > 0.009 && Math.abs(ventaCampo - sumaMap) > 0.009;

    // Captura manual del admin: no la pises con un POS distinto (caja sí alinea).
    if (capturaManual && !desdeCaja) {
      next = {
        ...baseTrabajo,
        turno_sesion: baseTrabajo.turno_sesion,
        _abarrotes_vivo_en_curso: false,
      };
      motivo = 'captura_manual_saliente';
    } else {
      const montoEscribir = totalEntrega > 0.009
        ? totalEntrega
        : (yaSaliente > 0.009 ? yaSaliente : totalEntrega);

      // Escribir Venta total; no tocar «Pago tarjeta» (manual del cajero).
      const tarjetaKeep = round2(baseTrabajo.tarjeta);
      next = aplicarVentaPosEnEstadoAbarrotes(baseTrabajo, {
        clave: claveEntrega,
        fecha: parseClaveVentaPos(claveEntrega).fecha,
        turnoId: turnoEntrega.id,
        turnoNombre: turnoEntrega.nombre || turnoEntHoras.nombre,
        totalVentas: montoEscribir,
      });
      next.tarjeta = tarjetaKeep;
      next.turno_sesion = baseTrabajo.turno_sesion;
      next._abarrotes_vivo_en_curso = false;
      motivo = desdeCaja ? 'turno_a_entregar_caja' : 'turno_a_entregar';
    }
  } else if (vivoEnCursoPermitido) {
    // Vivo = SOLO el turno del reloj (lo mismo que Corte de caja «en curso»).
    // Cualquier otra clave (turno anterior con otra fecha/alias) se quita; si no,
    // se volvía a sumar el turno pasado (3B7: 579 nocturno + 52 diurno = 631).
    const solo = estadoSoloClaveReloj(baseTrabajo, claveClock);
    if (solo.cambio) quitoClock = true;
    baseTrabajo = solo.estado;
    const aportes = [];
    if (claveClock && clock?.ok) aportes.push(clock);
    const sesionReloj = turnoReloj
      ? {
        id: turnoReloj.id,
        nombre: turnoReloj.nombre,
        hora_inicio: turnoReloj.hora_inicio,
        hora_fin: turnoReloj.hora_fin,
      }
      : baseTrabajo.turno_sesion;
    baseTrabajo = {
      ...baseTrabajo,
      turno_sesion: sesionReloj,
      _abarrotes_vivo_en_curso: true,
    };
    const aplicado = aplicarAportesVentaPosEnVivo(baseTrabajo, aportes, cierresBase);
    next = {
      ...aplicado.estado,
      turno_sesion: sesionReloj,
      _abarrotes_vivo_en_curso: true,
    };
    motivo = 'vivo_en_curso';
  } else {
    // Sin saliente ni flag: no inventar el diurno; conserva estado (tras quitar reloj si aplica).
    if (claveClock) {
      const sin = estadoSinClaveVentaPos(baseTrabajo, claveClock);
      if (sin.cambio) {
        quitoClock = true;
        baseTrabajo = { ...sin.estado, _abarrotes_vivo_en_curso: false };
      }
    }
    next = baseTrabajo;
    motivo = 'sin_turno_entrega';
  }

  const cambio = Math.abs(round2(next?.venta) - round2(estadoBase.venta)) > 0.009
    || quitoClock
    || JSON.stringify(compactarMapaVentaPos(next?.venta_pos_por_corte))
      !== JSON.stringify(compactarMapaVentaPos(estadoBase.venta_pos_por_corte))
    || JSON.stringify(next?.turno_sesion || {}) !== JSON.stringify(estadoBase.turno_sesion || {})
    || !!next?._abarrotes_vivo_en_curso !== !!estadoBase?._abarrotes_vivo_en_curso;

  if (!cambio || !persistir) {
    return {
      ok: true,
      cambio: !!cambio,
      motivo,
      estado: next,
      venta: next?.venta,
      aporte: clock,
    };
  }

  try {
    const { cargarEstadoCorte, guardarEstadoCorte, listarCierresCorte } = await import('./corteContabilidad/store.js');
    const fresco = await cargarEstadoCorte(supabase, sucursal, 'abarrotes');
    let base = fresco?.lecturaFallida ? estadoBase : (fresco?.estado || estadoBase);
    // Releer historial: el poll pudo arrancar antes de que el cierre quedara listado.
    let cierresFrescos = cierresBase;
    try {
      const hist = await listarCierresCorte(supabase, sucursal, 'abarrotes', 20);
      if (Array.isArray(hist?.data)) cierresFrescos = hist.data;
    } catch {
      /* keep cierresBase */
    }

    // Carrera post-cierre: cálculo saliente con estadoBase viejo no debe
    // pisar folio nuevo ni apagar _abarrotes_vivo_en_curso (si no, el poll
    // siguiente se queda forviendo el turno cerrado — p.ej. AB-287 $1395).
    if (abortarPersistSalientePorFresco({
      vivoCalculado: vivoEnCursoPermitido,
      permitirTurnoEnCurso,
      estadoFresco: base,
      estadoBase,
      claveEntrega,
      claveClock,
      cierresFrescos,
    })) {
      // No reinyectar saliente: aplica YA el vivo del reloj sobre el folio nuevo.
      const aportesVivo = [];
      if (clock?.ok) aportesVivo.push(clock);
      const aplicadoVivo = aplicarAportesVentaPosEnVivo(
        { ...estadoSoloClaveReloj(base, claveClock).estado, _abarrotes_vivo_en_curso: true },
        aportesVivo,
        cierresFrescos,
      );
      next = fusionarVentaPosSobreFresco(base, {
        ...aplicadoVivo.estado,
        _abarrotes_vivo_en_curso: true,
      }, { vivoEnCurso: true });
      const guardadoVivo = await guardarEstadoCorte(supabase, sucursal, 'abarrotes', next);
      if (!guardadoVivo?.ok) {
        return {
          ok: false,
          error: guardadoVivo?.error || 'No se pudo guardar venta',
          estado: next,
        };
      }
      return {
        ok: true,
        cambio: true,
        motivo: 'vivo_en_curso',
        estado: next,
        venta: next.venta,
        aporte: clock,
      };
    }

    // Reaplicar sobre fresco para no pisar otros campos con carrera.
    // Pago tarjeta: SIEMPRE el del fresco (tras cierre es 0). Nunca el de un
    // estadoBase viejo del poll — si no, el folio nuevo hereda la tarjeta del turno pasado.
    if (!vivoEnCursoPermitido && claveEntrega && turnoEntrega) {
      base = estadoSoloClaveReloj(base, claveEntrega).estado;
      const tarjetaFresco = round2(base.tarjeta);
      const monto = round2(next.venta_pos_por_corte?.[claveEntrega] ?? next.venta);
      base = aplicarVentaPosEnEstadoAbarrotes(base, {
        clave: claveEntrega,
        fecha: parseClaveVentaPos(claveEntrega).fecha,
        turnoId: turnoEntrega.id,
        turnoNombre: turnoEntrega.nombre,
        totalVentas: monto,
      });
      base.tarjeta = tarjetaFresco;
      base.turno_sesion = next.turno_sesion;
      base._abarrotes_vivo_en_curso = false;
      next = base;
    } else if (vivoEnCursoPermitido) {
      next = fusionarVentaPosSobreFresco(base, next, { vivoEnCurso: true });
    } else {
      // sin_turno_entrega: no rearmar el flag (3B10/3B5 quedaban trabadas en diurno).
      next = fusionarVentaPosSobreFresco(base, next, { vivoEnCurso: false });
    }
    const guardado = await guardarEstadoCorte(supabase, sucursal, 'abarrotes', next);
    if (!guardado?.ok) {
      return { ok: false, error: guardado?.error || 'No se pudo guardar venta', estado: next };
    }
    return {
      ok: true,
      cambio: true,
      motivo,
      estado: next,
      venta: next.venta,
      aporte: clock,
    };
  } catch (err) {
    return { ok: false, error: err?.message || String(err), estado: next };
  }
}
