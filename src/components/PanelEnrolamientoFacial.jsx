import React, { useRef, useState } from 'react';
import CapturaSelfieFacial from './CapturaSelfieFacial.jsx';
import { guardarPlantillaFacial, borrarPlantillaFacial } from '../lib/facialChecador/plantillas.js';
import { MODELO_FACE_API } from '../lib/facialChecador/embedding.js';
import { descriptorDesdeArchivo } from '../lib/facialChecador/faceApi.js';

const MAX_FOTOS = 3;

const TEXTO_CONSENTIMIENTO =
  'Autorizo el tratamiento de mi imagen facial únicamente para control de asistencia (entrada/salida) en POS 3B, '
  + 'conforme a la LFPDPPP. Puedo solicitar el borrado de la plantilla al administrador. '
  + 'No se usará para otros fines.';

/**
 * Registro del rostro (una vez por empleado): 1–3 fotos subidas o tomadas con cámara + consentimiento.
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
  const [camaraAbierta, setCamaraAbierta] = useState(false);
  const [procesandoFoto, setProcesandoFoto] = useState(false);
  const [msg, setMsg] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [borrando, setBorrando] = useState(false);
  const fileRef = useRef(null);

  const agregarToma = (res) => {
    setTomas((prev) => (prev.length >= MAX_FOTOS ? prev : [...prev, { embedding: res.embedding, previewDataUrl: res.previewDataUrl }]));
  };

  const onCaptura = async (res) => {
    setMsg('');
    agregarToma(res);
    if (tomas.length + 1 >= MAX_FOTOS) setCamaraAbierta(false);
  };

  const onArchivos = async (e) => {
    const archivos = Array.from(e.target.files || []).slice(0, MAX_FOTOS - tomas.length);
    e.target.value = '';
    if (!archivos.length) return;
    setMsg('');
    setProcesandoFoto(true);
    const errores = [];
    for (const archivo of archivos) {
      const res = await descriptorDesdeArchivo(archivo);
      if (res.ok) agregarToma(res);
      else errores.push(`${archivo.name}: ${res.error}`);
    }
    setProcesandoFoto(false);
    if (errores.length) setMsg(errores.join(' '));
  };

  const guardar = async () => {
    if (!consentimiento) {
      setMsg('Marca el consentimiento para continuar.');
      return;
    }
    if (!tomas.length) {
      setMsg('Agrega al menos 1 foto del rostro.');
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
      modelo: MODELO_FACE_API,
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

  const puedeAgregar = consentimiento && tomas.length < MAX_FOTOS && !guardando;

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
            Registrar rostro
          </h3>
          <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
            {empleado.nombre || 'Empleado'} · {tomas.length}/{MAX_FOTOS} fotos
            {yaEnrolado ? ' · ya tiene rostro (se reemplazará al guardar)' : ''}
          </p>
        </div>
        {onCerrar && (
          <button type="button" className="btn btn-ghost" style={{ fontSize: '0.82rem' }} onClick={onCerrar}>
            Cerrar
          </button>
        )}
      </div>

      <p className="muted" style={{ margin: '0.65rem 0 0', fontSize: '0.82rem' }}>
        Se registra una sola vez y sirve en todas las tiendas. Basta 1 foto de frente, bien iluminada y
        sin lentes oscuros ni gorra; con 2–3 fotos distintas reconoce mejor.
      </p>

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
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '0.65rem' }}>
          {tomas.map((t, i) => (
            <img
              key={`toma-${i}`}
              src={t.previewDataUrl}
              alt={`Foto ${i + 1}`}
              width={64}
              height={64}
              style={{ borderRadius: 8, objectFit: 'cover', border: '1px solid var(--border, #ddd)' }}
            />
          ))}
          <button type="button" className="btn btn-ghost" style={{ fontSize: '0.8rem' }} onClick={() => setTomas([])}>
            Quitar fotos
          </button>
        </div>
      )}

      {tomas.length < MAX_FOTOS && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!puedeAgregar || procesandoFoto}
            onClick={() => fileRef.current?.click()}
          >
            {procesandoFoto ? 'Analizando foto…' : 'Subir foto'}
          </button>
          {!camaraAbierta && (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={!puedeAgregar || procesandoFoto}
              onClick={() => setCamaraAbierta(true)}
            >
              Tomar foto con cámara
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            style={{ display: 'none' }}
            onChange={(e) => void onArchivos(e)}
          />
        </div>
      )}

      {camaraAbierta && tomas.length < MAX_FOTOS && (
        <div style={{ marginTop: '0.75rem' }}>
          <CapturaSelfieFacial
            titulo="Foto con cámara"
            ayuda="Rostro de frente, con buena luz."
            botonLabel={`Capturar foto ${tomas.length + 1}`}
            onCaptura={onCaptura}
            onCancelar={() => setCamaraAbierta(false)}
            disabled={!consentimiento || guardando}
          />
        </div>
      )}

      {!consentimiento && (
        <p className="muted" style={{ margin: '0.5rem 0 0', fontSize: '0.82rem', color: 'var(--brand-gold)' }}>
          Marca el consentimiento para poder agregar fotos.
        </p>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.85rem' }}>
        <button
          type="button"
          className="btn btn-success"
          disabled={guardando || !consentimiento || !tomas.length}
          onClick={() => void guardar()}
        >
          {guardando ? 'Guardando…' : 'Guardar rostro'}
        </button>
        {yaEnrolado && (
          <button
            type="button"
            className="btn btn-danger"
            disabled={borrando || guardando}
            onClick={() => void borrar()}
          >
            {borrando ? 'Borrando…' : 'Borrar rostro'}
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
