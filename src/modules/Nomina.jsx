import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AVISO_FALTA_NOMINA,
  cargarDatosNomina,
  bajasEnPeriodoNomina,
  cargarLineasPeriodo,
  guardarPeriodoNomina,
  guardarSueldoDefault,
  lineasDesdeEmpleados,
  listarPeriodosNomina,
  periodoNominaMasReciente,
  esPeriodoNominaMasReciente,
} from '../lib/nomina.js';
import { fusionarLineasNomina, otrosDeudasLinea, recalcularLineaNomina, sueldoBrutoLinea, pagoNominaLinea, TIPOS_FILTRO_NOMINA } from '../lib/nominaCalculos.js';
import { periodoSemanaNomina, etiquetaSemanaNomina, esSemanaNominaActual } from '../lib/semanaNomina.js';
import { ETIQUETA_AREA, PAGADORES_NOMINA } from '../lib/contabilidadConstants.js';
import {
  esPagoMixto,
  etiquetaPagoMixto,
  filasDesgloseCuentas,
  guardarPagoVirtualDefault,
  partesPagoLinea,
  sumarPagosPorCuenta,
} from '../lib/nominaPagoMixto.js';
import { imprimirNomina, imprimirReciboNominaIndividual, imprimirTodosRecibosNomina } from '../lib/impresionContabilidad.js';
import { empleadosParaNominaGlobal } from '../lib/empleadosVisibles.js';
import { aplicarIncluidosManuales, candidatosAgregarNomina } from '../lib/nominaIncluirManual.js';
import {
  AVISO_FALTA_BORRADOR_NOMINA,
  borradorNominaTieneCalculo,
  elegirBorradorNomina,
  guardarBorradorNomina,
  guardarBorradorNominaNube,
  leerBorradorNomina,
  leerBorradorNominaNube,
  limpiarBorradorNomina,
  limpiarBorradorNominaNube,
} from '../lib/nominaBorrador.js';
import { cargarMapaSaldosArrastre } from '../lib/nominaSaldoArrastre.js';
import { reabrirPeriodoNomina, eliminarPeriodoNomina } from '../lib/nominaReabrir.js';
import PanelAsistenciaGasolina from '../components/PanelAsistenciaGasolina.jsx';
import FiltroRangoCalendario from '../components/FiltroRangoCalendario.jsx';
import { puedeGestionarUsuarios } from '../lib/roles.js';
import { etiquetaTienda } from '../constants/sucursales.js';
import {
  etiquetaCortaCuotaInventario,
  fraseReglaInventarioNomina,
  tituloColumnaInventarioNomina,
} from '../lib/nominaInventario.js';
import { AVISO_PRESTAMOS_COBRO_JLBB, nominaDescuentaPrestamos } from '../lib/nominaPrestamos.js';

function fmt(n) {
  return `$${(Number(n) || 0).toFixed(2)}`;
}

function fmtPago(n) {
  const v = Number(n) || 0;
  if (v < 0) return `−${fmt(Math.abs(v))}`;
  return fmt(v);
}

function quitarDeduccionPrestamos(lineas) {
  return (lineas || []).map((l) => recalcularLineaNomina({
    ...l,
    deduccion_prestamos: 0,
    cuota_prestamos: 0,
    prestamos_manual: false,
  }));
}

const CAMPOS_MANUAL = {
  pagador_nomina: 'pagador_manual',
  dias_trabajados: 'dias_manual',
  salario_dia: 'sueldo_manual',
  deduccion_gastos: 'gastos_manual',
  deduccion_inventario: 'inventario_manual',
  deduccion_prestamos: 'prestamos_manual',
  deducciones: 'otros_manual',
  notas_otros: 'otros_manual',
};

function netoNominaPantalla(l, historial) {
  return historial ? (Number(l.pago ?? l.total) || 0) : pagoNominaLinea(l);
}

function PieTotalesNomina({ desglose, total }) {
  return (
    <tfoot>
      {desglose.mostrar && desglose.filas.map((f) => (
        <tr key={f.cuenta}>
          <td colSpan={COLS.length - 2} style={{ textAlign: 'right' }}>{f.etiqueta}</td>
          <td style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{fmtPago(f.monto)}</td>
          <td />
        </tr>
      ))}
      <tr>
        <td
          colSpan={COLS.length - 2}
          style={{ textAlign: 'right', fontWeight: 700 }}
          title={desglose.mostrar ? 'Virtual + Abarrotes + Garage' : undefined}
        >
          Total pago
        </td>
        <td style={{ fontWeight: 800, whiteSpace: 'nowrap', color: total < 0 ? 'var(--brand-red)' : 'var(--brand-blue)' }}>
          {fmtPago(total)}
        </td>
        <td />
      </tr>
    </tfoot>
  );
}

function TextoSumaCuentas({ desglose }) {
  if (!desglose?.mostrar) return null;
  return (
    <p style={{ margin: '0.65rem 0 0', fontSize: '0.88rem' }}>
      {desglose.filas.map((f, i) => (
        <span key={f.cuenta}>
          {i > 0 ? ' + ' : ''}
          <strong>{f.etiqueta}</strong> {fmtPago(f.monto)}
        </span>
      ))}
      {' = '}
      <strong>Total {fmtPago(desglose.total)}</strong>
    </p>
  );
}

const COLS = [
  'Empleado',
  'Rol',
  'Pagador',
  '$/día',
  'Días',
  'Sueldo',
  'Bono',
  'Consumos',
  'Inventario',
  'Préstamos',
  'Otros',
  'Arrastre',
  'Pago',
  '',
];

