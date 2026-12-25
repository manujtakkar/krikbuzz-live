import * as THREE from "three";
import { createRng } from "@krikbuzz/shared";
import { PITCH_END } from "../lib/ground";

/** One boundary length of `lib/ground` in the units of the 3D world. */
export const SIZE = 10;

const SKY_VERTEX = `varying vec3 vPlace;
void main() { vPlace = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
/** Sunset at the start of a match, and night at its end. */
const SKY_FRAGMENT = `uniform float uNight; varying vec3 vPlace;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 d = normalize(vPlace);
  float h = clamp(d.y, 0.0, 1.0);
  vec3 low = mix(vec3(1.0, 0.60, 0.27), vec3(0.26, 0.17, 0.42), uNight);
  vec3 mid = mix(vec3(0.91, 0.27, 0.38), vec3(0.09, 0.09, 0.26), uNight);
  vec3 top = mix(vec3(0.16, 0.13, 0.40), vec3(0.03, 0.02, 0.09), uNight);
  vec3 color = mix(low, mid, smoothstep(0.02, 0.24, h));
  color = mix(color, top, smoothstep(0.18, 0.62, h));
  float sun = max(0.0, dot(d, normalize(vec3(-0.42, 0.12, -1.0))));
  color += (1.0 - uNight) * (vec3(1.0, 0.75, 0.4) * pow(sun, 60.0) * 0.8 + vec3(1.0, 0.45, 0.25) * pow(sun, 7.0) * 0.28);
  float bands = sin(d.x * 9.0 + d.y * 46.0) * sin(d.x * 4.0 - d.y * 21.0);
  color += vec3(1.0, 0.55, 0.5) * smoothstep(0.45, 1.0, bands) * 0.13 * (1.0 - uNight) * smoothstep(0.05, 0.2, h);
  vec2 cell = floor(vec2(atan(d.x, d.z) * 90.0, d.y * 130.0));
  color += vec3(step(0.994, hash(cell))) * uNight * smoothstep(0.15, 0.4, h) * 0.8;
  gl_FragColor = vec4(color, 1.0);
}`;

const CROWD_VERTEX = `attribute vec3 aColor; attribute float aSeed;
uniform float uTime, uCheer, uNight, uScale, uInside;
varying vec3 vColor; varying float vAlpha;
void main() {
  vec3 p = position;
  p.y += abs(sin(uTime * 7.0 + aSeed * 40.0)) * 0.34 * uCheer + sin(uTime * 1.6 + aSeed * 60.0) * 0.025;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float far = -mv.z;
  // Whoever sits right in front of the camera would hide the match.
  vAlpha = mix(smoothstep(9.0, 15.0, far), smoothstep(1.0, 2.5, far), uInside);
  // Some fans hold up a phone. The lights come and go slowly.
  float phone = step(0.94, aSeed) * uNight * smoothstep(0.2, 1.0, sin(uTime * 0.7 + aSeed * 900.0));
  vColor = mix(aColor * mix(1.0, 0.62, uNight), vec3(1.0, 0.97, 0.88), phone);
  gl_PointSize = uScale * (0.30 + phone * 0.1) / far;
  gl_Position = projectionMatrix * mv;
}`;
const CROWD_FRAGMENT = `varying vec3 vColor; varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  // A head on a pair of shoulders.
  bool isHead = length(c - vec2(0.0, -0.2)) < 0.17;
  bool isBody = length((c - vec2(0.0, 0.3)) * vec2(1.0, 0.8)) < 0.34;
  if (vAlpha < 0.05 || !(isHead || isBody)) discard;
  gl_FragColor = vec4(isHead ? mix(vColor, vec3(0.62, 0.42, 0.32), 0.7) : vColor, vAlpha);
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
    grass(),
    ...stands(),
    crowd(crowdColors, people, uniforms),
    ...floodlights(),
  );

  const boardText = paint(2048, 64);
  boardText.texture.wrapS = THREE.RepeatWrapping;
  // The writing is seen from inside the ring, so it runs the other way.
  boardText.texture.repeat.set(-4, 1);
  const boardRing = new THREE.Mesh(
    new THREE.CylinderGeometry(11, 11, 0.62, 96, 1, true),
    new THREE.MeshBasicMaterial({ map: boardText.texture, side: THREE.BackSide }),
  );
  boardRing.position.y = 0.33;
  group.add(boardRing);

  const screen = paint(768, 300);
  const display = new THREE.Mesh(
    new THREE.PlaneGeometry(11.5, 4.5),
    new THREE.MeshBasicMaterial({ map: screen.texture }),
  );
  display.position.set(0, 9.2, -20.8);
  display.rotation.x = 0.1;
  const steel = new THREE.MeshLambertMaterial({ color: "#141631" });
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
      c.font = "italic 900 46px 'Archivo Variable', sans-serif";
      c.textBaseline = "middle";
      const width = c.measureText(text).width;
      const count = Math.max(1, Math.floor(2048 / (width + 90)));
      for (let i = 0; i < count; i++) c.fillText(text, (i * 2048) / count + 45, 34);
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

