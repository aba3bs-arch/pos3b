import assert from 'node:assert/strict';
import test from 'node:test';
import {
  esDataUrlImagenTicket,
  faltaColumnaFotoTicket,
  mensajeFaltaColumnaFotoTicket,
} from './comprasFotoTicket.js';

test('detecta data URL de imagen', () => {
  assert.equal(esDataUrlImagenTicket('data:image/jpeg;base64,/9j/4AAQ'), true);
  assert.equal(esDataUrlImagenTicket('data:image/png;base64,iVBOR'), true);
  assert.equal(esDataUrlImagenTicket('https://example.com/a.jpg'), false);
  assert.equal(esDataUrlImagenTicket(''), false);
});

test('detecta error de columna faltante', () => {
  assert.equal(faltaColumnaFotoTicket({ message: 'column foto_ticket does not exist' }), true);
  assert.equal(faltaColumnaFotoTicket({ message: 'Could not find the schema cache' }), true);
  assert.equal(faltaColumnaFotoTicket({ message: 'permission denied' }), false);
});

test('mensaje apunta al SQL de migración', () => {
  assert.match(mensajeFaltaColumnaFotoTicket(), /fix_compras_foto_ticket\.sql/);
});
