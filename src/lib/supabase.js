import { createClient } from '@supabase/supabase-js';

function esPlaceholder(val) {
  const s = String(val || '').trim().toLowerCase();
  if (!s) return true;
  return s.includes('tu-proyecto') || s.includes('tu_anon') || s.includes('tu-clave') || s === 'tu_clave_anon';
}

// Respaldo embebido (mismos valores públicos de public/pos3b-config.js): si ese
// script no descarga (red inestable, deploy en curso), la app no queda sin nube.
const FALLBACK_URL = 'https://bablzxlaospziombkpdd.supabase.co';
const FALLBACK_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJhYmx6eGxhb3NwemlvbWJrcGRkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc2ODk3OTUsImV4cCI6MjA5MzI2NTc5NX0.GOWpyIBGK8FdobF5_g3oRlW2_X_WOFk-ao8CQQVKkhg';

function leerCredencialesSupabase() {
  const runtime =
    typeof window !== 'undefined' && window.__POS3B_CONFIG__
      ? window.__POS3B_CONFIG__
      : null;
  const envUrl = import.meta.env.VITE_SUPABASE_URL;
  const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  const url = (!esPlaceholder(envUrl) ? envUrl : null)
    || (!esPlaceholder(runtime?.url) ? runtime.url : null)
    || FALLBACK_URL;
  const key = (!esPlaceholder(envKey) ? envKey : null)
    || (!esPlaceholder(runtime?.anonKey) ? runtime.anonKey : null)
    || FALLBACK_ANON_KEY;
  return { url, key };
}

/** URL y anon key ya públicas en el cliente. El service worker las usa para renovar el push con la app cerrada. */
export function credencialesSupabasePublicas() {
  return leerCredencialesSupabase();
}

/** Cliente Supabase; se inicializa en main.jsx tras cargar pos3b-config.js */
export let supabase = null;
export let supabaseConfigured = false;

export function initSupabaseClient() {
  const { url, key } = leerCredencialesSupabase();
  supabaseConfigured = Boolean(url && key);
  supabase = supabaseConfigured ? createClient(url, key) : null;
  return supabase;
}
