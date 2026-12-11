// The passport in WebGL. The page lays itself out in HTML and marks where the passport should
// sit with an "anchor" element; every frame the scene finds that box on screen and springs the
// book into it. So moving the passport from the cover to the corner of a question, or to the
// middle to be stamped, is just a matter of moving the anchor.

import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { QUESTIONS } from "./questions";
import {
  COVER_ASPECT,
  COVER_COLOR,
  drawCloth,
  drawCover,
  drawPageEdges,
  drawStamp,
  drawVisaPage,
  EMBLEM_UV,
  loadFonts,
  PAGE_ASPECT,
  PAPER,
  stampDate,
} from "./textures";

// ── The book's shape, in its own units ──────────────────────────────────────────────────────

const W = 0.88;
const H = W / PAGE_ASPECT;
const CORNER = 0.045;
const COVER_T = 0.014;
const PAGES_T = 0.038;
// The covers' edges are rounded over, so they catch the light.
const COVER_BEVEL = 0.0045;
const BOOK_T = COVER_T * 2 + PAGES_T;
const BACK_Z = -BOOK_T / 2;
const PAGES_Z = BACK_Z + COVER_T;
const PAGE_TOP = PAGES_Z + PAGES_T;
const HINGE_Z = PAGE_TOP + 0.001;
// The pages are the covers' size, so the open page reaches right to the edge with no rim of
// cover around it, and the closed book shows its page edges between the covers.
const PAGE_W = W;
const PAGE_H = H;
const PAGE_CORNER = CORNER;
const PAGE_X = 0;

// Fully open, the cover rests just short of flat, as a real one does.
const OPEN_ANGLE = Math.PI * 0.975;

// Where each question's stamp lands, on the left or right page, as fractions of that page, with
// a tilt. They take turns between the two pages.
const STAMP_SLOTS: Array<["left" | "right", number, number, number]> = [
  ["left", 0.34, 0.71, -0.13],
  ["right", 0.64, 0.7, 0.15],
  ["left", 0.62, 0.44, 0.08],
  ["right", 0.36, 0.42, -0.1],
  ["left", 0.4, 0.17, 0.05],
];
const STAMP_SIZE = 0.4;

// The camera sits straight in front of the page, close enough that the book's depth shows as it
// turns, but not so close that it distorts at the edges of the screen.
const FOV = 38;
const CAMERA_Z = 8.5;
const VISIBLE_H = 2 * CAMERA_Z * Math.tan(THREE.MathUtils.degToRad(FOV / 2));

// ── Springs ──────────────────────────────────────────────────────────────────────────────────

class Spring {
  value: number;
  target: number;
  velocity = 0;

  constructor(
    value: number,
    private stiffness: number,
    private damping: number,
  ) {
    this.value = value;
    this.target = value;
  }

  snap(value: number) {
    this.value = value;
    this.target = value;
    this.velocity = 0;
  }

  step(dt: number) {
    const force =
      (this.target - this.value) * this.stiffness -
      this.velocity * this.damping;
    this.velocity += force * dt;
    this.value += this.velocity * dt;
  }
}

// ── Geometry ─────────────────────────────────────────────────────────────────────────────────

