import assert from 'node:assert/strict';
import test from 'node:test';
import {
  claveVentaPosCorteCaja,
  aplicarVentaPosEnEstadoAbarrotes,
  aplicarAjusteRecargaMpEnVentaAbarrotes,
  aplicarVentaPosEnVivoEnEstado,
  aplicarAportesVentaPosEnVivo,
  clavesDeVentaAbierta,
  compactarMapaVentaPos,
  repararVentaPosEnEstado,
  mapaVentaPosDesdeCortes,
  turnoCanonVentaPos,
  estadoSinVentasYaCerradas,
  estadoSinClaveVentaPos,
  claveSesionAbarrotes,
  turnoVentaYaCerrado,
  ventaPendientePorCorteCaja,
  aplicarPendienteEnEstadoAbierto,
  tarjetaPendientePorCorteCaja,
  decidirVivoEnCursoAbarrotes,
  abortarPersistSalientePorFresco,
  fusionarVentaPosSobreFresco,
  montosAplicadosEnCierres,
  estadoSoloClaveReloj,
} from './corteCajaSyncAbarrotes.js';

test('3B7 vivo: solo el turno del reloj, sin sumar el nocturno anterior (631 → 52)', () => {
  const contaminado = {
    venta: 631,
    tarjeta: 0,
    _abarrotes_vivo_en_curso: true,
    venta_pos_por_corte: {
      '2026-12-16|nocturno': 579,
      '2026-12-17|diurno': 52,
    },
  };
  const { estado, cambio } = estadoSoloClaveReloj(contaminado, '2026-12-17|diurno');
  assert.equal(cambio, true);
  assert.equal(estado.venta, 52);
  assert.deepEqual(estado.venta_pos_por_corte, { '2026-12-17|diurno': 52 });
  const vivo = aplicarAportesVentaPosEnVivo(estado, [
    { fecha: '2026-12-17', turnoId: 'diurno', totalVentas: 60, electronico: 0 },
  ]);
  assert.equal(vivo.estado.venta, 60);
  assert.equal(vivo.estado.venta_pos_por_corte['2026-12-16|nocturno'], undefined);
});

test('vivo: folio limpio tras cierre no cambia', () => {
  const { estado, cambio } = estadoSoloClaveReloj(
    { venta: 0, venta_pos_por_corte: {} },
    '2026-12-17|diurno',
  );
  assert.equal(cambio, false);
  assert.equal(estado.venta, 0);
});

test('clave estable por fecha y turno', () => {
  assert.equal(claveVentaPosCorteCaja({ fecha: '2026-11-11', turnoId: 'matutino' }), '2026-11-11|matutino');
  assert.equal(claveVentaPosCorteCaja({ fecha: '2026-11-11T08:00:00', turnoId: 't1' }), '2026-11-11|t1');
});

test('primer corte caja: venta = Total sistema', () => {
  const next = aplicarVentaPosEnEstadoAbarrotes(
    { venta: 0, tarjeta: 10 },
    { clave: '2026-11-11|mat', totalVentas: 542 },
  );
  assert.equal(next.venta, 542);
  assert.equal(next.tarjeta, 10);
  assert.equal(next.venta_pos_por_corte['2026-11-11|mat'], 542);
});

test('Total sistema incluye electrónico (no solo efectivo neto)', () => {
  const next = aplicarVentaPosEnEstadoAbarrotes(
    {},
    { clave: '2026-11-11|mat', totalVentas: 700 },
  );
  assert.equal(next.venta, 700);
});

test('corregir mismo turno: reemplaza, no duplica', () => {
  const base = aplicarVentaPosEnEstadoAbarrotes(
    {},
    { clave: '2026-11-11|mat', totalVentas: 400 },
  );
  const corr = aplicarVentaPosEnEstadoAbarrotes(
    base,
    { clave: '2026-11-11|mat', totalVentas: 542 },
  );
  assert.equal(corr.venta, 542);
  assert.equal(Object.keys(corr.venta_pos_por_corte).length, 1);
});

test('segundo turno: suma al abierto de abarrotes', () => {
  const mat = aplicarVentaPosEnEstadoAbarrotes(
    {},
    { clave: '2026-11-11|mat', totalVentas: 542 },
  );
  const ves = aplicarVentaPosEnEstadoAbarrotes(
    mat,
    { clave: '2026-11-11|ves', totalVentas: 200 },
  );
  assert.equal(ves.venta, 742);
});

test('candado opción 1: suma ajuste a venta y al mapa del turno', () => {
  const base = aplicarVentaPosEnEstadoAbarrotes(
    {},
    { clave: '2026-11-11|mat', totalVentas: 388 },
  );
  const adj = aplicarAjusteRecargaMpEnVentaAbarrotes(base, 80, {
    fecha: '2026-11-11',
    turnoId: 'mat',
  });
  assert.equal(adj.venta, 468);
  assert.equal(adj.venta_pos_por_corte['2026-11-11|mat'], 468);
});

