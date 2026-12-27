import * as THREE from "three";
import { createRng } from "@krikbuzz/shared";
import {
  BATTER,
  BOWLER,
  FIELDERS,
  GLASS_BEFORE_END,
  HIT_AT,
  KEEPER,
  movesOf,
  PARTNER,
  PITCH_END,
  returnsAt,
  SLOW_MOTION,
  type Place,
  type Play,
  type Step,
} from "../lib/ground";
import { createArena, SIZE, type Arena } from "./arena";
import { bowlPose, Figure, METRE, poseAt, POSES, type Pose } from "./figures";

export const VIEWS = ["tv", "bowler", "batter", "drone", "auto", "free"] as const;
export type CameraView = (typeof VIEWS)[number];

/** A right-hander stands with his left shoulder to the bowler. */
const SIDE_ON = -Math.PI / 2;
const INK = "#0b1020";
const LAMP = "#ffc53d";
const PINK = "#ff4d7e";

const COLD = new THREE.Color("#f3f6ff");
const HAND = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
/** A phone reports how it lies on a table. This turns that into how somebody looks through it. */
const THROUGH_THE_SCREEN = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);
/** Between the eyes. A little more than in real life, because the players are far away. */
const EYES_APART = 0.14;

/** From the distances of `lib/ground` to the 3D world, where the far side has a negative z. */
const toWorld = ({ x, z, h }: Place) => new THREE.Vector3(x * SIZE, h * SIZE + 0.1, -z * SIZE);

/** Where something is at this moment. */
function placeAt(steps: Step[], time: number): Place {
  const next = steps.findIndex((step) => step.at > time);
  if (next === 0) return steps[0]!.place;
  if (next === -1) return steps.at(-1)!.place;
  const [a, b] = [steps[next - 1]!, steps[next]!];
  const share = (time - a.at) / (b.at - a.at);
  const mix = (from: number, to: number) => from + (to - from) * share;
  return {
    x: mix(a.place.x, b.place.x),
    z: mix(a.place.z, b.place.z),
    h: mix(a.place.h, b.place.h),
  };
}

/** Where the bowler is, with a run-up that fits between two balls. */
const FOLLOW: Place = { x: -0.075, z: -PITCH_END + 0.13, h: 0 };
const MARK: Place = { x: -0.06, z: -PITCH_END - 0.24, h: 0 };
const RUN_UP_MS = 700;

/** Slower than this over two seconds, the picture gets less sharp, and in the end the flat ground takes over. */
const SLOW_FRAME_MS = 34;
const SHARPNESS = [1.6, 1, 0.7];
const SPARKS = 420;
/** The camera looks this far ahead of the ball. It makes up for its own weight. */
const LEAD_MS = 95;

/** Null when it is not in the picture. */
type ScreenPlace = { x: number; y: number } | null;

/**
 * The stadium in 3D. It only draws: what happens comes from `planPlay`, the same plan that moves the flat
 * ground, so both always show the stored ball.
 */
