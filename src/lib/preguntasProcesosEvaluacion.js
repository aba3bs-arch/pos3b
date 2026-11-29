/**
 * Banco de preguntas orales derivadas del módulo Procesos (PA3B-001…007).
 * Se mezclan al azar en Evaluación operativa FA3B-014.
 */

import { PROCESOS_SEMILLA } from './procesosCatalogo.js';

/**
 * Preguntas fijas (bien formuladas) ligadas a cada proceso del POS.
 * Fuente: módulo Procesos · no reemplazan las del Check List; se suman al sorteo.
 */
export const BANCO_PREGUNTAS_PROCESOS = [
  // PA3B-001 Normas
  {
    id: 'proc-001-a',
    procesoId: 'pa3b-001-normas',
    codigoProc: 'PA3B-001',
    seccion: 'proc',
    codigo: 'PA3B-001',
    texto: 'Menciona al menos 4 de las 8 normas operativas de Abarrotes 3B.',
    guia: 'Disciplina, Estandarización, Limpieza, Orden (PEPS), Clasificación, Abasto, Mantenimiento, Comunicación.',
    tipo: 'conocimiento',
    fuente: 'proceso',
  },
  {
    id: 'proc-001-b',
    procesoId: 'pa3b-001-normas',
    codigoProc: 'PA3B-001',
    seccion: 'proc',
    codigo: 'PA3B-001',
    texto: '¿Qué es PEPS / FIFO al acomodar mercancía y por qué importa?',
    guia: 'Lo primero que entra sale primero; caducidad al frente (norma Orden).',
    tipo: 'conocimiento',
    fuente: 'proceso',
  },
  {
    id: 'proc-001-c',
    procesoId: 'pa3b-001-normas',
    codigoProc: 'PA3B-001',
    seccion: 'proc',
    codigo: 'PA3B-001',
    texto: 'Si hay una falla de equipo o instalación, ¿por qué canal del POS la reportas?',
    guia: 'Incidencias / Mensajes (no solo de palabra). Norma Comunicación / Mantenimiento.',
    tipo: 'situacion',
    fuente: 'proceso',
  },

  // PA3B-002 Operativo + Checador
  {
    id: 'proc-002-a',
    procesoId: 'pa3b-002-operativo',
    codigoProc: 'PA3B-002',
    seccion: 'proc',
    codigo: 'PA3B-002',
    texto: 'Al llegar al turno, ¿cómo marcas tu entrada en el POS?',
    guia: 'Checador → Reloj → ENTRADA con tu PIN. No checar por otra persona.',
    tipo: 'conocimiento',
    fuente: 'proceso',
  },
  {
    id: 'proc-002-b',
    procesoId: 'pa3b-002-operativo',
    codigoProc: 'PA3B-002',
    seccion: 'proc',
    codigo: 'PA3B-002',
    texto: 'Al terminar el turno, ¿qué marcas en Checador y por qué importa?',
    guia: 'SALIDA en Reloj. Sin salida puede haber retardo/falta en medidores y bonos.',
    tipo: 'situacion',
    fuente: 'proceso',
  },
  {
    id: 'proc-002-c',
    procesoId: 'pa3b-002-operativo',
    codigoProc: 'PA3B-002',
    seccion: 'proc',
    codigo: 'PA3B-002',
    texto: '¿Dónde revisas tu asistencia o si hay duda de un marcaje?',
    guia: 'Checador → Resumen días e Historial.',
    tipo: 'conocimiento',
    fuente: 'proceso',
  },
  {
    id: 'proc-002-d',
    procesoId: 'pa3b-002-operativo',
    codigoProc: 'PA3B-002',
    seccion: 'proc',
    codigo: 'PA3B-002',
    texto: 'Describe el protocolo de atención al cliente en mostrador.',
    guia: 'Saludar → monto → billete recibido → cambio → agradecer. Toda venta en Ventas del POS.',
    tipo: 'conocimiento',
    fuente: 'proceso',
  },

  // PA3B-003 Arqueo
  {
    id: 'proc-003-a',
    procesoId: 'pa3b-003-arqueo',
    codigoProc: 'PA3B-003',
    seccion: 'proc',
    codigo: 'PA3B-003',
    texto: '¿Qué es un arqueo de caja y contra qué lo contrastas en el POS?',
    guia: 'Efectivo + comprobantes vs resumen de Corte de caja del POS.',
    tipo: 'conocimiento',
    fuente: 'proceso',
  },
  {
    id: 'proc-003-b',
    procesoId: 'pa3b-003-arqueo',
    codigoProc: 'PA3B-003',
    seccion: 'proc',
    codigo: 'PA3B-003',
    texto: '¿Cuándo es obligatorio hacer arqueo y qué pasa si lo omites al recibir turno?',
    guia: 'En cada cambio de turno. Si omites, no deslindas al turno anterior.',
    tipo: 'situacion',
    fuente: 'proceso',
  },

  // PA3B-005 Corte
  {
    id: 'proc-005-a',
    procesoId: 'pa3b-005-corte',
    codigoProc: 'PA3B-005',
    seccion: 'proc',
    codigo: 'PA3B-005',
    texto: 'Al entregar turno, ¿qué cortes haces en el POS (no en Excel)?',
    guia: 'Corte de caja + Corte Virtual / Abarrotes / Garage según la tienda. Separar fondos fijos.',
    tipo: 'conocimiento',
    fuente: 'proceso',
  },
  {
    id: 'proc-005-b',
    procesoId: 'pa3b-005-corte',
    codigoProc: 'PA3B-005',
    seccion: 'proc',
    codigo: 'PA3B-005',
    texto: '¿Qué haces si al cortar hay sobrante de efectivo?',
    guia: 'Anotar en comentarios, guardar en bolsa con la cantidad y foto; no mezclar con fondo.',
    tipo: 'situacion',
    fuente: 'proceso',
  },

  // PA3B-006 Bonos
  {
    id: 'proc-006-a',
    procesoId: 'pa3b-006-bonos',
    codigoProc: 'PA3B-006',
    seccion: 'proc',
    codigo: 'PA3B-006',
    texto: '¿El bono por recolección se calcula a mano o en la app? ¿Dónde lo ves?',
    guia: 'Automático en el POS. Se consulta en Inicio; reglas en Configuración → Bonos (admin).',
    tipo: 'conocimiento',
    fuente: 'proceso',
  },
  {
    id: 'proc-006-b',
    procesoId: 'pa3b-006-bonos',
    codigoProc: 'PA3B-006',
    seccion: 'proc',
    codigo: 'PA3B-006',
    texto: 'Menciona medidores que afectan el bono (además del monto de recolección).',
    guia: 'Faltante cero, checklist, evaluación ≥70%, merma, retardos/asistencia (Checador).',
    tipo: 'conocimiento',
    fuente: 'proceso',
  },

  // PA3B-007 Inventario
  {
    id: 'proc-007-a',
    procesoId: 'pa3b-007-inventario',
    codigoProc: 'PA3B-007',
    seccion: 'proc',
    codigo: 'PA3B-007',
    texto: 'Antes de iniciar un inventario, ¿qué debe estar listo en el POS? (regla de oro)',
    guia: 'Todos los tickets/compras/gastos del periodo capturados. Sin movimientos pendientes no hay inventario.',
    tipo: 'conocimiento',
    fuente: 'proceso',
  },
  {
    id: 'proc-007-b',
    procesoId: 'pa3b-007-inventario',
    codigoProc: 'PA3B-007',
    seccion: 'proc',
    codigo: 'PA3B-007',
    texto: 'En un ticket de proveedor, ¿qué diferencia hay entre CAMBIO y COMPRA para el stock?',
    guia: 'CAMBIO 1 a 1 no afecta stock neto; COMPRA sí mueve existencia.',
    tipo: 'situacion',
    fuente: 'proceso',
  },

  // PA3B-004 Contratación (menos frecuente en piso, pero útil)
  {
    id: 'proc-004-a',
    procesoId: 'pa3b-004-reclutamiento',
    codigoProc: 'PA3B-004',
    seccion: 'proc',
    codigo: 'PA3B-004',
    texto: 'Si alguien pregunta cómo postularse a tienda o CT, ¿qué le dices?',
    guia: 'Portal de Contratación del POS (QR/enlace de la vacante); no procesos viejos en papel suelto.',
    tipo: 'situacion',
    fuente: 'proceso',
  },
];

