import * as THREE from "three";
import { BONES, createBody, JOINTS, type Bone, type Role } from "./body";

/** Metres to the units of the scene. The pitch says about 0.3, and a little more keeps the players in view. */
export const METRE = 0.48;

type Vec = [number, number, number];
/** Where the body, the hands and the feet are. The knees and elbows follow from that. All in metres. */
export interface Pose {
  hip: Vec;
  /** Leaning forward, turning and leaning to the side, in radians. */
  hipTurn: Vec;
  chest: Vec;
  head: Vec;
  handR: Vec;
  handL: Vec;
  footR: Vec;
  footL: Vec;
  /** How far the toes point down. */
  toes: [right: number, left: number];
  /** The top of the handle, and the way from there to the toe of the bat. */
  grip: Vec;
  blade: Vec;
}
const pose = (change: Partial<Pose>): Pose => ({
  hip: [0, 0.94, 0],
  hipTurn: [0, 0, 0],
  chest: [0.05, 0, 0],
  head: [0, 0, 0],
  handR: [-0.27, 0.9, 0.08],
  handL: [0.27, 0.9, 0.08],
  footR: [-0.12, 0.08, 0],
  footL: [0.12, 0.08, 0.02],
  toes: [0, 0],
  grip: [-0.27, 0.9, 0.1],
  blade: [-0.05, -0.95, 0.3],
  ...change,
});

export const POSES = {
  stand: pose({}),
  /** Hands on the knees, as the ball is bowled. */
  ready: pose({
    ...{ hip: [0, 0.76, -0.17], hipTurn: [0.35, 0, 0], chest: [0.5, 0, 0], head: [-0.6, 0, 0] },
    ...{ handR: [-0.21, 0.58, 0.16], handL: [0.21, 0.58, 0.16] },
    ...{ footR: [-0.27, 0.08, 0], footL: [0.27, 0.08, 0.02] },
  }),
  crouch: pose({
    ...{ hip: [0, 0.45, -0.17], hipTurn: [0.3, 0, 0], chest: [0.35, 0, 0], head: [-0.45, 0, 0] },
    ...{ handR: [-0.08, 0.42, 0.36], handL: [0.08, 0.42, 0.36] },
    ...{ footR: [-0.24, 0.1, 0], footL: [0.24, 0.1, 0], toes: [0.3, 0.3] },
  }),
  /** The keeper takes the ball, or would have. */
  take: pose({
    ...{ hip: [0, 0.72, -0.12], hipTurn: [0.3, 0, 0], chest: [0.3, 0, 0], head: [-0.4, 0, 0] },
    ...{ handR: [-0.08, 0.86, 0.42], handL: [0.08, 0.86, 0.42] },
    ...{ footR: [-0.25, 0.08, 0], footL: [0.25, 0.08, 0] },
  }),
  cheer: pose({
    ...{ hip: [0, 0.96, 0], chest: [-0.12, 0, 0], head: [-0.25, 0, 0] },
    ...{ handR: [-0.32, 1.92, 0.05], handL: [0.32, 1.92, 0.05] },
  }),
  /** A right-hander, whose left shoulder points to the bowler. */
  stance: pose({
    ...{ hip: [0, 0.84, -0.06], hipTurn: [0.18, 0, 0], chest: [0.3, 0.15, 0], head: [-0.2, 1.15, 0] },
    ...{
      footR: [-0.19, 0.08, 0],
      footL: [0.2, 0.08, 0.02],
      grip: [0.02, 0.93, 0.27],
      blade: [-0.3, -0.93, 0.12],
    },
  }),
  lift: pose({
    ...{ hip: [-0.06, 0.86, -0.05], hipTurn: [0.14, -0.1, 0], chest: [0.2, -0.25, 0], head: [-0.15, 1.4, 0] },
    ...{
      footR: [-0.21, 0.08, 0],
      footL: [0.3, 0.1, 0.05],
      grip: [-0.22, 1.2, 0.22],
      blade: [-0.62, 0.77, -0.12],
    },
  }),
  down: pose({
    ...{ hip: [0.06, 0.8, -0.03], hipTurn: [0.18, 0.15, 0], chest: [0.28, 0.1, 0], head: [-0.05, 1.2, 0] },
    ...{
      footR: [-0.24, 0.1, 0],
      footL: [0.46, 0.08, 0.1],
      grip: [-0.02, 1.02, 0.36],
      blade: [-0.93, -0.3, 0.2],
    },
  }),
  hit: pose({
    ...{ hip: [0.12, 0.78, 0], hipTurn: [0.2, 0.35, 0], chest: [0.3, 0.3, 0], head: [0.05, 0.9, 0] },
    ...{ footR: [-0.26, 0.12, 0], footL: [0.48, 0.08, 0.12], toes: [0.4, 0] },
    ...{ grip: [0.24, 0.98, 0.4], blade: [-0.05, -0.98, 0.18] },
  }),
  through: pose({
    ...{ hip: [0.14, 0.86, 0.02], hipTurn: [0.05, 0.75, 0], chest: [0, 0.65, 0], head: [-0.1, 0.15, 0] },
    ...{ footR: [-0.22, 0.14, 0.02], footL: [0.46, 0.08, 0.12], toes: [0.7, 0] },
    ...{ grip: [0.3, 1.52, 0.22], blade: [0.1, 0.55, -0.83] },
  }),
  /** The bat is there and stays there. */
  block: pose({
    ...{ hip: [0.12, 0.78, 0], hipTurn: [0.25, 0.2, 0], chest: [0.42, 0.15, 0], head: [0.1, 0.95, 0] },
    ...{ footR: [-0.26, 0.12, 0], footL: [0.44, 0.08, 0.1], toes: [0.4, 0] },
    ...{ grip: [0.34, 0.95, 0.34], blade: [-0.2, -0.97, 0.12] },
  }),
} satisfies Record<string, Pose>;

