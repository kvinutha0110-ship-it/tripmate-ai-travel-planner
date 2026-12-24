import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

// Configure MapLibre GL JS v6 worker URL explicitly before any Map instance is created.
// Prevents Vite dependency optimization or chunk relocation from resolving to a missing .vite/deps path.
maplibregl.setWorkerUrl(workerUrl);

export const configuredMapLibreWorkerUrl = workerUrl;
export { maplibregl };
export default maplibregl;
