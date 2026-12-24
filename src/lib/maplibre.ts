import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

function resolveMapLibreWorkerUrl(): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const relativePath = `${normalizedBase}maplibre-gl-worker.mjs`;
  if (typeof window !== 'undefined' && window.location?.href) {
    return new URL(relativePath, window.location.href).href;
  }
  return relativePath;
}

// Configure MapLibre GL JS v6 worker URL explicitly before any Map instance is created.
// Serves the upstream self-contained ESM worker directly in both dev and production builds,
// avoiding Vite ?worker_file injection of /@vite/client inside the Web Worker scope.
const workerUrl = resolveMapLibreWorkerUrl();
maplibregl.setWorkerUrl(workerUrl);

export const configuredMapLibreWorkerUrl = workerUrl;
export { maplibregl };
export default maplibregl;
