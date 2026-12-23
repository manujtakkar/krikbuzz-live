import type { BallMessage, ServerMessage } from "@krikbuzz/shared";
import { lastSeqOf } from "../lib/feed";
import { HIT_AT, SHOUTS } from "../lib/ground";
import { languageStore } from "../lib/language";
import { matchFeed } from "../lib/matchFeed";
import { LESS_MOTION } from "../lib/media";
import { Store } from "../lib/store";
import type { Effect, Scene } from "./draw";
import { glassBreak } from "./glass";
import { highlight } from "./highlight";
import { findScene } from "./scene";
import { stumpsShatter } from "./stumps";

/** Only one effect of each kind plays at a time. A new one replaces the old one. */
type Kind = "ball";

/**
 * Decides which live event gets an effect, and draws all effects on the one canvas over the page.
 * While nothing plays the canvas is hidden and nothing runs, so the effects cost nothing then.
 */
export class EffectsManager {
  /** The seq of the ball whose big moment plays over the whole page. The ground then leaves it out. */
  readonly ballOnTop = new Store<number | null>(null);
  /** True on the tabs where fans read and type. There an effect stays inside the scoreboard. */
  private isSmall = false;
  private context: CanvasRenderingContext2D | null = null;
  private readonly running = new Map<Kind, { effect: Effect; scene: Scene; startedAt: number }>();
  private frame = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** Listens to the match until the returned function is called. */
  start(canvas: HTMLCanvasElement): () => void {
    this.context = canvas.getContext("2d");
    const stopListening = matchFeed.onLive((message) => this.onLive(message));
    return () => {
      stopListening();
      this.clear();
    };
  }

  /** A fan who opens another tab does not want the rest of the effect there. */
  setSmall(isSmall: boolean): void {
    if (this.isSmall !== isSmall) this.clear();
    this.isSmall = isSmall;
  }

  private onLive(message: ServerMessage): void {
    // Nobody sees it, and the browser would play it late.
    if (document.hidden) return;
    if (message.type === "ball" && (message.boundary === 6 || message.wicket)) this.playBall(message);
  }

  /** The score has changed already. The effect starts when the bat meets the ball on the ground. */
  private playBall(ball: BallMessage): void {
    const isStill = window.matchMedia(LESS_MOTION).matches;
    if (!this.isSmall && !isStill) this.ballOnTop.set(ball.seq);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      // After a pause, a phone can get many balls at once. Then this one is old news.
      if (lastSeqOf(matchFeed.get().feed) > ball.seq + 1) return;
      const scene = findScene(this.isSmall || isStill);
      if (!scene) return;
      const shouts = SHOUTS[languageStore.get()];
      const word = ball.wicket
        ? { text: shouts.out, color: "#ff9a8d" }
        : { text: shouts.six, color: "#ffcf5c" };
      const effect = isStill
        ? highlight(scene, word)
        : ball.wicket
          ? stumpsShatter(scene, word, ball.seq)
          : glassBreak(scene, ball.direction ?? "straight", word, ball.seq);
      this.play("ball", effect, scene);
      if (effect.joltsAt) this.timer = setTimeout(jolt, effect.joltsAt);
    }, HIT_AT);
  }

  private play(kind: Kind, effect: Effect, scene: Scene): void {
    if (this.running.size === 0) this.showCanvas();
    this.running.set(kind, { effect, scene, startedAt: performance.now() });
    this.frame ||= requestAnimationFrame(this.draw);
  }

  private readonly draw = (now: number): void => {
    const { context } = this;
    if (!context) return;
    const { canvas } = context;
    context.clearRect(0, 0, canvas.width, canvas.height);
    for (const [kind, { effect, scene, startedAt }] of this.running) {
      const time = Math.max(0, now - startedAt);
      if (time >= effect.duration) {
        this.running.delete(kind);
        continue;
      }
      const { x, y, width, height } = scene.stage;
      context.save();
      context.beginPath();
      context.rect(x, y, width, height);
      context.clip();
      effect.draw(context, time);
      context.restore();
    }
    canvas.hidden = this.running.size === 0;
    this.frame = canvas.hidden ? 0 : requestAnimationFrame(this.draw);
  };

  private showCanvas(): void {
    const { canvas } = this.context!;
    canvas.hidden = false;
    // Two pixels for each point are sharp enough. More would only make a phone warm.
    const scale = Math.min(2, window.devicePixelRatio);
    canvas.width = canvas.clientWidth * scale;
    canvas.height = canvas.clientHeight * scale;
    this.context!.scale(scale, scale);
  }

  private clear(): void {
    clearTimeout(this.timer);
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.running.clear();
    if (this.context) this.context.canvas.hidden = true;
    this.ballOnTop.set(null);
  }
}

/** The scoreboard shakes a little, and a phone vibrates for a moment. */
function jolt(): void {
  document
    .querySelector('[data-part="score"]')
    ?.animate(
      { transform: ["none", "translateX(-4px)", "translateX(3px)", "translateX(-2px)", "none"] },
      { duration: 320, easing: "ease-out" },
    );
  // Browsers allow this only after the first tap on the page, and iPhones do not have it.
  if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.([60, 40, 90]);
}

export const effects = new EffectsManager();
