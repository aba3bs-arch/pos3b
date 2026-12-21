import assert from 'node:assert/strict';
import test from 'node:test';

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: (k) => { mem.delete(k); },
};

const { DIM_FACE_GRAY32 } = await import('./embedding.js');
const { guardarPlantillaFacial, obtenerPlantillaFacial, borrarPlantillaFacial } = await import('./plantillas.js');

function emb(seed) {
  const a = new Array(DIM_FACE_GRAY32);
  for (let i = 0; i < a.length; i += 1) a[i] = ((i + seed) % 97) / 97;
  return a;
}

function mockSupabase(store) {
  return {
    from(table) {
      assert.equal(table, 'face_plantillas');
      return {
        select() {
          return {
            eq(_col, uid) {
              return {
                maybeSingle: async () => ({ data: store.get(uid) || null, error: null }),
                async then(resolve) {
                  return resolve({ data: [...store.values()], error: null });
                },
              };
            },
            in(_col, ids) {
              return Promise.resolve({
                data: ids.map((id) => store.get(id)).filter(Boolean),
                error: null,
              });
            },
          };
        },
        upsert(row) {
          store.set(row.usuario_id, { ...row });
          return {
            select() {
              return {
                maybeSingle: async () => ({ data: store.get(row.usuario_id), error: null }),
              };
            },
          };
        },
        delete() {
          return {
            eq(_col, uid) {
              store.delete(uid);
              return Promise.resolve({ error: null });
            },
          };
        },
      };
    },
  };
}

test('guardar + obtener + borrar plantilla (mock)', async () => {
  const store = new Map();
  const sb = mockSupabase(store);
  const a = emb(1);
  const b = emb(2);
  const saved = await guardarPlantillaFacial(sb, {
    usuarioId: '11111111-1111-1111-1111-111111111111',
    embeddings: [a, b],
    previewDataUrl: 'data:image/jpeg;base64,xx',
    consentimientoAt: new Date().toISOString(),
    enrolledBy: 'admin-1',
  });
  assert.equal(saved.ok, true);
  assert.equal(saved.plantilla.dim, DIM_FACE_GRAY32);
  assert.ok(saved.plantilla.embedding.length === DIM_FACE_GRAY32);

  const got = await obtenerPlantillaFacial(sb, '11111111-1111-1111-1111-111111111111');
  assert.equal(got.ok, true);
  assert.ok(got.plantilla.embedding.length);

  const del = await borrarPlantillaFacial(sb, '11111111-1111-1111-1111-111111111111');
  assert.equal(del.ok, true);
  const after = await obtenerPlantillaFacial(sb, '11111111-1111-1111-1111-111111111111');
  assert.equal(after.plantilla, null);
});

test('guardar exige al menos 2 embeddings', async () => {
  const sb = mockSupabase(new Map());
  const r = await guardarPlantillaFacial(sb, {
    usuarioId: 'u1',
    embeddings: [emb(1)],
    consentimientoAt: new Date().toISOString(),
  });
  assert.equal(r.ok, false);
});
