import type { WholesaleFxRate } from '../types';

export const WHOLESALE_FX_URL = 'https://dolarapi.com/v1/dolares/mayorista';
export const MEP_FX_URL = 'https://dolarapi.com/v1/dolares/bolsa';

const FX_CACHE_KEY = 'mff_tc_mayorista_cache_v1';
const MEP_FX_CACHE_KEY = 'mff_tc_mep_cache_v1';

interface DolarApiResponse {
  venta?: unknown;
  fechaActualizacion?: unknown;
}

function normalizeFxRate(raw: unknown): WholesaleFxRate | null {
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

function readCachedFx(cacheKey: string): WholesaleFxRate | null {
  try {
    const raw = window.localStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return normalizeFxRate(parsed);
  } catch {
    return null;
  }
}

function saveCachedFx(cacheKey: string, rate: WholesaleFxRate): void {
  try {
    window.localStorage.setItem(cacheKey, JSON.stringify(rate));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

async function fetchFxRate(
  url: string,
  cacheKey: string,
  label: string,
): Promise<WholesaleFxRate> {
  const response = await fetch(url, {
    method: 'GET',
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`No se pudo obtener la cotización ${label} (error ${response.status}).`);
  }

  const json: unknown = await response.json();
  const normalized = normalizeFxRate(json);
  if (!normalized) {
    throw new Error(`La respuesta de cotización ${label} no es válida.`);
  }

  saveCachedFx(cacheKey, normalized);
  return normalized;
}

export function readCachedWholesaleFx(): WholesaleFxRate | null {
  return readCachedFx(FX_CACHE_KEY);
}

export async function fetchWholesaleFx(): Promise<WholesaleFxRate> {
  return fetchFxRate(WHOLESALE_FX_URL, FX_CACHE_KEY, 'mayorista');
}

export function readCachedMepFx(): WholesaleFxRate | null {
  return readCachedFx(MEP_FX_CACHE_KEY);
}

export async function fetchMepFx(): Promise<WholesaleFxRate> {
  return fetchFxRate(MEP_FX_URL, MEP_FX_CACHE_KEY, 'MEP');
}
