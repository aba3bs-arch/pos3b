/** Tutorial · Cómo solicitar un CT (cajero / planta). Video con letras grandes. */

const VIDEO = '/tutorial-ct-solicitar/solicitar-ct.mp4';
const POSTER = '/tutorial-ct-solicitar/solicitar-ct.jpg';

/** Leyendas sincronizadas con el video (segundos). */
export const LEYENDAS_SOLICITAR_CT = [
  { desde: 0.0, hasta: 0.55, texto: '1. Abre el menú y toca Checador' },
  { desde: 0.55, hasta: 2.9, texto: '2. Toca la pestaña Cubre turnos' },
  { desde: 2.9, hasta: 5.65, texto: '3. Espera a que cargue el Catálogo CT' },
  { desde: 5.65, hasta: 8.65, texto: '4. Toca el 75% de aceptación de ANAHI' },
  { desde: 8.65, hasta: 10.2, texto: '5. Revisa el detalle y toca Cerrar' },
  { desde: 10.2, hasta: 15.4, texto: '6. Baja hasta el formulario Solicitar CT' },
  { desde: 15.4, hasta: 17.2, texto: '7. Abre la lista CT disponible' },
  { desde: 17.2, hasta: 18.7, texto: '8. Elige un CT en verde, por ejemplo ANAHI' },
  { desde: 18.7, hasta: 23.45, texto: '9. El turno es opcional' },
  { desde: 23.45, hasta: 27.1, texto: '10. En Notas escribe el motivo: descanso' },
  { desde: 27.1, hasta: 31.2, texto: '11. Toca el botón Solicitar CT' },
  { desde: 31.2, hasta: 40, texto: '12. Listo: la solicitud queda como Solicitada' },
];

export const TUTORIAL_SOLICITAR_CT = {
  id: 'solicitar-ct',
  titulo: 'Cómo solicitar un Cubre turno (CT)',
  resumen:
    'Video con letras grandes: Checador → Cubre turnos. Elige un CT en verde, escribe el motivo y toca Solicitar CT.',
  audiencia: 'cajero',
  video: VIDEO,
  poster: POSTER,
  captions: LEYENDAS_SOLICITAR_CT,
  secciones: [
    {
      id: 'video',
      titulo: 'Cómo pedir un CT',
      cuerpo: [
        'Mira el video. Las letras grandes dicen qué tocar.',
        'El recuadro amarillo marca el botón, la celda o la fila.',
        'Solo se pueden pedir los CT en **verde** (disponibles ese día).',
      ],
      notas: [
        'Cuando el CT acepta, el sistema le da un **PIN temporal** para esa tienda y ese día. Tú no lo generas.',
      ],
    },
  ],
};
