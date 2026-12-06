import React from 'react';
import Icon from './Icon.jsx';
import { iconoDeModulo, colorDeModulo } from '../lib/moduloIcons.js';
import { sonidoMenuNavegacion } from '../lib/sonidosPos.js';
import { etiquetaModuloSidebar, VISTA_HUB_CONTABILIDAD, VISTA_HUB_ESTADISTICAS } from '../lib/roles.js';

const COLOR_CONTABILIDAD = '#7c3aed';
const COLOR_ESTADISTICAS = '#16a34a';

export default function AppSidebarNav({
  modulosNav,
  vista,
  subContabilidad,
  contabilidadActiva,
  subEstadisticas = [],
  estadisticasActiva = false,
  onNavigate,
  onItemClick,
}) {
  const ir = (m) => {
    onNavigate(m);
    onItemClick?.();
  };

  return (
    <nav className="app-sidebar-nav">
      {modulosNav.map((m) => (
        <button
          key={m}
          type="button"
          onClick={() => ir(m)}
          onPointerDown={() => vista !== m && sonidoMenuNavegacion()}
          onMouseEnter={() => vista !== m && sonidoMenuNavegacion()}
          className={`btn btn-ghost nav-btn${vista === m ? ' nav-btn-active' : ''}`}
          style={{ color: vista === m ? colorDeModulo(m) : 'var(--muted)' }}
        >
          <Icon name={iconoDeModulo(m)} size={20} style={{ color: colorDeModulo(m) }} />
          <span>{etiquetaModuloSidebar(null, m)}</span>
        </button>
      ))}
      {subEstadisticas.length > 0 && (
        <button
          type="button"
          onClick={() => ir(VISTA_HUB_ESTADISTICAS)}
          onPointerDown={() => vista !== VISTA_HUB_ESTADISTICAS && !estadisticasActiva && sonidoMenuNavegacion()}
          onMouseEnter={() => vista !== VISTA_HUB_ESTADISTICAS && !estadisticasActiva && sonidoMenuNavegacion()}
          className={`btn btn-ghost nav-btn${estadisticasActiva ? ' nav-btn-active' : ''}`}
          style={{ color: estadisticasActiva ? COLOR_ESTADISTICAS : 'var(--muted)' }}
        >
          <Icon name="chart" size={20} style={{ color: COLOR_ESTADISTICAS }} />
          <span>Estadísticas</span>
        </button>
      )}
      {subContabilidad.length > 0 && (
        <button
          type="button"
          onClick={() => ir(subContabilidad.length === 1 ? subContabilidad[0] : VISTA_HUB_CONTABILIDAD)}
          onPointerDown={() => vista !== VISTA_HUB_CONTABILIDAD && !contabilidadActiva && sonidoMenuNavegacion()}
          onMouseEnter={() => vista !== VISTA_HUB_CONTABILIDAD && !contabilidadActiva && sonidoMenuNavegacion()}
          className={`btn btn-ghost nav-btn${contabilidadActiva ? ' nav-btn-active' : ''}`}
          style={{ color: contabilidadActiva ? COLOR_CONTABILIDAD : 'var(--muted)' }}
        >
          <Icon name={subContabilidad.length === 1 ? iconoDeModulo(subContabilidad[0]) : 'dollar'} size={20} style={{ color: subContabilidad.length === 1 ? colorDeModulo(subContabilidad[0]) : COLOR_CONTABILIDAD }} />
          <span>{subContabilidad.length === 1 ? etiquetaModuloSidebar(null, subContabilidad[0]) : 'Contabilidad'}</span>
        </button>
      )}
    </nav>
  );
}