test('candado opción 1: sin mapa, solo suma a venta', () => {
  const adj = aplicarAjusteRecargaMpEnVentaAbarrotes({ venta: 388 }, 80, {
    fecha: '2026-11-11',
    turnoId: 'mat',
  });
  assert.equal(adj.venta, 468);
});

test('turno diurno y «Turno diurno» son la misma clave', () => {
  assert.equal(turnoCanonVentaPos('diurno'), 'diurno');
  assert.equal(turnoCanonVentaPos('Turno diurno', 'Turno diurno'), 'diurno');
  assert.equal(
    claveVentaPosCorteCaja({ fecha: '2026-11-25', turnoId: 'diurno' }),
    claveVentaPosCorteCaja({ fecha: '2026-11-25', turnoId: 'Turno diurno', turnoNombre: 'Turno diurno' }),
  );
});

test('corregir con alias de turno: reemplaza, no suma (Fusión / Mezquite)', () => {
  const base = aplicarVentaPosEnEstadoAbarrotes(
    {},
    { clave: '2026-11-25|diurno', totalVentas: 518 },
  );
  const corr = aplicarVentaPosEnEstadoAbarrotes(
    base,
    { clave: '2026-11-25|Turno diurno', totalVentas: 518, turnoNombre: 'Turno diurno' },
  );
  assert.equal(corr.venta, 518);
  assert.equal(Object.keys(corr.venta_pos_por_corte).length, 1);
  assert.equal(corr.venta_pos_por_corte['2026-11-25|diurno'], 518);
});

test('compactar mapa: alias del mismo turno no se suman', () => {
  const compact = compactarMapaVentaPos({
    '2026-11-25|diurno': 518,
    '2026-11-25|Turno diurno': 518,
  });
  assert.equal(Object.keys(compact).length, 1);
  assert.equal(compact['2026-11-25|diurno'], 518);
});

test('reparar estado: venta duplicada de un solo turno vuelve al Total sistema', () => {
  const { estado, cambio } = repararVentaPosEnEstado({
    venta: 1036,
    venta_pos_por_corte: {
      '2026-11-25|diurno': 518,
      '2026-11-25|Turno diurno': 518,
    },
  });
  assert.equal(cambio, true);
  assert.equal(estado.venta, 518);
  assert.equal(Object.keys(estado.venta_pos_por_corte).length, 1);
});

test('reparar estado: venta = 2× mapa de un turno (sin clave alias)', () => {
  const { estado, cambio } = repararVentaPosEnEstado({
    venta: 1036,
    venta_pos_por_corte: { '2026-11-25|diurno': 518 },
  });
  assert.equal(cambio, true);
  assert.equal(estado.venta, 518);
});

test('mapa desde cortes: dos filas del mismo turno dejan el más reciente', () => {
  const map = mapaVentaPosDesdeCortes([
    { fecha: '2026-11-25', turno_id: 'diurno', total_ventas: 518, created_at: '2026-11-25T18:00:00Z' },
    { fecha: '2026-11-25', turno_id: 'diurno', turno_nombre: 'Turno diurno', total_ventas: 518, created_at: '2026-11-25T20:00:00Z' },
  ]);
  assert.equal(map['2026-11-25|diurno'], 518);
  assert.equal(Object.keys(map).length, 1);
});

test('mapa desde cortes: diurno y nocturno sí se acumulan', () => {
  const map = mapaVentaPosDesdeCortes([
    { fecha: '2026-11-25', turno_id: 'diurno', total_ventas: 518, created_at: '2026-11-25T18:00:00Z' },
    { fecha: '2026-11-25', turno_id: 'nocturno', total_ventas: 200, created_at: '2026-11-26T02:00:00Z' },
  ]);
  assert.equal(map['2026-11-25|diurno'], 518);
  assert.equal(map['2026-11-25|nocturno'], 200);
});

test('segundo turno con el campo alineado: sigue sumando, no se borra el diurno', () => {
  const next = aplicarVentaPosEnEstadoAbarrotes(
    {
      venta: 1500,
      venta_pos_por_corte: {
        '2026-11-25|diurno': 1500,
        '2026-11-25|nocturno': 2003,
      },
    },
    {
      fecha: '2026-11-25',
      turnoId: 'nocturno',
      turnoNombre: 'Turno nocturno',
      totalVentas: 2003,
    },
  );
  assert.equal(next.venta, 3503);
  assert.equal(next.venta_pos_por_corte['2026-11-25|diurno'], 1500);
  assert.equal(next.venta_pos_por_corte['2026-11-25|nocturno'], 2003);
});

test('venta ya capturada en el campo: guardar actualiza, no suma', () => {
  const next = aplicarVentaPosEnEstadoAbarrotes(
    {
      venta: 2003,
      tarjeta: 158,
      venta_pos_por_corte: { '2026-11-25|diurno': 1500 },
    },
    {
      fecha: '2026-11-25',
      turnoId: 'nocturno',
      turnoNombre: 'Turno nocturno',
      totalVentas: 2003,
    },
  );
  assert.equal(next.venta, 2003);
  assert.equal(next.tarjeta, 158);
  assert.equal(next.venta_pos_por_corte['2026-11-25|nocturno'], 2003);
  assert.equal(next.venta_pos_por_corte['2026-11-25|diurno'], undefined);
});

