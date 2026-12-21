import React, { useEffect, useMemo, useRef, useState } from 'react';
import { captionEnTiempo } from '../lib/tutorialCaption.js';

/**
 * Reproductor de tutorial en video.
 * Las letras grandes van debajo del video para que se lean en el celular,
 * además de las que ya vienen grabadas en la imagen.
 */
export default function TutorialVideo({ src, poster, captions }) {
  const ref = useRef(null);
  const lista = useMemo(() => captions || [], [captions]);
  const [texto, setTexto] = useState(() => lista[0]?.texto || '');
  const [activo, setActivo] = useState(0);

  useEffect(() => {
    setTexto(lista[0]?.texto || '');
    setActivo(0);
  }, [lista, src]);

  useEffect(() => {
    const v = ref.current;
    if (!v) return undefined;
    const sync = () => {
      const t = v.currentTime || 0;
      setTexto(captionEnTiempo(lista, t));
      let idx = 0;
      for (let i = 0; i < lista.length; i += 1) {
        if (t >= lista[i].desde) idx = i;
      }
      setActivo(idx);
    };
    v.addEventListener('timeupdate', sync);
    v.addEventListener('seeked', sync);
    v.addEventListener('loadedmetadata', sync);
    return () => {
      v.removeEventListener('timeupdate', sync);
      v.removeEventListener('seeked', sync);
      v.removeEventListener('loadedmetadata', sync);
    };
  }, [lista, src]);

  const irA = (i) => {
    const v = ref.current;
    const cap = lista[i];
    if (!v || !cap) return;
    v.currentTime = cap.desde;
    setActivo(i);
    setTexto(cap.texto);
    void v.play();
  };

  return (
    <div className="tut-video">
      <div className="tut-video__stage">
        <video
          ref={ref}
          src={src}
          poster={poster}
          controls
          playsInline
          preload="metadata"
          muted
          aria-label="Video tutorial para solicitar un Cubre turno"
        />
      </div>
      <p className="tut-video__cc" aria-live="polite">{texto}</p>
      {lista.length > 0 ? (
        <div className="tut-video__pasos" role="list">
          {lista.map((c, i) => (
            <button
              key={`${c.desde}-${c.texto}`}
              type="button"
              role="listitem"
              className={i === activo ? 'btn btn-primary' : 'btn btn-ghost'}
              onClick={() => irA(i)}
            >
              {i + 1}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
