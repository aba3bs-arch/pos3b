/**
 * Edge Function: envía Web Push (VAPID).
 * Si vienen usuario_ids: solo esos destinatarios (p. ej. vendedor al cobrar crédito).
 * Sin usuario_ids → Admin/Gerente.
 * Modo asalto sin ids: resuelve admin/gerente/indirectos MAIN.
 * Puede excluir el dispositivo origen.
 *
 * Secrets en Supabase → Edge Functions → Secrets:
 *   VAPID_PUBLIC_KEY
 *   VAPID_PRIVATE_KEY
 *   VAPID_SUBJECT=mailto:admin@tu-dominio.com
 *   SUPABASE_URL (auto)
 *   SUPABASE_SERVICE_ROLE_KEY (auto en hosted)
 */
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { opcionesEnvioPush } from './opcionesPush.js';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: cors });
  }

  try {
    const vapidPublic = Deno.env.get('VAPID_PUBLIC_KEY') || '';
    const vapidPrivate = Deno.env.get('VAPID_PRIVATE_KEY') || '';
    const vapidSubject = Deno.env.get('VAPID_SUBJECT') || 'mailto:pos@abarrotes3b.local';
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

    if (!vapidPublic || !vapidPrivate) {
      return json({ ok: false, error: 'Faltan secrets VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY.' }, 500);
    }
    if (!supabaseUrl || !serviceKey) {
      return json({ ok: false, error: 'Falta SUPABASE_URL o SERVICE_ROLE_KEY.' }, 500);
    }

    const body = await req.json().catch(() => ({}));
    const titulo = String(body.titulo || 'POS 3B').slice(0, 120);
    const mensaje = String(body.mensaje || '').slice(0, 240);
    const id = body.id != null ? String(body.id) : null;
    const tipo = body.tipo != null ? String(body.tipo) : null;
    const modo = String(body.modo || '').toLowerCase();
    const esAsalto = modo === 'asalto' || tipo === 'asalto_en_proceso';
    const sucursalId = body.sucursal_id != null ? String(body.sucursal_id) : null;
    const usuarioIds = Array.isArray(body.usuario_ids)
      ? body.usuario_ids.map((x) => String(x)).filter(Boolean)
      : [];
    const idsSet = new Set(usuarioIds);
    const excluirDisp = body.excluir_dispositivo_id != null
      ? String(body.excluir_dispositivo_id)
      : '';

    webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);

    const sb = createClient(supabaseUrl, serviceKey);

    // En asalto, si el cliente no pudo listar destinatarios (RLS), resolver aquí.
    if (esAsalto && idsSet.size === 0) {
      const { data: users } = await sb
        .from('usuarios')
        .select('id, rol, sucursal_id, tipo_empleado, activo')
        .eq('activo', true)
        .limit(400);
      for (const u of users || []) {
        const r = String(u.rol || '').toLowerCase();
        const tipoEmp = String(u.tipo_empleado || '').toLowerCase();
        const suc = String(u.sucursal_id || '').toUpperCase();
        if (r.includes('admin') || r.includes('gerente')) {
          idsSet.add(String(u.id));
          continue;
        }
        if (tipoEmp === 'indirecto' || suc === 'MAIN') {
          idsSet.add(String(u.id));
        }
      }
    }

    const { data: subs, error } = await sb
      .from('pos_push_subscriptions')
      .select('id, endpoint, p256dh, auth, rol, usuario_id, dispositivo_id');

    if (error) {
      return json({ ok: false, error: error.message }, 500);
    }

    const lista = (subs || []).filter((s) => {
      if (excluirDisp && s.dispositivo_id != null && String(s.dispositivo_id) === excluirDisp) {
        return false;
      }
      const r = String(s.rol || '').toLowerCase();
      const uid = s.usuario_id != null ? String(s.usuario_id) : '';
      // Destinatarios concretos (p. ej. vendedor de ruta al cobrar crédito): solo esos.
      if (idsSet.size > 0) {
        return Boolean(uid && idsSet.has(uid));
      }
      if (esAsalto) {
        if (!r) return true;
        return r.includes('admin') || r.includes('gerente') || r.includes('indirect');
      }
      // Sin rol: permitir (dispositivos antiguos); con rol: solo admin/gerente
      if (!r) return true;
      return r.includes('admin') || r.includes('gerente');
    });

    const payload = JSON.stringify({
      titulo,
      mensaje,
      id,
      tipo,
      tag: id ? (esAsalto ? `pos3b-asalto-${id}` : `pos3b-${id}`) : (esAsalto ? 'pos3b-asalto' : `pos3b-${Date.now()}`),
      requireInteraction: true,
      silent: false,
      asalto: esAsalto,
      sucursal_id: sucursalId,
      refuerzo: Boolean(body.refuerzo),
    });

    let enviados = 0;
    const eliminados = [];
    const fallos = [];

    for (const s of lista) {
      const subscription = {
        endpoint: s.endpoint,
        keys: { p256dh: s.p256dh, auth: s.auth },
      };
      // Android no lleva Topic: FCM no entrega la alarma con ese header.
      // iPhone sí, para reemplazar un aviso que todavía está en cola.
      const opcionesEnvio = opcionesEnvioPush(s.endpoint, esAsalto);
      const r = await enviarConReintento(subscription, payload, opcionesEnvio);
      if (r.ok) {
        enviados += 1;
      } else if (r.status === 404 || r.status === 410) {
        eliminados.push(s.id);
      } else {
        fallos.push({ id: s.id, error: r.error || 'error' });
      }
    }

    if (eliminados.length) {
      await sb.from('pos_push_subscriptions').delete().in('id', eliminados);
    }

    return json({
      ok: true,
      enviados,
      total: lista.length,
      eliminados: eliminados.length,
      fallos: fallos.length,
      modo: esAsalto ? 'asalto' : 'default',
      destinatarios_ids: idsSet.size,
    });
  } catch (e) {
    return json({ ok: false, error: String(e?.message || e) }, 500);
  }
});

function statusDe(e: { statusCode?: number; status?: number } | null) {
  return Number(e?.statusCode || e?.status || 0);
}

function falloTransitorio(status: number) {
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

async function enviarConReintento(
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
  payload: string,
  opciones: { TTL: number; urgency: 'high' | 'normal'; topic?: string },
) {
  try {
    await webpush.sendNotification(subscription, payload, opciones);
    return { ok: true as const, status: 201 };
  } catch (e: any) {
    const status = statusDe(e);
    if (!falloTransitorio(status)) {
      return { ok: false as const, status, error: String(e?.message || e) };
    }
    await new Promise((r) => setTimeout(r, 600));
    try {
      await webpush.sendNotification(subscription, payload, opciones);
      return { ok: true as const, status: 201 };
    } catch (e2: any) {
      return { ok: false as const, status: statusDe(e2) || status, error: String(e2?.message || e2) };
    }
  }
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}
