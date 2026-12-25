import * as THREE from "three";

/**
 * The shape of a cricketer, in metres, standing with the arms down. It is one skin over a set of bones, so
 * knees and elbows bend smoothly, and one player costs the graphics chip one drawing step.
 */
export type Role = "fielder" | "keeper" | "batter" | "umpire";

export const BONES = [
  ...["hips", "chest", "head", "armR", "foreR", "armL", "foreL"],
  ...["thighR", "shinR", "footR", "thighL", "shinL", "footL", "bat"],
] as const;
export type Bone = (typeof BONES)[number];
const indexOf = (bone: Bone) => BONES.indexOf(bone);

/** Where each joint is when the figure stands, and which bone it hangs on. */
export const JOINTS: Record<Bone, { at: [number, number, number]; parent: Bone | null }> = {
  hips: { at: [0, 0.95, 0], parent: null },
  chest: { at: [0, 1.04, 0], parent: "hips" },
  head: { at: [0, 1.53, 0.005], parent: "chest" },
  // The figure looks along z, so its right hand is on the negative side of x.
  armR: { at: [-0.185, 1.43, 0], parent: "chest" },
  foreR: { at: [-0.185, 1.14, 0], parent: "armR" },
  armL: { at: [0.185, 1.43, 0], parent: "chest" },
  foreL: { at: [0.185, 1.14, 0], parent: "armL" },
  thighR: { at: [-0.095, 0.92, 0], parent: "hips" },
  shinR: { at: [-0.095, 0.48, 0], parent: "thighR" },
  footR: { at: [-0.095, 0.08, 0], parent: "shinR" },
  thighL: { at: [0.095, 0.92, 0], parent: "hips" },
  shinL: { at: [0.095, 0.48, 0], parent: "thighL" },
  footL: { at: [0.095, 0.08, 0], parent: "shinL" },
  bat: { at: [0, 0, 0], parent: null },
};

interface Ring {
  /** The middle of this slice, and how wide and deep it is. */
  at: [x: number, y: number, z: number];
  wide: number;
  deep: number;
  color: THREE.Color;
  /** One bone, or two that share this slice of skin. */
  bones: [Bone] | [Bone, Bone, number];
  /** The colour at the sides of the body, such as the panel of a shirt. */
  side?: THREE.Color;
}

const SIDES = 14;

class Skin {
  private readonly place: number[] = [];
  private readonly color: number[] = [];
  private readonly bone: number[] = [];
  private readonly weight: number[] = [];
  private readonly index: number[] = [];

  /** A closed skin over the slices, from the first to the last one. */
  tube(slices: Ring[]): void {
    // Always upwards, so that the outside of the skin is the outside.
    const rings = slices[0]!.at[1] < slices.at(-1)!.at[1] ? slices : [...slices].reverse();
    const start = this.place.length / 3;
    for (const ring of rings) {
      for (let side = 0; side < SIDES; side++) {
        const angle = (side / SIDES) * Math.PI * 2;
        const [x, z] = [Math.cos(angle), Math.sin(angle)];
        const color = ring.side && Math.abs(x) > 0.86 ? ring.side : ring.color;
        this.point(ring.at[0] + x * ring.wide, ring.at[1], ring.at[2] + z * ring.deep, color, ring.bones);
      }
    }
    for (let ring = 0; ring < rings.length - 1; ring++) {
      for (let side = 0; side < SIDES; side++) {
        const next = (side + 1) % SIDES;
        const [a, b] = [start + ring * SIDES + side, start + ring * SIDES + next];
        this.index.push(a, a + SIDES, b, b, a + SIDES, b + SIDES);
      }
    }
    for (const [ring, isFirst] of [
      [0, true],
      [rings.length - 1, false],
    ] as const) {
      const { at, color, bones } = rings[ring]!;
      const middle = this.point(...at, color, bones);
      for (let side = 0; side < SIDES; side++) {
        const [a, b] = [start + ring * SIDES + side, start + ring * SIDES + ((side + 1) % SIDES)];
        if (isFirst) this.index.push(middle, a, b);
        else this.index.push(middle, b, a);
      }
    }
  }

