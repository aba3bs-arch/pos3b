import React, { useEffect, useRef, useState } from 'react';
import {
  abrirStreamSelfie,
  capturarSelfieEmbedding,
  detenerStream,
} from '../lib/facialChecador/captura.js';
import { cargarFaceApi } from '../lib/facialChecador/faceApi.js';

/**
 * Vista de cámara frontal + captura de embedding.
 * @param {{
 *   titulo?: string,
 *   ayuda?: string,
 *   botonLabel?: string,
 *   onCaptura: (res: { embedding: number[], previewDataUrl: string, modelo: string, dim: number }) => void | Promise<void>,
 *   onCancelar?: () => void,
 *   disabled?: boolean,
 * }} props
 */
export default function CapturaSelfieFacial({
  titulo = 'Selfie',
  ayuda = 'Mira de frente a la cámara con buena luz.',
  botonLabel = 'Capturar',
  onCaptura,
  onCancelar,
  disabled = false,
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [listo, setListo] = useState(false);
  const [error, setError] = useState('');
  const [capturando, setCapturando] = useState(false);
  const [modeloListo, setModeloListo] = useState(false);

  useEffect(() => {
    let vivo = true;
    cargarFaceApi()
      .then(() => {
        if (vivo) setModeloListo(true);
      })
      .catch(() => {
        if (vivo) setError('No se pudo cargar el reconocimiento facial. Revisa la conexión e intenta de nuevo.');
      });
    return () => {
      vivo = false;
    };
  }, []);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const stream = await abrirStreamSelfie();
        if (!vivo) {
          detenerStream(stream);
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }
        setListo(true);
      } catch (e) {
        if (!vivo) return;
        const nombre = String(e?.name || '');
        if (/NotFound|Overconstrained/i.test(nombre)) {
          setError('Este equipo no tiene cámara. Marca en el celular de la tienda o conecta una webcam.');
        } else if (/NotAllowed|Security/i.test(nombre)) {
          setError('Permiso de cámara denegado. Permite la cámara en el navegador e intenta de nuevo.');
        } else if (/NotReadable/i.test(nombre)) {
          setError('La cámara está ocupada por otra aplicación. Ciérrala e intenta de nuevo.');
        } else {
          setError(e?.message || 'No se pudo abrir la cámara.');
        }
      }
    })();
    return () => {
      vivo = false;
      detenerStream(streamRef.current);
      streamRef.current = null;
    };
  }, []);

  const capturar = async () => {
    if (capturando || disabled) return;
    setCapturando(true);
    setError('');
    try {
      const res = await capturarSelfieEmbedding(videoRef.current);
      if (!res.ok) {
        setError(res.error || 'No se pudo capturar.');
        return;
      }
      await onCaptura?.({
        embedding: res.embedding,
        previewDataUrl: res.previewDataUrl || '',
        modelo: res.modelo,
        dim: res.dim,
      });
    } catch (e) {
      setError(e?.message || 'Error al capturar.');
    } finally {
      setCapturando(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
      <div>
        <strong style={{ color: 'var(--brand-blue)' }}>{titulo}</strong>
        <p className="muted" style={{ margin: '0.25rem 0 0', fontSize: '0.85rem' }}>{ayuda}</p>
      </div>
      <div
        style={{
          position: 'relative',
          borderRadius: 12,
          overflow: 'hidden',
          background: '#111',
          aspectRatio: '3 / 4',
          maxHeight: 360,
          width: '100%',
          maxWidth: 320,
        }}
      >
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            transform: 'scaleX(-1)',
          }}
        />
        {!listo && !error && (
          <div
            className="muted"
            style={{
              position: 'absolute',
              inset: 0,
              display: 'grid',
              placeItems: 'center',
              color: '#ddd',
              fontSize: '0.9rem',
            }}
          >
            Abriendo cámara…
          </div>
        )}
        {listo && !modeloListo && !error && (
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              padding: '0.4rem',
              textAlign: 'center',
              background: 'rgba(0,0,0,0.55)',
              color: '#fff',
              fontSize: '0.8rem',
            }}
          >
            Cargando reconocimiento facial…
          </div>
        )}
      </div>
      {error && (
        <p style={{ margin: 0, color: 'var(--brand-red)', fontSize: '0.88rem' }}>{error}</p>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!listo || !modeloListo || capturando || disabled}
          onClick={() => void capturar()}
        >
          {capturando ? 'Procesando…' : botonLabel}
        </button>
        {onCancelar && (
          <button type="button" className="btn btn-ghost" disabled={capturando} onClick={onCancelar}>
            Cancelar
          </button>
        )}
      </div>
    </div>
  );
}
