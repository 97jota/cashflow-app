import type { WholesaleFxRate } from '../types';

export const WHOLESALE_FX_URL = 'https://dolarapi.com/v1/dolares/mayorista';

const FX_CACHE_KEY = 'mff_tc_mayorista_cache_v1';

interface DolarApiResponse {
  venta?: unknown;
  fechaActualizacion?: unknown;
}

function normalizeWholesaleFx(raw: unknown): WholesaleFxRate | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as DolarApiResponse;
  const venta = typeof data.venta === 'number' ? data.venta : Number(data.venta);
  if (!Number.isFinite(venta) || venta <= 0) return null;

  const fechaActualizacion =
    typeof data.fechaActualizacion === 'string' && data.fechaActualizacion.trim().length > 0
      ? data.fechaActualizacion.trim()
      : null;

  return { venta, fechaActualizacion };
}

export function readCachedWholesaleFx(): WholesaleFxRate | null {
  try {
    const raw = window.localStorage.getItem(FX_CACHE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return normalizeWholesaleFx(parsed);
  } catch {
    return null;
  }
}

function saveCachedWholesaleFx(rate: WholesaleFxRate): void {
  try {
    window.localStorage.setItem(FX_CACHE_KEY, JSON.stringify(rate));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

export async function fetchWholesaleFx(): Promise<WholesaleFxRate> {
  const response = await fetch(WHOLESALE_FX_URL, {
    method: 'GET',
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`No se pudo obtener la cotización mayorista (error ${response.status}).`);
  }

  const json: unknown = await response.json();
  const normalized = normalizeWholesaleFx(json);
  if (!normalized) {
    throw new Error('La respuesta de cotización mayorista no es válida.');
  }

  saveCachedWholesaleFx(normalized);
  return normalized;
}
