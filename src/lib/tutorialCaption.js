/** Texto de la leyenda que corresponde al segundo actual del video. */
export function captionEnTiempo(captions, t) {
  const lista = captions || [];
  if (!lista.length) return '';
  const hit = lista.find((c) => t >= c.desde && t < c.hasta);
  if (hit) return hit.texto;
  if (t >= lista[lista.length - 1].desde) return lista[lista.length - 1].texto;
  return lista[0].texto;
}
