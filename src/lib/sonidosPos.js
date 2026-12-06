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
  if (audioCtx?.state === 'suspended') audioCtx.resume().catch(() => {});
  return audioCtx;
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
  clasico: { tipo: 'par', onda: 'sine', vol: 0.1, notas: [520, 680] },
  nocturno: { tipo: 'nota', onda: 'sine', vol: 0.05, dur: 0.16, notas: [196, 233, 175, 220] },
  garage: { tipo: 'nota', onda: 'square', vol: 0.035, dur: 0.045, notas: [147, 196, 165, 220] },
  virtual: { tipo: 'nota', onda: 'triangle', vol: 0.07, dur: 0.07, notas: [659, 784, 988, 1175] },
  minimal: { tipo: 'nota', onda: 'sine', vol: 0.04, dur: 0.03, notas: [1320] },
  mostrador: { tipo: 'nota', onda: 'triangle', vol: 0.08, dur: 0.1, notas: [349, 440, 523, 392] },
  navidad: { tipo: 'campana', vol: 0.07, dur: 0.26, notas: [523, 659, 587, 784, 523, 698, 659, 880] },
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

export function sonidoMenuNavegacion() {
  if (!leerConfigAudio().sonidoMenu) return;
  const ahora = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (ahora - ultimoMenu < 80) return;
  ultimoMenu = ahora;
  const motivo = motivoMenuDeTema(temaActivo());
  if (motivo.tipo === 'par') {
    tono(motivo.notas[0], 0.06, motivo.vol, motivo.onda);
    setTimeout(() => tono(motivo.notas[1], 0.05, motivo.vol * 0.8, motivo.onda), 40);
    return;
  }
  const nota = motivo.notas[pasoMenu % motivo.notas.length];
  pasoMenu += 1;
  if (motivo.tipo === 'campana') campana(nota, motivo.dur, motivo.vol);
  else tono(nota, motivo.dur, motivo.vol, motivo.onda);
}

/** Desbloquea AudioContext tras un gesto (abrir cámara); en iOS/Android hace falta. */
export function prepararAudioPos() {
  ctx();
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