test('mismo nocturno en dos fechas: corregir reemplaza, no suma', () => {
  const next = aplicarVentaPosEnEstadoAbarrotes(
    {
      venta: 2003,
      venta_pos_por_corte: { '2026-11-26|nocturno': 2003 },
    },
    {
      fecha: '2026-11-25',
      turnoId: 'nocturno',
      turnoNombre: 'Turno nocturno',
      totalVentas: 2100,
    },
  );
  assert.equal(next.venta, 2100);
  assert.equal(next.venta_pos_por_corte['2026-11-26|nocturno'], undefined);
  assert.equal(next.venta_pos_por_corte['2026-11-25|nocturno'], 2100);
});

test('cierre temprano del mismo turno: el final lo actualiza', () => {
  const next = aplicarVentaPosEnEstadoAbarrotes(
    {
      venta: 800,
      venta_pos_por_corte: { '2026-11-25|nocturno': 800 },
    },
    {
      fecha: '2026-11-25',
      turnoId: 'nocturno',
      turnoNombre: 'Turno nocturno',
      totalVentas: 2003,
    },
  );
  assert.equal(next.venta, 2003);
  assert.equal(Object.keys(next.venta_pos_por_corte).length, 1);
});

test('reparar: el mismo turno en dos fechas no deja la venta duplicada', () => {
  const { estado, cambio } = repararVentaPosEnEstado({
    venta: 4006,
    venta_pos_por_corte: {
      '2026-11-25|nocturno': 2003,
      '2026-11-26|nocturno': 2003,
    },
  });
  assert.equal(cambio, true);
  assert.equal(estado.venta, 2003);
  assert.equal(Object.keys(estado.venta_pos_por_corte).length, 1);
});

test('3B5: el diurno ya cerrado no se suma al nocturno abierto', () => {
  const cierreDia = {
    folio: 'AB-239',
    created_at: '2026-11-27T02:12:50Z',
    turno: 'Turno nocturno',
    detalle: {
      tipo_cierre: 'cierre_operativo',
      venta_pos_por_corte: { '2026-11-26|diurno': 1554 },
    },
  };
  const corteGeneral = {
    folio: 'CGA-00014',
    created_at: '2026-11-27T06:59:59Z',
    turno: 'Corte general',
    detalle: {
      tipo_cierre: 'cierre_diario',
      venta_pos_por_corte: {
        '2026-11-26|diurno': 1554,
        '2026-11-26|nocturno': 1696,
      },
    },
  };
  const { estado, cambio } = estadoSinVentasYaCerradas(
    {
      venta: 3250,
      tarjeta: 333,
      venta_pos_por_corte: {
        '2026-11-26|diurno': 1554,
        '2026-11-26|nocturno': 1696,
      },
    },
    [corteGeneral, cierreDia],
  );
  assert.equal(cambio, true);
  assert.equal(estado.venta, 1696);
  assert.equal(estado.tarjeta, 333);
  assert.equal(estado.venta_pos_por_corte['2026-11-26|diurno'], undefined);
  assert.equal(estado.venta_pos_por_corte['2026-11-26|nocturno'], 1696);
  assert.equal(turnoVentaYaCerrado('2026-11-26|diurno', [corteGeneral, cierreDia]), true);
  assert.equal(turnoVentaYaCerrado('2026-11-26|nocturno', [corteGeneral, cierreDia]), false);
});

test('dos turnos todavía abiertos siguen sumados', () => {
  const { estado, cambio } = estadoSinVentasYaCerradas(
    {
      venta: 3250,
      venta_pos_por_corte: {
        '2026-11-26|diurno': 1554,
        '2026-11-26|nocturno': 1696,
      },
    },
    [{
      folio: 'AB-238',
      created_at: '2026-11-26T14:32:13Z',
      detalle: {
        tipo_cierre: 'cierre_operativo',
        venta_pos_por_corte: { '2026-11-25|nocturno': 2003 },
      },
    }],
  );
  assert.equal(cambio, false);
  assert.equal(estado.venta, 3250);
});

test('clavesReemplazar quita la clave vieja al corregir', () => {
  const base = aplicarVentaPosEnEstadoAbarrotes(
    {},
    { clave: '2026-11-25|uuid-viejo', totalVentas: 400 },
  );
  const corr = aplicarVentaPosEnEstadoAbarrotes(
    base,
    {
      clave: '2026-11-25|diurno',
      totalVentas: 518,
      clavesReemplazar: ['2026-11-25|uuid-viejo'],
    },
  );
  assert.equal(corr.venta, 518);
  assert.equal(corr.venta_pos_por_corte['2026-11-25|uuid-viejo'], undefined);
  assert.equal(corr.venta_pos_por_corte['2026-11-25|diurno'], 518);
});

