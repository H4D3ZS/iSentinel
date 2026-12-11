// The Bastion: a floating citadel at dusk with one sector island per security topic. Each challenge
// is a breach node; the player walks a small robot between them. Collision follows the three.js
// games_fps example (Octree + Capsule, MIT). Every prop is built from primitives and baked into a few
// merged meshes; the robot is RobotExpressive (CC0, see assets/CREDITS.md).
import * as THREE from 'three';
import { Octree } from 'three/addons/math/Octree.js';
import { Capsule } from 'three/addons/math/Capsule.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export const TOPICS = ['AUTH_SESSION', 'NETWORK', 'SENSITIVE_DATA', 'ACCESS_CONTROL', 'WEBVIEW'];
export const SECTORS = {
  AUTH_SESSION: { name: 'Keyward', short: 'Auth & Session', color: '#f2c14e' },
  NETWORK: { name: 'Relay Span', short: 'Network', color: '#3cc6e8' },
  SENSITIVE_DATA: { name: 'The Vaults', short: 'Sensitive Data', color: '#ff6fae' },
  ACCESS_CONTROL: { name: 'Warden Gate', short: 'Access Control', color: '#6d8dff' },
  WEBVIEW: { name: 'Glass Quarter', short: 'WebView', color: '#b48cff' }
};

const BREACH = new THREE.Color('#ff3b4e');
const SEALED = new THREE.Color('#3fdc8a');
const LOCKED = new THREE.Color('#8ea0c8');
// Sky per level (1..5) as zenith, horizon, sun glow: the citadel moves from dusk toward dawn as the learner levels up.
const SKIES = [
  ['#0b1240', '#3a3a82', '#c0628c'],
  ['#0d1748', '#433f8a', '#cc6c8a'],
  ['#112152', '#58539c', '#dc7c88'],
  ['#18346c', '#8a70ae', '#f0947c'],
  ['#2a5696', '#dba5a8', '#ffcf8a']
];
const GRAVITY = 30, STEPS = 5, NEAR = 2.8, SPAWN = new THREE.Vector3(0, 0, -6.5);
const HUB_R = 9, ISLAND_D = 30, ISLAND_R = 10;
// Node slots relative to the island centre (local +z points away from the hub).
const SLOTS = [[-3.6, -0.6], [3.6, -0.6], [0, 3.6]];
const PROP_SLOTS = [[-6.2, 2.6], [6.2, 2.6], [-5.4, -4.3], [5.4, -4.3]];
const LANDMARK = [0, 7.3];
const SUN_DIR = new THREE.Vector3(14, 22, 9).normalize();

const P = {
  stone: '#b5a283', stoneD: '#7f6d58', stoneL: '#cdbd9c', slate: '#525a78', slateD: '#30364c', wood: '#8a5a3a',
  metal: '#a7b0c2', metalD: '#596179', gold: '#d6a646', leaf: '#3f8f5a', leafL: '#6fbf68', dirt: '#6a4a38',
  rockT: '#7c5e4c', rockM: '#5a4870', rockB: '#1f1a34', cable: '#2b3246'
};

function rng(seed) {
  return () => {
    seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const glowTexture = () => canvasTexture(64, 64, (g) => {
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  [[0, 1], [0.25, 0.55], [1, 0]].forEach(([o, a]) => grad.addColorStop(o, `rgba(255,255,255,${a})`));
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
});

const beamTexture = () => canvasTexture(4, 128, (g) => {
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(255,255,255,0.85)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 128);
});

// Floating status glyphs over breach nodes: warning, padlock, shield.
function glyphTexture(kind) {
  return canvasTexture(128, 128, (g) => {
    g.lineJoin = 'round';
    g.shadowColor = 'rgba(0,0,0,0.5)';
    g.shadowBlur = 8;
    if (kind === 'breach') {
      g.fillStyle = '#ff3b4e';
      g.strokeStyle = '#ffd5da';
      g.lineWidth = 7;
      g.beginPath(); g.moveTo(64, 10); g.lineTo(120, 112); g.lineTo(8, 112); g.closePath();
      g.fill(); g.stroke();
      g.shadowBlur = 0;
      g.fillStyle = '#fff';
      g.fillRect(57, 42, 14, 40);
      g.beginPath(); g.arc(64, 96, 8, 0, Math.PI * 2); g.fill();
    } else if (kind === 'locked') {
      g.strokeStyle = '#c9d3ea';
      g.lineWidth = 12;
      g.beginPath(); g.arc(64, 50, 24, Math.PI, 0); g.lineTo(88, 62); g.moveTo(40, 62); g.lineTo(40, 50); g.stroke();
      g.fillStyle = '#8ea0c8';
      g.strokeStyle = '#e8eefc';
      g.lineWidth = 5;
      g.beginPath(); g.roundRect(22, 60, 84, 58, 12); g.fill(); g.stroke();
      g.shadowBlur = 0;
      g.fillStyle = '#2a3148';
      g.beginPath(); g.arc(64, 82, 9, 0, Math.PI * 2); g.fill();
      g.fillRect(60, 84, 8, 20);
    } else {
      g.fillStyle = '#3fdc8a';
      g.strokeStyle = '#d6ffe8';
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(64, 8); g.lineTo(112, 26); g.quadraticCurveTo(110, 92, 64, 120); g.quadraticCurveTo(18, 92, 16, 26); g.closePath();
      g.fill(); g.stroke();
      g.shadowBlur = 0;
      g.strokeStyle = '#fff';
      g.lineWidth = 12;
      g.lineCap = 'round';
      g.beginPath(); g.moveTo(42, 64); g.lineTo(58, 82); g.lineTo(88, 46); g.stroke();
    }
  });
}

function bannerTexture(color) {
  return canvasTexture(64, 128, (g) => {
    g.fillStyle = color;
    g.fillRect(0, 0, 64, 128);
    g.fillStyle = 'rgba(0,0,0,0.28)';
    g.fillRect(0, 0, 64, 10);
    g.strokeStyle = 'rgba(255,255,255,0.75)';
    g.lineWidth = 3;
    g.strokeRect(7, 14, 50, 96);
    // Shield emblem with a keyhole.
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath(); g.moveTo(32, 34); g.lineTo(48, 40); g.quadraticCurveTo(48, 70, 32, 82); g.quadraticCurveTo(16, 70, 16, 40); g.closePath(); g.fill();
    g.fillStyle = color;
    g.beginPath(); g.arc(32, 52, 5, 0, Math.PI * 2); g.fill();
    g.fillRect(29, 54, 6, 12);
    // Swallowtail.
    g.globalCompositeOperation = 'destination-out';
    g.beginPath(); g.moveTo(0, 128); g.lineTo(32, 108); g.lineTo(64, 128); g.fill();
  });
}

// Painted ground for an island top: grass, stone paths from the bridge to each node, paved pads.
// The texture spans `span` world units centred on the island (ExtrudeGeometry caps carry planar UVs).
function groundTexture({ size, span, poly, color, paths, pads, plaza, seed }) {
  const rand = rng(seed);
  const px = (x, z) => [(x + span / 2) / span * size, (span / 2 + z) / span * size];
  const u = size / span;
  return canvasTexture(size, size, (g) => {
    g.fillStyle = plaza ? '#b8a684' : '#3f7a4c';
    g.fillRect(0, 0, size, size);
    g.save();
    g.beginPath();
    poly.forEach(([x, z], i) => { const [a, b] = px(x, z); i ? g.lineTo(a, b) : g.moveTo(a, b); });
    g.closePath();
    g.clip();
    if (plaza) {
      // Concentric sandstone courses.
      const tone = ['#b9a483', '#ad9776', '#c3af8e', '#a8916f', '#b49f7d'];
      for (let r = span / 2; r > 2.2; r -= 0.95) {
        const n = Math.max(8, Math.round((Math.PI * 2 * r) / 1.25));
        const off = rand() * Math.PI;
        for (let k = 0; k < n; k++) {
          const a0 = off + (k / n) * Math.PI * 2, a1 = off + ((k + 1) / n) * Math.PI * 2;
          g.fillStyle = tone[Math.floor(rand() * tone.length)];
          g.beginPath();
          g.arc(size / 2, size / 2, r * u, a0, a1);
          g.arc(size / 2, size / 2, (r - 0.95) * u, a1, a0, true);
          g.closePath();
          g.fill();
          g.strokeStyle = 'rgba(92,74,52,0.55)';
          g.lineWidth = 2;
          g.stroke();
        }
      }
      g.fillStyle = '#cbb894';
      g.beginPath(); g.arc(size / 2, size / 2, 2.3 * u, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#c9963c';
      g.lineWidth = 5;
      for (const r of [2.3, 3.25]) { g.beginPath(); g.arc(size / 2, size / 2, r * u, 0, Math.PI * 2); g.stroke(); }
      // Compass star.
      g.fillStyle = 'rgba(201,150,60,0.55)';
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2, l = k % 2 ? 3.1 : 4.2;
        g.beginPath();
        g.moveTo(size / 2 + Math.cos(a - 0.12) * 2.3 * u, size / 2 + Math.sin(a - 0.12) * 2.3 * u);
        g.lineTo(size / 2 + Math.cos(a) * l * u, size / 2 + Math.sin(a) * l * u);
        g.lineTo(size / 2 + Math.cos(a + 0.12) * 2.3 * u, size / 2 + Math.sin(a + 0.12) * 2.3 * u);
        g.fill();
      }
      for (const { dir, color: c } of paths) {
        g.strokeStyle = c;
        g.lineWidth = 0.16 * u;
        g.beginPath();
        g.moveTo(size / 2 + dir[0] * 3.3 * u, size / 2 + dir[1] * 3.3 * u);
        g.lineTo(size / 2 + dir[0] * span / 2 * u, size / 2 + dir[1] * span / 2 * u);
        g.stroke();
      }
    } else {
      const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      grad.addColorStop(0, '#62a35e');
      grad.addColorStop(0.7, '#4b8a52');
      grad.addColorStop(1, '#2f5f45');
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
      const blades = ['#79b765', '#3e7a4a', '#5c9d58', '#86c16f', '#356b45'];
      for (let i = 0; i < 2600; i++) {
        const x = rand() * size, y = rand() * size;
        g.strokeStyle = blades[i % blades.length];
        g.globalAlpha = 0.35 + rand() * 0.4;
        g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rand() - 0.5) * 3, y - 3 - rand() * 4); g.stroke();
      }
      g.globalAlpha = 1;
      // Darker rim so the edge reads.
      g.strokeStyle = 'rgba(25,52,38,0.35)';
      for (let w = 28; w > 4; w -= 8) {
        g.lineWidth = w;
        g.beginPath();
        poly.forEach(([x, z], i) => { const [a, b] = px(x, z); i ? g.lineTo(a, b) : g.moveTo(a, b); });
        g.closePath();
        g.stroke();
      }
      // Flowers.
      const petals = ['#fff3d6', color, '#ffd36b', '#f4a3c6'];
      for (let i = 0; i < 90; i++) {
        g.fillStyle = petals[i % petals.length];
        g.beginPath(); g.arc(rand() * size, rand() * size, 1.6 + rand() * 1.4, 0, Math.PI * 2); g.fill();
      }
    }
    // Stone paths and pads.
    const stone = (x, y, r) => {
      const n = 5 + Math.floor(rand() * 3), a0 = rand() * 6;
      g.beginPath();
      for (let k = 0; k < n; k++) {
        const a = a0 + (k / n) * Math.PI * 2, rr = r * (0.75 + rand() * 0.3);
        k ? g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      g.closePath();
      const tone = 196 + Math.floor(rand() * 30);
      g.fillStyle = `rgb(${tone},${tone - 14},${tone - 38})`;
      g.fill();
      g.strokeStyle = 'rgba(90,72,50,0.7)';
      g.lineWidth = 2;
      g.stroke();
    };
    for (const line of plaza ? [] : paths) {
      for (let i = 0; i < line.length - 1; i++) {
        const [ax, az] = line[i], [bx, bz] = line[i + 1];
        const len = Math.hypot(bx - ax, bz - az), n = Math.ceil(len / 0.5);
        const nx = -(bz - az) / len, nz = (bx - ax) / len;
        for (let k = 0; k <= n; k++) {
          const t = k / n;
          for (const side of [-0.42, 0.42]) {
            const [a, b] = px(ax + (bx - ax) * t + nx * (side + (rand() - 0.5) * 0.2), az + (bz - az) * t + nz * (side + (rand() - 0.5) * 0.2));
            stone(a, b, 0.3 * u);
          }
        }
      }
    }
    for (const [x, z, r, ring] of pads) {
      const [a, b] = px(x, z);
      g.fillStyle = plaza ? 'rgba(120,100,70,0.25)' : 'rgba(70,58,44,0.55)';
      g.beginPath(); g.arc(a, b, r * u, 0, Math.PI * 2); g.fill();
      for (let k = 0; k < Math.round(r * 9); k++) {
        const ang = rand() * Math.PI * 2, d = Math.sqrt(rand()) * (r - 0.25) * u;
        stone(a + Math.cos(ang) * d, b + Math.sin(ang) * d, 0.32 * u);
      }
      if (ring) {
        g.strokeStyle = ring;
        g.lineWidth = 0.1 * u;
        g.beginPath(); g.arc(a, b, (r - 0.1) * u, 0, Math.PI * 2); g.stroke();
      }
    }
  });
}

