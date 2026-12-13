/**
 * Monta los componentes REALES ReporteInventario y GraficasInventarioReporte
 * con datos de demo para capturar las imágenes del tutorial.
 * URL: /tutorial-shots-inventario.html
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import ReporteInventario from './components/ReporteInventario.jsx';
import { rangoReporteInventario } from './lib/reporteInventario.js';
import { claveResultadoInventario } from './lib/resultadoInventario.js';
import './index.css';

const TIENDAS = ['FUSION', '3B2', '3B3', '3B5', '3B6', '3B7', '3B9', '3B10'];

const PRODUCTOS = [
  ['7501001', 'Aceite Nutrioli 900ml', 'ABARROTES', 48],
  ['7501002', 'Arroz Morelos 1kg', 'ABARROTES', 26],
  ['7501003', 'Frijol Peruano 900g', 'ABARROTES', 34],
  ['7501004', 'Atún Dolores lata', 'ABARROTES', 22],
  ['7501005', 'Coca-Cola 600ml', 'BEBIDAS', 20],
  ['7501006', 'Jugo del Valle 1L', 'BEBIDAS', 32],
  ['7501007', 'Agua Ciel 1.5L', 'BEBIDAS', 14],
  ['7501008', 'Cerveza Tecate 355ml', 'BEBIDAS', 24],
  ['7501009', 'Cloro Cloralex 1L', 'LIMPIEZA', 24],
  ['7501010', 'Detergente Ariel 1kg', 'LIMPIEZA', 58],
  ['7501011', 'Fabuloso 1L', 'LIMPIEZA', 29],
  ['7501012', 'Chocolate Abuelita', 'DULCES', 46],
  ['7501013', 'Paleta Payaso', 'DULCES', 15],
  ['7501014', 'Gomitas Ricolino', 'DULCES', 12],
  ['7501015', 'Shampoo Head & Shoulders', 'HIGIENE', 62],
  ['7501016', 'Pasta Colgate', 'HIGIENE', 28],
  ['7501017', 'Papel Higiénico 4 rollos', 'HIGIENE', 38],
  ['7501018', 'Leche Lala 1L', 'LACTEOS', 27],
  ['7501019', 'Queso Oaxaca 400g', 'LACTEOS', 78],
  ['7501020', 'Yogurt Danone 1L', 'LACTEOS', 36],
];

function stockDe(i, t) {
  return (24 + ((i * 7 + t * 11) % 70)) * 6;
}

const inventario = PRODUCTOS.map(([id, nombre, cat, precio], i) => {
  const stock_sucursales = {};
  TIENDAS.forEach((s, t) => {
    stock_sucursales[s] = { cedis: 0, piso: stockDe(i, t) };
  });
  stock_sucursales.CEDIS = { cedis: 400, piso: 0 };
  return {
    id,
    nombre,
    cat,
    precio,
    precio_compra: Math.round(precio * 0.72 * 100) / 100,
    stock_sucursales,
    en_venta: true,
  };
});

/** Faltantes por departamento y tienda (piezas) para que el Pareto por depto tenga forma. */
const PIEZAS_FALTANTES = {
  '3B5': { ABARROTES: [4, 2, 3, 1], BEBIDAS: [5, 3, 1, 4], LIMPIEZA: [2, 1, 0], DULCES: [1, 2, 0], HIGIENE: [2, 1, 1], LACTEOS: [1, 0, 1] },
  '3B2': { ABARROTES: [3, 1, 2, 2], BEBIDAS: [2, 2, 1, 1], LIMPIEZA: [3, 2, 1], DULCES: [0, 1, 1], HIGIENE: [1, 1, 0], LACTEOS: [0, 1, 0] },
  '3B3': { ABARROTES: [1, 1, 0, 1], BEBIDAS: [1, 0, 1, 0], LIMPIEZA: [1, 0, 1], DULCES: [2, 1, 0], HIGIENE: [0, 1, 0], LACTEOS: [0, 0, 1] },
  '3B7': { ABARROTES: [1, 0, 1, 0], BEBIDAS: [1, 1, 0, 0], LIMPIEZA: [0, 1, 1], HIGIENE: [1, 0, 0] },
  '3B6': { BEBIDAS: [1, 0, 1, 0], DULCES: [1, 1, 1], LACTEOS: [0, 1, 0] },
};

const ESCALA = { '3B5': 5, '3B2': 4, '3B3': 3, '3B7': 3, '3B6': 2 };

