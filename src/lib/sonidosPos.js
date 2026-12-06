import { leerConfigAudio } from './posConfig.js';

let audioCtx = null;

function ctx() {
  if (!audioCtx) {
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      return null;
    }
  }
  return audioCtx;
}

function gestoDeAudio() {
  try {
    if (typeof navigator !== 'undefined' && navigator.userActivation) {
      return navigator.userActivation.isActive;
    }
  } catch {
    /* ignore */
  }
  return true;
}

function tono(freq, dur = 0.08, vol = 0.12, type = 'sine') {
  const c = ctx();
  if (!c) return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.value = vol;
  o.connect(g);
  g.connect(c.destination);
  const t = c.currentTime;
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.start(t);
  o.stop(t + dur);
}

/** Un motivo distinto por carátula. Navidad camina una frase de campanas. */
const MOTIVOS_MENU = {
  clasico: { tipo: 'par', onda: 'sine', vol: 0.2, notas: [520, 680] },
  nocturno: { tipo: 'nota', onda: 'sine', vol: 0.16, dur: 0.18, notas: [196, 233, 175, 220] },
  garage: { tipo: 'nota', onda: 'square', vol: 0.09, dur: 0.06, notas: [147, 196, 165, 220] },
  virtual: { tipo: 'nota', onda: 'triangle', vol: 0.16, dur: 0.09, notas: [659, 784, 988, 1175] },
  minimal: { tipo: 'nota', onda: 'sine', vol: 0.12, dur: 0.04, notas: [1320] },
  mostrador: { tipo: 'nota', onda: 'triangle', vol: 0.16, dur: 0.12, notas: [349, 440, 523, 392] },
  navidad: { tipo: 'campana', vol: 0.18, dur: 0.32, notas: [523, 659, 587, 784, 523, 698, 659, 880] },
};

let pasoMenu = 0;
let ultimoMenu = 0;

export function motivoMenuDeTema(id) {
  return MOTIVOS_MENU[id] || MOTIVOS_MENU.clasico;
}

function temaActivo() {
  try {
    return document.documentElement?.getAttribute('data-tema') || 'clasico';
  } catch {
    return 'clasico';
  }
}

function campana(freq, dur = 0.26, vol = 0.07) {
  const c = ctx();
  if (!c) return;
  const t = c.currentTime;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  g.connect(c.destination);
  [freq, freq * 2.01].forEach((f, i) => {
    const o = c.createOscillator();
    o.type = i === 0 ? 'sine' : 'triangle';
    o.frequency.value = f;
    o.connect(g);
    o.start(t);
    o.stop(t + dur);
  });
}

function reproducirMotivo(motivo) {
  const ahora = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (ahora - ultimoMenu < 80) return;
  ultimoMenu = ahora;
  if (motivo.tipo === 'par') {
    tono(motivo.notas[0], 0.07, motivo.vol, motivo.onda);
    setTimeout(() => tono(motivo.notas[1], 0.06, motivo.vol * 0.85, motivo.onda), 45);
    return;
  }
  const nota = motivo.notas[pasoMenu % motivo.notas.length];
  pasoMenu += 1;
  if (motivo.tipo === 'campana') campana(nota, motivo.dur, motivo.vol);
  else tono(nota, motivo.dur, motivo.vol, motivo.onda);
}

/**
 * Sonido al pasar el mouse o al pulsar un comando.
 * `temaId` opcional: la tarjeta de carátula suena con SU motivo, no con el tema ya activo.
 * El navegador ignora el audio hasta un clic; el primer pase del mouse no suena, el clic sí.
 */
export function sonidoMenuNavegacion(temaId) {
  if (!leerConfigAudio().sonidoMenu) return;
  const c = ctx();
  if (!c) return;
  const motivo = motivoMenuDeTema(temaId || temaActivo());
  if (c.state === 'running') {
    reproducirMotivo(motivo);
    return;
  }
  if (!gestoDeAudio()) return;
  c.resume()
    .then(() => {
      if (c.state === 'running') reproducirMotivo(motivo);
    })
    .catch(() => {});
}

/** Desbloquea AudioContext tras un gesto (clic, abrir cámara); en iOS/Android hace falta. */
export function prepararAudioPos() {
  const c = ctx();
  if (c?.state === 'suspended') c.resume().catch(() => {});
}

let audioDesbloqueado = false;

/** El primer clic de la sesión deja el audio listo para los pases del mouse. */
export function instalarDesbloqueoAudio() {
  if (audioDesbloqueado || typeof window === 'undefined') return;
  audioDesbloqueado = true;
  const unlock = () => prepararAudioPos();
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock);
}

function vibrarEscaneo() {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(35);
    }
  } catch {
    /* ignore */
  }
}

export function sonidoEscaneoProducto() {
  if (!leerConfigAudio().sonidoEscaneo) {
    vibrarEscaneo();
    return;
  }
  const c = ctx();
  vibrarEscaneo();
  if (!c) return;
  // Un poco más audible en celulares con volumen medio.
  tono(880, 0.07, 0.2, 'square');
  setTimeout(() => tono(1175, 0.06, 0.14, 'square'), 40);
}

let sirenaAsaltoTimer = null;
let sirenaAsaltoStop = false;

function vibrarAsalto() {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([200, 80, 200, 80, 400]);
    }
  } catch {
    /* ignore */
  }
}

/**
 * Sirena de emergencia (alarma de asalto).
 * No respeta mute de menú/escaneo: debe oírse.
 */
export function iniciarSirenaAsalto() {
  detenerSirenaAsalto();
  sirenaAsaltoStop = false;
  prepararAudioPos();
  vibrarAsalto();

  const tick = () => {
    if (sirenaAsaltoStop) return;
    const c = ctx();
    if (!c) return;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(780, c.currentTime);
    o.frequency.linearRampToValueAtTime(1400, c.currentTime + 0.28);
    o.frequency.linearRampToValueAtTime(780, c.currentTime + 0.55);
    g.gain.setValueAtTime(0.0001, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.28, c.currentTime + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.55);
    o.connect(g);
    g.connect(c.destination);
    o.start(c.currentTime);
    o.stop(c.currentTime + 0.56);
    vibrarAsalto();
  };

  tick();
  sirenaAsaltoTimer = setInterval(tick, 600);
}

export function detenerSirenaAsalto() {
  sirenaAsaltoStop = true;
  if (sirenaAsaltoTimer) {
    clearInterval(sirenaAsaltoTimer);
    sirenaAsaltoTimer = null;
  }
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(0);
    }
  } catch {
    /* ignore */
  }
}
