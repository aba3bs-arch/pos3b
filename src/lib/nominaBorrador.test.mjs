/**
 * Borrador de nómina compartido entre dispositivos.
 * Ejecutar: node src/lib/nominaBorrador.test.mjs
 */
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: (k) => { mem.delete(k); },
};

const {
  elegirBorradorNomina,
  parsearNotasBorradorNomina,
  serializarBorradorNomina,
  guardarBorradorNomina,
  leerBorradorNomina,
  cargarBorradorNominaNube,
  guardarBorradorNominaNube,
  limpiarBorradorNominaNube,
  NOTAS_BORRADOR_PREFIJO,
} = await import('./nominaBorrador.js');

const draft = serializarBorradorNomina({
  inicio: '2026-12-12',
  fin: '2026-12-18',
  pagadorFiltro: '',
  tipoFiltro: 'indirecto',
  notasPeriodo: 'semana',
  lineas: [{ usuario_id: 'u1', nombre: 'Luz', pago: 100 }],
  excluidos: ['x'],
  incluidos: [],
  modo: 'manual',
}, { savedAt: 50, updatedBy: 'Admin' });

assert.equal(draft.tipoFiltro, 'indirecto');
assert.equal(draft.lineas.length, 1);

const parsed = parsearNotasBorradorNomina(`${NOTAS_BORRADOR_PREFIJO}${JSON.stringify(draft)}`);
assert.equal(parsed.inicio, '2026-12-12');
assert.equal(parsed.updatedBy, 'Admin');
assert.equal(parsearNotasBorradorNomina('Nómina consolidada'), null);

const localViejo = { ...draft, savedAt: 10, notasPeriodo: 'local' };
const remotoNuevo = { ...draft, savedAt: 20, notasPeriodo: 'nube' };
assert.equal(elegirBorradorNomina(localViejo, remotoNuevo).notasPeriodo, 'nube');
assert.equal(elegirBorradorNomina(remotoNuevo, localViejo).notasPeriodo, 'nube');
assert.equal(elegirBorradorNomina(localViejo, null).notasPeriodo, 'local');

guardarBorradorNomina({ ...draft, savedAt: 77 });
assert.equal(leerBorradorNomina().savedAt, 77);

function fakeSupabase(inicial = []) {
  const rows = inicial.map((r) => ({ ...r }));
  const api = {
    rows,
    from(table) {
      assert.equal(table, 'nomina_periodos');
      const state = { filters: [], payload: null, mode: 'select', neqId: null };
      const q = {
        select() { return q; },
        insert(payload) {
          state.mode = 'insert';
          state.payload = payload;
          return q;
        },
        update(payload) {
          state.mode = 'update';
          state.payload = payload;
          return q;
        },
        delete() {
          state.mode = 'delete';
          return q;
        },
        eq(col, val) { state.filters.push([col, val]); return q; },
        neq(col, val) { state.neq = [col, val]; return q; },
        in(col, vals) { state.in = [col, vals]; return q; },
        order() { return q; },
        limit() { return q; },
        single() { return q; },
        then(resolve, reject) {
          return Promise.resolve().then(() => {
            const match = (r) => state.filters.every(([c, v]) => String(r[c]) === String(v))
              && (!state.neq || String(r[state.neq[0]]) !== String(state.neq[1]))
              && (!state.in || state.in[1].map(String).includes(String(r[state.in[0]])));
            if (state.mode === 'insert') {
              const row = { id: `id-${rows.length + 1}`, ...state.payload[0] };
              rows.push(row);
              return { data: { id: row.id }, error: null };
            }
            if (state.mode === 'update') {
              for (const r of rows) if (match(r)) Object.assign(r, state.payload);
              return { data: null, error: null };
            }
            if (state.mode === 'delete') {
              for (let i = rows.length - 1; i >= 0; i -= 1) if (match(rows[i])) rows.splice(i, 1);
              return { data: null, error: null };
            }
            return { data: rows.filter(match), error: null };
          }).then(resolve, reject);
        },
      };
      return q;
    },
  };
  return api;
}

const sb = fakeSupabase([
  { id: 'cerrada', estado: 'cerrado', sucursal_id: 'MAIN', notas: 'ok', periodo_inicio: '2026-12-05', periodo_fin: '2026-12-11' },
]);

const vacio = await cargarBorradorNominaNube(sb);
assert.equal(vacio.draft, null);

const guardado = await guardarBorradorNominaNube(sb, draft, { updatedBy: 'Ana' });
assert.equal(guardado.ok, true);
assert.equal(sb.rows.filter((r) => r.estado === 'borrador').length, 1);
assert.equal(sb.rows.filter((r) => r.estado === 'cerrado').length, 1);

const leido = await cargarBorradorNominaNube(sb);
assert.equal(leido.draft.fin, '2026-12-18');
assert.equal(leido.draft.lineas[0].nombre, 'Luz');
assert.equal(leido.draft.updatedBy, 'Ana');

const otra = await guardarBorradorNominaNube(sb, { ...draft, notasPeriodo: 'ajuste' }, { updatedBy: 'Luis' });
assert.equal(otra.ok, true);
assert.equal(sb.rows.filter((r) => r.estado === 'borrador').length, 1);
const leido2 = await cargarBorradorNominaNube(sb);
assert.equal(leido2.draft.notasPeriodo, 'ajuste');

await limpiarBorradorNominaNube(sb);
assert.equal(sb.rows.filter((r) => r.estado === 'borrador').length, 0);
assert.equal(sb.rows.filter((r) => r.estado === 'cerrado').length, 1);
assert.equal(leerBorradorNomina(), null);

console.log('nominaBorrador.test.mjs OK');