function grass(): THREE.Mesh {
  const { context: c, texture } = paint(1536, 1536);
  const middle = 768;
  /** Pixels for one boundary length. */
  const unit = 768 / 1.18;
  c.fillStyle = "#1d6b46";
  c.fillRect(0, 0, 1536, 1536);
  // Rings and stripes, as the mower leaves them.
  for (let ring = 12; ring > 0; ring--) {
    c.fillStyle = ring % 2 ? "#2b8a55" : "#237a4b";
    c.beginPath();
    c.arc(middle, middle, (ring / 12) * unit * 1.02, 0, Math.PI * 2);
    c.fill();
  }
  c.globalAlpha = 0.16;
  c.fillStyle = "#8ee06f";
  for (let x = 0; x < 1536; x += 128) c.fillRect(x, 0, 64, 1536);
  c.globalAlpha = 1;
  const random = createRng(5);
  for (let i = 0; i < 9000; i++) {
    c.fillStyle = random() > 0.5 ? "#ffffff08" : "#00000012";
    c.fillRect(random() * 1536, random() * 1536, 3, 6);
  }
  c.strokeStyle = "#fff6ea";
  c.lineWidth = 9;
  c.beginPath();
  c.arc(middle, middle, unit, 0, Math.PI * 2);
  c.stroke();
  c.lineWidth = 4;
  c.setLineDash([12, 16]);
  c.globalAlpha = 0.6;
  c.beginPath();
  c.arc(middle, middle, unit * 0.5, 0, Math.PI * 2);
  c.stroke();
  c.setLineDash([]);
  c.globalAlpha = 1;
  const [halfWidth, halfLength] = [0.062 * unit, (PITCH_END + 0.05) * unit];
  c.fillStyle = "#d3b179";
  c.fillRect(middle - halfWidth, middle - halfLength, halfWidth * 2, halfLength * 2);
  c.fillStyle = "#c19c62";
  c.fillRect(middle - halfWidth * 0.4, middle - halfLength, halfWidth * 0.8, halfLength * 2);
  c.fillStyle = "#fffaf0";
  for (const side of [-1, 1]) {
    c.fillRect(middle - halfWidth, middle + side * PITCH_END * unit - 2, halfWidth * 2, 4);
    c.fillRect(middle - halfWidth, middle + side * (PITCH_END - 0.05) * unit - 2, halfWidth * 2, 4);
  }
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(11.8, 72),
    new THREE.MeshLambertMaterial({ map: texture }),
  );
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

/** The rows of seats: from the inner to the outer edge, and from the lower to the upper one. */
const TIERS = [
  { from: [11.7, 0.8], to: [16, 3.3] },
  { from: [16.6, 4.3], to: [21.5, 7.2] },
] as const;

/** The stand has inner faces only. So a camera outside looks straight through the near side. */
function stands(): THREE.Object3D[] {
  const ring = (points: [number, number][], color: string, glow = 0) =>
    new THREE.Mesh(
      new THREE.LatheGeometry(
        points.map(([x, y]) => new THREE.Vector2(x, y)),
        72,
      ),
      new THREE.MeshLambertMaterial({
        color,
        emissive: color,
        emissiveIntensity: glow,
        side: THREE.BackSide,
      }),
    );
  const [low, high] = TIERS;
  const inner: [number, number][] = [[11.05, 0], [11.1, 0.75], [...low.from]];
  const middle: [number, number][] = [[...low.to], [16.2, 3.4], [16.5, 4.1], [...high.from]];
  const outside = new THREE.Mesh(
    new THREE.RingGeometry(11.4, 130, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: "#111229" }),
  );
  outside.position.y = -0.05;
  return [
    outside,
    ring(inner, "#1c1f45", 0.15),
    ring([[...low.from], [...low.to]], "#242859", 0.1),
    ring(middle, "#141632", 0.1),
    // Lines of light between the tiers and along the top.
    ring(
      [
        [16.42, 3.78],
        [16.48, 3.98],
      ],
      "#ff4d7e",
      1,
    ),
    ring([[...high.from], [...high.to]], "#20234f", 0.1),
    ring(
      [
        [21.5, 7.2],
        [21.6, 7.9],
      ],
      "#141632",
      0.12,
    ),
    ring(
      [
        [21.58, 7.9],
        [21.6, 8.08],
      ],
      "#ffb84a",
      1,
    ),
  ];
}

