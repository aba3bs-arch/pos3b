import test from 'node:test';
import assert from 'node:assert/strict';
import {
  agruparPartesPorVendedor, aliasesDeSesion, aprobarSolicitudCobro, cancelarSolicitudCobro,
  idsMovimientoDeSolicitud, idsPushDestinatariosVendedor, listarSolicitudesDeVendedor,
  resolverVendedoresDeCargos, rechazarSolicitudCobro, solicitarCobroCreditos,
  solicitudEsDelVendedor, solicitudRequiereAccion,
} from './rutaCxcAprobacion.js';

function dbEnMemoria(inicial = {}) {
  const t = {
    ruta_cxc_movimientos: [],
    ruta_cxc_aprobaciones: [],
    ruta_cargas: [],
    ruta_ventas: [],
    ruta_camiones: [],
    usuarios: [],
    ...inicial,
  };
  let seq = 0;
  const from = (tabla) => {
    const st = { filtros: [], patch: null, insertar: null, limite: null };
    const filas = () => {
      const rows = t[tabla] || [];
      return rows.filter((r) => st.filtros.every((f) => f(r)));
    };
    const q = {
      select() { return q; }, order() { return q; }, limit(n) { st.limite = n; return q; },
      eq(c, v) { st.filtros.push((r) => r[c] === v); return q; },
      in(c, v) { st.filtros.push((r) => v.includes(r[c])); return q; },
      gte(c, v) { st.filtros.push((r) => String(r[c]) >= String(v)); return q; },
      is(c, v) { st.filtros.push((r) => (r[c] ?? null) === v); return q; },
      overlaps(c, v) { st.filtros.push((r) => (r[c] || []).some((x) => v.includes(x))); return q; },
      update(p) { st.patch = p; return q; },
      insert(rows) { st.insertar = rows; return q; },
      maybeSingle() { return Promise.resolve({ data: filas()[0] || null, error: null }); },
      then(res, rej) {
        let r;
        if (st.insertar) {
          const nuevas = st.insertar.map((x) => ({ id: `s${++seq}`, pago_id: `pago${seq}`, ...x }));
          t[tabla].push(...nuevas); r = { data: nuevas, error: null };
        } else if (st.patch) {
          const hit = filas(); hit.forEach((x) => Object.assign(x, st.patch)); r = { data: hit.map((x) => ({ id: x.id })), error: null };
        } else {
          let data = filas();
          if (st.limite != null) data = data.slice(0, st.limite);
          r = { data, error: null };
        }
        return Promise.resolve(r).then(res, rej);
      },
    };
    return q;
  };
  return { t, from };
}

const cargo = (id, monto, extra = {}) => ({ id, tipo: 'cargo', estatus: 'pendiente', cliente_tipo: 'sucursal', cliente_id: 'FUSION', monto, carga_id: 'c1', folio_venta: `VR-${id}`, created_at: `2026-10-2${id.length}T10:00:00Z`, ...extra });
const resolver = (mapa) => async (db, cargos) => new Map(cargos.filter((c) => mapa[c.id]).map((c) => [String(c.id), mapa[c.id]]));
const luis = { ref: 'rep_luis', nombre: 'Luis', aliases: ['rep_luis', 'u-luis'] };
const marta = { ref: 'rep_marta', nombre: 'Marta', aliases: ['rep_marta'] };
const cajero = { id: 'cj1', nombre: 'Ana' };

test('alias: rt: y el id sin prefijo son la misma persona', () => {
  assert.deepEqual(aliasesDeSesion({ id: 'rt:REP_Luis', repartidor_id: 'rep_luis', usuario_id: 'U-1' }), ['rep_luis', 'u-1']);
  assert.equal(solicitudEsDelVendedor({ vendedor_aliases: ['rep_luis'] }, aliasesDeSesion({ id: 'rt:rep_luis' })), true);
  assert.equal(solicitudEsDelVendedor({ vendedor_aliases: ['rep_luis'] }, aliasesDeSesion({ id: 'otro' })), false);
});

