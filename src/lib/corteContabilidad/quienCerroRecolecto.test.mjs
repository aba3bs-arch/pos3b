/**
 * Historial y ticket de corte: quién cerró o quién recolectó.
 * Ejecutar: node src/lib/corteContabilidad/quienCerroRecolecto.test.mjs
 */
import assert from 'node:assert/strict';
import {
  etiquetaPersonaCierre,
  etiquetaTipoCierre,
  nombreQuienCerroORecolecto,
} from './permisos.js';
import {
  datosImpresionDesdeHistorial,
  htmlCorteContabilidad,
} from '../impresionCorteContabilidad.js';

assert.equal(
  nombreQuienCerroORecolecto({ usuario_nombre: 'Ivanna Serrano Jaramillo' }),
  'Ivanna Serrano Jaramillo',
);
assert.equal(
  nombreQuienCerroORecolecto({ detalle: { usuario_nombre: 'Noriand Marrero' } }),
  'Noriand Marrero',
);
assert.equal(nombreQuienCerroORecolecto({}), '—');

assert.equal(etiquetaTipoCierre({ tipo_cierre: 'cierre_operativo' }), 'Cierre operativo');
assert.equal(etiquetaTipoCierre({ tipo_cierre: 'recoleccion' }), 'Recolección');

assert.equal(etiquetaPersonaCierre({ tipo_cierre: 'cierre_operativo' }), 'Cerró');
assert.equal(etiquetaPersonaCierre({ tipo_cierre: 'recoleccion' }), 'Recolectó');
assert.equal(etiquetaPersonaCierre({ tipo_cierre: 'recoleccion_temporal' }), 'Recolectó');
assert.equal(etiquetaPersonaCierre({ es_borrador: true, tipo_cierre: 'borrador' }), 'Cajero');

const cierre = {
  sucursal_id: '3B9',
  folio: 'AB-302',
  turno: 'Turno diurno',
  usuario_nombre: 'Ivanna Serrano Jaramillo',
  created_at: '2026-12-31T02:03:42.411Z',
  ventas: 100,
  caja_actual: 80,
  detalle: { tipo_cierre: 'cierre_operativo', venta: 100 },
};
const dataCierre = datosImpresionDesdeHistorial(cierre, 'abarrotes');
assert.equal(dataCierre.usuario_nombre, 'Ivanna Serrano Jaramillo');
const htmlCierre = htmlCorteContabilidad(dataCierre);
assert.match(htmlCierre, /Cerró/);
assert.match(htmlCierre, /Ivanna Serrano Jaramillo/);
assert.doesNotMatch(htmlCierre, />Cajero</);

const rec = {
  sucursal_id: '3B9',
  folio: 'REC-AB-122',
  turno: 'RECOLECCION',
  created_at: '2026-10-03T18:52:49.241Z',
  ventas: 0,
  caja_actual: 0,
  detalle: { tipo_cierre: 'recoleccion', usuario_nombre: 'AMR', recoleccion: 50 },
};
const dataRec = datosImpresionDesdeHistorial(rec, 'abarrotes');
assert.equal(dataRec.usuario_nombre, 'AMR');
const htmlRec = htmlCorteContabilidad(dataRec);
assert.match(htmlRec, /Recolectó/);
assert.match(htmlRec, /AMR/);

console.log('quienCerroRecolecto.test.mjs ok');