test('3B2: el nocturno corregido se ve en el corte abierto si el cierre solo tomó el diurno', () => {
  const cierres = [
    {
      folio: 'AB-259',
      created_at: '2026-12-07T04:56:50Z',
      turno: 'Turno nocturno',
      detalle: {
        tipo_cierre: 'cierre_operativo',
        venta: 1470,
        venta_pos_por_corte: { '2026-12-06|diurno': 1470, '2026-12-06|nocturno': 519 },
      },
    },
    {
      folio: 'AB-258',
      created_at: '2026-12-06T13:59:26Z',
      detalle: {
        tipo_cierre: 'cierre_operativo',
        venta: 2539,
        venta_pos_por_corte: { '2026-12-05|nocturno': 2539 },
      },
    },
    {
      folio: 'CGA-00024',
      created_at: '2026-12-07T06:59:59Z',
      turno: 'Corte general',
      detalle: { tipo_cierre: 'cierre_diario', venta: 4093, venta_pos_por_corte: {} },
    },
  ];
  const cortes = [
    { fecha: '2026-12-06', turno_id: 'diurno', turno_nombre: 'Turno diurno', total_ventas: 1470, created_at: '2026-12-07T04:55:11Z' },
    { fecha: '2026-12-06', turno_id: 'nocturno', turno_nombre: 'Turno nocturno', total_ventas: 1890, electronico: 231, created_at: '2026-12-07T04:54:01Z' },
    { fecha: '2026-12-05', turno_id: 'nocturno', total_ventas: 2539, created_at: '2026-12-06T13:58:31Z' },
  ];
  const pendiente = ventaPendientePorCorteCaja(cortes, cierres);
  assert.deepEqual(pendiente, { '2026-12-06|nocturno': 1890 });
  assert.equal(tarjetaPendientePorCorteCaja(cortes, pendiente, cierres), 231);
  assert.equal(turnoVentaYaCerrado('2026-12-06|nocturno', cierres), false);
  assert.equal(turnoVentaYaCerrado('2026-12-06|diurno', cierres), true);
  const { estado, cambio } = aplicarPendienteEnEstadoAbierto(
    { folio: 'AB-260', venta: 0, tarjeta: 0, venta_pos_por_corte: {}, caja_anterior: -5873 },
    pendiente,
    231,
  );
  assert.equal(cambio, true);
  assert.equal(estado.venta, 1890);
  // Pago tarjeta es manual: el electrónico de caja no se escribe.
  assert.equal(estado.tarjeta, 0);
  assert.equal(estado.caja_anterior, -5873);
  assert.equal(estado.venta_pos_por_corte['2026-12-06|nocturno'], 1890);
});

test('una venta capturada a mano no se pisa con el corte de caja', () => {
  const { estado, cambio } = aplicarPendienteEnEstadoAbierto(
    { venta: 500, venta_pos_por_corte: {} },
    { '2026-12-06|nocturno': 1890 },
  );
  assert.equal(cambio, false);
  assert.equal(estado.venta, 500);
});

test('en vivo: primera venta del turno llena Venta total (no tarjeta)', () => {
  const { estado, cambio } = aplicarVentaPosEnVivoEnEstado(
    { venta: 0, tarjeta: 0, venta_pos_por_corte: {} },
    {
      fecha: '2026-12-15',
      turnoId: 'diurno',
      turnoNombre: 'Turno diurno',
      totalVentas: 350,
      electronico: 50,
    },
  );
  assert.equal(cambio, true);
  assert.equal(estado.venta, 350);
  assert.equal(estado.tarjeta, 0);
  assert.equal(estado.venta_pos_por_corte['2026-12-15|diurno'], 350);
});

test('en vivo: nuevas ventas del mismo turno reemplazan, no duplican', () => {
  const base = aplicarVentaPosEnVivoEnEstado(
    { venta: 0, tarjeta: 0, venta_pos_por_corte: {} },
    { fecha: '2026-12-15', turnoId: 'diurno', totalVentas: 200, electronico: 20 },
  ).estado;
  const { estado, cambio } = aplicarVentaPosEnVivoEnEstado(
    base,
    { fecha: '2026-12-15', turnoId: 'diurno', totalVentas: 455, electronico: 80 },
  );
  assert.equal(cambio, true);
  assert.equal(estado.venta, 455);
  assert.equal(estado.tarjeta, 0);
  assert.equal(Object.keys(estado.venta_pos_por_corte).length, 1);
});

test('en vivo: no borra ni escribe pago tarjeta (manual)', () => {
  const { estado, cambio } = aplicarVentaPosEnVivoEnEstado(
    { venta: 350, tarjeta: 275, venta_pos_por_corte: { '2026-12-15|diurno': 350 } },
    {
      fecha: '2026-12-15',
      turnoId: 'diurno',
      totalVentas: 400,
      electronico: 99,
    },
  );
  assert.equal(cambio, true);
  assert.equal(estado.venta, 400);
  assert.equal(estado.tarjeta, 275);
});

