import assert from 'node:assert/strict'
import {
  BONOS_CONFIG_DEFAULT,
  DIAS_VENTANA_EVALUACION_BONO,
  DIAS_VENTANA_INVENTARIO_BONO,
  bonoBasePorMonto,
  rangoBonoPorMonto,
  bonoFinal,
  calcularPctBonoPorPenalizaciones,
  calcularPagosBonoPorEmpleado,
  alertasVisiblesBono,
  resumenRepartoBono,
  textoLineaEmpleadoBono,
  resolverOrigenBonoCorte,
  ventaAcumuladaBonoVirtual,
  normalizarBonosConfig,
} from './bonosConfig.js'
import { DIAS_BLOQUEO_BONO_POR_FALTA } from './resumenDiasAsistencia.js'
import { rangoVentanaInventarioBono } from './bonosData.js'

{
  const cfg = normalizarBonosConfig(BONOS_CONFIG_DEFAULT)
  assert.equal(cfg.modoCalculo, 'penalizaciones')
  assert.equal(cfg.reglas.mermaMaxPct.maxPct, 6)
  assert.equal(cfg.reglas.evaluacionMinPct.minPct, 70)
  assert.equal(cfg.reglas.checklistDiario.diasPenalizaSiHasta, 4)
  assert.equal(cfg.reglas.checklistDiario.penalizacionPct, 20)
  assert.equal(cfg.reglas.evaluacionMinPct.penalizacionPct, 20)
  assert.equal(cfg.reglas.mermaMaxPct.penalizacionPct, 20)
  assert.equal(cfg.reglas.faltanteCero.penalizacionPct, 20)
  assert.equal(cfg.reglas.retardos.penalizacionPct, 20)
  assert.equal(cfg.reglas.faltanteCero.esRequisito, true)
  assert.equal(cfg.reglas.evaluacionMinPct.ventanaDias, DIAS_VENTANA_EVALUACION_BONO)
  assert.equal(cfg.reglas.mermaMaxPct.ventanaDias, DIAS_VENTANA_INVENTARIO_BONO)
  assert.equal(DIAS_VENTANA_EVALUACION_BONO, 15)
  assert.equal(DIAS_VENTANA_INVENTARIO_BONO, 8)
  assert.equal(DIAS_BLOQUEO_BONO_POR_FALTA, 7)
  assert.equal(cfg.reglas.retardos.toleranciaMinutos, 15)
  assert.equal(cfg.reglas.retardos.maxRetardos, 3)
  assert.equal(cfg.reglas.retardos.activo, true)
}

{
  // Todo OK → 100% del tabulador
  const r = calcularPctBonoPorPenalizaciones({
    faltanteOk: true,
    checklistDias: 6,
    evaluacionPct: 85,
    mermaPct: 2,
  })
  assert.equal(r.pct, 100)
  assert.equal(r.bloqueadoPorFaltante, false)
  assert.equal(r.penalizacionTotal, 0)
  assert.equal(r.fallosLineamiento, 0)
}

{
  // Con los 4 encendidos, el faltante de efectivo quita solo su 25% (no apaga el bono)
  const r = calcularPctBonoPorPenalizaciones({
    faltanteOk: false,
    checklistDias: 6,
    evaluacionPct: 90,
    mermaPct: 1,
  })
  assert.equal(r.pct, 80)
  assert.equal(r.bloqueadoPorFaltante, false)
  assert.equal(r.pesoFactor, 20)
  assert.equal(r.fallosLineamiento, 1)
}

{
  // Si se desactiva requisito duro → −25% como lineamiento
  const cfg = normalizarBonosConfig({
    ...BONOS_CONFIG_DEFAULT,
    reglas: {
      ...BONOS_CONFIG_DEFAULT.reglas,
      faltanteCero: { ...BONOS_CONFIG_DEFAULT.reglas.faltanteCero, esRequisito: false },
    },
  })
  const r = calcularPctBonoPorPenalizaciones({
    faltanteOk: false,
    checklistDias: 6,
    evaluacionPct: 90,
    mermaPct: 1,
  }, cfg)
  assert.equal(r.pct, 80)
  assert.equal(r.bloqueadoPorFaltante, false)
}

