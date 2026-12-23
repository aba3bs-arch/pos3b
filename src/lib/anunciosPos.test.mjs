import assert from 'node:assert/strict';
import { partirTextoConEnlaces } from './anunciosPos.js';

assert.deepEqual(partirTextoConEnlaces('Sin enlaces aquí.'), [{ tipo: 'texto', valor: 'Sin enlaces aquí.' }]);
assert.deepEqual(partirTextoConEnlaces(''), []);

assert.deepEqual(partirTextoConEnlaces('Lee https://ejemplo.com/a?b=1.'), [
  { tipo: 'texto', valor: 'Lee ' },
  { tipo: 'enlace', valor: 'https://ejemplo.com/a?b=1', href: 'https://ejemplo.com/a?b=1' },
  { tipo: 'texto', valor: '.' },
]);

const www = partirTextoConEnlaces('Ver www.3b.mx, gracias');
assert.equal(www[1].valor, 'www.3b.mx');
assert.equal(www[1].href, 'https://www.3b.mx/');
assert.equal(www[2].valor, ', gracias');

const parens = partirTextoConEnlaces('(https://es.wikipedia.org/wiki/Foo_(bar))');
assert.equal(parens[1].valor, 'https://es.wikipedia.org/wiki/Foo_(bar)');
assert.equal(parens[2].valor, ')');

const dos = partirTextoConEnlaces('a http://x.com\nb https://y.com');
assert.deepEqual(dos.filter((t) => t.tipo === 'enlace').map((t) => t.href), ['http://x.com/', 'https://y.com/']);
assert.equal(dos.map((t) => t.valor).join(''), 'a http://x.com\nb https://y.com');

assert.ok(partirTextoConEnlaces('javascript:alert(1)').every((t) => t.tipo === 'texto'));

console.log('anunciosPos.test.mjs ok');