test('en vivo: no pisa captura manual de venta', () => {
  const { estado, cambio, motivo } = aplicarVentaPosEnVivoEnEstado(
    { venta: 900, tarjeta: 0, venta_pos_por_corte: {} },
    { fecha: '2026-12-15', turnoId: 'diurno', totalVentas: 455, electronico: 40 },
  );
  assert.equal(cambio, false);
  assert.equal(motivo, 'captura_manual');
  assert.equal(estado.venta, 900);
});

test('en vivo: el turno que sigue abierto se completa y el turno en curso se suma', () => {
  const estado = {
    venta: 249,
    tarjeta: 0,
    venta_pos_por_corte: { '2026-12-15|nocturno': 249 },
  };
  assert.deepEqual(
    clavesDeVentaAbierta(estado, '2026-12-16|diurno'),
    ['2026-12-15|nocturno', '2026-12-16|diurno'],
  );
  const { estado: next, cambio } = aplicarAportesVentaPosEnVivo(estado, [
    { fecha: '2026-12-15', turnoId: 'nocturno', totalVentas: 1235, electronico: 39 },
    { fecha: '2026-12-16', turnoId: 'diurno', totalVentas: 25, electronico: 0 },
  ]);
  assert.equal(cambio, true);
  assert.equal(next.venta_pos_por_corte['2026-12-15|nocturno'], 1235);
  assert.equal(next.venta_pos_por_corte['2026-12-16|diurno'], 25);
  assert.equal(next.venta, 1260);
  assert.equal(next.tarjeta, 0);
});

test('en vivo: turno ya cerrado en Abarrotes no regresa al abierto', () => {
  const cierres = [{
    folio: 'AB-1',
    created_at: '2026-12-15T20:00:00Z',
    turno: 'Turno diurno',
    detalle: {
      tipo_cierre: 'cierre_operativo',
      venta: 455,
      venta_pos_por_corte: { '2026-12-15|diurno': 455 },
    },
  }];
  const { cambio, motivo } = aplicarVentaPosEnVivoEnEstado(
    { venta: 0, tarjeta: 0, venta_pos_por_corte: {} },
    { fecha: '2026-12-15', turnoId: 'diurno', totalVentas: 455, electronico: 40 },
    cierres,
  );
  assert.equal(cambio, false);
  assert.equal(motivo, 'turno_ya_cerrado');
});

test('en vivo: una recolección no deja Venta total en 0', () => {
  const cierres = [{
    folio: 'AB-R1',
    created_at: '2026-12-17T16:00:00Z',
    turno: 'Turno diurno',
    detalle: {
      tipo_cierre: 'recoleccion',
      venta: 1000,
      venta_pos_por_corte: { '2026-12-17|diurno': 1000 },
    },
  }];
  const { estado, cambio } = aplicarVentaPosEnVivoEnEstado(
    { venta: 0, tarjeta: 0, venta_pos_por_corte: {} },
    { fecha: '2026-12-17', turnoId: 'diurno', totalVentas: 1000, electronico: 100 },
    cierres,
  );
  assert.equal(cambio, true);
  assert.equal(estado.venta, 1000);
  assert.equal(estado.tarjeta, 0);
});

test('en vivo: cierre nocturno a las 07:xx no se traga el diurno recién arrancado', () => {
  // 14:10 UTC = 07:10 America/Hermosillo
  const cierres = [{
    folio: 'AB-280',
    created_at: '2026-12-17T14:10:00Z',
    turno: 'Turno nocturno',
    detalle: {
      tipo_cierre: 'cierre_operativo',
      venta: 1800,
      venta_pos_por_corte: {
        '2026-12-16|nocturno': 1750,
        '2026-12-17|diurno': 50,
      },
    },
  }];
  const { estado, cambio } = aplicarVentaPosEnVivoEnEstado(
    { venta: 0, tarjeta: 0, venta_pos_por_corte: {} },
    { fecha: '2026-12-17', turnoId: 'diurno', totalVentas: 50, electronico: 0 },
    cierres,
  );
  assert.equal(cambio, true);
  assert.equal(estado.venta, 50);
  assert.equal(estado.venta_pos_por_corte['2026-12-17|diurno'], 50);
});

test('sesión nocturna: se quita el diurno del reloj hasta cerrar Abarrotes', () => {
  const abierto = {
    venta: 1821,
    tarjeta: 0,
    turno_sesion: { id: 'nocturno', nombre: 'Turno nocturno', hora_inicio: '19:00', hora_fin: '07:00' },
    venta_pos_por_corte: {
      '2026-12-16|nocturno': 1800,
      '2026-12-17|diurno': 21,
    },
  };
  assert.equal(
    claveSesionAbarrotes(abierto, [], () => '2026-12-16'),
    '2026-12-16|nocturno',
  );
  const { estado, cambio } = estadoSinClaveVentaPos(abierto, '2026-12-17|diurno');
  assert.equal(cambio, true);
  assert.equal(estado.venta, 1800);
  assert.equal(estado.venta_pos_por_corte['2026-12-17|diurno'], undefined);
  assert.equal(estado.venta_pos_por_corte['2026-12-16|nocturno'], 1800);
});