// A slab with rounded corners, with its own material on the front, the back, and the edges.
// The front and back are mapped to the full texture; the back is mirrored so it reads the right
// way round when the slab is turned over.
function slab(
  w: number,
  h: number,
  radius: number,
  depth: number,
  materials: {
    front: THREE.Material;
    back: THREE.Material;
    edge: THREE.Material;
    /** The rounded edge around the back face, if it shouldn't match the rest of the edge. */
    backBevel?: THREE.Material;
  },
  bevel = 0,
) {
  // A bevel pushes the edges out and the faces apart, so start that much smaller.
  const iw = w - bevel * 2;
  const ih = h - bevel * 2;
  const r = radius - bevel;
  const x = -iw / 2;
  const y = -ih / 2;
  const shape = new THREE.Shape();
  shape.moveTo(x + r, y);
  shape.lineTo(x + iw - r, y);
  shape.absarc(x + iw - r, y + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(x + iw, y + ih - r);
  shape.absarc(x + iw - r, y + ih - r, r, 0, Math.PI / 2, false);
  shape.lineTo(x + r, y + ih);
  shape.absarc(x + r, y + ih - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(x, y + r);
  shape.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);

  const geometry = new THREE.ExtrudeGeometry(shape, {
    bevelEnabled: bevel > 0,
    bevelSegments: 4,
    bevelSize: bevel,
    bevelThickness: bevel,
    curveSegments: 10,
    depth: depth - bevel * 2,
  });
  geometry.translate(0, 0, bevel);
  // Extrusion puts both lids in one group, the back's triangles first. The bevel goes in with
  // the sides.
  const [lids, sides] = geometry.groups;
  const half = lids.count / 2;
  const position = geometry.getAttribute("position");
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < position.count; i += 1) {
    const px = position.getX(i);
    const py = position.getY(i);
    const u = (px - x) / iw;
    const v = (py - y) / ih;
    if (i < lids.start + half) uv.setXY(i, 1 - u, v);
    else if (i < lids.start + lids.count) uv.setXY(i, u, v);
    else uv.setXY(i, (px + py) * 6, position.getZ(i) / depth);
  }
  // Sort the edge's triangles so the bevel around the back face comes last, as its own group.
  const backBevel = bevel > 0 ? sortBackBevelLast(geometry, sides, bevel) : 0;
  geometry.clearGroups();
  geometry.addGroup(lids.start + half, half, 0);
  geometry.addGroup(lids.start, half, 1);
  geometry.addGroup(sides.start, sides.count - backBevel, 2);
  if (backBevel) {
    geometry.addGroup(sides.start + sides.count - backBevel, backBevel, 3);
  }

  const mesh = new THREE.Mesh(geometry, [
    materials.front,
    materials.back,
    materials.edge,
    materials.backBevel ?? materials.edge,
  ]);
  mesh.castShadow = true;
  return mesh;
}

// Reorders the edge's triangles (the geometry isn't indexed, so each run of three vertices is a
// triangle) so the ones in the bevel around the back face come last. Returns how many vertices
// those are.
function sortBackBevelLast(
  geometry: THREE.BufferGeometry,
  sides: { start: number; count: number },
  bevel: number,
) {
  const position = geometry.getAttribute("position");
  const rest: number[] = [];
  const back: number[] = [];
  for (let t = sides.start; t < sides.start + sides.count; t += 3) {
    const z =
      (position.getZ(t) + position.getZ(t + 1) + position.getZ(t + 2)) / 3;
    (z < bevel ? back : rest).push(t);
  }
  const order = [...rest, ...back];
  for (const name of ["position", "normal", "uv"]) {
    const attribute = geometry.getAttribute(name) as THREE.BufferAttribute;
    const size = attribute.itemSize;
    const array = attribute.array as Float32Array;
    const copy = array.slice(
      sides.start * size,
      (sides.start + sides.count) * size,
    );
    order.forEach((t, n) => {
      const from = (t - sides.start) * size;
      array.set(
        copy.subarray(from, from + size * 3),
        (sides.start + n * 3) * size,
      );
    });
    attribute.needsUpdate = true;
  }
  return back.length * 3;
}