{
  // Check list < 4 días → −20% (5 factores); 4–6 OK
  const r = calcularPctBonoPorPenalizaciones({
    faltanteOk: true,
    checklistDias: 3,
    evaluacionPct: 80,
    mermaPct: 3,
  })
  assert.equal(r.pct, 80)
  assert.equal(r.penalizacionTotal, 20)
}

{
  // 4 días checklist: no penaliza (mínimo 4)
  const r = calcularPctBonoPorPenalizaciones({
    faltanteOk: true,
    checklistDias: 4,
    evaluacionPct: 80,
    mermaPct: 3,
  })
  assert.equal(r.pct, 100)
}

{
  // Evaluación < 70 → −25%
  const r = calcularPctBonoPorPenalizaciones({
    faltanteOk: true,
    checklistDias: 6,
    evaluacionPct: 65,
    mermaPct: 2,
  })
  assert.equal(r.pct, 80)
}

{
  // Inventario merma > 6% → −20%
  const r = calcularPctBonoPorPenalizaciones({
    faltanteOk: true,
    checklistDias: 6,
    evaluacionPct: 80,
    mermaPct: 6.1,
  })
  assert.equal(r.pct, 80)
  assert.equal(r.penalizacionTotal, 20)
}

{
  // 2 fallos de tienda → 60%; 3 → 40%; los 4 de tienda → 20% (queda el factor de retardos)
  const soft = normalizarBonosConfig({
    ...BONOS_CONFIG_DEFAULT,
    reglas: {
      ...BONOS_CONFIG_DEFAULT.reglas,
      faltanteCero: { ...BONOS_CONFIG_DEFAULT.reglas.faltanteCero, esRequisito: false },
    },
  })
  assert.equal(calcularPctBonoPorPenalizaciones({
    faltanteOk: false,
    checklistDias: 3,
    evaluacionPct: 80,
    mermaPct: 2,
  }, soft).pct, 60)
  assert.equal(calcularPctBonoPorPenalizaciones({
    faltanteOk: false,
    checklistDias: 3,
    evaluacionPct: 60,
    mermaPct: 2,
  }, soft).pct, 40)
  assert.equal(calcularPctBonoPorPenalizaciones({
    faltanteOk: false,
    checklistDias: 3,
    evaluacionPct: 60,
    mermaPct: 7,
  }, soft).pct, 20)
}

{
  // Bono final con tabulador (1 fallo checklist → 80% con 5 factores)
  const base = bonoBasePorMonto(8500) // rango 7001–10000 → 300
  assert.equal(base, 300)
  const pct = calcularPctBonoPorPenalizaciones({
    faltanteOk: true,
    checklistDias: 3,
    evaluacionPct: 80,
    mermaPct: 2,
  }).pct
  assert.equal(pct, 80)
  assert.equal(bonoFinal(base, pct), 240)
}

{
  // Recolección $6,900 → tabulador $200. Diurno y nocturno cobran el total cada uno.
  // Al 100% → $200 c/u. Al 75% → $150 c/u.
  const base = bonoBasePorMonto(6900)
  assert.equal(base, 200)
  const pagos100 = calcularPagosBonoPorEmpleado({
    base,
    pctTienda: 100,
    plantilla: [
      { id: 1, nombre: 'Ana TD' },
      { id: 2, nombre: 'Luis TN' },
    ],
  })
  assert.equal(pagos100.every((p) => p.pago === 200), true)

  const pagos75 = calcularPagosBonoPorEmpleado({
    base,
    pctTienda: 75,
    plantilla: [
      { id: 1, nombre: 'Ana TD' },
      { id: 2, nombre: 'Luis TN' },
    ],
  })
  assert.equal(pagos75.every((p) => p.pago === 150), true)
}

