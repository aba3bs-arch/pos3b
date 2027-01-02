import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { turnoActual, nombreTurnoLegible, puedeGuardarCorteTrasFinTurno, leerTurnos } from '../turnos.js';
import { empleadosParaCorte } from '../empleadosVisibles.js';
import { createSubmitLock } from '../submitLock.js';
import { permisosCorteContabilidad, puedeEditarCorteCampo } from './permisos.js';
import { gastoRequiereEmpleado } from './catalogoGastos.js';
import {
  detalleRecoleccionParaIe,
  estadoTrasRecoleccionAbarrotes,
  gastosIdsDesdeUltimaRecoleccion,
  gastosListaDesdeUltimaRecoleccion,
  gastosPeriodoDesdeUltimaRecoleccion,
  monedaAInyectarVirtual,
  monedaFinalParaInyectarVirtual,
  monedaTopeVirtual,
  round2,
} from './calc.js';
import {
  AVISO_FALTA_CORTES,
  EVENTO_GASTO_CORTE_ACTUALIZADO,
  agregarGastoTurno,
  cargarEstadoCorte,
  cerrarGastosHuerfanosTrasCierre,
  eliminarGastoTurno,
  actualizarGastoTurno,
  guardarEstadoCorte,
  limpiarGastosTurno,
  listarGastosTurno,
  listarCierresCorte,
  listarCierresCorteEliminados,
  peekFolio,
  registrarCierreCorte,
  folioTrasCierre,
  actualizarDetalleCierre,
  actualizarCierreCorte,
  eliminarCierreCorte,
  restaurarCierreCorte,
  notificarRecoleccionPendienteIe,
} from './store.js';
import { estadoAprobacionRecoleccionInicial } from '../contabilidadConstants.js';
import { limiteHistorialCierresCorte } from '../archivo.js';
import { normalizarRol } from '../roles.js';
import { normalizarCodigoTienda } from '../../constants/sucursales.js';
import { EVENTO_VENTA_ABARROTES_VIVO } from '../corteCajaSyncAbarrotes.js';
import { esUsuarioCubreTurno } from '../cubreTurno.js';

const POLL_GASTOS_MS = 15_000;

async function sellarPrestamosColectados({
  supabase,
  sucursal,
  modulo,
  user,
  gastos,
  gastosIds,
  folio,
}) {
  if (!supabase) return;
  try {
    const { marcarPrestamosColectadosEnRecoleccion } = await import('../cargosContabilidad.js');
    await marcarPrestamosColectadosEnRecoleccion(supabase, {
      sucursal,
      modulo,
      gastos,
      gastosIds,
      recolectorNombre: user?.nombre || null,
      folio,
    });
  } catch {
    /* no bloquear la recolección */
  }
  // Recolección de Virtual con deuda abierta de abarrotes → por_recolectar
  if (String(modulo || '').toLowerCase() === 'virtual') {
    try {
      const { marcarPrestamosInterareaPorRecolectar } = await import('../valesPrestamos.js');
      await marcarPrestamosInterareaPorRecolectar(supabase, {
        sucursal,
        areaDeuda: 'abarrotes',
      });
    } catch {
      /* no bloquear */
    }
  }
}

function snapshotTurno(date = new Date()) {
  const t = turnoActual(null, date);
  if (!t) return null;
  return {
    id: t.id,
    nombre: t.nombre,
    hora_inicio: t.hora_inicio,
    hora_fin: t.hora_fin,
  };
}

function resolverTurnoSesion(estado, gastos = [], { sucursal, modulo } = {}) {
  if (estado?.turno_sesion?.id || estado?.turno_sesion?.nombre) {
    return estado.turno_sesion;
  }
  // Abarrotes: no saltes al turno del reloj si el abierto aún trae venta de otro turno.
  if (String(modulo || '').toLowerCase() === 'abarrotes') {
    try {
      const map = estado?.venta_pos_por_corte && typeof estado.venta_pos_por_corte === 'object'
        ? estado.venta_pos_por_corte
        : {};
      const keys = Object.keys(map).filter(Boolean).sort();
      if (keys.length) {
        const raw = String(keys[0]);
        const pipe = raw.indexOf('|');
        const turnoId = pipe >= 0 ? raw.slice(pipe + 1) : raw;
        const catalogo = (leerTurnos(sucursal) || []).find(
          (t) => String(t.id).toLowerCase() === String(turnoId).toLowerCase()
            || String(t.nombre || '').toLowerCase().includes(String(turnoId).toLowerCase()),
        );
        if (catalogo) {
          return {
            id: catalogo.id,
            nombre: catalogo.nombre,
            hora_inicio: catalogo.hora_inicio,
            hora_fin: catalogo.hora_fin,
          };
        }
        return { id: turnoId, nombre: turnoId };
      }
    } catch { /* fall through */ }
  }
  const primerGasto = (gastos || []).find((g) => g?.created_at);
  if (primerGasto?.created_at) {
    const when = new Date(primerGasto.created_at);
    if (!Number.isNaN(when.getTime())) return snapshotTurno(when);
  }
  return snapshotTurno();
}