test('agrupa por vendedor y el reparto parcial conserva el total', () => {
  const partes = [{ cargo: cargo('a', 100), monto: 100, parcial: false }, { cargo: cargo('bb', 50), monto: 30, parcial: true }];
  const g = agruparPartesPorVendedor(partes, new Map([['a', luis], ['bb', marta]]));
  assert.equal(g.grupos.length, 2);
  assert.deepEqual(g.grupos.map((x) => [x.ref, x.monto, x.parcial]), [['rep_luis', 100, false], ['rep_marta', 30, true]]);
  const sinVend = agruparPartesPorVendedor(partes, new Map([['a', luis]]));
  assert.equal(sinVend.ok, false);
  assert.match(sinVend.error, /Panel RT|Camiones/);
});

test('resolver: carga_id no-uuid no tumba el lote; usa venta o nombre del cargo', async () => {
  const ventaId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const db = dbEnMemoria({
    ruta_cargas: [],
    ruta_ventas: [{ id: ventaId, vendedor_nombre: 'Luis Pérez', carga_id: null }],
  });
  const cargos = [
    cargo('a', 40, { carga_id: 'texto-invalido', venta_id: ventaId, usuario_nombre: null }),
    cargo('b', 20, { carga_id: null, usuario_nombre: 'Luis Pérez' }),
  ];
  const mapa = await resolverVendedoresDeCargos(db, cargos, {
    resolverRepartidor: async (_sb, id, nombre) => (
      String(nombre || '').includes('Luis') ? { ok: true, id: 'rep_luis' } : { ok: false, error: 'no' }
    ),
  });
  assert.equal(mapa.get('a')?.ref, 'rep_luis');
  assert.equal(mapa.get('b')?.ref, 'rep_luis');
});

test('idsMovimientoDeSolicitud: array, jsonb-string y un solo id', () => {
  assert.deepEqual(idsMovimientoDeSolicitud({ movimiento_ids: ['a', 'b', 'a'] }), ['a', 'b']);
  assert.deepEqual(idsMovimientoDeSolicitud({ movimiento_ids: '["x","y"]' }), ['x', 'y']);
  assert.deepEqual(idsMovimientoDeSolicitud({ movimiento_ids: 'solo' }), ['solo']);
  assert.deepEqual(idsMovimientoDeSolicitud({}), []);
});

test('solicitar: crea una solicitud por vendedor y no registra ningún pago', async () => {
  const db = dbEnMemoria({ ruta_cxc_movimientos: [cargo('a', 100), cargo('bb', 50)] });
  const r = await solicitarCobroCreditos(db, { movimientoIds: ['a', 'bb'], monto: 130, sucursal: 'Fusión', cajeroUser: cajero }, {
    resolverVendedores: resolver({ a: luis, bb: marta }),
    avisar: async () => ({ ok: true }),
  });
  assert.equal(r.ok, true); assert.equal(r.modo, 'aprobacion');
  assert.equal(r.solicitudes.length, 2);
  const [s1, s2] = db.t.ruta_cxc_aprobaciones;
  assert.deepEqual([s1.sucursal_id, s1.monto, s1.estado, s1.cajero_nombre, s1.vendedor_nombre], ['FUSION', 100, 'pendiente', 'Ana', 'Luis']);
  assert.deepEqual([s2.monto, s2.parcial, s2.movimiento_ids], [30, true, ['bb']]);
  assert.ok(db.t.ruta_cxc_movimientos.every((m) => m.estatus === 'pendiente'));
});

test('solicitar: 3 folios del mismo vendedor van juntos en una sola solicitud', async () => {
  const db = dbEnMemoria({
    ruta_cxc_movimientos: [cargo('a', 40), cargo('b', 50), cargo('c', 60)],
  });
  const r = await solicitarCobroCreditos(db, {
    movimientoIds: ['a', 'b', 'c'], monto: 150, sucursal: 'FUSION', cajeroUser: cajero,
  }, {
    resolverVendedores: resolver({ a: luis, b: luis, c: luis }),
    avisar: async () => ({ ok: true }),
  });
  assert.equal(r.ok, true);
  assert.equal(r.solicitudes.length, 1);
  const s = r.solicitudes[0];
  assert.equal(s.monto, 150);
  assert.deepEqual(s.movimiento_ids.sort(), ['a', 'b', 'c']);
  assert.equal(s.folios.length, 3);
  assert.equal(s.parcial, false);
});

