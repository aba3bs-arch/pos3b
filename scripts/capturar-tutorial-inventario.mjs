/**
 * Captura las pantallas REALES (Gráficas y Reporte de inventario, con datos de demo)
 * para los tutoriales interactivos y calcula dónde va cada número de llamada.
 *
 * Uso (con `npm run dev` corriendo):
 *   node scripts/capturar-tutorial-inventario.mjs
 *
 * Salida:
 *   public/tutorial-inventario/*.jpg
 *   y reemplaza el bloque entre los marcadores SHOTS:BEGIN y SHOTS:END de los dos HTML.
 */
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const base = process.env.SHOTS_BASE || 'http://127.0.0.1:5173';
const outDir = join(root, 'public/tutorial-inventario');
mkdirSync(outDir, { recursive: true });

const PAD = 14;
const shots = {};

const HELPERS = `
window.H = {
  all: (sel, root = document) => [...root.querySelectorAll(sel)],
  t: (sel, text, root = document) => [...root.querySelectorAll(sel)].find((e) => e.textContent.includes(text)),
  deep: (text, root = document, sel = '*') => {
    const c = [...root.querySelectorAll(sel)].filter(
      (e) => e.textContent.includes(text) && ![...e.children].some((ch) => ch.textContent.includes(text)),
    );
    return c[0];
  },
  card: (text, root = document) => [...root.querySelectorAll('.card')].filter((e) => e.textContent.includes(text)).pop(),
  col: (card, titulo) => [...card.querySelectorAll('div[title]')].find((e) => (e.getAttribute('title') || '').includes(titulo)),
};
`;

async function rect(page, js) {
  const r = await page.evaluate(`(() => {
    const el = (${js});
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { x: b.left + scrollX, y: b.top + scrollY, w: b.width, h: b.height };
  })()`);
  if (!r) throw new Error(`No encontré: ${js}`);
  return r;
}