test('3B10: solo diurno colado se quita del mapa', () => {
  const abierto = {
    venta: 21,
    tarjeta: 0,
    turno_sesion: { id: 'diurno', nombre: 'Turno diurno' },
    venta_pos_por_corte: { '2026-12-17|diurno': 21 },
  };
  const { estado, cambio } = estadoSinClaveVentaPos(abierto, '2026-12-17|diurno');
  assert.equal(cambio, true);
  assert.equal(estado.venta, 0);
  assert.deepEqual(estado.venta_pos_por_corte, {});
});

test('turno a entregar: la venta del saliente llena Venta total (no el diurno en curso)', () => {
  const abierto = {
    venta: 0,
    tarjeta: 0,
    turno_sesion: { id: 'diurno', nombre: 'Turno diurno' },
    venta_pos_por_corte: {},
  };
  // Simula aplicar el aporte del nocturno a entregar.
  const { estado, cambio } = aplicarVentaPosEnVivoEnEstado(
    abierto,
    {
      fecha: '2026-12-16',
      turnoId: 'nocturno',
      turnoNombre: 'Turno nocturno',
      totalVentas: 2450,
      electronico: 120,
    },
  );
  assert.equal(cambio, true);
  assert.equal(estado.venta, 2450);
  assert.equal(estado.tarjeta, 0);
  assert.equal(estado.venta_pos_por_corte['2026-12-16|nocturno'], 2450);
});

test('3B10 contaminada: quitar diurno $21 y poner venta del saliente', () => {
  const contaminada = {
    venta: 21,
    tarjeta: 0,
    _abarrotes_vivo_en_curso: true,
    turno_sesion: { id: 'diurno', nombre: 'Turno diurno' },
    venta_pos_por_corte: { '2026-12-17|diurno': 21 },
  };
  const sinDiurno = estadoSinClaveVentaPos(contaminada, '2026-12-17|diurno').estado;
  const next = aplicarVentaPosEnEstadoAbarrotes(sinDiurno, {
    clave: '2026-12-16|nocturno',
    totalVentas: 1890,
  });
  assert.equal(next.venta_pos_por_corte['2026-12-17|diurno'], undefined);
  assert.equal(next.venta_pos_por_corte['2026-12-16|nocturno'], 1890);
  assert.equal(next.venta, 1890);
});

test('tras cerrar: flag + saliente ya cerrado → vivo del turno en curso', () => {
  const cierres = [{
    folio: 'AB-287',
    created_at: '2026-12-17T14:01:00Z',
    turno: 'Turno nocturno',
    detalle: {
      tipo_cierre: 'cierre_operativo',
      venta: 1395,
      venta_pos_por_corte: { '2026-12-16|nocturno': 1395 },
    },
  }];
  assert.equal(
    decidirVivoEnCursoAbarrotes({
      flagVivoEnCurso: true,
      claveEntrega: '2026-12-16|nocturno',
      claveClock: '2026-12-17|diurno',
      cierres,
    }),
    true,
  );
});

test('tras cerrar: sin flag pero saliente ya en historial → vivo (self-heal tras carrera)', () => {
  const cierres = [{
    folio: 'AB-287',
    created_at: '2026-12-17T14:01:00Z',
    turno: 'Turno nocturno',
    detalle: {
      tipo_cierre: 'cierre_operativo',
      venta: 1395,
      venta_pos_por_corte: { '2026-12-16|nocturno': 1395 },
    },
  }];
  assert.equal(
    decidirVivoEnCursoAbarrotes({
      flagVivoEnCurso: false,
      claveEntrega: '2026-12-16|nocturno',
      claveClock: '2026-12-17|diurno',
      cierres,
    }),
    true,
  );
});

test('tras cerrar diurno: flag + diurno cerrado → vivo del nocturno (ambas direcciones)', () => {
  const cierres = [{
    folio: 'AB-288',
    created_at: '2026-12-18T02:10:00Z',
    turno: 'Turno diurno',
    detalle: {
      tipo_cierre: 'cierre_operativo',
      venta: 2200,
      venta_pos_por_corte: { '2026-12-17|diurno': 2200 },
    },
  }];
  // Clave correcta (fecha del diurno = 17). Con fecha mal (18) fallaría.
  assert.equal(
    decidirVivoEnCursoAbarrotes({
      flagVivoEnCurso: true,
      claveEntrega: '2026-12-17|diurno',
      claveClock: '2026-12-17|nocturno',
      cierres,
    }),
    true,
  );
  assert.equal(
    decidirVivoEnCursoAbarrotes({
      flagVivoEnCurso: true,
      claveEntrega: '2026-12-18|diurno',
      claveClock: '2026-12-17|nocturno',
      cierres,
    }),
    false,
  );
});

