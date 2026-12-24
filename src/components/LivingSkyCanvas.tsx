import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useLivingSky } from '../contexts/LivingSkyContext';
import { computeAtmospherePalette, computeLiveCelestialState } from '../lib/astronomy';
import {
  buildMountainRidgeGeometry,
  createCloudPuffTexture,
  createGlowSpriteTexture,
  createLunarTextures,
  createSolarTexture,
} from '../lib/skyTextures';

// Pre-allocated scratch math helpers (zero GC inside animation loop)
const _targetSunDir = new THREE.Vector3();
const _currSunDir = new THREE.Vector3(0, 0.5, -0.86).normalize();
const _targetMoonDir = new THREE.Vector3();
const _currMoonDir = new THREE.Vector3(-0.3, 0.4, -0.86).normalize();
const _tempColor = new THREE.Color();
const _moonLightVec = new THREE.Vector3();
const _sunVisDir = new THREE.Vector3();
const _moonVisDir = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const LivingSkyCanvas: React.FC = () => {
  const { mode, location, snapshot, palette, isSkyActive } = useLivingSky();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const resizeRef = useRef<(() => void) | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  // Latest astronomical & palette targets stored in ref so Three.js loop never tears down
  const liveStateRef = useRef({
    mode,
    location,
    snapshot,
    palette,
    isSkyActive,
  });
  liveStateRef.current = { mode, location, snapshot, palette, isSkyActive };

  // Keep renderer dimensions accurate when switching back from Default mode
  useEffect(() => {
    if (isSkyActive) {
      resizeRef.current?.();
    }
  }, [isSkyActive]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);

    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.setAttribute('aria-hidden', 'true');
    container.appendChild(canvas);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    canvas.addEventListener('webglcontextlost', handleContextLost, false);

    // Scene & Camera (panoramic coastal-mountain horizon framing)
    const scene = new THREE.Scene();
    const fog = new THREE.FogExp2('#BDD5EA', 0.0014);
    scene.fog = fog;

    const computeFov = (aspect: number) => (aspect < 0.8 ? 64 : aspect < 1.2 ? 56 : 52);
    const initialAspect = window.innerWidth / Math.max(1, window.innerHeight);
    const camera = new THREE.PerspectiveCamera(computeFov(initialAspect), initialAspect, 0.5, 1800);
    camera.position.set(0, 14, 0);
    camera.lookAt(0, 34, -200);

    // Outdoor scene lights (no studio RoomEnvironment so night mountains stay genuinely nocturnal)
    const hemiLight = new THREE.HemisphereLight('#B8DAF7', '#4D5C58', 1.15);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight('#FFF5E0', 3.0);
    sunLight.position.set(0, 120, -250);
    scene.add(sunLight);

    const moonLight = new THREE.DirectionalLight('#DCE7F7', 0.0);
    moonLight.position.set(-80, 90, -240);
    scene.add(moonLight);

    // ------------------------------------------------------------------
    // 1. Custom GLSL Atmospheric Scattering Sky Dome
    // ------------------------------------------------------------------
    const skyGeo = new THREE.SphereGeometry(950, 48, 32);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenith: { value: new THREE.Color('#1F5FA3') },
        uMid: { value: new THREE.Color('#5D9BD4') },
        uHorizon: { value: new THREE.Color('#C6DEF2') },
        uSunGlow: { value: new THREE.Color('#FFF7DF') },
        uSunDir: { value: new THREE.Vector3(0, 0.45, -0.89).normalize() },
        uSunAlt: { value: 0.45 },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform vec3 uSunGlow;
        uniform vec3 uSunDir;
        uniform float uSunAlt;
        varying vec3 vWorldDir;

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, -0.15, 1.0);

          // Rayleigh vertical atmospheric gradient
          float lowerMix = smoothstep(-0.04, 0.24, h);
          float upperMix = smoothstep(0.18, 0.85, h);
          vec3 col = mix(uHorizon, uMid, lowerMix);
          col = mix(col, uZenith, upperMix);

          // Mie forward atmospheric scatter halo around the solar azimuth
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float horizonBand = exp(-max(dir.y, 0.0) * 6.0);
          float scatterBroad = pow(sunDot, 4.0) * (0.28 + 0.48 * horizonBand);
          float scatterTight = pow(sunDot, 28.0) * 0.42;
          float sunDayFactor = smoothstep(-0.22, 0.06, uSunAlt);

          col += uSunGlow * (scatterBroad + scatterTight) * sunDayFactor;

          // Subtle low-altitude horizon band warmth during golden hour
          float goldenWeight = (1.0 - smoothstep(-0.08, 0.32, uSunAlt)) * smoothstep(-0.24, -0.02, uSunAlt);
          col = mix(col, uHorizon * 1.12, horizonBand * goldenWeight * 0.45);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    scene.add(skyDome);

    // ------------------------------------------------------------------
    // 2. Subtle Varied-Magnitude Starfield (Night & Deep Twilight)
    // ------------------------------------------------------------------
    const starCount = 950;
    const starPos = new Float32Array(starCount * 3);
    const starSizes = new Float32Array(starCount);
    const starColors = new Float32Array(starCount * 3);
    const colorChoices = [
      new THREE.Color('#FFFFFF'),
      new THREE.Color('#DBEAFE'),
      new THREE.Color('#FEF3C7'),
      new THREE.Color('#E2E8F0'),
    ];
    for (let i = 0; i < starCount; i++) {
      const theta = (Math.random() - 0.5) * Math.PI * 1.6;
      const phi = Math.acos(0.05 + Math.random() * 0.94); // upper hemisphere
      const r = 780;
      starPos[i * 3] = Math.sin(phi) * Math.sin(theta) * r;
      starPos[i * 3 + 1] = Math.cos(phi) * r;
      starPos[i * 3 + 2] = -Math.abs(Math.sin(phi) * Math.cos(theta)) * r;
      starSizes[i] = 1.2 + Math.pow(Math.random(), 2.8) * 3.0;
      const c = colorChoices[Math.floor(Math.random() * colorChoices.length)];
      starColors[i * 3] = c.r;
      starColors[i * 3 + 1] = c.g;
      starColors[i * 3 + 2] = c.b;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSizes, 1));
    starGeo.setAttribute('aColor', new THREE.BufferAttribute(starColors, 3));
    const starMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uOpacity: { value: 0 },
        uTime: { value: 0 },
      },
      vertexShader: `
        attribute float aSize;
        attribute vec3 aColor;
        uniform float uTime;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          vColor = aColor;
          vTwinkle = 0.78 + 0.22 * sin(uTime * 1.15 + position.x * 0.08 + position.y * 0.11);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (340.0 / max(1.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          float alpha = smoothstep(0.5, 0.05, d) * uOpacity * vTwinkle;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(vColor, alpha);
        }
      `,
    });
    const starField = new THREE.Points(starGeo, starMat);
    scene.add(starField);

    // ------------------------------------------------------------------
    // 3. Actual 3D Sun (Photosphere + Atmospheric Fresnel + Corona)
    // ------------------------------------------------------------------
    const sunGroup = new THREE.Group();
    const solarTex = createSolarTexture(maxAnisotropy);
    const sunCoreGeo = new THREE.SphereGeometry(24, 40, 32);
    const sunCoreMat = new THREE.MeshBasicMaterial({
      map: solarTex,
      color: new THREE.Color('#FFF7E6'),
      fog: false,
    });
    const sunCore = new THREE.Mesh(sunCoreGeo, sunCoreMat);
    sunGroup.add(sunCore);

    // Limb atmospheric shell
    const sunRimGeo = new THREE.SphereGeometry(28.5, 32, 24);
    const sunRimMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: {
        uColor: { value: new THREE.Color('#FFD28A') },
        uOpacity: { value: 0.72 },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          float fres = 1.0 - max(dot(normalize(vNormal), normalize(vViewPos)), 0.0);
          float glow = pow(fres, 2.2) * uOpacity;
          gl_FragColor = vec4(uColor, glow);
        }
      `,
    });
    const sunRim = new THREE.Mesh(sunRimGeo, sunRimMat);
    sunGroup.add(sunRim);

    const glowTex = createGlowSpriteTexture();
    const sunHaloMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: new THREE.Color('#FFE2AE'),
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const sunHalo = new THREE.Sprite(sunHaloMat);
    sunHalo.scale.set(175, 175, 1);
    sunGroup.add(sunHalo);

    const sunWideHaloMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: new THREE.Color('#FFB86C'),
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const sunWideHalo = new THREE.Sprite(sunWideHaloMat);
    sunWideHalo.scale.set(320, 320, 1);
    sunGroup.add(sunWideHalo);

    scene.add(sunGroup);

    // ------------------------------------------------------------------
    // 4. Actual 3D Moon (Detailed Cratered Albedo + Bump + Real Phase)
    // ------------------------------------------------------------------
    const moonGroup = new THREE.Group();
    const { map: moonMap, bumpMap: moonBump } = createLunarTextures(maxAnisotropy);
    const moonGeo = new THREE.SphereGeometry(18, 48, 36);
    const moonMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: true,
      fog: false,
      uniforms: {
        uMap: { value: moonMap },
        uBumpMap: { value: moonBump },
        uPhaseDir: { value: new THREE.Vector3(0, 0.08, 1).normalize() },
        uLitColor: { value: new THREE.Color('#F2F6FC') },
        uEarthshineColor: { value: new THREE.Color('#223452') },
        uOpacity: { value: 1.0 },
        uEarthshine: { value: 0.14 },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalView;
        void main() {
          vUv = uv;
          // Orient shading normal in stable group-space (+Z facing viewer)
          vNormalView = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform sampler2D uBumpMap;
        uniform vec3 uPhaseDir;
        uniform vec3 uLitColor;
        uniform vec3 uEarthshineColor;
        uniform float uOpacity;
        uniform float uEarthshine;
        varying vec2 vUv;
        varying vec3 vNormalView;

        void main() {
          vec3 albedo = texture2D(uMap, vUv).rgb;
          float hC = texture2D(uBumpMap, vUv).r;
          float hU = texture2D(uBumpMap, vUv + vec2(0.0025, 0.0)).r;
          float hV = texture2D(uBumpMap, vUv + vec2(0.0, 0.0025)).r;

          vec3 N = normalize(vNormalView + vec3((hC - hU) * 1.4, (hC - hV) * 1.4, 0.0));
          vec3 L = normalize(uPhaseDir);

          // Crisp lunar terminator with subtle Lommel-Seeliger-like softness
          float ndl = dot(N, L);
          float lit = smoothstep(-0.08, 0.28, ndl) * 0.85 + max(ndl, 0.0) * 0.15;
          vec3 col = albedo * (uLitColor * lit * 1.35 + uEarthshineColor * uEarthshine);

          // Subtle soft limb edge blending against atmosphere
          float limb = clamp(N.z, 0.0, 1.0);
          float edgeFade = smoothstep(0.0, 0.14, limb);
          gl_FragColor = vec4(col, uOpacity * edgeFade);
        }
      `,
    });
    const moonMesh = new THREE.Mesh(moonGeo, moonMat);
    moonGroup.add(moonMesh);

    const moonHaloMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: new THREE.Color('#BFD6F6'),
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const moonHalo = new THREE.Sprite(moonHaloMat);
    moonHalo.scale.set(92, 92, 1);
    moonGroup.add(moonHalo);
    scene.add(moonGroup);

    // ------------------------------------------------------------------
    // 5. Layered Drifting Volumetric-Style Clouds
    // ------------------------------------------------------------------
    const cloudTexA = createCloudPuffTexture(19);
    const cloudTexB = createCloudPuffTexture(53);
    const cloudGroup = new THREE.Group();

    interface CloudItem {
      sprite: THREE.Sprite;
      speed: number;
      baseX: number;
      baseY: number;
      wrapWidth: number;
      baseOpacity: number;
    }
    const clouds: CloudItem[] = [];

    for (let i = 0; i < 32; i++) {
      const layer = i % 3; // 0 far horizon bank, 1 mid cumulus, 2 high wispy cirrus
      const tex = i % 2 === 0 ? cloudTexA : cloudTexB;
      const mat = new THREE.SpriteMaterial({
        map: tex,
        color: new THREE.Color('#FFFFFF'),
        transparent: true,
        opacity: 0.68,
        depthWrite: false,
        fog: layer === 0,
      });
      const sprite = new THREE.Sprite(mat);
      const x = -640 + (i / 31) * 1280 + (Math.random() - 0.5) * 85;
      const y =
        layer === 0
          ? 78 + Math.random() * 44
          : layer === 1
            ? 122 + Math.random() * 64
            : 185 + Math.random() * 58;
      const z =
        layer === 0
          ? -570 - Math.random() * 80
          : layer === 1
            ? -455 - Math.random() * 75
            : -380 - Math.random() * 60;
      const scaleW = layer === 0 ? 255 + Math.random() * 125 : layer === 1 ? 195 + Math.random() * 100 : 210 + Math.random() * 95;
      const scaleH = scaleW * (layer === 2 ? 0.22 + Math.random() * 0.06 : 0.30 + Math.random() * 0.09);
      sprite.position.set(x, y, z);
      sprite.scale.set(scaleW, scaleH, 1);
      cloudGroup.add(sprite);

      clouds.push({
        sprite,
        speed: (layer === 0 ? 1.5 : layer === 1 ? 2.6 : 3.9) * (0.85 + Math.random() * 0.3),
        baseX: x,
        baseY: y,
        wrapWidth: 1380,
        baseOpacity: layer === 0 ? 0.56 : layer === 1 ? 0.78 : 0.58,
      });
    }
    scene.add(cloudGroup);

    // ------------------------------------------------------------------
    // 6. Layered Procedural Mountain Silhouettes (Atmospheric Perspective)
    // ------------------------------------------------------------------
    const mtnFarGeo = buildMountainRidgeGeometry(1650, 128, -560, 110, 11);
    const mtnFarMat = new THREE.MeshStandardMaterial({
      color: '#8BAAC4',
      roughness: 0.96,
      metalness: 0.0,
      fog: true,
    });
    const mtnFar = new THREE.Mesh(mtnFarGeo, mtnFarMat);
    scene.add(mtnFar);

    const mtnMidGeo = buildMountainRidgeGeometry(1350, 96, -420, 110, 29);
    const mtnMidMat = new THREE.MeshStandardMaterial({
      color: '#527086',
      roughness: 0.94,
      metalness: 0.0,
      fog: true,
    });
    const mtnMid = new THREE.Mesh(mtnMidGeo, mtnMidMat);
    scene.add(mtnMid);

    const mtnNearGeo = buildMountainRidgeGeometry(1100, 68, -295, 110, 61);
    const mtnNearMat = new THREE.MeshStandardMaterial({
      color: '#2F4858',
      roughness: 0.92,
      metalness: 0.02,
      fog: true,
    });
    const mtnNear = new THREE.Mesh(mtnNearGeo, mtnNearMat);
    scene.add(mtnNear);

    // ------------------------------------------------------------------
    // 7. Distant Coastal City Lights (Illuminate Smoothly After Sunset)
    // ------------------------------------------------------------------
    const cityCount = 240;
    const cityPos = new Float32Array(cityCount * 3);
    const cityColors = new Float32Array(cityCount * 3);
    const warmAmber = new THREE.Color('#FFD180');
    const softGold = new THREE.Color('#FFE8B6');
    const coolWhite = new THREE.Color('#DCEBFF');
    for (let i = 0; i < cityCount; i++) {
      // Cluster along left and right bay flanks hugging the shoreline near y = 0.6..6
      const side = Math.random() < 0.5 ? -1 : 1;
      const distFromCenter = 95 + Math.pow(Math.random(), 0.75) * 320;
      cityPos[i * 3] = side * distFromCenter;
      cityPos[i * 3 + 1] = 0.8 + Math.pow(Math.random(), 2.2) * 14;
      cityPos[i * 3 + 2] = -280 - Math.random() * 14;
      const c = i % 7 === 0 ? coolWhite : i % 2 === 0 ? warmAmber : softGold;
      cityColors[i * 3] = c.r;
      cityColors[i * 3 + 1] = c.g;
      cityColors[i * 3 + 2] = c.b;
    }
    const cityGeo = new THREE.BufferGeometry();
    cityGeo.setAttribute('position', new THREE.BufferAttribute(cityPos, 3));
    cityGeo.setAttribute('aColor', new THREE.BufferAttribute(cityColors, 3));
    const cityMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uOpacity: { value: 0 },
      },
      vertexShader: `
        attribute vec3 aColor;
        varying vec3 vColor;
        void main() {
          vColor = aColor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(2.8 * (260.0 / max(1.0, -mv.z)), 1.5, 4.2);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying vec3 vColor;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          float alpha = smoothstep(0.5, 0.08, d) * uOpacity;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(vColor, alpha);
        }
      `,
    });
    const cityLights = new THREE.Points(cityGeo, cityMat);
    scene.add(cityLights);

    // ------------------------------------------------------------------
    // 8. Animated Water Surface with Sun/Moon Glitter Reflection Path
    // ------------------------------------------------------------------
    const waterGeo = new THREE.PlaneGeometry(1800, 700, 1, 1);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.ShaderMaterial({
      fog: true,
      uniforms: {
        ...THREE.UniformsLib.fog,
        uTime: { value: 0 },
        uWaterBase: { value: new THREE.Color('#145385') },
        uWaterShallow: { value: new THREE.Color('#4888B5') },
        uSkyHorizon: { value: new THREE.Color('#C6DEF2') },
        uLightDir: { value: new THREE.Vector3(0, 0.45, -0.89).normalize() },
        uLightColor: { value: new THREE.Color('#FFF5E0') },
        uLightStrength: { value: 1.0 },
        uCityGlow: { value: 0.0 },
      },
      vertexShader: `
        #include <fog_pars_vertex>
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vec4 mvPosition = viewMatrix * wp;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: `
        #include <fog_pars_fragment>
        uniform float uTime;
        uniform vec3 uWaterBase;
        uniform vec3 uWaterShallow;
        uniform vec3 uSkyHorizon;
        uniform vec3 uLightDir;
        uniform vec3 uLightColor;
        uniform float uLightStrength;
        uniform float uCityGlow;
        varying vec3 vWorldPos;

        float wave(vec2 p, float t) {
          float w = 0.0;
          w += sin(p.x * 0.11 + p.y * 0.28 + t * 1.15) * 0.35;
          w += sin(p.x * -0.07 + p.y * 0.44 + t * 1.45) * 0.25;
          w += sin(p.x * 0.23 + p.y * 0.72 + t * 1.9) * 0.14;
          w += sin(p.x * -0.18 + p.y * 1.15 - t * 1.3) * 0.09;
          return w;
        }

        void main() {
          vec2 p = vWorldPos.xz;
          float eps = 0.65;
          float hC = wave(p, uTime);
          float hX = wave(p + vec2(eps, 0.0), uTime);
          float hZ = wave(p + vec2(0.0, eps), uTime);
          vec3 N = normalize(vec3((hC - hX) * 0.09, 1.0, (hC - hZ) * 0.14));

          vec3 V = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);

          // Blend deep water -> horizon reflection
          vec3 baseCol = mix(uWaterBase, uWaterShallow, clamp(smoothstep(-320.0, -30.0, vWorldPos.z), 0.0, 1.0) * 0.42);
          vec3 col = mix(baseCol, uSkyHorizon, fresnel * 0.72);

          // Crisp shimmering sun/moon reflection glitter path
          vec3 L = normalize(uLightDir);
          vec3 H = normalize(L + V);
          float specBroad = pow(max(dot(N, H), 0.0), 34.0) * 0.48;
          float specSharp = pow(max(dot(N, H), 0.0), 210.0) * 1.65;
          col += uLightColor * (specBroad + specSharp) * uLightStrength;

          // Subtle warm coastal city reflection shimmer along bay sides at night
          float sideMask = smoothstep(75.0, 210.0, abs(vWorldPos.x)) * smoothstep(-320.0, -190.0, vWorldPos.z);
          float cityRipple = 0.55 + 0.45 * sin(p.y * 0.65 + uTime * 1.7 + p.x * 0.05);
          col += vec3(1.0, 0.78, 0.42) * sideMask * cityRipple * uCityGlow * 0.12;

          gl_FragColor = vec4(col, 1.0);
          #include <fog_fragment>
        }
      `,
    });
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.set(0, -1, -340);
    scene.add(waterMesh);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // ------------------------------------------------------------------
    // Continuous Animation Loop with Exponential Damping & Visibility Pause
    // ------------------------------------------------------------------
    let frameId = 0;
    let isDisposed = false;
    let lastTime = performance.now();
    let lastPaletteMs = 0;
    let lastDomSyncMs = 0;
    let livePalette = liveStateRef.current.palette;
    let elapsed = 0;
    let initialized = false;

    const SKY_RADIUS = 640;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (isDisposed) {
          gl.deleteSync(sync);
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 6);
    }

    function stepFrame(now: number) {
      if (isDisposed) return;

      const dt = Math.min(0.1, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const {
        mode: activeMode,
        location: loc,
        snapshot: snap,
        palette: ctxPal,
        isSkyActive: active,
      } = liveStateRef.current;

      // Skip GPU work if tab is hidden or user chose Default plain background
      if (document.visibilityState === 'hidden' || !active) {
        if (isSoftwareGl) {
          frameId = window.setTimeout(() => stepFrame(performance.now()), 250);
        } else {
          frameId = requestAnimationFrame(stepFrame);
        }
        return;
      }

      const motionScale = prefersReducedMotion ? 0.12 : 1.0;
      elapsed += dt * motionScale;

      // Damping factor (instant snap on first frame, silky smooth thereafter)
      const dampLambda = initialized ? 3.2 : 1000;
      initialized = true;

      // In Automatic mode, compute real-time astronomical coordinates EVERY frame directly
      // from Date.now() so the 3D sun & moon glide continuously without React re-renders.
      let sunAltDeg: number;
      let sunAltRad: number;
      let sunAzDeg: number;
      let sunDirTuple: [number, number, number];
      let moonAltDeg: number;
      let moonDirTuple: [number, number, number];
      let moonFraction: number;
      let moonPhase: number;
      let pal = ctxPal;

      if (activeMode === 'automatic') {
        const nowMs = Date.now();
        const live = computeLiveCelestialState(nowMs, loc);
        sunAltDeg = live.sunAltitudeDeg;
        sunAltRad = live.sunAltitudeRad;
        sunAzDeg = live.sunAzimuthDeg;
        sunDirTuple = live.sun3DDir;
        moonAltDeg = live.moonAltitudeDeg;
        moonDirTuple = live.moon3DDir;
        moonFraction = live.moonFraction;
        moonPhase = live.moonPhase;

        if (now - lastPaletteMs >= 100) {
          lastPaletteMs = now;
          livePalette = computeAtmospherePalette(live.sunAltitudeDeg, live.isMorningHalf);
        }
        pal = livePalette;
      } else {
        sunAltDeg = snap.sunAltitudeDeg;
        sunAltRad = snap.sunAltitudeRad;
        sunAzDeg = snap.sunAzimuthDeg;
        sunDirTuple = snap.sun3DDir;
        moonAltDeg = snap.moonAltitudeDeg;
        moonDirTuple = snap.moon3DDir;
        moonFraction = snap.moonFraction;
        moonPhase = snap.moonPhase;
        livePalette = ctxPal;
      }

      // Periodically sync live astronomical readout attributes on the container (every ~2s)
      if (rootRef.current && now - lastDomSyncMs > 2000) {
        lastDomSyncMs = now;
        rootRef.current.setAttribute('data-sun-alt', sunAltDeg.toFixed(2));
        rootRef.current.setAttribute('data-sun-az', sunAzDeg.toFixed(2));
        rootRef.current.setAttribute('data-moon-alt', moonAltDeg.toFixed(2));
        rootRef.current.setAttribute('data-moon-visible', moonAltDeg > -1 ? 'true' : 'false');
      }

      // 1. Update Sun astronomical 3D direction (East -X -> Solar Noon high center -> West +X)
      const aspectSpreadX = camera.aspect < 0.8 ? 0.28 : camera.aspect < 1.2 ? 0.52 : 0.68;
      _targetSunDir.set(sunDirTuple[0], sunDirTuple[1], sunDirTuple[2]).normalize();
      _currSunDir.x = THREE.MathUtils.damp(_currSunDir.x, _targetSunDir.x, dampLambda, dt);
      _currSunDir.y = THREE.MathUtils.damp(_currSunDir.y, _targetSunDir.y, dampLambda, dt);
      _currSunDir.z = THREE.MathUtils.damp(_currSunDir.z, _targetSunDir.z, dampLambda, dt);
      _currSunDir.normalize();

      const sunVisY = _currSunDir.y * 0.42;
      const sunVisX = _currSunDir.x * aspectSpreadX;
      const sunVisZ = -Math.max(
        0.54,
        Math.sqrt(Math.max(0.05, 1 - sunVisX * sunVisX - Math.max(0, sunVisY) * Math.max(0, sunVisY)))
      );

      sunGroup.position.set(
        sunVisX * SKY_RADIUS,
        sunVisY * SKY_RADIUS + 20,
        sunVisZ * SKY_RADIUS
      );
      sunGroup.visible = sunAltDeg > -6.5;
      sunCore.rotation.y += dt * 0.02 * motionScale;

      // 2. Update Moon strictly from its real astronomical SunCalc position (NO fake fallback moon!)
      _targetMoonDir.set(moonDirTuple[0], moonDirTuple[1], moonDirTuple[2]).normalize();
      _currMoonDir.x = THREE.MathUtils.damp(_currMoonDir.x, _targetMoonDir.x, dampLambda, dt);
      _currMoonDir.y = THREE.MathUtils.damp(_currMoonDir.y, _targetMoonDir.y, dampLambda, dt);
      _currMoonDir.z = THREE.MathUtils.damp(_currMoonDir.z, _targetMoonDir.z, dampLambda, dt);
      _currMoonDir.normalize();

      const moonVisY = _currMoonDir.y * 0.42;
      const moonVisX = _currMoonDir.x * aspectSpreadX;
      const moonVisZ = -Math.max(
        0.54,
        Math.sqrt(Math.max(0.05, 1 - moonVisX * moonVisX - Math.max(0, moonVisY) * Math.max(0, moonVisY)))
      );

      moonGroup.position.set(
        moonVisX * SKY_RADIUS,
        moonVisY * SKY_RADIUS + 22,
        moonVisZ * SKY_RADIUS
      );

      // Moon fades smoothly in as it rises above horizon (-4° -> +2°) and contrasts stronger as sun sets
      const moonHorizonFade = THREE.MathUtils.clamp((moonAltDeg + 4) / 6, 0, 1);
      const moonSkyContrast =
        sunAltDeg < 6
          ? THREE.MathUtils.clamp((6 - sunAltDeg) / 14, 0.25, 1)
          : 0.14;
      const moonOpacity = moonHorizonFade * moonSkyContrast;

      moonGroup.visible = moonHorizonFade > 0.01 && moonOpacity > 0.02;
      moonHaloMat.opacity = 0.3 * moonOpacity * (0.4 + 0.6 * moonFraction);

      // Real SunCalc lunar phase lighting strictly isolated to the moon shader
      const phaseAngle = moonPhase * Math.PI * 2;
      _moonLightVec.set(Math.sin(phaseAngle), 0.08, -Math.cos(phaseAngle)).normalize();
      moonMat.uniforms.uPhaseDir.value.copy(_moonLightVec);
      moonMat.uniforms.uOpacity.value = moonOpacity;
      moonMat.uniforms.uEarthshine.value = 0.16 + 0.1 * moonFraction;

      // Normalized visual directions for sky scatter halo, lights, and water glitter path
      _sunVisDir.copy(sunGroup.position).normalize();
      _moonVisDir.copy(moonGroup.position).normalize();

      // 3. Synchronize sky scattering shader uniforms smoothly
      const skyU = skyMat.uniforms;
      skyU.uZenith.value.lerp(_tempColor.set(pal.zenith), Math.min(1, dt * dampLambda));
      skyU.uMid.value.lerp(_tempColor.set(pal.mid), Math.min(1, dt * dampLambda));
      skyU.uHorizon.value.lerp(_tempColor.set(pal.horizon), Math.min(1, dt * dampLambda));
      skyU.uSunGlow.value.lerp(_tempColor.set(pal.sunGlow), Math.min(1, dt * dampLambda));
      skyU.uSunDir.value.copy(_sunVisDir);
      skyU.uSunAlt.value = THREE.MathUtils.damp(skyU.uSunAlt.value, sunAltRad, dampLambda, dt);

      // Sun halo tints warm near horizon, bright crisp white-gold near solar noon
      sunHaloMat.color.lerp(_tempColor.set(pal.sunGlow), Math.min(1, dt * dampLambda));
      sunWideHaloMat.color.lerp(_tempColor.set(pal.horizon), Math.min(1, dt * dampLambda));
      sunRimMat.uniforms.uColor.value.lerp(_tempColor.set(pal.sunColor), Math.min(1, dt * dampLambda));
      const sunHorizonBoost = THREE.MathUtils.clamp(1 - Math.abs(sunAltDeg - 6) / 36, 0.55, 1.0);
      const sunFade = THREE.MathUtils.clamp((sunAltDeg + 4) / 10, 0, 1);
      sunHaloMat.opacity = (0.55 + 0.35 * sunHorizonBoost) * sunFade;
      sunWideHaloMat.opacity = 0.34 * sunHorizonBoost * THREE.MathUtils.clamp((sunAltDeg + 5) / 12, 0, 1);

      // 4. Synchronize scene lights, fog, and tone mapping exposure
      sunLight.position.set(_sunVisDir.x * 280, Math.max(12, _sunVisDir.y * 280), _sunVisDir.z * 280);
      sunLight.color.lerp(_tempColor.set(pal.sunColor), Math.min(1, dt * dampLambda));
      sunLight.intensity = THREE.MathUtils.damp(sunLight.intensity, pal.sunIntensity, dampLambda, dt);

      // Moonlight illuminates the landscape in proportion to real moon altitude & phase fraction
      const moonLightFactor = moonHorizonFade * (0.28 + 0.72 * moonFraction);
      moonLight.position.set(_moonVisDir.x * 240, Math.max(24, _moonVisDir.y * 240), _moonVisDir.z * 240);
      moonLight.color.lerp(_tempColor.set(pal.moonColor), Math.min(1, dt * dampLambda));
      moonLight.intensity = THREE.MathUtils.damp(
        moonLight.intensity,
        pal.moonIntensity * moonLightFactor,
        dampLambda,
        dt
      );

      hemiLight.color.lerp(_tempColor.set(pal.hemiSky), Math.min(1, dt * dampLambda));
      hemiLight.groundColor.lerp(_tempColor.set(pal.hemiGround), Math.min(1, dt * dampLambda));
      hemiLight.intensity = THREE.MathUtils.damp(hemiLight.intensity, pal.hemiIntensity, dampLambda, dt);

      fog.color.lerp(_tempColor.set(pal.fogColor), Math.min(1, dt * dampLambda));
      fog.density = THREE.MathUtils.damp(fog.density, pal.fogDensity, dampLambda, dt);
      renderer.toneMappingExposure = THREE.MathUtils.damp(renderer.toneMappingExposure, pal.exposure, dampLambda, dt);

      // 5. Mountains, Stars, City Lights
      mtnFarMat.color.lerp(_tempColor.set(pal.mountainFar), Math.min(1, dt * dampLambda));
      mtnMidMat.color.lerp(_tempColor.set(pal.mountainMid), Math.min(1, dt * dampLambda));
      mtnNearMat.color.lerp(_tempColor.set(pal.mountainNear), Math.min(1, dt * dampLambda));

      starMat.uniforms.uOpacity.value = THREE.MathUtils.damp(starMat.uniforms.uOpacity.value, pal.starOpacity, dampLambda, dt);
      starMat.uniforms.uTime.value = elapsed;

      cityMat.uniforms.uOpacity.value = THREE.MathUtils.damp(cityMat.uniforms.uOpacity.value, pal.cityLightsOpacity, dampLambda, dt);

      // 6. Clouds drift & directional solar/sunset warmth
      const cloudTint = _tempColor.set(pal.cloudLit);
      const sunWarmTint = new THREE.Color(pal.sunGlow);
      const warmMix = sunAltDeg > -8 && sunAltDeg < 22 ? 0.35 * (1 - Math.abs(sunAltDeg - 2) / 20) : 0;
      for (let i = 0; i < clouds.length; i++) {
        const c = clouds[i];
        c.sprite.position.x += c.speed * dt * motionScale;
        if (c.sprite.position.x > 690) {
          c.sprite.position.x -= c.wrapWidth;
        }
        const mat = c.sprite.material as THREE.SpriteMaterial;
        const distToSunX = Math.abs(c.sprite.position.x - sunGroup.position.x);
        const prox = Math.max(0, 1 - distToSunX / 480) * warmMix;
        mat.color.lerp(cloudTint, Math.min(1, dt * dampLambda));
        if (prox > 0.01) {
          mat.color.lerp(sunWarmTint, prox * 0.42);
        }
        mat.opacity = THREE.MathUtils.damp(mat.opacity, c.baseOpacity * pal.cloudOpacity, dampLambda, dt);
      }

      // 7. Water surface reflections (tracks sun by day/sunset, or real moon at night if above horizon!)
      const useMoonReflect = sunAltDeg < -3;
      const waterU = waterMat.uniforms;
      waterU.uTime.value = elapsed;
      waterU.uWaterBase.value.lerp(_tempColor.set(pal.waterBase), Math.min(1, dt * dampLambda));
      waterU.uWaterShallow.value.lerp(_tempColor.set(pal.waterShallow), Math.min(1, dt * dampLambda));
      waterU.uSkyHorizon.value.lerp(_tempColor.set(pal.horizon), Math.min(1, dt * dampLambda));
      waterU.uLightDir.value.copy(useMoonReflect ? _moonVisDir : _sunVisDir);
      waterU.uLightColor.value.lerp(
        _tempColor.set(useMoonReflect ? pal.moonColor : pal.sunColor),
        Math.min(1, dt * dampLambda)
      );
      waterU.uLightStrength.value = THREE.MathUtils.damp(
        waterU.uLightStrength.value,
        useMoonReflect ? 0.72 * moonOpacity * (0.35 + 0.65 * moonFraction) : Math.min(1.18, pal.sunIntensity * 0.42),
        dampLambda,
        dt
      );
      waterU.uCityGlow.value = THREE.MathUtils.damp(waterU.uCityGlow.value, pal.cityLightsOpacity, dampLambda, dt);

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(() => stepFrame(performance.now()));
      } else {
        frameId = requestAnimationFrame(stepFrame);
      }
    }

    frameId = requestAnimationFrame(stepFrame);

    const handleResize = () => {
      if (isDisposed) return;
      const w = window.innerWidth;
      const h = Math.max(1, window.innerHeight);
      const nextAspect = w / h;
      camera.aspect = nextAspect;
      camera.fov = computeFov(nextAspect);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    };
    resizeRef.current = handleResize;
    window.addEventListener('resize', handleResize);

    return () => {
      isDisposed = true;
      resizeRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      canvas.removeEventListener('webglcontextlost', handleContextLost);

      skyGeo.dispose();
      skyMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      sunCoreGeo.dispose();
      sunCoreMat.dispose();
      solarTex.dispose();
      sunRimGeo.dispose();
      sunRimMat.dispose();
      glowTex.dispose();
      sunHaloMat.dispose();
      sunWideHaloMat.dispose();
      moonGeo.dispose();
      moonMat.dispose();
      moonMap.dispose();
      moonBump.dispose();
      moonHaloMat.dispose();
      cloudTexA.dispose();
      cloudTexB.dispose();
      clouds.forEach((c) => c.sprite.material.dispose());
      mtnFarGeo.dispose();
      mtnFarMat.dispose();
      mtnMidGeo.dispose();
      mtnMidMat.dispose();
      mtnNearGeo.dispose();
      mtnNearMat.dispose();
      cityGeo.dispose();
      cityMat.dispose();
      waterGeo.dispose();
      waterMat.dispose();
      renderer.dispose();

      if (canvas.parentNode === container) {
        container.removeChild(canvas);
      }
    };
  }, []);

  return (
    <div
      ref={rootRef}
      data-living-sky-root="true"
      data-mode={mode}
      data-sky-period={snapshot.period}
      data-sun-alt={snapshot.sunAltitudeDeg.toFixed(2)}
      data-sun-az={snapshot.sunAzimuthDeg.toFixed(2)}
      data-moon-alt={snapshot.moonAltitudeDeg.toFixed(2)}
      data-moon-visible={snapshot.moonVisible ? 'true' : 'false'}
      aria-hidden={!isSkyActive}
      className={
        isSkyActive
          ? 'fixed inset-0 z-0 pointer-events-none overflow-hidden no-print'
          : 'hidden'
      }
      style={
        webglFailed && isSkyActive
          ? {
              background: `linear-gradient(180deg, ${palette.zenith} 0%, ${palette.mid} 48%, ${palette.horizon} 82%, ${palette.waterBase} 100%)`,
            }
          : undefined
      }
    >
      {!webglFailed && <div ref={mountRef} className="w-full h-full" />}
    </div>
  );
};