{
  // Venta $4,453 → rango 4001–7000 = $200. Al 100% cada turno cobra $200. Al 20% cobra $40.
  const base = bonoBasePorMonto(4453)
  assert.equal(base, 200)
  const completo = calcularPagosBonoPorEmpleado({
    base,
    td: 200,
    tn: 200,
    pctTienda: 100,
    plantilla: [
      { id: 1, nombre: 'Manuel', turno_id: 'diurno' },
      { id: 2, nombre: 'Mayra', turno_id: 'nocturno' },
    ],
  })
  assert.equal(completo.find((p) => p.nombre === 'Manuel').pago, 200)
  assert.equal(completo.find((p) => p.nombre === 'Mayra').pago, 200)
  const soloUnFactor = calcularPagosBonoPorEmpleado({
    base,
    td: 200,
    tn: 200,
    pctTienda: 20,
    plantilla: [
      { id: 1, nombre: 'Manuel', turno_id: 'diurno' },
      { id: 2, nombre: 'Mayra', turno_id: 'nocturno' },
    ],
  })
  assert.equal(soloUnFactor.every((p) => p.pago === 40), true)
}

{
  // La semana apenas empieza: si el checklist de los días ya transcurridos está hecho, no resta.
  const semanaCorta = calcularPctBonoPorPenalizaciones({
    faltanteOk: true,
    checklistDias: 2,
    checklistOk: true,
    evaluacionPct: 80,
    mermaPct: 2,
  })
  assert.equal(semanaCorta.pct, 100)
}

{
  // Venta $3,846 → rango $100. TD y TN cobran esa columna, no se parte entre los dos turnos.
  const rango = rangoBonoPorMonto(3846)
  assert.equal(rango.bono, 100)
  assert.equal(rango.td, 100)
  assert.equal(rango.tn, 100)
  const pagos = calcularPagosBonoPorEmpleado({
    base: rango.bono,
    td: rango.td,
    tn: rango.tn,
    pctTienda: 100,
    plantilla: [
      { id: 1, nombre: 'Ana', turno_id: 'diurno' },
      { id: 2, nombre: 'Luis', turno_id: 'nocturno' },
    ],
  })
  assert.equal(pagos.find((p) => p.nombre === 'Ana').turno, 'TD')
  assert.equal(pagos.find((p) => p.nombre === 'Ana').pago, 100)
  assert.equal(pagos.find((p) => p.nombre === 'Luis').turno, 'TN')
  assert.equal(pagos.find((p) => p.nombre === 'Luis').pago, 100)

  const mismoTurno = calcularPagosBonoPorEmpleado({
    base: 100,
    td: 100,
    tn: 100,
    pctTienda: 100,
    plantilla: [
      { id: 1, nombre: 'Ana', turno_id: 'diurno' },
      { id: 2, nombre: 'Luis', turno_id: 'diurno' },
    ],
  })
  assert.equal(mismoTurno.every((p) => p.pago === 50), true)
}

{
  // Ecuación por empleado: falta → 0%; sin falta → pct tienda
  const pagos = calcularPagosBonoPorEmpleado({
    base: 300,
    pctTienda: 75,
    plantilla: [
      { id: 1, nombre: 'Ana' },
      { id: 2, nombre: 'Luis' },
    ],
    bloqueosFalta: [{ clave: 'id:2', nombre: 'Luis' }],
  })
  assert.equal(pagos.length, 2)
  assert.equal(pagos[0].nombre, 'Ana')
  assert.equal(pagos[0].pct, 75)
  assert.equal(pagos[0].pago, 225)
  assert.match(pagos[0].ecuacion, /Ana · \$300 × 75% = \$225/)
  assert.equal(pagos[1].nombre, 'Luis')
  assert.equal(pagos[1].conFalta, true)
  assert.equal(pagos[1].pct, 0)
  assert.equal(pagos[1].pago, 0)
  assert.match(pagos[1].ecuacion, /0% \(falta, 7 días sin bono\)/)
}