export function useCorteContabilidad({ supabase, sucursal, modulo, user, calcFn, prepararTrasCierre, prepararTrasRecoleccion }) {
  const [estado, setEstado] = useState(() => ({}));
  const [gastos, setGastos] = useState([]);
  const [folio, setFolio] = useState('');
  const [aviso, setAviso] = useState('');
  const [cargando, setCargando] = useState(true);
  const [historial, setHistorial] = useState([]);
  const [historialEliminados, setHistorialEliminados] = useState([]);
  const [empleados, setEmpleados] = useState([]);
  const [usuariosRawCorte, setUsuariosRawCorte] = useState([]);
  const saveTimer = useRef(null);
  /** Sube al fijar un estado autoritativo (cierre / recolección) para que un
   *  guardado diferido del campo Recolección no vuelva a escribir la caja anterior. */
  const persistEpoch = useRef(0);
  const estadoAutoritativoRef = useRef(null);
  /** Candado síncrono: evita doble clic en Cerrar corte / Recolectar. */
  const accionLock = useRef(createSubmitLock()).current;
  const perm = useMemo(
    () => permisosCorteContabilidad(user?.rol ?? user?.role, user?.id),
    [user?.rol, user?.role, user?.id],
  );
  const turno = useMemo(
    () => nombreTurnoLegible(estado?.turno_sesion || turnoActual()),
    [estado?.turno_sesion],
  );

  const calc = useMemo(() => calcFn(estado, gastos), [estado, gastos, calcFn]);

  /**
   * Alertas DINERO EN RECUPERACIÓN desactivadas en Virtual / Abarrotes / Garage.
   * El seguimiento de negativos queda solo en el sistema de pagarés (Vales / RC Virtual).
   * No altera cálculos ni cierre/recolección del corte.
   */
  const vistaRecuperacion = useMemo(() => {
    const caja = Number(calc?.cajaActual);
    const round2p = (n) => Math.round((Number(n) || 0) * 100) / 100;
    return {
      prestamos: [],
      pagares: [],
      deuda: 0,
      deudaPrestamo: 0,
      deudaPagare: 0,
      venta: Number(calc?.venta) || 0,
      recuperado: 0,
      negativo: 0,
      negativoRestante: 0,
      negativoCaja: Number.isFinite(caja) && caja < -0.001 ? round2p(Math.abs(caja)) : 0,
      cubiertoPorVenta: false,
      cajaActual: Number.isFinite(caja) ? round2p(caja) : 0,
      visible: false,
      avisoEntregarTurno: false,
      pendienteCajaRecuperada: false,
      esCubreTurno: esUsuarioCubreTurno(user),
    };
  }, [calc?.venta, calc?.cajaActual, user]);

  const puedeAbonarLiquidarPrestamo = false;
  const puedeGenerarPagareCorte = false;

  const refrescarPrestamosRecuperacion = useCallback(async () => {}, []);
  const abonarPrestamoDesdeCorte = useCallback(async () => {}, []);
  const liquidarPrestamoDesdeCorte = useCallback(async () => {}, []);
  const generarPagareDesdeCorte = useCallback(async () => {}, []);

  /** false mientras no se haya leído bien el estado abierto: nunca escribir valores por defecto encima del real. */
  const lecturaOk = useRef(false);
  const guardarEstadoSeguro = useCallback(
    async (nextEstado) => {
      if (!lecturaOk.current) {
        return { ok: false, error: 'El corte no se leyó correctamente; no se guardó para no sobrescribir los datos reales. Recarga la página.' };
      }
      return guardarEstadoCorte(supabase, sucursal, modulo, nextEstado);
    },
    [supabase, sucursal, modulo],
  );

  const ventaVivoPatchRef = useRef(null);
  const fijarEstadoAutoritativo = useCallback((nextEstado) => {
    persistEpoch.current += 1;
    clearTimeout(saveTimer.current);
    estadoAutoritativoRef.current = nextEstado;
  }, []);

  const persistir = useCallback(
    async (nextEstado) => {
      const epoch = persistEpoch.current;
      const patch = ventaVivoPatchRef.current;
      const merged = patch ? { ...nextEstado, ...patch } : nextEstado;
      if (epoch !== persistEpoch.current) return;
      const res = await guardarEstadoSeguro(merged);
      if (epoch !== persistEpoch.current) {
        const vigente = estadoAutoritativoRef.current;
        if (vigente) await guardarEstadoSeguro(vigente);
        return;
      }
      if (res.aviso) setAviso(res.aviso);
      else if (res.error && !res.ok) setAviso(res.error);
    },
    [guardarEstadoSeguro],
  );

  const patchEstado = useCallback(
    (patch) => {
      setEstado((prev) => {
        const next = { ...prev, ...patch };
        clearTimeout(saveTimer.current);
        saveTimer.current = setTimeout(() => persistir(next), 400);
        return next;
      });
    },
    [persistir],
  );

  const patchEstadoPermitido = useCallback(
    (patch) => {
      if (perm.editarTodo) {
        patchEstado(patch);
        return;
      }
      const filtrado = { ...patch };
      // «venta» abarrotes la escribe el Corte de caja / admin, no el cajero.
      if ('venta' in filtrado && !puedeEditarCorteCampo(perm, 'venta')) {
        delete filtrado.venta;
        if (Object.keys(filtrado).length === 0) return;
      }
      const keys = Object.keys(filtrado);

      const camposCajero = new Set([
        'moneda_final',
        'moneda_final_editada',
        'faltante',
        'comentarios',
        'maquinas',
        'pin1',
        'pin2',
        'dsch',
        'tarjeta',
        'venta_manual',
        'subtotal_manual',
        'caja_actual_manual',
      ]);
      const soloOperacion = keys.length > 0 && keys.every((k) => camposCajero.has(k));
      if (soloOperacion && perm.guardar) {
        if (('moneda_final' in filtrado || 'moneda_final_editada' in filtrado) && !puedeEditarCorteCampo(perm, 'moneda_final')) return;
        if ('faltante' in filtrado && !puedeEditarCorteCampo(perm, 'faltante')) return;
        if ('comentarios' in filtrado && !puedeEditarCorteCampo(perm, 'comentarios')) return;
        patchEstado(filtrado);
        return;
      }

      if ('moneda_final' in filtrado || 'moneda_final_editada' in filtrado) {
        if (!puedeEditarCorteCampo(perm, 'moneda_final')) return;
      }
      if ('faltante' in filtrado && !puedeEditarCorteCampo(perm, 'faltante')) return;
      if ('comentarios' in filtrado && !puedeEditarCorteCampo(perm, 'comentarios')) return;
      if ('fondo' in filtrado && !(perm.fondo || perm.recoleccion)) return;
      if ('caja_anterior' in filtrado && !(perm.caja_anterior || perm.recoleccion)) return;
      // MI del corte solo admin (inyección manual). Tope de operación: admin/recolector.
      if ('moneda_inicial_turno' in filtrado && !perm.editarTodo) return;
      if (
        ('moneda_inicial' in filtrado ||
          'recoleccion' in filtrado ||
          'recoleccion_turno' in filtrado ||
          'recoleccion_anterior' in filtrado ||
          'precoleccion' in filtrado ||
          '_precoleccion_editada' in filtrado) &&
        !perm.recoleccion &&
        !perm.moneda_inicial
      ) {
        return;
      }
      patchEstado(filtrado);
    },
    [patchEstado, perm],
  );

  const refrescarHistorial = useCallback(async () => {
    const hist = await listarCierresCorte(supabase, sucursal, modulo, limiteHistorialCierresCorte(modulo));
    setHistorial(hist.data || []);
    if (hist.aviso) setAviso(hist.aviso);
    if (perm.editarTodo) {
      const pap = await listarCierresCorteEliminados(supabase, sucursal, modulo, 30);
      setHistorialEliminados(pap.data || []);
      if (pap.aviso) setAviso(pap.aviso);
    } else {
      setHistorialEliminados([]);
    }
  }, [supabase, sucursal, modulo, perm.editarTodo]);

  const cargar = useCallback(async () => {
    lecturaOk.current = false;
    setCargando(true);
    // Si un cierre previo dejó gastos abiertos por error, ciérralos antes de listar.
    await cerrarGastosHuerfanosTrasCierre(supabase, sucursal, modulo);
    const cargarUsuariosCorte = async () => {
      if (!supabase) return { data: [] };
      const intentos = [
        'id, nombre, rol, sucursal_id, tipo_empleado, nomina_pagador, turno_id, turno_horario, activo',
        'id, nombre, rol, sucursal_id, tipo_empleado, nomina_pagador, activo',
        'id, nombre, rol, sucursal_id, tipo_empleado, activo',
        'id, nombre, rol, sucursal_id, activo',
        '*',
      ];
      let lastErr = null;
      for (const cols of intentos) {
        const res = await supabase.from('usuarios').select(cols).order('nombre');
        if (!res.error) return res;
        lastErr = res.error;
      }
      return { data: [], error: lastErr };
    };

    const [estRes, gasRes, histRes, empRes] = await Promise.all([
      cargarEstadoCorte(supabase, sucursal, modulo),
      listarGastosTurno(supabase, sucursal, modulo),
      listarCierresCorte(supabase, sucursal, modulo, limiteHistorialCierresCorte(modulo)),
      cargarUsuariosCorte(),
    ]);
    if (estRes.aviso || gasRes.aviso || histRes.aviso) {
      setAviso(estRes.aviso || gasRes.aviso || histRes.aviso || '');
    }
    if (empRes.error) {
      setAviso((prev) => prev || `Empleados: ${empRes.error.message || empRes.error}`);
    }
    if (estRes.lecturaFallida) {
      lecturaOk.current = false;
      setAviso(`No se pudo leer el corte abierto (${estRes.error}). No se guardará nada para no borrar los datos reales; recarga la página.`);
      setCargando(false);
      return;
    }
    lecturaOk.current = true;
    ventaVivoPatchRef.current = null;
    let nextEstado = estRes.estado || {};
    const nextGastos = gasRes.data || [];
    // Fija turno_sesion en Virtual y Abarrotes (cierre solo tras fin de ese turno).
    if ((modulo === 'virtual' || modulo === 'abarrotes') && !nextEstado.turno_sesion) {
      const sesion = resolverTurnoSesion(nextEstado, nextGastos, { sucursal, modulo });
      if (sesion) {
        nextEstado = { ...nextEstado, turno_sesion: sesion };
        await guardarEstadoSeguro(nextEstado);
      }
    }
    // Abarrotes: hidrata venta fija de cortes de caja; el vivo del turno en curso
    // solo corre si la sesión abierta es ese turno (tras cerrar Abarrotes).
    if (modulo === 'abarrotes') {
      try {
        const {
          hidratarVentaAbarrotesDesdeCortesCaja,
          sincronizarVentaAbiertaDesdePos,
        } = await import('../corteCajaSyncAbarrotes.js');
        const hid = await hidratarVentaAbarrotesDesdeCortesCaja(
          supabase,
          sucursal,
          nextEstado,
          histRes.data || [],
        );
        if (hid?.cambio && hid.estado) {
          nextEstado = hid.estado;
          await guardarEstadoSeguro(nextEstado);
        }
        // Sin permitirTurnoEnCurso: quita $ del turno del reloj si aún no cerraron.
        const vivo = await sincronizarVentaAbiertaDesdePos(supabase, {
          sucursal,
          persistir: true,
          permitirTurnoEnCurso: false,
        });
        if (vivo?.ok && vivo.estado) {
          // No tocar Pago tarjeta (manual). Solo Venta total / mapa POS.
          nextEstado = {
            ...nextEstado,
            venta: vivo.estado.venta,
            venta_pos_por_corte: vivo.estado.venta_pos_por_corte,
            turno_sesion: vivo.estado.turno_sesion || nextEstado.turno_sesion,
            _abarrotes_vivo_en_curso: (
              vivo.motivo === 'turno_a_entregar'
              || vivo.motivo === 'turno_a_entregar_caja'
              || vivo.motivo === 'captura_manual_saliente'
              || vivo.motivo === 'turno_en_curso_diferido'
            )
              ? false
              : vivo.estado._abarrotes_vivo_en_curso === true,
          };
          ventaVivoPatchRef.current = {
            venta: nextEstado.venta,
            venta_pos_por_corte: nextEstado.venta_pos_por_corte,
          };
        }
      } catch {
        /* corte de caja / cierre manual siguen siendo vías principales */
      }
    }
    setGastos(nextGastos);
    setHistorial(histRes.data || []);
    setEmpleados(empleadosParaCorte(empRes.data || [], sucursal, modulo, user?.rol, {
      esCubreTurno: esUsuarioCubreTurno(user),
      user,
    }));
    setUsuariosRawCorte(empRes.data || []);
    if (perm.editarTodo) {
      const pap = await listarCierresCorteEliminados(supabase, sucursal, modulo, 30);
      setHistorialEliminados(pap.data || []);
      if (pap.aviso) setAviso(pap.aviso);
    } else {
      setHistorialEliminados([]);
    }
    if (nextEstado?.folio) {
      setFolio(nextEstado.folio);
    } else {
      const f = await peekFolio(supabase, sucursal, modulo);
      setFolio(f);
      if (modulo === 'abarrotes' && f) {
        nextEstado = { ...nextEstado, folio: f };
        const patch = ventaVivoPatchRef.current;
        if (patch) nextEstado = { ...nextEstado, ...patch };
        await guardarEstadoSeguro(nextEstado);
      }
    }
    setEstado(nextEstado);
    setCargando(false);
  }, [supabase, sucursal, modulo, user, perm.editarTodo]);

  useEffect(() => {
    cargar();
    return () => clearTimeout(saveTimer.current);
  }, [cargar]);

  /**
   * La venta la escribe el vigilante de la sucursal (cualquier pantalla).
   * Aquí solo se refleja en el corte abierto, sin volver a guardar.
   */
  useEffect(() => {
    if (modulo !== 'abarrotes') return undefined;
    const onVivo = (ev) => {
      const d = ev?.detail || {};
      if (d.sucursal && normalizarCodigoTienda(d.sucursal) !== normalizarCodigoTienda(sucursal)) return;
      if (!d.estado) return;
      setEstado((prev) => {
        // Pago tarjeta es solo manual: el sync no lo manda ni lo toca.
        const patch = {
          venta: d.estado.venta,
          venta_pos_por_corte: d.estado.venta_pos_por_corte,
        };
        if (typeof d.estado._abarrotes_vivo_en_curso === 'boolean') {
          patch._abarrotes_vivo_en_curso = d.estado._abarrotes_vivo_en_curso;
        }
        if (d.estado.turno_sesion) {
          patch.turno_sesion = d.estado.turno_sesion;
        }
        ventaVivoPatchRef.current = {
          venta: patch.venta,
          venta_pos_por_corte: patch.venta_pos_por_corte,
        };
        const mismaVenta = Math.abs((Number(prev.venta) || 0) - (Number(patch.venta) || 0)) < 0.009;
        const mismoFlag = patch._abarrotes_vivo_en_curso === undefined
          || patch._abarrotes_vivo_en_curso === prev._abarrotes_vivo_en_curso;
        const mismaSesion = !patch.turno_sesion
          || JSON.stringify(patch.turno_sesion) === JSON.stringify(prev.turno_sesion || {});
        const mapaPrev = JSON.stringify(prev.venta_pos_por_corte || {});
        const mapaNext = JSON.stringify(patch.venta_pos_por_corte || {});
        if (mismaVenta && mismoFlag && mismaSesion && mapaPrev === mapaNext) {
          return prev;
        }
        return { ...prev, ...patch };
      });
    };
    window.addEventListener(EVENTO_VENTA_ABARROTES_VIVO, onVivo);
    return () => window.removeEventListener(EVENTO_VENTA_ABARROTES_VIVO, onVivo);
  }, [modulo, sucursal]);

  /** Gastos (p. ej. VENTA EN RUTA al recibir): polling + evento local, sin tumbar lecturaOk. */
  useEffect(() => {
    if (modulo !== 'abarrotes' || !supabase || !sucursal) return undefined;
    let vigente = true;
    const refrescarGastos = async () => {
      if (!vigente || accionLock.busy() || !lecturaOk.current) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const gas = await listarGastosTurno(supabase, sucursal, modulo);
      if (!vigente || gas?.error) return;
      const next = gas.data || [];
      setGastos((prev) => {
        const firma = (arr) => (arr || []).map((g) => `${g.id}:${g.monto}:${g.cerrado ? 1 : 0}`).join('|');
        return firma(prev) === firma(next) ? prev : next;
      });
    };
    const id = setInterval(() => { void refrescarGastos(); }, POLL_GASTOS_MS);
    const onFocus = () => { void refrescarGastos(); };
    const onGasto = (ev) => {
      const d = ev?.detail || {};
      if (d.sucursal && normalizarCodigoTienda(d.sucursal) !== normalizarCodigoTienda(sucursal)) return;
      if (d.modulo && String(d.modulo).toLowerCase() !== 'abarrotes') return;
      void refrescarGastos();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    window.addEventListener(EVENTO_GASTO_CORTE_ACTUALIZADO, onGasto);
    return () => {
      vigente = false;
      clearInterval(id);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
      window.removeEventListener(EVENTO_GASTO_CORTE_ACTUALIZADO, onGasto);
    };
  }, [modulo, supabase, sucursal, accionLock]);

  const agregarGasto = async (gasto) => {
    if (!puedeEditarCorteCampo(perm, 'gastos')) return;
    if (gastoRequiereEmpleado(modulo, gasto?.categoria) && !gasto?.usuario_id) {
      return alert('Selecciona el empleado a quien se descontará el consumo en nómina.');
    }
    // Fija el turno de la sesión al primer registro (si el corte quedó abierto entre turnos).
    if (modulo === 'virtual' && !estado.turno_sesion) {
      const sesion = snapshotTurno();
      if (sesion) patchEstado({ turno_sesion: sesion });
    }
    const optsBase = {
      rolActor: user?.rol,
      nombreActor: user?.nombre,
      esCubreTurno: esUsuarioCubreTurno(user),
      user,
      empleadosCatalogo: empleados,
      usuariosParaValidarIndirectos: usuariosRawCorte,
    };
    let res = await agregarGastoTurno(supabase, sucursal, modulo, gasto, optsBase);
    if (res?.duplicado) {
      const forzar = window.confirm(
        `${res.error}\n\n¿Registrar de todos modos en este corte?`,
      );
      if (!forzar) return { ok: false, cancelado: true, duplicado: true };
      res = await agregarGastoTurno(supabase, sucursal, modulo, gasto, {
        ...optsBase,
        forzarDuplicado: true,
      });
    }
    if (!res.ok) {
      // También avisar en límite: el overlay es para el empleado; quien captura debe ver el motivo.
      alert(res.error || 'No se pudo agregar el gasto.');
      return { ok: false, error: res.error, limite: Boolean(res.limite) };
    }
    await cargar();
    const gas = await listarGastosTurno(supabase, sucursal, modulo);
    setGastos(gas.data || []);
    return { ok: true };
  };

  const quitarGasto = async (id) => {
    if (!puedeEditarCorteCampo(perm, 'gastos')) return;
    const res = await eliminarGastoTurno(supabase, id, sucursal, modulo);
    if (!res.ok) return alert(res.error);
    setGastos((prev) => prev.filter((g) => String(g.id) !== String(id)));
  };

  const editarGasto = async (id, patch) => {
    if (!puedeEditarCorteCampo(perm, 'gastos')) return;
    const res = await actualizarGastoTurno(supabase, id, patch, sucursal, modulo);
    if (!res.ok) {
      alert(res.error || 'No se pudo editar el gasto.');
      return;
    }
    const gas = await listarGastosTurno(supabase, sucursal, modulo);
    setGastos(gas.data || []);
  };

  const cerrarCorte = async (detalleExtra = {}) => {
    if (!accionLock.tryBegin()) {
      return { ok: false, skipped: true, error: 'Ya hay un cierre o recolección en curso.' };
    }
    if (!lecturaOk.current) {
      accionLock.end();
      return { ok: false, error: 'El corte no se leyó correctamente. Recarga la página antes de cerrar.' };
    }
    setCargando(true);
    try {
    if (!perm.guardar) {
      accionLock.end();
      setCargando(false);
      alert('No tiene permiso para cerrar este corte.');
      return { ok: false, error: 'Sin permiso.' };
    }

    // Queda a nombre del turno donde se hicieron los registros (sesión abierta),
    // aunque se cierre ya entrado el siguiente turno.
    const listTurnos = leerTurnos(sucursal);
    let estadoParaCierre = estado;
    // Abarrotes: primero fija saliente (venta + turno_sesion). Si el día ya iba en
    // vivo por corte de caja, hay que volver al saliente antes de validar horario.
    if (String(modulo || '').toLowerCase() === 'abarrotes') {
      try {
        const { sincronizarVentaAbiertaDesdePos } = await import('../corteCajaSyncAbarrotes.js');
        const vivo = await sincronizarVentaAbiertaDesdePos(supabase, {
          sucursal,
          persistir: true,
          permitirTurnoEnCurso: false,
          // Cierre: venta del saliente aunque ya haya corte de caja (no diurno vivo).
          forzarSaliente: true,
        });
        if (vivo?.ok && vivo.estado) {
          const patch = {
            venta: vivo.estado.venta,
            venta_pos_por_corte: vivo.estado.venta_pos_por_corte,
            turno_sesion: vivo.estado.turno_sesion || estado.turno_sesion,
            _abarrotes_vivo_en_curso: false,
          };
          ventaVivoPatchRef.current = {
            venta: patch.venta,
            venta_pos_por_corte: patch.venta_pos_por_corte,
          };
          estadoParaCierre = { ...estado, ...patch };
          setEstado(estadoParaCierre);
        }
      } catch {
        /* se cierra con el estado en pantalla */
      }
    }
    let turnoCierre = estadoParaCierre.turno_sesion || snapshotTurno() || turnoActual(listTurnos);
    if (turnoCierre?.id && listTurnos.length) {
      const delCatalogo = listTurnos.find((t) => String(t.id) === String(turnoCierre.id));
      if (delCatalogo) turnoCierre = { ...turnoCierre, ...delCatalogo };
    }
    if (String(modulo || '').toLowerCase() === 'abarrotes' && turnoCierre) {
      const horario = puedeGuardarCorteTrasFinTurno(user, turnoCierre, new Date(), { sucursal });
      if (!horario.ok) {
        accionLock.end();
        setCargando(false);
        alert(horario.error);
        return { ok: false, error: horario.error };
      }
    }
    const turnoTexto = nombreTurnoLegible(turnoCierre);
    const folioCierre = modulo === 'abarrotes' ? estadoParaCierre.folio || folio : folio;
    // Releer gastos: el candado de recargas MP puede haber agregado un FALTANTE justo antes.
    const gasFresh = await listarGastosTurno(supabase, sucursal, modulo);
    const gastosAhora = Array.isArray(gasFresh.data) ? gasFresh.data : (gastos || []);
    const gastosCierre = [...gastosAhora];
    const gastosIds = gastosCierre.map((g) => g.id).filter(Boolean);
    // Ajustes del candado (venta POS / comentarios) deben entrar al cálculo del cierre.
    const estadoCierre = { ...estadoParaCierre };
    if (detalleExtra.comentarios != null) {
      estadoCierre.comentarios = detalleExtra.comentarios;
    }
    if (
      modulo === 'abarrotes'
      && detalleExtra.venta != null
      && detalleExtra.venta !== ''
    ) {
      estadoCierre.venta = detalleExtra.venta;
    }
    if (
      modulo === 'abarrotes'
      && detalleExtra.venta_pos_por_corte
      && typeof detalleExtra.venta_pos_por_corte === 'object'
    ) {
      estadoCierre.venta_pos_por_corte = detalleExtra.venta_pos_por_corte;
    }
    const calcCierre = calcFn(estadoCierre, gastosAhora);
    const gastosTotalFresh = round2(
      calcCierre.gastosTotal
        ?? gastosCierre.reduce((a, g) => a + (Number(g.monto) || 0), 0),
    );

    const payload = {
      sucursal_id: sucursal || 'MAIN',
      modulo,
      folio: folioCierre,
      turno: turnoTexto,
      usuario_id: user?.id || null,
      usuario_nombre: user?.nombre || null,
      caja_actual: calcCierre.cajaActual ?? 0,
      ventas: calcCierre.venta ?? 0,
      detalle: {
        ...estadoCierre,
        gastos: gastosAhora,
        gastos_ids: gastosIds,
        gastos_total: gastosTotalFresh,
        subtotal: calcCierre.subtotal,
        venta_neta: calcCierre.ventaNeta,
        total_lectura: calcCierre.totalLectura,
        comentarios: estadoCierre.comentarios || '',
        ...detalleExtra,
        usuario_nombre: user?.nombre || null,
        // Abarrotes: el cajero solo cierra operativo; la contabilidad usa el corte diario automático.
        tipo_cierre: modulo === 'abarrotes' ? 'cierre_operativo' : 'cierre',
        contabilidad: modulo === 'abarrotes' ? false : true,
        turno_sesion: turnoCierre,
      },
    };
    const res = await registrarCierreCorte(supabase, payload);
    if (!res.ok) return alert(res.error || AVISO_FALTA_CORTES);

    // Virtual/Abarrotes: gastos del turno se cierran al cortar (siguiente turno en $0).
    // Garage: gastos y faltantes persisten turno a turno hasta recolección con máquinas en cero.
    let limpia = { ok: true };
    if (modulo !== 'garage') {
      limpia = await limpiarGastosTurno(supabase, sucursal, modulo, gastosIds);
    }
    const nuevoEstado = prepararTrasCierre(estadoCierre, calcCierre, detalleExtra);
    // Nueva sesión abierta: turno actual (cuando arranca el siguiente corte).
    if (modulo === 'virtual' || modulo === 'abarrotes') {
      nuevoEstado.turno_sesion = snapshotTurno() || turnoActual(leerTurnos(sucursal));
    }
    if (modulo === 'abarrotes') {
      // Solo tras cerrar: el folio nuevo puede tomar el vivo del turno en curso.
      nuevoEstado._abarrotes_vivo_en_curso = true;
    }
    const nuevoFolio = await folioTrasCierre(supabase, sucursal, modulo, folioCierre);
    setFolio(nuevoFolio);
    nuevoEstado.folio = nuevoFolio;
    ventaVivoPatchRef.current = null;
    fijarEstadoAutoritativo(nuevoEstado);
    await guardarEstadoSeguro(nuevoEstado);
    // Tras el cierre manual: vivo del turno en curso en el folio NUEVO.
    if (modulo === 'abarrotes') {
      try {
        const { sincronizarVentaAbiertaDesdePos } = await import('../corteCajaSyncAbarrotes.js');
        const vivo = await sincronizarVentaAbiertaDesdePos(supabase, {
          sucursal,
          persistir: true,
          permitirTurnoEnCurso: true,
        });
        if (vivo?.ok && vivo.estado) {
          nuevoEstado.venta = vivo.estado.venta;
          nuevoEstado.venta_pos_por_corte = vivo.estado.venta_pos_por_corte;
          nuevoEstado._abarrotes_vivo_en_curso = true;
          // Folio nuevo: Pago tarjeta empieza en 0 (no heredar del turno cerrado).
          nuevoEstado.tarjeta = 0;
          ventaVivoPatchRef.current = {
            venta: nuevoEstado.venta,
            venta_pos_por_corte: nuevoEstado.venta_pos_por_corte,
          };
          estadoAutoritativoRef.current = nuevoEstado;
        }
      } catch { /* el vigilante sigue */ }
    }
    setEstado(nuevoEstado);

    const gas = await listarGastosTurno(supabase, sucursal, modulo);
    const quedan = gas.data || [];
    setGastos(quedan);

    const hist = await listarCierresCorte(supabase, sucursal, modulo, limiteHistorialCierresCorte(modulo));
    setHistorial(hist.data || []);

    if (modulo !== 'garage' && (!limpia.ok || quedan.length > 0)) {
      alert(
        `Corte cerrado, pero los gastos no se reiniciaron bien.\n` +
          `${limpia.error || `Quedan ${quedan.length} gasto(s) abiertos.`}\n` +
          `Recargue o cierre de nuevo; si persiste, revise conexión a Supabase.`,
      );
      return { ok: false, error: limpia.error };
    }

    if (modulo === 'garage') {
      alert(
        'Corte cerrado. Gastos y faltantes se conservan para el siguiente turno.\n' +
          'Solo se ponen en cero (y pasan a IE) al generar recolección con máquinas en cero.',
      );
    } else if (modulo === 'abarrotes') {
      alert(
        'Corte operativo cerrado (caja del turno).\n'
        + 'La contabilidad / libro diario usan el corte diario automático a medianoche.',
      );
    } else if (modulo !== 'virtual') {
      alert('Corte cerrado y guardado en historial contabilidad.');
    }

    return {
      ok: true,
      folio: folioCierre,
      turno: turnoTexto,
      estadoImpresion: {
        ...estadoCierre,
        ...detalleExtra,
        tipo_cierre: modulo === 'abarrotes' ? 'cierre_operativo' : 'cierre',
      },
      gastosImpresion: gastosCierre,
      calcImpresion: calcCierre,
    };
    } finally {
      accionLock.end();
      setCargando(false);
    }
  };

  const registrarRecoleccion = async (opts = {}) => {
    if (!accionLock.tryBegin()) {
      return { ok: false, skipped: true, error: 'Ya hay un cierre o recolección en curso.' };
    }
    if (!lecturaOk.current) {
      accionLock.end();
      return { ok: false, error: 'El corte no se leyó correctamente. Recarga la página antes de recolectar.' };
    }
    setCargando(true);
    try {
    if (!perm.recoleccion) {
      return alert('Solo el administrador o recolector con privilegio puede registrar recolección.');
    }

    if (modulo === 'garage') {
      const calcRec =
        opts.montoRecoleccion != null
          ? round2(opts.montoRecoleccion)
          : round2(estado.recoleccion);
      const maquinasEnCero = opts.maquinasEnCero === true;
      const antAntes = round2(estado.recoleccion_anterior);
      const totalDefinitivo = round2(calcRec + antAntes);
      if (maquinasEnCero) {
        if (!(totalDefinitivo > 0)) {
          return alert('Indique monto de recolección o debe existir recolección anterior.');
        }
      } else if (!(calcRec > 0)) {
        return alert('Indique el monto de recolección.');
      }
      const tipo = maquinasEnCero ? 'recoleccion' : 'recoleccion_temporal';
      const antTras = maquinasEnCero ? 0 : round2(antAntes + calcRec);
      const folioRec = `REC-${folio || 'G'}`;
      // Gastos abiertos del periodo (persisten entre cierres); no sumar historial o se duplican.
      const gastosAbiertos = gastos || [];
      const gastosIds = gastosAbiertos.map((g) => g.id).filter(Boolean);
      const gastosTotal = round2(calc.gastosTotal);
      const estadoAprob = maquinasEnCero
        ? estadoAprobacionRecoleccionInicial(user?.nombre)
        : null;
      // Definitiva (máquinas + DSCH en ceros): actual + anterior → IE y desglose 60/40.
      const efectivoIe = maquinasEnCero ? totalDefinitivo : calcRec;

      const extrasBase = {
        ...estado,
        gastos: gastosAbiertos,
        gastos_ids: gastosIds,
        gastos_total: gastosTotal,
        subtotal: calc.subtotal,
        venta_neta: calc.ventaNeta,
        venta: calc.venta,
        recoleccion: efectivoIe,
        recoleccion_actual: calcRec,
        recoleccion_anterior: antAntes,
        recoleccion_anterior_tras: antTras,
        recoleccion_total: maquinasEnCero ? totalDefinitivo : round2(calcRec + antAntes),
        maquinas_en_cero: maquinasEnCero,
        tipo_cierre: tipo,
        usuario_nombre: user?.nombre || null,
        comentarios: estado.comentarios || '',
      };

      const detalle = maquinasEnCero
        ? detalleRecoleccionParaIe({
            efectivo: efectivoIe,
            gastosTotal,
            extras: {
              ...extrasBase,
              estado_aprobacion: estadoAprob,
            },
          })
        : extrasBase;

      const payload = {
        sucursal_id: sucursal || 'MAIN',
        modulo,
        folio: folioRec,
        turno: 'RECOLECCION',
        usuario_id: user?.id || null,
        usuario_nombre: user?.nombre || null,
        caja_actual: calc.cajaActual ?? 0,
        ventas: calc.venta ?? 0,
        detalle,
      };
      const res = await registrarCierreCorte(supabase, payload);
      if (!res.ok) return { ok: false, error: res.error || AVISO_FALTA_CORTES };

      await sellarPrestamosColectados({
        supabase,
        sucursal,
        modulo,
        user,
        gastos: gastosAbiertos,
        gastosIds,
        folio: folioRec,
      });

      // Solo recolección definitiva (máquinas en cero) escala a Contabilidad / IE.
      if (maquinasEnCero) {
        if (estadoAprob === 'aprobado' && res.data) {
          try {
            const { liberarGastosCorteAIeTrasRecoleccion } = await import('../contVirtualEgresos.js');
            await liberarGastosCorteAIeTrasRecoleccion(supabase, res.data);
          } catch {
            /* no bloquear */
          }
        } else if (estadoAprob === 'pendiente_admin' && res.data) {
          await notificarRecoleccionPendienteIe(supabase, res.data);
        }
        await limpiarGastosTurno(supabase, sucursal, modulo, gastosIds);
        const gas = await listarGastosTurno(supabase, sucursal, modulo);
        setGastos(gas.data || []);
      }

      const prep = prepararTrasRecoleccion || ((e) => e);
      const nuevoEstado = prep(estado, calc, {
        maquinasEnCero,
        montoRecoleccion: calcRec,
      });
      fijarEstadoAutoritativo(nuevoEstado);
      await guardarEstadoSeguro(nuevoEstado);
      setEstado(nuevoEstado);
      const hist = await listarCierresCorte(supabase, sucursal, modulo, limiteHistorialCierresCorte(modulo));
      setHistorial(hist.data || []);
      return {
        ok: true,
        folio: folioRec,
        cierreId: res.data?.id || null,
        recoleccion: efectivoIe,
        recoleccionActual: calcRec,
        recoleccionAnteriorIncluida: maquinasEnCero ? antAntes : 0,
        temporal: !maquinasEnCero,
        maquinasEnCero,
        recoleccionAnteriorTras: antTras,
        pendienteIe: maquinasEnCero && estadoAprob === 'pendiente_admin',
        estadoImpresion: detalle,
        gastosImpresion: gastosAbiertos,
        calcImpresion: { ...calc },
      };
    }

    if (modulo === 'virtual') {
      const calcRec =
        opts.montoRecoleccion != null
          ? round2(opts.montoRecoleccion)
          : round2(estado.recoleccion ?? estado.recoleccion_turno);
      if (!(calcRec > 0)) {
        return alert('Indique el monto de recolección.');
      }
      // Historial amplio: gastos del periodo + MF del último cierre.
      const histPeriodoRes = await listarCierresCorte(supabase, sucursal, modulo, Math.max(120, limiteHistorialCierresCorte(modulo)));
      const histPeriodo = histPeriodoRes.data?.length ? histPeriodoRes.data : historial;
      const mi = round2(estado.moneda_inicial_turno ?? estado.moneda_inicial);
      const mf = monedaFinalParaInyectarVirtual(estado, histPeriodo);
      const tope = monedaTopeVirtual(estado);
      const monedaInyectar = round2(Math.max(0, tope - mf));
      const gastosPeriodoLista = gastosListaDesdeUltimaRecoleccion(histPeriodo, gastos, {
        folioAbierto: folio || 'ABIERTO',
        turnoAbierto: estado.turno_sesion || turnoActual() || 'Corte actual',
        usuarioAbierto: user?.nombre || null,
      });
      const gastosPeriodo = round2(
        gastosPeriodoLista.reduce((a, g) => a + (Number(g.monto) || 0), 0),
      );
      const gastosIds = gastosPeriodoLista
        .map((g) => (g?.id != null && g.id !== '' ? String(g.id) : null))
        .filter(Boolean);
      const estadoAprob = estadoAprobacionRecoleccionInicial(user?.nombre);
      const payload = {
        sucursal_id: sucursal || 'MAIN',
        modulo,
        folio: `REC-${folio || 'V'}`,
        turno: 'RECOLECCION',
        usuario_id: user?.id || null,
        usuario_nombre: user?.nombre || null,
        caja_actual: 0,
        ventas: 0,
        detalle: detalleRecoleccionParaIe({
          efectivo: calcRec,
          gastosTotal: gastosPeriodo,
          extras: {
            ...estado,
            fondo: round2(estado.fondo),
            caja_anterior: round2(estado.caja_anterior),
            moneda_inicial: round2(estado.moneda_inicial),
            moneda_inicial_turno: mi,
            moneda_final: mf,
            moneda_final_editada: true,
            faltante: round2(estado.faltante),
            venta: calc.venta,
            gastos: gastosPeriodoLista,
            gastos_ids: gastosIds,
            gastos_turno_actual: calc.gastosTotal,
            subtotal: calc.subtotal,
            caja_actual: calc.cajaActual,
            moneda_tope: tope,
            moneda_inyectar: monedaInyectar,
            formula_recoleccion: 'tope_menos_mf',
            tipo_cierre: 'recoleccion',
            usuario_nombre: user?.nombre || null,
            estado_aprobacion: estadoAprob,
            comentarios: estado.comentarios || '',
          },
        }),
      };
      const res = await registrarCierreCorte(supabase, payload);
      if (!res.ok) return { ok: false, error: res.error || AVISO_FALTA_CORTES };

      await sellarPrestamosColectados({
        supabase,
        sucursal,
        modulo,
        user,
        gastos: gastosPeriodoLista,
        gastosIds,
        folio: payload.folio,
      });

      if (estadoAprob === 'aprobado' && res.data) {
        try {
          const { liberarGastosCorteAIeTrasRecoleccion } = await import('../contVirtualEgresos.js');
          await liberarGastosCorteAIeTrasRecoleccion(supabase, res.data);
        } catch {
          /* no bloquear */
        }
      } else if (estadoAprob === 'pendiente_admin' && res.data) {
        await notificarRecoleccionPendienteIe(supabase, res.data);
      }

      await limpiarGastosTurno(supabase, sucursal, modulo, (gastos || []).map((g) => g.id).filter(Boolean));
      const prep = prepararTrasRecoleccion || ((e) => e);
      const estadoConMf = {
        ...estado,
        moneda_final: mf,
        moneda_final_editada: true,
      };
      const nuevoEstado = prep(estadoConMf, calc, {
        monedaTope: tope,
        montoRecoleccion: calcRec,
      });
      nuevoEstado.turno_sesion = snapshotTurno() || turnoActual();
      fijarEstadoAutoritativo(nuevoEstado);
      await guardarEstadoSeguro(nuevoEstado);
      setEstado(nuevoEstado);
      const gasRec = await listarGastosTurno(supabase, sucursal, modulo);
      setGastos(gasRec.data || []);
      const hist = await listarCierresCorte(supabase, sucursal, modulo, limiteHistorialCierresCorte(modulo));
      setHistorial(hist.data || []);
      return {
        ok: true,
        folio: payload.folio,
        cierreId: res.data?.id || null,
        recoleccion: calcRec,
        monedaTope: tope,
        monedaFinal: mf,
        monedaInyectar,
        miSiguiente: nuevoEstado.moneda_inicial_turno,
        estadoImpresion: payload.detalle,
        gastosImpresion: gastosPeriodoLista,
        calcImpresion: { ...calc, gastosTotal: gastosPeriodo },
        estadoAprobacion: estadoAprob,
        pendienteIe: estadoAprob === 'pendiente_admin',
      };
    }

    if (modulo === 'abarrotes') {
      const calcRec =
        opts.montoRecoleccion != null
          ? round2(opts.montoRecoleccion)
          : round2(estado.recoleccion ?? estado.recoleccion_turno);
      if (!(calcRec > 0)) {
        return alert('Indique el monto de recolección en efectivo retirado.');
      }
      if ((calc.cajaActual ?? 0) < -0.001) {
        return alert(
          `No se puede recolectar: la caja chica está en negativo (${fmtCorte(calc.cajaActual)}).`,
        );
      }
      const gastosPeriodoLista = [...(gastos || [])];
      const gastosPeriodo = round2(
        gastosPeriodoLista.reduce((a, g) => a + (Number(g.monto) || 0), 0),
      );
      const gastosIds = gastosPeriodoLista
        .map((g) => (g?.id != null && g.id !== '' ? String(g.id) : null))
        .filter(Boolean);
      const estadoAprob = estadoAprobacionRecoleccionInicial(user?.nombre);
      const folioRec = `REC-${folio || estado.folio || 'A'}`;
      const payload = {
        sucursal_id: sucursal || 'MAIN',
        modulo: 'abarrotes',
        folio: folioRec,
        turno: 'RECOLECCION',
        usuario_id: user?.id || null,
        usuario_nombre: user?.nombre || null,
        caja_actual: round2(Math.max(0, calc.cajaActual)),
        ventas: 0,
        detalle: detalleRecoleccionParaIe({
          efectivo: calcRec,
          gastosTotal: gastosPeriodo,
          extras: {
            ...estado,
            venta: calc.venta,
            gastos: gastosPeriodoLista,
            gastos_ids: gastosIds,
            gastos_turno_actual: calc.gastosTotal,
            subtotal: calc.subtotal,
            caja_antes_recoleccion: round2(calc.cajaActual + calcRec),
            tipo_cierre: 'recoleccion',
            usuario_nombre: user?.nombre || null,
            estado_aprobacion: estadoAprob,
            comentarios: estado.comentarios || '',
          },
        }),
      };
      const res = await registrarCierreCorte(supabase, payload);
      if (!res.ok) return { ok: false, error: res.error || AVISO_FALTA_CORTES };

      await sellarPrestamosColectados({
        supabase,
        sucursal,
        modulo,
        user,
        gastos: gastosPeriodoLista,
        gastosIds,
        folio: payload.folio,
      });

      if (estadoAprob === 'aprobado' && res.data) {
        try {
          const { liberarGastosCorteAIeTrasRecoleccion } = await import('../contVirtualEgresos.js');
          await liberarGastosCorteAIeTrasRecoleccion(supabase, res.data);
        } catch {
          /* no bloquear */
        }
      } else if (estadoAprob === 'pendiente_admin' && res.data) {
        await notificarRecoleccionPendienteIe(supabase, res.data);
      }

      // El efectivo sale de caja chica anterior. La venta en vivo sigue
      // en el corte: la caja actual queda solo con esa venta (y gastos/tarjeta).
      const nuevoEstado = estadoTrasRecoleccionAbarrotes(estado, calcRec);
      fijarEstadoAutoritativo(nuevoEstado);
      const guardadoEstado = await guardarEstadoSeguro(nuevoEstado);
      if (!guardadoEstado?.ok) {
        return {
          ok: false,
          error: guardadoEstado?.error || 'La recolección quedó en historial, pero no se pudo actualizar la caja chica. Recarga la página.',
        };
      }
      setEstado(nuevoEstado);
      const hist = await listarCierresCorte(supabase, sucursal, modulo, limiteHistorialCierresCorte(modulo));
      setHistorial(hist.data || []);
      return {
        ok: true,
        folio: payload.folio,
        cierreId: res.data?.id || null,
        recoleccion: calcRec,
        estadoAprobacion: estadoAprob,
        pendienteIe: estadoAprob === 'pendiente_admin',
        estadoImpresion: payload.detalle,
        gastosImpresion: gastosPeriodoLista,
        calcImpresion: { ...calc, gastosTotal: gastosPeriodo },
      };
    }

    const { corteAnteriorId, monedaFinalAnterior } = opts;
    if (!estado._precoleccion_editada && !round2(estado.precoleccion)) {
      return alert('Capture la moneda final de recolección (moneda en caja) antes de registrar.');
    }
    const montoRec = round2(estado.recoleccion ?? estado.recoleccion_turno);
    if (!(montoRec > 0)) return alert('Indique el monto de recolección en efectivo retirado.');
    if ((calc.cajaActual ?? 0) < -0.001) {
      return alert(`No se puede recolectar: la caja chica está en negativo (${fmtCorte(calc.cajaActual)}).`);
    }

    const mf = round2(estado.precoleccion);
    const monedaTope = monedaTopeVirtual(estado);
    const monedaInyectar = monedaAInyectarVirtual(estado, mf);
    if (corteAnteriorId && monedaFinalAnterior != null && monedaFinalAnterior !== '') {
      const upd = await actualizarDetalleCierre(
        supabase,
        corteAnteriorId,
        { moneda_final: round2(monedaFinalAnterior), moneda_final_editada: true },
        sucursal,
        modulo,
      );
      if (!upd.ok) return alert(upd.error || 'No se pudo actualizar el corte anterior.');
    }

    const gastosPeriodo = gastosPeriodoDesdeUltimaRecoleccion(historial, calc.gastosTotal);
    const gastosIds = gastosIdsDesdeUltimaRecoleccion(historial, gastos);
    const estadoAprob = estadoAprobacionRecoleccionInicial(user?.nombre);
    const payload = {
      sucursal_id: sucursal || 'MAIN',
      modulo,
      folio: `REC-${folio || 'V'}`,
      turno: 'RECOLECCION',
      usuario_id: user?.id || null,
      usuario_nombre: user?.nombre || null,
      caja_actual: round2(Math.max(0, calc.cajaActual)),
      ventas: 0,
      detalle: detalleRecoleccionParaIe({
        efectivo: montoRec,
        gastosTotal: gastosPeriodo,
        extras: {
          ...estado,
          fondo: round2(estado.fondo),
          moneda_final: mf,
          moneda_final_editada: true,
          precoleccion: mf,
          moneda_final_recoleccion: mf,
          moneda_tope: monedaTope,
          moneda_inyectar: monedaInyectar,
          venta: 0,
          gastos,
          gastos_ids: gastosIds,
          gastos_turno_actual: calc.gastosTotal,
          subtotal: calc.subtotal,
          caja_antes_recoleccion: round2(calc.cajaActual + montoRec),
          corte_anterior_id: corteAnteriorId || null,
          tipo_cierre: 'recoleccion',
          usuario_nombre: user?.nombre || null,
          estado_aprobacion: estadoAprob,
          comentarios: estado.comentarios || '',
        },
      }),
    };

    const res = await registrarCierreCorte(supabase, payload);
    if (!res.ok) return alert(res.error || AVISO_FALTA_CORTES);

    await sellarPrestamosColectados({
      supabase,
      sucursal,
      modulo,
      user,
      gastos,
      gastosIds,
      folio: payload.folio,
    });

    if (estadoAprob === 'aprobado' && res.data) {
      try {
        const { liberarGastosCorteAIeTrasRecoleccion } = await import('../contVirtualEgresos.js');
        await liberarGastosCorteAIeTrasRecoleccion(supabase, res.data);
      } catch {
        /* no bloquear */
      }
    } else if (estadoAprob === 'pendiente_admin' && res.data) {
      await notificarRecoleccionPendienteIe(supabase, res.data);
    }

    await limpiarGastosTurno(supabase, sucursal, modulo, (gastos || []).map((g) => g.id).filter(Boolean));
    const prep = prepararTrasRecoleccion || ((e) => e);
    const nuevoEstado = prep(estado, calc, {
      nuevaMoneda: mf,
      montoRecoleccion: montoRec,
      monedaTope,
      monedaInyectar,
    });
    fijarEstadoAutoritativo(nuevoEstado);
    await guardarEstadoSeguro(nuevoEstado);
    setEstado(nuevoEstado);
    const gasPost = await listarGastosTurno(supabase, sucursal, modulo);
    setGastos(gasPost.data || []);
    const hist = await listarCierresCorte(supabase, sucursal, modulo, limiteHistorialCierresCorte(modulo));
    setHistorial(hist.data || []);
    const monOp = monedaTope > 0 ? monedaTope : mf;
    const brutoIe = round2(montoRec + gastosPeriodo);
    const avisoPend = estadoAprob === 'pendiente_admin'
      ? '\n⚠️ Transferencia a IE pendiente de aprobación (ABB / FJBB / JLBB).\n'
      : '';
    alert(
      `Recolección de ${fmtCorte(montoRec)} registrada.\n\n` +
        `Moneda final recolección: ${fmtCorte(mf)}\n` +
        `Moneda inicial (tope): ${fmtCorte(monedaTope)}\n` +
        `Inyectar a sucursal: ${fmtCorte(monedaInyectar)} (no es ingreso)\n` +
        `Ingreso en IE (bruto, sin descontar gastos): ${fmtCorte(brutoIe)}\n` +
        `Efectivo retirado: ${fmtCorte(montoRec)} · Gastos del periodo: ${fmtCorte(gastosPeriodo)} (se descuentan solo en IE)\n` +
        `El fondo fijo no se registra como ingreso.` +
        avisoPend +
        `\n\n` +
        `Periodo reiniciado: caja y ventas en ${fmtCorte(0)}.\n` +
        `Moneda de referencia e inicio de operación: ${fmtCorte(monOp)}.\n` +
        `Los gastos del periodo quedan en historial y se deducen en IE (una sola vez).`,
    );
    return { ok: true };
    } finally {
      accionLock.end();
      setCargando(false);
    }
  };

  const eliminarCierreHistorial = async (cierreId, meta = {}) => {
    if (!perm.editarTodo) return alert('Solo el administrador puede eliminar cierres del historial.');
    const folio = meta.folio || cierreId;
    const quien = String(user?.nombre || '').trim() || String(user?.id || 'admin');
    if (
      !confirm(
        `¿Mover el cierre ${folio} a la papelera?\n\n` +
          `Quedará registrado que lo borró: ${quien}.\n` +
          `Podrás recuperarlo después desde «Cortes eliminados».`,
      )
    ) {
      return;
    }
    const rastro = [quien, user?.rol ? String(user.rol) : null, user?.id ? `id:${user.id}` : null]
      .filter(Boolean)
      .join(' · ');
    const res = await eliminarCierreCorte(supabase, cierreId, sucursal, modulo, {
      deletedBy: rastro,
    });
    if (!res.ok) return alert(res.error || 'No se pudo eliminar.');
    if (res.aviso) setAviso(res.aviso);
    if (res.definitivo) {
      alert('El cierre se eliminó de forma definitiva.\n\n' + (res.aviso || ''));
    }
    try {
      const { auditarCorte, TIPOS_AUDITORIA } = await import('../auditoriaUso.js');
      void auditarCorte(supabase, {
        tipo: TIPOS_AUDITORIA.CORTE_DELETE,
        user,
        sucursal,
        modulo,
        cierreId,
        folio,
        extra: { definitivo: Boolean(res.definitivo), deleted_by: rastro },
      });
    } catch {
      /* ignore */
    }
    await refrescarHistorial();
  };

  const restaurarCierreHistorial = async (cierreId, meta = {}) => {
    if (!perm.editarTodo) return alert('Solo el administrador puede restaurar cierres.');
    const folio = meta.folio || cierreId;
    if (!confirm(`¿Restaurar el cierre ${folio} al historial?`)) return;
    const res = await restaurarCierreCorte(supabase, cierreId, sucursal, modulo);
    if (!res.ok) return alert(res.error || 'No se pudo restaurar.');
    if (res.aviso) setAviso(res.aviso);
    try {
      const { auditarCorte, TIPOS_AUDITORIA } = await import('../auditoriaUso.js');
      void auditarCorte(supabase, {
        tipo: TIPOS_AUDITORIA.CORTE_RESTORE,
        user,
        sucursal,
        modulo,
        cierreId,
        folio,
      });
    } catch {
      /* ignore */
    }
    await refrescarHistorial();
  };

  const claveGastoDetalle = (g, i) =>
    g?.id != null && g.id !== '' ? String(g.id) : `idx-${i}`;

  /**
   * En Garage cada cierre guarda la lista completa de gastos abiertos.
   * Un cambio en un turno tiene que quedar igual en las copias del mismo periodo,
   * si no el gasto reaparece en el turno siguiente.
   */
  const propagarCopiaGastoGarage = async (gastoId, cierreYaActualizado, { quitar = false, patch = null } = {}) => {
    if (modulo !== 'garage' || gastoId == null || gastoId === '') return;
    const id = String(gastoId);
    const lista = [...(historial || [])].sort((a, b) => {
      const ta = a?.created_at ? new Date(a.created_at).getTime() : 0;
      const tb = b?.created_at ? new Date(b.created_at).getTime() : 0;
      return tb - ta;
    });
    const rec = lista.find((h) => h?.detalle?.tipo_cierre === 'recoleccion') || null;
    const desde = rec?.created_at ? new Date(rec.created_at).getTime() : 0;
    const periodo = lista.filter((h) => {
      if (String(h?.id) === String(cierreYaActualizado)) return false;
      if (h?.detalle?.tipo_cierre === 'recoleccion') return false;
      const t = h?.created_at ? new Date(h.created_at).getTime() : 0;
      return !rec || (Number.isFinite(t) && t > desde);
    });
    for (const h of periodo) {
      const d = h.detalle || {};
      const src = Array.isArray(d.gastos) ? d.gastos : [];
      if (!src.some((g) => String(g?.id) === id)) continue;
      const next = quitar
        ? src.filter((g) => String(g?.id) !== id)
        : src.map((g) => {
          if (String(g?.id) !== id) return g;
          const actual = { ...g };
          if (patch?.monto != null) actual.monto = Number(patch.monto) || 0;
          if (patch?.comentario != null) actual.comentario = String(patch.comentario).trim().toUpperCase();
          if (patch?.categoria != null) actual.categoria = String(patch.categoria).trim().toUpperCase();
          if (patch?.subcategoria != null) actual.subcategoria = String(patch.subcategoria).trim().toUpperCase();
          return actual;
        });
      const gastosTotal = round2(next.reduce((a, g) => a + (Number(g.monto) || 0), 0));
      const venta = Number(h.ventas) || Number(d.venta) || 0;
      const subtotal = d.subtotal_manual !== '' && d.subtotal_manual != null
        ? Number(d.subtotal_manual) || 0
        : round2(venta - gastosTotal);
      const res = await actualizarDetalleCierre(
        supabase,
        h.id,
        { gastos: next, gastos_total: gastosTotal, subtotal },
        sucursal,
        modulo,
      );
      if (!res.ok) return alert(res.error || 'No se pudo actualizar el gasto en los turnos siguientes.');
    }
  };

  /** Edita un gasto ya guardado en el detalle de un cierre (desglose / historial). */
  const editarGastoEnCierre = async (cierreId, gastoKey, patch) => {
    if (!puedeEditarCorteCampo(perm, 'gastos')) return;
    if (!cierreId || gastoKey == null) return;
    const cierre = (historial || []).find((h) => String(h.id) === String(cierreId));
    if (!cierre) return alert('Cierre no encontrado.');
    const d = cierre.detalle || {};
    const lista = Array.isArray(d.gastos) ? [...d.gastos] : [];
    const idx = lista.findIndex((g, i) => claveGastoDetalle(g, i) === String(gastoKey));
    if (idx < 0) return alert('Gasto no encontrado en el cierre.');

    const actual = { ...lista[idx] };
    if (patch.monto != null) actual.monto = Number(patch.monto) || 0;
    if (patch.categoria != null) actual.categoria = String(patch.categoria).trim().toUpperCase();
    if (patch.subcategoria != null) actual.subcategoria = String(patch.subcategoria).trim().toUpperCase();
    if (patch.comentario != null) actual.comentario = String(patch.comentario).trim().toUpperCase();
    lista[idx] = actual;

    const gastosTotal = round2(lista.reduce((a, g) => a + (Number(g.monto) || 0), 0));
    const venta = Number(cierre.ventas) || Number(d.venta) || 0;
    const subtotal = d.subtotal_manual !== '' && d.subtotal_manual != null
      ? Number(d.subtotal_manual) || 0
      : round2(venta - gastosTotal);

    if (actual.id && !String(actual.id).startsWith('local-')) {
      const resG = await actualizarGastoTurno(supabase, actual.id, patch, sucursal, modulo);
      if (!resG.ok) return alert(resG.error || 'No se pudo actualizar el gasto.');
    }

    const res = await actualizarDetalleCierre(
      supabase,
      cierreId,
      { gastos: lista, gastos_total: gastosTotal, subtotal },
      sucursal,
      modulo,
    );
    if (!res.ok) return alert(res.error || 'No se pudo actualizar el cierre.');
    await propagarCopiaGastoGarage(actual.id, cierreId, { patch });
    if (modulo === 'garage') {
      const gas = await listarGastosTurno(supabase, sucursal, modulo);
      setGastos(gas.data || []);
    }
    await refrescarHistorial();
  };

  /** Elimina un gasto del detalle de un cierre (desglose / historial). */
  const eliminarGastoEnCierre = async (cierreId, gastoKey) => {
    if (!puedeEditarCorteCampo(perm, 'gastos')) return;
    if (!cierreId || gastoKey == null) return;
    if (!confirm('¿Eliminar este gasto del cierre?')) return;
    const cierre = (historial || []).find((h) => String(h.id) === String(cierreId));
    if (!cierre) return alert('Cierre no encontrado.');
    const d = cierre.detalle || {};
    const listaPrev = Array.isArray(d.gastos) ? d.gastos : [];
    const idx = listaPrev.findIndex((g, i) => claveGastoDetalle(g, i) === String(gastoKey));
    if (idx < 0) return alert('Gasto no encontrado en el cierre.');
    const quitado = listaPrev[idx];
    const lista = listaPrev.filter((_, i) => i !== idx);

    const gastosTotal = round2(lista.reduce((a, g) => a + (Number(g.monto) || 0), 0));
    const venta = Number(cierre.ventas) || Number(d.venta) || 0;
    const subtotal = d.subtotal_manual !== '' && d.subtotal_manual != null
      ? Number(d.subtotal_manual) || 0
      : round2(venta - gastosTotal);

    if (quitado?.id && !String(quitado.id).startsWith('local-')) {
      const resG = await eliminarGastoTurno(supabase, quitado.id, sucursal, modulo);
      if (!resG.ok) return alert(resG.error || 'No se pudo eliminar el gasto.');
    }

    const res = await actualizarDetalleCierre(
      supabase,
      cierreId,
      { gastos: lista, gastos_total: gastosTotal, subtotal },
      sucursal,
      modulo,
    );
    if (!res.ok) return alert(res.error || 'No se pudo actualizar el cierre.');
    await propagarCopiaGastoGarage(quitado?.id, cierreId, { quitar: true });
    if (modulo === 'garage') {
      const gas = await listarGastosTurno(supabase, sucursal, modulo);
      setGastos(gas.data || []);
    }
    await refrescarHistorial();
  };

  /** Corrige ventas/caja/folio/comentarios de un cierre del historial. */
  const editarCierreHistorial = async (cierreId, patch) => {
    const r = normalizarRol(user?.rol);
    if (!(perm.editarTodo || r === 'Gerente' || r === 'Supervisor')) {
      return { ok: false, error: 'Tu rol no puede editar cortes guardados.' };
    }
    const res = await actualizarCierreCorte(supabase, cierreId, patch, sucursal, modulo);
    if (!res.ok) return res;
    try {
      const { auditarCorte, TIPOS_AUDITORIA } = await import('../auditoriaUso.js');
      void auditarCorte(supabase, {
        tipo: TIPOS_AUDITORIA.CORTE_EDIT,
        user,
        sucursal,
        modulo,
        cierreId,
        folio: patch?.folio || cierreId,
        extra: { campos: Object.keys(patch || {}) },
      });
    } catch {
      /* ignore */
    }
    const hist = await listarCierresCorte(supabase, sucursal, modulo, limiteHistorialCierresCorte(modulo));
    setHistorial(hist.data || []);
    return { ok: true };
  };

  return {
    estado,
    patchEstado: patchEstadoPermitido,
    gastos,
    agregarGasto,
    quitarGasto,
    editarGasto,
    calc,
    folio,
    setFolio,
    turno,
    perm,
    aviso,
    cargando,
    historial,
    historialEliminados,
    empleados,
    cerrarCorte,
    registrarRecoleccion,
    eliminarCierreHistorial,
    editarCierreHistorial,
    restaurarCierreHistorial,
    editarGastoEnCierre,
    eliminarGastoEnCierre,
    recargar: cargar,
    vistaRecuperacion,
    puedeAbonarLiquidarPrestamo,
    puedeGenerarPagareCorte,
    abonarPrestamoDesdeCorte,
    liquidarPrestamoDesdeCorte,
    generarPagareDesdeCorte,
    refrescarPrestamosRecuperacion,
  };
}

export function fmtCorte(n) {
  return `$${(Number(n) || 0).toFixed(2)}`;
}