function union(a, b) {
  const x0 = Math.min(a.x, b.x);
  const y0 = Math.min(a.y, b.y);
  const x1 = Math.max(a.x + a.w, b.x + b.w);
  const y1 = Math.max(a.y + a.h, b.y + b.h);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * @param {string} id          nombre del archivo
 * @param {string|string[]} crop   JS que devuelve el elemento (o dos: se une el rectángulo)
 * @param {Record<string,string>} regions  clave → JS que devuelve el elemento
 */
async function capturar(page, id, crop, regions = {}, { quality = 86, padX = PAD, padY = PAD } = {}) {
  await page.evaluate(HELPERS);
  await page.evaluate(() => document.querySelectorAll('p').forEach((p) => { if (/^Build /.test(p.textContent.trim())) p.style.display = 'none'; }));
  const cropList = Array.isArray(crop) ? crop : [crop];
  let box = await rect(page, cropList[0]);
  for (const c of cropList.slice(1)) box = union(box, await rect(page, c));
  const clip = {
    x: Math.max(0, Math.floor(box.x - padX)),
    y: Math.max(0, Math.floor(box.y - padY)),
    width: Math.ceil(box.w + padX * 2),
    height: Math.ceil(box.h + padY * 2),
  };
  const pos = {};
  for (const [key, js] of Object.entries(regions)) {
    const r = await rect(page, js);
    const m = 4;
    pos[key] = [
      Math.max(0, (r.x - m - clip.x) / clip.width),
      Math.max(0, (r.y - m - clip.y) / clip.height),
      Math.min(1, (r.w + m * 2) / clip.width),
      Math.min(1, (r.h + m * 2) / clip.height),
    ].map((n) => Math.round(n * 10000) / 10000);
  }
  await page.screenshot({
    path: join(outDir, `${id}.jpg`),
    type: 'jpeg',
    quality,
    fullPage: true,
    clip,
  });
  shots[id] = { img: `tutorial-inventario/${id}.jpg`, w: clip.width, h: clip.height, pos };
  console.log('OK', id, `${clip.width}x${clip.height}`, Object.keys(pos).length, 'zonas');
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/local/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const ctx = await browser.newContext({ viewport: { width: 1160, height: 900 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERR', e.message));

async function abrir() {
  await page.goto(`${base}/tutorial-shots-inventario.html`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
  await page.evaluate(HELPERS);
}

/* ───────────── Menú (tarjeta Inventario auditoría) ───────────── */
await abrir();
await capturar(page, 'menu', `document.querySelector('#shots-root > .card')`, {
  titulo: `H.deep('Inventario (auditoría)')`,
  reporte: `H.t('button', 'Reporte de inventario')`,
  graficas: `H.t('button', 'Gráficas')`,
  texto: `H.deep('Detalle por departamento')`,
});

/* ───────────── GRÁFICAS ───────────── */
await page.getByRole('button', { name: /Gráficas/ }).click();
await page.waitForTimeout(1500);
await page.evaluate(HELPERS);

const GR = `document.querySelector('#shots-root > .card')`;
await capturar(
  page,
  'g-encabezado',
  [`${GR}.children[0]`, `${GR}.children[3]`],
  {
    titulo: `${GR}.children[0].children[0]`,
    cerrar: `H.t('button', 'Cerrar', ${GR}.children[0])`,
    comoleerlo: `${GR}.children[1]`,
    periodo: `H.t('label, div', 'Periodo', ${GR}.children[2])`,
    resumen: `H.t('p', 'tiendas', ${GR}.children[2])`,
    chips: `${GR}.children[3]`,
  },
);

const P1 = `H.card('1 · Pareto entre sucursales')`;
const COL1 = `H.col(${P1}, 'Lomas Dos')`;
const COLV = `H.col(${P1}, 'El Mezquite')`;
await capturar(page, 'g-pareto1', P1, {
  titulo: `${P1}.children[0]`,
  leyenda: `${P1}.children[2]`,
  neto: `${COL1}.children[0]`,
  bonif: `${COL1}.children[1]`,
  barra: `${COL1}.children[2]`,
  dorado: `${COL1}.children[2].children[0]`,
  tienda: `${COL1}.children[3]`,
  pct: `${COL1}.children[4]`,
  primera: COL1,
  sincaptura: COLV,
  grafica: `${P1}.children[3]`,
});

const STORE = (txt) => `H.all('h5').find((h) => h.textContent.includes('${txt}')).closest('.card')`;
const C5 = STORE('Lomas Dos');
await capturar(page, 'g-pareto2', C5, {
  titulo: `${C5}.querySelector('h5').parentElement`,
  total: `H.deep('depto $', ${C5}, 'strong')`,
  manual: `H.deep('manual neto', ${C5})`,
  bonif: `H.deep('bonif.', ${C5})`,
  columna: `H.col(${C5}, 'ABARROTES')`,
  valor: `H.col(${C5}, 'ABARROTES').children[0]`,
  barra: `H.col(${C5}, 'ABARROTES').children[1]`,
  nombre: `H.col(${C5}, 'ABARROTES').children[2]`,
  pct: `H.col(${C5}, 'ABARROTES').children[3]`,
  grafica: `${C5}.children[1]`,
});

const C9 = STORE('Buenos Aires');
await capturar(page, 'g-pareto2-vacio', C9, {
  titulo: `${C9}.querySelector('h5').parentElement`,
  total: `H.deep('depto $', ${C9}, 'strong')`,
  manual: `H.deep('manual neto', ${C9})`,
  vacio: `H.deep('Sin faltante por departamento en este periodo (conteos)', ${C9}, 'p')`,
});

/* ───────────── REPORTE ───────────── */
await abrir();
await page.getByRole('button', { name: /Reporte de inventario/ }).click();
await page.waitForTimeout(800);
await page.locator('select.select').nth(1).selectOption('3B5');
await page.waitForTimeout(1500);
await page.evaluate(HELPERS);

const RC = `document.querySelector('#shots-root > .card')`;
await capturar(
  page,
  'r-filtros',
  [`${RC}.children[0]`, `${RC}.children[2]`],
  {
    titulo: `${RC}.children[0].children[0]`,
    cerrar: `H.t('button', 'Cerrar', ${RC}.children[0])`,
    periodo: `H.t('div, label', 'Periodo', ${RC}.children[1])`,
    tienda: `H.t('label', 'Tienda', ${RC}.children[1])`,
    depto: `H.t('label', 'Departamento', ${RC}.children[1])`,
    difs: `H.t('div', 'Ver diferencias', ${RC}.children[1])`,
    csv: `H.t('button', 'CSV', ${RC}.children[2])`,
    imprimir: `${RC}.children[2]`,
  },
);

const MB = `${RC}.children[3]`;
await capturar(
  page,
  'r-merma',
  [`${MB}.children[0]`, `H.t('p', '÷', ${MB})`],
  {
    titulo: `${MB}.children[0]`,
    sistema: `${MB}.children[1].children[0]`,
    merma: `${MB}.children[1].children[1]`,
    pct: `${MB}.children[1].children[2]`,
    formula: `H.t('p', '÷', ${MB})`,
  },
);

const RES = `H.deep('Resultado de inventario (para bono)').parentElement`;
const GRID = `H.t('label', '1. Total de inventario', ${RES}).parentElement`;
await capturar(
  page,
  'r-resultado',
  [`H.deep('Resultado de inventario (para bono)')`, GRID],
  {
    titulo: `H.deep('Resultado de inventario (para bono)')`,
    guardados: `H.t('button', 'reportes guardados', ${RES})`,
    total: `H.t('label', '1. Total de inventario', ${RES})`,
    faltante: `H.t('label', '2. Faltante de inventario', ${RES})`,
    bonif: `H.t('label', 'Bonificación', ${RES})`,
    neto: `H.deep('Faltante neto', ${GRID}).parentElement`,
    despues: `H.deep('3. Inv. después del ajuste', ${GRID}).parentElement`,
    merma: `H.deep('4. Merma / diferencia %', ${GRID}).parentElement`,
  },
);

const FIR = `H.deep('De conformidad:').parentElement`;
await capturar(
  page,
  'r-firmas',
  [`H.deep('De conformidad:')`, `H.t('button', 'Guardar para bono')`],
  {
    titulo: `H.deep('De conformidad:')`,
    aviso: `H.t('p', 'Tres firmas con PIN', ${FIR})`,
    firma1: `${FIR}.children[2].children[0]`,
    quitar: `H.t('button', 'Quitar', ${FIR})`,
    firma3: `${FIR}.children[2].children[2]`,
    firmar: `H.t('button', 'Firmar', ${FIR})`,
    guardar: `H.t('button', 'Guardar para bono')`,
    borrar: `H.t('button', 'Borrar', H.t('button', 'Guardar para bono').parentElement)`,
  },
);

const KP = `${RC}.children[4]`;
const kpi = (t) => `H.deep('${t}', ${KP}).parentElement`;
await capturar(
  page,
  'r-kpis',
  [KP, `${RC}.children[5]`],
  {
    sistema: kpi('Inv. sistema'),
    cobertura: kpi('Cobertura conteo'),
    ajustes: kpi('Ajustes'),
    articulos: kpi('Artículos contados'),
    teorico: kpi('Inv. teórico contado'),
    contado: kpi('Inv. contado'),
    faltante: kpi('Faltante'),
    sobrante: kpi('Sobrante'),
    pctmerma: kpi('% merma (contado)'),
    folios: `${RC}.children[5]`,
  },
);

const G = `${RC}.children[6]`;
const TB = `${G}.querySelector('table')`;
const th = (i) => `${TB}.querySelectorAll('thead th')[${i}]`;
const td = (r, i) => `${TB}.querySelectorAll('tbody tr')[${r}].children[${i}]`;
await capturar(page, 'r-tabla', G, {
  titulo: `${G}.children[0]`,
  folios: `${G}.children[1]`,
  noajuste: th(0),
  codigo: th(1),
  producto: th(2),
  teorico: th(3),
  contado: th(4),
  diferencia: td(0, 5),
  pct: td(0, 6),
  editar: td(0, 7),
  sobrante: td(3, 5),
  fila: `${TB}.querySelectorAll('tbody tr')[0]`,
});

await page.getByRole('button', { name: /Ver reportes guardados por tienda/ }).click();
await page.waitForTimeout(1200);
await page.evaluate(HELPERS);
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes('Lomas Dos') && x.textContent.includes('periodo'));
  if (b) b.click();
});
await page.waitForTimeout(500);
await page.evaluate(HELPERS);
{
  const LST = `H.deep('Guardados (periodo').parentElement`;
  await capturar(page, 'r-guardados', LST, {
    titulo: `H.deep('Guardados (periodo')`,
    tienda: `H.t('button', 'Lomas Dos', ${LST})`,
    tabla: `${LST}.querySelector('table')`,
    cargar: `H.t('button', 'Ver / cargar', ${LST})`,
  });
}

/* ───────────── Modal Editar ───────────── */
await page.getByRole('button', { name: 'Editar' }).first().click();
await page.waitForTimeout(600);
await page.evaluate(HELPERS);
await page.locator('.prod-modal-backdrop input[type=number]').fill('332');
await page.locator('.prod-modal-backdrop input[type=text]').fill('Recuento con el gerente');
{
  const MD = `document.querySelector('.prod-modal-backdrop > .card')`;
  await capturar(page, 'r-corregir', MD, {
    titulo: `H.deep('Corregir conteo', ${MD})`,
    producto: `H.deep('Aceite Nutrioli', ${MD})`,
    sistema: `${MD}.children[2]`,
    nueva: `H.t('label', 'Nueva cantidad contada', ${MD})`,
    nota: `H.t('label', 'Nota (opcional)', ${MD})`,
    aviso: `H.deep('Se ajustará el stock', ${MD})`,
    aplicar: `H.t('button', 'Aplicar corrección', ${MD})`,
    cancelar: `H.t('button', 'Cancelar', ${MD})`,
  }, { padX: 8, padY: 8 });
}

await browser.close();

/* ───────────── Inyectar posiciones en los HTML ───────────── */
const bloque = `/*SHOTS:BEGIN*/\nconst SHOTS = ${JSON.stringify(shots, null, 1)};\n/*SHOTS:END*/`;
for (const f of ['tutorial-inventario-graficas.html', 'tutorial-inventario-reporte.html']) {
  const p = join(root, 'public', f);
  let html;
  try {
    html = readFileSync(p, 'utf8');
  } catch {
    continue;
  }
  const re = /\/\*SHOTS:BEGIN\*\/[\s\S]*?\/\*SHOTS:END\*\//;
  if (re.test(html)) {
    writeFileSync(p, html.replace(re, () => bloque));
    console.log('Actualizado', f);
  } else {
    console.log('Sin marcador SHOTS en', f);
  }
}
writeFileSync(join(outDir, 'shots.json'), JSON.stringify(shots, null, 1));
console.log('Listo.');