// El porcentaje del factor se edita. 25 y 60 eran castigos viejos y vuelven a 20.
{
  const cfg = normalizarBonosConfig({
    activo: true,
    reglas: {
      faltanteCero: { activo: true },
      mermaMaxPct: { activo: true, maxPct: 6, penalizacionPct: 60 },
      evaluacionMinPct: { activo: true, minPct: 70, penalizacionPct: 20 },
      checklistDiario: { activo: true, penalizacionPct: 30 },
    },
  })
  assert.equal(cfg.reglas.mermaMaxPct.penalizacionPct, 20)
  assert.equal(cfg.reglas.evaluacionMinPct.penalizacionPct, 20)
  assert.equal(cfg.reglas.checklistDiario.penalizacionPct, 30)
  assert.equal(cfg.reglas.faltanteCero.penalizacionPct, 20)
  assert.equal(cfg.reglas.retardos.penalizacionPct, 20)
  assert.equal(cfg.modoCalculo, 'penalizaciones')
  assert.equal(cfg.reglas.faltanteCero.esRequisito, true)
  assert.equal(cfg.reglas.evaluacionMinPct.ventanaDias, 15)
  assert.equal(cfg.reglas.mermaMaxPct.ventanaDias, 8)
}

{
  // Ventana inventario: 3B5 = lunes → 8 días desde ese lunes
  const rango = rangoVentanaInventarioBono('3B5', {
    ventanaDias: 8,
    fecha: new Date('2026-09-16T18:00:00-07:00'), // miércoles
  })
  assert.equal(rango.fuente, 'calendario_tienda')
  assert.equal(rango.diaSemana, 1) // lunes
  assert.equal(rango.desde, '2026-09-14')
  assert.equal(rango.hasta, '2026-09-21')
}

