import React, { useState } from 'react';
import PortalFlotante from '../PortalFlotante.jsx';
import { fmtCorte } from '../../lib/corteContabilidad/useCorteContabilidad.js';
import { datosImpresionDesdeHistorial, imprimirCorteContabilidad } from '../../lib/impresionCorteContabilidad.js';
import { etiquetaTipoCierre, nombreQuienCerroORecolecto } from '../../lib/corteContabilidad/permisos.js';
import { esCierreGeneralAbarrotes } from '../../lib/corteContabilidad/calc.js';

const COLUMNAS_RESERVADAS = new Set(['tipo', 'usuario', 'cajero', 'quien']);

/**
 * Historial de cierres: imprimir, editar, papelera (quién borró) y restaurar.
 */
export default function CorteHistorialImpresion({
  historial,
  historialEliminados = [],
  modulo,
  columnasExtra = [],
  puedeEliminar = false,
  puedeEditar = false,
  onEliminar,
  onGuardarEdicion,
  onRestaurar,
}) {
  const [editando, setEditando] = useState(null);
  const [form, setForm] = useState({ ventas: '', caja_actual: '', comentarios: '', folio: '', descuento_nomina: '' });
  const [guardando, setGuardando] = useState(false);
  const filas = (historial || []).filter((h) => !esCierreGeneralAbarrotes(h));
  const papelera = (historialEliminados || []).filter((h) => !esCierreGeneralAbarrotes(h));
  const extras = (columnasExtra || []).filter((c) => !COLUMNAS_RESERVADAS.has(c.key));

  const imprimirHistorial = (h) => {
    imprimirCorteContabilidad(datosImpresionDesdeHistorial(h, modulo));
  };

  const abrirEditar = (h) => {
    setEditando(h);
    setForm({
      ventas: h.ventas != null ? String(h.ventas) : '',
      caja_actual: h.caja_actual != null ? String(h.caja_actual) : '',
      comentarios: String(h.detalle?.comentarios || h.comentarios || ''),
      folio: String(h.folio || ''),
      descuento_nomina: '',
    });
  };

  const guardar = async () => {
    if (!editando || !onGuardarEdicion) return;
    setGuardando(true);
    const descuento = Number(form.descuento_nomina) || 0;
    const r = await onGuardarEdicion(editando.id, {
      ventas: Number(form.ventas) || 0,
      caja_actual: Number(form.caja_actual) || 0,
      folio: String(form.folio || '').trim() || editando.folio,
      comentarios: String(form.comentarios || '').trim(),
      ...(descuento > 0 ? { ajuste_nomina: descuento } : {}),
    });
    setGuardando(false);
    if (r && r.ok === false) return alert(r.error || 'No se pudo guardar.');
    setEditando(null);
  };

  const vacioActivos = !filas.length;
  const vacioPapelera = !papelera.length;
  const descuentoNomina = Number(form.descuento_nomina) || 0;
  const cajaAlGuardar = Math.round(((Number(form.caja_actual) || 0) - (descuentoNomina > 0 ? descuentoNomina : 0)) * 100) / 100;
  if (vacioActivos && (!puedeEliminar || vacioPapelera)) return null;

  return (
    <>
      {!vacioActivos && (
        <div className="card">
          <h4 style={{ margin: '0 0 0.5rem' }}>Últimos cierres</h4>
          <p className="muted" style={{ margin: '0 0 0.5rem', fontSize: '0.78rem' }}>
            Historial operativo (aún no archivados). Tras el plazo de Archivo, el admin usa Archivar en el módulo Archivo.
            {modulo === 'abarrotes' ? ' El corte general (CGA) no aparece aquí y no cambia la caja del siguiente cierre.' : ''}
            {(puedeEditar || puedeEliminar) ? ' ' : ''}
            {puedeEditar ? 'Puede editar montos de un cierre guardado. ' : ''}
            {puedeEliminar ? 'Al borrar, el cierre pasa a la papelera y se puede recuperar (solo administrador).' : ''}
          </p>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Tipo</th>
                  <th>Cerró / Recolectó</th>
                  {extras.map((c) => (
                    <th key={c.key}>{c.label}</th>
                  ))}
                  <th>Folio</th>
                  <th>Ventas</th>
                  <th>Caja</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filas.map((h) => (
                  <tr key={h.id}>
                    <td>{h.created_at ? new Date(h.created_at).toLocaleString() : '—'}</td>
                    <td>{etiquetaTipoCierre(h.detalle)}</td>
                    <td>{nombreQuienCerroORecolecto(h)}</td>
                    {extras.map((c) => (
                      <td key={c.key}>{c.render ? c.render(h) : h[c.key]}</td>
                    ))}
                    <td>{h.folio}</td>
                    <td>{fmtCorte(h.ventas)}</td>
                    <td>{fmtCorte(h.caja_actual)}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ padding: '0.2rem 0.45rem', fontSize: '0.75rem' }}
                        onClick={() => imprimirHistorial(h)}
                      >
                        {h?.detalle?.tipo_cierre === 'cierre_diario'
                          ? 'Imprimir recibo'
                          : h?.detalle?.tipo_cierre === 'recoleccion' || h?.detalle?.tipo_cierre === 'recoleccion_temporal'
                            ? 'Reimprimir'
                            : 'Imprimir'}
                      </button>
                      {puedeEditar && onGuardarEdicion && (
                        <button
                          type="button"
                          className="btn btn-ghost"
                          style={{ padding: '0.2rem 0.45rem', fontSize: '0.75rem', marginLeft: '0.25rem' }}
                          onClick={() => abrirEditar(h)}
                        >
                          Editar
                        </button>
                      )}
                      {puedeEliminar && onEliminar && (
                        <button
                          type="button"
                          className="btn btn-ghost"
                          style={{ padding: '0.2rem 0.45rem', fontSize: '0.75rem', color: 'var(--danger)', marginLeft: '0.25rem' }}
                          onClick={() => onEliminar(h.id, { folio: h.folio })}
                          title="Mover a papelera"
                        >
                          Borrar
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {editando && (
            <PortalFlotante>
            <div
              className="modal-backdrop"
              style={{
                position: 'fixed',
                inset: 0,
                background: 'rgba(0,0,0,0.45)',
                zIndex: 80,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '1rem',
              }}
              onClick={() => !guardando && setEditando(null)}
              role="presentation"
            >
              <div
                className="card"
                style={{ maxWidth: 420, width: '100%', margin: 0 }}
                onClick={(e) => e.stopPropagation()}
                role="dialog"
                aria-label="Editar cierre"
              >
                <h4 style={{ marginTop: 0 }}>Editar cierre {editando.folio || ''}</h4>
                <p className="muted" style={{ fontSize: '0.8rem', marginTop: 0 }}>
                  Tipo: {etiquetaTipoCierre(editando.detalle)} · {nombreQuienCerroORecolecto(editando)} · {editando.created_at ? new Date(editando.created_at).toLocaleString() : '—'}
                </p>
                <label className="muted" style={{ display: 'block', marginBottom: '0.65rem' }}>
                  Folio
                  <input className="input" style={{ marginTop: '0.35rem' }} value={form.folio} onChange={(e) => setForm({ ...form, folio: e.target.value })} />
                </label>
                <label className="muted" style={{ display: 'block', marginBottom: '0.65rem' }}>
                  Ventas
                  <input
                    className="input"
                    type="number"
                    step="0.01"
                    style={{ marginTop: '0.35rem' }}
                    value={form.ventas}
                    onChange={(e) => setForm({ ...form, ventas: e.target.value })}
                  />
                </label>
                <label className="muted" style={{ display: 'block', marginBottom: '0.65rem' }}>
                  Caja
                  <input
                    className="input"
                    type="number"
                    step="0.01"
                    style={{ marginTop: '0.35rem' }}
                    value={form.caja_actual}
                    onChange={(e) => setForm({ ...form, caja_actual: e.target.value })}
                  />
                </label>
                {modulo === 'abarrotes' && (
                  <label className="muted" style={{ display: 'block', marginBottom: '0.65rem' }}>
                    Nómina a descontar de esta caja
                    <input
                      className="input"
                      type="number"
                      min="0"
                      step="0.01"
                      style={{ marginTop: '0.35rem' }}
                      value={form.descuento_nomina}
                      onChange={(e) => setForm({ ...form, descuento_nomina: e.target.value })}
                      placeholder="0.00"
                    />
                    <span style={{ display: 'block', marginTop: '0.35rem', fontSize: '0.78rem' }}>
                      Caja que se guardará en {editando.folio || 'este folio'}: {fmtCorte(cajaAlGuardar)}.
                      {' '}Solo cambia este cierre. El cierre siguiente y la caja abierta se quedan igual.
                    </span>
                  </label>
                )}
                <label className="muted" style={{ display: 'block', marginBottom: '0.75rem' }}>
                  Comentarios
                  <textarea
                    className="input"
                    rows={3}
                    style={{ marginTop: '0.35rem', resize: 'vertical' }}
                    value={form.comentarios}
                    onChange={(e) => setForm({ ...form, comentarios: e.target.value })}
                    placeholder={modulo === 'abarrotes' ? 'Ej. Nómina de Esthela, no venía en este cierre' : ''}
                  />
                </label>
                <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                  <button type="button" className="btn btn-ghost" disabled={guardando} onClick={() => setEditando(null)}>
                    Cancelar
                  </button>
                  <button type="button" className="btn btn-primary" disabled={guardando} onClick={guardar}>
                    {guardando ? 'Guardando…' : 'Guardar'}
                  </button>
                </div>
              </div>
            </div>
            </PortalFlotante>
          )}
        </div>
      )}

      {puedeEliminar && !vacioPapelera && (
        <div className="card" style={{ marginTop: '0.75rem' }}>
          <h4 style={{ margin: '0 0 0.5rem' }}>Cortes eliminados</h4>
          <p className="muted" style={{ margin: '0 0 0.5rem', fontSize: '0.78rem' }}>
            Papelera con rastro de quién borró cada cierre. Puedes restaurarlo.
          </p>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Borrado</th>
                  <th>Borrado por</th>
                  <th>Fecha original</th>
                  <th>Cerró / Recolectó</th>
                  <th>Folio</th>
                  <th>Ventas</th>
                  <th>Caja</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {papelera.map((h) => (
                  <tr key={h.id}>
                    <td>{h.deleted_at ? new Date(h.deleted_at).toLocaleString() : '—'}</td>
                    <td title={h.deleted_by || ''}>{h.deleted_by || '—'}</td>
                    <td>{h.created_at ? new Date(h.created_at).toLocaleString() : '—'}</td>
                    <td>{nombreQuienCerroORecolecto(h)}</td>
                    <td>{h.folio}</td>
                    <td>{fmtCorte(h.ventas)}</td>
                    <td>{fmtCorte(h.caja_actual)}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {onRestaurar && (
                        <button
                          type="button"
                          className="btn btn-ghost"
                          style={{ padding: '0.2rem 0.45rem', fontSize: '0.75rem', color: 'var(--brand-blue)' }}
                          onClick={() => onRestaurar(h.id, { folio: h.folio })}
                          title="Restaurar cierre al historial"
                        >
                          Restaurar
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
