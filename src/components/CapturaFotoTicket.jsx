import React, { useRef, useState } from 'react';
import { leerImagenProductoComoDataUrl } from '../lib/imagenProducto.js';
import { esDataUrlImagenTicket } from '../lib/comprasFotoTicket.js';
import VisorFotoAmpliada from './VisorFotoAmpliada.jsx';

/**
 * Captura / adjunta foto del ticket de proveedor.
 * En celular abre la cámara trasera (`capture=environment`);
 * en PC abre el selector de archivos (la caja suele no tener cámara).
 */
export default function CapturaFotoTicket({
  value,
  onChange,
  disabled = false,
  compact = false,
  requerida = false,
  label = 'Foto del ticket del proveedor',
}) {
  const inputRef = useRef(null);
  const [leyendo, setLeyendo] = useState(false);
  const [vista, setVista] = useState(null);
  const tiene = esDataUrlImagenTicket(value);

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLeyendo(true);
    try {
      const dataUrl = await leerImagenProductoComoDataUrl(file, {
        maxSide: 1280,
        quality: 0.78,
        maxBytes: 900 * 1024,
      });
      onChange?.(dataUrl);
    } catch (err) {
      alert(err?.message || 'No se pudo leer la foto.');
    } finally {
      setLeyendo(false);
    }
  };

  return (
    <div
      style={{
        background: tiene ? '#ecfdf5' : '#fff7ed',
        border: `1px solid ${tiene ? '#a7f3d0' : '#fed7aa'}`,
        borderRadius: 8,
        padding: compact ? '0.5rem 0.65rem' : '0.65rem 0.75rem',
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: '0.88rem', color: tiene ? '#065f46' : '#9a3412' }}>
            {label}
            {requerida && !tiene ? ' (obligatoria)' : null}
          </div>
          <p className="muted" style={{ margin: '0.2rem 0 0', fontSize: '0.78rem' }}>
            {tiene
              ? 'Listo. Toca la miniatura o «Ampliar» para verla grande.'
              : requerida
                ? 'Obligatoria: sin esta foto no se puede recibir. Usa el celular de la tienda.'
                : 'Usa el celular de la tienda para tomar la foto.'}
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' }}>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            capture="environment"
            style={{ display: 'none' }}
            onChange={(e) => void onFile(e)}
          />
          <button
            type="button"
            className="btn btn-primary"
            disabled={disabled || leyendo}
            onClick={() => inputRef.current?.click()}
          >
            {leyendo ? 'Leyendo…' : tiene ? 'Cambiar foto' : 'Tomar / subir foto'}
          </button>
          {tiene ? (
            <>
              <button type="button" className="btn btn-ghost" disabled={disabled || leyendo} onClick={() => setVista(value)}>
                Ampliar
              </button>
              {!requerida ? (
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={disabled || leyendo}
                  onClick={() => onChange?.('')}
                >
                  Quitar
                </button>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
      {tiene ? (
        <button
          type="button"
          onClick={() => setVista(value)}
          title="Tocar para ampliar"
          style={{
            display: 'block',
            marginTop: '0.55rem',
            padding: 0,
            border: '1px solid #bbf7d0',
            borderRadius: 8,
            overflow: 'hidden',
            background: '#fff',
            cursor: 'zoom-in',
            maxWidth: compact ? 160 : 220,
          }}
        >
          <img src={value} alt="Vista previa ticket" style={{ display: 'block', width: '100%', height: 'auto' }} />
        </button>
      ) : null}

      {vista ? <VisorFotoAmpliada src={vista} alt="Ticket del proveedor" onCerrar={() => setVista(null)} /> : null}
    </div>
  );
}
