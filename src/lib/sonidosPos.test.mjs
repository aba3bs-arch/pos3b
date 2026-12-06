import test from 'node:test';
import assert from 'node:assert/strict';
import { motivoMenuDeTema } from './sonidosPos.js';
import { TEMAS_INTERFAZ } from './temasInterfaz.js';

test('cada carátula tiene un sonido de menú distinto', () => {
  const firmas = TEMAS_INTERFAZ.map((t) => {
    const m = motivoMenuDeTema(t.id);
    assert.ok(m?.notas?.length, t.id);
    return `${m.tipo}|${m.onda || ''}|${m.notas.join(',')}`;
  });
  assert.equal(new Set(firmas).size, firmas.length);
});

test('la carátula de Navidad usa campanas', () => {
  const m = motivoMenuDeTema('navidad');
  assert.equal(m.tipo, 'campana');
  assert.ok(m.notas.includes(523));
  assert.ok(m.notas.includes(659));
});
