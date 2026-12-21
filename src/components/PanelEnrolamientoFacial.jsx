import React, { useState } from 'react';
import CapturaSelfieFacial from './CapturaSelfieFacial.jsx';
import { guardarPlantillaFacial, borrarPlantillaFacial } from '../lib/facialChecador/plantillas.js';
import { MODELO_FACE_GRAY32 } from '../lib/facialChecador/embedding.js';

const TEXTO_CONSENTIMIENTO =
  'Autorizo el tratamiento de mi imagen facial únicamente para control de asistencia (entrada/salida) en POS 3B, '
  + 'conforme a la LFPDPPP. Puedo solicitar el borrado de la plantilla al administrador. '
  + 'No se usará para otros fines.';

/**
 * Enrolamiento RH: 2–3 selfies + consentimiento.
 * @param {{
 *   supabase: object,
 *   empleado: { id: string, nombre?: string },
 *   actor?: { id?: string, nombre?: string },
 *   yaEnrolado?: boolean,
 *   onGuardado?: (plantilla: object) => void,
 *   onBorrado?: () => void,
 *   onCerrar?: () => void,
 * }} props
 */
export default function PanelEnrolamientoFacial({
  supabase,
  empleado,
  actor,
  yaEnrolado = false,
  onGuardado,
  onBorrado,
  onCerrar,
}) {
  const [consentimiento, setConsentimiento] = useState(false);
  const [tomas, setTomas] = useState([]); // { embedding, previewDataUrl }
  const [msg, setMsg] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [borrando, setBorrando] = useState(false);

  const meta = `${tomas.length}/3 selfies`;

  const onCaptura = async (res) => {
    setMsg('');
    setTomas((prev) => {
      if (prev.length >= 3) return prev;
      return [...prev, { embedding: res.embedding, previewDataUrl: res.previewDataUrl }];
    });
  };

  const guardar = async () => {
    if (!consentimiento) {
      setMsg('Marca el consentimiento para continuar.');
      return;
    }
    if (tomas.length < 2) {
      setMsg('Captura al menos 2 selfies (máximo 3).');
      return;
    }
    setGuardando(true);
    setMsg('');
    const res = await guardarPlantillaFacial(supabase, {
      usuarioId: empleado.id,
      embeddings: tomas.map((t) => t.embedding),
      previewDataUrl: tomas[0]?.previewDataUrl,
      consentimientoAt: new Date().toISOString(),
      enrolledBy: actor?.id || null,
      modelo: MODELO_FACE_GRAY32,
    });
    setGuardando(false);
    if (!res.ok) {
      setMsg(res.error || 'No se pudo guardar.');
      return;
    }
    setMsg('Rostro registrado.');
    onGuardado?.(res.plantilla);
  };

  const borrar = async () => {
    if (!confirm(`¿Borrar plantilla facial de ${empleado.nombre || 'este empleado'}?`)) return;
    setBorrando(true);
    setMsg('');
    const res = await borrarPlantillaFacial(supabase, empleado.id);
    setBorrando(false);
    if (!res.ok) {
      setMsg(res.error || 'No se pudo borrar.');
      return;
    }
    setTomas([]);
    setConsentimiento(false);
    setMsg('Plantilla borrada.');
    onBorrado?.();
  };

  return (
    <div
      className="card"
      style={{
        borderLeft: '4px solid var(--brand-blue)',
        maxWidth: 480,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
        <div>
          <h3 style={{ margin: '0 0 0.25rem', color: 'var(--brand-blue)' }}>
            Enrolamiento facial
          </h3>
          <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
            {empleado.nombre || 'Empleado'} · {meta}
            {yaEnrolado ? ' · ya tiene plantilla (se reemplazará al guardar)' : ''}
          </p>
        </div>
        {onCerrar && (
          <button type="button" className="btn btn-ghost" style={{ fontSize: '0.82rem' }} onClick={onCerrar}>
            Cerrar
          </button>
        )}
      </div>

      <label
        style={{
          display: 'flex',
          gap: '0.55rem',
          alignItems: 'flex-start',
          margin: '0.85rem 0',
          fontSize: '0.88rem',
          lineHeight: 1.45,
        }}
      >
        <input
          type="checkbox"
          checked={consentimiento}
          onChange={(e) => setConsentimiento(e.target.checked)}
          style={{ marginTop: 3 }}
        />
        <span>{TEXTO_CONSENTIMIENTO}</span>
      </label>

      {tomas.length > 0 && (
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '0.65rem' }}>
          {tomas.map((t, i) => (
            <img
              key={`toma-${i}`}
              src={t.previewDataUrl}
              alt={`Selfie ${i + 1}`}
              width={64}
              height={64}
              style={{ borderRadius: 8, objectFit: 'cover', border: '1px solid var(--border, #ddd)' }}
            />
          ))}
          {tomas.length > 0 && tomas.length < 3 && (
            <button
              type="button"
              className="btn btn-ghost"
              style={{ fontSize: '0.8rem' }}
              onClick={() => setTomas([])}
            >
              Reiniciar tomas
            </button>
          )}
        </div>
      )}

      {tomas.length < 3 && (
        <CapturaSelfieFacial
          titulo={tomas.length === 0 ? 'Primera selfie' : tomas.length === 1 ? 'Segunda selfie' : 'Tercera selfie (opcional)'}
          ayuda="Usa la cámara frontal. Evita gorras/lentes oscuros si es posible."
          botonLabel={tomas.length < 2 ? `Capturar selfie ${tomas.length + 1}` : 'Capturar selfie extra'}
          onCaptura={onCaptura}
          disabled={!consentimiento || guardando}
        />
      )}

      {!consentimiento && (
        <p className="muted" style={{ margin: '0.5rem 0 0', fontSize: '0.82rem', color: 'var(--brand-gold)' }}>
          Marca el consentimiento para habilitar la cámara de enrolamiento.
        </p>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.85rem' }}>
        <button
          type="button"
          className="btn btn-success"
          disabled={guardando || !consentimiento || tomas.length < 2}
          onClick={() => void guardar()}
        >
          {guardando ? 'Guardando…' : 'Guardar plantilla'}
        </button>
        {yaEnrolado && (
          <button
            type="button"
            className="btn btn-danger"
            disabled={borrando || guardando}
            onClick={() => void borrar()}
          >
            {borrando ? 'Borrando…' : 'Borrar plantilla'}
          </button>
        )}
      </div>

      {msg && (
        <p
          style={{
            margin: '0.75rem 0 0',
            fontSize: '0.88rem',
            color: /registrado|borrada/i.test(msg) ? 'var(--brand-green, #15803d)' : 'var(--brand-red)',
          }}
        >
          {msg}
        </p>
      )}
    </div>
  );
}
