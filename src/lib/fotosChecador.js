/**
 * Fotos de rostro para el reloj checador.
 * El aspirante se toma 2 fotos en el portal de contratación; al darlo de alta
 * pasan a usuarios.fotos_checador y el Checador las muestra al marcar.
 */

export const FOTOS_CHECADOR_REQUERIDAS = 2;

/** Lienzo de captura (proporción 3:4, vertical). */
export const CAPTURA_ANCHO = 360;
export const CAPTURA_ALTO = 480;

/**
 * Silueta guía (cabeza + hombros) en un viewBox de 300×400.
 * La cabeza es una elipse; el rostro detectado debe quedar dentro.
 */
export const GUIA_VIEWBOX = { w: 300, h: 400 };
export const GUIA_CABEZA = { cx: 150, cy: 158, rx: 74, ry: 98 };
export const GUIA_SILUETA_PATH = [
  `M ${GUIA_CABEZA.cx} ${GUIA_CABEZA.cy - GUIA_CABEZA.ry}`,
  `a ${GUIA_CABEZA.rx} ${GUIA_CABEZA.ry} 0 1 1 -0.1 0 z`,
  'M 112 248 C 112 270 96 282 70 292 C 38 304 18 330 10 400',
  'M 188 248 C 188 270 204 282 230 292 C 262 304 282 330 290 400',
].join(' ');

/** Límites de legibilidad (escala de grises 0–255). */
export const CALIDAD_MIN = {
  brilloMin: 55,
  brilloMax: 215,
  contrasteMin: 22,
  nitidezMin: 12,
};

/** Tamaño del rostro respecto al ancho de la foto. */
export const ROSTRO_ANCHO_MIN = 0.22;
export const ROSTRO_ANCHO_MAX = 0.7;
export const ROSTRO_SCORE_MIN = 0.6;

/**
 * Métricas de legibilidad sobre una imagen en escala de grises.
 * @param {ArrayLike<number>} gris valores 0–255, fila por fila
 */
export function medirCalidadGris(gris, ancho, alto) {
  const n = ancho * alto;
  if (!gris || !n || gris.length < n) return { brillo: 0, contraste: 0, nitidez: 0 };
  let suma = 0;
  for (let i = 0; i < n; i += 1) suma += gris[i];
  const brillo = suma / n;
  let varSum = 0;
  for (let i = 0; i < n; i += 1) {
    const d = gris[i] - brillo;
    varSum += d * d;
  }
  const contraste = Math.sqrt(varSum / n);

  // Varianza del laplaciano: baja = foto borrosa / movida.
  let lapSum = 0;
  let lapSq = 0;
  let cuenta = 0;
  for (let y = 1; y < alto - 1; y += 1) {
    for (let x = 1; x < ancho - 1; x += 1) {
      const i = y * ancho + x;
      const lap = gris[i - ancho] + gris[i + ancho] + gris[i - 1] + gris[i + 1] - 4 * gris[i];
      lapSum += lap;
      lapSq += lap * lap;
      cuenta += 1;
    }
  }
  const media = cuenta ? lapSum / cuenta : 0;
  const nitidez = cuenta ? lapSq / cuenta - media * media : 0;
  return { brillo, contraste, nitidez };
}

/** RGBA (ImageData.data) → escala de grises. */
export function rgbaAGris(rgba, ancho, alto) {
  const n = ancho * alto;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const j = i * 4;
    out[i] = 0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2];
  }
  return out;
}

export function evaluarLegibilidad(metricas, limites = CALIDAD_MIN) {
  const m = metricas || {};
  if (!(m.brillo >= limites.brilloMin)) {
    return { ok: false, motivo: 'oscura', error: 'La foto salió muy oscura. Busca más luz y tómala de nuevo.' };
  }
  if (!(m.brillo <= limites.brilloMax)) {
    return { ok: false, motivo: 'clara', error: 'La foto salió muy clara (contraluz o flash). Tómala de nuevo.' };
  }
  if (!(m.contraste >= limites.contrasteMin)) {
    return { ok: false, motivo: 'contraste', error: 'La foto no es legible. Tómala de nuevo con buena luz de frente.' };
  }
  if (!(m.nitidez >= limites.nitidezMin)) {
    return { ok: false, motivo: 'borrosa', error: 'La foto salió borrosa. No te muevas y tómala de nuevo.' };
  }
  return { ok: true };
}