test('solicitar: monto fijo $1000 sobre $1200 deja parcial FIFO en una solicitud', async () => {
  const db = dbEnMemoria({
    ruta_cxc_movimientos: [
      cargo('a', 700, { created_at: '2026-03-01T10:00:00Z' }),
      cargo('b', 500, { created_at: '2026-03-02T10:00:00Z' }),
    ],
  });
  const r = await solicitarCobroCreditos(db, {
    movimientoIds: ['a', 'b'], monto: 1000, sucursal: 'FUSION', cajeroUser: cajero,
  }, {
    resolverVendedores: resolver({ a: luis, b: luis }),
    avisar: async () => ({ ok: true }),
  });
  assert.equal(r.ok, true);
  assert.equal(r.solicitudes.length, 1);
  const s = r.solicitudes[0];
  assert.equal(s.monto, 1000);
  assert.equal(s.total_folios, 1200);
  assert.equal(s.parcial, true);
  assert.deepEqual(s.movimiento_ids.sort(), ['a', 'b']);
});

test('aprobar: pasa todos los movimiento_ids del lote al pago', async () => {
  const db = dbEnMemoria({
    ruta_cxc_aprobaciones: [nuevaSolicitud({
      movimiento_ids: ['a', 'b', 'c'], monto: 150, total_folios: 150, folios: ['VR-a', 'VR-b', 'VR-c'],
    })],
  });
  const llamadas = [];
  const r = await aprobarSolicitudCobro(db, { solicitudId: 's1', pin: '1234', sesion: sesionLuis }, {
    verificarPin: pinOk,
    pagar: async (_sb, args) => { llamadas.push(args); return { ok: true, id: args.solicitudId }; },
  });
  assert.equal(r.ok, true);
  assert.deepEqual(llamadas[0].movimientoIds.sort(), ['a', 'b', 'c']);
  assert.equal(llamadas[0].montoPagar, 150);
});

test('solicitar: avisa al vendedor (push) por cada solicitud creada', async () => {
  const db = dbEnMemoria({ ruta_cxc_movimientos: [cargo('a', 100), cargo('bb', 50)] });
  const avisos = [];
  const r = await solicitarCobroCreditos(db, { movimientoIds: ['a', 'bb'], monto: 130, sucursal: 'FUSION', cajeroUser: cajero }, {
    resolverVendedores: resolver({ a: luis, bb: marta }),
    avisar: async (_sb, s) => { avisos.push(s); return { ok: true }; },
  });
  assert.equal(r.ok, true);
  assert.equal(avisos.length, 2);
  assert.deepEqual(avisos.map((s) => s.vendedor_nombre).sort(), ['Luis', 'Marta']);
  assert.deepEqual(avisos.find((s) => s.vendedor_nombre === 'Luis').vendedor_aliases, luis.aliases);
});

test('solicitar: bloquea folios que ya esperan aprobación, créditos pagados y vendedor desconocido', async () => {
  const db = dbEnMemoria({ ruta_cxc_movimientos: [cargo('a', 100), cargo('bb', 50, { estatus: 'pagado' })] });
  const deps = { resolverVendedores: resolver({ a: luis }), avisar: async () => ({ ok: true }) };
  const base = { monto: 100, sucursal: 'FUSION', cajeroUser: cajero };
  assert.equal((await solicitarCobroCreditos(db, { ...base, movimientoIds: ['a'] }, deps)).ok, true);
  const dup = await solicitarCobroCreditos(db, { ...base, movimientoIds: ['a'] }, deps);
  assert.equal(dup.ok, false); assert.match(dup.error, /esperando aprobación/);
  assert.match((await solicitarCobroCreditos(db, { ...base, movimientoIds: ['bb'] }, deps)).error, /ya fue pagado/);
  const db2 = dbEnMemoria({ ruta_cxc_movimientos: [cargo('a', 100)] });
  assert.match((await solicitarCobroCreditos(db2, { ...base, movimientoIds: ['a'] }, { resolverVendedores: resolver({}), avisar: async () => ({ ok: true }) })).error, /vendedor/);
});