// Ink that soaks in: the stamp's alpha, revealed from its middle outwards through some noise.
function inkMaterial(texture: THREE.Texture, ink: string) {
  const uniforms = {
    uReveal: { value: 0 },
    uSeed: { value: Math.random() * 40 },
  };
  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color(ink),
    depthWrite: false,
    map: texture,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -4,
    roughness: 0.9,
    transparent: true,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uReveal = uniforms.uReveal;
    shader.uniforms.uSeed = uniforms.uSeed;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uReveal;
uniform float uSeed;
float inkHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float inkNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(inkHash(i), inkHash(i + vec2(1.0, 0.0)), f.x),
    mix(inkHash(i + vec2(0.0, 1.0)), inkHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
{
  float spread = distance(vMapUv, vec2(0.5)) * 1.15;
  float grain = mix(inkNoise(vMapUv * 9.0 + uSeed), inkNoise(vMapUv * 43.0 - uSeed), 0.35);
  float edge = spread * 0.6 + grain * 0.4;
  float soaked = smoothstep(edge - 0.06, edge + 0.02, uReveal);
  diffuseColor.a *= mix(0.28, 1.0, soaked);
}`,
      );
  };
  material.customProgramCacheKey = () => "passport-ink";
  return { material, uniforms };
}

// Holographic foil. Where the cover's foil is, colour rings out from the emblem like a
// diffraction foil, and the rings slide as the passport turns, since their phase follows the
// surface's angle to the camera. A fine glitter on top: each grain flashes at its own angle.
function makeHolographic(material: THREE.MeshStandardMaterial) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
float holoHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 holoSpectrum(float t) { return 0.5 + 0.5 * cos(6.2831853 * (t + vec3(0.0, 0.33, 0.67))); }`,
      )
      .replace(
        "#include <opaque_fragment>",
        `{
  float foil = texture2D(roughnessMap, vRoughnessMapUv).r;
  if (foil > 0.004) {
    vec2 uv = vRoughnessMapUv;
    vec3 viewDir = normalize(vViewPosition);
    vec3 n = normalize(normal);
    float rings = length((uv - vec2(${EMBLEM_UV[0].toFixed(4)}, ${EMBLEM_UV[1].toFixed(4)})) * vec2(1.0, ${COVER_ASPECT.toFixed(4)}));
    float angle = dot(n.xy, vec2(2.8, 2.1)) + dot(viewDir.xy, vec2(1.6, 1.2));
    vec3 spectrum = holoSpectrum(rings * 3.6 + uv.y * 0.9 + angle * 1.2);
    float glint = smoothstep(0.9, 1.0, fract(holoHash(floor(uv * vec2(230.0, 327.0))) * 9.0 + angle * 1.7));
    float band = exp(-pow((uv.x + uv.y * 0.6 - 0.8 + angle * 0.45) * 3.2, 2.0));
    float facing = clamp(dot(n, viewDir), 0.0, 1.0);
    vec3 sheen = mix(vec3(0.9), spectrum, 0.86) * (0.5 + 0.55 * facing) + band * 0.55 + glint * 1.1;
    outgoingLight = mix(outgoingLight, outgoingLight * 0.3 + sheen * 0.85, foil);
  }
}
#include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => "passport-holo";
}

// A soft thump for the stamp, made on the spot so there's no file to load.
function thump(context: AudioContext | null) {
  if (!context) return;
  const now = context.currentTime;
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.32, now + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
  const body = context.createOscillator();
  body.type = "sine";
  body.frequency.setValueAtTime(140, now);
  body.frequency.exponentialRampToValueAtTime(48, now + 0.18);
  body.connect(gain).connect(context.destination);
  body.start(now);
  body.stop(now + 0.24);

  const samples = Math.floor(context.sampleRate * 0.05);
  const buffer = context.createBuffer(1, samples, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < samples; i += 1) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / samples) ** 3;
  }
  const noise = context.createBufferSource();
  noise.buffer = buffer;
  const filter = context.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 1800;
  const noiseGain = context.createGain();
  noiseGain.gain.value = 0.18;
  noise.connect(filter).connect(noiseGain).connect(context.destination);
  noise.start(now);
}

// ── The scene ────────────────────────────────────────────────────────────────────────────────

export type PassportScene = {
  /**
   * The element whose box the passport should fill. A box wider than it is tall frames both
   * pages of the open passport; otherwise it frames the book, or its right-hand page.
   */
  setAnchor(element: HTMLElement | null): void;
  setOpen(open: boolean): void;
  /** Lifts the passport a little towards you, for when the pointer is over it. */
  setHover(hovered: boolean): void;
  /** Flies in, opens, and slams down the stamp for one question. Resolves once it has landed. */
  awardStamp(index: number): Promise<void>;
  /** A little "no" shake. */
  shake(): void;
  clearStamps(): void;
  dispose(): void;
};

type LiveStamp = {
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  uniforms: ReturnType<typeof inkMaterial>["uniforms"];
  born: number;
  landed: boolean;
  /** Where it rests on its page, and which way is up off the page. */
  restZ: number;
  up: number;
};

export async function createPassportScene(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
): Promise<PassportScene | null> {
  const fonts = await loadFonts(canvas.parentElement ?? document.body);
  // React may have unmounted while the fonts loaded; don't start a renderer nobody will stop.
  if (signal.aborted) return null;
  const issued = stampDate();

  const renderer = new THREE.WebGLRenderer({
    alpha: true,
    antialias: true,
    canvas,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, 0.04).texture;
  scene.environmentIntensity = 0.32;
  room.dispose();
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 40);
  camera.position.set(0, 0, CAMERA_Z);

  const hemisphere = new THREE.HemisphereLight(0xfffaf0, 0xd8cfc0, 0.34);
  scene.add(hemisphere);
  const key = new THREE.DirectionalLight(0xfff6ea, 0.7);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = 18;
  key.shadow.blurSamples = 20;
  key.shadow.bias = -0.0004;
  scene.add(key, key.target);
  const keyOffset = new THREE.Vector3(-2.2, 3.2, 7);
  // A low light from the side, the way you'd hold a cover to the window to see its grain.
  const rake = new THREE.DirectionalLight(0xfff1e0, 0.5);
  rake.position.set(-5, 1.6, 1.3);
  scene.add(rake);
  // A lamp just above and to the left of the book, close enough that its light falls off across
  // the cover: brighter at the top left, dimmer towards the bottom right, as a real object is.
  const lamp = new THREE.PointLight(0xfff4e6, 0, 0, 2);
  const lampOffset = new THREE.Vector3(-0.55, 0.85, 1.05);
  scene.add(lamp);
  // A dim light from the right, almost side-on, for the edges of the pages: it barely reaches
  // the cover, which turns away from it, but lights the fore-edge that turns towards you.
  const edgeLight = new THREE.DirectionalLight(0xfff6ea, 0.7);
  edgeLight.position.set(6, 0.6, 0.6);
  scene.add(edgeLight);

  // An invisible wall behind the book that only shows the shadow, over the page's own background.
  const shadowCatcher = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 80),
    new THREE.ShadowMaterial({ color: 0x2b2216, opacity: 0.2 }),
  );
  shadowCatcher.receiveShadow = true;
  scene.add(shadowCatcher);

  // ── Materials ──

  const texture = (
    source: HTMLCanvasElement,
    color: boolean,
    repeat = false,
  ) => {
    const t = new THREE.CanvasTexture(source);
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = anisotropy;
    if (repeat) {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
    }
    return t;
  };

  const coverArt = drawCover(fonts);
  const coverSurface = texture(coverArt.surface, false);
  // A thin clear coat over the leather, so a soft highlight slides across it as it turns.
  const coverMaterial = new THREE.MeshPhysicalMaterial({
    clearcoat: 0.32,
    clearcoatRoughness: 0.42,
    bumpMap: texture(coverArt.bump, false),
    bumpScale: 1,
    map: texture(coverArt.color, true),
    metalness: 1,
    metalnessMap: coverSurface,
    roughness: 1,
    roughnessMap: coverSurface,
  });
  makeHolographic(coverMaterial);
  // The back repeats the grain tile at the same scale as the front's.
  const clothArt = drawCloth();
  const clothTexture = texture(clothArt.color, true, true);
  const clothBump = texture(clothArt.bump, false, true);
  for (const t of [clothTexture, clothBump]) t.repeat.set(2, 2 * (H / W));
  const clothMaterial = new THREE.MeshStandardMaterial({
    bumpMap: clothBump,
    bumpScale: 1,
    map: clothTexture,
    roughness: 0.82,
  });
  const edgeMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(COVER_COLOR).multiplyScalar(0.8),
    roughness: 0.75,
  });
  // The inside of the front cover is the left-hand page.
  const leftPageMaterial = new THREE.MeshStandardMaterial({
    map: texture(drawVisaPage(fonts, "02", 5), true),
    roughness: 0.92,
  });
  // The page is pasted right over the inside of the cover, edge to edge, so the rounded edge
  // around it is paper too, and no rim of cover shows round the open page.
  const paperEdgeMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(PAPER),
    roughness: 0.92,
  });
  const visaMaterial = new THREE.MeshStandardMaterial({
    map: texture(drawVisaPage(fonts, "03", 7), true),
    roughness: 0.92,
  });
  const pageEdgeMaterial = new THREE.MeshStandardMaterial({
    map: texture(drawPageEdges(), true, true),
    roughness: 0.95,
  });

  // ── The book ──

  const book = new THREE.Group();
  scene.add(book);

  const backCover = slab(
    W,
    H,
    CORNER,
    COVER_T,
    { back: clothMaterial, edge: edgeMaterial, front: clothMaterial },
    COVER_BEVEL,
  );
  backCover.position.z = BACK_Z;
  book.add(backCover);

  const pages = slab(PAGE_W, PAGE_H, PAGE_CORNER, PAGES_T, {
    back: visaMaterial,
    edge: pageEdgeMaterial,
    front: visaMaterial,
  });
  pages.position.set(PAGE_X, 0, PAGES_Z);
  book.add(pages);

  // The front cover turns on a hinge down the spine.
  const hinge = new THREE.Group();
  hinge.position.set(-W / 2, 0, HINGE_Z);
  book.add(hinge);
  const frontCover = slab(
    W,
    H,
    CORNER,
    COVER_T,
    {
      back: leftPageMaterial,
      backBevel: paperEdgeMaterial,
      edge: edgeMaterial,
      front: coverMaterial,
    },
    COVER_BEVEL,
  );
  frontCover.position.x = W / 2;
  hinge.add(frontCover);

  // ── Motion ──

  const pose = {
    x: new Spring(0, 110, 21),
    y: new Spring(0, 110, 21),
    scale: new Spring(1, 110, 21),
    rx: new Spring(0, 70, 13),
    ry: new Spring(0, 70, 13),
    open: new Spring(0, 52, 12.5),
    press: new Spring(0, 420, 16),
    hover: new Spring(0, 170, 19),
  };

  let anchor: HTMLElement | null = null;
  let hoverGrowth = 0.05;
  let placed = false;
  const pointer = { x: 0, y: 0, active: false };
  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  let shakeStart = -1;
  let audio: AudioContext | null = null;

  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
    pointer.y = (event.clientY / window.innerHeight) * 2 - 1;
    pointer.active = true;
  };
  const onPointerLeave = () => {
    pointer.active = false;
  };
  // Browsers only allow sound after a tap, so wake the audio on the first one.
  const onPointerDown = () => {
    if (audio) return;
    try {
      audio = new AudioContext();
    } catch {
      audio = null;
    }
  };
  window.addEventListener("pointermove", onPointerMove);
  document.documentElement.addEventListener("pointerleave", onPointerLeave);
  window.addEventListener("pointerdown", onPointerDown);

  const resize = () => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  resize();

  // Where the anchor wants the book, in world units.
  const readAnchor = () => {
    if (!anchor?.isConnected) return null;
    const rect = anchor.getBoundingClientRect();
    const viewW = canvas.clientWidth;
    const viewH = canvas.clientHeight;
    if (rect.width < 1 || rect.height < 1 || !viewH) return null;
    const perPixel = VISIBLE_H / viewH;
    // Both pages side by side are centred on the spine, half a page left of the book's middle.
    const spread = rect.width > rect.height;
    const scale = Math.min(
      (rect.width * perPixel) / (spread ? W * 2 : W),
      (rect.height * perPixel) / H,
    );
    return {
      scale,
      // A small passport needs to grow more before you notice it has.
      small: rect.height < 160,
      x:
        (rect.left + rect.width / 2 - viewW / 2) * perPixel +
        (spread ? (W / 2) * scale : 0),
      y: -(rect.top + rect.height / 2 - viewH / 2) * perPixel,
    };
  };

  // ── Stamps ──

  const stampTextures = new Map<number, THREE.CanvasTexture>();
  const stamps = new Map<number, LiveStamp>();
  const stampGeometry = new THREE.PlaneGeometry(STAMP_SIZE, STAMP_SIZE);

  const placeStamp = (index: number, now: number) => {
    const question = QUESTIONS[index];
    if (!question || stamps.has(index)) return;
    let map = stampTextures.get(index);
    if (!map) {
      map = texture(drawStamp(question, fonts, issued, 101 + index * 17), true);
      stampTextures.set(index, map);
    }
    const { material, uniforms } = inkMaterial(map, question.stamp.ink);
    const mesh = new THREE.Mesh(stampGeometry, material);
    const [page, u, v, tilt] = STAMP_SLOTS[index % STAMP_SLOTS.length];
    const turn = tilt + (Math.random() - 0.5) * 0.08;
    mesh.renderOrder = 2 + index;
    let up = 1;
    if (page === "right") {
      mesh.position.set(
        PAGE_X + (u - 0.5) * PAGE_W,
        (v - 0.5) * PAGE_H,
        PAGE_TOP + 0.0004,
      );
      mesh.rotation.z = turn;
      book.add(mesh);
    } else {
      // The left page is the inside of the front cover, which faces backwards in the cover's own
      // space (and is mirrored, so it reads the right way once the cover swings open).
      up = -1;
      mesh.position.set((0.5 - u) * W, (v - 0.5) * H, -0.0004);
      mesh.rotation.set(0, Math.PI, turn);
      frontCover.add(mesh);
    }
    stamps.set(index, {
      born: now,
      landed: false,
      material,
      mesh,
      restZ: mesh.position.z,
      uniforms,
      up,
    });
  };

  const FALL = 0.24;
  const SOAK = 0.42;

  const updateStamps = (now: number) => {
    for (const stamp of stamps.values()) {
      const t = now - stamp.born;
      const { mesh, material, uniforms } = stamp;
      if (t < FALL) {
        // Dropping in: big and faint, falling onto the page.
        const k = t / FALL;
        const eased = k * k * k;
        mesh.scale.setScalar(THREE.MathUtils.lerp(1.9, 1, eased));
        mesh.position.z = stamp.restZ + stamp.up * (1 - eased) * 0.32;
        material.opacity = 0.15 + 0.55 * k;
        uniforms.uReveal.value = 0;
      } else {
        if (!stamp.landed) {
          stamp.landed = true;
          mesh.position.z = stamp.restZ;
          pose.press.velocity += 5.5;
          pose.rx.velocity += (Math.random() - 0.5) * 0.6;
          thump(audio);
        }
        // Landed: a squash, then the ink soaks out from the middle.
        const after = t - FALL;
        mesh.scale.setScalar(
          1 + 0.04 * Math.exp(-after * 18) * Math.cos(after * 40),
        );
        material.opacity = 1;
        uniforms.uReveal.value = Math.min(1, 0.15 + (after / SOAK) * 0.95);
      }
    }
  };

  // ── Loop ──

  let frame = 0;
  let last = performance.now();
  const clock = { now: 0 };
  // Waits measured on the scene's own clock, so the steps of a sequence keep in time with the
  // animation even when frames drop.
  let timers: Array<{ at: number; resolve: () => void }> = [];
  const wait = (seconds: number) =>
    new Promise<void>((resolve) => {
      timers.push({ at: clock.now + seconds, resolve });
    });

  const tick = (time: number) => {
    frame = requestAnimationFrame(tick);
    const dt = THREE.MathUtils.clamp((time - last) / 1000, 0, 1 / 20);
    last = time;
    clock.now += dt;
    const now = clock.now;

    const target = readAnchor();
    if (target) {
      if (!placed) {
        // Arrive from just below, a touch small, and spring up into place.
        placed = true;
        pose.x.snap(target.x);
        pose.y.snap(target.y - target.scale * 0.18);
        pose.scale.snap(target.scale * 0.9);
        pose.rx.snap(0.5);
      }
      pose.x.target = target.x;
      pose.y.target = target.y;
      pose.scale.target = target.scale;
      hoverGrowth = target.small ? 0.16 : 0.05;
    }

    // Lean towards the pointer, or drift gently when there isn't one.
    const opened = pose.open.target > 0.5;
    const lean = reducedMotion ? 0 : opened ? 0.07 : 0.28;
    // At rest it's turned a little, so you see its thickness and the edges of its pages.
    const restY = reducedMotion || opened ? 0 : -0.3;
    const restX = reducedMotion ? 0 : opened ? -0.04 : -0.1;
    // Only a real mouse leans it; touches never send mouse moves.
    if (pointer.active) {
      pose.ry.target = restY + pointer.x * lean;
      pose.rx.target = restX + pointer.y * lean * 0.75;
    } else {
      pose.ry.target = restY + Math.sin(now * 0.7) * lean * 0.6;
      pose.rx.target = restX + Math.sin(now * 0.9 + 1) * lean * 0.3;
    }

    // Small fixed steps keep the springs steady whatever the frame rate.
    const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
    for (let i = 0; i < steps; i += 1) {
      for (const spring of Object.values(pose)) spring.step(dt / steps);
    }

    let shakeY = 0;
    let shakeX = 0;
    if (shakeStart >= 0) {
      const t = now - shakeStart;
      if (t > 0.6) shakeStart = -1;
      else {
        const fade = (1 - t / 0.6) ** 2;
        shakeY = Math.sin(t * 36) * 0.42 * fade;
        shakeX = Math.sin(t * 36) * 0.05 * fade;
      }
    }

    // Hovered, it grows and lifts off the page behind it, so its shadow spreads.
    const lift = pose.hover.value;
    const scale = pose.scale.value * (1 + hoverGrowth * lift);
    const restZ = -pose.press.value * 0.09 * scale;
    book.position.set(
      pose.x.value + shakeX * scale,
      pose.y.value,
      restZ + lift * 0.14 * scale,
    );
    book.scale.setScalar(scale);
    book.rotation.set(
      pose.rx.value + pose.press.value * 0.08,
      pose.ry.value + shakeY,
      shakeY * -0.12,
    );
    hinge.rotation.y =
      -THREE.MathUtils.clamp(pose.open.value, 0, 1.03) * OPEN_ANGLE;

    updateStamps(now);
    if (timers.length) {
      const due = timers.filter((timer) => timer.at <= now);
      timers = timers.filter((timer) => timer.at > now);
      for (const timer of due) timer.resolve();
    }

    // The light and its shadow follow the book around the screen.
    key.target.position.copy(book.position);
    key.position.copy(book.position).addScaledVector(keyOffset, 1);
    lamp.position.copy(book.position).addScaledVector(lampOffset, scale);
    // Scaled with the book, so the falloff looks the same at any size.
    lamp.intensity = 0.5 * (lampOffset.length() * scale) ** 2;
    const reach = H * 1.5 * scale;
    const shadowCamera = key.shadow.camera;
    shadowCamera.left = -reach;
    shadowCamera.right = reach;
    shadowCamera.top = reach;
    shadowCamera.bottom = -reach;
    shadowCamera.near = 0.5;
    shadowCamera.far = 20;
    shadowCamera.updateProjectionMatrix();
    shadowCatcher.position.z = restZ - (BOOK_T / 2 + 0.16) * scale;

    renderer.render(scene, camera);
  };
  frame = requestAnimationFrame(tick);

  return {
    setAnchor(element) {
      if (element) anchor = element;
    },
    setOpen(open) {
      pose.open.target = open ? 1 : 0;
    },
    setHover(hovered) {
      pose.hover.target = hovered ? 1 : 0;
    },
    async awardStamp(index) {
      await wait(0.38);
      pose.open.target = 1;
      await wait(0.9);
      placeStamp(index, clock.now);
      await wait(FALL + SOAK + 0.15);
    },
    shake() {
      shakeStart = clock.now;
    },
    clearStamps() {
      for (const stamp of stamps.values()) {
        stamp.mesh.removeFromParent();
        stamp.material.dispose();
      }
      stamps.clear();
    },
    dispose() {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      document.documentElement.removeEventListener(
        "pointerleave",
        onPointerLeave,
      );
      window.removeEventListener("pointerdown", onPointerDown);
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material)
            ? object.material
            : [object.material];
          for (const material of materials) {
            for (const value of Object.values(material)) {
              if (value instanceof THREE.Texture) value.dispose();
            }
            material.dispose();
          }
        }
      });
      for (const map of stampTextures.values()) map.dispose();
      scene.environment?.dispose();
      renderer.dispose();
      audio?.close().catch(() => {});
    },
  };
}
