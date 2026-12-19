import assert from 'node:assert/strict';
import {
  borradorNominaTieneCalculo,
  elegirBorradorNomina,
  normalizarBorradorNomina,
} from './nominaBorrador.js';

const local = {
  inicio: '2026-12-13',
  fin: '2026-12-19',
  lineas: [{ usuario_id: '1', nombre: 'Lucia' }],
  savedAt: 100,
  updatedBy: 'AMR',
};
const nube = {
  inicio: '2026-12-13',
  fin: '2026-12-19',
  lineas: [{ usuario_id: '1', nombre: 'Lucia' }, { usuario_id: '2', nombre: 'Sandra' }],
  savedAt: 200,
  updatedBy: 'ABB',
};

assert.equal(borradorNominaTieneCalculo(local), true);
assert.equal(borradorNominaTieneCalculo({ inicio: '2026-12-13', fin: '2026-12-19', lineas: [] }), false);
assert.equal(normalizarBorradorNomina({ periodo_inicio: '2026-12-13', periodo_fin: '2026-12-19' }).inicio, '2026-12-13');

assert.equal(elegirBorradorNomina(local, nube).updatedBy, 'ABB', 'gana el borrador más reciente');
assert.equal(elegirBorradorNomina(nube, local).updatedBy, 'ABB');
assert.equal(elegirBorradorNomina(local, { inicio: '2026-12-13', fin: '2026-12-19', lineas: [] }).updatedBy, 'AMR');
assert.equal(elegirBorradorNomina(null, nube).lineas.length, 2);
assert.equal(elegirBorradorNomina(null, null), null);

console.log('nominaBorrador.test.mjs ok');
