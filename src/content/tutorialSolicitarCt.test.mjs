import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TUTORIAL_SOLICITAR_CT as T, LEYENDAS_SOLICITAR_CT } from './tutorialSolicitarCt.js';
import { TUTORIALES } from './tutoriales.js';
import { captionEnTiempo } from '../lib/tutorialCaption.js';

assert.equal(T.id, 'solicitar-ct');
assert.ok(TUTORIALES.includes(T), 'registrado en el módulo Tutorial');
assert.match(T.video, /^\/tutorial-ct-solicitar\/.+\.mp4$/);
assert.ok(fs.existsSync(new URL(`../../public${T.video}`, import.meta.url)), `falta ${T.video}`);
assert.ok(fs.existsSync(new URL(`../../public${T.poster}`, import.meta.url)), `falta ${T.poster}`);
assert.equal(LEYENDAS_SOLICITAR_CT.length, 12);
for (let i = 0; i < LEYENDAS_SOLICITAR_CT.length; i += 1) {
  const c = LEYENDAS_SOLICITAR_CT[i];
  assert.ok(c.texto && c.hasta > c.desde);
  if (i > 0) assert.ok(c.desde >= LEYENDAS_SOLICITAR_CT[i - 1].hasta - 0.001);
}
assert.equal(captionEnTiempo(LEYENDAS_SOLICITAR_CT, 0.5), '2. Toca la pestaña Cubre turnos');
assert.equal(captionEnTiempo(LEYENDAS_SOLICITAR_CT, 7.9), '4. Toca el 75% de aceptación de ANAHI');
assert.equal(captionEnTiempo(LEYENDAS_SOLICITAR_CT, 32), '12. Listo: la solicitud queda como Solicitada');
const viejos = ['01-mapa.svg', '02-checador-cubre.svg', '03-elegir-ct.svg', '04-plan-horario.svg', '05-pin-temporal.svg', '06-evaluar.svg'];
for (const nombre of viejos) {
  assert.equal(
    fs.existsSync(new URL(`../../public/tutorial-ct-solicitar/${nombre}`, import.meta.url)),
    false,
    `el tutorial anterior no debe quedar: ${nombre}`,
  );
}
console.log('tutorialSolicitarCt.test.mjs OK');