test('solicitar: otra sucursal, monto excesivo, Recolecciones y mezcla', async () => {
  const db = dbEnMemoria({ ruta_cxc_movimientos: [cargo('a', 100), cargo('r', 40, { carga_id: 'rec:1' }), cargo('o', 10, { cliente_id: '3B7' })] });
  const deps = { resolverVendedores: resolver({ a: luis }), avisar: async () => ({ ok: true }) };
  const base = { sucursal: 'FUSION', cajeroUser: cajero };
  assert.match((await solicitarCobroCreditos(db, { ...base, movimientoIds: ['o'], monto: 10 }, deps)).error, /no pertenecen/);
  assert.equal((await solicitarCobroCreditos(db, { ...base, movimientoIds: ['a'], monto: 500 }, deps)).ok, false);
  const directo = await solicitarCobroCreditos(db, { ...base, movimientoIds: ['r'], monto: 40 }, deps);
  assert.equal(directo.ok, true);
  assert.equal(directo.modo, 'directo');
  assert.deepEqual(directo.movimientoIds, ['r']);
  assert.equal(directo.monto, 40);
  assert.match((await solicitarCobroCreditos(db, { ...base, movimientoIds: ['a', 'r'], monto: 140 }, deps)).error, /por separado/);
  assert.equal(db.t.ruta_cxc_aprobaciones.length, 0);
});

test('solicitar: monto que coincide con un folio solo incluye ese en la solicitud', async () => {
  const db = dbEnMemoria({
    ruta_cxc_movimientos: [
      cargo('viejo', 45, { created_at: '2026-01-01T10:00:00Z' }),
      cargo('medio', 2897, { created_at: '2026-01-02T10:00:00Z' }),
      cargo('exacto', 320, { created_at: '2026-01-03T10:00:00Z' }),
    ],
  });
  const r = await solicitarCobroCreditos(db, {
    movimientoIds: ['viejo', 'medio', 'exacto'], monto: 320, sucursal: 'FUSION', cajeroUser: cajero,
  }, {
    resolverVendedores: resolver({ viejo: luis, medio: luis, exacto: luis }),
    avisar: async () => ({ ok: true }),
  });
  assert.equal(r.ok, true);
  assert.equal(r.solicitudes.length, 1);
  assert.deepEqual(r.solicitudes[0].movimiento_ids, ['exacto']);
  assert.equal(r.solicitudes[0].monto, 320);
  assert.equal(r.solicitudes[0].parcial, false);
});

test('solicitar: sin la tabla pide ejecutar el SQL', async () => {
  const db = { from: (t) => t === 'ruta_cxc_movimientos' ? dbEnMemoria({ ruta_cxc_movimientos: [cargo('a', 100)] }).from(t)
    : { select: () => ({ eq: () => ({ in: () => ({ is: () => ({ order: () => ({ limit: () => Promise.resolve({ data: null, error: { code: 'PGRST205', message: 'x' } }) }) }) }) }) }) } };
  const r = await solicitarCobroCreditos(db, { movimientoIds: ['a'], monto: 100, sucursal: 'FUSION', cajeroUser: cajero }, {
    resolverVendedores: resolver({ a: luis }),
    avisar: async () => ({ ok: true }),
  });
  assert.equal(r.faltaTabla, true); assert.match(r.error, /fix_ruta_cxc_aprobaciones/);
});

const nuevaSolicitud = (extra = {}) => ({
  id: 's1', pago_id: 'pago-1', sucursal_id: 'FUSION', movimiento_ids: ['a'], monto: 100, cajero_id: 'cj1', cajero_nombre: 'Ana',
  vendedor_aliases: ['rep_luis', 'u-luis'], estado: 'pendiente', ...extra,
});
const sesionLuis = { id: 'u-luis', nombre: 'Luis' };
const pinOk = async (db, { vendedorId }) => ({ ok: true, user: { id: vendedorId, nombre: 'Luis', repartidor_id: 'rep_luis' } });

test('aprobar: valida PIN, reclama la solicitud y ejecuta un solo pago con el id de la solicitud', async () => {
  const db = dbEnMemoria({ ruta_cxc_aprobaciones: [nuevaSolicitud()] });
  const llamadas = [];
  const r = await aprobarSolicitudCobro(db, { solicitudId: 's1', pin: '1234', sesion: sesionLuis }, {
    verificarPin: pinOk, pagar: async (d, args) => { llamadas.push(args); return { ok: true, montoPagado: 100 }; },
  });
  assert.equal(r.ok, true);
  assert.equal(llamadas.length, 1);
  assert.deepEqual([llamadas[0].solicitudId, llamadas[0].montoPagar, llamadas[0].sucursal, llamadas[0].cajeroUser.nombre], ['pago-1', 100, 'FUSION', 'Ana']);
  const s = db.t.ruta_cxc_aprobaciones[0];
  assert.equal(s.estado, 'aprobada'); assert.ok(s.aplicada_at); assert.equal(s.resuelta_por, 'Luis');
  const otra = await aprobarSolicitudCobro(db, { solicitudId: 's1', pin: '1234', sesion: sesionLuis }, { verificarPin: pinOk, pagar: async () => { throw new Error('no debe pagar'); } });
  assert.equal(otra.ok, false); assert.match(otra.error, /ya está aprobada/);
});