{
  // Un solo factor encendido vale el 100% del tabulador. Si falla, no suma.
  const soloCheck = normalizarBonosConfig({
    ...BONOS_CONFIG_DEFAULT,
    reglas: {
      faltanteCero: { ...BONOS_CONFIG_DEFAULT.reglas.faltanteCero, activo: false },
      checklistDiario: { ...BONOS_CONFIG_DEFAULT.reglas.checklistDiario, activo: true },
      evaluacionMinPct: { ...BONOS_CONFIG_DEFAULT.reglas.evaluacionMinPct, activo: false },
      mermaMaxPct: { ...BONOS_CONFIG_DEFAULT.reglas.mermaMaxPct, activo: false },
      retardos: { ...BONOS_CONFIG_DEFAULT.reglas.retardos, activo: false },
    },
  })
  assert.equal(calcularPctBonoPorPenalizaciones({
    faltanteOk: false,
    checklistDias: 6,
    evaluacionPct: 10,
    mermaPct: 20,
  }, soloCheck).pct, 100)
  assert.equal(calcularPctBonoPorPenalizaciones({
    faltanteOk: true,
    checklistDias: 1,
    evaluacionPct: 90,
    mermaPct: 1,
  }, soloCheck).pct, 0)

  // Dos encendidos: cada uno vale 50%. Fallar uno deja el 50%.
  const dos = normalizarBonosConfig({
    ...BONOS_CONFIG_DEFAULT,
    reglas: {
      faltanteCero: { ...BONOS_CONFIG_DEFAULT.reglas.faltanteCero, activo: true },
      checklistDiario: { ...BONOS_CONFIG_DEFAULT.reglas.checklistDiario, activo: true },
      evaluacionMinPct: { ...BONOS_CONFIG_DEFAULT.reglas.evaluacionMinPct, activo: false },
      mermaMaxPct: { ...BONOS_CONFIG_DEFAULT.reglas.mermaMaxPct, activo: false },
      retardos: { ...BONOS_CONFIG_DEFAULT.reglas.retardos, activo: false },
    },
  })
  const mitad = calcularPctBonoPorPenalizaciones({
    faltanteOk: false,
    checklistDias: 6,
    evaluacionPct: 0,
    mermaPct: 99,
  }, dos)
  assert.equal(mitad.pesoFactor, 50)
  assert.equal(mitad.pct, 50)
  assert.equal(mitad.factoresActivos, 2)

  // Tres encendidos: fallar uno deja las dos partes que sí se cumplen.
  const tres = normalizarBonosConfig({
    ...BONOS_CONFIG_DEFAULT,
    reglas: {
      faltanteCero: { ...BONOS_CONFIG_DEFAULT.reglas.faltanteCero, activo: true },
      checklistDiario: { ...BONOS_CONFIG_DEFAULT.reglas.checklistDiario, activo: true },
      evaluacionMinPct: { ...BONOS_CONFIG_DEFAULT.reglas.evaluacionMinPct, activo: true },
      mermaMaxPct: { ...BONOS_CONFIG_DEFAULT.reglas.mermaMaxPct, activo: false },
      retardos: { ...BONOS_CONFIG_DEFAULT.reglas.retardos, activo: false },
    },
  })
  const tercio = calcularPctBonoPorPenalizaciones({
    faltanteOk: false,
    checklistDias: 6,
    evaluacionPct: 90,
    mermaPct: 99,
  }, tres)
  assert.equal(tercio.factoresActivos, 3)
  assert.equal(tercio.pesoFactor, 33.33)
  assert.equal(tercio.pct, 66.67)

  // Ninguno encendido: tabulador al 100%, sin factores que restar.
  const ninguno = normalizarBonosConfig({
    ...BONOS_CONFIG_DEFAULT,
    reglas: {
      faltanteCero: { activo: false },
      checklistDiario: { activo: false },
      evaluacionMinPct: { activo: false },
      mermaMaxPct: { activo: false },
      retardos: { activo: false },
    },
  })
  const libre = calcularPctBonoPorPenalizaciones({
    faltanteOk: false,
    checklistDias: 0,
    evaluacionPct: null,
    mermaPct: 99,
  }, ninguno)
  assert.equal(libre.pct, 100)
  assert.equal(libre.factoresActivos, 0)

  // El porcentaje guardado no parte el tabulador: los encendidos se reparten el 100%.
  const editados = normalizarBonosConfig({
    ...BONOS_CONFIG_DEFAULT,
    reglas: {
      faltanteCero: { activo: true, penalizacionPct: 40 },
      checklistDiario: { activo: true, penalizacionPct: 30 },
      evaluacionMinPct: { activo: true, penalizacionPct: 30 },
      mermaMaxPct: { activo: false, penalizacionPct: 20 },
      retardos: { activo: false, penalizacionPct: 20 },
    },
  })
  const suma = calcularPctBonoPorPenalizaciones({
    faltanteOk: true,
    checklistDias: 6,
    evaluacionPct: 90,
    mermaPct: 1,
  }, editados)
  assert.equal(suma.pct, 100)
  const fallaUno = calcularPctBonoPorPenalizaciones({
    faltanteOk: false,
    checklistDias: 6,
    evaluacionPct: 90,
    mermaPct: 1,
  }, editados)
  assert.equal(fallaUno.pct, 66.67)
}

{
  // 3 retardos quitan solo el 20% de la parte de quien llegó tarde.
  const pagos = calcularPagosBonoPorEmpleado({
    base: 200,
    pctTienda: 100,
    pesoRetardo: 20,
    umbralRetardos: 3,
    plantilla: [
      { id: 1, nombre: 'Ana' },
      { id: 2, nombre: 'Luis' },
    ],
    retardosPorClave: { 'id:1': 2, 'id:2': 3 },
  })
  const ana = pagos.find((p) => p.nombre === 'Ana')
  const luis = pagos.find((p) => p.nombre === 'Luis')
  assert.equal(ana.pct, 100)
  assert.equal(ana.pago, 200)
  assert.equal(ana.pierdeRetardo, false)
  assert.equal(luis.pct, 80)
  assert.equal(luis.pago, 160)
  assert.equal(luis.pierdeRetardo, true)
  assert.match(luis.ecuacion, /3 retardos/)
}