export class StadiumScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(36, 1, 0.1, 300);
  private readonly arena: Arena;
  private readonly ball: THREE.Mesh;
  private readonly ballGlow: THREE.Sprite;
  private tracer: THREE.Mesh | null = null;
  private readonly players: Record<"bowler" | "batter" | "partner" | "keeper", Figure>;
  private readonly fielders: Map<string, Figure>;
  private readonly umpire: Figure;
  private readonly sky = new THREE.HemisphereLight("#cdd9f2", "#4c5a34", 0.9);
  /** The tower that throws the shadows. */
  private readonly key = new THREE.DirectionalLight("#fff4e2", 3.1);
  private readonly stumps: {
    mesh: THREE.Mesh;
    home: THREE.Vector3;
    spin: THREE.Vector3;
    push: THREE.Vector3;
  }[] = [];
  private readonly sparks: THREE.Points;
  private readonly sparkUniforms = {
    uAge: { value: 9 },
    uAt: { value: new THREE.Vector3() },
    uScale: { value: 600 },
  };

  private afterDraw: (() => void) | null = null;
  private play: Play | null = null;
  private moves: ReturnType<typeof movesOf> | null = null;
  /** The time in the stadium. It runs slower than a real clock during a replay in slow motion. */
  private clock = 0;
  private hasSlowMotion = false;
  private startedAt = 0;
  private runInAt = 1_500;
  /** Not when somebody is caught. */
  private breaksStumps = false;
  private isLit = false;
  private cheer = 0;
  private night = 0;
  private view: CameraView = "tv";
  private turn = 0;
  private readonly lean = new THREE.Vector2();
  /** Where the fan has put the camera that they steer: around the ground, up, and away from it. */
  private readonly orbit = { around: 0.5, up: 0.42, far: 15 };
  /** In 9D and in a headset the fan looks around from one seat, with the phone or with a finger. */
  private isLookingAround = false;
  private readonly glance = { x: 0, y: 0 };
  private head: THREE.Quaternion | null = null;
  /** The way the phone pointed at first. That is the way to the pitch. */
  private headStart: number | null = null;
  private stereo: THREE.StereoCamera | null = null;
  private ballLeaves = false;
  private shake = 0;
  private readonly look = new THREE.Vector3(0, 0.5, 0);
  private readonly spot = new THREE.Vector3(-14, 22, 40);
  private frame = 0;
  private last = 0;
  private slow = { frames: 0, time: 0 };
  private sharpness = 0;
  private pointScale = 600;
  private size = { width: 1, height: 1, right: 0, bottom: 0 };

  constructor(
    canvas: HTMLCanvasElement,
    colors: { batting: string; fielding: string; stands: [string, string] },
    isPhone: boolean,
    private readonly onTooSlow: () => void,
  ) {
    // A computer without a graphics chip would draw this with its processor. The flat ground suits it better.
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, failIfMajorPerformanceCaveat: true });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.3;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.arena = createArena(colors.stands, isPhone ? 15_000 : 24_000);
    this.scene.add(this.arena.group, this.sky, this.key, this.key.target);
    this.key.position.set(-13, 17, -9);
    this.key.castShadow = true;
    this.key.shadow.mapSize.setScalar(isPhone ? 1024 : 2048);
    Object.assign(this.key.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 4, far: 42 });
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.012;
    this.key.shadow.radius = 3;
    // The other towers. They only take the black out of the shadows.
    for (const [x, z, strength] of [
      [14, -9, 0.8],
      [11, 14, 0.7],
      [-12, 13, 0.55],
    ] as const) {
      const lamp = new THREE.DirectionalLight("#eef3ff", strength);
      lamp.position.set(x, 16, z);
      this.scene.add(lamp);
    }

    let count = 0;
    const place = (
      role: "fielder" | "keeper" | "batter" | "umpire",
      team: string,
      at: Place,
      facing: number,
    ) => {
      const figure = new Figure(role, team, count++);
      const { x, z } = toWorld(at);
      figure.root.position.set(x, 0, z);
      figure.root.rotation.y = facing;
      this.scene.add(figure.root);
      return figure;
    };
    this.players = {
      bowler: place("fielder", colors.fielding, BOWLER, Math.PI),
      batter: place("batter", colors.batting, BATTER, SIDE_ON),
      partner: place("batter", colors.batting, PARTNER, Math.PI),
      keeper: place("keeper", colors.fielding, KEEPER, 0),
    };
    this.umpire = place("umpire", "#ffffff", { x: 0.36, z: PITCH_END - 0.05, h: 0 }, -Math.PI / 2);
    this.fielders = new Map(
      FIELDERS.map(({ zone, home }) => {
        const { x, z } = toWorld(home);
        return [zone, place("fielder", colors.fielding, home, Math.atan2(-x, -z))];
      }),
    );
    this.addStumps();

    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 16, 12),
      new THREE.MeshStandardMaterial({
        color: "#f4f1e8",
        roughness: 0.45,
        emissive: "#f4f1e8",
        emissiveIntensity: 0.35,
      }),
    );
    const halo = document.createElement("canvas");
    halo.width = halo.height = 64;
    const context = halo.getContext("2d")!;
    const light = context.createRadialGradient(32, 32, 2, 32, 32, 32);
    light.addColorStop(0, "#ffffff88");
    light.addColorStop(1, "#ffffff00");
    context.fillStyle = light;
    context.fillRect(0, 0, 64, 64);
    this.ballGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: new THREE.CanvasTexture(halo),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.ballGlow.scale.setScalar(0.34);
    this.ball.castShadow = true;
    this.ball.add(this.ballGlow);
    this.scene.add(this.ball);
    this.ball.visible = false;

    this.sparks = this.createSparks();
    this.scene.add(this.sparks);
    this.calmBoards();
    document.addEventListener("visibilitychange", this.wake);
    this.wake();
  }

  /** Shows one stored ball. Without movement it only shows who bats and how it ended. */
  show(
    play: Play,
    runInAt: number,
    colors: { batting: string; fielding: string },
    isMoving: boolean,
    breaksStumps: boolean,
  ): void {
    this.breaksStumps = breaksStumps;
    this.paint(colors);
    this.play = play;
    this.moves = movesOf(play, runInAt);
    this.runInAt = runInAt;
    this.startedAt = this.clock - (isMoving ? 0 : 60_000);
    this.isLit = !isMoving;
    this.calmBoards();
    for (const { mesh, home } of this.stumps) {
      mesh.position.copy(home);
      mesh.rotation.set(0, 0, mesh.userData.lies ? Math.PI / 2 : 0);
    }
    if (this.tracer) {
      this.scene.remove(this.tracer);
      this.tracer.geometry.dispose();
      (this.tracer.material as THREE.Material).dispose();
      this.tracer = null;
    }
    if (play.line.length > 1) {
      const path = new THREE.CatmullRomCurve3(play.line.map((step) => toWorld(step.place)));
      const color = play.moment === "out" ? PINK : play.moment ? LAMP : "#fff6ea";
      const width = play.moment ? 0.035 : 0.018;
      this.tracer = new THREE.Mesh(
        new THREE.TubeGeometry(path, 60, width, 6),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: play.moment ? 0.8 : 0.45 }),
      );
      this.scene.add(this.tracer);
    }
  }

  /** In a replay everything after the bat is slow, until the ball has got there. */
  setSlowMotion(isOn: boolean): void {
    this.hasSlowMotion = isOn;
  }

  /** What to do after every picture, for the parts that the page draws over it. */
  setAfterDraw(action: (() => void) | null): void {
    this.afterDraw = action;
  }

  setScreen(lines: Parameters<Arena["setScreen"]>[0]): void {
    this.arena.setScreen(lines);
  }

  /** 0 is sunset, at the start of the match. 1 is night, at its end. */
  setNight(share: number): void {
    this.night = share;
  }

  setView(view: CameraView): void {
    this.view = view;
    this.turn = 0;
    this.glance.x = this.glance.y = 0;
    this.headStart = null;
  }

  /** "9d" looks around from a seat, and "vr" does it with a picture for each eye. */
  setMode(mode: "3d" | "9d" | "vr"): void {
    this.isLookingAround = mode !== "3d";
    this.arena.uniforms.uInside.value = this.isLookingAround ? 1 : 0;
    this.glance.x = this.glance.y = 0;
    this.head = this.headStart = null;
    this.stereo = mode === "vr" ? new THREE.StereoCamera() : null;
    if (this.stereo) {
      this.stereo.aspect = 0.5;
      this.stereo.eyeSep = EYES_APART;
    }
    this.renderer.setScissorTest(mode === "vr");
    this.resize(this.size);
  }

  /** The angles of the phone, in degrees, and how far its picture is turned from the way it is built. */
  turnHead(
    { alpha, beta, gamma }: { alpha: number; beta: number; gamma: number },
    screenAngle: number,
  ): void {
    const rad = THREE.MathUtils.degToRad;
    const next = new THREE.Quaternion()
      .setFromEuler(new THREE.Euler(rad(beta), rad(alpha), -rad(gamma), "YXZ"))
      .multiply(THROUGH_THE_SCREEN)
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -rad(screenAngle)));
    if (this.head) this.head.slerp(next, 0.4);
    else this.head = next;
  }

  /** A drag turns the camera around the ground. The free camera also goes up and down, and 9D looks around. */
  drag(x: number, y: number): void {
    if (this.isLookingAround) {
      this.glance.x += x * 0.004;
      this.glance.y = THREE.MathUtils.clamp(this.glance.y + y * 0.004, -0.9, 0.9);
    } else if (this.view === "free") {
      this.orbit.around -= x * 0.006;
      this.orbit.up = THREE.MathUtils.clamp(this.orbit.up + y * 0.005, 0.06, 1.45);
    } else this.turn -= x * 0.005;
  }

  /** Above 1 comes closer. Only the free camera does it. */
  zoom(by: number): void {
    this.orbit.far = THREE.MathUtils.clamp(this.orbit.far / by, 3, 30);
  }

  /** The camera leans a little towards the pointer. Both values go from -1 to 1. */
  leanTo(x: number, y: number): void {
    this.lean.set(x, y);
  }

  /** `right` and `bottom` are covered by other parts of the page, so the match moves out of their way. */
  resize(size: { width: number; height: number; right: number; bottom: number }): void {
    this.size = size;
    const { width, height, right, bottom } = size;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, SHARPNESS[this.sharpness]!));
    this.renderer.setSize(width, height, false);
    this.renderer.setViewport(0, 0, width, height);
    this.camera.aspect = width / height;
    this.camera.setViewOffset(width, height, right / 2, bottom / 2, width, height);
    this.camera.updateProjectionMatrix();
    this.pointScale = height * this.renderer.getPixelRatio() * 1.55;
  }

  /** True when an effect over the page takes over the ball of a six, so that there are never two. */
  setBallLeaves(leaves: boolean): void {
    this.ballLeaves = leaves;
  }

  /**
   * Where the striker and the bowler are, while they get ready: for the ball that is shown until it is hit,
   * and then for the next one. After the hit everybody runs, and names would only be in the way.
   */
  namePlaces(): { isNext: boolean; striker: ScreenPlace; bowler: ScreenPlace } | null {
    const time = this.clock - this.startedAt;
    const isNext = time > this.runInAt;
    if (!this.play || this.stereo || (time > HIT_AT && !isNext)) return null;
    const place = (figure: Figure): ScreenPlace => {
      const at = figure.aboveHead(new THREE.Vector3()).project(this.camera);
      if (Math.abs(at.x) > 0.95 || Math.abs(at.y) > 0.9 || at.z > 1) return null;
      return { x: ((at.x + 1) / 2) * this.size.width, y: ((1 - at.y) / 2) * this.size.height };
    };
    const [striker, bowler] = [place(this.players.batter), place(this.players.bowler)];
    // From far away the two names would lie on each other.
    const touch =
      striker && bowler && Math.abs(striker.x - bowler.x) < 90 && Math.abs(striker.y - bowler.y) < 28;
    return { isNext, striker, bowler: touch ? null : bowler };
  }

  /** Where the ball is on the screen, for the effects that are drawn over the page. */
  ballOnScreen(): { x: number; y: number } {
    const at = this.ball.position.clone().project(this.camera);
    return { x: ((at.x + 1) / 2) * this.size.width, y: ((1 - at.y) / 2) * this.size.height };
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    document.removeEventListener("visibilitychange", this.wake);
    this.scene.traverse((each) => {
      if (!(each instanceof THREE.Mesh || each instanceof THREE.Points)) return;
      each.geometry.dispose();
      for (const material of [each.material].flat() as THREE.MeshBasicMaterial[]) {
        material.map?.dispose();
        material.dispose();
      }
    });
    this.renderer.dispose();
  }

  /** Nothing is drawn while the page is hidden. */
  private readonly wake = (): void => {
    cancelAnimationFrame(this.frame);
    this.last = performance.now();
    if (!document.hidden) this.frame = requestAnimationFrame(this.draw);
  };

  private readonly draw = (now: number): void => {
    this.frame = requestAnimationFrame(this.draw);
    const passed = now - this.last;
    const step = Math.min(100, passed);
    this.last = now;
    if (this.isTooSlow(step)) return;
    const pace = this.paceNow();
    this.clock += passed * pace;
    const seconds = (step * pace) / 1000;
    const { uniforms, boards } = this.arena;
    uniforms.uTime.value = now / 1000;
    uniforms.uNight.value += (this.night - uniforms.uNight.value) * Math.min(1, seconds * 2);
    // At dusk the sky still helps. At night all the light comes from the towers.
    const night = uniforms.uNight.value;
    this.sky.intensity = 1.2 - night * 0.55;
    this.key.color.set("#ffe2bd").lerp(COLD, night);
    this.cheer = Math.max(0, this.cheer - seconds * 0.4);
    uniforms.uCheer.value = Math.min(1, this.cheer);
    boards.offset.x = (now / 60_000) % 1;
    this.arena.turnScreen(seconds);
    this.sparkUniforms.uAge.value += seconds;

    const time = this.clock - this.startedAt;
    if (this.play && this.moves) this.movePlay(this.play, this.moves, time, seconds);
    this.moveCamera(time, now, seconds);
    this.render();
    this.afterDraw?.();
  };

  private paceNow(): number {
    const time = this.clock - this.startedAt;
    const isSlow = this.hasSlowMotion && this.play && time > HIT_AT - 80 && time < this.play.endsAt + 250;
    return isSlow ? SLOW_MOTION : 1;
  }

  private render(): void {
    const { renderer, scene, camera, stereo } = this;
    // Fans and sparks are points, so the lens does not make them bigger by itself. 30 degrees is the usual one.
    const lens = Math.tan(Math.PI / 12) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    this.arena.uniforms.uScale.value = this.pointScale * lens;
    this.sparkUniforms.uScale.value = this.pointScale * Math.min(1, lens);
    const { width, height } = this.size;
    if (!stereo) return renderer.render(scene, camera);
    camera.updateMatrixWorld();
    stereo.update(camera);
    const half = width / 2;
    for (const [eye, x] of [
      [stereo.cameraL, 0],
      [stereo.cameraR, half],
    ] as const) {
      renderer.setViewport(x, 0, half, height);
      renderer.setScissor(x, 0, half, height);
      renderer.render(scene, eye);
    }
  }

  private movePlay(play: Play, moves: NonNullable<typeof this.moves>, time: number, seconds: number): void {
    this.movePlayers(play, moves, time, seconds);

    const end = play.steps.at(-1)!.at;
    // Where nobody recorded the direction, the ball is seen only on its way to the bat.
    const isLeaving = this.ballLeaves && time > end - GLASS_BEFORE_END - 200;
    this.ball.visible = time < end + 900 && !isLeaving && (play.isTracked || time < HIT_AT);
    const [release, bounce] = play.steps;
    if (bounce && time < bounce.at) {
      // From the hand of the bowler, who is taller here than in the flat picture.
      const share = Math.max(0, (time - release!.at) / (bounce.at - release!.at));
      const { x, z } = toWorld(BOWLER);
      this.ball.position.lerpVectors(HAND.set(x - 0.1, 0.97, z - 0.02), toWorld(bounce.place), share);
      this.ball.position.y += Math.sin(share * Math.PI) * 0.06;
    } else this.ball.position.copy(toWorld(placeAt(play.steps, time)));
    // From far away a real ball would be a speck, so it never gets smaller than this part of the picture.
    const lens = 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    this.ball.scale.setScalar(Math.max(1, this.camera.position.distanceTo(this.ball.position) * lens * 0.2));
    if (this.tracer) {
      const share = THREE.MathUtils.clamp((time - HIT_AT) / (end - HIT_AT), 0, 1);
      const { geometry } = this.tracer;
      // Whole rings of the tube only.
      geometry.setDrawRange(0, Math.floor(share * 60) * 36);
    }

    if (!this.isLit && play.moment && time >= play.endsAt - 120) {
      this.isLit = true;
      this.celebrate(play, end);
    }
    if (this.breaksStumps && time >= play.endsAt && time < play.endsAt + 1_600) {
      for (const { mesh, spin, push } of this.stumps) {
        const age = (time - play.endsAt) / 1000;
        if (mesh.position.y <= 0.03 && age > 0.2) continue;
        mesh.position.x += push.x * seconds;
        mesh.position.y = Math.max(0.03, mesh.position.y + (push.y - 9 * age) * seconds);
        mesh.position.z += push.z * seconds;
        mesh.rotation.x += spin.x * seconds;
        mesh.rotation.z += spin.z * seconds;
      }
    }
  }

  private movePlayers(
    play: Play,
    moves: NonNullable<typeof this.moves>,
    time: number,
    seconds: number,
  ): void {
    const { bowler, batter, partner, keeper } = this.players;
    const clock = this.clock / 1000;
    const soft = 1 - Math.exp(-seconds * 11);
    const isOver = time > play.endsAt;
    const isOut = play.moment === "out" && isOver && time < play.endsAt + 1_500;
    const ball = this.ball.position;
    /** Runs, or takes this pose when there is nowhere to go. */
    const move = (figure: Figure, steps: Step[], home: Place, waiting: Pose, facing: number) => {
      const { x, z } = toWorld(steps.length > 0 ? placeAt(steps, time) : home);
      if (figure.goTo(x, z, seconds) && figure.speed > 0.5) return figure.take(figure.running(), soft * 1.4);
      figure.face(facing, seconds);
      figure.take(waiting, soft, clock);
    };
    const toBall = (figure: Figure) =>
      Math.atan2(ball.x - figure.root.position.x, ball.z - figure.root.position.z);

    // The bowler: lets the ball go at 0, runs on, walks back, and runs in for the next one.
    const { runInAt } = this;
    const run: Step[] = [
      { at: 0, place: BOWLER },
      { at: 520, place: FOLLOW },
      { at: 800, place: FOLLOW },
      { at: runInAt, place: MARK },
      { at: runInAt + RUN_UP_MS, place: BOWLER },
    ];
    const toRelease = time < 700 ? time : time - runInAt - RUN_UP_MS;
    const isBowling = toRelease > -190 && toRelease < 380 && time < runInAt + RUN_UP_MS + 60;
    if (isBowling) {
      const { x, z } = toWorld(placeAt(run, time));
      bowler.goTo(x, z, seconds);
      bowler.face(Math.PI, seconds, 20);
      bowler.take(
        bowlPose(toRelease < 0 ? toRelease / 75 : Math.min(2.4, toRelease / 115)),
        Math.min(1, soft * 3),
      );
    } else move(bowler, run, BOWLER, isOut ? POSES.cheer : POSES.stand, isOut ? 0 : Math.PI);

    // The batter: lifts the bat, hits or blocks, and then runs or gets ready again.
    const hasHit = play.line.length > 1 || play.moment === "four" || play.moment === "six";
    const stroke = poseAt(
      hasHit
        ? [
            [0, POSES.lift],
            [HIT_AT - 110, POSES.lift],
            [HIT_AT - 45, POSES.down],
            [HIT_AT, POSES.hit],
            [HIT_AT + 170, POSES.through],
            [HIT_AT + 700, POSES.through],
            [HIT_AT + 1_100, POSES.stance],
          ]
        : [
            [0, POSES.lift],
            [HIT_AT - 90, POSES.lift],
            [HIT_AT, POSES.block],
            [HIT_AT + 500, POSES.block],
            [HIT_AT + 900, POSES.stance],
          ],
      time,
    );
    const isInStroke = time < HIT_AT + 130 || moves.batter.length === 0;
    move(batter, isInStroke ? [] : moves.batter, BATTER, time > runInAt + 350 ? POSES.lift : stroke, SIDE_ON);
    // Without a soft start, or the bat would come after the ball.
    if (isInStroke && time < HIT_AT + 300) batter.take(stroke, 1);
    move(partner, moves.partner, PARTNER, POSES.stand, Math.PI);

    keeper.face(isOver ? toBall(keeper) : 0, seconds);
    const missed = !hasHit && time > HIT_AT + 40 && time < HIT_AT + 700;
    keeper.take(
      isOut ? POSES.cheer : missed ? POSES.take : time > 1_300 || time < HIT_AT ? POSES.crouch : POSES.stand,
      soft,
      clock,
    );
    for (const { zone, home } of FIELDERS) {
      const fielder = this.fielders.get(zone)!;
      const { x, z } = toWorld(home);
      const isWaiting = time > runInAt || time < HIT_AT + 350;
      const watches = time > HIT_AT && time < play.endsAt + 500 && this.ball.visible;
      move(
        fielder,
        zone === play.fielder ? moves.fielder : [],
        home,
        isOut && zone === play.fielder ? POSES.cheer : isWaiting ? POSES.ready : POSES.stand,
        watches ? toBall(fielder) : Math.atan2(-x, -z),
      );
    }
    this.umpire.take(POSES.stand, soft, clock);
  }

  private celebrate(play: Play, end: number): void {
    const { moment } = play;
    this.cheer = moment === "six" ? 2 : 1.5;
    // Not in a headset, where a picture that shakes by itself makes people sick.
    if (this.isLookingAround && !this.stereo) this.shake = 1;
    if (moment === "six") this.arena.setBoards("SIX!  MAXIMUM", LAMP, INK);
    if (moment === "four") this.arena.setBoards("FOUR!", "#fff6ea", INK);
    if (moment === "out") this.arena.setBoards("WICKET!", PINK, INK);
    if (moment === "six") {
      this.sparkUniforms.uAt.value.copy(
        play.isTracked ? toWorld(placeAt(play.steps, end)) : new THREE.Vector3(0, 6, -14),
      );
      this.sparkUniforms.uAge.value = 0;
    }
  }

  private calmBoards(): void {
    this.arena.setBoards("KRIKBUZZ LIVE", INK, "#e8ecf5");
  }

  /** The view of the bowler until the ball is hit, television while it travels, and from above in between. */
  private bestView(time: number, isFollowing: boolean): CameraView {
    if (isFollowing) return "tv";
    return time < 6_000 ? "bowler" : "drone";
  }

  /**
   * A camera with an operator. Until the ball is hit, it is close on the pitch. Then it turns with the ball,
   * zooms so that the ball and the fielder near it stay in the picture, holds on what happened, and is back at
   * the pitch when the bowler lets the next one go.
   */
  private moveCamera(time: number, now: number, seconds: number): void {
    const { play } = this;
    const isInPlay = play !== null && time > HIT_AT && time < returnsAt(play.endsAt, this.runInAt);
    const isFollowing = isInPlay && play.line.length > 1;
    const view = this.view === "auto" ? this.bestView(time, isFollowing) : this.view;
    const isNarrow = this.size.width / this.size.height < 1.2;
    const isIdle = time > 9_000;
    const spot = new THREE.Vector3();
    const look = new THREE.Vector3();
    let zoom = 36;
    if (view === "batter") {
      spot.set(0.75, 1.5, -6.1);
      look.set(-0.15, 0.45, 3);
      zoom = 40;
    } else if (view === "bowler") {
      spot.set(-0.95, 1.75, 7.6);
      look.set(0.1, 0.5, -3.4);
      zoom = 34;
    } else if (view === "drone") {
      const angle = now / 16_000;
      spot.set(Math.sin(angle) * 13, 10, Math.cos(angle) * 13);
      zoom = 42;
    } else if (view === "free") {
      const { around, up, far } = this.orbit;
      spot.setFromSphericalCoords(far, Math.PI / 2 - up, around);
      spot.y += 0.4;
      look.set(0, 0.4, 0);
      zoom = 46;
    } else {
      // As television shows it: high behind the bowler, from far away and with a long lens.
      const sway = Math.sin(now / 9_000);
      if (isIdle) {
        // Nothing has happened for a while, so it shows the whole stadium.
        spot.set(sway * 1.2, 6.2, isNarrow ? 23 : 18.5);
        look.set(0, 1.7, -10);
        zoom = 30;
      } else {
        spot.set(0.9 + sway * 0.5, 4.9, isNarrow ? 21 : 17.5);
        look.set(0, 0.45, -0.7);
        zoom = isNarrow ? 19 : 16;
      }
      // The best seat to look around from: the front row, straight behind the bowler.
      if (this.isLookingAround) spot.set(0, 1.9, SIZE * 1.02);
    }
    if (this.isLookingAround) return this.lookAround(spot, look, seconds);

    let [turnPace, zoomPace] = isInPlay ? [4, 4] : [6, 5];
    if (isFollowing && view !== "free") {
      // A little ahead of the ball, as a good operator is.
      const ahead = toWorld(placeAt(play.steps, Math.min(time + LEAD_MS, play.steps.at(-1)!.at)));
      this.goWithBall(view, ahead, spot);
      look.copy(ahead);
      look.y = Math.max(0.35, ahead.y * 0.92);
      const height = play.moment === "six" ? 7 : play.moment ? 5.6 : 4.6;
      zoom = THREE.MathUtils.clamp(
        THREE.MathUtils.radToDeg(2 * Math.atan(height / 2 / spot.distanceTo(look))),
        12,
        58,
      );
      [turnPace, zoomPace] = [11, 5];
    } else if (isInPlay && play.moment === "out" && view === "tv") {
      // Bowled, leg before or stumped: straight in on the stumps.
      look.set(0, 0.42, toWorld(BATTER).z);
      zoom = 9;
      [turnPace, zoomPace] = [6, 5];
    }
    if (view === "tv") {
      // With a long lens a small step is a big one.
      const lean = zoom / 30;
      spot.add(new THREE.Vector3(this.lean.x * 1.8 * lean, -this.lean.y * 0.9 * lean, 0));
    }
    if (this.turn !== 0) spot.applyAxisAngle(UP, this.turn);

    const ease = (pace: number) => 1 - Math.exp(-seconds * pace);
    this.spot.lerp(spot, ease(isFollowing ? 3 : 4));
    this.look.lerp(look, ease(turnPace));
    this.camera.position.copy(this.spot);
    this.camera.lookAt(this.look);
    if (Math.abs(this.camera.fov - zoom) > 0.02) {
      this.camera.fov += (zoom - this.camera.fov) * ease(zoomPace);
      this.camera.updateProjectionMatrix();
    }
  }

  /** Each camera moves a little with the ball, and never lets it pass behind itself. */
  private goWithBall(view: CameraView, ball: THREE.Vector3, spot: THREE.Vector3): void {
    if (view === "tv") {
      spot.x += ball.x * 0.32;
      spot.z = Math.max(spot.z - 2.5, ball.z + 6);
      spot.y += Math.max(0, ball.z) * 0.12;
    } else if (view === "batter") {
      if (ball.z < -4) spot.set(ball.x * 0.4, 3.2, -SIZE * 1.05);
      else spot.y = 2.4;
    } else if (view === "bowler") {
      if (ball.z > 4) spot.set(ball.x * 0.4, 3.2, SIZE * 1.05);
      else spot.y = 2.2;
    } else {
      spot.set(ball.x * 0.5 + spot.x * 0.6, 7.5, ball.z * 0.5 + spot.z * 0.6);
    }
  }

  /** From one seat, which does not move. The fan decides where to look. */
  private lookAround(spot: THREE.Vector3, look: THREE.Vector3, seconds: number): void {
    const { camera, head, glance } = this;
    this.shake = Math.max(0, this.shake - seconds * 1.6);
    this.spot.lerp(spot, 1 - Math.exp(-seconds * 3));
    this.look.copy(look);
    camera.position.copy(this.spot);
    if (this.shake > 0) {
      const push = this.shake * this.shake * 0.16;
      camera.position.x += (Math.random() - 0.5) * push;
      camera.position.y += (Math.random() - 0.5) * push;
    }
    if (head) {
      const way = look.clone().sub(spot);
      const phone = new THREE.Vector3(0, 0, -1).applyQuaternion(head);
      this.headStart ??= Math.atan2(-phone.x, -phone.z);
      const toPitch = Math.atan2(-way.x, -way.z) - this.headStart + glance.x;
      camera.quaternion.setFromAxisAngle(UP, toPitch).multiply(head);
    } else {
      // From the stand the ground lies a little lower than where the television camera looks.
      camera.lookAt(look.setY(Math.min(look.y, 0.9)));
      camera.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(UP, glance.x));
      camera.rotateX(glance.y);
    }
    // Wide enough to feel as if one were there.
    const zoom = this.stereo ? 78 : 62;
    if (Math.abs(camera.fov - zoom) > 0.05) {
      camera.fov += (zoom - camera.fov) * (1 - Math.exp(-seconds * 4));
      camera.updateProjectionMatrix();
    }
  }

  private isTooSlow(step: number): boolean {
    this.slow.frames += 1;
    this.slow.time += step;
    if (this.slow.time < 2_000) return false;
    const average = this.slow.time / this.slow.frames;
    this.slow = { frames: 0, time: 0 };
    if (average < SLOW_FRAME_MS) return false;
    // The shadows cost most, so they go first.
    if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.enabled = false;
      this.key.castShadow = false;
      return false;
    }
    this.sharpness += 1;
    if (this.sharpness < SHARPNESS.length) {
      this.resize(this.size);
      return false;
    }
    cancelAnimationFrame(this.frame);
    this.onTooSlow();
    return true;
  }

  private paint({ batting, fielding }: { batting: string; fielding: string }): void {
    const { bowler, batter, partner, keeper } = this.players;
    batter.wear(batting);
    partner.wear(batting);
    for (const figure of [bowler, keeper, ...this.fielders.values()]) figure.wear(fielding);
  }

  private addStumps(): void {
    const stump = new THREE.CylinderGeometry(0.018, 0.018, 0.71 * METRE, 10);
    const bail = new THREE.CylinderGeometry(0.011, 0.011, 0.065, 6);
    const wood = new THREE.MeshStandardMaterial({ color: "#d9bd86", roughness: 0.55 });
    const lit = new THREE.MeshBasicMaterial({ color: PINK });
    const random = createRng(3);
    for (const z of [PITCH_END, -PITCH_END]) {
      const parts = [-0.058, 0, 0.058].map((x) => ({ x, y: 0.355 * METRE, isBail: false }));
      parts.push(...[-0.029, 0.029].map((x) => ({ x, y: 0.72 * METRE, isBail: true })));
      for (const { x, y, isBail } of parts) {
        const mesh = new THREE.Mesh(isBail ? bail : stump, isBail ? lit : wood);
        const home = new THREE.Vector3(x, y, -z * SIZE);
        mesh.position.copy(home);
        mesh.userData.lies = isBail;
        mesh.castShadow = true;
        if (isBail) mesh.rotation.z = Math.PI / 2;
        this.scene.add(mesh);
        // Only the stumps of the batter fly.
        if (z < 0) continue;
        this.stumps.push({
          mesh,
          home,
          push: new THREE.Vector3(
            (random() - 0.5) * 1.6,
            1.3 + random() * (isBail ? 1.8 : 0.9),
            -0.7 - random() * 1.5,
          ),
          spin: new THREE.Vector3(-4 - random() * 5, 0, (random() - 0.5) * 9),
        });
      }
    }
  }

  /** One burst of fireworks where a six comes down. */
  private createSparks(): THREE.Points {
    const random = createRng(8);
    const push = new Float32Array(SPARKS * 3);
    const color = new Float32Array(SPARKS * 3);
    const colors = [LAMP, PINK, "#fff6ea", "#ff8a3d"].map((each) => new THREE.Color(each));
    for (let i = 0; i < SPARKS; i++) {
      const direction = new THREE.Vector3(random() - 0.5, random() - 0.3, random() - 0.5).normalize();
      direction.multiplyScalar(4 + random() * 5).toArray(push, i * 3);
      colors[i % colors.length]!.toArray(color, i * 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(push, 3));
    geometry.setAttribute("aColor", new THREE.BufferAttribute(color, 3));
    const points = new THREE.Points(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: this.sparkUniforms,
        vertexShader: `attribute vec3 aColor; uniform float uAge, uScale; uniform vec3 uAt; varying vec3 vColor; varying float vAlpha;
void main() {
  float reach = 1.0 - exp(-uAge * 2.4);
  vec4 mv = modelViewMatrix * vec4(uAt + position * reach * 0.6 - vec3(0.0, uAge * uAge * 1.1, 0.0), 1.0);
  vColor = aColor; vAlpha = 1.0 - smoothstep(0.7, 2.0, uAge);
  gl_PointSize = vAlpha * uScale * 0.2 / -mv.z; gl_Position = projectionMatrix * mv;
}`,
        fragmentShader: `varying vec3 vColor; varying float vAlpha;
void main() { float d = length(gl_PointCoord - 0.5); if (d > 0.5 || vAlpha < 0.01) discard; gl_FragColor = vec4(vColor, vAlpha * (1.0 - d * 1.4)); }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    points.frustumCulled = false;
    return points;
  }
}
