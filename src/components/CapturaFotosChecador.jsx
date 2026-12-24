import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CAPTURA_ALTO,
  CAPTURA_ANCHO,
  FOTOS_CHECADOR_REQUERIDAS,
  GUIA_SILUETA_PATH,
  GUIA_VIEWBOX,
} from '../lib/fotosChecador.js';
import { cargarDetectorRostro, revisarFotoChecador } from '../lib/detectorRostro.js';

/** Dibuja la fuente recortada a 3:4 (como object-fit: cover), en espejo si es cámara frontal. */
function recortarA34(fuente, anchoFuente, altoFuente, { espejo = false } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = CAPTURA_ANCHO;
  canvas.height = CAPTURA_ALTO;
  const ctx = canvas.getContext('2d');
  const objetivo = CAPTURA_ANCHO / CAPTURA_ALTO;
  let sw = anchoFuente;
  let sh = altoFuente;
  if (anchoFuente / altoFuente > objetivo) sw = altoFuente * objetivo;
  else sh = anchoFuente / objetivo;
  const sx = (anchoFuente - sw) / 2;
  const sy = (altoFuente - sh) / 2;
  if (espejo) {
    ctx.translate(CAPTURA_ANCHO, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(fuente, sx, sy, sw, sh, 0, 0, CAPTURA_ANCHO, CAPTURA_ALTO);
  return canvas;
}

function SiluetaGuia({ color = '#e11d48' }) {
  return (
    <svg
      viewBox={`0 0 ${GUIA_VIEWBOX.w} ${GUIA_VIEWBOX.h}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
    >
      <path d={GUIA_SILUETA_PATH} fill="none" stroke="rgba(0,0,0,0.35)" strokeWidth="7" strokeLinecap="round" />
      <path d={GUIA_SILUETA_PATH} fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

function cargarImagenArchivo(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo leer la imagen.'));
    };
    img.src = url;
  });
}

/**
 * Captura obligatoria de 2 fotos de rostro (para el reloj checador).
 * Cada foto se revisa: legible + un solo rostro dentro de la silueta.
 */
export default function CapturaFotosChecador({ fotos, onChange, onInteraccion }) {
  const lista = Array.from({ length: FOTOS_CHECADOR_REQUERIDAS }, (_, i) => (fotos || [])[i] || '');
  const siguiente = lista.findIndex((f) => !f);
  const completas = siguiente === -1;

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fileRef = useRef(null);
  const [slot, setSlot] = useState(siguiente === -1 ? 0 : siguiente);
  const [camara, setCamara] = useState('apagada'); // apagada | abriendo | activa | sin_acceso
  const [revisando, setRevisando] = useState(false);
  const [error, setError] = useState('');
  const [ultimaOk, setUltimaOk] = useState('');

  const detenerCamara = useCallback(() => {
    const s = streamRef.current;
    if (s) s.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  useEffect(() => {
    void cargarDetectorRostro().catch(() => {});
    return () => detenerCamara();
  }, [detenerCamara]);

  const abrirCamara = async (indice) => {
    onInteraccion?.();
    setError('');
    setUltimaOk('');
    setSlot(indice);
    if (streamRef.current) {
      setCamara('activa');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamara('sin_acceso');
      return;
    }
    setCamara('abriendo');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 1280 } },
        audio: false,
      });
      streamRef.current = stream;
      setCamara('activa');
    } catch {
      setCamara('sin_acceso');
      setError('No se pudo abrir la cámara. Da permiso de cámara al navegador o usa «Tomar con la cámara del celular».');
    }
  };

  useEffect(() => {
    if (camara !== 'activa' || !videoRef.current || !streamRef.current) return;
    const v = videoRef.current;
    if (v.srcObject !== streamRef.current) {
      v.srcObject = streamRef.current;
      void v.play().catch(() => {});
    }
  }, [camara]);

  const guardarSiValida = async (canvas) => {
    setRevisando(true);
    setError('');
    setUltimaOk('');
    try {
      const r = await revisarFotoChecador(canvas);
      if (!r.ok) {
        setError(r.error || 'La foto no es válida. Tómala de nuevo.');
        return false;
      }
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      const next = [...lista];
      next[slot] = dataUrl;
      onChange(next);
      setUltimaOk(`Foto ${slot + 1} lista.`);
      const pendiente = next.findIndex((f) => !f);
      if (pendiente === -1) {
        detenerCamara();
        setCamara('apagada');
      } else {
        setSlot(pendiente);
      }
      return true;
    } finally {
      setRevisando(false);
    }
  };

  const tomarFoto = async () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth || revisando) return;
    const canvas = recortarA34(v, v.videoWidth, v.videoHeight, { espejo: true });
    await guardarSiValida(canvas);
  };

  const onArchivo = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!String(file.type || '').startsWith('image/')) {
      setError('El archivo debe ser una foto.');
      return;
    }
    try {
      const { img, url } = await cargarImagenArchivo(file);
      const canvas = recortarA34(img, img.naturalWidth, img.naturalHeight);
      URL.revokeObjectURL(url);
      await guardarSiValida(canvas);
    } catch (err) {
      setError(err?.message || 'No se pudo procesar la foto.');
    }
  };

  const repetir = (i) => {
    const next = [...lista];
    next[i] = '';
    onChange(next);
    void abrirCamara(i);
  };

  const mostrarVideo = camara === 'activa' || camara === 'abriendo';

  return (
    <div style={{ display: 'grid', gap: '0.75rem' }}>
      <div
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: 300,
          margin: '0 auto',
          aspectRatio: '3 / 4',
          borderRadius: 14,
          overflow: 'hidden',
          background: '#111',
          display: mostrarVideo ? 'block' : 'none',
        }}
      >
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }}
        />
        <SiluetaGuia />
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            padding: '0.4rem 0.5rem',
            background: 'rgba(0,0,0,0.55)',
            color: '#fff',
            fontSize: '0.78rem',
            textAlign: 'center',
          }}
        >
          Foto {slot + 1} de {FOTOS_CHECADOR_REQUERIDAS} · cara y hombros dentro de la silueta
        </div>
      </div>

      {mostrarVideo && (
        <div style={{ display: 'flex', gap: '0.4rem', justifyContent: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-gold"
            disabled={revisando || camara !== 'activa'}
            onClick={() => void tomarFoto()}
          >
            {revisando ? 'Revisando foto…' : camara === 'abriendo' ? 'Abriendo cámara…' : `Tomar foto ${slot + 1}`}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={revisando}
            onClick={() => {
              detenerCamara();
              setCamara('apagada');
            }}
          >
            Cerrar cámara
          </button>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.6rem' }}>
        {lista.map((f, i) => (
          <div key={i} style={{ display: 'grid', gap: '0.35rem', justifyItems: 'center' }}>
            <div
              style={{
                position: 'relative',
                width: '100%',
                maxWidth: 150,
                aspectRatio: '3 / 4',
                borderRadius: 10,
                overflow: 'hidden',
                background: 'var(--bg-muted, #f3f4f6)',
                border: f ? '2px solid #15803d' : `2px dashed ${slot === i && mostrarVideo ? '#e11d48' : 'var(--border, #ccc)'}`,
              }}
            >
              {f ? (
                <img src={f} alt={`Foto ${i + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <>
                  <SiluetaGuia color="#9ca3af" />
                  <div className="muted" style={{ position: 'absolute', inset: 'auto 0 0.4rem', textAlign: 'center', fontSize: '0.75rem' }}>
                    Foto {i + 1} pendiente
                  </div>
                </>
              )}
            </div>
            {f ? (
              <button type="button" className="btn btn-ghost btn-sm" disabled={revisando} onClick={() => repetir(i)}>
                Repetir foto {i + 1}
              </button>
            ) : (
              !mostrarVideo && (
                <button type="button" className="btn btn-gold btn-sm" disabled={revisando} onClick={() => void abrirCamara(i)}>
                  Tomar foto {i + 1}
                </button>
              )
            )}
          </div>
        ))}
      </div>

      {camara === 'sin_acceso' && !completas && (
        <div style={{ display: 'grid', gap: '0.4rem', justifyItems: 'center' }}>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="user"
            style={{ display: 'none' }}
            onChange={(e) => void onArchivo(e)}
          />
          <button type="button" className="btn btn-gold" disabled={revisando} onClick={() => fileRef.current?.click()}>
            {revisando ? 'Revisando foto…' : `Tomar foto ${slot + 1} con la cámara del celular`}
          </button>
          <span className="muted" style={{ fontSize: '0.78rem', textAlign: 'center' }}>
            Tómala de frente, con la cara al centro y los hombros visibles, como en la silueta.
          </span>
        </div>
      )}

      {ultimaOk && !error && (
        <p style={{ color: '#15803d', margin: 0, fontSize: '0.88rem', textAlign: 'center' }}>{ultimaOk}</p>
      )}
      {error && (
        <p style={{ color: 'var(--danger, #b91c1c)', margin: 0, fontSize: '0.9rem', textAlign: 'center' }}>{error}</p>
      )}
    </div>
  );
}
