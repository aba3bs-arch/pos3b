import assert from 'node:assert/strict';
import {
  CALIDAD_MIN,
  evaluarLegibilidad,
  evaluarRostroEnGuia,
  medirCalidadGris,
  normalizarFotosChecador,
  validarFotosChecador,
} from './fotosChecador.js';

const W = 60;
const H = 80;

function imagen(fn) {
  const g = new Float32Array(W * H);
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) g[y * W + x] = fn(x, y);
  return g;
}

// Legibilidad
{
  const negra = medirCalidadGris(imagen(() => 10), W, H);
  assert.equal(evaluarLegibilidad(negra).motivo, 'oscura');

  const blanca = medirCalidadGris(imagen(() => 250), W, H);
  assert.equal(evaluarLegibilidad(blanca).motivo, 'clara');

  const plana = medirCalidadGris(imagen(() => 128), W, H);
  assert.equal(evaluarLegibilidad(plana).motivo, 'contraste');

  // Degradado suave: contraste sí, pero sin bordes (borrosa).
  const borrosa = medirCalidadGris(imagen((x, y) => 60 + y * 1.6), W, H);
  assert.ok(borrosa.contraste >= CALIDAD_MIN.contrasteMin);
  assert.equal(evaluarLegibilidad(borrosa).motivo, 'borrosa');

  // Tablero de ajedrez: bordes nítidos.
  const nitida = medirCalidadGris(imagen((x, y) => (((x >> 2) + (y >> 2)) % 2 ? 200 : 60)), W, H);
  assert.equal(evaluarLegibilidad(nitida).ok, true);
}

// Rostro dentro de la guía
{
  const dims = { ancho: 360, alto: 480 };
  const centrado = { x: 120, y: 120, w: 120, h: 140, score: 0.95 };
  assert.equal(evaluarRostroEnGuia([centrado], dims).ok, true);

  assert.equal(evaluarRostroEnGuia([], dims).motivo, 'sin_rostro');
  assert.equal(evaluarRostroEnGuia([{ ...centrado, score: 0.3 }], dims).motivo, 'sin_rostro');
  assert.equal(
    evaluarRostroEnGuia([centrado, { x: 10, y: 300, w: 90, h: 100, score: 0.9 }], dims).motivo,
    'varios_rostros',
  );
  assert.equal(evaluarRostroEnGuia([{ x: 160, y: 180, w: 40, h: 50, score: 0.9 }], dims).motivo, 'lejos');
  assert.equal(evaluarRostroEnGuia([{ x: 0, y: 40, w: 330, h: 380, score: 0.9 }], dims).motivo, 'cerca');
  assert.equal(evaluarRostroEnGuia([{ x: 240, y: 330, w: 110, h: 130, score: 0.9 }], dims).motivo, 'fuera_guia');
}

// Dos fotos obligatorias
{
  const a = `data:image/jpeg;base64,${'A'.repeat(200)}`;
  const b = `data:image/jpeg;base64,${'B'.repeat(200)}`;
  assert.equal(validarFotosChecador([]).ok, false);
  assert.equal(validarFotosChecador([a]).ok, false);
  assert.match(validarFotosChecador([a, '']).error, /Falta 1 foto/);
  assert.equal(validarFotosChecador([a, a]).ok, false);
  assert.equal(validarFotosChecador(['texto', b]).ok, false);
  assert.deepEqual(validarFotosChecador([a, b]).fotos, [a, b]);

  assert.deepEqual(normalizarFotosChecador(JSON.stringify([a, b])), [a, b]);
  assert.deepEqual(normalizarFotosChecador(null), []);
  assert.deepEqual(normalizarFotosChecador([a, 'x', b, a]), [a, b]);
}

console.log('fotosChecador.test.mjs OK');