test('aprobar: PIN incorrecto o solicitud de otro vendedor no paga', async () => {
  const db = dbEnMemoria({ ruta_cxc_aprobaciones: [nuevaSolicitud()] });
  const pagar = async () => { throw new Error('no debe pagar'); };
  const mal = await aprobarSolicitudCobro(db, { solicitudId: 's1', pin: '0', sesion: sesionLuis }, { verificarPin: async () => ({ ok: false, error: 'PIN incorrecto.' }), pagar });
  assert.deepEqual(mal, { ok: false, error: 'PIN incorrecto.' });
  const ajeno = await aprobarSolicitudCobro(db, { solicitudId: 's1', pin: '1', sesion: { id: 'u-otro' } }, {
    verificarPin: async () => ({ ok: true, user: { id: 'u-otro', nombre: 'Otro' } }), pagar,
  });
  assert.match(ajeno.error, /otro vendedor/);
  assert.equal(db.t.ruta_cxc_aprobaciones[0].estado, 'pendiente');
});

test('aprobar: si el pago falla vuelve a pendiente y se puede reintentar sin cobrar doble', async () => {
  const db = dbEnMemoria({ ruta_cxc_aprobaciones: [nuevaSolicitud()] });
  const fallo = await aprobarSolicitudCobro(db, { solicitudId: 's1', pin: '1', sesion: sesionLuis }, { verificarPin: pinOk, pagar: async () => ({ ok: false, error: 'Sin conexión.' }) });
  assert.equal(fallo.ok, false);
  assert.equal(db.t.ruta_cxc_aprobaciones[0].estado, 'pendiente');
  assert.equal(solicitudRequiereAccion(db.t.ruta_cxc_aprobaciones[0]), true);
  const ok = await aprobarSolicitudCobro(db, { solicitudId: 's1', pin: '1', sesion: sesionLuis }, { verificarPin: pinOk, pagar: async () => ({ ok: true }) });
  assert.equal(ok.ok, true);
});

test('aprobar: una aprobada sin aplicar (corte tras pagar) se puede reintentar', async () => {
  const db = dbEnMemoria({ ruta_cxc_aprobaciones: [nuevaSolicitud({ estado: 'aprobada', aplicada_at: null })] });
  assert.equal(solicitudRequiereAccion(db.t.ruta_cxc_aprobaciones[0]), true);
  const r = await aprobarSolicitudCobro(db, { solicitudId: 's1', pin: '1', sesion: sesionLuis }, { verificarPin: pinOk, pagar: async (d, a) => ({ ok: true, id: a.solicitudId }) });
  assert.equal(r.ok, true); assert.equal(db.t.ruta_cxc_aprobaciones[0].resultado.id, 'pago-1');
});

test('rechazar: exige PIN del vendedor, guarda el motivo y deja los créditos sin tocar', async () => {
  const db = dbEnMemoria({ ruta_cxc_aprobaciones: [nuevaSolicitud()] });
  const r = await rechazarSolicitudCobro(db, { solicitudId: 's1', pin: '1', sesion: sesionLuis, motivo: ' no estuve ' }, { verificarPin: pinOk });
  assert.equal(r.ok, true);
  assert.deepEqual([db.t.ruta_cxc_aprobaciones[0].estado, db.t.ruta_cxc_aprobaciones[0].motivo], ['rechazada', 'no estuve']);
  assert.equal((await rechazarSolicitudCobro(db, { solicitudId: 's1', pin: '1', sesion: sesionLuis }, { verificarPin: pinOk })).ok, false);
});

test('cajero cancela solo mientras esté pendiente; el vendedor ve solo lo suyo', async () => {
  const db = dbEnMemoria({ ruta_cxc_aprobaciones: [nuevaSolicitud(), nuevaSolicitud({ id: 's2', vendedor_aliases: ['rep_marta'] }), nuevaSolicitud({ id: 's3', estado: 'rechazada' })] });
  const mias = await listarSolicitudesDeVendedor(db, aliasesDeSesion(sesionLuis));
  assert.deepEqual(mias.data.map((s) => s.id), ['s1']);
  assert.equal((await cancelarSolicitudCobro(db, { solicitudId: 's1', cajeroNombre: 'Ana' })).ok, true);
  assert.equal((await cancelarSolicitudCobro(db, { solicitudId: 's1' })).ok, false);
  assert.equal((await listarSolicitudesDeVendedor(db, aliasesDeSesion(sesionLuis))).data.length, 0);
});