{
  // El tabulador es de cada empleado. Quien no tiene falta cobra los $400. Quien faltó cobra $0.
  const pagos = calcularPagosBonoPorEmpleado({
    base: 400,
    pctTienda: 100,
    plantilla: [
      { id: 1, nombre: 'Ana' },
      { id: 2, nombre: 'Luis' },
    ],
    bloqueosFalta: [{ clave: 'id:2' }],
  })
  const ana = pagos.find((p) => p.nombre === 'Ana')
  const luis = pagos.find((p) => p.nombre === 'Luis')
  const reparto = resumenRepartoBono(pagos)
  assert.equal(ana.pago, 400)
  assert.equal(ana.base, 400)
  assert.equal(ana.tabulador, 400)
  assert.equal(luis.pago, 0)
  assert.equal(luis.conFalta, true)
  assert.match(luis.ecuacion, /7 días sin bono/)
  assert.equal(reparto.partes, 2)
  assert.equal(reparto.parte, 400)
  assert.equal(reparto.totalTabulador, 400)
  assert.equal(reparto.totalAPagar, 400)
  assert.equal(reparto.cobran, 1)
  assert.equal(reparto.sinCobro, 1)

  // Recolección $5,000 → tabulador $200. Quien no faltó cobra los $200.
  const base = bonoBasePorMonto(5000)
  assert.equal(base, 200)
  const mitad = calcularPagosBonoPorEmpleado({
    base,
    pctTienda: 100,
    plantilla: [
      { id: 1, nombre: 'Ana' },
      { id: 2, nombre: 'Luis' },
    ],
    bloqueosFalta: [{ clave: 'id:2' }],
  })
  assert.equal(mitad.find((p) => p.nombre === 'Ana').pago, 200)
  assert.equal(resumenRepartoBono(mitad).totalAPagar, 200)
}

{
  // Tope $10,000 e inicial $4,676: la venta ya acumulada es $5,324, sin moneda final.
  const abierto = resolverOrigenBonoCorte({
    recoleccion: 0,
    tope: 10000,
    monedaInicial: 4676,
    monedaFinal: 0,
    monedaFinalEditada: false,
  })
  assert.equal(abierto.origen, 'acumulado')
  assert.equal(abierto.monto, 5324)
  assert.equal(bonoBasePorMonto(abierto.monto), 200)
  const pagos = calcularPagosBonoPorEmpleado({
    base: bonoBasePorMonto(abierto.monto),
    pctTienda: 100,
    plantilla: [
      { id: 1, nombre: 'Manuel' },
      { id: 2, nombre: 'Mayra' },
    ],
  })
  assert.equal(pagos.every((p) => p.pago === 200), true)

  // Si la venta del turno sube (moneda final más baja), el acumulado sube en el momento.
  assert.equal(ventaAcumuladaBonoVirtual({
    tope: 10000,
    monedaInicial: 4676,
    monedaFinal: 4000,
    monedaFinalEditada: true,
  }), 6000)

  // Tope $10,000 e inicial $9,622: la venta es $378, no el tope.
  // Aunque la moneda final quede en 0 marcada como editada, no es un conteo.
  const delValle = resolverOrigenBonoCorte({
    recoleccion: 0,
    tope: 10000,
    monedaInicial: 9622,
    monedaFinal: 0,
    monedaFinalEditada: true,
  })
  assert.equal(delValle.monto, 378)
  assert.equal(bonoBasePorMonto(delValle.monto), 0)
  assert.equal(bonoBasePorMonto(10000), 300)
  const pagosDelValle = calcularPagosBonoPorEmpleado({
    base: bonoBasePorMonto(delValle.monto),
    pctTienda: 100,
    plantilla: [
      { id: 1, nombre: 'Frania' },
      { id: 2, nombre: 'Leyver' },
    ],
  })
  assert.equal(pagosDelValle.every((p) => p.pago === 0), true)

  // Al cerrar, la moneda final pasa a ser la inicial del siguiente corte y el bono sigue.
  const siguiente = resolverOrigenBonoCorte({
    tope: 10000,
    monedaInicial: 4000,
    monedaFinal: 0,
    monedaFinalEditada: false,
  })
  assert.equal(siguiente.monto, 6000)

  // La falta apaga la parte de esa persona aunque los factores den 100%.
  const conFalta = calcularPagosBonoPorEmpleado({
    base: 200,
    pctTienda: 100,
    plantilla: [
      { id: 1, nombre: 'Manuel' },
      { id: 2, nombre: 'Mayra' },
    ],
    bloqueosFalta: [{ clave: 'id:2' }],
  })
  assert.equal(conFalta.find((p) => p.nombre === 'Manuel').pago, 200)
  assert.equal(conFalta.find((p) => p.nombre === 'Mayra').pago, 0)
}

