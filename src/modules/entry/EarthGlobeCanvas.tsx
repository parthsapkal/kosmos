"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

export interface EarthGlobeCanvasProps {
  reducedMotion: boolean;
  onBeginEntry?: () => void;
  onRevealMap: () => void;
  onComplete: () => void;
  onSkip: () => void;
  onWebGLFailure: () => void;
}

const EARTH_RADIUS = 1;
const TARGET_LNG_DEG = 16;
const TARGET_LAT_DEG = 20;
const ENTRY_DURATION_MS = 2350;

const EARTH_VERTEX_SHADER = `
  varying vec2 vUv;
  varying vec3 vNormalWorld;
  varying vec3 vPositionWorld;

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vPositionWorld = worldPos.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const EARTH_FRAGMENT_SHADER = `
  uniform sampler2D uDayTex;
  uniform sampler2D uNightTex;
  uniform sampler2D uSpecTex;
  uniform vec3 uSunDir;
  uniform float uHoverBoost;
  uniform float uTexturesReady;

  varying vec2 vUv;
  varying vec3 vNormalWorld;
  varying vec3 vPositionWorld;

  void main() {
    vec3 normal = normalize(vNormalWorld);
    vec3 viewDir = normalize(cameraPosition - vPositionWorld);
    vec3 sunDir = normalize(uSunDir);

    // Procedural deep-ocean fallback before textures arrive
    vec3 fallbackColor = vec3(0.06, 0.16, 0.30);
    vec3 daySample = texture2D(uDayTex, vUv).rgb;
    vec3 nightSample = texture2D(uNightTex, vUv).rgb;
    float specMask = texture2D(uSpecTex, vUv).r;

    vec3 dayColor = mix(fallbackColor, daySample, uTexturesReady);

    // Soft diffuse terminator lighting
    float ndl = dot(normal, sunDir);
    float dayFactor = smoothstep(-0.18, 0.32, ndl);
    float directLight = max(ndl, 0.0);

    // Subtle specular glint over oceans on sunlit side
    vec3 halfVec = normalize(sunDir + viewDir);
    float spec = pow(max(dot(normal, halfVec), 0.0), 28.0) * specMask * 0.24 * dayFactor;

    // Gentle night-side city lights & deep-blue ambient earthshine
    vec3 nightBase = dayColor * vec3(0.05, 0.08, 0.14);
    vec3 cityLights = nightSample * vec3(0.95, 0.72, 0.38) * (1.0 - dayFactor) * 0.62 * uTexturesReady;

    vec3 litDay = dayColor * (0.14 + 0.96 * directLight) + vec3(0.55, 0.75, 0.95) * spec;
    vec3 surface = mix(nightBase + cityLights, litDay, dayFactor);

    // Subtle Rayleigh-style horizon scatter
    float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 3.4);
    float rimLight = smoothstep(-0.35, 0.55, ndl) * 0.75 + 0.25;
    vec3 scatterColor = vec3(0.28, 0.60, 0.96);
    surface += scatterColor * fresnel * (0.34 + 0.18 * uHoverBoost) * rimLight;

    gl_FragColor = vec4(surface, 1.0);
  }
`;

const ATMOSPHERE_VERTEX_SHADER = `
  varying vec3 vNormalWorld;
  varying vec3 vPositionWorld;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vPositionWorld = worldPos.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const ATMOSPHERE_FRAGMENT_SHADER = `
  uniform vec3 uSunDir;
  uniform float uHoverBoost;
  uniform float uEntryIntensity;

  varying vec3 vNormalWorld;
  varying vec3 vPositionWorld;

  void main() {
    vec3 normal = normalize(vNormalWorld);
    vec3 viewDir = normalize(cameraPosition - vPositionWorld);
    float rim = pow(clamp(0.68 - dot(-normal, viewDir), 0.0, 1.0), 3.2);
    float sunBias = smoothstep(-0.45, 0.65, dot(-normal, normalize(uSunDir))) * 0.65 + 0.35;
    float alpha = rim * (0.58 + 0.25 * uHoverBoost + 0.35 * uEntryIntensity) * sunBias;
    vec3 color = mix(vec3(0.24, 0.56, 0.94), vec3(0.55, 0.80, 0.99), uHoverBoost * 0.5 + uEntryIntensity * 0.5);
    gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.92));
  }
`;

