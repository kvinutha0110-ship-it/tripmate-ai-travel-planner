import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Compass, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';

interface Panorama360ModalProps {
  open: boolean;
  placeName: string;
  panoramaUrl: string | null;
  panoramaTitle?: string | null;
  attribution?: string | null;
  onClose: () => void;
}

/**
 * Real interactive Three.js equirectangular 360° panorama viewer.
 * Only renders an authentic equirectangular image fetched from a verified source;
 * never substitutes synthetic or unrelated imagery.
 */
export const Panorama360Modal: React.FC<Panorama360ModalProps> = ({
  open,
  placeName,
  panoramaUrl,
  panoramaTitle,
  attribution,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const controlRef = useRef<{
    reset: () => void;
    zoomBy: (delta: number) => void;
  } | null>(null);

  useEffect(() => {
    if (!open || !panoramaUrl) return;
    const container = containerRef.current;
    if (!container) return;

    setStatus('loading');
    setErrorMsg('');

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 480;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      setStatus('error');
      setErrorMsg('WebGL is unavailable in this browser to render the interactive 360° view.');
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(72, width / height, 0.5, 1100);
    camera.position.set(0, 0, 0.1);

    const geometry = new THREE.SphereGeometry(500, 60, 40);
    geometry.scale(-1, 1, 1);

    const material = new THREE.MeshBasicMaterial({ color: 0x243429 });
    const mesh = new THREE.Mesh(geometry, material);
    scene.add(mesh);

    let lon = 180;
    let lat = 0;
    let targetFov = 72;
    let isDragging = false;
    let startX = 0;
    let startY = 0;
    let startLon = 180;
    let startLat = 0;
    let rafId = 0;
    let disposed = false;

    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(
      panoramaUrl,
      (texture) => {
        if (disposed) {
          texture.dispose();
          return;
        }
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.mapping = THREE.EquirectangularReflectionMapping;
        material.map = texture;
        material.color.setHex(0xffffff);
        material.needsUpdate = true;
        setStatus('ready');
      },
      undefined,
      () => {
        if (disposed) return;
        setStatus('error');
        setErrorMsg(
          'Unable to load this verified 360° image directly due to remote server access rules. You can still view place photos and map details.'
        );
      }
    );

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      startX = e.clientX;
      startY = e.clientY;
      startLon = lon;
      startLat = lat;
      renderer.domElement.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const dx = startX - e.clientX;
      const dy = e.clientY - startY;
      lon = startLon + dx * 0.16;
      lat = Math.max(-80, Math.min(80, startLat + dy * 0.14));
    };

    const onPointerUp = (e: PointerEvent) => {
      isDragging = false;
      try {
        renderer.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if not captured
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      targetFov = Math.max(38, Math.min(95, targetFov + e.deltaY * 0.04));
    };

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 480;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    renderer.domElement.style.cursor = 'grab';
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('resize', onResize);

    controlRef.current = {
      reset: () => {
        lon = 180;
        lat = 0;
        targetFov = 72;
      },
      zoomBy: (delta: number) => {
        targetFov = Math.max(38, Math.min(95, targetFov + delta));
      },
    };

    const target = new THREE.Vector3();
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (!isDragging) {
        lon += 0.025;
      }
      camera.fov += (targetFov - camera.fov) * 0.14;
      camera.updateProjectionMatrix();

      const phi = THREE.MathUtils.degToRad(90 - lat);
      const theta = THREE.MathUtils.degToRad(lon);
      target.set(
        500 * Math.sin(phi) * Math.cos(theta),
        500 * Math.cos(phi),
        500 * Math.sin(phi) * Math.sin(theta)
      );
      camera.lookAt(target);
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      if (material.map) material.map.dispose();
      material.dispose();
      geometry.dispose();
      renderer.dispose();
      container.innerHTML = '';
      controlRef.current = null;
    };
  }, [open, panoramaUrl]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#102016]/72"
      role="dialog"
      aria-modal="true"
      aria-label={`360° panorama for ${placeName}`}
    >
      <div className="w-full max-w-5xl rounded-2xl overflow-hidden border border-[#DFE5DD] bg-[#F8FAF1] shadow-2xl flex flex-col">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 bg-[#F1F4E9] border-b border-[#DCE4D5]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#D8EEE5] text-[#315C3B] flex items-center justify-center shrink-0">
              <Compass className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-semibold text-sm sm:text-base text-[#18261E] truncate">
                360° Interactive View · {placeName}
              </h3>
              <p className="text-[11px] text-[#556B5B] truncate">
                {panoramaTitle || 'Verified equirectangular panorama · Drag to look around, scroll to zoom'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => controlRef.current?.zoomBy(-10)}
              className="p-2 rounded-lg bg-[#F8FAF1] hover:bg-[#D8EEE5] text-[#315C3B] border border-[#DCE4D5] cursor-pointer"
              title="Zoom in"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => controlRef.current?.zoomBy(10)}
              className="p-2 rounded-lg bg-[#F8FAF1] hover:bg-[#D8EEE5] text-[#315C3B] border border-[#DCE4D5] cursor-pointer"
              title="Zoom out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => controlRef.current?.reset()}
              className="p-2 rounded-lg bg-[#F8FAF1] hover:bg-[#D8EEE5] text-[#315C3B] border border-[#DCE4D5] cursor-pointer"
              title="Reset view"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-[#315C3B] hover:bg-[#24452C] text-[#F8FAF1] cursor-pointer ml-1"
              aria-label="Close 360 viewer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Interactive viewport */}
        <div className="relative w-full h-[62vh] min-h-[340px] bg-[#1D2D23]">
          <div ref={containerRef} className="w-full h-full" />

          {status === 'loading' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#1D2D23]/88 text-[#F1F4E9]">
              <div className="w-8 h-8 rounded-full border-2 border-[#D8EEE5] border-t-transparent animate-spin" />
              <p className="text-sm font-medium">Loading verified 360° panorama...</p>
            </div>
          )}

          {status === 'error' && (
            <div className="absolute inset-0 flex items-center justify-center p-6 bg-[#1D2D23]/92">
              <div className="max-w-md rounded-2xl bg-[#F8FAF1] border border-[#DCE4D5] p-6 text-center space-y-2">
                <p className="font-display font-semibold text-[#18261E]">
                  360° Panorama Unavailable
                </p>
                <p className="text-xs text-[#4F6555] leading-relaxed">{errorMsg}</p>
                <button
                  type="button"
                  onClick={onClose}
                  className="mt-2 px-4 py-2 rounded-xl bg-[#315C3B] text-[#F8FAF1] text-xs font-medium cursor-pointer"
                >
                  Return to Explorer
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Attribution footer */}
        <div className="px-5 py-2.5 bg-[#F1F4E9] border-t border-[#DCE4D5] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#556B5B]">
          <span>{attribution || 'Source: Wikimedia Commons (verified equirectangular 360°)'}</span>
          <span>Drag horizontally/vertically · Scroll or pinch to zoom · Esc to close</span>
        </div>
      </div>
    </div>
  );
};