function crowd(colors: [string, string], people: number, uniforms: Arena["uniforms"]): THREE.Points {
  const random = createRng(11);
  const place = new Float32Array(people * 3);
  const color = new Float32Array(people * 3);
  const seed = new Float32Array(people);
  const shirts = [colors[0], colors[1], colors[0], colors[1], "#fff0dc", "#ff4d7e", "#5d62a5", "#ffc53d"].map(
    (each) => new THREE.Color(each),
  );
  for (let i = 0; i < people; i++) {
    const tier = TIERS[random() < 0.44 ? 0 : 1]!;
    const row = Math.floor(random() * 11) / 11 + 0.04;
    const angle = random() * Math.PI * 2;
    const radius = tier.from[0] + (tier.to[0] - tier.from[0]) * row;
    place.set(
      [
        Math.sin(angle) * radius,
        tier.from[1] + (tier.to[1] - tier.from[1]) * row + 0.16,
        Math.cos(angle) * radius,
      ],
      i * 3,
    );
    // The fans of one team sit on the left, and those of the other on the right.
    const side = Math.sin(angle) < 0 ? 0 : 1;
    const shirt = random() < 0.5 ? shirts[side]! : shirts[Math.floor(random() * shirts.length)]!;
    const light = 0.55 + random() * 0.45;
    color.set([shirt.r * light, shirt.g * light, shirt.b * light], i * 3);
    seed[i] = random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(place, 3));
  geometry.setAttribute("aColor", new THREE.BufferAttribute(color, 3));
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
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

function floodlights(): THREE.Object3D[] {
  const steel = new THREE.MeshLambertMaterial({ color: "#232547" });
  const lamps = paint(256, 160);
  lamps.context.fillStyle = "#33354c";
  lamps.context.fillRect(0, 0, 256, 160);
  lamps.context.fillStyle = "#fffbe8";
  for (let x = 0; x < 6; x++) {
    for (let y = 0; y < 4; y++) {
      lamps.context.beginPath();
      lamps.context.arc(22 + x * 42, 20 + y * 40, 15, 0, Math.PI * 2);
      lamps.context.fill();
    }
  }
  const glow = paint(128, 128);
  const light = glow.context.createRadialGradient(64, 64, 0, 64, 64, 64);
  light.addColorStop(0, "#fff4d8ee");
  light.addColorStop(0.18, "#ffe6b066");
  light.addColorStop(1, "#ffd28a00");
  glow.context.fillStyle = light;
  glow.context.fillRect(0, 0, 128, 128);

  return [-52, 52, -118, 118].flatMap((degrees) => {
    const angle = (degrees * Math.PI) / 180;
    const at = new THREE.Vector3(Math.sin(angle) * 23.5, 0, -Math.cos(angle) * 23.5);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.34, 17.5, 8), steel);
    pole.position.set(at.x, 8.75, at.z);
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 2.6, 0.3),
      new THREE.MeshBasicMaterial({ map: lamps.texture }),
    );
    panel.position.set(at.x, 18.2, at.z);
    panel.lookAt(0, 2, 0);
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glow.texture, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    halo.position.set(at.x * 0.98, 18.2, at.z * 0.98);
    halo.scale.setScalar(13);
    // A shaft of light down to the pitch.
    const length = 26;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.2, 6.5, length, 24, 1, true)
        .translate(0, -length / 2, 0)
        .rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        vertexShader: `varying float vFar; void main() { vFar = position.z / ${length.toFixed(1)}; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `varying float vFar; void main() { gl_FragColor = vec4(1.0, 0.9, 0.7, 0.055 * pow(1.0 - abs(vFar), 1.6)); }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    beam.position.copy(panel.position);
    beam.lookAt(0, 0, 0);
    return [pole, panel, halo, beam];
  });
}