/**
 * Valida los rostros detectados contra la silueta guía.
 * @param {Array<{x:number,y:number,w:number,h:number,score?:number}>} rostros en píxeles
 */
export function evaluarRostroEnGuia(rostros, { ancho, alto } = {}) {
  const lista = (Array.isArray(rostros) ? rostros : []).filter(
    (r) => r && (r.score == null || r.score >= ROSTRO_SCORE_MIN),
  );
  if (!lista.length) {
    return {
      ok: false,
      motivo: 'sin_rostro',
      error: 'No se detectó un rostro en la foto. Pon tu cara dentro del recuadro y tómala de nuevo.',
    };
  }
  if (lista.length > 1) {
    return {
      ok: false,
      motivo: 'varios_rostros',
      error: 'Se detectó más de una persona. En la foto solo debe aparecer tu rostro.',
    };
  }
  if (!ancho || !alto) return { ok: false, motivo: 'sin_medidas', error: 'No se pudo revisar la foto. Tómala de nuevo.' };

  const r = lista[0];
  const fracAncho = r.w / ancho;
  if (fracAncho < ROSTRO_ANCHO_MIN) {
    return { ok: false, motivo: 'lejos', error: 'Estás muy lejos. Acércate hasta llenar el recuadro y tómala de nuevo.' };
  }
  if (fracAncho > ROSTRO_ANCHO_MAX) {
    return { ok: false, motivo: 'cerca', error: 'Estás muy cerca. Aléjate un poco para que se vean cabeza y hombros.' };
  }

  const cx = (r.x + r.w / 2) / ancho;
  const cy = (r.y + r.h / 2) / alto;
  const ex = GUIA_CABEZA.cx / GUIA_VIEWBOX.w;
  const ey = GUIA_CABEZA.cy / GUIA_VIEWBOX.h;
  const rx = GUIA_CABEZA.rx / GUIA_VIEWBOX.w;
  const ry = GUIA_CABEZA.ry / GUIA_VIEWBOX.h;
  const dentro = ((cx - ex) / rx) ** 2 + ((cy - ey) / ry) ** 2 <= 1;
  if (!dentro) {
    return {
      ok: false,
      motivo: 'fuera_guia',
      error: 'Tu rostro quedó fuera del recuadro. Centra la cara dentro de la silueta y tómala de nuevo.',
    };
  }
  return { ok: true, rostro: r };
}

export function esFotoDataUrl(s) {
  return typeof s === 'string' && s.startsWith('data:image/') && s.length > 100;
}

/** Normaliza lo guardado en BD (jsonb array o texto JSON) a lista de data URLs. */
export function normalizarFotosChecador(valor) {
  let v = valor;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      v = [v];
    }
  }
  if (!Array.isArray(v)) return [];
  return v.filter(esFotoDataUrl).slice(0, FOTOS_CHECADOR_REQUERIDAS);
}

export function validarFotosChecador(fotos) {
  const lista = Array.isArray(fotos) ? fotos : [];
  const validas = lista.filter(esFotoDataUrl);
  if (validas.length < FOTOS_CHECADOR_REQUERIDAS) {
    const faltan = FOTOS_CHECADOR_REQUERIDAS - validas.length;
    return {
      ok: false,
      error: faltan === FOTOS_CHECADOR_REQUERIDAS
        ? 'Tómate las 2 fotos de tu rostro para continuar.'
        : 'Falta 1 foto. Tómate las 2 fotos de tu rostro para continuar.',
    };
  }
  if (validas[0] === validas[1]) {
    return { ok: false, error: 'Las 2 fotos son iguales. Tómate la segunda foto de nuevo.' };
  }
  return { ok: true, fotos: validas.slice(0, FOTOS_CHECADOR_REQUERIDAS) };
}

export function errorFaltaColumnaFotosChecador(error) {
  const msg = String(error?.message || error || '').toLowerCase();
  return msg.includes('fotos_checador');
}

export const AVISO_FALTA_FOTOS_CHECADOR =
  'Falta la columna fotos_checador. Ejecuta supabase/fix_fotos_checador.sql en Supabase.';
