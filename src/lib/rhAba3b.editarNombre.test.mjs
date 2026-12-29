import assert from 'node:assert/strict';
import { editarEmpleadoRh } from './rhAba3b.js';
import { validarPinTemporalCt, listarCatalogoCt, sincronizarNombreCtSolicitudes, ventanaPinParaFecha } from './cubreSolicitudes.js';
import { refrescarNombresCtPlan } from './planHorario.js';

const admin = { id: 'adm', nombre: 'Admin', rol: 'Administrador' };

function crearMock(tablas) {
  const from = (tabla) => {
    let op = 'select';
    let payload = null;
    let uno = false;
    const filtros = [];
    const filas = () => (tablas[tabla] || []).filter((r) => filtros.every((f) => f(r)));
    const q = {
      select: () => q,
      eq: (c, v) => (filtros.push((r) => String(r[c]) === String(v)), q),
      in: (c, v) => (filtros.push((r) => v.map(String).includes(String(r[c]))), q),
      neq: () => q, order: () => q, limit: () => q, gte: () => q, lte: () => q,
      lt: () => q, is: () => q, not: () => q, or: () => q,
      insert: (rows) => ((op = 'insert'), (payload = rows), q),
      upsert: (rows) => ((op = 'insert'), (payload = rows), q),
      update: (p) => ((op = 'update'), (payload = p), q),
      delete: () => ((op = 'delete'), q),
      single: () => ((uno = true), q),
      maybeSingle: () => ((uno = true), q),
      then(res, rej) {
        let data = [];
        if (op === 'update') filas().forEach((r) => Object.assign(r, payload));
        if (op === 'update' || op === 'select') data = filas().map((r) => ({ ...r }));
        else if (op === 'insert') {
          data = [].concat(payload);
          tablas[tabla] = [...(tablas[tabla] || []), ...data];
        }
        return Promise.resolve({ data: uno ? data[0] ?? null : data, error: null }).then(res, rej);
      },
    };
    return q;
  };
  return { from, tablas };
}

const ct = (extra = {}) => ({
  id: 'rh1', nombre: 'Nombreviejo', apellidos: 'Prueba', nombre_completo: 'Nombreviejo Prueba',
  tipo_empleado: 'cubre_turno', estado: 'activo', sucursal_id: '3B2',
  extras: { ct_sucursales: ['3B2'] }, ...extra,
});
const sol = (id, estado, fecha, extra = {}) => ({
  id, ct_rh_id: 'rh1', ct_nombre: 'Nombreviejo Prueba', estado, fecha, sucursal_id: '3B2',
  turno_id: 'diurno', ...(estado === 'aceptada' ? { pin_temporal: '4827', ...ventanaPinParaFecha(fecha, 'diurno') } : {}),
  ...extra,
});

// El formulario reenvía el nombre_completo anterior: manda lo editado.
{
  const sb = crearMock({
    rh_empleados: [ct()],
    pos_cubre_solicitudes: [
      sol('s1', 'solicitada', '2099-01-05'),
      sol('s2', 'aceptada', '2099-01-06'),
      sol('s3', 'cumplida', '2020-01-06'),
      sol('s4', 'solicitada', '2099-01-05', { ct_rh_id: 'otro' }),
    ],
  });
  const form = { ...sb.tablas.rh_empleados[0], apellidos: 'Prueba Dos', ct_sucursales: ['3B2'] };
  const res = await editarEmpleadoRh(sb, 'rh1', { ...form, nombre: 'Nombrenuevo ' }, { user: admin });
  assert.equal(res.ok, true, res.error);
  assert.equal(res.empleado.nombre_completo, 'Nombrenuevo Prueba Dos');
  assert.equal((await listarCatalogoCt(sb)).data[0].nombre, 'Nombrenuevo Prueba Dos');
  assert.deepEqual(sb.tablas.pos_cubre_solicitudes.map((s) => s.ct_nombre), [
    'Nombrenuevo Prueba Dos', 'Nombrenuevo Prueba Dos', 'Nombreviejo Prueba', 'Nombreviejo Prueba',
  ]);
}

// Expediente que quedó desfasado antes del arreglo: basta volver a guardar.
{
  const sb = crearMock({ rh_empleados: [ct({ nombre: 'Nombrenuevo' })] });
  const res = await editarEmpleadoRh(sb, 'rh1', { ...sb.tablas.rh_empleados[0] }, { user: admin });
  assert.equal(res.empleado.nombre_completo, 'Nombrenuevo Prueba');
}

// Nombre vacío, apellidos nulos y edición solo de nombre_completo.
{
  const sb = crearMock({ rh_empleados: [ct({ tipo_empleado: 'tienda', apellidos: null })] });
  assert.equal((await editarEmpleadoRh(sb, 'rh1', { nombre: '  ' }, { user: admin })).ok, false);
  assert.equal((await editarEmpleadoRh(sb, 'rh1', { nombre: 'Ana', apellidos: null }, { user: admin })).empleado.nombre_completo, 'Ana');
  assert.equal((await editarEmpleadoRh(sb, 'rh1', { nombre_completo: 'Ana Ruiz' }, { user: admin })).empleado.nombre_completo, 'Ana Ruiz');
}

// Turno en curso: la solicitud muestra el nombre nuevo y la sesión conserva el original.
{
  const ahora = new Date('2026-12-29T12:00:00-07:00');
  const sb = crearMock({
    rh_empleados: [ct()],
    pos_cubre_solicitudes: [sol('hoy', 'aceptada', '2026-12-29'), sol('ayer', 'aceptada', '2026-12-27', { pin_temporal: '1111' })],
  });
  const res = await sincronizarNombreCtSolicitudes(sb, 'rh1', 'Nombrenuevo Prueba', ahora);
  assert.deepEqual(res, { ok: true, actualizadas: 2, enCurso: 1 });
  await sincronizarNombreCtSolicitudes(sb, 'rh1', 'Otro Prueba', ahora);
  assert.equal(sb.tablas.pos_cubre_solicitudes[0].ct_nombre, 'Otro Prueba');
  assert.deepEqual(sb.tablas.rh_empleados[0].extras.ct_sucursales, ['3B2']);
  const pin = await validarPinTemporalCt(sb, '4827', '3B2', ahora);
  assert.equal(pin.solicitud.ct_nombre, 'Nombreviejo Prueba');
}

// Plan horario: plantilla y semanas; los nombres manuales no cambian.
{
  const celda = { tipo: 'descanso', ctId: 'rh:rh1', ctNombre: 'Nombreviejo Prueba' };
  const plan = refrescarNombresCtPlan({
    filas: [{ id: 'f1', sucursal_id: '3B2', celdas: { 1: celda, 2: { tipo: 'descanso', ctNombre: 'Manual' } } }],
    overridesSemana: { '2026-12-28': { f1: { 1: celda } } },
  }, [ct({ nombre_completo: 'Nombrenuevo Prueba' })]);
  assert.equal(plan.filas[0].celdas[1].ctNombre, 'Nombrenuevo Prueba');
  assert.equal(plan.filas[0].celdas[2].ctNombre, 'Manual');
  assert.equal(plan.overridesSemana['2026-12-28'].f1[1].ctNombre, 'Nombrenuevo Prueba');
}
console.log('rhAba3b.editarNombre.test.mjs ok');