function construirAjustes() {
  const out = [];
  const ahora = new Date();
  let folio = 300;
  for (const [suc, deptos] of Object.entries(PIEZAS_FALTANTES)) {
    const t = TIENDAS.indexOf(suc);
    Object.entries(deptos).forEach(([depto, faltas], di) => {
      const prods = inventario
        .map((p, i) => ({ p, i }))
        .filter(({ p }) => p.cat === depto);
      const lineas = prods.map(({ p, i }, k) => {
        const existencia = stockDe(i, t);
        const falta = (faltas[k] ?? 0) * (ESCALA[suc] || 1);
        const sobrante = suc === '3B5' && k === 3 && depto === 'ABARROTES';
        const contada = sobrante ? existencia + 6 : Math.max(0, existencia - falta);
        const diferencia = contada - existencia;
        return {
          codigo: p.id,
          nombre: p.nombre,
          existencia,
          contada,
          diferencia,
          precioVenta: p.precio,
          valorDiferencia: Math.abs(diferencia) * p.precio,
          estado: diferencia === 0 ? 'ok' : diferencia < 0 ? 'faltante' : 'sobrante',
        };
      });
      const creado = new Date(ahora.getTime() - (di + 1) * 36e5);
      folio += 1;
      out.push({
        id: `aj_demo_${folio}`,
        folio: `AJ-${suc}-${folio}`,
        departamento: depto,
        sucursal: suc,
        usuario: 'Auditor demo',
        resumen: {},
        lineas,
        movimientos: lineas.filter((l) => l.diferencia !== 0).length,
        errores: [],
        created_at: creado.toISOString(),
      });
    });
  }
  return out;
}

/** Captura manual del auditor por tienda: [total, faltante, bonificación]. */
const MANUAL = {
  '3B5': [248000, 9800, 1500],
  '3B2': [210000, 7200, 0],
  '3B3': [185000, 5100, 800],
  '3B7': [160000, 3000, 0],
  '3B6': [142000, 2400, 600],
  '3B9': [175000, 1200, 0],
  FUSION: [96000, 700, 0],
};

function sembrar() {
  try {
    localStorage.setItem('pos3b_ajustes_inventario', JSON.stringify(construirAjustes()));
    const { desde, hasta } = rangoReporteInventario('mes');
    for (const [suc, [total, faltante, bon]] of Object.entries(MANUAL)) {
      const neto = Math.max(0, faltante - bon);
      const reg = {
        sucursal_id: suc,
        desde,
        hasta,
        valor_contado: total,
        total_inventario: total,
        valor_faltante: faltante,
        valor_bonificacion: bon,
        valor_faltante_neto: neto,
        valor_despues_ajuste: total - neto,
        pct_merma: Math.round((neto / total) * 10000) / 100,
        firmas: [
          { nombre: 'Ana López', usuario_id: 'u1', firmado_at: new Date().toISOString() },
          { nombre: 'Carlos Méndez', usuario_id: 'u2', firmado_at: new Date().toISOString() },
          { nombre: '', usuario_id: null, firmado_at: null },
        ],
        updated_at: new Date().toISOString(),
      };
      localStorage.setItem(claveResultadoInventario(suc, desde, hasta), JSON.stringify(reg));
    }
  } catch {
    /* ignore */
  }
}

sembrar();

/** Cliente "mudo": todo devuelve vacío para que la UI use solo datos locales. */
function crearSupabaseMudo() {
  const resultado = { data: [], error: null, count: 0 };
  const handler = {
    get(_t, prop) {
      if (prop === 'then') return (res) => Promise.resolve(resultado).then(res);
      return (..._a) => new Proxy(function () {}, handler);
    },
    apply() {
      return new Proxy(function () {}, handler);
    },
  };
  return new Proxy(function () {}, handler);
}

const user = { id: 'demo', nombre: 'Administrador demo', rol: 'Administrador' };

function Shell() {
  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg, #f0f3f8)', padding: '1rem 1.25rem' }}>
      <main className="app-content" style={{ maxWidth: 1060, margin: '0 auto' }}>
        <div id="shots-root">
          <ReporteInventario
            supabase={crearSupabaseMudo()}
            inventario={inventario}
            inventarioCompleto={inventario}
            sucursal="3B5"
            sucursalesLista={TIENDAS}
            user={user}
            cargarDatos={() => {}}
          />
        </div>
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<Shell />);