export default function Nomina({ supabase, sucursal, user }) {
  const semanaCalendario = periodoSemanaNomina();
  const esAdmin = puedeGestionarUsuarios(user?.rol);
  /** Quien puede cerrar nómina también puede borrar duplicadas del historial. */
  const puedeEliminarNomina = Boolean(user);
  const [aviso, setAviso] = useState('');
  const [avisoBorrador, setAvisoBorrador] = useState('');
  const [err, setErr] = useState('');
  const [cargando, setCargando] = useState(false);
  const [periodos, setPeriodos] = useState([]);
  const [periodoSel, setPeriodoSel] = useState(null);
  const [lineasHist, setLineasHist] = useState([]);

  const [inicio, setInicio] = useState(() => periodoSemanaNomina().inicio);
  const [fin, setFin] = useState(() => periodoSemanaNomina().fin);
  const [pagadorFiltro, setPagadorFiltro] = useState('');
  const [tipoFiltro, setTipoFiltro] = useState('');
  const [notasPeriodo, setNotasPeriodo] = useState('');
  const [lineas, setLineas] = useState([]);
  const [empleadosCache, setEmpleadosCache] = useState([]);
  const [excluidos, setExcluidos] = useState(() => new Set(leerBorradorNomina()?.excluidos || []));
  const [incluidosExtra, setIncluidosExtra] = useState(() => new Set(leerBorradorNomina()?.incluidos || []));
  const [candidatosNomina, setCandidatosNomina] = useState([]);
  const [candidatoElegido, setCandidatoElegido] = useState('');
  const [modoNomina, setModoNomina] = useState(() => (leerBorradorNomina()?.modo === 'manual' ? 'manual' : 'automatico'));
  const [borradorListo, setBorradorListo] = useState(false);
  const [borradorInfo, setBorradorInfo] = useState(null);
  const [saldosArrastre, setSaldosArrastre] = useState({});
  const saltarGuardadoBorrador = useRef(false);
  const subidaBorradorTimer = useRef(null);
  const noPublicarBorrador = useRef(false);
  const teniaBorradorNube = useRef(false);

  const modoManual = modoNomina === 'manual';
  const repartoCuentas = useMemo(
    () => sumarPagosPorCuenta(lineas, (l) => pagoNominaLinea(l)),
    [lineas],
  );
  const totalGeneral = repartoCuentas.total;
  const desgloseCuentas = filasDesgloseCuentas(repartoCuentas);
  const repartoHist = useMemo(
    () => sumarPagosPorCuenta(lineasHist, (l) => Number(l.pago ?? l.total) || 0),
    [lineasHist],
  );
  const desgloseHist = filasDesgloseCuentas(repartoHist);
  const enSemanaCalendario = esSemanaNominaActual(inicio, fin);
  const cobraPrestamosEnNomina = nominaDescuentaPrestamos({ inicio, fin });
  const ultimoPeriodo = useMemo(() => periodoNominaMasReciente(periodos), [periodos]);
  const puedeEditarUltimaNomina = puedeEliminarNomina && Boolean(ultimoPeriodo);

  const cargarEmpleadosYGastos = useCallback(
    async (opts = {}) => {
      if (!supabase) return;
      const { fusionar = true, lineasBase = null, excluidosIds = excluidos } = opts;
      setCargando(true);
      setErr('');
      let empleadosRes = await supabase
        .from('usuarios')
        .select('id, nombre, rol, sucursal_id, tipo_empleado, nomina_pagador, turno_id, turno_horario, activo, es_admin_principal')
        .order('nombre');
      if (empleadosRes.error && /es_admin_principal|activo/i.test(String(empleadosRes.error.message || ''))) {
        empleadosRes = await supabase
          .from('usuarios')
          .select('id, nombre, rol, sucursal_id, tipo_empleado, nomina_pagador, turno_id, turno_horario')
          .order('nombre');
      }
      if (empleadosRes.error) {
        setErr(empleadosRes.error.message);
        setCargando(false);
        return;
      }
      const bajasEnPeriodo = await bajasEnPeriodoNomina(supabase, { desde: inicio, hasta: fin });
      const usuariosTodos = empleadosRes.data || [];
      const lista = empleadosParaNominaGlobal(aplicarIncluidosManuales(usuariosTodos, incluidosExtra), { bajasEnPeriodo });
      setCandidatosNomina(candidatosAgregarNomina(usuariosTodos, lista));
      const { gastosRes, prestRes, cortesRes, valesRes, asistenciasRes, inventarioRes, tarifasVirtualMap } = await cargarDatosNomina(supabase, {
        desde: inicio,
        hasta: fin,
        empleados: lista,
        todasSucursales: true,
        sucursal,
      });
      if (gastosRes.error) setErr(gastosRes.error);
      if (prestRes.error) setErr(prestRes.error);
      if (cortesRes.error) setErr(cortesRes.error);
      if (valesRes.error) setErr(valesRes.error);
      if (asistenciasRes?.error) setErr(asistenciasRes.error);
      const avisosPrest = Array.isArray(prestRes.avisos) ? prestRes.avisos.filter(Boolean) : [];
      if (inventarioRes?.aviso && inventarioRes.sinTabla) {
        setAviso([inventarioRes.aviso, ...avisosPrest].filter(Boolean).join(' · '));
      } else if (avisosPrest.length) {
        setAviso(avisosPrest.join(' · '));
      }

      const lineasNuevas = lineasDesdeEmpleados(lista, {
        gastosMap: gastosRes.map,
        prestamosMap: prestRes.map,
        cortesMap: cortesRes.map,
        valesGasolinaMap: valesRes.map,
        valesGasolinaNoCobradosMap: valesRes.mapNoCobrados,
        asistenciasMap: asistenciasRes?.map || {},
        pagadorFiltro,
        tipoFiltro,
        arrastreMap: saldosArrastre,
        inventarioRegistros: inventarioRes?.registros || [],
        periodoDesde: inicio,
        periodoHasta: fin,
        tarifasVirtualMap,
      }).filter((l) => !excluidosIds.has(String(l.usuario_id)));

      setLineas((prev) => {
        const base = lineasBase ?? (fusionar ? prev : null);
        const fused = fusionar && base?.length ? fusionarLineasNomina(base, lineasNuevas) : lineasNuevas;
        return nominaDescuentaPrestamos({ inicio, fin }) ? fused : quitarDeduccionPrestamos(fused);
      });
      setEmpleadosCache(lista);
      setCargando(false);
    },
    [supabase, sucursal, inicio, fin, pagadorFiltro, tipoFiltro, excluidos, incluidosExtra, saldosArrastre],
  );

  const cargarPeriodos = useCallback(async () => {
    if (!supabase) return;
    const res = await listarPeriodosNomina(supabase, { todasSucursales: true });
    if (res.aviso) setAviso(res.aviso);
    if (res.error) setErr(res.error);
    else setPeriodos(res.data || []);
  }, [supabase]);

  useEffect(() => {
    if (!supabase) return;
    cargarMapaSaldosArrastre(supabase).then(setSaldosArrastre);
  }, [supabase]);

  const aplicarBorradorEnPantalla = useCallback((b) => {
    if (!b?.inicio || !b?.fin) return;
    saltarGuardadoBorrador.current = true;
    setInicio(b.inicio);
    setFin(b.fin);
    if (b.pagadorFiltro != null) setPagadorFiltro(b.pagadorFiltro);
    if (b.tipoFiltro != null) setTipoFiltro(b.tipoFiltro);
    if (b.notasPeriodo != null) setNotasPeriodo(b.notasPeriodo);
    if (Array.isArray(b.excluidos)) setExcluidos(new Set(b.excluidos));
    if (Array.isArray(b.incluidos)) setIncluidosExtra(new Set(b.incluidos));
    if (b.modo === 'manual' || b.modo === 'automatico') setModoNomina(b.modo);
    if (Array.isArray(b.lineas) && b.lineas.length) setLineas(b.lineas);
    setBorradorInfo(b);
  }, []);

  useEffect(() => {
    if (borradorListo) return undefined;
    let cancel = false;
    (async () => {
      const actual = periodoSemanaNomina();
      const local = leerBorradorNomina();
      let nube = null;
      if (supabase) {
        const res = await leerBorradorNominaNube(supabase);
        if (cancel) return;
        if (res.aviso) setAvisoBorrador(res.aviso);
        nube = res.draft;
        if (borradorNominaTieneCalculo(nube)) teniaBorradorNube.current = true;
      }
      const b = elegirBorradorNomina(local, nube);

      if (b?.inicio && b?.fin) {
        const mismoQueCalendario = b.inicio === actual.inicio && b.fin === actual.fin;
        let usarBorrador = mismoQueCalendario;

        if (!mismoQueCalendario) {
          usarBorrador = window.confirm(
            `Hay un borrador de nómina del ${b.inicio} al ${b.fin}` +
              (b.updatedBy ? ` (última edición: ${b.updatedBy})` : '') +
              `.\n\n` +
              `Aceptar = continuar ese borrador\n` +
              `Cancelar = semana actual del calendario (${actual.inicio} — ${actual.fin})`,
          );
        }

        if (usarBorrador) {
          guardarBorradorNomina(b);
          aplicarBorradorEnPantalla(b);
        } else {
          setInicio(actual.inicio);
          setFin(actual.fin);
        }
      } else {
        setInicio(actual.inicio);
        setFin(actual.fin);
      }
      if (!cancel) setBorradorListo(true);
    })();
    return () => {
      cancel = true;
    };
  }, [borradorListo, supabase, aplicarBorradorEnPantalla]);

  useEffect(() => {
    if (!supabase || !borradorListo) return;
    const b = leerBorradorNomina();
    const mismoPeriodo = b?.inicio === inicio && b?.fin === fin;
    const lineasBase = mismoPeriodo && Array.isArray(b?.lineas) && b.lineas.length ? b.lineas : null;
    // Restaurar borrador del mismo periodo también en automático: no perder salarios,
    // bonos, otros ni ajustes manuales al reiniciar sesión.
    if (lineasBase) {
      for (const l of lineasBase) {
        if (l?.usuario_id && (l.sueldo_manual || Number(l.salario_dia ?? l.sueldo_tarifa) > 0)) {
          guardarSueldoDefault(l.usuario_id, l.salario_dia ?? l.sueldo_tarifa);
        }
      }
    }
    // Automático: siempre trae asistencias (reloj) + consumos/recargas/anticipos/faltantes sáb–vie.
    // Manual: fusiona con borrador; «Recargar todo» fuerza fusionar:false.
    cargarEmpleadosYGastos({
      fusionar: Boolean(lineasBase) || modoNomina === 'manual',
      lineasBase,
    });
    cargarPeriodos();
    // modoNomina no va en deps: el cambio de modo se maneja en cambiarModoNomina
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase, borradorListo, inicio, fin, pagadorFiltro, tipoFiltro, excluidos, cargarEmpleadosYGastos, cargarPeriodos]);

  useEffect(() => {
    if (!borradorListo) return undefined;
    if (saltarGuardadoBorrador.current) {
      saltarGuardadoBorrador.current = false;
      return undefined;
    }
    if (noPublicarBorrador.current) return undefined;
    // Nunca pisar un borrador con líneas usando un arreglo vacío (carrera al montar / al cambiar periodo).
    if (lineas.length === 0) {
      const b = leerBorradorNomina();
      if (b?.lineas?.length) {
        if (b.inicio === inicio && b.fin === fin) return undefined;
        // Periodo distinto y aún sin datos: no borrar el borrador anterior hasta tener líneas nuevas.
        return undefined;
      }
    }
    const draft = {
      inicio,
      fin,
      pagadorFiltro,
      tipoFiltro,
      notasPeriodo,
      lineas,
      excluidos: [...excluidos],
      incluidos: [...incluidosExtra],
      modo: modoNomina,
      updatedBy: user?.nombre || '',
    };
    guardarBorradorNomina(draft);
    if (borradorNominaTieneCalculo(draft)) setBorradorInfo(leerBorradorNomina());
    if (!supabase || !borradorNominaTieneCalculo(draft)) return undefined;
    if (subidaBorradorTimer.current) clearTimeout(subidaBorradorTimer.current);
    subidaBorradorTimer.current = setTimeout(() => {
      void guardarBorradorNominaNube(supabase, draft, user?.nombre || '').then((r) => {
        if (r.aviso) setAvisoBorrador(r.aviso || AVISO_FALTA_BORRADOR_NOMINA);
        if (r.ok && r.savedAt) {
          teniaBorradorNube.current = true;
          setAvisoBorrador('');
          setBorradorInfo(leerBorradorNomina());
        }
      });
    }, 700);
    return () => {
      if (subidaBorradorTimer.current) clearTimeout(subidaBorradorTimer.current);
    };
  }, [lineas, inicio, fin, pagadorFiltro, tipoFiltro, notasPeriodo, excluidos, incluidosExtra, modoNomina, borradorListo, supabase, user?.nombre]);

  useEffect(() => {
    if (!supabase || !borradorListo) return undefined;
    const revisarNube = async () => {
      const res = await leerBorradorNominaNube(supabase);
      if (res.aviso) setAvisoBorrador(res.aviso);
      const remoto = res.draft;
      if (!borradorNominaTieneCalculo(remoto)) {
        if (teniaBorradorNube.current && !res.sinTabla && !res.error) {
          teniaBorradorNube.current = false;
          noPublicarBorrador.current = true;
          limpiarBorradorNomina();
          setBorradorInfo(null);
        }
        return;
      }
      teniaBorradorNube.current = true;
      const local = leerBorradorNomina();
      if ((remoto.savedAt || 0) <= (local?.savedAt || 0)) return;
      noPublicarBorrador.current = false;
      guardarBorradorNomina(remoto);
      aplicarBorradorEnPantalla(remoto);
    };
    const id = setInterval(() => {
      void revisarNube();
    }, 12000);
    return () => clearInterval(id);
  }, [supabase, borradorListo, aplicarBorradorEnPantalla]);

  const cambiarModoNomina = (nuevo) => {
    if (nuevo === modoNomina) return;
    if (nuevo === 'automatico') {
      if (
        !confirm(
          '¿Pasar a modo Automático?\n\n' +
            'Se cargarán del sábado al viernes:\n' +
            '• Días = jornadas cerradas del checador (ENTRADA + SALIDA), igual que el resumen\n' +
            '• Consumos, recargas, anticipos y faltantes de empleados directos e indirectos\n' +
            `• ${fraseReglaInventarioNomina(fin)}` +
            (nominaDescuentaPrestamos({ inicio, fin }) ? ' y préstamos' : ' (préstamos ya no se descuentan; cobro JLBB)'),
        )
      ) {
        return;
      }
      reanudarBorrador();
      setModoNomina('automatico');
      // Recalcula desde checador; sueldos/bonos/ajustes de gastos se conservan.
      // Liberamos días/inventario/préstamos para que no queden congelados en cero.
      void cargarEmpleadosYGastos({
        fusionar: true,
        lineasBase: lineas.map((l) => ({
          ...l,
          dias_manual: false,
          inventario_manual: false,
          prestamos_manual: false,
        })),
      });
      return;
    }
    reanudarBorrador();
    setModoNomina('manual');
  };

  const reanudarBorrador = () => {
    noPublicarBorrador.current = false;
  };

  const actualizarLinea = (idx, campo, valor) => {
    reanudarBorrador();
    setLineas((prev) => {
      const next = [...prev];
      const l = { ...next[idx], [campo]: valor };
      const flagManual = CAMPOS_MANUAL[campo];
      if (flagManual) l[flagManual] = true;

      if (campo === 'pago_virtual' && l.usuario_id) guardarPagoVirtualDefault(l.usuario_id, valor);

      if (campo === 'salario_dia') {
        l.sueldo_tarifa = Number(valor) || 0;
        if (l.usuario_id) guardarSueldoDefault(l.usuario_id, l.sueldo_tarifa);
      }

      // cortes/vales siguen siendo referencia entera; los medios días van solo en dias_trabajados.

      next[idx] = recalcularLineaNomina(l);
      return next;
    });
  };

  const usarSemanaActual = () => {
    reanudarBorrador();
    const s = periodoSemanaNomina();
    setInicio(s.inicio);
    setFin(s.fin);
  };

  const guardar = async () => {
    if (!supabase) return alert('Sin conexión a Supabase.');
    if (!inicio || !fin) return alert('Indica inicio y fin del periodo.');
    if (lineas.length === 0) return alert('No hay empleados para la nómina.');
    const mixtosSinTarifa = lineas.filter((l) => esPagoMixto(l) && !(Number(l.pago_virtual) > 0));
    if (
      mixtosSinTarifa.length
      && !confirm(
        `Pago mixto sin «Virtual $/día»: ${mixtosSinTarifa.map((l) => l.nombre).join(', ')}.\n\n`
          + 'Si cierras así, todo su pago se registra en Abarrotes y nada en Virtual.\n'
          + '¿Cerrar de todos modos?',
      )
    ) {
      return;
    }
    if (
      !confirm(
        `¿Cerrar nómina del ${inicio} al ${fin}?\n\n`
          + `Se consolidan deducciones de todas las sucursales.\n`
          + (nominaDescuentaPrestamos({ inicio, fin })
            ? `Se marcarán consumos de cortes y se aplicarán abonos a préstamos.\n\n`
            : `Se marcarán consumos de cortes. Los préstamos ya no se descuentan: el cobro queda a cargo de JLBB.\n\n`)
          + `IE: quien reportó sueldo en corte → «Nom corte» (sin duplicar).\n`
          + `Quien no → egreso «Payroll» en IE Virtual/Abarrotes.\n`
          + `Los administradores siempre se registran en IE, aunque no tengan corte.`,
      )
    )
      return;
    setCargando(true);
    setErr('');
    const res = await guardarPeriodoNomina(supabase, {
      periodo: {
        sucursal_id: 'MAIN',
        periodo_inicio: inicio,
        periodo_fin: fin,
        estado: 'cerrado',
        notas: notasPeriodo.trim() || 'Nómina consolidada — todas las sucursales',
        pagador_filtro: pagadorFiltro || null,
        created_by: user?.nombre || user?.id || null,
      },
      lineas,
      empleados: empleadosCache,
      todasSucursales: true,
    });
    setCargando(false);
    if (!res.ok) {
      if (String(res.error).includes('fix_contabilidad')) setAviso(res.error);
      return alert(res.error || 'No se pudo guardar.');
    }
    const ie = res.iePayroll || {};
    const ieMsg = ie.count || ie.omitidosCorte
      ? `\nIE Payroll: ${ie.count || 0} egreso(s) · omitidos (ya en corte/Nom corte): ${ie.omitidosCorte || 0}`
      : '';
    alert(`Nómina guardada. Total: ${fmt(res.total)}${ieMsg}${res.aviso ? `\n${res.aviso}` : ''}`);
    setNotasPeriodo('');
    setBorradorInfo(null);
    noPublicarBorrador.current = true;
    teniaBorradorNube.current = false;
    await limpiarBorradorNominaNube(supabase);
    cargarMapaSaldosArrastre(supabase).then(setSaldosArrastre);
    cargarPeriodos();
    cargarEmpleadosYGastos({ fusionar: false });
  };

  const imprimirReciboEmpleado = (linea, periodo = {}) => {
    imprimirReciboNominaIndividual(linea, {
      periodo_inicio: periodo.periodo_inicio ?? inicio,
      periodo_fin: periodo.periodo_fin ?? fin,
      // Solo notas del periodo (sin detalle de checador / notas de línea).
      notas: periodo.notas ?? notasPeriodo,
      fechaPago: periodo.created_at || undefined,
    });
  };

  const imprimir = () => {
    imprimirNomina({
      periodo_inicio: inicio,
      periodo_fin: fin,
      pagador_filtro: pagadorFiltro,
      notas: notasPeriodo,
      lineas,
      total: totalGeneral,
    });
  };

  const verPeriodo = async (p) => {
    setPeriodoSel(p);
    setLineasHist([]);
    if (!supabase || !p?.id) return;
    const res = await cargarLineasPeriodo(supabase, p.id);
    if (res.error) return alert(res.error);
    setLineasHist(res.data || []);
  };

  const editarPeriodoCerrado = async (periodo) => {
    if (!puedeEliminarNomina) return alert('Inicia sesión para editar la nómina.');
    const p = periodo || periodoSel || ultimoPeriodo;
    if (!p?.id || !supabase) return;
    if (!esPeriodoNominaMasReciente(periodos, p.id)) {
      return alert('Solo se puede editar la última nómina cerrada.');
    }

    const hayBorradorOtro = lineas.length > 0 && (inicio !== p.periodo_inicio || fin !== p.periodo_fin);
    if (
      !window.confirm(
        `¿Editar la última nómina (${p.periodo_inicio} — ${p.periodo_fin})?\n\n` +
          'Se revertirán gastos y abonos de préstamos de ese cierre, se quitará el arrastre generado y las cifras quedarán en la tabla para corregirlas.\n' +
          'Cuando termines, vuelve a usar «Cerrar nómina».\n' +
          (hayBorradorOtro ? '\nEl borrador de la semana que estás capturando ahora se reemplazará.\n' : ''),
      )
    ) {
      return;
    }
    setCargando(true);
    setErr('');
    const res = await reabrirPeriodoNomina(supabase, p.id);
    setCargando(false);
    if (!res.ok) return alert(res.error || 'No se pudo reabrir la nómina.');

    const draft = {
      inicio: res.periodo.periodo_inicio,
      fin: res.periodo.periodo_fin,
      pagadorFiltro: res.periodo.pagador_filtro || '',
      tipoFiltro: '',
      notasPeriodo: res.periodo.notas || '',
      lineas: res.lineas || [],
      excluidos: [],
      modo: 'manual',
    };
    reanudarBorrador();
    guardarBorradorNomina(draft);
    void guardarBorradorNominaNube(supabase, draft, user?.nombre || '').then((r) => {
      if (r.ok) teniaBorradorNube.current = true;
      if (r.aviso) setAvisoBorrador(r.aviso);
    });
    setBorradorInfo(leerBorradorNomina());
    setModoNomina('manual');
    setPagadorFiltro(draft.pagadorFiltro);
    setTipoFiltro('');
    setNotasPeriodo(draft.notasPeriodo);
    setLineas(draft.lineas);
    setSaldosArrastre(res.arrastreMap || {});
    setExcluidos(new Set());
    setPeriodoSel(null);
    setLineasHist([]);
    setInicio(draft.inicio);
    setFin(draft.fin);
    cargarPeriodos();
    alert(
      `Nómina lista para editar.\n` +
        `Gastos desmarcados: ${res.gastosRevertidos || 0}.\n` +
        'Corrige los datos y vuelve a usar «Cerrar nómina» cuando esté lista.',
    );
  };

  const eliminarPeriodo = async (periodo) => {
    if (!puedeEliminarNomina) return alert('No tienes permiso para eliminar nóminas.');
    const p = periodo || periodoSel;
    if (!p?.id || !supabase) return;
    if (
      !window.confirm(
        `¿Eliminar la nómina del ${p.periodo_inicio} al ${p.periodo_fin}?\n\n` +
          `Total: ${fmt(p.total)}\n\n` +
          'Se borrará del historial (útil si quedó duplicada). También se revertirán gastos de cortes, abonos de préstamos y arrastre ligados a ese cierre.\n\n' +
          'Esta acción no se puede deshacer.',
      )
    ) {
      return;
    }
    setCargando(true);
    setErr('');
    let res = await eliminarPeriodoNomina(supabase, p.id, { revertirEfectos: true });
    // Si falló la reversión de efectos, intentar borrar solo el registro del historial.
    if (!res.ok) {
      const forzoso = window.confirm(
        `No se pudieron revertir todos los efectos (${res.error || 'error'}).\n\n` +
          '¿Eliminar de todas formas solo el registro del historial?',
      );
      if (!forzoso) {
        setCargando(false);
        return;
      }
      res = await eliminarPeriodoNomina(supabase, p.id, { revertirEfectos: false });
    }
    setCargando(false);
    if (!res.ok) return alert(res.error || 'No se pudo eliminar.');
    if (periodoSel?.id === p.id) {
      setPeriodoSel(null);
      setLineasHist([]);
    }
    if (res.arrastreMap) setSaldosArrastre(res.arrastreMap);
    await cargarPeriodos();
    if (supabase) cargarMapaSaldosArrastre(supabase).then(setSaldosArrastre);
    alert(`Nómina eliminada del historial.${res.gastosRevertidos != null ? ` Gastos desmarcados: ${res.gastosRevertidos}.` : ''}`);
  };

  const imprimirHistorial = () => {
    if (!periodoSel) return;
    imprimirNomina({
      periodo_inicio: periodoSel.periodo_inicio,
      periodo_fin: periodoSel.periodo_fin,
      pagador_filtro: periodoSel.pagador_filtro,
      notas: periodoSel.notas,
      lineas: lineasHist,
      total: lineasHist.reduce((a, l) => a + (Number(l.total) || 0), 0),
    });
  };

  const quitarEmpleado = (linea) => {
    if (!window.confirm(`¿Quitar a ${linea.nombre} de esta nómina?`)) return;
    reanudarBorrador();
    const id = String(linea.usuario_id);
    setExcluidos((prev) => new Set([...prev, id]));
    setLineas((prev) => prev.filter((l) => String(l.usuario_id) !== id));
  };

  const agregarCandidatoNomina = () => {
    const cand = candidatosNomina.find((u) => String(u.id) === String(candidatoElegido));
    if (!cand) return;
    reanudarBorrador();
    const id = String(cand.id);
    setExcluidos((prev) => {
      if (!prev.has(id)) return prev;
      const n = new Set(prev);
      n.delete(id);
      return n;
    });
    setIncluidosExtra((prev) => new Set([...prev, id]));
    setCandidatoElegido('');
  };

  const quitarIncluidosManuales = () => {
    if (!incluidosExtra.size) return;
    if (!window.confirm('¿Quitar de esta nómina a los empleados agregados a mano?')) return;
    reanudarBorrador();
    const ids = new Set(incluidosExtra);
    setIncluidosExtra(new Set());
    setLineas((prev) => prev.filter((l) => !ids.has(String(l.usuario_id))));
  };

  const restaurarExcluidos = () => {
    if (!excluidos.size) return;
    if (!window.confirm('¿Volver a incluir todos los empleados quitados?')) return;
    reanudarBorrador();
    setExcluidos(new Set());
  };

  const imprimirTodosRecibos = () => {
    if (!lineas.length) return;
    imprimirTodosRecibosNomina(lineas, {
      periodo_inicio: inicio,
      periodo_fin: fin,
      notas: notasPeriodo,
    });
  };

  const renderFila = (l, i, { historial = false } = {}) => {
    const key = historial ? l.id : l.usuario_id || i;
    const autoBloqueado = !historial && !modoManual;
    const neto = netoNominaPantalla(l, historial);
    const partes = partesPagoLinea(l, neto);
    return (
      <tr key={key}>
        <td>
          <div style={{ fontWeight: 600 }}>{l.nombre}</div>
          {l.sucursal_id && (
            <span className="muted" style={{ fontSize: '0.68rem' }}>
              {etiquetaTienda(l.sucursal_id)}
            </span>
          )}
          {l.fecha_baja && (
            <span style={{ display: 'block', fontSize: '0.68rem', color: 'var(--danger)' }}>
              baja {String(l.fecha_baja).slice(0, 10)} · pago final
            </span>
          )}
          {l.es_indirecto && (
            <span className="muted" style={{ display: 'block', fontSize: '0.68rem' }}>
              indirecto
            </span>
          )}
        </td>
        <td className="muted" style={{ fontSize: '0.82rem' }}>
          {l.rol}
        </td>
        <td>
          {historial ? (
            <>
              {ETIQUETA_AREA[l.pagador_nomina] || l.pagador_nomina}
              {etiquetaPagoMixto(l, neto) && (
                <span className="muted" style={{ display: 'block', fontSize: '0.68rem' }}>
                  {etiquetaPagoMixto(l, neto)}
                </span>
              )}
            </>
          ) : (
            <>
            <select
              className="select"
              style={{ minWidth: '96px', fontSize: '0.78rem', padding: '0.2rem' }}
              value={l.pagador_nomina || 'abarrotes'}
              onChange={(e) => actualizarLinea(i, 'pagador_nomina', e.target.value)}
            >
              {PAGADORES_NOMINA.map((a) => (
                <option key={a} value={a}>
                  {ETIQUETA_AREA[a]}
                </option>
              ))}
            </select>
            {esPagoMixto(l) && (
              <div style={{ marginTop: '0.25rem' }} title="Pago por día que cubre Virtual. Se multiplica por los días trabajados y se suma al sueldo. Los gastos se restan en Pago.">
                <label className="muted" style={{ fontSize: '0.64rem', display: 'block' }}>Virtual $/día</label>
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  style={{ width: '84px' }}
                  value={l.pago_virtual ?? ''}
                  onChange={(e) => actualizarLinea(i, 'pago_virtual', e.target.value)}
                />
                <span className="muted" style={{ fontSize: '0.64rem', display: 'block' }}>
                  × {l.dias_trabajados || 0} días = {fmtPago(partes.virtual)}
                </span>
                {!(Number(l.pago_virtual) > 0) && (
                  <span style={{ fontSize: '0.64rem', display: 'block', color: '#b45309', fontWeight: 600 }}>
                    Falta Virtual $/día: todo se paga por Abarrotes
                  </span>
                )}
                <span className="muted" style={{ fontSize: '0.64rem', display: 'block' }}>
                  Se suma al sueldo. Pago {fmtPago(partes.total)}
                </span>
              </div>
            )}
            </>
          )}
        </td>
        <td>
          {historial ? (
            fmt(l.salario_dia ?? l.sueldo_tarifa)
          ) : (
            <input
              className="input"
              type="number"
              min="0"
              step="0.01"
              style={{ width: '72px' }}
              title={l.es_indirecto ? 'Pago por vale de gasolina' : 'Salario por día trabajado'}
              value={l.salario_dia ?? l.sueldo_tarifa ?? 0}
              onChange={(e) => actualizarLinea(i, 'salario_dia', e.target.value)}
            />
          )}
        </td>
        <td title={l.es_indirecto ? `Vales: ${l.vales_gasolina}` : `Jornadas cerradas: ${l.asistencias_periodo ?? 0} · Retardos (info): ${l.retardos_periodo ?? 0} · Cortes ref: ${l.cortes_periodo}`}>
          {historial ? (
            <strong>{l.dias_trabajados ?? '—'}</strong>
          ) : (
            <>
              <input
                className="input"
                type="number"
                min="0"
                step="0.5"
                inputMode="decimal"
                style={{ width: '58px' }}
                title="Acepta medios días (ej. 5.5 o 5,5)"
                value={l.dias_trabajados}
                onChange={(e) => actualizarLinea(i, 'dias_trabajados', e.target.value)}
              />
              <span className="muted" style={{ fontSize: '0.62rem', display: 'block' }}>
                {l.es_indirecto
                  ? `auto: ${l.vales_gasolina}`
                  : (l.asistencias_periodo || 0) > 0
                    ? `jornada ${l.asistencias_periodo}${l.retardos_periodo ? ` · ret ${l.retardos_periodo}` : ''}`
                    : `cortes: ${l.cortes_periodo}`}
              </span>
            </>
          )}
        </td>
        <td style={{ fontWeight: 600 }} title="Días × salario por día">
          {fmt(historial ? l.sueldo_base : sueldoBrutoLinea(l))}
        </td>
        <td>
          {historial ? (
            fmt(l.bonificacion)
          ) : (
            <input
              className="input"
              type="number"
              min="0"
              step="0.01"
              style={{ width: '72px' }}
              value={l.bonificacion}
              onChange={(e) => actualizarLinea(i, 'bonificacion', e.target.value)}
            />
          )}
        </td>
        <td style={{ color: l.deduccion_gastos > 0 ? 'var(--danger)' : undefined }} title={l.notas}>
          {historial || autoBloqueado ? (
            fmt(l.deduccion_gastos)
          ) : (
            <input
              className="input"
              type="number"
              min="0"
              step="0.01"
              style={{ width: '72px' }}
              value={l.deduccion_gastos}
              onChange={(e) => actualizarLinea(i, 'deduccion_gastos', e.target.value)}
            />
          )}
        </td>
        <td style={{ color: l.deduccion_inventario > 0 ? 'var(--danger)' : undefined }} title={l.notas}>
          {historial || autoBloqueado ? (
            <>
              {fmt(l.deduccion_inventario)}
              {(l.cuota_inventario > 0 || l.faltante_inventario_tienda > 0) && (
                <span className="muted" style={{ fontSize: '0.62rem', display: 'block' }}>
                  {etiquetaCortaCuotaInventario(l)} {fmt(l.cuota_inventario || l.deduccion_inventario)}
                  {l.faltante_inventario_tienda > 0 ? ` de ${fmt(l.faltante_inventario_tienda)}` : ''}
                </span>
              )}
            </>
          ) : (
            <>
              <input
                className="input"
                type="number"
                min="0"
                step="0.01"
                style={{ width: '72px' }}
                title={l.cuota_inventario > 0
                  ? `${etiquetaCortaCuotaInventario(l)} = ${fmt(l.cuota_inventario)}${l.faltante_inventario_tienda ? ` (neto ${fmt(l.faltante_inventario_tienda)})` : ''}`
                  : fraseReglaInventarioNomina(fin)}
                value={l.deduccion_inventario ?? 0}
                onChange={(e) => actualizarLinea(i, 'deduccion_inventario', e.target.value)}
              />
              {(l.cuota_inventario > 0 || l.faltante_inventario_tienda > 0) && (
                <span className="muted" style={{ fontSize: '0.62rem', display: 'block' }}>
                  {etiquetaCortaCuotaInventario(l)} {fmt(l.cuota_inventario || l.deduccion_inventario)}
                  {l.faltante_inventario_tienda > 0 ? ` de ${fmt(l.faltante_inventario_tienda)}` : ''}
                </span>
              )}
            </>
          )}
        </td>
        <td style={{ color: l.deduccion_prestamos > 0 ? 'var(--danger)' : undefined }} title={l.notas}>
          {historial || autoBloqueado ? (
            <>
              {fmt(l.deduccion_prestamos)}
              {(Number(l.cuota_prestamos) > 0 || Number(l.deduccion_prestamos) > 0) && (
                <span className="muted" style={{ fontSize: '0.62rem', display: 'block' }}>
                  cuota sem.
                </span>
              )}
            </>
          ) : (
            <>
              <input
                className="input"
                type="number"
                min="0"
                step="0.01"
                style={{ width: '72px' }}
                title={cobraPrestamosEnNomina
                  ? (Number(l.deduccion_prestamos) > 0
                    ? `Cuota semanal de préstamo: ${fmt(l.deduccion_prestamos)}`
                    : 'Préstamos (cuota semanal $500 o remanente)')
                  : AVISO_PRESTAMOS_COBRO_JLBB}
                value={l.deduccion_prestamos ?? 0}
                disabled={!cobraPrestamosEnNomina}
                onChange={(e) => actualizarLinea(i, 'deduccion_prestamos', e.target.value)}
              />
              {(Number(l.cuota_prestamos) > 0 || Number(l.deduccion_prestamos) > 0) && (
                <span className="muted" style={{ fontSize: '0.62rem', display: 'block' }}>
                  cuota sem.
                </span>
              )}
            </>
          )}
        </td>
        <td>
          {historial ? (
            <>
              {fmt(l.deducciones)}
              {l.notas_otros && (
                <span className="muted" style={{ fontSize: '0.62rem', display: 'block' }}>
                  Otros: {l.notas_otros}
                </span>
              )}
            </>
          ) : (
            <>
              <input
                className="input"
                type="number"
                min="0"
                step="0.01"
                style={{ width: '72px' }}
                title={l.deduccion_faltas > 0 ? `Incluye faltas gasolina: ${fmt(l.deduccion_faltas)}` : 'Otros — deducciones manuales'}
                value={l.deducciones}
                onChange={(e) => actualizarLinea(i, 'deducciones', e.target.value)}
              />
              <input
                className="input"
                type="text"
                placeholder="Concepto (otros)"
                style={{ width: '88px', marginTop: '0.2rem', fontSize: '0.72rem' }}
                value={l.notas_otros || ''}
                onChange={(e) => actualizarLinea(i, 'notas_otros', e.target.value)}
              />
            </>
          )}
          {!historial && l.deduccion_faltas > 0 && (
            <span className="muted" style={{ fontSize: '0.62rem', display: 'block' }}>
              +faltas {fmt(l.deduccion_faltas)}
            </span>
          )}
        </td>
        <td
          style={{ color: (l.deduccion_arrastre || 0) > 0 ? 'var(--brand-red)' : undefined }}
          title="Deuda de nóminas anteriores (gastos mayores al sueldo)"
        >
          {(l.deduccion_arrastre || 0) > 0 ? fmt(l.deduccion_arrastre) : historial ? '—' : '—'}
        </td>
        <td
          style={{
            fontWeight: 800,
            whiteSpace: 'nowrap',
            color: neto < 0 ? 'var(--brand-red)' : 'var(--brand-blue)',
          }}
        >
          {fmtPago(neto)}
          {!historial && (l.saldo_pendiente || 0) > 0 && (
            <span className="muted" style={{ fontSize: '0.62rem', display: 'block' }}>
              → próx. {fmt(l.saldo_pendiente)}
            </span>
          )}
        </td>
        <td>
          <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ padding: '0.2rem 0.45rem', fontSize: '0.72rem' }}
              onClick={() => imprimirReciboEmpleado(l, historial ? periodoSel : {})}
              title="Imprimir recibo individual"
            >
              Recibo
            </button>
            {!historial && (
              <button
                type="button"
                className="btn btn-ghost"
                style={{ padding: '0.2rem 0.45rem', fontSize: '0.72rem', color: 'var(--brand-red)' }}
                onClick={() => quitarEmpleado(l)}
                title="Quitar de esta nómina"
              >
                Quitar
              </button>
            )}
          </div>
        </td>
      </tr>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {(aviso || avisoBorrador) && (
        <div className="card" style={{ borderLeft: '4px solid var(--brand-gold)', background: 'rgba(225,153,41,0.08)' }}>
          <strong>Configuración pendiente</strong>
          {aviso && <p style={{ margin: '0.35rem 0 0', fontSize: '0.9rem' }}>{aviso || AVISO_FALTA_NOMINA}</p>}
          {avisoBorrador && <p style={{ margin: '0.35rem 0 0', fontSize: '0.9rem' }}>{avisoBorrador}</p>}
        </div>
      )}

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
          <div>
            <h3 style={{ margin: 0, color: 'var(--brand-blue)' }}>Nómina semanal</h3>
            <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.85rem', maxWidth: '52rem' }}>
              Consolidada de <strong>todas las sucursales</strong>. Semana sábado–viernes (calendario local).
              Días = jornadas cerradas del checador (ENTRADA+SALIDA), igual que el resumen.
              <strong> Pago = (días × $/día) + bono − consumos − inventario{cobraPrestamosEnNomina ? ' − préstamos' : ''} − otros − arrastre.</strong>
              {' '}En Abarrotes y Virtual, Virtual también es un pago por día: se suma (días × Virtual/día). El sueldo sigue siendo solo días × $/día.
              {modoManual
                ? ' Modo Manual: edita a mano; «Recalcular» conserva ajustes (si inventario está en $0, trae la cuota automática).'
                : ` Modo Automático: días = jornadas del checador; ${fraseReglaInventarioNomina(fin)}${cobraPrestamosEnNomina ? '; préstamos = cuota semanal ($500 o remanente)' : '. Los préstamos ya no se descuentan (cobro JLBB)'}. Recalcular refresca esas deducciones.`}
            </p>
            {!cobraPrestamosEnNomina && (
              <p className="muted" style={{ margin: '0.4rem 0 0', fontSize: '0.82rem', maxWidth: '52rem' }}>
                {AVISO_PRESTAMOS_COBRO_JLBB}
              </p>
            )}
            {borradorNominaTieneCalculo({ inicio, fin, lineas }) && (
              <p
                style={{
                  margin: '0.5rem 0 0',
                  fontSize: '0.82rem',
                  padding: '0.4rem 0.6rem',
                  borderRadius: 8,
                  background: 'rgba(225,153,41,0.12)',
                  color: 'var(--brand-blue-dark)',
                }}
              >
                Borrador en cálculo del {inicio} al {fin}. Los administradores lo ven mientras no se cierre la nómina
                {borradorInfo?.updatedBy ? ` · última edición: ${borradorInfo.updatedBy}` : ''}.
              </p>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.45rem' }}>
            <div
              style={{
                padding: '0.4rem 0.65rem',
                borderRadius: 8,
                background: 'rgba(26,82,118,0.08)',
                fontSize: '0.78rem',
                fontWeight: 700,
                color: 'var(--brand-blue)',
              }}
            >
              Todas las sucursales
            </div>
            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className={!modoManual ? 'btn btn-primary' : 'btn btn-ghost'}
                style={{ padding: '0.4rem 0.75rem', fontSize: '0.85rem' }}
                onClick={() => cambiarModoNomina('automatico')}
              >
                Automático
              </button>
              <button
                type="button"
                className={modoManual ? 'btn btn-primary' : 'btn btn-ghost'}
                style={{ padding: '0.4rem 0.75rem', fontSize: '0.85rem' }}
                onClick={() => cambiarModoNomina('manual')}
              >
                Manual
              </button>
            </div>
          </div>
        </div>

        <div className="grid-2" style={{ marginBottom: '0.75rem' }}>
          <FiltroRangoCalendario
            desde={inicio}
            hasta={fin}
            onDesdeChange={(v) => {
              reanudarBorrador();
              setInicio(v);
            }}
            onHastaChange={(v) => {
              reanudarBorrador();
              setFin(v);
            }}
            labelDesde="Inicio (sábado)"
            labelHasta="Fin (viernes)"
          />
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.85rem' }}>
            Pagador
            <select
              className="select"
              value={pagadorFiltro}
              onChange={(e) => {
                reanudarBorrador();
                setPagadorFiltro(e.target.value);
              }}
            >
              <option value="">Todos</option>
              {PAGADORES_NOMINA.map((a) => (
                <option key={a} value={a}>
                  {ETIQUETA_AREA[a]}
                </option>
              ))}
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.85rem' }}>
            Empleados
            <select
              className="select"
              value={tipoFiltro}
              onChange={(e) => {
                reanudarBorrador();
                setTipoFiltro(e.target.value);
              }}
            >
              {TIPOS_FILTRO_NOMINA.map((t) => (
                <option key={t.id || 'todos'} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button type="button" className="btn btn-ghost" onClick={usarSemanaActual}>
              Semana actual ({etiquetaSemanaNomina(semanaCalendario.inicio, semanaCalendario.fin)})
              {!enSemanaCalendario ? ' · sync' : ''}
            </button>
          </div>
          <textarea
            className="input"
            placeholder="Notas del periodo (opcional)"
            style={{ gridColumn: '1 / -1', minHeight: '56px' }}
            value={notasPeriodo}
            onChange={(e) => {
              reanudarBorrador();
              setNotasPeriodo(e.target.value);
            }}
          />
        </div>

        {err && <p style={{ color: 'var(--danger)', fontSize: '0.85rem' }}>{err}</p>}

        <div className="table-wrap table-wrap-sticky-head">
          <table className="data" style={{ fontSize: '0.82rem' }}>
            <thead>
              <tr>
                {COLS.map((c) => (
                  <th
                    key={c || 'act'}
                    title={c === 'Inventario' ? tituloColumnaInventarioNomina(fin) : undefined}
                  >
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lineas.map((l, i) => renderFila(l, i))}
              {lineas.length === 0 && (
                <tr>
                  <td colSpan={COLS.length} className="muted">
                    {cargando ? 'Cargando…' : 'Sin empleados para este filtro.'}
                  </td>
                </tr>
              )}
            </tbody>
            {lineas.length > 0 && (
              <PieTotalesNomina desglose={desgloseCuentas} total={totalGeneral} />
            )}
          </table>
        </div>
        <TextoSumaCuentas desglose={desgloseCuentas} />

        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-primary" disabled={cargando || lineas.length === 0} onClick={guardar}>
            Cerrar nómina
          </button>
          {puedeEditarUltimaNomina && (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={cargando}
              onClick={() => editarPeriodoCerrado(ultimoPeriodo)}
              title={`Editar ${ultimoPeriodo.periodo_inicio} — ${ultimoPeriodo.periodo_fin}`}
            >
              Editar última nómina
            </button>
          )}
          <button type="button" className="btn btn-ghost" disabled={lineas.length === 0} onClick={imprimir}>
            Imprimir nómina
          </button>
          <button type="button" className="btn btn-ghost" disabled={lineas.length === 0} onClick={imprimirTodosRecibos}>
            Recibos por empleado
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={cargando}
            onClick={() => {
              reanudarBorrador();
              if (modoManual) {
                void cargarEmpleadosYGastos({ fusionar: true });
                return;
              }
              // Automático: liberar inventario/préstamos/días para traer cuotas frescas.
              void cargarEmpleadosYGastos({
                fusionar: true,
                lineasBase: lineas.map((l) => ({
                  ...l,
                  dias_manual: false,
                  inventario_manual: false,
                  prestamos_manual: false,
                })),
              });
            }}
          >
            {modoManual ? 'Recalcular (conservar manual)' : 'Recalcular deducciones'}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={cargando}
            onClick={() => {
              if (
                !confirm(
                  '¿Recargar todo desde cero?\n\n' +
                    'Se cargarán del sábado al viernes:\n' +
                    '• Jornadas cerradas del checador (ENTRADA + SALIDA)\n' +
                    '• Consumos, recargas, anticipos y faltantes (directos e indirectos)\n' +
                    `• ${fraseReglaInventarioNomina(fin)}\n` +
                    (cobraPrestamosEnNomina
                      ? '• Préstamos (cuota semanal)\n\n'
                      : '• Préstamos: ya no se descuentan (cobro JLBB)\n\n') +
                    'Los salarios por día guardados se conservan; bonos y “otros” del borrador se pierden.',
                )
              ) {
                return;
              }
              reanudarBorrador();
              void cargarEmpleadosYGastos({ fusionar: false });
            }}
          >
            Recargar todo
          </button>
          {excluidos.size > 0 && (
            <button type="button" className="btn btn-ghost" onClick={restaurarExcluidos}>
              Restaurar quitados ({excluidos.size})
            </button>
          )}
          {esAdmin && (candidatosNomina.length > 0 || incluidosExtra.size > 0) && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
              <select
                className="select"
                value={candidatoElegido}
                onChange={(e) => setCandidatoElegido(e.target.value)}
                title="Personas que no salen en la nómina (inactivas, Cubre Turno, bajas de otras semanas)"
              >
                <option value="">Agregar a la nómina…</option>
                {candidatosNomina.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nombre}
                    {u.activo === false ? ' (inactivo)' : ''}
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn-ghost" disabled={!candidatoElegido} onClick={agregarCandidatoNomina}>
                Agregar
              </button>
              {incluidosExtra.size > 0 && (
                <button type="button" className="btn btn-ghost" onClick={quitarIncluidosManuales}>
                  Quitar agregados ({incluidosExtra.size})
                </button>
              )}
            </span>
          )}
        </div>
      </div>

      {esAdmin && (
        <PanelAsistenciaGasolina supabase={supabase} sucursal={sucursal} user={user} desde={inicio} hasta={fin} />
      )}

      <div className="card">
        <h3 style={{ margin: '0 0 0.75rem', color: 'var(--brand-blue)' }}>Historial</h3>
        <p className="muted" style={{ fontSize: '0.8rem', margin: '0 0 0.65rem' }}>
          Usa <strong>Editar</strong> en la última nómina si hay que corregir cifras. Usa <strong>Eliminar</strong> si
          cerraste una nómina duplicada o incorrecta.
        </p>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Periodo</th>
                <th>Pagador</th>
                <th>Total</th>
                <th>Registrado</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {periodos.length === 0 ? (
                <tr>
                  <td colSpan={5} className="muted">
                    Aún no hay nóminas cerradas en el historial.
                  </td>
                </tr>
              ) : (
                periodos.map((p) => (
                  <tr key={p.id}>
                    <td>
                      {p.periodo_inicio} — {p.periodo_fin}
                    </td>
                    <td>{p.pagador_filtro ? ETIQUETA_AREA[p.pagador_filtro] || p.pagador_filtro : 'Todos'}</td>
                    <td>{fmt(p.total)}</td>
                    <td className="muted">{p.created_at ? new Date(p.created_at).toLocaleString() : '—'}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        <button type="button" className="btn btn-ghost" style={{ padding: '0.25rem 0.5rem' }} onClick={() => verPeriodo(p)}>
                          Ver
                        </button>
                        {puedeEliminarNomina && esPeriodoNominaMasReciente(periodos, p.id) && (
                          <button
                            type="button"
                            className="btn btn-ghost"
                            style={{ padding: '0.25rem 0.5rem', color: 'var(--brand-gold-dark)' }}
                            disabled={cargando}
                            onClick={() => editarPeriodoCerrado(p)}
                            title="Carga esta nómina en la tabla para corregirla"
                          >
                            Editar
                          </button>
                        )}
                        {puedeEliminarNomina && (
                          <button
                            type="button"
                            className="btn btn-danger"
                            style={{ padding: '0.25rem 0.5rem', fontSize: '0.8rem' }}
                            disabled={cargando}
                            onClick={() => eliminarPeriodo(p)}
                            title="Eliminar esta nómina del historial"
                          >
                            Eliminar
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {periodoSel && (
          <div style={{ marginTop: '1rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <h4 style={{ margin: 0 }}>
                Detalle: {periodoSel.periodo_inicio} — {periodoSel.periodo_fin}
              </h4>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-ghost" onClick={imprimirHistorial}>
                  Imprimir nómina
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() =>
                    imprimirTodosRecibosNomina(lineasHist, {
                      periodo_inicio: periodoSel.periodo_inicio,
                      periodo_fin: periodoSel.periodo_fin,
                      notas: periodoSel.notas,
                    })
                  }
                >
                  Recibos por empleado
                </button>
                {puedeEliminarNomina && esPeriodoNominaMasReciente(periodos, periodoSel.id) && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ color: 'var(--brand-gold-dark)' }}
                    disabled={cargando}
                    onClick={() => editarPeriodoCerrado(periodoSel)}
                    title="Solo la nómina más reciente. Revierte gastos y préstamos aplicados."
                  >
                    Editar esta nómina
                  </button>
                )}
                {puedeEliminarNomina && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    disabled={cargando}
                    onClick={() => eliminarPeriodo(periodoSel)}
                    title="Borra esta nómina del historial (p. ej. si quedó duplicada)."
                  >
                    Eliminar del historial
                  </button>
                )}
              </div>
            </div>
            <div className="table-wrap table-wrap-sticky-head" style={{ marginTop: '0.5rem' }}>
              <table className="data" style={{ fontSize: '0.82rem' }}>
                <thead>
                  <tr>
                    {COLS.map((c) => (
                      <th
                        key={c || 'act'}
                        title={c === 'Inventario' ? tituloColumnaInventarioNomina(periodoSel.periodo_fin) : undefined}
                      >
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>{lineasHist.map((l, i) => renderFila(l, i, { historial: true }))}</tbody>
                {lineasHist.length > 0 && (
                  <PieTotalesNomina desglose={desgloseHist} total={repartoHist.total} />
                )}
              </table>
            </div>
            <TextoSumaCuentas desglose={desgloseHist} />
          </div>
        )}
      </div>
    </div>
  );
}
