import { useEffect } from 'react';
import { esSucursalNoVenta, esSucursalRuta } from '../constants/sucursales.js';
import { asegurarCorteCajaAutomatico } from '../lib/corteCajaAutomatico.js';

/**
 * Con la caja abierta, al terminar un turno guarda su corte de caja
 * con los totales del sistema. Después se puede corregir el conteo.
 */
export default function CorteCajaAutomatico({ supabase, sucursal, user }) {
  useEffect(() => {
    if (!supabase || !sucursal || esSucursalNoVenta(sucursal) || esSucursalRuta(sucursal)) {
      return undefined;
    }
    let cancel = false;
    const correr = () => {
      if (cancel) return;
      void asegurarCorteCajaAutomatico(supabase, { sucursal, user });
    };
    const idBoot = setTimeout(correr, 1200);
    const idPoll = setInterval(correr, 30_000);
    const onFocus = () => correr();
    window.addEventListener('focus', onFocus);
    return () => {
      cancel = true;
      clearTimeout(idBoot);
      clearInterval(idPoll);
      window.removeEventListener('focus', onFocus);
    };
  }, [supabase, sucursal, user]);

  return null;
}