  /** Any other shape, which hangs on one bone. */
  solid(shape: THREE.BufferGeometry, color: THREE.Color, bone: Bone): void {
    const start = this.place.length / 3;
    const { position } = shape.attributes;
    for (let i = 0; i < position!.count; i++)
      this.point(position!.getX(i), position!.getY(i), position!.getZ(i), color, [bone]);
    const { index } = shape;
    for (let i = 0; i < (index?.count ?? position!.count); i++)
      this.index.push(start + (index ? index.getX(i) : i));
    shape.dispose();
  }

  private point(x: number, y: number, z: number, color: THREE.Color, bones: Ring["bones"]): number {
    this.place.push(x, y, z);
    this.color.push(color.r, color.g, color.b);
    const [one, two, share = 0] = bones;
    this.bone.push(indexOf(one), indexOf(two ?? one), 0, 0);
    this.weight.push(1 - share, share, 0, 0);
    return this.place.length / 3 - 1;
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.place, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.color, 3));
    geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(this.bone, 4));
    geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(this.weight, 4));
    geometry.setIndex(this.index);
    geometry.computeVertexNormals();
    return geometry;
  }
}

const SKINS = ["#8a5a3c", "#a06a45", "#74482f", "#b98460"];
const paint = (color: string) => new THREE.Color(color);
const mixed = (color: string, other: string, share: number) => paint(color).lerp(paint(other), share);

