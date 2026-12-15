import React, { useEffect, useRef, useState } from 'react';
import { BtnLabel } from '../components/Icon.jsx';
import { etiquetaTienda } from '../constants/sucursales.js';
import {
  canalTicketRecepcion,
  comprimirFotoTicket,
  enviarFotoTicketRecepcion,
} from '../lib/comprasTicketFoto.js';

/**
 * Modo teléfono: captura la foto del ticket del proveedor y la manda a Compras
 * (recepción) en la PC con el mismo PIN + sucursal — como Escáner caja, pero con foto.
 */
export default function TicketRecepcionMovil({ supabase, user, sucursal, onVolver }) {
  const inputRef = useRef(null);
  const [preview, setPreview] = useState('');
  const [msg, setMsg] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [okCount, setOkCount] = useState(0);
  const [ultimoAt, setUltimoAt] = useState(null);

  useEffect(() => {
    setMsg(
      `Canal: ${canalTicketRecepcion(sucursal, user?.id)}. Abre Compras → recepción en la computadora con el mismo PIN.`,
    );
  }, [sucursal, user?.id]);

  const onElegirFoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMsg('Comprimiendo foto…');
    try {
      const dataUrl = await comprimirFotoTicket(file);
      setPreview(dataUrl);
      setMsg('Foto lista. Pulsa Enviar a recepción.');
    } catch (err) {
      setPreview('');
      setMsg(err?.message || 'No se pudo leer la foto.');
    }
  };

  const enviar = async () => {
    if (!preview || enviando) return;
    setEnviando(true);
    setMsg('');
    const res = await enviarFotoTicketRecepcion(supabase, {
      sucursal,
      userId: user?.id,
      usuarioNombre: user?.nombre,
      dataUrl: preview,
    });
    setEnviando(false);
    if (!res.ok) {
      setMsg(res.error || 'No se envió.');
      return;
    }
    setOkCount((n) => n + 1);
    setUltimoAt(new Date());
    setPreview('');
    setMsg('Foto enviada a Compras · recepción. Ya puedes verla en la PC.');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', maxWidth: 480, margin: '0 auto' }}>
      <div>
        <h2 style={{ margin: 0, color: 'var(--brand-blue)' }}>Ticket recepción</h2>
        <p className="muted" style={{ margin: '0.35rem 0 0' }}>
          {etiquetaTienda(sucursal)} · {user?.nombre || 'Cajero'} · la foto llega a Compras en la PC
        </p>
      </div>

      <div
        className="card"
        style={{
          background: 'linear-gradient(145deg, #f8fafc, #eef4fb)',
          border: '1px solid var(--border)',
        }}
      >
        <p style={{ margin: '0 0 0.75rem', fontSize: '0.92rem' }}>
          1. En la computadora, inicia sesión con el <strong>mismo PIN</strong> y abre{' '}
          <strong>Compras</strong> → recepción del pedido.
          <br />
          2. Aquí toma la foto del ticket del proveedor (no captures cantidades en el celular).
        </p>

        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          capture="environment"
          style={{ display: 'none' }}
          onChange={(e) => void onElegirFoto(e)}
        />

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => inputRef.current?.click()}
            disabled={enviando}
          >
            <BtnLabel icon="scan">{preview ? 'Tomar otra foto' : 'Tomar foto del ticket'}</BtnLabel>
          </button>
          {preview ? (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setPreview('');
                setMsg('Foto descartada.');
              }}
              disabled={enviando}
            >
              Descartar
            </button>
          ) : null}
        </div>

        {preview ? (
          <div style={{ marginTop: '0.85rem' }}>
            <img
              src={preview}
              alt="Vista previa del ticket"
              style={{
                width: '100%',
                maxHeight: 360,
                objectFit: 'contain',
                borderRadius: 10,
                border: '1px solid var(--border)',
                background: '#fff',
              }}
            />
            <button
              type="button"
              className="btn btn-success"
              style={{ width: '100%', marginTop: '0.75rem' }}
              disabled={enviando}
              onClick={() => void enviar()}
            >
              <BtnLabel icon="scan">{enviando ? 'Enviando…' : 'Enviar a recepción'}</BtnLabel>
            </button>
          </div>
        ) : null}
      </div>

      {msg && <p style={{ margin: 0, color: 'var(--brand-blue)' }}>{msg}</p>}

      {okCount > 0 && (
        <div className="card">
          <div className="muted" style={{ fontSize: '0.75rem', textTransform: 'uppercase' }}>
            Enviadas en esta sesión
          </div>
          <div style={{ fontWeight: 700, marginTop: 4 }}>{okCount} foto(s)</div>
          {ultimoAt && (
            <div className="muted" style={{ marginTop: 6 }}>
              Última: {ultimoAt.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}
            </div>
          )}
        </div>
      )}

      {onVolver && (
        <button type="button" className="btn btn-ghost" onClick={onVolver}>
          Salir
        </button>
      )}
    </div>
  );
}
