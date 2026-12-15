import React, { useEffect, useState } from 'react';

/**
 * Lightbox a pantalla completa con zoom (tocar / botón Ampliar).
 */
export default function VisorFotoAmpliada({ src, alt = 'Foto', onCerrar }) {
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    if (!src) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onCerrar?.();
      if (e.key === '+' || e.key === '=') setZoom((z) => Math.min(3, Math.round((z + 0.5) * 10) / 10));
      if (e.key === '-') setZoom((z) => Math.max(1, Math.round((z - 0.5) * 10) / 10));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [src, onCerrar]);

  if (!src) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9800,
        background: 'rgba(15, 23, 42, 0.88)',
        display: 'flex',
        flexDirection: 'column',
      }}
      onClick={onCerrar}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.4rem',
          justifyContent: 'flex-end',
          alignItems: 'center',
          padding: '0.65rem 0.75rem',
          background: 'rgba(15, 23, 42, 0.55)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="btn btn-ghost"
          style={{ color: '#fff', borderColor: 'rgba(255,255,255,0.35)' }}
          onClick={() => setZoom((z) => Math.max(1, Math.round((z - 0.5) * 10) / 10))}
        >
          −
        </button>
        <button
          type="button"
          className="btn"
          style={{ background: '#0f766e', color: '#fff' }}
          onClick={() => setZoom((z) => (z >= 2 ? 1 : Math.min(3, Math.round((z + 0.5) * 10) / 10)))}
        >
          {zoom > 1 ? `Zoom ${zoom}× · tocar para ajustar` : 'Ampliar'}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          style={{ color: '#fff', borderColor: 'rgba(255,255,255,0.35)' }}
          onClick={() => setZoom((z) => Math.min(3, Math.round((z + 0.5) * 10) / 10))}
        >
          +
        </button>
        <button type="button" className="btn btn-ghost" style={{ color: '#fff' }} onClick={onCerrar}>
          Cerrar
        </button>
      </div>
      <div
        style={{
          flex: 1,
          overflow: 'auto',
          display: 'flex',
          alignItems: zoom > 1 ? 'flex-start' : 'center',
          justifyContent: zoom > 1 ? 'flex-start' : 'center',
          padding: '0.75rem',
          WebkitOverflowScrolling: 'touch',
        }}
        onClick={onCerrar}
      >
        <img
          src={src}
          alt={alt}
          style={{
            maxWidth: zoom === 1 ? '100%' : 'none',
            maxHeight: zoom === 1 ? 'calc(100vh - 5rem)' : 'none',
            width: zoom > 1 ? `${zoom * 100}%` : 'auto',
            height: 'auto',
            borderRadius: 8,
            boxShadow: '0 12px 40px rgba(0,0,0,0.45)',
            cursor: zoom > 1 ? 'zoom-out' : 'zoom-in',
            transition: 'width 0.15s ease',
          }}
          onClick={(e) => {
            e.stopPropagation();
            setZoom((z) => (z >= 2 ? 1 : 2));
          }}
        />
      </div>
      <p className="muted" style={{ margin: 0, padding: '0.4rem 0.75rem 0.65rem', color: '#cbd5e1', fontSize: '0.78rem', textAlign: 'center' }}>
        Toca la imagen para ampliar o reducir · pellizca o desliza si está ampliada
      </p>
    </div>
  );
}
