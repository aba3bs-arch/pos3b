import React, { useEffect, useMemo, useRef, useState } from 'react';
import { VentanaFlotante } from './PortalFlotante.jsx';
import CampoCodigo from './CampoCodigo.jsx';
import Icon from './Icon.jsx';
import { productoPorCodigoExacto } from '../lib/buscarProductoTexto.js';
import { precioVentaParaCaja } from '../lib/productoForm.js';
import { registrarConsultaPrecio } from '../lib/proyeccionFaltante.js';

export default function ChecadorPreciosModal({ abierto, onClose, inventario, supabase, sucursal, user }) {
  const [codigo, setCodigo] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    if (!abierto) return undefined;
    setCodigo('');
    const t = setTimeout(() => inputRef.current?.focus?.(), 50);
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [abierto, onClose]);

  const producto = useMemo(() => {
    const t = codigo.trim();
    if (!t) return null;
    return productoPorCodigoExacto(inventario, t);
  }, [codigo, inventario]);

  useEffect(() => {
    if (!abierto || !producto || !sucursal) return undefined;
    const t = setTimeout(() => {
      void registrarConsultaPrecio(supabase, {
        sucursal,
        user,
        producto_id: producto.id,
        nombre: producto.nombre,
        precio: precioVentaParaCaja(producto),
        stock: producto.stock,
      });
    }, 400);
    return () => clearTimeout(t);
  }, [abierto, producto?.id, sucursal, supabase, user]);

  if (!abierto) return null;

  return (
    <VentanaFlotante abierto onClose={onClose} labelledBy="checar-precios-titulo">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
        <h3 id="checar-precios-titulo" style={{ margin: 0, color: 'var(--brand-blue)' }}>Checar precios</h3>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Cerrar">
          <Icon name="x" size={16} />
        </button>
      </div>
      <CampoCodigo
        value={codigo}
        onChange={(e) => setCodigo(e.target.value)}
        onKeyDown={(e) => {
          // Lector USB termina con Enter: seleccionar para que el siguiente escaneo reemplace el código.
          if (e.key === 'Enter') {
            e.preventDefault();
            e.currentTarget.select();
          }
        }}
        inputRef={inputRef}
        placeholder="Código de barras…"
        tituloCamara="Checar precios"
      />
      {producto && (
        <div style={{ marginTop: '0.75rem' }}>
          <div style={{ fontWeight: 600 }}>{producto.nombre}</div>
          <div style={{ color: 'var(--brand-green, #2e7d32)', fontSize: '16px', fontWeight: 700, marginTop: '0.25rem' }}>
            ${Number(precioVentaParaCaja(producto) || 0).toFixed(2)} MXN
          </div>
        </div>
      )}
      {!producto && codigo.trim() && (
        <p style={{ marginTop: '0.75rem', marginBottom: 0, color: 'var(--brand-red)' }}>Producto no encontrado.</p>
      )}
    </VentanaFlotante>
  );
}