test('3B10 sticky: flag true pero saliente aún no cerrado → forzar entrega', () => {
  assert.equal(
    decidirVivoEnCursoAbarrotes({
      flagVivoEnCurso: true,
      claveEntrega: '2026-12-16|nocturno',
      claveClock: '2026-12-17|diurno',
      cierres: [],
    }),
    false,
  );
});

test('antes de cerrar: sin flag → forzar turno a entregar', () => {
  assert.equal(
    decidirVivoEnCursoAbarrotes({
      flagVivoEnCurso: false,
      claveEntrega: '2026-12-16|nocturno',
      claveClock: '2026-12-17|diurno',
      cierres: [],
    }),
    false,
  );
});

test('permitirTurnoEnCurso (path de cierre) siempre permite vivo', () => {
  assert.equal(
    decidirVivoEnCursoAbarrotes({
      permitirTurnoEnCurso: true,
      flagVivoEnCurso: false,
      claveEntrega: '2026-12-16|nocturno',
      claveClock: '2026-12-17|diurno',
      cierres: [],
    }),
    true,
  );
});

test('tras cerrar: el sync no reinyecta Pago tarjeta del turno pasado', () => {
  // Fresco = folio nuevo (tarjeta 0). next = cálculo de un poll que aún traía 931.
  const fresco = {
    venta: 0,
    tarjeta: 0,
    _abarrotes_vivo_en_curso: true,
    venta_pos_por_corte: {},
  };
  const nextStale = {
    venta: 210,
    tarjeta: 931,
    venta_pos_por_corte: { '2026-12-17|diurno': 210 },
  };
  const merged = fusionarVentaPosSobreFresco(fresco, nextStale, { vivoEnCurso: true });
  assert.equal(merged.venta, 210);
  assert.equal(merged.tarjeta, 0);
  assert.equal(merged._abarrotes_vivo_en_curso, true);
  assert.equal(merged.venta_pos_por_corte['2026-12-17|diurno'], 210);
});

test('poll viejo no devuelve a caja anterior el efectivo ya recolectado', () => {
  const fresco = {
    folio: 'AB-310',
    caja_anterior: 0,
    recoleccion: 0,
    venta: 2097,
    tarjeta: 0,
    venta_pos_por_corte: { '2027-01-01|diurno': 2097 },
    _abarrotes_vivo_en_curso: true,
  };
  const nextStale = {
    folio: 'AB-310',
    caja_anterior: 6983,
    recoleccion: '6983',
    venta: 2215,
    tarjeta: 0,
    venta_pos_por_corte: { '2027-01-01|diurno': 2215 },
    turno_sesion: { id: 'diurno', nombre: 'Turno diurno' },
  };
  const merged = fusionarVentaPosSobreFresco(fresco, nextStale, { vivoEnCurso: true });
  assert.equal(merged.caja_anterior, 0);
  assert.equal(merged.recoleccion, 0);
  assert.equal(merged.folio, 'AB-310');
  assert.equal(merged.venta, 2215);
  assert.equal(merged.venta_pos_por_corte['2027-01-01|diurno'], 2215);
  assert.equal(merged.tarjeta, 0);
});

test('abierto sin cerrar: conserva la tarjeta que el cajero ya capturó', () => {
  const fresco = {
    venta: 1395,
    tarjeta: 931,
    venta_pos_por_corte: { '2026-12-16|nocturno': 1395 },
  };
  const next = {
    venta: 1395,
    tarjeta: 0,
    venta_pos_por_corte: { '2026-12-16|nocturno': 1395 },
  };
  const merged = fusionarVentaPosSobreFresco(fresco, next, { vivoEnCurso: false });
  assert.equal(merged.tarjeta, 931);
  assert.equal(merged.venta, 1395);
});

test('carrera post-cierre: poll saliente no pisa folio nuevo con flag+cierre (AB-287)', () => {
  const cierres = [{
    folio: 'AB-287',
    created_at: '2026-12-17T14:01:00Z',
    turno: 'Turno nocturno',
    detalle: {
      tipo_cierre: 'cierre_operativo',
      venta: 1395,
      venta_pos_por_corte: { '2026-12-16|nocturno': 1395 },
    },
  }];
  // Poll arrancó con AB-287 abierto (flag false) → calculó saliente.
  // Al persistir, el fresco ya es AB-288 post-cierre.
  assert.equal(
    abortarPersistSalientePorFresco({
      vivoCalculado: false,
      estadoBase: {
        folio: 'AB-287',
        venta: 1395,
        _abarrotes_vivo_en_curso: false,
        venta_pos_por_corte: { '2026-12-16|nocturno': 1395 },
      },
      estadoFresco: {
        folio: 'AB-288',
        venta: 0,
        tarjeta: 0,
        _abarrotes_vivo_en_curso: true,
        venta_pos_por_corte: {},
      },
      claveEntrega: '2026-12-16|nocturno',
      claveClock: '2026-12-17|diurno',
      cierresFrescos: cierres,
    }),
    true,
  );
});

