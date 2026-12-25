import * as THREE from "three";
import { createRng } from "@krikbuzz/shared";
import {
  BATTER,
  BOWLER,
  FIELDERS,
  HIT_AT,
  KEEPER,
  movesOf,
  PARTNER,
  PITCH_END,
  type Place,
  type Play,
  type Step,
} from "../lib/ground";
import { createArena, SIZE, type Arena } from "./arena";
import { createFigure, moveFigure, type Figure } from "./figures";

export const VIEWS = ["tv", "bowler", "batter", "drone", "auto", "free"] as const;
export type CameraView = (typeof VIEWS)[number];

const INK = "#0d0e1f";
const LAMP = "#ffc53d";
const PINK = "#ff4d7e";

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

/** Slower than this over two seconds, the picture gets less sharp, and in the end the flat ground takes over. */
const SLOW_FRAME_MS = 34;
const SHARPNESS = [1.6, 1, 0.7];
const SPARKS = 420;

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

  private play: Play | null = null;
  private moves: ReturnType<typeof movesOf> | null = null;
  private startedAt = 0;
  private isLit = false;
  private cheer = 0;
  private night = 0;
  private view: CameraView = "tv";
  private turn = 0;
  private readonly lean = new THREE.Vector2();
  /** Where the fan has put the camera that they steer: around the ground, up, and away from it. */
  private readonly orbit = { around: 0.5, up: 0.5, far: 24 };
  /** In 9D and in a headset the fan looks around from one seat, with the phone or with a finger. */
  private isLookingAround = false;
  private readonly glance = { x: 0, y: 0 };
  private head: THREE.Quaternion | null = null;
  /** The way the phone pointed at first. That is the way to the pitch. */
  private headStart: number | null = null;
  private stereo: THREE.StereoCamera | null = null;
  private shake = 0;
  private readonly look = new THREE.Vector3(0, 0.5, 0);
  private readonly spot = new THREE.Vector3(-14, 22, 40);
  private frame = 0;
  private last = 0;
  private slow = { frames: 0, time: 0 };
  private sharpness = 0;
  private size = { width: 1, height: 1, right: 0, bottom: 0 };

  constructor(
    canvas: HTMLCanvasElement,
    colors: { batting: string; fielding: string; stands: [string, string] },
    isPhone: boolean,
    private readonly onTooSlow: () => void,
  ) {
    // A computer without a graphics chip would draw this with its processor. The flat ground suits it better.
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, failIfMajorPerformanceCaveat: true });
    this.arena = createArena(colors.stands, isPhone ? 5_000 : 11_000);
    this.scene.add(this.arena.group);
    this.scene.add(new THREE.HemisphereLight("#ffe3cf", "#3c7a4c", 2.1));
    for (const [x, z, color, strength] of [
      [-14, -12, "#ffd9a8", 1.7],
      [14, 14, "#ffe9f2", 1.2],
    ] as const) {
      const lamp = new THREE.DirectionalLight(color, strength);
      lamp.position.set(x, 18, z);
      this.scene.add(lamp);
    }

    const place = (figure: Figure, at: Place, facing = 0) => {
      const { x, z } = toWorld(at);
      figure.root.position.set(x, 0, z);
      figure.root.rotation.y = facing;
      this.scene.add(figure.root);
      return figure;
    };
    this.players = {
      bowler: place(createFigure(colors.fielding), BOWLER, Math.PI),
      batter: place(createFigure(colors.batting, { hasBat: true }), BATTER, 0.5),
      partner: place(createFigure(colors.batting, { hasBat: true }), PARTNER, Math.PI),
      keeper: place(createFigure(colors.fielding), KEEPER),
    };
    this.fielders = new Map(
      FIELDERS.map(({ zone, home }) => {
        const { x, z } = toWorld(home);
        return [zone, place(createFigure(colors.fielding), home, Math.atan2(-x, -z))];
      }),
    );
    this.addStumps();

    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 16, 12),
      new THREE.MeshBasicMaterial({ color: "#ff6b95" }),
    );
    const halo = document.createElement("canvas");
    halo.width = halo.height = 64;
    const context = halo.getContext("2d")!;
    const light = context.createRadialGradient(32, 32, 2, 32, 32, 32);
    light.addColorStop(0, "#ff9dbbdd");
    light.addColorStop(1, "#ff4d7e00");
    context.fillStyle = light;
    context.fillRect(0, 0, 64, 64);
    this.ballGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: new THREE.CanvasTexture(halo),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.ballGlow.scale.setScalar(1.3);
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
  show(play: Play, runInAt: number, colors: { batting: string; fielding: string }, isMoving: boolean): void {
    this.paint(colors);
    this.play = play;
    this.moves = movesOf(play, runInAt);
    this.startedAt = performance.now() - (isMoving ? 0 : 60_000);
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
      const width = play.moment ? 0.075 : 0.04;
      this.tracer = new THREE.Mesh(
        new THREE.TubeGeometry(path, 60, width, 6),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: play.moment ? 0.95 : 0.6 }),
      );
      this.scene.add(this.tracer);
    }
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
    this.orbit.far = THREE.MathUtils.clamp(this.orbit.far / by, 5, 34);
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
    const scale = height * this.renderer.getPixelRatio() * 1.55;
    this.arena.uniforms.uScale.value = scale;
    this.sparkUniforms.uScale.value = scale;
  }

  /** Where the batter stands on the screen, for the effects that are drawn over the page. */
  batterOnScreen(): { x: number; y: number } {
    const at = this.players.batter.root.position.clone().setY(0.6).project(this.camera);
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
    const step = Math.min(100, now - this.last);
    this.last = now;
    if (this.isTooSlow(step)) return;
    const seconds = step / 1000;
    const { uniforms, boards } = this.arena;
    uniforms.uTime.value = now / 1000;
    uniforms.uNight.value += (this.night - uniforms.uNight.value) * Math.min(1, seconds * 2);
    this.cheer = Math.max(0, this.cheer - seconds * 0.4);
    uniforms.uCheer.value = Math.min(1, this.cheer);
    boards.offset.x = (now / 60_000) % 1;
    this.arena.turnScreen(seconds);
    this.sparkUniforms.uAge.value += seconds;

    const time = now - this.startedAt;
    if (this.play && this.moves) this.movePlay(this.play, this.moves, time, seconds);
    this.moveCamera(time, now, seconds);
    this.render();
  };

  private render(): void {
    const { renderer, scene, camera, stereo } = this;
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
    const { bowler, batter, partner } = this.players;
    const go = (figure: Figure, steps: Step[], home: Place) => {
      const { x, z } = toWorld(steps.length > 0 ? placeAt(steps, time) : home);
      moveFigure(figure, x, z);
    };
    go(bowler, moves.bowler, BOWLER);
    go(batter, moves.batter, BATTER);
    go(partner, moves.partner, PARTNER);
    for (const { zone, home } of FIELDERS)
      go(this.fielders.get(zone)!, zone === play.fielder ? moves.fielder : [], home);

    // The bowling arm comes over, and the bat swings through the ball.
    bowler.arm.rotation.x = time < 260 ? -Math.PI + (time / 260) * 2.6 : bowler.arm.rotation.x * 0.9;
    const swing = THREE.MathUtils.clamp((time - HIT_AT + 130) / 260, 0, 1);
    const isBack = time > HIT_AT + 700;
    batter.arm.rotation.x = isBack ? -0.35 : THREE.MathUtils.lerp(0.95, -2.2, swing);
    if (time < 1_000) batter.root.rotation.y = 0.5 - swing * 0.7;

    const end = play.steps.at(-1)!.at;
    // Where nobody recorded the direction, the ball is seen only on its way to the bat.
    this.ball.visible = time < end + 900 && (play.isTracked || time < HIT_AT);
    this.ball.position.copy(toWorld(placeAt(play.steps, time)));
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
    if (play.moment === "out" && time >= play.endsAt && time < play.endsAt + 1_600) {
      for (const { mesh, spin, push } of this.stumps) {
        const age = (time - play.endsAt) / 1000;
        if (mesh.position.y <= 0.06 && age > 0.2) continue;
        mesh.position.x += push.x * seconds;
        mesh.position.y = Math.max(0.06, mesh.position.y + (push.y - 9 * age) * seconds);
        mesh.position.z += push.z * seconds;
        mesh.rotation.x += spin.x * seconds;
        mesh.rotation.z += spin.z * seconds;
      }
    }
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
    this.arena.setBoards("KRIKBUZZ LIVE", INK, "#ff9a5c");
  }

  /** Over the bowler's shoulder until the ball is hit, wide while it travels, and from above in between. */
  private bestView(time: number, isFollowing: boolean): CameraView {
    if (isFollowing) return "tv";
    return time < 4_000 ? "bowler" : "drone";
  }

  private moveCamera(time: number, now: number, seconds: number): void {
    const { play } = this;
    const isFollowing = play !== null && play.line.length > 1 && time > HIT_AT && time < play.endsAt + 750;
    const view = this.view === "auto" ? this.bestView(time, isFollowing) : this.view;
    const isNarrow = this.size.width / this.size.height < 1.2;
    const spot = new THREE.Vector3();
    const look = new THREE.Vector3();
    let zoom = 36;
    if (view === "batter") {
      spot.set(1.1, 2.5, -7.6);
      look.set(-0.2, 0.9, 4);
      zoom = 50;
    } else if (view === "bowler") {
      spot.set(-1.3, 3.1, 10.5);
      look.set(0.2, 0.8, -4);
      zoom = 44;
    } else if (view === "drone") {
      const angle = now / 16_000;
      spot.set(Math.sin(angle) * 19, 17, Math.cos(angle) * 19);
      look.set(0, 0, 0);
      zoom = 46;
    } else if (view === "free") {
      const { around, up, far } = this.orbit;
      spot.setFromSphericalCoords(far, Math.PI / 2 - up, around);
      spot.y += 0.8;
      look.set(0, 0.8, 0);
      zoom = 46;
    } else {
      // A phone held sideways is so wide that the ground would be small from the usual place.
      const isWide = this.size.width / this.size.height > 1.9;
      spot.set(Math.sin(now / 9_000) * 1.8, isWide ? 7 : 7.6, isNarrow ? 30 : isWide ? 20 : 25);
      look.set(0, isWide ? 4 : 5.4, -10);
      zoom = 47;
      // The best seat to look around from: the front row, straight behind the bowler.
      if (this.isLookingAround) spot.set(0, 3.4, SIZE * 1.02);
    }
    if (this.isLookingAround) return this.lookAround(spot, look, seconds);
    // While the ball is on its way, the camera follows it.
    if (play && isFollowing && view !== "free") {
      const ball = this.ball.position;
      look.lerp(ball, view === "batter" || view === "bowler" ? 0.5 : 0.35);
      if (view === "tv") {
        spot.x += ball.x * 0.35;
        spot.z -= play.moment ? 7 : 4;
        spot.y -= play.moment ? 1.6 : 0.4;
      }
      if (view === "batter") spot.y += 1.4;
    }
    if (view === "tv") spot.add(new THREE.Vector3(this.lean.x * 2.2, -this.lean.y * 1.1, 0));
    if (this.turn !== 0) spot.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.turn);

    const ease = 1 - Math.exp(-seconds * 2.6);
    this.spot.lerp(spot, ease);
    this.look.lerp(look, ease * 1.15);
    this.camera.position.copy(this.spot);
    this.camera.lookAt(this.look);
    if (Math.abs(this.camera.fov - zoom) > 0.05) {
      this.camera.fov += (zoom - this.camera.fov) * ease;
      this.camera.updateProjectionMatrix();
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
      camera.lookAt(look.setY(Math.min(look.y, 1.6)));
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
    const dress = (figure: Figure, color: string) => {
      const shirt = (figure.root.children[2] as THREE.Mesh).material as THREE.MeshLambertMaterial;
      const trousers = figure.legs[0].material as THREE.MeshLambertMaterial;
      shirt.color.set(color);
      trousers.color.set(color).multiplyScalar(0.55);
    };
    dress(batter, batting);
    dress(partner, batting);
    dress(bowler, fielding);
    for (const figure of this.fielders.values()) dress(figure, fielding);
    dress(keeper, fielding);
  }

  private addStumps(): void {
    const stump = new THREE.CylinderGeometry(0.035, 0.035, 0.72, 8);
    const bail = new THREE.CylinderGeometry(0.022, 0.022, 0.13, 6);
    const wood = new THREE.MeshLambertMaterial({
      color: "#ffe0a3",
      emissive: "#ffb84a",
      emissiveIntensity: 0.35,
    });
    const lit = new THREE.MeshBasicMaterial({ color: PINK });
    const random = createRng(3);
    for (const z of [PITCH_END, -PITCH_END]) {
      const parts = [-0.12, 0, 0.12].map((x) => ({ x, y: 0.36, isBail: false }));
      parts.push(...[-0.06, 0.06].map((x) => ({ x, y: 0.74, isBail: true })));
      for (const { x, y, isBail } of parts) {
        const mesh = new THREE.Mesh(isBail ? bail : stump, isBail ? lit : wood);
        const home = new THREE.Vector3(x, y, -z * SIZE);
        mesh.position.copy(home);
        mesh.userData.lies = isBail;
        if (isBail) mesh.rotation.z = Math.PI / 2;
        this.scene.add(mesh);
        // Only the stumps of the batter fly.
        if (z < 0) continue;
        this.stumps.push({
          mesh,
          home,
          push: new THREE.Vector3(
            (random() - 0.5) * 3,
            2.4 + random() * (isBail ? 3 : 1.5),
            -1 - random() * 2.4,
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