const mixVec = <T extends number[]>(a: T, b: T, share: number) =>
  a.map((each, i) => each + (b[i]! - each) * share) as T;
export const mixPose = (a: Pose, b: Pose, share: number): Pose => {
  const mixed = {} as Record<keyof Pose, number[]>;
  for (const key of Object.keys(a) as (keyof Pose)[])
    mixed[key] = mixVec(a[key] as number[], b[key] as number[], share);
  return mixed as unknown as Pose;
};

/** Goes through poses by the clock. */
export function poseAt(steps: [at: number, pose: Pose][], time: number): Pose {
  const next = steps.findIndex(([at]) => at > time);
  if (next === 0) return steps[0]![1];
  if (next === -1) return steps.at(-1)![1];
  const [[from, a], [to, b]] = [steps[next - 1]!, steps[next]!];
  const share = (time - from) / (to - from);
  return mixPose(a, b, share * share * (3 - 2 * share));
}

/** One step of the left and one of the right foot take a full turn of `phase`. */
export function runPose(phase: number, speed: number): Pose {
  const effort = Math.min(1, speed / 5);
  const reach = 0.16 + 0.32 * effort;
  const foot = (x: number, turn: number): Vec => [
    x,
    // On the ground while it goes back, and lifted on its way to the front.
    0.08 + Math.max(0, -Math.sin(turn)) * (0.1 + 0.3 * effort),
    Math.cos(turn) * reach - 0.05 * effort,
  ];
  const hand = (x: number, turn: number): Vec => [
    x,
    1.02 + 0.12 * effort - Math.cos(turn) * 0.1,
    0.12 - Math.cos(turn) * (0.1 + 0.24 * effort),
  ];
  const [right, left] = [phase, phase + Math.PI];
  return pose({
    hip: [0, 0.9 + Math.abs(Math.sin(phase)) * 0.04 * effort, 0],
    hipTurn: [0.08 + 0.16 * effort, Math.cos(phase) * 0.12, 0],
    chest: [0.06 + 0.08 * effort, -Math.cos(phase) * 0.22, 0],
    head: [-0.16 * effort, 0, 0],
    handR: hand(-0.24, right),
    handL: hand(0.24, left),
    footR: foot(-0.09, right),
    footL: foot(0.09, left),
    toes: [Math.max(0, -Math.sin(right)) * 0.9 * effort, Math.max(0, -Math.sin(left)) * 0.9 * effort],
    grip: hand(-0.26, right),
    blade: [0, -0.35, 0.94],
  });
}