/** Preguntas generadas desde la clave de cada pieza (extra, opcional). */
export function preguntasDesdePiezasProcesos() {
  const out = [];
  for (const proc of PROCESOS_SEMILLA || []) {
    for (const pz of proc.piezas || []) {
      if (!pz?.clave || !pz?.titulo) continue;
      out.push({
        id: `proc-pieza-${proc.id}-${pz.id}`,
        procesoId: proc.id,
        codigoProc: proc.codigo,
        seccion: 'proc',
        codigo: proc.codigo,
        texto: `Según el proceso ${proc.codigo} (${pz.titulo}): ¿cuál es el punto clave que debes cumplir?`,
        guia: pz.clave + (pz.bullets?.[0] ? ` · ${pz.bullets[0]}` : ''),
        tipo: 'conocimiento',
        fuente: 'proceso',
      });
    }
  }
  return out;
}

/**
 * Banco completo usable en el sorteo: preguntas curadas + (opcional) piezas.
 * @param {{ incluirPiezas?: boolean }} [opts]
 */
export function bancoPreguntasProcesos(opts = {}) {
  const base = BANCO_PREGUNTAS_PROCESOS.map((p) => ({ ...p }));
  if (opts.incluirPiezas) {
    const ids = new Set(base.map((p) => p.id));
    for (const p of preguntasDesdePiezasProcesos()) {
      if (!ids.has(p.id)) base.push(p);
    }
  }
  return base;
}