test('carrera post-cierre: folio nuevo + flag aborta aunque historial aún no liste el cierre', () => {
  assert.equal(
    abortarPersistSalientePorFresco({
      vivoCalculado: false,
      estadoBase: { folio: 'AB-287', _abarrotes_vivo_en_curso: false },
      estadoFresco: { folio: 'AB-288', venta: 12, _abarrotes_vivo_en_curso: true },
      claveEntrega: '2026-12-16|nocturno',
      claveClock: '2026-12-17|diurno',
      cierresFrescos: [],
    }),
    true,
  );
});

test('sin cierre: poll saliente sigue pudiendo persistir (3B10 sticky)', () => {
  assert.equal(
    abortarPersistSalientePorFresco({
      vivoCalculado: false,
      estadoBase: {
        folio: 'AB-288',
        venta: 21,
        _abarrotes_vivo_en_curso: true,
        venta_pos_por_corte: { '2026-12-17|diurno': 21 },
      },
      estadoFresco: {
        folio: 'AB-288',
        venta: 21,
        _abarrotes_vivo_en_curso: true,
        venta_pos_por_corte: { '2026-12-17|diurno': 21 },
      },
      claveEntrega: '2026-12-16|nocturno',
      claveClock: '2026-12-17|diurno',
      cierresFrescos: [],
    }),
    false,
  );
});

test('3B10: corte de caja del saliente sin cierre de Abarrotes → sigue turno a entregar', () => {
  assert.equal(
    decidirVivoEnCursoAbarrotes({
      flagVivoEnCurso: true,
      claveEntrega: '2026-12-17|diurno',
      claveClock: '2026-12-17|nocturno',
      cierres: [],
    }),
    false,
  );
});

test('saliente cerrado en Abarrotes → vivo del reloj', () => {
  assert.equal(
    decidirVivoEnCursoAbarrotes({
      flagVivoEnCurso: false,
      claveEntrega: '2026-12-17|diurno',
      claveClock: '2026-12-17|nocturno',
      cierres: [{
        folio: 'AB-290',
        turno: 'Turno diurno',
        detalle: { venta: 564, venta_pos_por_corte: { '2026-12-17|diurno': 564 } },
      }],
    }),
    true,
  );
});

test('cierre sin venta_pos_por_corte: montosAplicados sintetiza clave del saliente', () => {
  const aplicados = montosAplicadosEnCierres([{
    folio: 'AB-278',
    created_at: '2026-12-17T15:30:00Z', // ~08:30 Nogales
    turno: 'Turno nocturno',
    detalle: {
      tipo_cierre: 'cierre_operativo',
      venta: 435,
      turno_sesion: {
        id: 'nocturno',
        nombre: 'Turno nocturno',
        hora_inicio: '20:00',
        hora_fin: '08:00',
      },
      venta_pos_por_corte: {},
    },
  }]);
  assert.equal(aplicados['2026-12-16|nocturno'], 435);
  assert.equal(
    decidirVivoEnCursoAbarrotes({
      flagVivoEnCurso: false,
      claveEntrega: '2026-12-16|nocturno',
      claveClock: '2026-12-17|diurno',
      cierres: [{
        folio: 'AB-278',
        created_at: '2026-12-17T15:30:00Z',
        turno: 'Turno nocturno',
        detalle: {
          tipo_cierre: 'cierre_operativo',
          venta: 435,
          turno_sesion: {
            id: 'nocturno',
            nombre: 'Turno nocturno',
            hora_inicio: '20:00',
            hora_fin: '08:00',
          },
          venta_pos_por_corte: {},
        },
      }],
    }),
    true,
  );
});

test('3B7: venta del saliente se alinea al Total sistema de caja (no un POS mayor)', () => {
  const abierto = {
    venta: 617,
    tarjeta: 0,
    venta_pos_por_corte: { '2026-12-16|nocturno': 617 },
  };
  const next = aplicarVentaPosEnEstadoAbarrotes(abierto, {
    clave: '2026-12-16|nocturno',
    totalVentas: 435,
  });
  assert.equal(next.venta, 435);
  assert.equal(next.venta_pos_por_corte['2026-12-16|nocturno'], 435);
});

test('3B10 antes de cerrar: solo el turno a entregar, sin nocturno viejo hidratado (1227 → 564)', () => {
  const { estado, cambio } = estadoSoloClaveReloj({
    venta: 1227,
    venta_pos_por_corte: { '2026-12-17|diurno': 564, '2026-12-15|nocturno': 663 },
  }, '2026-12-17|diurno');
  assert.equal(cambio, true);
  assert.equal(estado.venta, 564);
  assert.deepEqual(estado.venta_pos_por_corte, { '2026-12-17|diurno': 564 });
});