{
  const alertas = alertasVisiblesBono(
    {
      reglas: [
        { id: 'checklistDiario', label: 'Check list', ok: false, penalizacionPct: 20, valor: '2/6 días' },
        { id: 'retardos', label: 'Retardos', ok: true, porEmpleado: true, pesoPct: 20 },
        { id: 'mermaMaxPct', label: 'Merma o inventario', ok: true, pesoPct: 20, valor: '2%' },
      ],
    },
    [
      { clave: 'id:1', nombre: 'Manuel', conFalta: false, pierdeRetardo: true, retardos: 3 },
      { clave: 'id:2', nombre: 'Mayra', conFalta: true, retardos: 0 },
    ],
  )
  assert.deepEqual(alertas.map((a) => a.texto), [
    'Check list · −20% · 2/6 días',
    'Retardos · Manuel (3)',
    'Falta · Mayra',
  ])
  assert.equal(textoLineaEmpleadoBono({ nombre: 'Manuel', pago: 200, conFalta: false }), 'Manuel $200')
  assert.equal(
    textoLineaEmpleadoBono({ nombre: 'Mayra', pago: 0, conFalta: true, vuelveBonoYmd: '2026-11-21' }),
    'Mayra react. 21/11',
  )
}

{
  // Descanso hoy en el plan horario: esa persona cobra $0 y su parte no pasa al compañero.
  const pagos = calcularPagosBonoPorEmpleado({
    base: 200,
    td: 200,
    tn: 200,
    pctTienda: 100,
    plantilla: [
      { id: 1, nombre: 'Kathara Lopez Coronado', turno_id: 'nocturno' },
      { id: 2, nombre: 'María Jesús Ríos Mendez', turno_id: 'diurno' },
    ],
    descansoHoy: ['id:1'],
  })
  const kathara = pagos.find((p) => p.nombre === 'Kathara Lopez Coronado')
  const maria = pagos.find((p) => p.nombre === 'María Jesús Ríos Mendez')
  const reparto = resumenRepartoBono(pagos)
  assert.equal(kathara.pago, 0)
  assert.equal(kathara.descanso, true)
  assert.equal(kathara.conFalta, false)
  assert.match(kathara.ecuacion, /descanso hoy en plan horario/)
  assert.equal(maria.pago, 200)
  assert.equal(maria.descanso, false)
  assert.equal(reparto.totalAPagar, 200)
  assert.equal(reparto.cobran, 1)
  assert.equal(reparto.enDescanso, 1)
  assert.equal(textoLineaEmpleadoBono(kathara), 'Kathara Lopez Coronado descanso')

  const conFaltaYDescanso = calcularPagosBonoPorEmpleado({
    base: 200,
    pctTienda: 100,
    plantilla: [{ id: 1, nombre: 'Kathara' }],
    bloqueosFalta: [{ clave: 'id:1' }],
    descansoHoy: ['id:1'],
  })
  assert.equal(conFaltaYDescanso[0].conFalta, true)
  assert.equal(conFaltaYDescanso[0].descanso, false)
  assert.equal(conFaltaYDescanso[0].pago, 0)

  const alertas = alertasVisiblesBono({ reglas: [] }, pagos)
  assert.deepEqual(alertas.map((a) => a.texto), [
    'Descanso · Kathara Lopez Coronado (sin bono hoy)',
  ])
}

console.log('bonosPenalizaciones.test.mjs ok')