test('el cobro nuevo no se esconde detrás de 50 aprobaciones ya aplicadas', async () => {
  const viejas = Array.from({ length: 50 }, (_, i) => nuevaSolicitud({
    id: `vieja-${i}`,
    estado: 'aprobada',
    aplicada_at: '2026-10-01T00:00:00Z',
    created_at: `2026-10-01T00:${String(i).padStart(2, '0')}:00Z`,
  }));
  const db = dbEnMemoria({
    ruta_cxc_aprobaciones: [
      ...viejas,
      nuevaSolicitud({ id: 'nueva', created_at: '2026-12-01T05:59:00Z', monto: 1.5 }),
    ],
  });
  const mias = await listarSolicitudesDeVendedor(db, aliasesDeSesion(sesionLuis));
  assert.equal(mias.ok, true);
  assert.deepEqual(mias.data.map((s) => s.id), ['nueva']);
});

test('push: el camión enlaza repartidor Panel RT → usuario POS (recolector)', async () => {
  const db = dbEnMemoria({
    ruta_camiones: [
      { id: 'cam1', activo: true, repartidor_id: 'rep_luis', usuario_id: 'uuid-luis-pos' },
      { id: 'cam2', activo: true, repartidor_id: 'rep_otro', usuario_id: 'uuid-otro' },
    ],
    usuarios: [
      { id: 'uuid-luis-pos', nombre: 'Luis Pérez', rol: 'Repartidor', activo: true },
      { id: 'uuid-cajero', nombre: 'Luis Pérez', rol: 'Cajero', activo: true },
    ],
  });
  const ids = await idsPushDestinatariosVendedor(db, { aliases: ['rep_luis'], nombre: 'Luis' });
  assert.ok(ids.includes('rep_luis'));
  assert.ok(ids.includes('uuid-luis-pos'), `debe incluir el usuario del camión: ${ids.join(',')}`);
  assert.equal(ids.includes('uuid-otro'), false);
});

test('push: camión con mayúsculas distintas igual enlaza al usuario POS', async () => {
  const db = dbEnMemoria({
    ruta_camiones: [
      { id: 'cam1', activo: true, repartidor_id: 'REP_Luis', usuario_id: 'UUID-LUIS-POS' },
    ],
    usuarios: [
      { id: 'UUID-LUIS-POS', nombre: 'Luis Pérez', rol: 'Repartidor', activo: true },
    ],
  });
  const ids = await idsPushDestinatariosVendedor(db, { aliases: ['rep_luis'], nombre: 'Luis' });
  assert.ok(ids.includes('uuid-luis-pos'), `case-insensitive camión → POS: ${ids.join(',')}`);
});

test('push: por nombre encuentra Repartidor aunque solo venga el id Panel RT', async () => {
  const db = dbEnMemoria({
    ruta_camiones: [],
    usuarios: [
      { id: 'UUID-MARTA', nombre: 'Marta Ruiz', rol: 'Repartidor', activo: true },
      { id: 'uuid-ana', nombre: 'Ana', rol: 'Cajero', activo: true },
    ],
  });
  const ids = await idsPushDestinatariosVendedor(db, { aliases: ['rep_marta'], nombre: 'Marta Ruiz' });
  assert.ok(ids.includes('uuid-marta'));
  assert.equal(ids.includes('uuid-ana'), false);
});

test('push: recolector con rol distinto al de Repartidor se enlaza por nombre si hay alias rep_', async () => {
  const db = dbEnMemoria({
    ruta_camiones: [],
    usuarios: [
      { id: 'uuid-reco', nombre: 'Carlos Reco', rol: 'Cajero', activo: true },
    ],
  });
  const ids = await idsPushDestinatariosVendedor(db, { aliases: ['rep_carlos'], nombre: 'Carlos Reco' });
  assert.ok(ids.includes('uuid-reco'), `recolector con plantilla Cajero: ${ids.join(',')}`);
});
