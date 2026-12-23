/**
 * Perfil de cámara para selfie de checador (frontal).
 * Misma idea que escanerCamara.js (getUserMedia), con facingMode:user.
 * Sin imports pesados: testeable en Node sin Supabase.
 */

function ua() {
  return typeof navigator !== 'undefined' ? String(navigator.userAgent || '') : '';
}

function detectarMobileLite() {
  if (typeof navigator === 'undefined') return false;
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Honor|Huawei|HarmonyOS|MagicOS/i.test(ua())) {
    return true;
  }
  const platform = String(navigator.platform || '');
  return /Mac/i.test(platform) && Number(navigator.maxTouchPoints || 0) > 1;
}

function detectarIosLite() {
  if (typeof navigator === 'undefined') return false;
  if (/iPhone|iPad|iPod/i.test(ua())) return true;
  const platform = String(navigator.platform || '');
  return /Mac/i.test(platform) && Number(navigator.maxTouchPoints || 0) > 1;
}

/** true si el navegador puede pedir cámara (mismo criterio que escáner). */
export function camaraSelfieDisponible() {
  return typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
}

/**
 * Constraints y hints para captura facial en el celular.
 */
export function perfilCamaraSelfie() {
  const mobile = detectarMobileLite();
  const ios = detectarIosLite();
  const videoConstraints = mobile
    ? {
        facingMode: { ideal: 'user' },
        width: { ideal: ios ? 1280 : 960 },
        height: { ideal: ios ? 720 : 720 },
        frameRate: { ideal: 24, max: 30 },
      }
    : {
        facingMode: { ideal: 'user' },
        width: { ideal: 960 },
        height: { ideal: 720 },
        frameRate: { ideal: 24 },
      };

  const intentos = [
    { audio: false, video: { ...videoConstraints } },
    { audio: false, video: { facingMode: 'user' } },
    { audio: false, video: true },
  ];

  return {
    mobile,
    ios,
    facingMode: 'user',
    videoConstraints,
    intentos,
  };
}

/**
 * Elige la mejor cámara frontal de una lista enumerateDevices.
 * @param {{ id: string, label?: string }[]} devices
 * @param {string} [preferidaId]
 */
export function elegirCamaraFrontal(devices = [], preferidaId = '') {
  const list = Array.isArray(devices) ? devices.filter((d) => d?.id) : [];
  if (!list.length) return null;
  if (preferidaId) {
    const hit = list.find((d) => d.id === preferidaId);
    if (hit) return hit;
  }
  const score = (d) => {
    const l = String(d.label || '').toLowerCase();
    let s = 0;
    if (/front|frontal|user|face|selfie/i.test(l)) s += 50;
    if (/back|rear|environment|trasera|posterior/i.test(l)) s -= 40;
    if (!l) s += 5;
    return s;
  };
  return [...list].sort((a, b) => score(b) - score(a))[0] || list[0];
}