/** The arm comes over straight. At 0 it points up, which is where the ball leaves the hand. */
export function bowlPose(turn: number): Pose {
  const share = THREE.MathUtils.clamp((turn + 2.6) / 5, 0, 1);
  const lean = -0.18 + share * 0.95;
  const shoulder: Vec = [-0.2, 1.42 - Math.max(0, lean) * 0.18, Math.sin(lean) * 0.42];
  return pose({
    hip: [0, 0.9 - 0.06 * share, 0],
    hipTurn: [lean * 0.35, 0.35 - share * 0.6, 0],
    chest: [lean * 0.65, 0.35 - share * 0.75, 0],
    head: [-lean * 0.7, 0, 0],
    handR: [shoulder[0], shoulder[1] + Math.cos(turn) * 0.54, shoulder[2] + Math.sin(turn) * 0.54],
    handL: [0.24, 1.75 - share * 0.95, 0.4 - share * 0.55],
    footR: [-0.1, 0.08 + Math.sin(share * Math.PI) * 0.22, -0.42 + share * 0.75],
    footL: [0.1, 0.08, 0.42 - share * 0.55],
    toes: [0.5, 0],
  });
}

const skinMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
// Folds in the cloth, by bending the light a little. They move with the body, because they are part of its skin.
skinMaterial.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vCloth;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCloth = position;");
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <common>",
      `#include <common>
varying vec3 vCloth;
float grain(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float fold(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(grain(i), grain(i + vec3(1, 0, 0)), f.x), mix(grain(i + vec3(0, 1, 0)), grain(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(grain(i + vec3(0, 0, 1)), grain(i + vec3(1, 0, 1)), f.x), mix(grain(i + vec3(0, 1, 1)), grain(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}`,
    )
    .replace(
      "#include <normal_fragment_maps>",
      `#include <normal_fragment_maps>
  // Only below the neck, and not on the shoes.
  float isCloth = smoothstep(1.5, 1.44, vCloth.y) * smoothstep(0.08, 0.16, vCloth.y);
  vec3 at = vec3(vCloth.x * 17.0 + vCloth.y * 7.0, vCloth.y * 11.0, vCloth.z * 17.0);
  float here = fold(at);
  vec3 bend = vec3(fold(at + vec3(0.35, 0, 0)) - here, fold(at + vec3(0, 0.35, 0)) - here, fold(at + vec3(0, 0, 0.35)) - here);
  normal = normalize(normal + bend * 0.85 * isCloth);
  diffuseColor.rgb *= 1.0 - isCloth * (0.5 - here) * 0.28;`,
    );
};
const contact = new THREE.CircleGeometry(0.42, 24).rotateX(-Math.PI / 2);
const contactMaterial = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  vertexShader: `varying vec2 vAt; void main() { vAt = position.xz / 0.42; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `varying vec2 vAt; void main() { float d = 1.0 - min(1.0, length(vAt)); gl_FragColor = vec4(0.0, 0.0, 0.0, 0.5 * d * d); }`,
});
const bodies = new Map<string, THREE.BufferGeometry>();
function bodyOf(role: Role, team: string, variant: number): THREE.BufferGeometry {
  const key = `${role}:${team}:${variant}`;
  const known = bodies.get(key);
  if (known) return known;
  const made = createBody(role, team, variant);
  bodies.set(key, made);
  return made;
}

const DOWN = new THREE.Vector3(0, -1, 0);
const LENGTHS = { arm: [0.29, 0.26], leg: [0.44, 0.4] } as const;
const v = {
  target: new THREE.Vector3(),
  way: new THREE.Vector3(),
  bend: new THREE.Vector3(),
  joint: new THREE.Vector3(),
  chest: new THREE.Vector3(),
  x: new THREE.Vector3(),
  y: new THREE.Vector3(),
  z: new THREE.Vector3(),
};
const q = { back: new THREE.Quaternion(), chest: new THREE.Quaternion(), foot: new THREE.Quaternion() };
const euler = new THREE.Euler(0, 0, 0, "YXZ");
const matrix = new THREE.Matrix4();

/** A cricketer. The pose comes from outside, and the figure moves into it. */
export class Figure {
  readonly root = new THREE.Group();
  private readonly bones: Record<Bone, THREE.Bone>;
  private readonly mesh: THREE.SkinnedMesh;
  private now: Pose = POSES.stand;
  private phase: number;
  /** Metres a second, for how far the steps reach. */
  speed = 0;

  constructor(
    private readonly role: Role,
    team: string,
    private readonly variant: number,
  ) {
    this.phase = variant * 1.7;
    this.bones = Object.fromEntries(BONES.map((name) => [name, new THREE.Bone()])) as Figure["bones"];
    for (const name of BONES) {
      const { at, parent } = JOINTS[name];
      const from = parent ? JOINTS[parent].at : [0, 0, 0];
      this.bones[name].position.set(at[0] - from[0]!, at[1] - from[1]!, at[2] - from[2]!);
      if (parent) this.bones[parent].add(this.bones[name]);
    }
    this.mesh = new THREE.SkinnedMesh(bodyOf(role, team, variant), skinMaterial);
    this.mesh.add(this.bones.hips, this.bones.bat);
    this.mesh.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(BONES.map((name) => this.bones[name])));
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    // The bones move the skin away from where the browser thinks it is.
    this.mesh.frustumCulled = false;
    // Under the feet it is always dark, also on phones that are too slow for real shadows.
    const under = new THREE.Mesh(contact, contactMaterial);
    under.position.y = 0.012;
    this.root.add(this.mesh, under);
    // Nobody is exactly as tall as the next man.
    this.root.scale.setScalar(METRE * (0.97 + (variant % 5) * 0.015));
    this.apply(this.now);
  }

  /** A little above the head, also of a batter who bends over the bat. */
  aboveHead(at: THREE.Vector3): THREE.Vector3 {
    return at.copy(this.root.position).setY(METRE * 1.95);
  }

  wear(team: string): void {
    this.mesh.geometry = bodyOf(this.role, team, this.variant);
  }

  /** Goes to a place. Returns true while the figure is on its way there, and then it faces that way. */
  goTo(x: number, z: number, seconds: number): boolean {
    const [dx, dz] = [x - this.root.position.x, z - this.root.position.z];
    const distance = Math.hypot(dx, dz);
    this.root.position.set(x, 0, z);
    const isWalking = distance > 0.0008 && distance < 1.5 && seconds > 0;
    const speed = isWalking ? distance / METRE / seconds : 0;
    this.speed += (Math.min(9, speed) - this.speed) * Math.min(1, seconds * 12);
    if (!isWalking) return false;
    // A step is longer for somebody who runs, so the feet do not slide.
    this.phase += (distance / METRE) * (4.4 - Math.min(1, this.speed / 6) * 1.9);
    this.face(Math.atan2(dx, dz), seconds, 14);
    return true;
  }

  face(angle: number, seconds: number, quickness = 5): void {
    const turn = Math.atan2(Math.sin(angle - this.root.rotation.y), Math.cos(angle - this.root.rotation.y));
    this.root.rotation.y += turn * Math.min(1, seconds * quickness);
  }

  /** The running step for how fast this figure is. */
  running(): Pose {
    return runPose(this.phase, this.speed);
  }

  /** Moves into a pose, softly. A quickness of 1 is at once. `clock` keeps somebody who waits from standing still. */
  take(next: Pose, quickness: number, clock = 0): void {
    this.now = quickness >= 1 ? next : mixPose(this.now, next, quickness);
    if (clock === 0) return this.apply(this.now);
    const breath = Math.sin(clock * 1.7 + this.variant * 2.1);
    const sway = Math.sin(clock * 0.6 + this.variant * 5.3);
    const { hip, chest, head } = this.now;
    this.apply({
      ...this.now,
      hip: [hip[0] + sway * 0.018, hip[1] + breath * 0.004, hip[2]],
      chest: [chest[0] + breath * 0.014, chest[1] + sway * 0.05, chest[2]],
      head: [head[0], head[1] + sway * 0.12, head[2]],
    });
  }

  private apply(next: Pose): void {
    const { bones } = this;
    const turn = (bone: THREE.Bone, [x, y, z]: Vec) => bone.quaternion.setFromEuler(euler.set(x, y, z));
    bones.hips.position.set(...next.hip);
    turn(bones.hips, next.hipTurn);
    turn(bones.chest, next.chest);
    turn(bones.head, next.head);
    v.chest.copy(bones.chest.position).applyQuaternion(bones.hips.quaternion).add(bones.hips.position);
    q.chest.copy(bones.hips.quaternion).multiply(bones.chest.quaternion);

    let { handR, handL } = next;
    if (this.role === "batter") {
      const [grip, blade] = [v.x.set(...next.grip), v.y.set(...next.blade).normalize()];
      const alongBat = (far: number): Vec => [
        grip.x + blade.x * far,
        grip.y + blade.y * far,
        grip.z + blade.z * far,
      ];
      // One hand is enough to carry it.
      const hasBothHands = next.grip[0] > -0.235;
      // The wrist is behind the hand that holds.
      const wrist = ([x, y, z]: Vec): Vec => [x - 0.02, y + 0.045, z - 0.045];
      if (hasBothHands) handL = wrist(alongBat(0.03));
      handR = wrist(alongBat(hasBothHands ? 0.15 : 0.03));
      bones.bat.position.set(...next.grip);
      v.y.negate();
      // The face of the bat looks at the bowler, who is on the left of a right-hander.
      v.z.set(0.92, 0.1, 0.38).addScaledVector(v.y, -v.z.dot(v.y)).normalize();
      v.x.crossVectors(v.y, v.z);
      bones.bat.quaternion.setFromRotationMatrix(matrix.makeBasis(v.x, v.y, v.z));
    }
    this.reach(bones.armR, bones.foreR, handR, v.chest, q.chest, LENGTHS.arm, [-0.55, -0.35, -0.8]);
    this.reach(bones.armL, bones.foreL, handL, v.chest, q.chest, LENGTHS.arm, [0.55, -0.35, -0.8]);
    const { position: hips, quaternion: hipTurn } = bones.hips;
    this.reach(bones.thighR, bones.shinR, next.footR, hips, hipTurn, LENGTHS.leg, [-0.2, 0.1, 1]);
    this.reach(bones.thighL, bones.shinL, next.footL, hips, hipTurn, LENGTHS.leg, [0.2, 0.1, 1]);
    for (const [foot, shin, thigh, toes] of [
      [bones.footR, bones.shinR, bones.thighR, next.toes[0]],
      [bones.footL, bones.shinL, bones.thighL, next.toes[1]],
    ] as const) {
      // Flat on the grass, whatever the leg does.
      q.back.copy(hipTurn).multiply(thigh.quaternion).multiply(shin.quaternion).invert();
      foot.quaternion.copy(q.back).multiply(q.foot.setFromEuler(euler.set(toes, 0, 0)));
    }
  }

  /** Bends an arm or a leg so that its end is at the target. `from` and `turned` say how the body lies. */
  private reach(
    upper: THREE.Bone,
    lower: THREE.Bone,
    to: Vec,
    from: THREE.Vector3,
    turned: THREE.Quaternion,
    [a, b]: readonly [number, number],
    towards: Vec,
  ): void {
    q.back.copy(turned).invert();
    v.target
      .set(...to)
      .sub(from)
      .applyQuaternion(q.back)
      .sub(upper.position);
    const far = THREE.MathUtils.clamp(v.target.length(), Math.abs(a - b) + 0.02, a + b - 0.004);
    v.way.copy(v.target).normalize();
    v.bend.set(...towards).applyQuaternion(q.back);
    v.bend.addScaledVector(v.way, -v.bend.dot(v.way)).normalize();
    const cos = (a * a + far * far - b * b) / (2 * a * far);
    v.joint
      .copy(v.way)
      .multiplyScalar(cos * a)
      .addScaledVector(v.bend, Math.sqrt(Math.max(0, 1 - cos * cos)) * a);
    upper.quaternion.setFromUnitVectors(DOWN, v.bend.copy(v.joint).normalize());
    v.target
      .copy(v.way)
      .multiplyScalar(far)
      .sub(v.joint)
      .applyQuaternion(q.back.copy(upper.quaternion).invert());
    lower.quaternion.setFromUnitVectors(DOWN, v.target.normalize());
  }
}