function easeInOutQuart(t: number): number {
  return t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;
}

function easeInCubic(t: number): number {
  return t * t * t;
}

function createSolidTexture(r: number, g: number, b: number, a = 255): THREE.DataTexture {
  const data = new Uint8Array([r, g, b, a]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

function isLowPowerDevice(): boolean {
  if (typeof window === "undefined") return false;
  const cores = navigator.hardwareConcurrency ?? 8;
  const smallViewport = window.innerWidth < 768;
  const memory =
    "deviceMemory" in navigator
      ? Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8)
      : 8;
  return cores <= 4 || smallViewport || memory <= 4;
}

export function EarthGlobeCanvas({
  reducedMotion,
  onBeginEntry,
  onRevealMap,
  onComplete,
  onSkip,
  onWebGLFailure,
}: EarthGlobeCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const spaceStageRef = useRef<HTMLDivElement | null>(null);
  const cloudVeilRef = useRef<HTMLDivElement | null>(null);
  const atmosFlashRef = useRef<HTMLDivElement | null>(null);

  const [hovered, setHovered] = useState(false);
  const [entering, setEntering] = useState(false);
  const [sceneVisible, setSceneVisible] = useState(false);

  const triggerEntryRef = useRef<() => void>(() => {});
  const hoveredRef = useRef(false);
  const onBeginEntryRef = useRef(onBeginEntry);
  const onRevealMapRef = useRef(onRevealMap);
  const onCompleteRef = useRef(onComplete);
  const onWebGLFailureRef = useRef(onWebGLFailure);

  useEffect(() => {
    onBeginEntryRef.current = onBeginEntry;
    onRevealMapRef.current = onRevealMap;
    onCompleteRef.current = onComplete;
    onWebGLFailureRef.current = onWebGLFailure;
  }, [onBeginEntry, onRevealMap, onComplete, onWebGLFailure]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Pre-check WebGL capability cleanly
    const probeCanvas = document.createElement("canvas");
    const glCheck =
      probeCanvas.getContext("webgl2") ?? probeCanvas.getContext("webgl");
    if (!glCheck) {
      onWebGLFailureRef.current();
      return;
    }

    const lowPower = isLowPowerDevice();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !lowPower,
        alpha: true,
        powerPreference: lowPower ? "low-power" : "high-performance",
      });
    } catch {
      onWebGLFailureRef.current();
      return;
    }

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowPower ? 1.25 : 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      onWebGLFailureRef.current();
    };
    renderer.domElement.addEventListener("webglcontextlost", handleContextLost);

    const scene = new THREE.Scene();

    const baseFov = width < 640 ? 50 : 40;
    const camera = new THREE.PerspectiveCamera(baseFov, width / height, 0.05, 80);
    const startRadius = width < 640 ? 3.85 : 3.25;
    const targetLatRad = (TARGET_LAT_DEG * Math.PI) / 180;
    const targetLngRad = (TARGET_LNG_DEG * Math.PI) / 180;

    camera.position.set(
      0,
      Math.sin(targetLatRad * 0.65) * startRadius,
      Math.cos(targetLatRad * 0.65) * startRadius
    );
    camera.lookAt(0, 0, 0);

    // Subtle starfield
    const starCount = lowPower ? 650 : 1400;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 14 + Math.random() * 18;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      starPositions[i * 3 + 2] = r * Math.cos(phi);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xdbeafe,
      size: lowPower ? 0.065 : 0.05,
      transparent: true,
      opacity: 0.72,
      sizeAttenuation: true,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // Fallback textures while raster maps stream in
    const fallbackDay = createSolidTexture(16, 40, 76);
    const fallbackNight = createSolidTexture(0, 0, 0);
    const fallbackSpec = createSolidTexture(110, 110, 110);
    const fallbackCloud = createSolidTexture(255, 255, 255, 0);

    const sunDir = new THREE.Vector3(1.4, 0.55, 0.9).normalize();

    const segments = lowPower ? 48 : 72;
    const earthGeo = new THREE.SphereGeometry(EARTH_RADIUS, segments, segments);
    const earthUniforms = {
      uDayTex: { value: fallbackDay as THREE.Texture },
      uNightTex: { value: fallbackNight as THREE.Texture },
      uSpecTex: { value: fallbackSpec as THREE.Texture },
      uSunDir: { value: sunDir },
      uHoverBoost: { value: 0 },
      uTexturesReady: { value: 0 },
    };

    const earthMat = new THREE.ShaderMaterial({
      vertexShader: EARTH_VERTEX_SHADER,
      fragmentShader: EARTH_FRAGMENT_SHADER,
      uniforms: earthUniforms,
    });
    const earthMesh = new THREE.Mesh(earthGeo, earthMat);

    // Target default rotation faces Europe/Africa/Middle East (16E) toward +Z
    const alignedRotationY = -Math.PI / 2 - targetLngRad;
    earthMesh.rotation.y = alignedRotationY - 0.18;

    const planetGroup = new THREE.Group();
    planetGroup.add(earthMesh);

    // Independent cloud layer sphere
    const cloudGeo = new THREE.SphereGeometry(EARTH_RADIUS * 1.018, segments, segments);
    const cloudMat = new THREE.MeshLambertMaterial({
      map: fallbackCloud,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    const cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
    cloudMesh.rotation.y = alignedRotationY - 0.1;
    planetGroup.add(cloudMesh);

    // Atmospheric Fresnel outer halo
    const atmosGeo = new THREE.SphereGeometry(EARTH_RADIUS * 1.055, segments, segments);
    const atmosUniforms = {
      uSunDir: { value: sunDir },
      uHoverBoost: { value: 0 },
      uEntryIntensity: { value: 0 },
    };
    const atmosMat = new THREE.ShaderMaterial({
      vertexShader: ATMOSPHERE_VERTEX_SHADER,
      fragmentShader: ATMOSPHERE_FRAGMENT_SHADER,
      uniforms: atmosUniforms,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    const atmosMesh = new THREE.Mesh(atmosGeo, atmosMat);
    planetGroup.add(atmosMesh);

    scene.add(planetGroup);

    // Soft lighting for cloud sphere
    const sunLight = new THREE.DirectionalLight(0xf8fafc, 1.55);
    sunLight.position.copy(sunDir).multiplyScalar(8);
    scene.add(sunLight);
    scene.add(new THREE.AmbientLight(0x334155, 0.38));

    // Load local public-domain textures cleanly
    const loader = new THREE.TextureLoader();
    const loadedTextures: THREE.Texture[] = [];
    let settledCount = 0;

    const markTexSettled = () => {
      settledCount += 1;
      if (settledCount >= 3) {
        earthUniforms.uTexturesReady.value = 1;
        setSceneVisible(true);
      }
    };

    loader.load(
      "/textures/earth-day.jpg",
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
        earthUniforms.uDayTex.value = tex;
        loadedTextures.push(tex);
        markTexSettled();
      },
      undefined,
      markTexSettled
    );
    loader.load(
      "/textures/earth-lights.png",
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        earthUniforms.uNightTex.value = tex;
        loadedTextures.push(tex);
        markTexSettled();
      },
      undefined,
      markTexSettled
    );
    loader.load(
      "/textures/earth-specular.jpg",
      (tex) => {
        earthUniforms.uSpecTex.value = tex;
        loadedTextures.push(tex);
        markTexSettled();
      },
      undefined,
      markTexSettled
    );
    loader.load(
      "/textures/earth-clouds.png",
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        cloudMat.map = tex;
        cloudMat.needsUpdate = true;
        loadedTextures.push(tex);
      },
      undefined,
      () => {
        // Keep clean transparent cloud fallback if unavailable
      }
    );

    // Ensure scene displays quickly even if texture load is delayed
    const revealTimer = window.setTimeout(() => setSceneVisible(true), 120);

    // Pointer interaction: hover raycast + drag rotate + click to enter
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2(99, 99);
    let pointerX = 0;
    let pointerY = 0;
    let isDragging = false;
    let dragDistance = 0;
    let lastClientX = 0;
    let lastClientY = 0;
    let userYawOffset = 0;
    let userPitchOffset = 0;

    let entryActive = false;
    let entryStartMs = 0;
    let entryStartRotY = earthMesh.rotation.y;
    let entryStartCamPos = camera.position.clone();
    let mapRevealed = false;
    let completed = false;

    const beginEntryAnimation = () => {
      if (entryActive || completed) return;
      entryActive = true;
      setEntering(true);
      onBeginEntryRef.current?.();

      if (reducedMotion) {
        mapRevealed = true;
        onRevealMapRef.current();
        window.setTimeout(() => {
          if (!completed) {
            completed = true;
            onCompleteRef.current();
          }
        }, 320);
        return;
      }

      entryStartMs = performance.now();
      entryStartRotY = earthMesh.rotation.y;
      entryStartCamPos = camera.position.clone();
    };

    triggerEntryRef.current = beginEntryAnimation;

    const updatePointer = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
      pointerNdc.set(nx, ny);
      pointerX = nx;
      pointerY = ny;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (entryActive) return;
      isDragging = true;
      dragDistance = 0;
      lastClientX = e.clientX;
      lastClientY = e.clientY;
      updatePointer(e.clientX, e.clientY);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (entryActive) return;
      updatePointer(e.clientX, e.clientY);

      if (isDragging) {
        const dx = e.clientX - lastClientX;
        const dy = e.clientY - lastClientY;
        dragDistance += Math.hypot(dx, dy);
        userYawOffset += dx * 0.005;
        userPitchOffset = THREE.MathUtils.clamp(
          userPitchOffset + dy * 0.003,
          -0.45,
          0.45
        );
        earthMesh.rotation.y += dx * 0.005;
        cloudMesh.rotation.y += dx * 0.0055;
        lastClientX = e.clientX;
        lastClientY = e.clientY;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (entryActive) return;
      if (isDragging && dragDistance < 7) {
        updatePointer(e.clientX, e.clientY);
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObject(earthMesh, false);
        if (hits.length > 0) {
          beginEntryAnimation();
        }
      }
      isDragging = false;
    };

    const domEl = renderer.domElement;
    domEl.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    // Animation loop
    let rafId = 0;
    let lastTime = performance.now();

    const targetEndPos = new THREE.Vector3(
      0,
      Math.sin(targetLatRad) * 1.032,
      Math.cos(targetLatRad) * 1.032
    );

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      if (!entryActive) {
        // Gentle planetary spin + independent cloud drift
        if (!isDragging) {
          earthMesh.rotation.y += dt * 0.042;
        }
        cloudMesh.rotation.y += dt * 0.062;
        stars.rotation.y += dt * 0.004;

        // Hover raycast
        raycaster.setFromCamera(pointerNdc, camera);
        const isHit = raycaster.intersectObject(earthMesh, false).length > 0;
        if (isHit !== hoveredRef.current) {
          hoveredRef.current = isHit;
          setHovered(isHit);
          domEl.style.cursor = isHit ? "pointer" : isDragging ? "grabbing" : "grab";
        }

        const targetHover = isHit ? 1 : 0;
        earthUniforms.uHoverBoost.value = THREE.MathUtils.lerp(
          earthUniforms.uHoverBoost.value,
          targetHover,
          dt * 6
        );
        atmosUniforms.uHoverBoost.value = earthUniforms.uHoverBoost.value;

        // Subtle pointer parallax around base camera pose
        const desiredCamX = pointerX * 0.14;
        const desiredCamY =
          Math.sin(targetLatRad * 0.65) * startRadius +
          pointerY * 0.12 +
          userPitchOffset * 0.6;
        const desiredCamZ = Math.cos(targetLatRad * 0.65) * startRadius;

        camera.position.x = THREE.MathUtils.lerp(camera.position.x, desiredCamX, dt * 3.5);
        camera.position.y = THREE.MathUtils.lerp(camera.position.y, desiredCamY, dt * 3.5);
        camera.position.z = THREE.MathUtils.lerp(camera.position.z, desiredCamZ, dt * 3.5);
        camera.lookAt(0, 0, 0);

        void userYawOffset;
      } else if (!reducedMotion) {
        const elapsed = now - entryStartMs;
        const t = Math.min(elapsed / ENTRY_DURATION_MS, 1);

        // Beat 1 & 2: Smoothly align Earth rotation toward [16E, 20N] & accelerate camera dive
        const rotEase = easeInOutQuart(Math.min(t * 1.25, 1));
        const normalizedStart =
          alignedRotationY +
          THREE.MathUtils.euclideanModulo(
            entryStartRotY - alignedRotationY + Math.PI,
            Math.PI * 2
          ) -
          Math.PI;
        earthMesh.rotation.y = THREE.MathUtils.lerp(
          normalizedStart,
          alignedRotationY,
          rotEase
        );
        cloudMesh.rotation.y += dt * (0.09 + t * 0.25);

        const zoomEase = easeInCubic(t);
        camera.position.lerpVectors(entryStartCamPos, targetEndPos, zoomEase);
        camera.fov = THREE.MathUtils.lerp(baseFov, baseFov + 14, zoomEase);
        camera.updateProjectionMatrix();
        camera.lookAt(0, 0, 0);

        atmosUniforms.uEntryIntensity.value = Math.min(t * 1.5, 1);

        // Beat 3: Atmospheric bloom + translucent cloud layer traversal
        const veilPeak =
          t < 0.42
            ? 0
            : t < 0.74
              ? (t - 0.42) / 0.32
              : Math.max(0, 1 - (t - 0.76) / 0.24);

        // Fade space backdrop + 3D canvas cleanly behind cloud deck before clouds part
        if (spaceStageRef.current) {
          const spaceOpacity =
            t < 0.72 ? 1 : Math.max(0, 1 - (t - 0.72) / 0.14);
          spaceStageRef.current.style.opacity = spaceOpacity.toFixed(3);
        }

        if (cloudVeilRef.current) {
          cloudVeilRef.current.style.opacity = Math.min(veilPeak * 1.05, 0.98).toFixed(3);
          const scale = 1 + t * 0.42;
          cloudVeilRef.current.style.transform = `scale(${scale.toFixed(3)})`;
        }
        if (atmosFlashRef.current) {
          const glowOpacity = Math.sin(Math.min(t * 1.15, 1) * Math.PI) * 0.55;
          atmosFlashRef.current.style.opacity = glowOpacity.toFixed(3);
        }

        // Trigger underlying MapLibre reveal while concealed by passing clouds
        if (t >= 0.7 && !mapRevealed) {
          mapRevealed = true;
          onRevealMapRef.current();
        }

        if (t >= 1 && !completed) {
          completed = true;
          onCompleteRef.current();
          return;
        }
      }

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(revealTimer);
      domEl.removeEventListener("pointerdown", onPointerDown);
      domEl.removeEventListener("webglcontextlost", handleContextLost);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("resize", onResize);

      starGeo.dispose();
      starMat.dispose();
      earthGeo.dispose();
      earthMat.dispose();
      cloudGeo.dispose();
      cloudMat.dispose();
      atmosGeo.dispose();
      atmosMat.dispose();
      fallbackDay.dispose();
      fallbackNight.dispose();
      fallbackSpec.dispose();
      fallbackCloud.dispose();
      for (const t of loadedTextures) t.dispose();
      renderer.dispose();
      if (domEl.parentNode === container) {
        container.removeChild(domEl);
      }
    };
  }, [reducedMotion]);

  return (
    <div
      className={`fixed inset-0 z-50 overflow-hidden select-none ${
        entering ? "pointer-events-none" : ""
      }`}
      role="region"
      aria-label="KOSMOS 3D Earth introduction"
    >
      {/* Space backdrop + WebGL canvas layer (fades out behind clouds at reveal) */}
      <div
        ref={spaceStageRef}
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% 45%, #0a172b 0%, #050a14 54%, #02040a 100%)",
        }}
      >
        <div
          ref={mountRef}
          className={`absolute inset-0 transition-opacity duration-500 ${
            sceneVisible ? "opacity-100" : "opacity-0"
          }`}
        />

        {/* Atmospheric blue scatter bloom during entry dive */}
        <div
          ref={atmosFlashRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-0"
          style={{
            background:
              "radial-gradient(circle at 50% 50%, rgba(125, 211, 252, 0.35) 0%, rgba(56, 189, 248, 0.22) 38%, rgba(12, 33, 54, 0.65) 100%)",
          }}
        />
      </div>

      {/* Passing cloud-layer veil concealing transition into MapLibre satellite imagery */}
      <div
        ref={cloudVeilRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 will-change-transform"
        style={{
          background:
            "radial-gradient(ellipse at 32% 38%, rgba(248, 250, 252, 0.96) 0%, rgba(226, 232, 240, 0.85) 36%, transparent 72%), radial-gradient(ellipse at 70% 62%, rgba(241, 245, 249, 0.94) 0%, rgba(203, 213, 225, 0.8) 42%, transparent 74%), linear-gradient(180deg, rgba(224, 242, 254, 0.72) 0%, rgba(248, 250, 252, 0.92) 50%, rgba(224, 242, 254, 0.76) 100%)",
          backdropFilter: "blur(8px)",
        }}
      />

      {/* Subtle Skip Intro utility */}
      <div
        className={`pointer-events-none absolute right-4 top-4 z-20 transition-opacity duration-300 sm:right-6 sm:top-6 ${
          entering ? "opacity-0" : "opacity-100"
        }`}
      >
        <button
          type="button"
          onClick={onSkip}
          disabled={entering}
          className="pointer-events-auto rounded-full border border-white/15 bg-white/8 px-3.5 py-1.5 text-xs font-normal tracking-wide text-slate-200 backdrop-blur-md transition-all duration-200 hover:border-white/30 hover:bg-white/15 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/60"
        >
          Skip intro
        </button>
      </div>

      {/* Editorial wordmark & restrained invitation */}
      <div
        className={`pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-between px-6 py-10 text-center transition-all duration-500 sm:py-14 ${
          entering
            ? "-translate-y-3 opacity-0"
            : sceneVisible
              ? "translate-y-0 opacity-100"
              : "translate-y-2 opacity-0"
        }`}
      >
        <div className="kosmos-fade-up flex flex-col items-center">
          <span className="font-serif text-2xl font-normal tracking-[0.22em] text-white sm:text-3xl">
            KOSMOS
          </span>
          <p className="mt-2 font-serif text-sm font-normal italic tracking-wide text-sky-100/80 sm:text-base">
            Understand the world. Connect the dots.
          </p>
        </div>

        <div className="kosmos-fade-up flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={() => triggerEntryRef.current()}
            className={`pointer-events-auto group inline-flex items-center gap-2.5 rounded-full border px-5 py-2 text-xs font-normal tracking-wider text-slate-100 backdrop-blur-md transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/60 ${
              hovered
                ? "border-sky-300/60 bg-sky-400/15 text-white shadow-[0_0_24px_rgba(125,211,252,0.22)]"
                : "border-white/20 bg-white/8 hover:border-sky-300/50 hover:bg-white/14 hover:text-white"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full transition-transform duration-300 ${
                hovered
                  ? "scale-125 bg-sky-300"
                  : "bg-sky-200/80 group-hover:scale-125 group-hover:bg-sky-300"
              }`}
              aria-hidden="true"
            />
            <span>Enter the world</span>
          </button>
          <span className="text-[11px] font-normal text-slate-400/80">
            Click Earth to zoom in · Drag to rotate
          </span>
        </div>
      </div>
    </div>
  );
}
