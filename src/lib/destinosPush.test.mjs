import assert from 'node:assert/strict';
import { filtrarSuscripcionesPush } from '../../supabase/functions/enviar-push/destinosPush.js';

const admin = { id: 1, usuario_id: 'u-admin', rol: 'Administrador', dispositivo_id: 'd1' };
const gerente = { id: 2, usuario_id: 'U-GER', rol: 'Gerente', dispositivo_id: 'd2' };
const rep = { id: 3, usuario_id: 'u-luis', rol: 'Repartidor', dispositivo_id: 'd3' };
const sinRol = { id: 4, usuario_id: 'viejo', rol: null, dispositivo_id: 'd4' };
const otroRep = { id: 5, usuario_id: 'u-marta', rol: 'Repartidor', dispositivo_id: 'd5' };

assert.deepEqual(
  filtrarSuscripcionesPush([admin, gerente, rep, sinRol], {}).map((s) => s.id),
  [1, 2, 4],
  'sin ids: admin/gerente (+ sin rol legado)',
);

assert.deepEqual(
  filtrarSuscripcionesPush([admin, gerente, rep, otroRep], {
    idsSet: new Set(['u-luis']),
  }).map((s) => s.id),
  [3],
  'con usuario_ids: solo el vendedor, aunque sea Repartidor',
);

assert.deepEqual(
  filtrarSuscripcionesPush([admin, gerente, rep], {
    idsSet: new Set(['u-luis', 'u-admin']),
  }).map((s) => s.id),
  [1, 3],
);

assert.deepEqual(
  filtrarSuscripcionesPush([admin, gerente, rep, sinRol], {
    esAsalto: true,
    idsSet: new Set(['u-luis']),
  }).map((s) => s.id),
  [1, 2, 3, 4],
  'asalto: ids + admin/gerente (+ sin rol)',
);

assert.deepEqual(
  filtrarSuscripcionesPush([admin, rep], {
    idsSet: new Set(['u-luis']),
    excluirDisp: 'd3',
  }).map((s) => s.id),
  [],
  'excluye el dispositivo origen',
);

// Mayúsculas en usuario_id de la suscripción vs ids en minúsculas
assert.deepEqual(
  filtrarSuscripcionesPush([gerente], { idsSet: new Set(['u-ger']) }).map((s) => s.id),
  [2],
);

console.log('destinosPush.test.mjs ok');
