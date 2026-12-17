import { useEffect } from 'react';
import { esSucursalNoVenta, esSucursalRuta } from '../constants/sucursales.js';
import {
  EVENTO_VENTA_ABARROTES_VIVO,
  sincronizarVentaAbiertaDesdePos,
} from '../lib/corteCajaSyncAbarrotes.js';

/**
 * Vigila la venta del corte de abarrotes abierto.
 * Saliente pendiente (sin cierre ni corte de caja): Venta = turno a entregar.
 * Si el saliente ya tiene cierre de Abarrotes o corte de caja: vivo del reloj.
 */
export default function VentaAbarrotesEnVivo({ supabase, sucursal }) {
  useEffect(() => {
    if (!supabase || !sucursal || esSucursalNoVenta(sucursal) || esSucursalRuta(sucursal)) {
      return undefined;
    }

    let cancel = false;
    let debounce = null;
    let enVuelo = false;

    const avisar = (res) => {
      // Avisar también sin «cambio»: la pantalla pudo abrir con venta 0 y el
      // estado ya trae el Total sistema (o tras sync sin diff en nube).
      if (!res?.ok || !res.estado) return;
      window.dispatchEvent(new CustomEvent(EVENTO_VENTA_ABARROTES_VIVO, {
        detail: { sucursal, estado: res.estado, cambio: !!res.cambio },
      }));
    };

    const sync = async () => {
      if (cancel || enVuelo) return;
      enVuelo = true;
      try {
        const res = await sincronizarVentaAbiertaDesdePos(supabase, { sucursal, persistir: true });
        if (!cancel) avisar(res);
      } catch (err) {
        console.warn('[abarrotes-venta-vivo]', err);
      } finally {
        enVuelo = false;
      }
    };

    const programar = () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => { void sync(); }, 700);
    };

    const idPoll = setInterval(() => { void sync(); }, 15_000);
    const onFocus = () => { void sync(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);

    let channel = null;
    try {
      channel = supabase
        .channel(`abarrotes-venta-constante-${sucursal}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'ventas' }, programar)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'cancelaciones' }, programar)
        .subscribe();
    } catch {
      channel = null;
    }

    const idBoot = setTimeout(() => { void sync(); }, 800);

    return () => {
      cancel = true;
      clearTimeout(debounce);
      clearTimeout(idBoot);
      clearInterval(idPoll);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
      if (channel) {
        try { supabase.removeChannel(channel); } catch { /* ignore */ }
      }
    };
  }, [supabase, sucursal]);

  return null;
}
