/* Motor compartido de los tutoriales de inventario (visor con llamadas, retos, quiz). */
(function () {
  'use strict';

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const money = (n) => (Number(n) || 0).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
  const pct = (n, d) => (Number(n) || 0).toFixed(d == null ? 2 : d) + '%';
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

  function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  /* posición del número dentro de la zona */
  function anclaPin(z, at) {
    const [x, y, w, h] = z;
    const m = { tl: [x, y], tr: [x + w, y], bl: [x, y + h], br: [x + w, y + h], c: [x + w / 2, y + h / 2], t: [x + w / 2, y], b: [x + w / 2, y + h], l: [x, y + h / 2], r: [x + w, y + h / 2] };
    return m[at || 'tl'] || m.tl;
  }

  /* ───────────── Visor con llamadas numeradas, foco y lupa ───────────── */
  function crearMarco(shot, titulo) {
    const marco = el('div', 'marco');
    marco.style.maxWidth = shot.w + 'px';
    const barra = el('div', 'marco-barra', '<i></i><i></i><i></i><span></span>');
    $('span', barra).textContent = titulo || 'POS CONTROL 3B';
    const vista = el('div', 'vista');
    vista.style.aspectRatio = shot.w + ' / ' + shot.h;
    const stage = el('div', 'stage');
    const img = el('img');
    img.src = shot.img;
    img.alt = titulo || '';
    img.draggable = false;
    stage.appendChild(img);
    vista.appendChild(stage);
    marco.append(barra, vista);
    return { marco, barra, vista, stage };
  }

  function visor(host, cfg, SHOTS, opts) {
    const shot = SHOTS[cfg.shot];
    if (!shot) { host.textContent = 'Falta la imagen ' + cfg.shot; return; }
    const items = cfg.items;
    const caja = el('div', 'visor');
    const { marco, barra, vista, stage } = crearMarco(shot, cfg.titulo);
    const foco = el('div', 'foco off');
    stage.appendChild(foco);

    let lupa = shot.w / shot.h < 4;
    const btnLupa = el('button', lupa ? 'on' : '', 'Lupa');
    btnLupa.type = 'button';
    btnLupa.title = 'Acerca la zona que estás leyendo';
    barra.appendChild(btnLupa);

    const pins = items.map((it, i) => {
      const z = shot.pos[it.k];
      const p = el('div', 'pin', String(i + 1));
      if (z) {
        const [px, py] = anclaPin(z, it.at);
        p.style.left = px * 100 + '%';
        p.style.top = py * 100 + '%';
      }
      p.addEventListener('click', (e) => { e.stopPropagation(); pararAuto(); ir(i); });
      stage.appendChild(p);
      return p;
    });

    const pildoras = el('div', 'pildoras');
    const pils = items.map((it, i) => {
      const b = el('button', 'pil', String(i + 1));
      b.type = 'button';
      b.title = it.t;
      b.addEventListener('click', () => { pararAuto(); ir(i); });
      pildoras.appendChild(b);
      return b;
    });

    const globo = el('div', 'globo');
    const ctl = el('div', 'ctl');
    const bAnt = el('button', 'btn', '← Anterior');
    const bSig = el('button', 'btn primary', 'Siguiente →');
    const bAuto = el('button', 'btn gold', '▶ Recorrido automático');
    [bAnt, bSig, bAuto].forEach((b) => { b.type = 'button'; });
    ctl.append(bAnt, bSig, bAuto);

    caja.append(marco, pildoras, globo, ctl);
    host.replaceChildren(caja);

    let idx = -1;
    const vistos = new Set();
    let timer = null;

    function zoomA(z) {
      const W = vista.clientWidth;
      const H = vista.clientHeight;
      let s = 1;
      let tx = 0;
      let ty = 0;
      if (lupa && z) {
        s = clamp(Math.min(0.6 / Math.max(z[2], 0.01), 0.6 / Math.max(z[3], 0.01)), 1, 2.1);
        if (s < 1.18) s = 1;
        const cx = z[0] + z[2] / 2;
        const cy = z[1] + z[3] / 2;
        tx = clamp((0.5 - cx * s) * W, (1 - s) * W, 0);
        ty = clamp((0.5 - cy * s) * H, (1 - s) * H, 0);
      }
      stage.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
      stage.style.setProperty('--inv', String(1 / s));
      pins.forEach((p) => p.style.setProperty('--inv', String(1 / s)));
    }

    function ir(i) {
      idx = clamp(i, 0, items.length - 1);
      const it = items[idx];
      const z = shot.pos[it.k];
      vistos.add(idx);
      pins.forEach((p, n) => {
        p.classList.toggle('on', n === idx);
        p.classList.toggle('visto', vistos.has(n) && n !== idx);
        p.classList.toggle('atenuado', n !== idx);
      });
      pils.forEach((b, n) => {
        b.classList.toggle('on', n === idx);
        b.classList.toggle('visto', vistos.has(n));
      });
      if (z) {
        foco.style.left = z[0] * 100 + '%';
        foco.style.top = z[1] * 100 + '%';
        foco.style.width = z[2] * 100 + '%';
        foco.style.height = z[3] * 100 + '%';
        foco.classList.remove('off');
      }
      zoomA(z);
      globo.className = 'globo fade' + (it.tipo ? ' ' + it.tipo : '');
      globo.innerHTML = '';
      const gn = el('div', 'gn', String(idx + 1));
      const gt = el('div', 'gt');
      const eti = it.tipo === 'ojo' ? 'Ojo con esto' : it.tipo === 'tip' ? 'Dato útil' : '';
      gt.innerHTML = (eti ? `<span class="eti">${eti}</span>` : '') + `<h3>${it.t}</h3>` + [].concat(it.d).map((p) => `<p>${p}</p>`).join('');
      globo.append(gn, gt);
      void globo.offsetWidth;
      bAnt.disabled = idx === 0;
      bSig.disabled = idx === items.length - 1;
    }

    function pararAuto() {
      if (timer) { clearInterval(timer); timer = null; }
      bAuto.textContent = '▶ Recorrido automático';
    }
    function auto() {
      if (timer) { pararAuto(); return; }
      bAuto.textContent = '❚❚ Detener';
      if (idx >= items.length - 1) ir(0);
      timer = setInterval(() => {
        if (idx >= items.length - 1) { pararAuto(); return; }
        ir(idx + 1);
      }, 5200);
    }

    bAnt.onclick = () => { pararAuto(); ir(idx - 1); };
    bSig.onclick = () => { pararAuto(); ir(idx + 1); };
    bAuto.onclick = auto;
    btnLupa.onclick = () => {
      lupa = !lupa;
      btnLupa.classList.toggle('on', lupa);
      ir(idx);
    };
    window.addEventListener('resize', () => zoomA(shot.pos[items[idx] && items[idx].k]));
    host._visor = { ir, pararAuto, auto };
    zoomA(null);
    ir(0);
    if (opts && opts.sinFoco) foco.classList.add('off');
  }

  /* ───────────── Retos: toca la imagen donde corresponde ───────────── */
  function reto(host, cfg, SHOTS) {
    const shot = SHOTS[cfg.shot];
    const preguntas = cfg.preguntas;
    let i = 0;
    let aciertos = 0;
    let fallos = 0;
    let resuelta = false;
    const caja = el('div', 'visor');
    const { marco, barra, vista, stage } = crearMarco(shot, cfg.titulo);
    vista.classList.add('clic');
    const foco = el('div', 'foco off');
    stage.appendChild(foco);
    const pts = el('span', 'reto-pts');
    const q = el('p', 'reto-q');
    const fb = el('p', 'reto-fb');
    const ctl = el('div', 'ctl');
    const bSig = el('button', 'btn primary', 'Siguiente reto →');
    const bPista = el('button', 'btn', 'Dame una pista');
    [bSig, bPista].forEach((b) => { b.type = 'button'; });
    bSig.hidden = true;
    ctl.append(bPista, bSig);
    caja.append(pts, q, marco, fb, ctl);
    host.replaceChildren(caja);
    barra.querySelector('span').textContent = cfg.titulo || 'Toca la imagen';

    function mostrarFoco(keys, ok) {
      const zs = [].concat(keys).map((k) => shot.pos[k]).filter(Boolean);
      if (!zs.length) return;
      const x0 = Math.min(...zs.map((z) => z[0]));
      const y0 = Math.min(...zs.map((z) => z[1]));
      const x1 = Math.max(...zs.map((z) => z[0] + z[2]));
      const y1 = Math.max(...zs.map((z) => z[1] + z[3]));
      foco.style.left = x0 * 100 + '%';
      foco.style.top = y0 * 100 + '%';
      foco.style.width = (x1 - x0) * 100 + '%';
      foco.style.height = (y1 - y0) * 100 + '%';
      foco.classList.toggle('ok', !!ok);
      foco.classList.remove('off');
    }

    function pintar() {
      const p = preguntas[i];
      resuelta = false;
      fallos = 0;
      foco.classList.add('off');
      foco.classList.remove('ok');
      q.textContent = `Reto ${i + 1} de ${preguntas.length}: ${p.q}`;
      pts.textContent = `${aciertos} acierto(s)`;
      fb.className = 'reto-fb';
      fb.textContent = 'Toca con el dedo o el mouse el lugar exacto de la imagen.';
      bSig.hidden = true;
      bPista.hidden = false;
    }

    function terminar() {
      q.textContent = 'Reto terminado';
      pts.textContent = `${aciertos} de ${preguntas.length}`;
      foco.classList.add('off');
      const n = aciertos;
      fb.className = 'reto-fb ' + (n >= preguntas.length - 1 ? 'ok' : '');
      fb.textContent =
        n === preguntas.length
          ? 'Perfecto: lees la imagen como un auditor. Sigue con la evaluación.'
          : `Acertaste ${n} de ${preguntas.length} a la primera. Repite el reto si quieres practicar más.`;
      bSig.textContent = 'Repetir reto';
      bSig.hidden = false;
      bPista.hidden = true;
      i = -1;
    }

    vista.addEventListener('click', (e) => {
      if (resuelta || i < 0) return;
      const r = stage.getBoundingClientRect();
      const fx = (e.clientX - r.left) / r.width;
      const fy = (e.clientY - r.top) / r.height;
      const p = preguntas[i];
      const claves = [].concat(p.objetivo);
      const pad = 6 / r.width;
      const padY = 6 / r.height;
      const dentro = claves.some((k) => {
        const z = shot.pos[k];
        return z && fx >= z[0] - pad && fx <= z[0] + z[2] + pad && fy >= z[1] - padY && fy <= z[1] + z[3] + padY;
      });
      const marca = el('div', 'toque' + (dentro ? ' ok' : ''));
      marca.style.left = fx * 100 + '%';
      marca.style.top = fy * 100 + '%';
      stage.appendChild(marca);
      setTimeout(() => marca.remove(), 800);
      if (dentro) {
        resuelta = true;
        if (fallos === 0) aciertos += 1;
        mostrarFoco(claves, true);
        fb.className = 'reto-fb ok';
        fb.innerHTML = '<b>Correcto.</b> ' + p.ok;
        pts.textContent = `${aciertos} acierto(s)`;
        bSig.textContent = i === preguntas.length - 1 ? 'Ver resultado' : 'Siguiente reto →';
        bSig.hidden = false;
        bPista.hidden = true;
      } else {
        fallos += 1;
        fb.className = 'reto-fb mal';
        fb.innerHTML = '<b>Ahí no.</b> ' + (fallos >= 2 ? p.pista : 'Mira otra vez la imagen e inténtalo de nuevo.');
        if (fallos >= 3) mostrarFoco(claves, false);
      }
    });
    bPista.onclick = () => {
      if (i < 0) return;
      fb.className = 'reto-fb';
      fb.innerHTML = '<b>Pista:</b> ' + preguntas[i].pista;
      fallos = Math.max(fallos, 2);
    };
    bSig.onclick = () => {
      if (i < 0) { i = 0; aciertos = 0; bSig.textContent = 'Siguiente reto →'; pintar(); return; }
      if (i >= preguntas.length - 1) { terminar(); return; }
      i += 1;
      pintar();
    };
    pintar();
  }

  /* ───────────── Quiz ───────────── */
  function barajar(a) {
    const r = a.slice();
    for (let n = r.length - 1; n > 0; n -= 1) {
      const j = Math.floor(Math.random() * (n + 1));
      [r[n], r[j]] = [r[j], r[n]];
    }
    return r;
  }
  function grado(p) {
    if (p >= 90) return ['A', 'Excelente', true];
    if (p >= 80) return ['B', 'Muy bien', true];
    if (p >= 70) return ['C', 'Aprobado', true];
    if (p >= 60) return ['D', 'Regular, repasa los pasos', false];
    return ['F', 'Reprobado, vuelve a estudiar', false];
  }
  function quiz(host, preguntas, cierre, id) {
    const respuestas = {};
    const orden = preguntas.map((q) => barajar(q[1].map((t, oi) => ({ t, ok: oi === q[2] }))));
    host.innerHTML = '<p class="kicker">Evaluación final</p><h2>Demuestra lo que aprendiste</h2><p>Responde todas. Necesitas 70% o más para aprobar.</p>';
    preguntas.forEach((q, i) => {
      const box = el('div', 'q');
      const t = el('strong');
      t.textContent = `${i + 1}. ${q[0]}`;
      const opts = el('div', 'opts');
      orden[i].forEach((o, oi) => {
        const b = el('button');
        b.type = 'button';
        b.textContent = o.t;
        b.onclick = () => {
          if (respuestas[i] != null) return;
          respuestas[i] = oi;
          pintar();
        };
        opts.appendChild(b);
      });
      const fb = el('p', 'feedback');
      box.append(t, opts, fb);
      host.appendChild(box);
    });
    const score = el('div', 'score');
    score.hidden = true;
    const otra = el('button', 'btn', 'Intentar de nuevo');
    otra.type = 'button';
    otra.hidden = true;
    otra.onclick = () => quiz(host, preguntas, cierre, id);
    host.append(score, otra);

    function pintar() {
      $$('.q', host).forEach((box, i) => {
        const el_ = respuestas[i];
        if (el_ == null) return;
        $$('button', box).forEach((b, oi) => {
          b.disabled = true;
          b.classList.toggle('ok', orden[i][oi].ok);
          b.classList.toggle('bad', oi === el_ && !orden[i][oi].ok);
        });
        $('.feedback', box).textContent = (orden[i][el_].ok ? 'Correcto. ' : 'Incorrecto. ') + preguntas[i][3];
      });
      if (Object.keys(respuestas).length === preguntas.length) {
        const ok = preguntas.filter((q, i) => orden[i][respuestas[i]].ok).length;
        const p = Math.round((ok / preguntas.length) * 100);
        const g = grado(p);
        score.hidden = false;
        otra.hidden = false;
        score.classList.toggle('mal', !g[2]);
        score.innerHTML = `<b>${g[0]}</b>${ok} de ${preguntas.length} · ${p}% · ${g[1]}<p>${cierre}</p>`;
        score.scrollIntoView({ behavior: 'smooth', block: 'center' });
        try { window.parent.postMessage({ tipo: 'tutorial-quiz', id, porcentaje: p, aprobado: g[2] }, '*'); } catch (e) { /* sin padre */ }
      }
    }
  }

  /* ───────────── Tarjetas que se voltean ───────────── */
  function flips() {
    $$('.flip').forEach((f) => {
      f.type = 'button';
      f.addEventListener('click', () => f.classList.toggle('on'));
    });
  }

  /* ───────────── Navegación general ───────────── */
  function arrancar(cfg) {
    const SHOTS = cfg.shots;
    const pasos = $$('.paso');
    const riel = $('#riel');
    const barra = $('#barra');
    let idx = 0;
    let todo = false;

    pasos.forEach((p, i) => {
      const b = el('button', 'chip', `<span class="n">${i + 1}</span>${p.dataset.titulo}`);
      b.type = 'button';
      b.onclick = () => mostrar(i);
      riel.appendChild(b);
    });

    function mostrar(n) {
      idx = clamp(n, 0, pasos.length - 1);
      pasos.forEach((p, i) => { p.hidden = todo ? false : i !== idx; });
      [...riel.children].forEach((c, i) => {
        c.classList.toggle('on', !todo && i === idx);
        c.classList.toggle('hecho', i < idx && !todo);
      });
      barra.style.width = todo ? '100%' : ((idx + 1) / pasos.length) * 100 + '%';
      $('#prev').disabled = todo || idx === 0;
      $('#next').disabled = todo || idx === pasos.length - 1;
      $$('.visor', pasos[idx]).forEach((v) => { if (v.parentElement._visor) v.parentElement._visor.ir(0); });
      if (!todo) window.scrollTo({ top: 0, behavior: 'smooth' });
      const activo = riel.children[idx];
      if (activo && activo.scrollIntoView && !todo) activo.scrollIntoView({ block: 'nearest', inline: 'center' });
    }

    $('#prev').onclick = () => mostrar(idx - 1);
    $('#next').onclick = () => mostrar(idx + 1);
    $('#btn-pasos').onclick = () => {
      todo = false;
      document.body.classList.remove('todo');
      $('#btn-pasos').classList.add('on');
      $('#btn-todo').classList.remove('on');
      mostrar(idx);
    };
    $('#btn-todo').onclick = () => {
      todo = true;
      document.body.classList.add('todo');
      $('#btn-todo').classList.add('on');
      $('#btn-pasos').classList.remove('on');
      mostrar(idx);
      $$('.visor').forEach((v) => { if (v.parentElement._visor) v.parentElement._visor.ir(0); });
    };
    document.addEventListener('keydown', (e) => {
      if (todo || /INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName || '')) return;
      if (e.key === 'ArrowRight') mostrar(idx + 1);
      if (e.key === 'ArrowLeft') mostrar(idx - 1);
    });

    $$('[data-visor]').forEach((h) => visor(h, cfg.visores[h.dataset.visor], SHOTS));
    $$('[data-reto]').forEach((h) => reto(h, cfg.retos[h.dataset.reto], SHOTS));
    $$('[data-ir]').forEach((b) => b.addEventListener('click', () => {
      if (todo) { const t = pasos[Number(b.dataset.ir) - 1]; if (t) t.scrollIntoView({ behavior: 'smooth' }); } else mostrar(Number(b.dataset.ir) - 1);
    }));
    flips();
    quiz($('#quiz'), cfg.quiz, cfg.cierre, cfg.id);

    const pedido = Number(new URLSearchParams(location.search).get('paso'));
    mostrar(Number.isFinite(pedido) && pedido > 0 ? pedido - 1 : 0);
  }

  window.TUT = { arrancar, money, pct, clamp, $, $$, el };
})();