// Shared point-sprite shader: fireflies drift, the plaza fountain arcs, stars twinkle. All motion is on the GPU.
function sparkleMaterial(kind, timeU, size, opacity = 1) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: timeU, uSize: { value: size }, uOpacity: { value: opacity } },
    defines: { [kind]: '' },
    vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform float uTime, uSize;
      attribute float aPhase;
      attribute float aSize;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        float a = 1.0;
        #ifdef FIREFLY
          p += vec3(sin(uTime * 0.5 + aPhase * 6.0), sin(uTime * 0.7 + aPhase * 4.0) * 0.6, cos(uTime * 0.45 + aPhase * 5.0)) * 0.8;
          a = 0.25 + 0.75 * pow(0.5 + 0.5 * sin(uTime * 1.8 + aPhase * 12.0), 3.0);
        #endif
        #ifdef FOUNTAIN
          float life = fract(uTime * 0.2 + aPhase);
          float ang = aPhase * 37.0;
          float r = (0.4 + fract(aPhase * 13.0) * 2.6) * life;
          p += vec3(cos(ang) * r, (4.6 + fract(aPhase * 7.0) * 2.0) * life - 7.5 * life * life, sin(ang) * r);
          a = smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.65, 1.0, life));
        #endif
        #ifdef STAR
          a = 0.45 + 0.55 * sin(uTime * (0.8 + fract(aPhase * 9.0) * 2.4) + aPhase * 20.0);
        #endif
        #ifdef ORBIT
          float ang = uTime * (0.8 + fract(aPhase * 5.0)) + aPhase * 6.2832;
          p = vec3(cos(ang) * position.x, position.y + sin(uTime * 1.3 + aPhase * 9.0) * 0.25, sin(ang) * position.x);
        #endif
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        #ifdef STAR
          gl_PointSize = aSize;
        #else
          gl_PointSize = uSize * aSize * (300.0 / -mv.z);
        #endif
        vColor = color;
        vAlpha = a;
      }`,
    fragmentShader: `
      uniform float uOpacity;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float f = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(vColor * f * f * vAlpha * uOpacity, 1.0);
      }`
  });
}

function pointsGeometry(list) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(p => p.p), 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(list.flatMap(p => p.c), 3));
  geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(list.map(p => p.phase), 1));
  geo.setAttribute('aSize', new THREE.Float32BufferAttribute(list.map(p => p.size ?? 1), 1));
  return geo;
}

// Jagged rock cone hanging under an island; ring 0 matches the island outline exactly.
function rockGeometry(poly, top, depth, rand) {
  const rings = 6, pos = [], col = [], idx = [];
  const cT = new THREE.Color(P.rockT), cM = new THREE.Color(P.rockM), cB = new THREE.Color(P.rockB), c = new THREE.Color();
  for (let j = 0; j < rings; j++) {
    const h = j / rings;
    const f = j === 0 ? 1 : Math.pow(1 - h, 0.85) * (0.86 + rand() * 0.22);
    poly.forEach(([x, z]) => {
      const jit = j ? (rand() - 0.5) * 0.9 : 0;
      pos.push(x * f + jit, top - h * depth * (j ? 0.85 + rand() * 0.3 : 1), z * f + jit);
      c.copy(cT).lerp(cM, Math.min(1, h * 2)).lerp(cB, Math.max(0, h * 1.6 - 0.5));
      col.push(c.r, c.g, c.b);
    });
  }
  pos.push((rand() - 0.5) * 1.5, top - depth * 1.05, (rand() - 0.5) * 1.5);
  col.push(cB.r, cB.g, cB.b);
  const n = poly.length, tip = rings * n;
  for (let j = 0; j < rings - 1; j++) {
    for (let k = 0; k < n; k++) {
      const a = j * n + k, b = j * n + (k + 1) % n, d = (j + 1) * n + k, e = (j + 1) * n + (k + 1) % n;
      idx.push(a, d, b, b, d, e);
    }
  }
  for (let k = 0; k < n; k++) { idx.push((rings - 1) * n + k, tip, (rings - 1) * n + (k + 1) % n); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// Island outline: organic polygon with a straight edge facing the hub where the bridge lands.
function islandOutline(rand, radius) {
  const pts = [[-3.3, -9.65], [3.3, -9.65]];
  const a0 = Math.atan2(-9.65, 3.3), a1 = Math.atan2(-9.65, -3.3) + Math.PI * 2;
  const n = 13;
  for (let k = 1; k <= n; k++) {
    const a = a0 + (a1 - a0) * (k / (n + 1)) + (rand() - 0.5) * 0.12;
    const r = radius * (0.93 + rand() * 0.14);
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return pts;
}

function slabGeometry(poly, thickness) {
  // Shape lives in XY with y = -z so that rotating -90 degrees about X lands it on the XZ plane.
  const shape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: 4 });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -thickness, 0);
  return geo;
}

export function createGame({ canvas, labels, onNear, onEngage, onFall, reducedMotion }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const css = new CSS2DRenderer({ element: labels });

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x2c2a5c, 0.0085);
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 1500);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.35;
  pmrem.dispose();

  const timeU = { value: 0 };
  const glow = glowTexture();
  const beam = beamTexture();
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const emissive = (color, intensity = 1.4) => new THREE.MeshStandardMaterial({ color: '#000', emissive: color, emissiveIntensity: intensity });
  const basic = (color, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) });
  const additive = (color, opacity = 1, map = glow) => new THREE.SpriteMaterial({ map, color, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const animators = [];

  // Materials shared by everything baked: vertex colours carry the palette.
  const MAT = {
    matte: new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.88, metalness: 0 }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.38, metalness: 0.65, side: THREE.DoubleSide }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    glass: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide, clearcoat: 1, envMapIntensity: 2.2 })
  };

  // ---------- sky, light, atmosphere ----------
  const skyU = { top: { value: new THREE.Color(SKIES[0][0]) }, horizon: { value: new THREE.Color(SKIES[0][1]) }, glowC: { value: new THREE.Color(SKIES[0][2]) }, aurora: { value: 1 }, uTime: timeU, sunDir: { value: new THREE.Vector2(SUN_DIR.x, SUN_DIR.z).normalize() } };
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(700, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: skyU,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform vec3 top, horizon, glowC; uniform float aurora, uTime; uniform vec2 sunDir; varying vec3 vP;
      void main() {
        vec3 d = normalize(vP);
        float h = d.y;
        vec3 c = mix(horizon, top, pow(smoothstep(-0.02, 0.75, h), 0.65));
        float s = max(dot(normalize(d.xz), sunDir), 0.0);
        c += glowC * (pow(s, 5.0) * 0.9 + 0.25) * exp(-abs(h) * 6.0);
        float az = atan(d.z, d.x);
        float band = exp(-pow((h - 0.34 - 0.07 * sin(az * 2.0 + uTime * 0.04)) / 0.075, 2.0));
        float streak = 0.55 + 0.45 * sin(az * 34.0 + sin(az * 5.0 + uTime * 0.15) * 3.0);
        vec3 ac = mix(vec3(0.15, 0.95, 0.75), vec3(0.65, 0.35, 1.0), 0.5 + 0.5 * sin(az * 1.3 + 1.0));
        c += ac * band * streak * aurora * 0.22 * smoothstep(-0.2, 0.6, sin(az * 1.0 + 0.6));
        c = mix(c, horizon * 0.55, smoothstep(0.0, -0.22, h));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })));
  let stars;
  {
    const rand = rng(7), list = [];
    for (let i = 0; i < 900; i++) {
      const v = new THREE.Vector3().randomDirection();
      v.y = Math.abs(v.y) * 0.95 + 0.04;
      const b = 0.5 + rand() * 0.8, warm = rand();
      list.push({ p: v.normalize().multiplyScalar(650).toArray(), c: [b * (0.8 + warm * 0.2), b * 0.88, b], phase: rand(), size: 1.2 + rand() * rand() * 3.2 });
    }
    stars = new THREE.Points(pointsGeometry(list), sparkleMaterial('STAR', timeU, 1));
    stars.frustumCulled = false;
    scene.add(stars);
  }
  // Sea of clouds far below the islands.
  const seaU = { top: skyU.top, horizon: skyU.horizon, glowC: skyU.glowC, uTime: timeU };
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), new THREE.ShaderMaterial({
    uniforms: seaU, depthWrite: false,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `
      uniform vec3 top, horizon, glowC; uniform float uTime; varying vec3 vW;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }
      float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
      void main() {
        vec2 p = vW.xz * 0.014 + vec2(uTime * 0.01, uTime * 0.006);
        float n = fbm(p + fbm(p * 1.6 - uTime * 0.012));
        float puff = smoothstep(0.32, 0.78, n);
        vec3 deep = mix(horizon, top, 0.5) * 0.42;
        vec3 lit = mix(horizon, glowC, 0.45) * 1.05;
        vec3 c = mix(deep, lit, puff);
        c = mix(c, horizon * 0.55, smoothstep(140.0, 650.0, length(vW.xz)));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -46;
  scene.add(sea);

  const hemi = new THREE.HemisphereLight('#b9c4ff', '#4a3050', 1.25);
  const sun = new THREE.DirectionalLight('#ffd6a8', 3.0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  const rim = new THREE.DirectionalLight('#7fa6ff', 1.3);
  rim.position.set(-20, 12, -16);
  const coreLight = new THREE.PointLight('#ffb547', 14, 16, 1.8);
  coreLight.position.set(0, 4.4, 0);
  scene.add(hemi, sun, sun.target, rim, coreLight);
  function shadowFrame(r) {
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: r * 4 + 40 });
    sun.shadow.camera.updateProjectionMatrix();
  }

  // ---------- builder: meshes flagged for baking are merged per material at the end ----------
  const PH = new THREE.MeshBasicMaterial();
  function part(parent, bucket, geo, color, x = 0, y = 0, z = 0, o = {}) {
    const m = new THREE.Mesh(geo, PH);
    m.position.set(x, y, z);
    m.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0);
    if (o.s) { Array.isArray(o.s) ? m.scale.set(...o.s) : m.scale.setScalar(o.s); }
    m.userData = { bake: bucket, color: new THREE.Color(color).multiplyScalar(o.glow ?? 1), collide: !!o.collide, ghost: !bucket };
    parent.add(m);
    return m;
  }
  const matte = (p, geo, c, x, y, z, o) => part(p, 'matte', geo, c, x, y, z, o);
  const metal = (p, geo, c, x, y, z, o) => part(p, 'metal', geo, c, x, y, z, o);
  const lit = (p, geo, c, k, x, y, z, o = {}) => part(p, 'glow', geo, c, x, y, z, { ...o, glow: k });
  const glass = (p, geo, c, x, y, z, o) => part(p, 'glass', geo, c, x, y, z, o);
  const ghost = (p, geo, x, y, z, o) => part(p, null, geo, '#000', x, y, z, { ...o, collide: true });
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const cyl = (rt, rb, h, n = 12, open = false) => new THREE.CylinderGeometry(rt, rb, h, n, 1, open);
  const cone = (r, h, n = 8) => new THREE.ConeGeometry(r, h, n);
  const ico = (r, d = 0) => new THREE.IcosahedronGeometry(r, d);
  const torus = (R, r, rs = 6, ts = 24, arc = Math.PI * 2) => new THREE.TorusGeometry(R, r, rs, ts, arc);
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  function beamPart(parent, bucket, a, b, r, color, o = {}) {
    _a.fromArray(a); _b.fromArray(b);
    const len = _a.distanceTo(_b);
    const m = part(parent, bucket, cyl(r, r, len, 6), color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, o);
    m.quaternion.setFromUnitVectors(_up, _b.sub(_a).normalize());
    return m;
  }
  const _inv = new THREE.Matrix4(), _m = new THREE.Matrix4();
  function prep(m, withColor) {
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && !(withColor && (k === 'normal' || k === 'color'))) { g.deleteAttribute(k); }
    }
    g.morphAttributes = {};
    g.applyMatrix4(_m.multiplyMatrices(_inv, m.matrixWorld));
    if (withColor && !g.attributes.color) {
      const c = m.userData.color, n = g.attributes.position.count, arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    }
    return g;
  }
  // Merges every flagged mesh under `root` into one mesh per material, placed in `target`. Returns the collision geometry.
  function bake(root, target = root) {
    root.updateMatrixWorld(true);
    _inv.copy(root.matrixWorld).invert();
    const lists = { matte: [], metal: [], glow: [], glass: [] }, hits = [], doomed = [];
    root.traverse(m => {
      if (!m.isMesh || !m.userData.bake && !m.userData.collide) { return; }
      if (m.userData.collide) { hits.push(prep(m, false)); }
      if (m.userData.bake) { lists[m.userData.bake].push(prep(m, true)); }
      if (m.userData.bake || m.userData.ghost) { doomed.push(m); }
    });
    doomed.forEach(m => m.removeFromParent());
    for (const [k, list] of Object.entries(lists)) {
      if (!list.length) { continue; }
      const mesh = new THREE.Mesh(mergeGeometries(list), MAT[k]);
      mesh.castShadow = k === 'matte' || k === 'metal';
      mesh.receiveShadow = k !== 'glow';
      if (k === 'glass') { mesh.renderOrder = 2; }
      target.add(mesh);
    }
    return hits.length ? mergeGeometries(hits) : null;
  }
  // Animated sub-assembly: build at the origin, bake locally, then place.
  function assembly(parent, build, x = 0, y = 0, z = 0, ry = 0) {
    const g = new THREE.Group();
    build(g);
    bake(g);
    g.position.set(x, y, z);
    g.rotation.y = ry;
    parent.add(g);
    return g;
  }

  const world = new THREE.Group();
  scene.add(world);

  // ---------- central plaza ----------
  const plazaPoly = Array.from({ length: 40 }, (_, k) => [Math.cos(k / 40 * Math.PI * 2) * HUB_R, Math.sin(k / 40 * Math.PI * 2) * HUB_R]);
  const sectorDir = TOPICS.map((_, i) => { const th = (i / TOPICS.length) * Math.PI * 2; return [Math.sin(th), -Math.cos(th)]; });
  {
    const tex = groundTexture({
      size: 1024, span: HUB_R * 2, poly: plazaPoly, plaza: true, seed: 11, pads: [],
      paths: TOPICS.map((t, i) => ({ dir: sectorDir[i], color: SECTORS[t].color }))
    });
    tex.repeat.set(1 / (HUB_R * 2), 1 / (HUB_R * 2));
    tex.offset.set(0.5, 0.5);
    tex.anisotropy = anisotropy;
    const top = new THREE.Mesh(slabGeometry(plazaPoly, 1.2), [
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }),
      new THREE.MeshStandardMaterial({ color: P.stoneD, roughness: 0.9, flatShading: true })
    ]);
    top.receiveShadow = true;
    top.userData.collide = true;
    world.add(top);
    matte(world, rockGeometry(plazaPoly.filter((_, k) => k % 2 === 0), -1.2, 17, rng(3)), '#fff');
    lit(world, torus(HUB_R + 0.04, 0.07, 4, 80), '#ffb547', 2.2, 0, -0.04, 0, { rx: Math.PI / 2 });
    // Low curb between the bridges.
    TOPICS.forEach((_, i) => {
      const th = (i / TOPICS.length) * Math.PI * 2 + Math.PI / 5;
      for (let k = -5; k <= 5; k++) {
        const a = th + k * 0.085;
        matte(world, box(0.5, 0.28, 0.8), k % 2 ? P.stone : P.stoneL, Math.sin(a) * (HUB_R - 0.3), 0.14, -Math.cos(a) * (HUB_R - 0.3), { ry: -a });
      }
    });
  }

  // Core monument: tiered plinth, a sector obelisk ring, a floating gem inside armillary rings (one ring per level).
  matte(world, cyl(2.6, 2.8, 0.35, 28), P.stoneL, 0, 0.175, 0, { collide: true });
  matte(world, cyl(2.0, 2.2, 0.5, 28), P.stone, 0, 0.6, 0, { collide: true });
  metal(world, cyl(1.25, 1.55, 1.0, 8), P.metalD, 0, 1.35, 0, { collide: true });
  lit(world, cyl(1.28, 1.28, 0.1, 8), '#ffb547', 2.4, 0, 1.6, 0);
  lit(world, torus(2.05, 0.05, 4, 48), '#ffb547', 1.6, 0, 0.86, 0, { rx: Math.PI / 2 });
  TOPICS.forEach((t, i) => {
    const [dx, dz] = sectorDir[i];
    matte(world, box(0.34, 1.5, 0.34), P.stoneL, dx * 2.15, 1.6, dz * 2.15, { ry: Math.atan2(dx, dz) });
    lit(world, new THREE.OctahedronGeometry(0.2), SECTORS[t].color, 3, dx * 2.15, 2.6, dz * 2.15, { s: [1, 1.6, 1] });
    // Glowing guide strip on the plaza floor toward this sector.
    lit(world, box(0.16, 0.03, 5.2), SECTORS[t].color, 1.8, dx * 6.2, 0.016, dz * 6.2, { ry: Math.atan2(dx, dz) });
  });
  const core = new THREE.Group();
  world.add(core);
  const coreGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.85), new THREE.MeshStandardMaterial({ color: '#3a2306', emissive: '#ffb547', emissiveIntensity: 2.4, flatShading: true, roughness: 0.2 }));
  coreGem.scale.y = 1.7;
  coreGem.position.y = 4.4;
  core.add(coreGem);
  const coreInner = new THREE.Mesh(new THREE.OctahedronGeometry(0.42), basic('#fff1d0', 3));
  coreGem.add(coreInner);
  const coreHalo = new THREE.Sprite(additive('#ffb547', 0.5));
  coreHalo.scale.setScalar(8);
  coreHalo.position.y = 4.4;
  core.add(coreHalo);
  const coreRings = [0, 1, 2, 3, 4].map(i => {
    const ring = new THREE.Mesh(torus(1.75 + i * 0.3, 0.045, 6, 64), emissive('#ffb547', 0.2));
    ring.position.y = 4.4;
    ring.userData.tilt = [0.25 + i * 0.32, i * 1.3];
    core.add(ring);
    return ring;
  });
  animators.push(t => {
    coreGem.rotation.y = t * 0.5;
    coreInner.rotation.y = -t * 1.2;
    coreGem.position.y = 4.4 + Math.sin(t * 1.2) * 0.18;
    coreRings.forEach((r, i) => r.rotation.set(Math.PI / 2 + Math.sin(t * 0.3 + i) * r.userData.tilt[0], r.userData.tilt[1] + t * (0.15 + i * 0.05) * (i % 2 ? -1 : 1), 0));
  });
  {
    const rand = rng(5), list = [];
    for (let i = 0; i < (reducedMotion ? 60 : 160); i++) {
      const c = new THREE.Color().setHSL(0.09 + rand() * 0.05, 1, 0.6 + rand() * 0.3).multiplyScalar(2.2);
      list.push({ p: [0, 4.4, 0], c: c.toArray(), phase: rand(), size: 0.5 + rand() * 0.8 });
    }
    const fountain = new THREE.Points(pointsGeometry(list), sparkleMaterial('FOUNTAIN', timeU, 0.16));
    fountain.frustumCulled = false;
    world.add(fountain);
  }

  // Lamp posts, benches and planters between the bridges.
  TOPICS.forEach((_, i) => {
    const mid = (i / TOPICS.length) * Math.PI * 2 + Math.PI / 5;
    const at = (a, r) => [Math.sin(a) * r, -Math.cos(a) * r];
    for (const off of [-0.27, 0.27]) {
      const [x, z] = at(mid + off, 8.1);
      metal(world, cyl(0.2, 0.26, 0.3, 8), P.metalD, x, 0.15, z);
      metal(world, cyl(0.06, 0.09, 2.7, 6), P.slateD, x, 1.5, z, { collide: true });
      metal(world, cone(0.3, 0.3, 6), P.slateD, x, 3.25, z);
      lit(world, ico(0.2, 1), '#ffd08a', 2.4, x, 2.95, z);
    }
    const [bx, bz] = at(mid, 6.4);
    const bench = new THREE.Group();
    bench.position.set(bx, 0, bz);
    bench.rotation.y = Math.atan2(-bx, -bz);
    world.add(bench);
    matte(bench, box(1.9, 0.12, 0.55), P.wood, 0, 0.46, 0);
    matte(bench, box(1.9, 0.42, 0.1), P.wood, 0, 0.8, -0.26, { rx: -0.12 });
    for (const sx of [-0.75, 0.75]) { matte(bench, box(0.14, 0.42, 0.5), P.stoneD, sx, 0.21, 0); }
    ghost(bench, box(2, 0.9, 0.7), 0, 0.45, -0.05);
    for (const off of [-0.2, 0.2]) {
      const [px, pz] = at(mid + off, 6.6);
      matte(world, cyl(0.55, 0.45, 0.6, 10), P.stoneD, px, 0.3, pz, { collide: true });
      matte(world, ico(0.62, 1), P.leaf, px, 0.95, pz, { s: [1, 0.8, 1] });
      matte(world, ico(0.34, 1), P.leafL, px + 0.2, 1.3, pz - 0.1);
      lit(world, ico(0.07, 0), '#ffd6f0', 2, px - 0.3, 1.25, pz + 0.2);
      lit(world, ico(0.07, 0), '#fff2b0', 2, px + 0.25, 1.05, pz + 0.4);
    }
  });

  // ---------- sectors ----------
  const sectors = {};
  const nodes = new Map();
  const nodeSlots = new Map();
  const hitTargets = [];
  const lampGeo = new THREE.OctahedronGeometry(0.16);
  const bannerMat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8, transparent: true, alphaTest: 0.5 });
  bannerMat.onBeforeCompile = sh => {
    sh.uniforms.uTime = timeU;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nfloat sway = (0.9 - position.y) / 1.8;\ntransformed.z += sin(uTime * 2.6 + position.y * 2.2 + modelMatrix[3][0] * 0.7) * 0.16 * sway;\ntransformed.x += sin(uTime * 1.7 + modelMatrix[3][2]) * 0.05 * sway;');
  };
  const fireflies = [];

  function buildSector(topic, i) {
    const color = new THREE.Color(SECTORS[topic].color);
    const hex = SECTORS[topic].color;
    const dark = '#' + color.clone().lerp(new THREE.Color('#1a1830'), 0.45).getHexString();
    const theta = (i / TOPICS.length) * Math.PI * 2;
    const rand = rng(100 + i * 17);
    const frame = new THREE.Group();
    frame.rotation.y = Math.PI - theta;
    world.add(frame);
    const isle = new THREE.Group();
    isle.position.z = ISLAND_D;
    frame.add(isle);

    // Island: painted top slab, glowing rim, rock underside with crystal shards.
    const poly = islandOutline(rand, ISLAND_R);
    const pathLines = [[[0, -9.8], [0, -1.2]], [[0, -1.2], [SLOTS[0][0], SLOTS[0][1]]], [[0, -1.2], [SLOTS[1][0], SLOTS[1][1]]], [[0, -1.2], [0, SLOTS[2][1]]], [[0, SLOTS[2][1]], [LANDMARK[0], LANDMARK[1] - 1.6]]];
    const pads = [[0, -1.2, 1.6, null], ...SLOTS.map(([x, z]) => [x, z, 1.75, hex]), ...PROP_SLOTS.map(([x, z]) => [x, z, 1.45, null])];
    const tex = groundTexture({ size: 512, span: 22, poly, color: hex, paths: pathLines, pads, seed: 40 + i });
    tex.repeat.set(1 / 22, 1 / 22);
    tex.offset.set(0.5, 0.5);
    tex.anisotropy = anisotropy;
    const top = new THREE.Mesh(slabGeometry(poly, 1.2), [
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }),
      new THREE.MeshStandardMaterial({ color: P.dirt, roughness: 1, flatShading: true })
    ]);
    top.receiveShadow = true;
    top.userData.collide = true;
    isle.add(top);
    poly.forEach(([x, z], k) => {
      const [x2, z2] = poly[(k + 1) % poly.length];
      const len = Math.hypot(x2 - x, z2 - z);
      lit(isle, box(len + 0.1, 0.07, 0.07), hex, 1.9, (x + x2) / 2, -0.03, (z + z2) / 2, { ry: -Math.atan2(z2 - z, x2 - x) });
    });
    matte(isle, rockGeometry(poly, -1.2, 13 + rand() * 4, rand), '#fff');
    for (let k = 0; k < 6; k++) {
      const a = rand() * Math.PI * 2, r = 3 + rand() * 4;
      matte(isle, cone(0.5 + rand() * 0.6, 2 + rand() * 3, 5), P.rockM, Math.cos(a) * r, -3.5 - rand() * 3, Math.sin(a) * r, { rx: Math.PI });
    }
    for (let k = 0; k < 7; k++) {
      const a = rand() * Math.PI * 2, r = 4 + rand() * 3.5;
      lit(isle, new THREE.OctahedronGeometry(0.25 + rand() * 0.3), hex, 2.2, Math.cos(a) * r, -2.6 - rand() * 3.5, Math.sin(a) * r, { s: [1, 2.2, 1], rz: (rand() - 0.5) * 0.8, rx: Math.PI + (rand() - 0.5) * 0.6 });
    }
    // Scatter: boulders and bushes near the rim, away from paths and slots.
    const clear = (x, z) => [...SLOTS, ...PROP_SLOTS, LANDMARK].every(([sx, sz]) => Math.hypot(sx - x, sz - z) > 2.4) && Math.abs(x) > 1.4;
    for (let k = 0, placed = 0; k < 60 && placed < 9; k++) {
      const a = rand() * Math.PI * 2, r = 6.8 + rand() * 1.6, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (!clear(x, z) || z < -7.5) { continue; }
      placed++;
      if (placed % 3 === 0) { matte(isle, ico(0.35 + rand() * 0.3, 0), P.stoneD, x, 0.15, z, { s: [1, 0.7, 1], ry: rand() * 6 }); }
      else { matte(isle, ico(0.4 + rand() * 0.3, 1), rand() > 0.5 ? P.leaf : P.leafL, x, 0.25, z, { s: [1, 0.75, 1] }); }
    }

    // Bridge: stone deck on an arched underside, rails, lamps that light with topic progress, a glowing path.
    matte(frame, box(3.2, 0.4, 13.6), P.stone, 0, -0.2, 15, { collide: true });
    for (const x of [-1.5, 1.5]) { matte(frame, box(0.22, 0.14, 13.6), P.stoneL, x, 0.07, 15); }
    for (let k = 0; k < 10; k++) {
      const t = (k + 0.5) / 10, h = 0.35 + 2.6 * Math.pow(1 - Math.sin(Math.PI * t), 1.6);
      matte(frame, box(2.6, h, 13.6 / 10 + 0.02), P.stoneD, 0, -0.4 - h / 2, 8.2 + t * 13.6);
    }
    for (const x of [-1.5, 1.5]) {
      ghost(frame, box(0.3, 1.1, 13.6), x * 1.04, 0.55, 15);
      metal(frame, cyl(0.05, 0.05, 13.6, 6), P.metalD, x, 0.95, 15, { rx: Math.PI / 2 });
      for (let k = 0; k < 6; k++) {
        const z = 9.3 + k * 2.28;
        metal(frame, cyl(0.07, 0.09, 1.05, 6), P.slateD, x, 0.52, z);
        metal(frame, cone(0.17, 0.16, 6), P.slateD, x, 1.38, z);
      }
    }
    const lamps = new THREE.InstancedMesh(lampGeo, new THREE.MeshBasicMaterial({ color: '#fff' }), 12);
    for (let k = 0; k < 12; k++) {
      lamps.setMatrixAt(k, new THREE.Matrix4().makeTranslation(k % 2 ? 1.5 : -1.5, 1.17, 9.3 + Math.floor(k / 2) * 2.28));
      lamps.setColorAt(k, color.clone().multiplyScalar(0.35));
    }
    frame.add(lamps);
    const pathGlow = new THREE.Mesh(box(0.16, 0.03, 13.2), basic(hex, 0.3));
    pathGlow.position.set(0, 0.016, 15);
    frame.add(pathGlow);
    // Signpost at the bridge head.
    matte(frame, cyl(0.07, 0.08, 2.3, 6), P.wood, 2.4, 1.15, 7.4, { collide: true });
    matte(frame, box(0.1, 0.36, 1.2), hex, 2.4, 1.85, 7.65);
    matte(frame, cone(0.25, 0.4, 4), hex, 2.4, 1.85, 8.45, { rx: Math.PI / 2, ry: Math.PI / 4 });
    lit(frame, ico(0.08, 0), hex, 3, 2.4, 2.35, 7.4);

    // Gate where the bridge meets the island.
    for (const x of [-2.4, 2.4]) {
      matte(frame, box(0.9, 4.2, 0.9), P.stone, x, 2.1, 21.6, { collide: true });
      matte(frame, box(1.1, 0.3, 1.1), P.stoneL, x, 0.15, 21.6);
      matte(frame, box(1.1, 0.3, 1.1), P.stoneL, x, 4.35, 21.6);
      matte(frame, cone(0.72, 0.9, 4), dark, x, 4.95, 21.6, { ry: Math.PI / 4 });
      lit(frame, ico(0.12, 0), hex, 3, x, 5.55, 21.6);
    }
    matte(frame, box(5.7, 0.5, 0.8), P.stoneD, 0, 4.6, 21.6, { collide: true });
    lit(frame, new THREE.OctahedronGeometry(0.3), hex, 2.6, 0, 4.6, 21.18, { s: [1, 1.3, 0.4] });
    const gateGlow = new THREE.Mesh(box(3.8, 0.12, 0.84), basic(hex, 0.3));
    gateGlow.position.set(0, 4.3, 21.6);
    frame.add(gateGlow);
    const gateVeil = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 4.1), new THREE.MeshBasicMaterial({ color, map: beam, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    gateVeil.position.set(0, 2.05, 21.6);
    gateVeil.rotation.z = Math.PI;
    frame.add(gateVeil);
    const crown = new THREE.Mesh(torus(3.2, 0.08, 6, 64), emissive(color, 2.4));
    crown.position.set(0, 9.5, ISLAND_D);
    crown.rotation.x = Math.PI / 2;
    crown.visible = false;
    frame.add(crown);
    const sign = document.createElement('div');
    sign.className = 'sector-sign';
    sign.style.setProperty('--tc', hex);
    const signObj = new CSS2DObject(sign);
    signObj.position.set(0, 6.4, 21.6);
    frame.add(signObj);
    const light = new THREE.PointLight(color, 12, 18, 1.6);
    light.position.set(0, 4.5, ISLAND_D);
    frame.add(light);

    // Node pedestals.
    SLOTS.forEach(([x, z]) => {
      matte(isle, cyl(0.95, 1.15, 0.5, 6), P.stoneL, x, 0.25, z, { collide: true });
      matte(isle, cyl(1.2, 1.3, 0.12, 6), P.stoneD, x, 0.06, z);
      lit(isle, torus(0.98, 0.04, 4, 6), hex, 2.2, x, 0.5, z, { rx: Math.PI / 2, rz: Math.PI / 6 });
    });

    THEMES[topic]({ isle, hex, color, dark, rand });

    // Fireflies in the sector colour.
    for (let k = 0; k < 26; k++) {
      const a = rand() * Math.PI * 2, r = 2 + rand() * 8;
      const p = new THREE.Vector3(Math.cos(a) * r, 0.6 + rand() * 3.5, Math.sin(a) * r + ISLAND_D).applyAxisAngle(_up, Math.PI - theta);
      fireflies.push({ p: p.toArray(), c: color.clone().lerp(new THREE.Color('#fff'), 0.3).multiplyScalar(2.2).toArray(), phase: rand(), size: 0.6 + rand() * 0.6 });
    }
    sectors[topic] = { frame, isle, lamps, pathGlow, gateGlow, gateVeil, crown, sign, color, light, progress: 0 };
  }

  // ---------- per-sector architecture ----------
  function faceCentre(x, z) { return Math.atan2(-x, -z); }
  const THEMES = {
    AUTH_SESSION({ isle, hex, dark }) {
      // Landmark: a great vault door whose wheel turns slowly.
      const [lx, lz] = LANDMARK;
      const L = new THREE.Group();
      L.position.set(lx, 0, lz);
      isle.add(L);
      matte(L, box(5.4, 0.6, 1.8), P.stone, 0, 0.3, 0, { collide: true });
      for (const x of [-2.55, 2.55]) {
        matte(L, box(0.8, 4.2, 1.3), P.stoneL, x, 2.4, 0, { collide: true });
        matte(L, cone(0.7, 0.8, 4), dark, x, 4.9, 0, { ry: Math.PI / 4 });
      }
      metal(L, torus(2.05, 0.32, 8, 36), P.gold, 0, 2.85, 0);
      ghost(L, box(4.4, 4.4, 0.6), 0, 2.8, 0);
      const door = assembly(L, g => {
        metal(g, cyl(1.78, 1.78, 0.32, 28), '#5d5340', 0, 0, 0, { rx: Math.PI / 2 });
        for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; metal(g, cyl(0.11, 0.11, 0.42, 8), P.gold, Math.cos(a) * 1.5, Math.sin(a) * 1.5, 0, { rx: Math.PI / 2 }); }
        for (let k = 0; k < 3; k++) { metal(g, box(2.7, 0.14, 0.14), P.gold, 0, 0, -0.3, { rz: k * Math.PI / 3 }); }
        metal(g, cyl(0.38, 0.38, 0.55, 16), P.gold, 0, 0, -0.1, { rx: Math.PI / 2 });
        lit(g, cyl(0.15, 0.15, 0.04, 12), hex, 3.2, 0, 0.08, -0.39, { rx: Math.PI / 2 });
        lit(g, box(0.12, 0.26, 0.04), hex, 3.2, 0, -0.1, -0.39);
      }, 0, 2.85, 0);
      animators.push(t => { door.rotation.z = t * 0.18; });
      // Padlock towers whose shackles click open and shut.
      PROP_SLOTS.slice(0, 2).forEach(([x, z], k) => {
        const g = new THREE.Group();
        g.position.set(x, 0, z);
        g.rotation.y = faceCentre(x, z);
        isle.add(g);
        matte(g, box(1.9, 0.4, 1.5), P.stone, 0, 0.2, 0, { collide: true });
        metal(g, box(1.6, 1.8, 1.0), P.gold, 0, 1.3, 0, { collide: true });
        metal(g, box(1.7, 0.16, 1.1), '#7a5c22', 0, 0.48, 0);
        metal(g, box(1.7, 0.16, 1.1), '#7a5c22', 0, 2.12, 0);
        lit(g, cyl(0.16, 0.16, 0.04, 12), hex, 3, 0, 1.45, 0.52, { rx: Math.PI / 2 });
        lit(g, box(0.12, 0.34, 0.04), hex, 3, 0, 1.2, 0.52);
        const shackle = assembly(g, s => {
          metal(s, torus(0.52, 0.13, 8, 20, Math.PI), P.metal, 0, 0.5, 0);
          metal(s, cyl(0.13, 0.13, 0.5, 8), P.metal, -0.52, 0.25, 0);
          metal(s, cyl(0.13, 0.13, 0.5, 8), P.metal, 0.52, 0.25, 0);
        }, 0, 2.0, 0);
        animators.push(t => { shackle.position.y = 2.0 + Math.max(0, Math.sin(t * 0.9 + k * 2)) * 0.35; });
      });
      // Keyhole arches with a spinning golden key above.
      PROP_SLOTS.slice(2).forEach(([x, z], k) => {
        const g = new THREE.Group();
        g.position.set(x, 0, z);
        g.rotation.y = faceCentre(x, z);
        isle.add(g);
        for (const sx of [-1.1, 1.1]) { matte(g, box(0.55, 2.6, 0.55), P.stoneL, sx, 1.3, 0, { collide: true }); }
        matte(g, torus(1.1, 0.28, 6, 16, Math.PI), P.stone, 0, 2.6, 0);
        lit(g, cyl(0.3, 0.3, 0.06, 16), hex, 2.6, 0, 2.55, 0, { rx: Math.PI / 2 });
        lit(g, box(0.26, 0.6, 0.06), hex, 2.6, 0, 2.1, 0);
        const key = assembly(g, s => {
          metal(s, torus(0.26, 0.07, 6, 18), P.gold, 0, 0.42, 0);
          metal(s, box(0.09, 0.75, 0.09), P.gold, 0, -0.1, 0);
          metal(s, box(0.22, 0.08, 0.08), P.gold, 0.1, -0.36, 0);
          metal(s, box(0.16, 0.08, 0.08), P.gold, 0.08, -0.2, 0);
        }, 0, 4.1, 0);
        animators.push(t => { key.rotation.y = t * 1.1 + k; key.position.y = 4.1 + Math.sin(t * 1.4 + k) * 0.15; });
      });
    },

    NETWORK({ isle, hex, color }) {
      // Landmark: a lattice relay mast with a blinking beacon and expanding signal rings.
      const [lx, lz] = LANDMARK;
      const H = 8.4, tipY = H + 0.4;
      matte(isle, box(2.2, 0.4, 2.2), P.stone, lx, 0.2, lz, { collide: true });
      ghost(isle, box(1.8, 3, 1.8), lx, 1.5, lz);
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        beamPart(isle, 'metal', [lx + sx * 0.85, 0.4, lz + sz * 0.85], [lx + sx * 0.18, tipY, lz + sz * 0.18], 0.07, P.metal);
      }
      for (let k = 1; k < 7; k++) {
        const y = 0.4 + k * (H / 7), w = 0.85 - (0.67 * k) / 7;
        for (const [a, b] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]]) {
          beamPart(isle, 'metal', [lx + a[0] * w, y, lz + a[1] * w], [lx + b[0] * w, y + H / 14, lz + b[1] * w], 0.035, P.metalD);
        }
      }
      metal(isle, cyl(0.35, 0.35, 0.3, 8), P.metalD, lx, tipY, lz);
      const beacon = new THREE.Mesh(ico(0.22, 1), basic('#ff5a6a', 3));
      beacon.position.set(lx, tipY + 0.4, lz);
      isle.add(beacon);
      const waves = [0, 1, 2].map(() => {
        const w = new THREE.Mesh(torus(0.5, 0.03, 4, 32), new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(2.5), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
        w.position.set(lx, tipY - 0.6, lz);
        w.rotation.x = Math.PI / 2;
        isle.add(w);
        return w;
      });
      animators.push(t => {
        beacon.visible = (t % 1.6) < 0.8;
        waves.forEach((w, j) => { const f = (t * 0.45 + j / 3) % 1; w.scale.setScalar(1 + f * 6); w.material.opacity = (1 - f) * 0.8; });
      });
      // Satellite dishes that slowly scan the sky.
      const ends = [];
      PROP_SLOTS.slice(0, 2).forEach(([x, z], k) => {
        matte(isle, cyl(0.7, 0.85, 0.35, 8), P.stone, x, 0.18, z, { collide: true });
        metal(isle, cyl(0.22, 0.32, 1.4, 8), P.metalD, x, 1.05, z, { collide: true });
        const dish = assembly(isle, g => {
          metal(g, new THREE.SphereGeometry(1.2, 18, 6, 0, Math.PI * 2, 0, 0.8), '#dfe6f2', 0, -1.05, 0, { rx: 0 });
          metal(g, cyl(0.04, 0.04, 1.1, 6), P.metalD, 0, 0.55, 0);
          lit(g, ico(0.1, 0), hex, 3, 0, 1.12, 0);
        }, x, 1.9, z);
        dish.rotation.order = 'YXZ';
        animators.push(t => { dish.rotation.set(-0.75 + Math.sin(t * 0.21 + k) * 0.15, Math.sin(t * 0.17 + k * 2) * 1.2 + faceCentre(x, z), 0); });
        ends.push([x, 1.7, z]);
      });
      // Relay masts with spinning signal rings.
      PROP_SLOTS.slice(2).forEach(([x, z], k) => {
        matte(isle, cyl(0.55, 0.7, 0.4, 8), P.stone, x, 0.2, z, { collide: true });
        metal(isle, cyl(0.09, 0.15, 4.2, 6), P.metal, x, 2.4, z, { collide: true });
        lit(isle, ico(0.16, 1), hex, 3, x, 4.6, z);
        const ring = assembly(isle, g => { lit(g, torus(0.55, 0.035, 4, 28), hex, 2.4, 0, 0, 0, { rx: Math.PI / 2 }); lit(g, torus(0.85, 0.03, 4, 28), hex, 1.8, 0, 0.3, 0, { rx: Math.PI / 2 }); }, x, 3.6, z);
        animators.push(t => { ring.rotation.set(Math.sin(t + k) * 0.3, t * 1.2, Math.cos(t + k) * 0.3); });
        ends.push([x, 4.4, z]);
      });
      // Cables from the mast to each relay, with data packets riding them.
      const top = new THREE.Vector3(lx, tipY - 0.8, lz);
      const curves = ends.map(e => {
        const b = new THREE.Vector3(...e);
        const mid = top.clone().lerp(b, 0.5);
        mid.y -= 1.4;
        const c = new THREE.CatmullRomCurve3([top.clone(), mid, b]);
        matte(isle, new THREE.TubeGeometry(c, 24, 0.045, 5), P.cable);
        return c;
      });
      const per = 3;
      const packets = new THREE.InstancedMesh(box(0.2, 0.2, 0.2), basic(hex, 3), curves.length * per);
      packets.frustumCulled = false;
      isle.add(packets);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
      animators.push(t => {
        curves.forEach((c, ci) => {
          for (let j = 0; j < per; j++) {
            let f = (t * 0.22 + j / per + ci * 0.13) % 1;
            if (ci % 2) { f = 1 - f; }
            c.getPointAt(f, p);
            q.setFromAxisAngle(_up, t * 3 + j);
            packets.setMatrixAt(ci * per + j, m.compose(p, q, s));
          }
        });
        packets.instanceMatrix.needsUpdate = true;
      });
    },

    SENSITIVE_DATA({ isle, hex }) {
      // A floating locked data cube: glowing core in a dark frame.
      const dataCube = (g, size) => {
        lit(g, box(size * 0.7, size * 0.7, size * 0.7), hex, 2.6);
        const e = size / 2, b = size * 0.12;
        for (const [ax, ay, az] of [[1, 1, 0], [1, -1, 0], [-1, 1, 0], [-1, -1, 0]]) {
          metal(g, box(b, b, size + b), P.slateD, ax * e, ay * e, az);
          metal(g, box(size + b, b, b), P.slateD, 0, ax * e, ay * e);
          metal(g, box(b, size + b, b), P.slateD, ax * e, 0, ay * e);
        }
      };
      // Landmark: a giant safe, dial turning, with a data cube hovering above.
      const [lx, lz] = LANDMARK;
      const L = new THREE.Group();
      L.position.set(lx, 0, lz);
      L.rotation.y = Math.PI;
      isle.add(L);
      matte(L, box(4.0, 0.4, 2.8), P.stone, 0, 0.2, 0, { collide: true });
      metal(L, box(3.4, 3.0, 2.2), '#6e5d86', 0, 1.9, 0, { collide: true });
      metal(L, box(3.6, 0.2, 2.4), '#4a3e5e', 0, 3.45, 0);
      metal(L, box(2.7, 2.4, 0.14), '#85739f', 0, 1.9, 1.15);
      for (const y of [1.2, 2.6]) { metal(L, cyl(0.12, 0.12, 0.5, 8), P.metal, -1.38, y, 1.15); }
      for (let k = 0; k < 3; k++) { metal(L, box(0.9, 0.1, 0.1), P.metal, -0.55, 1.9, 1.32, { rz: k * Math.PI / 3 }); }
      lit(L, torus(0.5, 0.05, 4, 32), hex, 2.6, 0.55, 2.1, 1.25);
      const dial = assembly(L, g => {
        metal(g, cyl(0.42, 0.42, 0.18, 24), P.metal, 0, 0, 0, { rx: Math.PI / 2 });
        for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; metal(g, box(0.04, 0.12, 0.04), P.slateD, Math.cos(a) * 0.33, Math.sin(a) * 0.33, 0.1); }
        lit(g, box(0.06, 0.2, 0.04), hex, 3, 0, 0.26, 0.1);
      }, 0.55, 2.1, 1.3);
      const big = assembly(L, g => dataCube(g, 1.0), 0, 4.7, 0);
      animators.push(t => {
        dial.rotation.z = Math.sin(t * 0.6) * 2.2;
        big.rotation.set(t * 0.4, t * 0.55, 0);
        big.position.y = 4.7 + Math.sin(t * 1.1) * 0.2;
      });
      // Filing towers.
      PROP_SLOTS.slice(0, 2).forEach(([x, z]) => {
        const g = new THREE.Group();
        g.position.set(x, 0, z);
        g.rotation.y = faceCentre(x, z);
        isle.add(g);
        metal(g, box(1.4, 3.6, 1.15), '#5f5276', 0, 1.8, 0, { collide: true });
        metal(g, box(1.55, 0.18, 1.3), '#433957', 0, 3.65, 0);
        for (let k = 0; k < 5; k++) {
          metal(g, box(1.18, 0.56, 0.08), '#8d7ba8', 0, 0.45 + k * 0.66, 0.6);
          lit(g, box(0.3, 0.06, 0.06), hex, 2.4, 0, 0.6 + k * 0.66, 0.66);
        }
        lit(g, box(0.9, 0.05, 0.05), hex, 2, 0, 3.78, 0.5);
      });
      // Stacked strongboxes with small data cubes bobbing over them.
      PROP_SLOTS.slice(2).forEach(([x, z], k) => {
        const g = new THREE.Group();
        g.position.set(x, 0, z);
        g.rotation.y = faceCentre(x, z);
        isle.add(g);
        [[0, 0.5, 0, 1.3, 0], [0.1, 1.45, 0.05, 1.0, 0.35], [-0.05, 2.25, 0, 0.75, -0.25]].forEach(([sx, sy, sz, w, r]) => {
          metal(g, box(w, w * 0.75, w * 0.9), '#73628f', sx, sy, sz, { ry: r, collide: sy < 1 });
          metal(g, cyl(w * 0.16, w * 0.16, 0.08, 12), P.metal, sx + Math.sin(r) * w * 0.45, sy, sz + Math.cos(r) * w * 0.45, { rx: Math.PI / 2, ry: r });
          lit(g, box(w * 0.5, 0.04, 0.04), hex, 2, sx + Math.sin(r) * w * 0.46, sy - w * 0.25, sz + Math.cos(r) * w * 0.46, { ry: r });
        });
        const c = assembly(g, s => dataCube(s, 0.55), 0, 3.4, 0);
        animators.push(t => { c.rotation.set(t * 0.8 + k, t * 0.6, 0); c.position.y = 3.4 + Math.sin(t * 1.6 + k * 2) * 0.18; });
      });
    },

    ACCESS_CONTROL({ isle, hex, color, dark }) {
      const banner = new THREE.MeshStandardMaterial().copy(bannerMat);
      banner.map = bannerTexture(hex);
      banner.onBeforeCompile = bannerMat.onBeforeCompile;
      banner.customProgramCacheKey = () => 'banner';
      const bannerGeo = new THREE.PlaneGeometry(0.9, 1.8, 1, 10);
      const addBanner = (parent, x, y, z, ry = 0) => {
        const b = new THREE.Mesh(bannerGeo, banner);
        b.position.set(x, y, z);
        b.rotation.y = ry;
        b.castShadow = true;
        parent.add(b);
      };
      // Landmark: gatehouse with a rising and falling portcullis.
      const [lx, lz] = LANDMARK;
      const L = new THREE.Group();
      L.position.set(lx, 0, lz);
      L.rotation.y = Math.PI;
      isle.add(L);
      for (const x of [-2.3, 2.3]) {
        matte(L, box(1.7, 5.4, 1.7), P.stoneL, x, 2.7, 0, { collide: true });
        for (const [cx, cz] of [[-0.6, -0.6], [0.6, -0.6], [0.6, 0.6], [-0.6, 0.6]]) { matte(L, box(0.42, 0.45, 0.42), P.stoneL, x + cx, 5.62, cz); }
        matte(L, cone(1.15, 1.5, 4), dark, x, 6.6, 0, { ry: Math.PI / 4 });
        lit(L, box(0.2, 0.62, 0.05), hex, 2.6, x, 3.6, 0.86);
        lit(L, ico(0.13, 0), hex, 3, x, 7.45, 0);
        addBanner(L, x, 2.2, 0.9);
      }
      matte(L, box(2.95, 1.3, 1.3), P.stone, 0, 4.75, 0, { collide: true });
      matte(L, torus(1.47, 0.22, 6, 14, Math.PI), P.stoneD, 0, 3.75, 0.55);
      for (let k = -2; k <= 2; k++) { matte(L, box(0.4, 0.4, 0.4), P.stoneL, k * 0.62, 5.6, 0); }
      lit(L, new THREE.OctahedronGeometry(0.3), hex, 2.6, 0, 4.75, 0.68, { s: [1, 1.3, 0.4] });
      const gate = assembly(L, g => {
        for (let k = -3; k <= 3; k++) {
          metal(g, box(0.08, 3.6, 0.08), P.metalD, k * 0.38, 0, 0);
          metal(g, cone(0.07, 0.22, 4), P.metalD, k * 0.38, -1.9, 0, { rx: Math.PI });
        }
        for (const y of [-1.1, 0, 1.1]) { metal(g, box(2.7, 0.08, 0.1), P.metalD, 0, y, 0); }
      }, 0, 2.1, 0.1);
      animators.push(t => { gate.position.y = 2.1 + (0.5 + 0.5 * Math.sin(t * 0.35)) * 1.6; });
      // Sentry towers with sweeping searchlights.
      PROP_SLOTS.slice(0, 2).forEach(([x, z], k) => {
        matte(isle, cyl(0.85, 1.05, 4.2, 8), P.stoneL, x, 2.1, z, { collide: true });
        matte(isle, cyl(1.15, 1.15, 0.3, 8), P.stone, x, 4.35, z);
        for (let j = 0; j < 8; j++) { const a = j / 8 * Math.PI * 2; matte(isle, box(0.3, 0.35, 0.3), P.stone, x + Math.cos(a) * 1.0, 4.67, z + Math.sin(a) * 1.0, { ry: -a }); }
        lit(isle, cyl(0.88, 0.88, 0.16, 8, true), hex, 2.2, x, 3.2, z);
        for (let j = 0; j < 4; j++) { const a = j / 4 * Math.PI * 2 + 0.4; metal(isle, cyl(0.05, 0.05, 0.9, 4), P.metalD, x + Math.cos(a) * 0.8, 5.1, z + Math.sin(a) * 0.8); }
        matte(isle, cone(1.3, 1.2, 8), dark, x, 6.1, z);
        lit(isle, ico(0.12, 0), hex, 3, x, 6.8, z);
        const pivot = new THREE.Group();
        pivot.position.set(x, 4.9, z);
        isle.add(pivot);
        const beamCone = new THREE.Mesh(new THREE.ConeGeometry(1.2, 6, 20, 1, true), new THREE.MeshBasicMaterial({ color, map: beam, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
        beamCone.position.set(0, -2.6, 1.6);
        beamCone.rotation.x = -0.55;
        pivot.add(beamCone);
        animators.push(t => { pivot.rotation.y = t * 0.5 + k * Math.PI; });
      });
      // Banner poles with shields on stands.
      PROP_SLOTS.slice(2).forEach(([x, z]) => {
        const g = new THREE.Group();
        g.position.set(x, 0, z);
        g.rotation.y = faceCentre(x, z);
        isle.add(g);
        matte(g, cyl(0.4, 0.5, 0.3, 8), P.stone, 0.7, 0.15, 0, { collide: true });
        metal(g, cyl(0.05, 0.06, 4, 6), P.metalD, 0.7, 2.0, 0);
        metal(g, box(1.1, 0.06, 0.06), P.metalD, 0.7, 3.9, 0, { ry: Math.PI / 2 });
        lit(g, ico(0.1, 0), hex, 3, 0.7, 4.05, 0);
        addBanner(g, 0.7, 2.95, 0, Math.PI / 2);
        matte(g, box(0.9, 0.5, 0.7), P.stone, -0.7, 0.25, 0, { collide: true });
        metal(g, cyl(0.62, 0.62, 0.12, 20), color.getStyle(), -0.7, 1.1, 0.1, { rx: Math.PI / 2 - 0.25 });
        metal(g, cyl(0.2, 0.2, 0.16, 12), P.gold, -0.7, 1.1, 0.16, { rx: Math.PI / 2 - 0.25 });
        metal(g, box(0.06, 0.6, 0.06), P.metalD, -0.7, 0.7, -0.05);
      });
    },

    WEBVIEW({ isle, hex, color }) {
      // Landmark: a glass greenhouse dome with a small garden inside.
      const [lx, lz] = LANDMARK;
      matte(isle, cyl(3.0, 3.2, 0.5, 18), P.stoneL, lx, 0.25, lz, { collide: true });
      ghost(isle, cyl(2.9, 2.9, 3, 12), lx, 1.5, lz);
      glass(isle, new THREE.SphereGeometry(2.85, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), '#d9c8ff', lx, 0.5, lz);
      for (let k = 0; k < 4; k++) { metal(isle, torus(2.87, 0.05, 4, 32, Math.PI), P.metal, lx, 0.5, lz, { ry: k * Math.PI / 4 }); }
      metal(isle, torus(2.4, 0.04, 4, 40), P.metal, lx, 2.1, lz, { rx: Math.PI / 2 });
      lit(isle, ico(0.22, 1), hex, 3, lx, 3.5, lz);
      for (const [px, pz, h] of [[-1.1, 0.3, 1.8], [0.9, -0.6, 1.4], [0.6, 1.1, 1.2]]) {
        matte(isle, cone(0.45, h, 7), P.leafL, lx + px, 0.5 + h / 2 + 0.2, lz + pz);
        matte(isle, cyl(0.06, 0.08, 0.3, 5), P.wood, lx + px, 0.65, lz + pz);
      }
      for (let k = 0; k < 7; k++) { lit(isle, ico(0.07, 0), k % 2 ? hex : '#ffe9a8', 2.6, lx - 1.6 + k * 0.5, 0.75 + (k % 3) * 0.1, lz - 1 + (k % 2) * 1.5); }
      // Floating browser windows.
      PROP_SLOTS.slice(0, 2).forEach(([x, z], k) => {
        matte(isle, cyl(0.5, 0.7, 0.5, 8), P.stoneL, x, 0.25, z, { collide: true });
        lit(isle, cyl(0.3, 0.3, 0.06, 16), hex, 2.4, x, 0.53, z);
        const pane = assembly(isle, g => {
          matte(g, box(2.0, 1.4, 0.06), '#211b3a', 0, 0, 0);
          lit(g, box(2.0, 0.22, 0.08), hex, 1.4, 0, 0.6, 0);
          ['#ff6b6b', '#ffd166', '#5be08d'].forEach((c, j) => lit(g, cyl(0.05, 0.05, 0.1, 8), c, 2.2, -0.85 + j * 0.15, 0.6, 0.05, { rx: Math.PI / 2 }));
          [[1.4, 0.25], [1.0, 0.0], [1.6, -0.25], [0.7, -0.5]].forEach(([w, y]) => lit(g, box(w, 0.08, 0.08), hex, 0.9, -0.9 + w / 2 + 0.05, y, 0.02));
          lit(g, box(0.4, 0.4, 0.08), '#5be08d', 1.2, 0.7, -0.35, 0.02);
        }, x, 2.4, z);
        animators.push(t => { pane.rotation.y = faceCentre(x, z) + Math.sin(t * 0.5 + k) * 0.5; pane.position.y = 2.4 + Math.sin(t * 1.1 + k) * 0.15; });
      });
      // Glass crystal pillars, one crowned with a wireframe globe.
      PROP_SLOTS.slice(2).forEach(([x, z], k) => {
        matte(isle, cyl(0.8, 0.95, 0.35, 6), P.stoneL, x, 0.18, z, { collide: true });
        [[0, 0, 2.6], [0.55, 0.25, 1.6], [-0.45, 0.35, 1.2]].forEach(([dx, dz, h]) => {
          glass(isle, cyl(0.32, 0.32, h, 6), '#e6dbff', x + dx, 0.35 + h / 2, z + dz);
          lit(isle, cyl(0.1, 0.1, h * 0.85, 6), hex, 2.2, x + dx, 0.35 + h / 2, z + dz);
          lit(isle, cone(0.32, 0.4, 6), hex, 1.6, x + dx, 0.35 + h + 0.2, z + dz);
        });
        ghost(isle, cyl(0.9, 0.9, 2.6, 6), x, 1.3, z);
        if (k === 0) {
          const globe = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(0.75, 1)), new THREE.LineBasicMaterial({ color: color.clone().multiplyScalar(2.2) }));
          globe.position.set(x, 4.1, z);
          isle.add(globe);
          animators.push(t => { globe.rotation.y = t * 0.4; globe.position.y = 4.1 + Math.sin(t) * 0.12; });
        }
      });
    }
  };

  TOPICS.forEach(buildSector);

  // ---------- clouds ----------
  {
    const rand = rng(21);
    const cloudRoot = new THREE.Group();
    const top = new THREE.Color('#a796d0'), bottom = new THREE.Color('#3c3270');
    for (let k = 0; k < 34; k++) {
      const a = rand() * Math.PI * 2, r = 30 + rand() * 80, y = -16 - rand() * 24;
      const puff = new THREE.Group();
      puff.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      puff.scale.setScalar(1.4 + rand() * 2.2);
      cloudRoot.add(puff);
      const n = 4 + Math.floor(rand() * 4);
      for (let j = 0; j < n; j++) {
        const g = ico(0.9 + rand() * 0.9, 1);
        const p = g.attributes.position, col = [];
        for (let v = 0; v < p.count; v++) { const c = bottom.clone().lerp(top, THREE.MathUtils.clamp(p.getY(v) / 1.6 + 0.5, 0, 1)); col.push(c.r, c.g, c.b); }
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        matte(puff, g, '#fff', (j - n / 2) * 1.1 + rand() * 0.6, rand() * 0.6, (rand() - 0.5) * 1.4, { s: [1, 0.72, 1] });
      }
    }
    world.add(cloudRoot);
  }
  // ---------- bake + collision ----------
  const statics = new THREE.Group();
  const collisionGeo = bake(world, world);
  statics.add(new THREE.Mesh(collisionGeo));
  const octree = new Octree();
  octree.fromGraphNode(statics);
  {
    const ff = new THREE.Points(pointsGeometry(fireflies), sparkleMaterial('FIREFLY', timeU, 0.2));
    ff.frustumCulled = false;
    scene.add(ff);
  }

  // ---------- breach nodes ----------
  const clusterGeo = (() => {
    const parts = [new THREE.OctahedronGeometry(0.5).scale(1, 2, 1)];
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      parts.push(new THREE.OctahedronGeometry(0.2 + (k % 2) * 0.07).scale(1, 1.9, 1).rotateZ(0.55).rotateY(a).translate(Math.cos(a) * 0.42, -0.6, -Math.sin(a) * 0.42));
    }
    return mergeGeometries(parts);
  })();
  const dashGeo = mergeGeometries(Array.from({ length: 12 }, (_, k) => new THREE.RingGeometry(1.2, 1.38, 4, 1, (k / 12) * Math.PI * 2, Math.PI / 9)));
  const cageGeo = (() => {
    const parts = [];
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; parts.push(new THREE.CylinderGeometry(0.035, 0.035, 2.3, 4).translate(Math.cos(a) * 0.78, 1.2, Math.sin(a) * 0.78)); }
    for (const y of [0.08, 2.35]) { parts.push(new THREE.TorusGeometry(0.78, 0.05, 4, 24).rotateX(Math.PI / 2).translate(0, y, 0)); }
    parts.push(new THREE.SphereGeometry(0.78, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2.4).translate(0, 2.35, 0));
    return mergeGeometries(parts.map(g => { g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; }));
  })();
  const cageMat = new THREE.MeshStandardMaterial({ color: '#9aa6c4', metalness: 0.8, roughness: 0.3, wireframe: false, side: THREE.DoubleSide });
  const fieldMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeU, uColor: { value: new THREE.Color('#7f9cff') } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec3 vN; varying vec3 vV; varying float vY; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vY = position.y; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform float uTime; uniform vec3 uColor; varying vec3 vN; varying vec3 vV; varying float vY; void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 2.5); float scan = 0.6 + 0.4 * sin(vY * 22.0 - uTime * 3.0); gl_FragColor = vec4(uColor * (f * 1.6 + 0.06) * scan, 1.0); }'
  });
  const fieldGeo = new THREE.SphereGeometry(1.2, 24, 16);
  const pillarGeo = new THREE.CylinderGeometry(0.5, 0.9, 26, 20, 1, true);
  const glyphs = { breach: glyphTexture('breach'), locked: glyphTexture('locked'), sealed: glyphTexture('sealed') };
  const moteGeo = pointsGeometry(Array.from({ length: 12 }, (_, k) => ({ p: [0.9 + (k % 3) * 0.25, 0.3 + (k / 12) * 2.2, 0], c: SEALED.clone().lerp(new THREE.Color('#fff'), 0.3).multiplyScalar(2.4).toArray(), phase: k / 12, size: 0.7 })));
  const moteMat = sparkleMaterial('ORBIT', timeU, 0.18);
  const hitGeo = new THREE.SphereGeometry(1.3, 8, 6);
  const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  const CRYSTAL_Y = 1.3;

  function makeNode(ch, topic, slot) {
    const s = sectors[topic];
    const [x, z] = SLOTS[slot];
    const g = new THREE.Group();
    g.position.set(x, 0.5, z);
    s.isle.add(g);
    const crystalMat = new THREE.MeshStandardMaterial({ color: '#3a0710', emissive: BREACH.clone(), emissiveIntensity: 1.6, flatShading: true, roughness: 0.25, metalness: 0.1 });
    const crystal = new THREE.Mesh(clusterGeo, crystalMat);
    crystal.position.y = CRYSTAL_Y;
    crystal.castShadow = true;
    g.add(crystal);
    const halo = new THREE.Sprite(additive(BREACH, 0.55));
    halo.scale.setScalar(3.2);
    halo.position.y = CRYSTAL_Y;
    g.add(halo);
    const ring = new THREE.Mesh(dashGeo, new THREE.MeshBasicMaterial({ color: BREACH.clone().multiplyScalar(2.2), transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    g.add(ring);
    const glyph = new THREE.Sprite(new THREE.SpriteMaterial({ map: glyphs.breach, transparent: true, depthWrite: false }));
    glyph.scale.setScalar(0.62);
    glyph.position.y = 3.0;
    g.add(glyph);
    const boltGeo = new THREE.BufferGeometry();
    boltGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 5 * 2 * 3), 3));
    const bolts = new THREE.LineSegments(boltGeo, new THREE.LineBasicMaterial({ color: new THREE.Color(3, 1.4, 1.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    bolts.position.y = CRYSTAL_Y;
    bolts.frustumCulled = false;
    g.add(bolts);
    const cage = new THREE.Mesh(cageGeo, cageMat);
    cage.castShadow = true;
    g.add(cage);
    const field = new THREE.Mesh(fieldGeo, fieldMat);
    field.position.y = CRYSTAL_Y;
    g.add(field);
    const pillar = new THREE.Mesh(pillarGeo, new THREE.MeshBasicMaterial({ color: SEALED, map: beam, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    pillar.position.y = 13;
    g.add(pillar);
    const motes = new THREE.Points(moteGeo, moteMat);
    motes.frustumCulled = false;
    g.add(motes);
    const hit = new THREE.Mesh(hitGeo, hitMat);
    hit.position.y = 1.3;
    hit.userData.id = ch.id;
    g.add(hit);
    hitTargets.push(hit);
    const el = document.createElement('div');
    el.className = 'node-label';
    const label = new CSS2DObject(el);
    label.position.y = 3.55;
    g.add(label);
    const node = { id: ch.id, topic, group: g, crystal, halo, ring, glyph, bolts, cage, field, pillar, motes, el, status: '', phase: Math.random() * 6, punch: 0, boltT: 0 };
    nodes.set(ch.id, node);
    return node;
  }

  function applyNodeStatus(node, ch) {
    const status = ch.completed ? 'sealed' : ch.locked ? 'locked' : 'breach';
    node.el.innerHTML = `<b>${escapeHtml(ch.id)}</b><span>${escapeHtml(ch.title)}</span>`;
    node.el.dataset.status = status;
    if (node.status === status) { return; }
    node.status = status;
    const c = status === 'sealed' ? SEALED : status === 'locked' ? LOCKED : BREACH;
    node.crystal.material.emissive.copy(c);
    node.crystal.material.color.set(status === 'sealed' ? '#06301e' : status === 'locked' ? '#2a3040' : '#3a0710');
    node.halo.material.color.copy(c);
    node.halo.material.opacity = status === 'locked' ? 0.1 : 0.55;
    node.glyph.material.map = glyphs[status];
    node.glyph.material.needsUpdate = true;
    node.ring.visible = status === 'breach';
    node.bolts.visible = status === 'breach' && !reducedMotion;
    node.cage.visible = node.field.visible = status === 'locked';
    node.pillar.visible = node.motes.visible = status === 'sealed';
  }

  function updateBolts(n) {
    const a = n.bolts.geometry.attributes.position;
    let i = 0;
    for (let b = 0; b < 3; b++) {
      const dir = new THREE.Vector3().randomDirection();
      const side = new THREE.Vector3().randomDirection().cross(dir).normalize();
      let prev = dir.clone().multiplyScalar(0.25);
      for (let k = 1; k <= 5; k++) {
        const next = dir.clone().multiplyScalar(0.25 + k * 0.2).addScaledVector(side, (Math.random() - 0.5) * 0.35);
        a.setXYZ(i++, prev.x, prev.y * 1.6, prev.z);
        a.setXYZ(i++, next.x, next.y * 1.6, next.z);
        prev = next;
      }
    }
    a.needsUpdate = true;
  }

  // ---------- player ----------
  const player = new THREE.Group();
  scene.add(player);
  // Procedural sentinel: shown until the robot loads, and kept if it cannot.
  const proc = new THREE.Group();
  player.add(proc);
  const shell = new THREE.MeshStandardMaterial({ color: '#e8ecf4', roughness: 0.45, metalness: 0.1 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.46, 6, 12), shell);
  body.position.y = 0.72;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 20, 14), shell);
  head.position.y = 1.36;
  const visor = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.24, 4, 8), basic('#5ce1ff', 3));
  visor.rotation.z = Math.PI / 2;
  visor.position.set(0, 0.02, 0.23);
  head.add(visor);
  const chest = new THREE.Mesh(ico(0.08, 0), basic('#ffb547', 3));
  chest.position.set(0, 0.12, 0.27);
  body.add(chest);
  const orbs = [-1, 1].map(() => { const o = new THREE.Mesh(ico(0.09, 1), basic('#ffb547', 2.5)); proc.add(o); return o; });
  proc.add(body, head);
  body.castShadow = head.castShadow = true;
  const hover = new THREE.Mesh(torus(0.42, 0.025, 4, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color('#5ce1ff').multiplyScalar(1.6), transparent: true, opacity: 0.7, depthWrite: false }));
  hover.rotation.x = Math.PI / 2;
  hover.position.y = 0.04;
  player.add(hover);

  let robot = null, robotSrc = null, cloneSkinned = null;
  import('./assets/robot.glb.js').then(mod => {
    const bin = Uint8Array.from(atob(mod.default), c => c.charCodeAt(0));
    new GLTFLoader().parse(bin.buffer, '', gltf => setupRobot(gltf), err => console.warn('[hub] robot model failed, keeping the procedural sentinel', err));
  }).catch(err => console.warn('[hub] robot model unavailable, keeping the procedural sentinel', err));

  function setupRobot(gltf) {
    const model = gltf.scene;
    const bounds = new THREE.Box3().setFromObject(model);
    model.scale.setScalar(1.5 / (bounds.max.y - bounds.min.y));
    model.traverse(o => {
      if (!o.isMesh) { return; }
      o.castShadow = true;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of ms) {
        if (m.name === 'Main') { m.color.set('#1fa2bd'); m.roughness = 0.45; m.metalness = 0.1; }
        else if (m.name === 'Grey') { m.color.set('#e6e9f2'); m.roughness = 0.5; }
        else if (m.name === 'Black') { m.color.set('#141826'); m.emissive = new THREE.Color('#2fd3ff'); m.emissiveIntensity = 0.35; }
      }
    });
    const mixer = new THREE.AnimationMixer(model);
    const actions = {};
    for (const clip of gltf.animations) { actions[clip.name] = mixer.clipAction(clip); }
    for (const name of ['Jump', 'Wave', 'ThumbsUp']) {
      if (actions[name]) { actions[name].setLoop(THREE.LoopOnce, 1); actions[name].clampWhenFinished = true; }
    }
    if (!actions.Idle || !actions.Walking) { console.warn('[hub] robot clips missing, keeping the procedural sentinel'); return; }
    // Other players (website multiplayer) get skinned clones of this model.
    robotSrc = { model, animations: gltf.animations };
    import('three/addons/utils/SkeletonUtils.js').then(m => { cloneSkinned = m.clone; }).catch(() => {});
    actions.Idle.play();
    robot = { model, mixer, actions, current: 'Idle', emote: null };
    mixer.addEventListener('finished', e => { if (robot.emote && e.action === actions[robot.emote]) { robot.emote = null; } });
    proc.visible = false;
    player.add(model);
  }
  function playRobot(name, fade = 0.25) {
    if (!robot || robot.current === name || !robot.actions[name]) { return; }
    const next = robot.actions[name];
    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(fade).play();
    robot.actions[robot.current].fadeOut(fade);
    robot.current = name;
  }

  // ---------- other players (website multiplayer) ----------
  const peers = new Map();
  const hueOf = name => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 360;
  function makePeer(name) {
    const group = new THREE.Group();
    const color = new THREE.Color().setHSL(hueOf(name) / 360, 0.6, 0.55);
    const stand = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.6, 4, 10), new THREE.MeshStandardMaterial({ color, roughness: 0.5 }));
    stand.position.y = 0.75;
    group.add(stand);
    const ring = new THREE.Mesh(torus(0.42, 0.025, 4, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.04;
    group.add(ring);
    const el = document.createElement('div');
    el.className = 'peer-label';
    el.style.setProperty('--pc', `#${color.getHexString()}`);
    el.textContent = name;
    const label = new CSS2DObject(el);
    label.position.y = 2.05;
    group.add(label);
    scene.add(group);
    return { name, group, stand, color, el, model: null, mixer: null, actions: {}, current: '', target: null, yaw: 0 };
  }
  function dressPeer(p) {
    const model = cloneSkinned(robotSrc.model);
    model.traverse(o => {
      if (!o.isMesh) { return; }
      o.material = Array.isArray(o.material) ? o.material.map(m => m.clone()) : o.material.clone();
      for (const m of [].concat(o.material)) { if (m.name === 'Main') { m.color.copy(p.color); } }
    });
    p.mixer = new THREE.AnimationMixer(model);
    for (const clip of robotSrc.animations) { p.actions[clip.name] = p.mixer.clipAction(clip); }
    p.group.remove(p.stand);
    p.group.add(model);
    p.model = model;
  }
  function setPeers(list) {
    const seen = new Set();
    for (const v of list) {
      seen.add(v.name);
      let p = peers.get(v.name);
      if (!p) { p = makePeer(v.name); peers.set(v.name, p); p.group.position.set(v.x, v.y, v.z); p.yaw = v.yaw; }
      p.target = v;
    }
    for (const [name, p] of peers) {
      if (seen.has(name)) { continue; }
      scene.remove(p.group);
      p.el.remove(); // CSS2DRenderer only drops labels of the removed object itself, not of its children
      p.group.traverse(o => { if (o.isMesh) { [].concat(o.material).forEach(m => m.dispose()); } });
      peers.delete(name);
    }
  }
  function updatePeers(dt) {
    const k = 1 - Math.exp(-dt * 8);
    for (const p of peers.values()) {
      if (!p.model && robotSrc && cloneSkinned) { dressPeer(p); }
      const t = p.target;
      if (!t) { continue; }
      // Positions arrive about once a second: glide toward them, snap after a respawn or long jump.
      if (p.group.position.distanceTo(tmp.set(t.x, t.y, t.z)) > 12) { p.group.position.copy(tmp); } else { p.group.position.lerp(tmp, k); }
      let d = t.yaw - p.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      p.yaw += d * k;
      p.group.rotation.y = p.yaw;
      if (p.mixer) {
        const want = p.actions[t.anim] ? t.anim : 'Idle';
        if (want !== p.current && p.actions[want]) {
          p.actions[want].reset().fadeIn(0.25).play();
          if (p.actions[p.current]) { p.actions[p.current].fadeOut(0.25); }
          p.current = want;
        }
        p.mixer.update(dt);
      }
    }
  }

  const collider = new Capsule(new THREE.Vector3(), new THREE.Vector3(), 0.35);
  const velocity = new THREE.Vector3();
  let onFloor = false, airT = 0, jumped = false;
  function respawn() {
    collider.start.set(SPAWN.x, SPAWN.y + 0.35, SPAWN.z);
    collider.end.set(SPAWN.x, SPAWN.y + 1.25, SPAWN.z);
    velocity.set(0, 0, 0);
  }
  respawn();

  // ---------- input & camera ----------
  const keys = new Set();
  let inputEnabled = false, mode = 'attract';
  const cam = { yaw: 0.9, pitch: 0.42, dist: 11, target: new THREE.Vector3(0, 1.3, -6.5), shake: 0 };
  const camRay = new THREE.Ray();
  const isTyping = e => /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(e.target.tagName) && e.target !== canvas;
  window.addEventListener('keydown', e => {
    if (!inputEnabled || isTyping(e) || e.ctrlKey || e.metaKey || e.altKey) { return; }
    const k = e.code;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight'].includes(k)) {
      keys.add(k);
      e.preventDefault();
    }
    if (k === 'KeyE' && nearId) { e.preventDefault(); onEngage(nearId); }
  });
  window.addEventListener('keyup', e => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  const pointer = { down: false, moved: 0, x: 0, y: 0 };
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function pick(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.intersectObjects(hitTargets, false)[0]?.object.userData.id;
  }
  canvas.addEventListener('pointerdown', e => {
    pointer.down = true; pointer.moved = 0; pointer.x = e.clientX; pointer.y = e.clientY;
    canvas.setPointerCapture(e.pointerId);
    canvas.focus({ preventScroll: true });
  });
  canvas.addEventListener('pointermove', e => {
    if (pointer.down && inputEnabled) {
      const dx = e.clientX - pointer.x, dy = e.clientY - pointer.y;
      pointer.moved += Math.abs(dx) + Math.abs(dy);
      cam.yaw -= dx * 0.0055;
      cam.pitch = THREE.MathUtils.clamp(cam.pitch + dy * 0.004, 0.08, 1.3);
      pointer.x = e.clientX; pointer.y = e.clientY;
    } else if (!pointer.down) {
      canvas.style.cursor = inputEnabled && pick(e) ? 'pointer' : inputEnabled ? 'grab' : 'default';
    }
  });
  canvas.addEventListener('pointerup', e => {
    pointer.down = false;
    if (inputEnabled && pointer.moved < 6) {
      const id = pick(e);
      if (id) { onEngage(id); }
    }
  });
  canvas.addEventListener('wheel', e => {
    if (!inputEnabled) { return; }
    e.preventDefault();
    cam.dist = THREE.MathUtils.clamp(cam.dist + e.deltaY * 0.012, 4, 26);
  }, { passive: false });

  // ---------- effects ----------
  const bursts = [];
  function burst(pos, color) {
    const n = reducedMotion ? 0 : 120;
    if (n) {
      const p = new Float32Array(n * 3), v = [];
      for (let i = 0; i < n; i++) {
        p.set([pos.x, pos.y, pos.z], i * 3);
        v.push(new THREE.Vector3().randomDirection().multiplyScalar(3 + Math.random() * 5).add(new THREE.Vector3(0, 4, 0)));
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.4, map: glow, color: color.clone().multiplyScalar(2.5), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      scene.add(pts);
      bursts.push({ pts, v, age: 0 });
    }
    for (const [delay, tilt] of [[0, 0], [0.12, 0.6]]) {
      const shock = new THREE.Mesh(torus(1, 0.07, 6, 64), new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(2.5), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      shock.position.copy(pos);
      shock.rotation.x = Math.PI / 2 + tilt;
      shock.visible = false;
      scene.add(shock);
      bursts.push({ shock, age: -delay });
    }
  }
  function updateBursts(dt) {
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i];
      b.age += dt;
      const life = 1.6;
      if (b.pts) {
        const a = b.pts.geometry.attributes.position;
        b.v.forEach((v, j) => { v.y -= 9 * dt; a.setXYZ(j, a.getX(j) + v.x * dt, a.getY(j) + v.y * dt, a.getZ(j) + v.z * dt); });
        a.needsUpdate = true;
        b.pts.material.opacity = 1 - b.age / life;
      } else if (b.age > 0) {
        b.shock.visible = true;
        b.shock.scale.setScalar(1 + b.age * 8);
        b.shock.material.opacity = Math.max(0, 1 - b.age / 0.9);
      }
      if (b.age > life) {
        const obj = b.pts || b.shock;
        scene.remove(obj);
        obj.geometry.dispose();
        obj.material.dispose();
        bursts.splice(i, 1);
      }
    }
  }

  // ---------- rendering pipeline ----------
  let composer = null, bloom = null;
  if (!reducedMotion) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.6, 0.45, 1.6);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
  }
  // Drop the expensive extras on slow machines: measured over the first seconds of rendering.
  const perf = { sum: 0, n: 0, done: false };
  function lowPower() {
    composer?.dispose();
    composer = null;
    renderer.shadowMap.enabled = false;
    sun.castShadow = false;
    scene.traverse(o => { if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; }); } });
    console.info('[hub] slow frames: bloom and shadows disabled');
  }

  // ---------- state ----------
  let skyTarget = SKIES[0];
  let levelLit = 0;
  function setState(state) {
    const byTopic = {};
    for (const ch of state.challenges) { (byTopic[ch.topic] ||= []).push(ch); }
    for (const topic of TOPICS) {
      const list = (byTopic[topic] || []).slice().sort((a, b) => a.difficulty - b.difficulty || a.id.localeCompare(b.id));
      list.slice(0, SLOTS.length).forEach((ch, slot) => {
        let node = nodes.get(ch.id);
        if (!node || nodeSlots.get(ch.id) !== `${topic}:${slot}`) { node = node || makeNode(ch, topic, slot); nodeSlots.set(ch.id, `${topic}:${slot}`); }
        applyNodeStatus(node, ch);
      });
      const s = sectors[topic];
      const tp = state.summary.topics.find(t => t.topic === topic);
      const done = tp ? tp.completed : list.filter(c => c.completed).length;
      const total = tp ? tp.total : list.length;
      s.progress = total ? done / total : 0;
      const litCount = Math.round(s.progress * 6);
      for (let k = 0; k < 12; k++) { s.lamps.setColorAt(k, s.color.clone().multiplyScalar(Math.floor(k / 2) < litCount ? 3.2 : 0.35)); }
      s.lamps.instanceColor.needsUpdate = true;
      s.pathGlow.material.color.copy(s.color).multiplyScalar(0.3 + s.progress * 2.4);
      s.gateGlow.material.color.copy(s.color).multiplyScalar(0.3 + s.progress * 2.8);
      s.gateVeil.material.opacity = 0.05 + s.progress * 0.22;
      s.light.intensity = 10 + s.progress * 30;
      s.crown.visible = total > 0 && done === total;
      s.sign.innerHTML = `<span>${escapeHtml(SECTORS[topic].name)}</span><b>${escapeHtml(SECTORS[topic].short)}</b><i>${done}/${total} sealed</i>`;
    }
    const level = Math.max(1, Math.min(5, state.summary.level.level));
    skyTarget = SKIES[level - 1];
    levelLit = level;
    coreRings.forEach((r, i) => { r.material.emissiveIntensity = i < level ? 2.6 : 0.15; });
  }

  // ---------- loop ----------
  const clock = new THREE.Clock();
  const tmp = new THREE.Vector3(), fwd = new THREE.Vector3(), right = new THREE.Vector3();
  const cTop = new THREE.Color(), cHor = new THREE.Color(), cGlow = new THREE.Color();
  let nearId = null, elapsed = 0, facing = 0, stride = 0, faceCamera = 0;

  function controls(dt) {
    if (!inputEnabled) { return; }
    const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const speed = dt * (onFloor ? (sprint ? 52 : 32) : 8);
    fwd.set(-Math.sin(cam.yaw), 0, -Math.cos(cam.yaw));
    right.set(Math.cos(cam.yaw), 0, -Math.sin(cam.yaw));
    if (keys.has('KeyW') || keys.has('ArrowUp')) { velocity.addScaledVector(fwd, speed); }
    if (keys.has('KeyS') || keys.has('ArrowDown')) { velocity.addScaledVector(fwd, -speed); }
    if (keys.has('KeyA') || keys.has('ArrowLeft')) { velocity.addScaledVector(right, -speed); }
    if (keys.has('KeyD') || keys.has('ArrowRight')) { velocity.addScaledVector(right, speed); }
    if (onFloor && keys.has('Space')) { velocity.y = 10; jumped = true; }
  }

  function physics(dt) {
    let damping = Math.exp(-4 * dt) - 1;
    if (!onFloor) { velocity.y -= GRAVITY * dt; damping *= 0.1; }
    velocity.addScaledVector(velocity, damping);
    collider.translate(tmp.copy(velocity).multiplyScalar(dt));
    const hit = octree.capsuleIntersect(collider);
    onFloor = false;
    if (hit) {
      onFloor = hit.normal.y > 0;
      if (!onFloor) { velocity.addScaledVector(hit.normal, -hit.normal.dot(velocity)); }
      if (hit.depth >= 1e-10) { collider.translate(hit.normal.multiplyScalar(hit.depth)); }
    }
  }

  function animateCharacter(dt, t, hs) {
    if (robot) {
      if (!onFloor) { airT += dt; } else { if (airT > 0.1) { jumped = false; } airT = 0; }
      let base = 'Idle';
      if (jumped || airT > 0.35) { base = 'Jump'; }
      else if (hs > 10) { base = 'Running'; }
      else if (hs > 0.8) { base = 'Walking'; }
      if (robot.emote && base !== 'Idle') { robot.emote = null; }
      if (!robot.emote) { playRobot(base, base === 'Jump' ? 0.1 : 0.25); }
      robot.actions.Walking.timeScale = THREE.MathUtils.clamp(hs / 5.5, 0.6, 1.6);
      if (robot.actions.Running) { robot.actions.Running.timeScale = THREE.MathUtils.clamp(hs / 12, 0.8, 1.4); }
      robot.mixer.update(dt);
      return;
    }
    stride += dt * (onFloor ? hs * 1.6 : 0);
    const run = Math.min(1, hs / 8);
    const bob = reducedMotion ? 0 : Math.sin(t * 2.4) * 0.04 * (1 - run) + Math.abs(Math.sin(stride)) * 0.08 * run;
    body.position.y = 0.72 + bob;
    head.position.y = 1.36 + bob * 1.2;
    body.rotation.x = run * 0.22;
    orbs.forEach((o, i) => {
      const side = i ? 1 : -1;
      o.position.set(side * (0.48 + 0.05 * Math.sin(t * 3 + i)), 1.0 + Math.sin(t * 2 + i * 2) * 0.1, -run * 0.25 + Math.sin(stride + i * Math.PI) * 0.15 * run);
    });
  }

  function tick() {
    requestAnimationFrame(tick);
    if (document.hidden || mode === 'off') { clock.getDelta(); return; }
    const raw = clock.getDelta();
    const dt = Math.min(raw, 0.05);
    elapsed += dt;
    const t = reducedMotion ? elapsed * 0.25 : elapsed;
    timeU.value = t;
    if (!perf.done && elapsed > 0.6) {
      perf.sum += raw; perf.n++;
      if (elapsed > 2.6) { perf.done = true; if (perf.sum / perf.n > 0.028 && (composer || renderer.shadowMap.enabled)) { lowPower(); } }
    }

    for (let i = 0; i < STEPS; i++) { controls(dt / STEPS); physics(dt / STEPS); }
    if (collider.start.y < -30) { respawn(); onFall?.(); }

    // Character: feet sit at the bottom of the capsule; turn smoothly toward the direction of travel.
    player.position.set(collider.start.x, collider.start.y - 0.35, collider.start.z);
    const hs = Math.hypot(velocity.x, velocity.z);
    faceCamera = Math.max(0, faceCamera - dt);
    const want = faceCamera > 0 ? cam.yaw : hs > 0.3 ? Math.atan2(velocity.x, velocity.z) : null;
    if (want !== null) {
      let d = want - facing;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      facing += d * Math.min(1, dt * (faceCamera > 0 ? 6 : 10));
    }
    player.rotation.y = facing;
    animateCharacter(dt, t, hs);
    hover.scale.setScalar(1 + 0.08 * Math.sin(t * 4));
    hover.material.opacity = onFloor ? 0.6 : 0.25;

    // Camera: lagged third-person follow in play mode, a slow cinematic flyover on the login screen.
    if (mode === 'attract') {
      const a = t * 0.03 + 0.6;
      const r = 44 + Math.sin(a * 1.7) * 12;
      camera.position.set(Math.sin(a) * r, 13 + Math.sin(a * 1.3) * 6, Math.cos(a) * r);
      camera.lookAt(Math.sin(a + 0.9) * 8, 1.5 + Math.sin(a * 0.8) * 1.5, Math.cos(a + 0.9) * 8);
      sun.target.position.set(0, 0, 0);
      sun.position.copy(SUN_DIR).multiplyScalar(60);
    } else {
      cam.target.lerp(tmp.set(player.position.x, player.position.y + 1.3, player.position.z), reducedMotion ? 1 : 1 - Math.exp(-dt * 7));
      const cp = Math.cos(cam.pitch);
      camRay.set(cam.target, tmp.set(Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp));
      // Keep the camera in front of walls and gates between it and the player.
      const block = octree.rayIntersect(camRay);
      const dist = block && block.distance < cam.dist ? Math.max(1.5, block.distance - 0.4) : cam.dist;
      tmp.multiplyScalar(dist).add(cam.target);
      camera.position.lerp(tmp, reducedMotion ? 1 : 1 - Math.exp(-dt * 6));
      camera.lookAt(cam.target);
      if (cam.shake > 0) {
        cam.shake = Math.max(0, cam.shake - dt * 1.4);
        const k = cam.shake * cam.shake * 0.35;
        camera.position.x += (Math.random() - 0.5) * k;
        camera.position.y += (Math.random() - 0.5) * k;
      }
      sun.target.position.copy(player.position);
      sun.position.copy(player.position).addScaledVector(SUN_DIR, 40);
    }
    // The floating Core would fill the screen when the camera passes through it.
    core.visible = camera.position.distanceTo(tmp.set(0, 4.4, 0)) > 4.2;

    // Sky drifts toward the current level's palette.
    const k = 1 - Math.exp(-dt * 1.5);
    skyU.top.value.lerp(cTop.set(skyTarget[0]), k);
    skyU.horizon.value.lerp(cHor.set(skyTarget[1]), k);
    skyU.glowC.value.lerp(cGlow.set(skyTarget[2]), k);
    skyU.aurora.value = 1 - (levelLit - 1) * 0.2;
    scene.fog.color.copy(skyU.horizon.value).multiplyScalar(0.75);
    stars.material.uniforms.uOpacity.value = 1 - (levelLit - 1) * 0.18;

    updatePeers(dt);

    // Nodes.
    let best = null, bestD = NEAR;
    for (const n of nodes.values()) {
      const breach = n.status === 'breach';
      const pulse = breach ? 1.6 + Math.sin(t * 3.2 + n.phase) * 0.9 : n.status === 'sealed' ? 1.5 : 0.3;
      n.crystal.material.emissiveIntensity = pulse;
      n.crystal.rotation.y = t * (breach ? 1.1 : 0.35) + n.phase;
      n.crystal.position.y = CRYSTAL_Y + Math.sin(t * 1.5 + n.phase) * (n.status === 'locked' ? 0.03 : 0.12);
      n.punch = Math.max(0, n.punch - dt * 1.5);
      const sc = 1 + Math.sin(n.punch * Math.PI) * 0.6;
      n.crystal.scale.setScalar(sc);
      n.halo.scale.setScalar((breach ? 3 + Math.sin(t * 3.2 + n.phase) * 0.5 : 2.6) * sc);
      n.glyph.position.y = 3.0 + Math.sin(t * 2 + n.phase) * 0.08;
      if (breach) {
        n.ring.rotation.z = t * 0.6;
        n.ring.material.opacity = 0.55 + 0.35 * Math.sin(t * 4 + n.phase);
        if (n.bolts.visible) {
          n.boltT -= dt;
          if (n.boltT <= 0) { updateBolts(n); n.boltT = 0.05 + Math.random() * 0.1; n.bolts.material.opacity = Math.random() > 0.35 ? 1 : 0; }
        }
      }
      if (n.pillar.visible) { n.pillar.material.opacity = 0.35 + 0.12 * Math.sin(t * 2 + n.phase); }
      n.group.getWorldPosition(tmp);
      const d = Math.hypot(tmp.x - player.position.x, tmp.z - player.position.z);
      if (mode === 'play' && d < bestD && Math.abs(tmp.y - player.position.y) < 2.5) { best = n; bestD = d; }
    }
    const id = best ? best.id : null;
    if (id !== nearId) {
      if (nearId) { nodes.get(nearId)?.el.classList.remove('near'); }
      if (id) { best.el.classList.add('near'); }
      nearId = id;
      onNear?.(id);
    }
    for (const s of Object.values(sectors)) { if (s.crown.visible) { s.crown.rotation.z = t * 0.6; s.crown.position.y = 9.5 + Math.sin(t) * 0.3; } }
    for (const a of animators) { a(t); }
    updateBursts(dt);

    if (composer) { composer.render(dt); } else { renderer.render(scene, camera); }
    css.render(scene, camera);
  }

  function resize() {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    composer?.setSize(w, h);
    css.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);
  shadowFrame(45);
  resize();
  requestAnimationFrame(tick);

  const api = {
    setState,
    setMode(m) {
      mode = m;
      inputEnabled = m === 'play';
      keys.clear();
      labels.classList.toggle('hidden', m === 'attract');
      shadowFrame(m === 'play' ? 18 : 45);
      if (m === 'play') { cam.target.set(player.position.x, player.position.y + 1.3, player.position.z); }
    },
    setPeers,
    /** Where this player's robot stands, for multiplayer; null outside play mode. */
    getPose() {
      if (mode !== 'play') { return null; }
      const anim = robot ? (robot.emote || robot.current) : 'Idle';
      return { x: player.position.x, y: player.position.y, z: player.position.z, yaw: facing, anim };
    },
    setInputEnabled(on) { inputEnabled = on && mode === 'play'; if (!on) { keys.clear(); } },
    celebrate(id) {
      const n = nodes.get(id);
      if (!n) { return; }
      n.punch = 1;
      burst(n.group.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, CRYSTAL_Y, 0)), SEALED);
      if (!reducedMotion) { cam.shake = 1; }
      if (robot) {
        const s = sectors[n.topic];
        const emote = s.progress >= 1 && robot.actions.ThumbsUp ? 'ThumbsUp' : 'Wave';
        robot.emote = emote;
        playRobot(emote, 0.2);
        faceCamera = 1.2;
      }
    },
    /** Screen position (CSS px) of a node, for floating feedback text. */
    screenPoint(id) {
      const n = nodes.get(id);
      if (!n) { return null; }
      const p = n.group.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 2.4, 0)).project(camera);
      if (p.z > 1) { return null; }
      const r = canvas.getBoundingClientRect();
      return { x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height };
    },
    respawn
  };
  return api;
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
