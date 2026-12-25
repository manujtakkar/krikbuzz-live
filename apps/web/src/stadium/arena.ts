import * as THREE from "three";
import { createRng } from "@krikbuzz/shared";
import { PITCH_END } from "../lib/ground";

/** One boundary length of `lib/ground` in the units of the 3D world. */
export const SIZE = 10;

const NOISE = `float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}
float clouds(vec2 p) {
  float sum = 0.0, part = 0.5;
  for (int i = 0; i < 5; i++) { sum += part * noise(p); p = p * 2.03 + 7.1; part *= 0.5; }
  return sum;
}`;
const SKY_VERTEX = `varying vec3 vPlace;
void main() { vPlace = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
/** The last light of the day at the start of a match, and night over a lit city at its end. */
const SKY_FRAGMENT = `uniform float uNight; varying vec3 vPlace;
${NOISE}
void main() {
  vec3 d = normalize(vPlace);
  float h = clamp(d.y, 0.0, 1.0);
  vec3 low = mix(vec3(0.78, 0.60, 0.46), vec3(0.085, 0.085, 0.115), uNight);
  vec3 mid = mix(vec3(0.42, 0.47, 0.58), vec3(0.030, 0.036, 0.060), uNight);
  vec3 top = mix(vec3(0.11, 0.18, 0.33), vec3(0.008, 0.011, 0.024), uNight);
  vec3 color = mix(low, mid, smoothstep(0.0, 0.30, h));
  color = mix(color, top, smoothstep(0.22, 0.85, h));
  float sun = max(0.0, dot(d, normalize(vec3(-0.42, 0.06, -1.0))));
  color += (1.0 - uNight) * vec3(1.0, 0.62, 0.34) * (pow(sun, 24.0) * 0.32 + pow(sun, 4.0) * 0.10);
  // Thin clouds, seen flat over the ground, so they get narrow towards the horizon.
  vec2 flat_ = d.xz / (d.y + 0.16) * 1.3;
  float cover = smoothstep(0.46, 0.78, clouds(flat_ * vec2(1.0, 1.9))) * smoothstep(0.02, 0.22, h);
  vec3 lit = mix(vec3(0.93, 0.70, 0.58), vec3(0.055, 0.058, 0.080), uNight);
  color = mix(color, lit, cover * 0.55);
  vec2 cell = floor(vec2(atan(d.x, d.z) * 170.0, d.y * 240.0));
  color += step(0.9988, hash(cell)) * uNight * smoothstep(0.3, 0.6, h) * 0.4 * (1.0 - cover);
  // A little noise, or a dark sky shows stripes.
  gl_FragColor = vec4(color + (hash(gl_FragCoord.xy) - 0.5) / 180.0, 1.0);
}`;

const CROWD_VERTEX = `attribute vec3 aColor; attribute float aSeed;
uniform float uTime, uCheer, uNight, uScale, uInside;
varying vec3 vColor; varying float vAlpha, vSeed, vPhone, vUp;
void main() {
  vec3 p = position;
  // Most stay seated for a four, and everybody is up for a six.
  float up = smoothstep(aSeed * 0.9, aSeed * 0.9 + 0.25, uCheer);
  p.y += up * 0.1 + abs(sin(uTime * 6.0 + aSeed * 40.0)) * 0.07 * up + sin(uTime * 1.1 + aSeed * 60.0) * 0.006;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float far = -mv.z;
  // Whoever sits right in front of the camera would hide the match.
  vAlpha = mix(smoothstep(9.0, 15.0, far), smoothstep(0.6, 1.6, far), uInside);
  // Some fans hold up a phone. The lights come and go slowly.
  vPhone = step(0.965, aSeed) * uNight * smoothstep(0.3, 1.0, sin(uTime * 0.5 + aSeed * 900.0));
  // The floodlights point at the grass, so the higher rows are darker, and it gets hazy far away.
  float light = mix(1.15, 0.92, uNight) * mix(1.0, 0.7, smoothstep(1.0, 8.0, position.y));
  vec3 haze = mix(vec3(0.42, 0.40, 0.42), vec3(0.045, 0.05, 0.075), uNight);
  vColor = mix(aColor * light, haze, smoothstep(14.0, 46.0, far) * 0.42);
  vSeed = aSeed; vUp = up;
  gl_PointSize = uScale * 0.36 / far;
  gl_Position = projectionMatrix * mv;
}`;
const CROWD_FRAGMENT = `varying vec3 vColor; varying float vAlpha, vSeed, vPhone, vUp;
float oval(vec2 c, vec2 at, vec2 size) { return length((c - at) / size) - 1.0; }
void main() {
  vec2 c = gl_PointCoord - 0.5;
  c.x += (fract(vSeed * 71.0) - 0.5) * 0.06;
  float head = oval(c, vec2(0.0, -0.20), vec2(0.088, 0.112));
  float hair = oval(c, vec2(0.0, -0.245), vec2(0.098, 0.088));
  float body = min(oval(c, vec2(0.0, 0.10), vec2(0.185, 0.20)), oval(c, vec2(0.0, 0.34), vec2(0.175, 0.24)));
  // Arms in the air, for those who are up.
  float side = abs(c.x);
  float arm = vUp > 0.5 && fract(vSeed * 13.0) > 0.35 ? abs(side - 0.17 - (0.1 - c.y) * 0.10) - 0.032 : 1.0;
  if (c.y > 0.08 || c.y < -0.40) arm = 1.0;
  if (vAlpha < 0.05 || min(min(head, hair), min(body, arm)) > 0.0) discard;
  float dark = fract(vSeed * 37.0);
  vec3 skin = mix(vec3(0.42, 0.26, 0.18), vec3(0.66, 0.46, 0.34), dark) * (0.35 + dot(vColor, vec3(0.7)));
  vec3 color = vColor;
  if (head < 0.0 || arm < 0.0) color = skin;
  if (hair < 0.0 && c.y < -0.235) color = fract(vSeed * 91.0) > 0.78 ? vColor * 0.9 : vec3(0.035, 0.028, 0.026);
  // Lit from above, and rounder at the edges.
  color *= (1.12 - (c.y + 0.3) * 0.75) * (1.0 - side * 1.5);
  if (vPhone > 0.1 && length(c - vec2(0.12, -0.05)) < 0.05) color = mix(color, vec3(0.95, 0.97, 1.0), vPhone);
  gl_FragColor = vec4(max(color, 0.0), vAlpha);
}`;

interface ScreenLines {
  team: string;
  score: string;
  note: string;
  color: string;
}

export interface Arena {
  group: THREE.Group;
  uniforms: Record<"uNight" | "uTime" | "uCheer" | "uScale" | "uInside", { value: number }>;
  /** Writes on the boards around the rope. */
  setBoards(text: string, background: string, ink: string): void;
  /** Writes on the big screen above the far stand. */
  setScreen(lines: ScreenLines): void;
  /** Folds the plates of the big screen a little further. */
  turnScreen(seconds: number): void;
  boards: THREE.Texture;
}

/** Everything that does not play: sky, grass, stands, crowd, lights and screens. */
export function createArena(crowdColors: [string, string], people: number): Arena {
  const group = new THREE.Group();
  const uniforms = {
    /** 1 for a fan who looks around from a seat. The people near the camera stay then. */
    uInside: { value: 0 },
    uNight: { value: 0 },
    uTime: { value: 0 },
    uCheer: { value: 0 },
    uScale: { value: 600 },
  };
  group.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(140, 32, 20),
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: SKY_VERTEX,
        fragmentShader: SKY_FRAGMENT,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    ),
    ...field(),
    ...stands(),
    crowd(crowdColors, people, uniforms),
    ...floodlights(uniforms),
  );

  const boardText = paint(2048, 64);
  boardText.texture.wrapS = THREE.RepeatWrapping;
  // The writing is seen from inside the ring, so it runs the other way.
  boardText.texture.repeat.set(-4, 1);
  const boardRing = new THREE.Mesh(
    new THREE.CylinderGeometry(11, 11, 0.42, 96, 1, true),
    new THREE.MeshBasicMaterial({ map: boardText.texture, side: THREE.BackSide, toneMapped: false }),
  );
  boardRing.position.y = 0.23;
  group.add(boardRing);

  const screen = paint(768, 300);
  const display = new THREE.Mesh(
    new THREE.PlaneGeometry(11.5, 4.5),
    new THREE.MeshBasicMaterial({ map: screen.texture, toneMapped: false }),
  );
  display.position.set(0, 9.2, -20.8);
  display.rotation.x = 0.1;
  const steel = new THREE.MeshStandardMaterial({ color: "#20242c", roughness: 0.6, metalness: 0.4 });
  const frame = new THREE.Mesh(new THREE.BoxGeometry(12.1, 5.1, 0.5), steel);
  frame.position.set(0, 9.2, -21.15);
  frame.rotation.x = 0.1;
  group.add(display, frame);
  for (const x of [-4, 4]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.4, 6, 0.4), steel);
    post.position.set(x, 5, -21.4);
    group.add(post);
  }

  let shown: ScreenLines = { team: "", score: "", note: "", color: "#0e1024" };
  let turn = { before: "", share: 1 };
  return {
    group,
    uniforms,
    boards: boardText.texture,
    setBoards(text, background, ink) {
      const { context: c, texture } = boardText;
      c.fillStyle = background;
      c.fillRect(0, 0, 2048, 64);
      c.fillStyle = ink;
      c.font = "800 36px 'Archivo Variable', sans-serif";
      c.textBaseline = "middle";
      const width = c.measureText(text).width;
      const count = Math.max(1, Math.floor(2048 / (width + 210)));
      for (let i = 0; i < count; i++) c.fillText(text, (i * 2048) / count + 105, 34);
      texture.needsUpdate = true;
    },
    setScreen(lines) {
      if (lines.score !== shown.score) turn = { before: shown.score, share: 0 };
      shown = lines;
      drawScreen(screen, shown, turn.before, turn.share);
    },
    turnScreen(seconds) {
      if (turn.share === 1) return;
      turn.share = Math.min(1, turn.share + seconds / 0.78);
      drawScreen(screen, shown, turn.before, turn.share);
    },
  };
}

function drawScreen({ context: c, texture }: Painting, lines: ScreenLines, before: string, share: number) {
  c.fillStyle = "#0e1024";
  c.fillRect(0, 0, 768, 300);
  c.fillStyle = lines.color;
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(270, 0);
  c.lineTo(200, 300);
  c.lineTo(0, 300);
  c.fill();
  c.textBaseline = "middle";
  c.fillStyle = "#0e1024";
  c.font = "italic 900 92px 'Archivo Variable', sans-serif";
  c.fillText(lines.team, 18, 152, 200);
  c.fillStyle = lines.color;
  c.font = "700 46px 'Archivo Variable', sans-serif";
  c.fillText(lines.note, 262, 240, 480);
  let x = 284;
  [...lines.score].forEach((sign, index) => {
    if (sign === "/") {
      c.fillStyle = "#fff6ea";
      c.font = "900 90px 'Archivo Variable', sans-serif";
      c.fillText(sign, x + 2, 104);
      x += 44;
    } else {
      drawPlate(c, x, sign, before[index] ?? " ", share);
      x += 92;
    }
  });
  texture.needsUpdate = true;
}

/** The lower half of the old plate folds up over the upper half, with the new digit on its back. */
function drawPlate(c: CanvasRenderingContext2D, x: number, now: string, before: string, share: number) {
  const [middle, half] = [104, 72];
  const drawHalf = (digit: string, side: -1 | 1, height: number) => {
    c.save();
    c.translate(x, middle);
    c.scale(1, height);
    c.beginPath();
    c.rect(0, side === 1 ? 2 : -half, 86, half - 2);
    c.clip();
    c.fillStyle = side === 1 ? "#282a4b" : "#33355a";
    c.fillRect(0, -half, 86, half * 2);
    c.fillStyle = "#fff6ea";
    c.font = "850 132px 'Archivo Variable', sans-serif";
    c.textAlign = "center";
    c.fillText(digit, 43, 8);
    c.restore();
  };
  // 1 lies on the lower half, 0 points at the crowd, and -1 lies on the upper half.
  const leaf = now === before ? -1 : Math.cos(share * share * Math.PI);
  drawHalf(leaf > -1 ? before : now, -1, 1);
  drawHalf(now, 1, 1);
  if (leaf > 0) drawHalf(before, 1, leaf);
  else if (leaf > -1) drawHalf(now, -1, -leaf);
}

type Painting = ReturnType<typeof paint>;

function paint(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { context: canvas.getContext("2d")!, texture };
}

/** Fine noise that repeats without a seam. It gives the grass its blades when the camera is close. */
function blades(): THREE.Texture {
  const { context: c, texture } = paint(256, 256);
  const random = createRng(21);
  c.fillStyle = "#808080";
  c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9_000; i++) {
    const light = Math.floor(70 + random() * 120);
    c.strokeStyle = `rgba(${light},${light},${light},0.55)`;
    c.lineWidth = 0.7 + random() * 0.8;
    const [x, y] = [random() * 256, random() * 256];
    const [dx, dy] = [(random() - 0.5) * 5, -2 - random() * 6];
    for (const [ox, oy] of [
      [0, 0],
      [256, 0],
      [0, 256],
      [-256, 0],
      [0, -256],
    ] as const) {
      c.beginPath();
      c.moveTo(x + ox, y + oy);
      c.lineTo(x + ox + dx, y + oy + dy);
      c.stroke();
    }
  }
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** The grass, the pitch in its middle and the rope around it. */
function field(): THREE.Object3D[] {
  const PIXELS = 2048;
  const { context: c, texture } = paint(PIXELS, PIXELS);
  texture.anisotropy = 8;
  const middle = PIXELS / 2;
  /** Pixels for one boundary length. */
  const unit = middle / 1.18;
  const random = createRng(5);
  c.fillStyle = "#42642f";
  c.fillRect(0, 0, PIXELS, PIXELS);
  // The mower goes up and down, and the grass leans with it.
  const lane = unit * 0.125;
  for (let i = -9; i <= 9; i++) {
    c.fillStyle = i % 2 ? "#4a6c33" : "#3d5e2b";
    c.fillRect(middle + (i - 0.5) * lane, 0, lane + 1, PIXELS);
  }
  // Large, soft patches: no lawn has one green.
  for (let i = 0; i < 260; i++) {
    const [x, y, r] = [random() * PIXELS, random() * PIXELS, 40 + random() * 150];
    const patch = c.createRadialGradient(x, y, 0, x, y, r);
    const tint = random() > 0.5 ? "118,128,52" : "22,48,18";
    patch.addColorStop(0, `rgba(${tint},0.11)`);
    patch.addColorStop(1, `rgba(${tint},0)`);
    c.fillStyle = patch;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 26_000; i++) {
    c.fillStyle = random() > 0.5 ? "rgba(190,205,120,0.07)" : "rgba(8,24,6,0.10)";
    c.fillRect(random() * PIXELS, random() * PIXELS, 2, 3 + random() * 4);
  }
  // The inner circle is a row of small white discs.
  c.fillStyle = "rgba(240,240,232,0.85)";
  for (let i = 0; i < 64; i++) {
    const angle = (i / 64) * Math.PI * 2;
    c.beginPath();
    c.arc(middle + Math.cos(angle) * unit * 0.5, middle + Math.sin(angle) * unit * 0.5, 3.4, 0, Math.PI * 2);
    c.fill();
  }

  // The square: the strips of other matches, and the one of today.
  const [halfWidth, halfLength] = [0.058 * unit, (PITCH_END + 0.055) * unit];
  for (const [index, color] of [
    [-3, "rgba(150,140,84,0.20)"],
    [-2, "rgba(168,150,96,0.34)"],
    [-1, "rgba(140,138,78,0.24)"],
    [1, "rgba(160,146,92,0.30)"],
    [2, "rgba(146,138,82,0.18)"],
  ] as const) {
    // Grown over again, so without hard edges.
    c.save();
    c.filter = "blur(5px)";
    c.fillStyle = color;
    c.fillRect(
      middle + (index * 2 - 1) * halfWidth + 3,
      middle - halfLength,
      halfWidth * 2 - 6,
      halfLength * 2,
    );
    c.restore();
  }
  const clay = c.createLinearGradient(middle - halfWidth, 0, middle + halfWidth, 0);
  clay.addColorStop(0, "#a8925f");
  clay.addColorStop(0.3, "#bca877");
  clay.addColorStop(0.7, "#bda978");
  clay.addColorStop(1, "#a48e5c");
  c.fillStyle = clay;
  c.fillRect(middle - halfWidth, middle - halfLength, halfWidth * 2, halfLength * 2);
  c.save();
  c.beginPath();
  c.rect(middle - halfWidth, middle - halfLength, halfWidth * 2, halfLength * 2);
  c.clip();
  for (let i = 0; i < 5_000; i++) {
    c.fillStyle = random() > 0.45 ? "rgba(92,76,44,0.10)" : "rgba(226,214,176,0.12)";
    c.fillRect(
      middle + (random() * 2 - 1) * halfWidth,
      middle + (random() * 2 - 1) * halfLength,
      1 + random() * 3,
      1 + random() * 9,
    );
  }
  // Boots have worn it where the bowlers land and the batters stand.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 16; i++) {
      const [x, y] = [
        middle + (random() - 0.5) * halfWidth * 1.5,
        middle + side * (PITCH_END - 0.03 - random() * 0.09) * unit,
      ];
      const worn = c.createRadialGradient(x, y, 0, x, y, 9 + random() * 15);
      worn.addColorStop(0, "rgba(98,74,42,0.26)");
      worn.addColorStop(1, "rgba(98,74,42,0)");
      c.fillStyle = worn;
      c.fillRect(x - 26, y - 26, 52, 52);
    }
  }
  c.strokeStyle = "rgba(74,56,32,0.32)";
  for (let i = 0; i < 24; i++) {
    c.lineWidth = 0.6 + random() * 0.7;
    c.beginPath();
    let [x, y] = [middle + (random() * 2 - 1) * halfWidth * 0.9, middle + (random() * 2 - 1) * halfLength];
    c.moveTo(x, y);
    for (let k = 0; k < 6; k++) c.lineTo((x += (random() - 0.5) * 14), (y += (random() - 0.35) * 13));
    c.stroke();
  }
  c.restore();
  // The creases, a little uneven, as they are painted by hand.
  c.fillStyle = "rgba(244,243,236,0.93)";
  for (const side of [-1, 1]) {
    const line = middle + side * PITCH_END * unit;
    const popping = middle + side * (PITCH_END - 0.05) * unit;
    c.fillRect(middle - halfWidth * 0.8, line - 1.6, halfWidth * 1.6, 3.2);
    c.fillRect(middle - halfWidth * 1.35, popping - 1.7, halfWidth * 2.7, 3.4);
    for (const x of [-0.8, 0.8])
      c.fillRect(
        middle + x * halfWidth - 1.4,
        Math.min(line, popping) - 5,
        2.8,
        Math.abs(line - popping) + 10,
      );
  }

  const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.94, metalness: 0 });
  const detail = blades();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDetail = { value: detail };
    shader.fragmentShader = `uniform sampler2D uDetail;\n${shader.fragmentShader}`.replace(
      "#include <map_fragment>",
      `#include <map_fragment>
  // Two sizes of blades together, so that the eye finds no pattern.
  float fine = texture2D(uDetail, vMapUv * 46.0).r;
  float wide = texture2D(uDetail, vMapUv.yx * 11.3).r;
  float isGrass = smoothstep(0.0, 0.05, diffuseColor.g - diffuseColor.r);
  diffuseColor.rgb *= mix(1.0, 0.42 + fine * 0.72 + wide * 0.44, 0.35 + 0.65 * isGrass);`,
    );
  };
  const lawn = new THREE.Mesh(new THREE.CircleGeometry(11.8, 96), material);
  lawn.rotation.x = -Math.PI / 2;
  lawn.receiveShadow = true;

  const rope = new THREE.Mesh(
    new THREE.TorusGeometry(SIZE, 0.05, 8, 160).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: "#e9e7df", roughness: 0.7 }),
  );
  rope.position.y = 0.04;
  rope.castShadow = rope.receiveShadow = true;
  return [lawn, rope];
}

/** The rows of seats: from the inner to the outer edge, and from the lower to the upper one. */
const TIERS = [
  { from: [11.7, 0.8], to: [16, 3.3] },
  { from: [16.6, 4.3], to: [21.5, 7.2] },
] as const;

/** Rows of seats on concrete steps, as a picture that repeats around the ground. */
function seats(): THREE.Texture {
  const { context: c, texture } = paint(256, 64);
  c.fillStyle = "#34363c";
  c.fillRect(0, 0, 256, 64);
  c.fillStyle = "#1c1e23";
  c.fillRect(0, 44, 256, 20);
  for (let i = 0; i < 8; i++) {
    const x = i * 32 + 4;
    c.fillStyle = "#1b2f50";
    c.fillRect(x, 10, 24, 26);
    c.fillStyle = "#25406a";
    c.fillRect(x, 10, 24, 5);
    c.fillStyle = "#0f1c33";
    c.fillRect(x, 36, 24, 7);
  }
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(84, ROWS);
  return texture;
}

/** The windows of the boxes between the tiers. Behind some of them the light is on. */
function boxes(): THREE.Texture {
  const { context: c, texture } = paint(512, 32);
  const random = createRng(31);
  c.fillStyle = "#07080b";
  c.fillRect(0, 0, 512, 32);
  for (let x = 0; x < 512; x += 16) {
    const light = random();
    c.fillStyle =
      light > 0.4 ? `rgba(255,${190 + light * 30},${120 + light * 60},${0.25 + light * 0.4})` : "#10141c";
    c.fillRect(x + 1, 3, 14, 26);
  }
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.set(9, 1);
  return texture;
}

const ROWS = 12;
/** Stairs between the blocks. Nobody sits there. */
const BLOCKS = 28;

/** The stand has inner faces only. So a camera outside looks straight through the near side. */
function stands(): THREE.Object3D[] {
  const ring = (points: [number, number][], material: THREE.MeshStandardMaterialParameters) =>
    new THREE.Mesh(
      new THREE.LatheGeometry(
        points.map(([x, y]) => new THREE.Vector2(x, y)),
        96,
      ),
      new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.BackSide, ...material }),
    );
  const [low, high] = TIERS;
  const concrete = { color: "#3b3e45" };
  const glow = (color: string, strength: number) => ({
    color: "#000000",
    emissive: color,
    emissiveIntensity: strength,
  });
  const outside = new THREE.Mesh(
    new THREE.RingGeometry(11.4, 130, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: "#0b0d12" }),
  );
  outside.position.y = -0.05;
  const steps = seats();
  return [
    outside,
    ring([[11.05, 0], [11.1, 0.75], [...low.from]], { color: "#23262d" }),
    ring([[...low.from], [...low.to]], { map: steps }),
    // The boxes between the tiers: dark glass with warm light behind it.
    ring([[...low.to], [16.2, 3.4], [16.35, 3.5]], concrete),
    ring(
      [
        [16.35, 3.5],
        [16.4, 4.0],
      ],
      { map: boxes(), emissiveMap: boxes(), color: "#000000", emissive: "#ffffff", emissiveIntensity: 0.8 },
    ),
    ring([[16.4, 4.0], [16.5, 4.15], [...high.from]], concrete),
    ring([[...high.from], [...high.to]], { map: steps }),
    ring(
      [
        [21.5, 7.2],
        [21.7, 7.3],
        [22.2, 11.4],
      ],
      { color: "#3a4049" },
    ),
    // The roof, from below only, so that a camera above looks into the ground.
    ring(
      [
        [22.2, 11.4],
        [18.6, 13.1],
      ],
      { color: "#8d939c", roughness: 0.6, emissive: "#8d939c", emissiveIntensity: 0.12 },
    ),
    ring(
      [
        [18.6, 13.1],
        [18.5, 13.35],
        [18.45, 13.1],
      ],
      { color: "#c9ccd1" },
    ),
    ring(
      [
        [19.0, 12.86],
        [18.86, 12.93],
      ],
      glow("#fff2d6", 1.6),
    ),
    ...girders(),
  ];
}

/** The steel under the roof. */
function girders(): THREE.Object3D[] {
  const steel = new THREE.MeshStandardMaterial({ color: "#a4a9b1", roughness: 0.5, metalness: 0.3 });
  const all = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.16, 4.1), steel, BLOCKS * 2);
  const place = new THREE.Object3D();
  for (let i = 0; i < BLOCKS * 2; i++) {
    const angle = (i / (BLOCKS * 2)) * Math.PI * 2;
    place.position.set(Math.sin(angle) * 20.4, 12.05, Math.cos(angle) * 20.4);
    // Along the roof, which rises towards the pitch.
    place.lookAt(Math.sin(angle) * 18.6, 12.93, Math.cos(angle) * 18.6);
    place.updateMatrix();
    all.setMatrixAt(i, place.matrix);
  }
  return [all];
}

function crowd(colors: [string, string], people: number, uniforms: Arena["uniforms"]): THREE.Points {
  const random = createRng(11);
  const place: number[] = [];
  const color: number[] = [];
  const seed: number[] = [];
  // Most people wear what they wear every day. About a third come in the colours of their team.
  const everyday = [
    "#c9c6be",
    "#dedbd2",
    "#2b3140",
    "#55606e",
    "#7d3a36",
    "#39506e",
    "#a48c5c",
    "#191b21",
    "#5b6844",
    "#8c8f96",
  ];
  const shirts = everyday.map((each) => new THREE.Color(each).convertLinearToSRGB());
  const teams = colors.map((each) => new THREE.Color(each).multiplyScalar(0.62).convertLinearToSRGB());
  while (seed.length < people) {
    const isLow = random() < 0.4;
    const tier = TIERS[isLow ? 0 : 1]!;
    const row = (Math.floor(random() * ROWS) + 0.45) / ROWS;
    const angle = random() * Math.PI * 2;
    const block = ((angle / (Math.PI * 2)) * BLOCKS) % 1;
    if (block < 0.09) continue;
    const radius = tier.from[0] + (tier.to[0] - tier.from[0]) * row;
    place.push(
      Math.sin(angle) * radius,
      tier.from[1] + (tier.to[1] - tier.from[1]) * row + 0.17,
      Math.cos(angle) * radius,
    );
    // The fans of one team sit on the left, and those of the other on the right.
    const isFan = random() < 0.36;
    const shirt = isFan ? teams[Math.sin(angle) < 0 ? 0 : 1]! : shirts[Math.floor(random() * shirts.length)]!;
    const light = 0.62 + random() * 0.38;
    color.push(shirt.r * light, shirt.g * light, shirt.b * light);
    seed.push(random());
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(place, 3));
  geometry.setAttribute("aColor", new THREE.Float32BufferAttribute(color, 3));
  geometry.setAttribute("aSeed", new THREE.Float32BufferAttribute(seed, 1));
  return new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: CROWD_VERTEX,
      fragmentShader: CROWD_FRAGMENT,
      transparent: true,
    }),
  );
}

/** Four towers with banks of lamps. */
function floodlights(uniforms: Arena["uniforms"]): THREE.Object3D[] {
  const steel = new THREE.MeshStandardMaterial({ color: "#565b64", roughness: 0.5, metalness: 0.5 });
  const lamps = paint(256, 160);
  lamps.context.fillStyle = "#1a1c21";
  lamps.context.fillRect(0, 0, 256, 160);
  for (let x = 0; x < 8; x++) {
    for (let y = 0; y < 5; y++) {
      const [cx, cy] = [16 + x * 32, 16 + y * 32];
      const light = lamps.context.createRadialGradient(cx, cy, 2, cx, cy, 14);
      light.addColorStop(0, "#ffffff");
      light.addColorStop(0.55, "#f3f7ff");
      light.addColorStop(1, "#5d6672");
      lamps.context.fillStyle = light;
      lamps.context.fillRect(cx - 13, cy - 13, 26, 26);
    }
  }
  const glow = paint(128, 128);
  const light = glow.context.createRadialGradient(64, 64, 0, 64, 64, 64);
  light.addColorStop(0, "#f4f8ffcc");
  light.addColorStop(0.12, "#dfeaff55");
  light.addColorStop(0.45, "#c6d8ff16");
  light.addColorStop(1, "#c6d8ff00");
  glow.context.fillStyle = light;
  glow.context.fillRect(0, 0, 128, 128);
  // The lamps are on all evening, and the darker it gets, the more they dazzle.
  const halo = new THREE.SpriteMaterial({
    map: glow.texture,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  halo.onBeforeRender = () => void (halo.opacity = 0.45 + uniforms.uNight.value * 0.55);

  return [-52, 52, -128, 128].flatMap((degrees) => {
    const angle = (degrees * Math.PI) / 180;
    const at = new THREE.Vector3(Math.sin(angle) * 25.5, 0, -Math.cos(angle) * 25.5);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.32, 19, 10), steel);
    pole.position.set(at.x, 9.5, at.z);
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, 2.25, 0.22),
      new THREE.MeshBasicMaterial({ map: lamps.texture, toneMapped: false }),
    );
    panel.position.set(at.x, 19.6, at.z);
    panel.lookAt(0, 0, 0);
    const shine = new THREE.Sprite(halo);
    shine.position.set(at.x * 0.97, 19.5, at.z * 0.97);
    shine.scale.setScalar(11);
    return [pole, panel, shine];
  });
}