/** `variant` changes the skin, so that a team is not eleven times the same man. */
export function createBody(role: Role, team: string, variant: number): THREE.BufferGeometry {
  const isUmpire = role === "umpire";
  const skin = paint(SKINS[variant % SKINS.length]!);
  const shirt = isUmpire ? paint("#b9c4d2") : mixed(team, "#10131c", 0.22);
  const panel = isUmpire ? shirt : mixed(team, "#141d33", 0.88);
  const trousers = isUmpire ? paint("#1a1c22") : mixed(team, "#141d33", 0.93);
  const white = paint("#d8d8d2");
  const dark = paint("#15161a");
  const hair = paint("#16100c");
  const body = new Skin();

  body.tube(
    (
      [
        [0.83, 0.1, 0.085, trousers, ["hips"]],
        [0.87, 0.158, 0.118, trousers, ["hips"]],
        [0.94, 0.168, 0.124, trousers, ["hips"]],
        [0.965, 0.166, 0.122, trousers, ["hips"]],
        // The shirt hangs over the belt.
        [0.955, 0.176, 0.131, shirt, ["hips"]],
        [1.03, 0.162, 0.12, shirt, ["hips", "chest", 0.5]],
        [1.12, 0.163, 0.118, shirt, ["chest"]],
        [1.24, 0.179, 0.126, shirt, ["chest"]],
        [1.35, 0.192, 0.126, shirt, ["chest"]],
        [1.42, 0.185, 0.112, shirt, ["chest"]],
        [1.47, 0.128, 0.088, shirt, ["chest"]],
        [1.5, 0.072, 0.068, panel, ["chest"]],
        [1.505, 0.056, 0.058, skin, ["chest"]],
        [1.56, 0.054, 0.056, skin, ["chest", "head", 0.6]],
        [1.6, 0.05, 0.055, skin, ["head"]],
      ] as [number, number, number, THREE.Color, Ring["bones"]][]
    ).map(([y, wide, deep, color, bones]) => ({
      ...{ at: [0, y, 0], wide, deep, color, bones },
      side: color === shirt ? panel : undefined,
    })),
  );

  for (const [sign, arm, fore] of [
    [-1, "armR", "foreR"],
    [1, "armL", "foreL"],
  ] as const) {
    const x = 0.185 * sign;
    const hasGloves = role === "batter" || role === "keeper";
    const glove = role === "keeper" ? mixed(team, "#d9d9d9", 0.35) : white;
    const hand = hasGloves ? glove : skin;
    const big = role === "keeper" ? 1.75 : role === "batter" ? 1.4 : 1;
    body.tube(
      (
        [
          [1.475, 0.03, 0.045, shirt, ["chest", arm, 0.5], -0.045],
          [1.455, 0.062, 0.066, shirt, ["chest", arm, 0.6], -0.02],
          [1.41, 0.068, 0.068, shirt, [arm], 0],
          [1.33, 0.062, 0.064, shirt, [arm], 0],
          [1.22, 0.062, 0.064, shirt, [arm], 0],
          [1.215, 0.05, 0.05, panel, [arm], 0],
          [1.212, 0.043, 0.045, skin, [arm], 0],
          [1.175, 0.041, 0.043, skin, [arm, fore, 0.25], 0],
          [1.14, 0.041, 0.043, skin, [arm, fore, 0.5], 0],
          [1.105, 0.043, 0.044, skin, [arm, fore, 0.75], 0],
          [1.05, 0.042, 0.042, skin, [fore], 0],
          [0.96, 0.034, 0.034, skin, [fore], 0],
          [0.885, 0.027, 0.029, skin, [fore], 0],
          [0.88, 0.03 * big, 0.031 * big, hand, [fore], 0],
          [0.83, 0.024 * big, 0.043 * big, hand, [fore], 0],
          [0.78, 0.022 * big, 0.044 * big, hand, [fore], 0],
          [0.735, 0.017 * big, 0.034 * big, hand, [fore], 0],
          [0.71, 0.008 * big, 0.016 * big, hand, [fore], 0],
        ] as [number, number, number, THREE.Color, Ring["bones"], number][]
      ).map(([y, wide, deep, color, bones, inward]) => ({
        ...{ at: [x + inward * sign, y, 0], wide, deep, color, bones },
      })),
    );
  }

  for (const [sign, thigh, shin, foot] of [
    [-1, "thighR", "shinR", "footR"],
    [1, "thighL", "shinL", "footL"],
  ] as const) {
    const x = 0.095 * sign;
    body.tube(
      (
        [
          [0.95, 0.07, 0.08, ["hips"]],
          [0.9, 0.092, 0.108, ["hips", thigh, 0.6]],
          [0.8, 0.09, 0.101, [thigh]],
          [0.66, 0.078, 0.086, [thigh]],
          [0.54, 0.065, 0.07, [thigh, shin, 0.2]],
          [0.48, 0.061, 0.066, [thigh, shin, 0.5]],
          [0.42, 0.061, 0.066, [thigh, shin, 0.8]],
          [0.32, 0.062, 0.07, [shin]],
          [0.2, 0.056, 0.062, [shin]],
          [0.1, 0.057, 0.064, [shin]],
          [0.075, 0.056, 0.063, [shin]],
        ] as [number, number, number, Ring["bones"]][]
      ).map(([y, wide, deep, bones]) => ({ at: [x, y, 0], wide, deep, color: trousers, bones })),
    );
    const shoe = new THREE.SphereGeometry(1, 12, 8).scale(0.046, 0.045, 0.142).translate(x, 0.048, 0.052);
    body.solid(shoe, isUmpire ? dark : white, foot);
    body.solid(new THREE.BoxGeometry(0.086, 0.022, 0.27).translate(x, 0.014, 0.05), dark, foot);
    if (role === "batter" || role === "keeper") {
      // Pads: a shield before the shin, with rolls at the knee.
      const pad = new THREE.CylinderGeometry(0.094, 0.08, 0.4, 12, 1, false, -1.9, 3.8)
        .scale(1, 1, 1.05)
        .translate(x, 0.27, 0.008);
      body.solid(pad, white, shin);
      for (const y of [0.45, 0.5, 0.55]) {
        const roll = new THREE.CapsuleGeometry(0.03, 0.12, 3, 8).rotateZ(Math.PI / 2).translate(x, y, 0.075);
        body.solid(roll, white, y > 0.5 ? thigh : shin);
      }
    }
  }

  const ball = (r: number, sx: number, sy: number, sz: number, y: number, z: number) =>
    new THREE.SphereGeometry(r, 16, 12).scale(sx, sy, sz).translate(0, y, z);
  body.solid(ball(0.1, 0.78, 1.1, 0.95, 1.675, 0.012), skin, "head");
  body.solid(ball(0.066, 0.86, 0.72, 0.95, 1.6, 0.03), skin, "head");
  body.solid(ball(0.017, 0.75, 1.3, 1.1, 1.655, 0.108), skin, "head");
  for (const x of [-0.078, 0.078])
    body.solid(ball(0.022, 0.45, 1.2, 0.8, 1.66, 0.002).translate(x, 0, 0), skin, "head");
  if (variant % 3 === 0) body.solid(ball(0.068, 0.9, 0.66, 0.96, 1.592, 0.031), hair, "head");
  body.solid(ball(0.1, 0.82, 0.95, 0.95, 1.695, -0.014), hair, "head");

  const cover = role === "batter" || role === "keeper" ? "helmet" : isUmpire ? "hat" : "cap";
  const top = isUmpire ? paint("#e4e0d4") : mixed(team, "#16203a", 0.86);
  const dome = (r: number, sy: number, y: number, z: number) =>
    new THREE.SphereGeometry(r, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2)
      .scale(0.88, sy, 1.06)
      .translate(0, y, z);
  if (cover === "helmet") {
    body.solid(dome(0.128, 1.05, 1.685, -0.004), top, "head");
    body.solid(
      new THREE.CylinderGeometry(0.128, 0.122, 0.09, 18, 1, true, 1.1, Math.PI * 2 - 2.2)
        .scale(0.88, 1, 1.06)
        .translate(0, 1.645, -0.004),
      top,
      "head",
    );
    body.solid(
      new THREE.CylinderGeometry(0.1, 0.1, 0.012, 16).scale(0.95, 1, 0.8).translate(0, 1.692, 0.085),
      top,
      "head",
    );
    for (const y of [1.655, 1.63, 1.605, 1.58])
      body.solid(
        new THREE.TorusGeometry(0.108, 0.0042, 5, 14, Math.PI * 0.84)
          .rotateX(Math.PI / 2)
          .rotateY(-Math.PI * 0.08)
          .translate(0, y, 0.028),
        dark,
        "head",
      );
  } else {
    body.solid(dome(0.108, 0.86, 1.698, -0.004), top, "head");
    body.solid(
      cover === "hat"
        ? new THREE.CylinderGeometry(0.175, 0.185, 0.012, 20).translate(0, 1.7, 0)
        : new THREE.CylinderGeometry(0.082, 0.082, 0.01, 16).scale(0.95, 1, 1.05).translate(0, 1.7, 0.098),
      top,
      "head",
    );
  }

  if (role === "batter") {
    const willow = paint("#cfae78");
    const grip = paint("#1c2536");
    body.solid(new THREE.CylinderGeometry(0.017, 0.018, 0.3, 10).translate(0, -0.15, 0), grip, "bat");
    body.solid(
      new THREE.CylinderGeometry(0.02, 0.052, 0.07, 4, 1).scale(1, 1, 0.42).translate(0, -0.32, 0),
      willow,
      "bat",
    );
    body.solid(new THREE.BoxGeometry(0.108, 0.52, 0.034).translate(0, -0.6, 0), willow, "bat");
    // The spine at the back, and the maker's mark in front. The mark is our own colour and no real brand.
    body.solid(
      new THREE.CylinderGeometry(0.03, 0.03, 0.46, 3).scale(1.1, 1, 0.6).translate(0, -0.61, -0.02),
      willow,
      "bat",
    );
    body.solid(
      new THREE.BoxGeometry(0.082, 0.2, 0.004).translate(0, -0.47, 0.018),
      mixed(team, "#a01830", 0.4),
      "bat",
    );
  }
  return body.build();
}
