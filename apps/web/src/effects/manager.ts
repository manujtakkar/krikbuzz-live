import {
  createRng,
  EXACT_POINTS,
  type BallMessage,
  type Prediction,
  type PredictionResultMessage,
  type Reaction,
  type ReactionCounts,
  type ServerMessage,
} from "@krikbuzz/shared";
import { lastSeqOf } from "../lib/feed";
import { GLASS_BEFORE_END, HIT_AT, planPlay, SHOUTS } from "../lib/ground";
import { languageStore } from "../lib/language";
import { findPrediction, ranksOf } from "../lib/match";
import { matchFeed } from "../lib/matchFeed";
import { withPath } from "../lib/path";
import { LESS_MOTION } from "../lib/media";
import { myPredictions } from "../lib/predictions";
import { withoutMine } from "../lib/reactions";
import { sessionStore } from "../lib/session";
import { Store } from "../lib/store";
import { sidesOf, turnCard } from "./card";
import type { Box, Effect } from "./draw";
import { FloatingEmojis } from "./emojis";
import { glassBreak, IMPACT_AT } from "./glass";
import { highlight, wordOnly } from "./highlight";
import { findCardPlace, findEmojiPlace, findScene } from "./scene";
import { stumpsShatter } from "./stumps";

/** Only one effect of each kind plays at a time. A new one replaces the old one. */
type Kind = "ball" | "card" | "emojis";
/** The fan first sees where the last ball of the over goes, and then what it means for the prediction. */
const CARD_AFTER = 900;
/** The word pops up in a quarter of a second, so it starts that much early. */
const WORD_AFTER = 240;

/**
 * Decides which live event gets an effect, and draws all effects on the one canvas over the page.
 * While nothing plays the canvas is hidden and nothing runs, so the effects cost nothing then.
 */
export class EffectsManager {
  /** The seq of the ball that has an effect over the whole page. The ground then leaves out its own word. */
  readonly ballOnTop = new Store<number | null>(null);
  /** True on the tabs where fans read and type. There an effect stays inside the scoreboard. */
  private isSmall = false;
  /** True while the full screen is turned or split for two eyes, where they would lie across the picture. */
  private isMuted = false;
  private context: CanvasRenderingContext2D | null = null;
  private readonly running = new Map<Kind, { effect: Effect; stage: Box | null; startedAt: number }>();
  private emojis: FloatingEmojis | null = null;
  /** My own taps since the last total. They were shown at once, and the total counts them again. */
  private mine: ReactionCounts = {};
  private frame = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private cardTimer: ReturnType<typeof setTimeout> | undefined;
  /** When the big moment of the last ball is over, on the clock of the page. */
  private ballEndsAt = 0;

  /** Listens to the match until the returned function is called. */
  start(canvas: HTMLCanvasElement): () => void {
    this.context = canvas.getContext("2d");
    const stopListening = matchFeed.onLive((message) => this.onLive(message));
    return () => {
      stopListening();
      clearTimeout(this.cardTimer);
      this.clear();
      this.context = null;
    };
  }

  /** A fan who opens another tab does not want the rest of the effect there. */
  setSmall(isSmall: boolean): void {
    if (this.isSmall !== isSmall) this.clear();
    this.isSmall = isSmall;
  }

  setMuted(isMuted: boolean): void {
    if (isMuted) this.clear();
    this.isMuted = isMuted;
  }

  private onLive(message: ServerMessage): void {
    // Nobody sees it, and the browser would play it late.
    if (document.hidden || this.isMuted) return;
    if (message.type === "ball" && (message.boundary || message.wicket)) this.playBall(message);
    if (message.type === "prediction_result") this.playResult(message);
    if (message.type === "reactions") {
      const others = withoutMine(message.counts, this.mine);
      this.mine = {};
      this.floatEmojis((emojis, time) => emojis.addCrowd(others, time));
    }
  }

  /** My own reaction rises from the button at once, without waiting for the server. */
  showMine(reaction: Reaction, button: HTMLElement): void {
    if (this.isMuted) return;
    this.mine[reaction] = (this.mine[reaction] ?? 0) + 1;
    const { x, y, width } = button.getBoundingClientRect();
    this.floatEmojis((emojis, time) => emojis.addMine(reaction, { x: x + width / 2, y }, time));
  }

  /** All emojis are one effect, which goes on for as long as fans react. */
  private floatEmojis(add: (emojis: FloatingEmojis, time: number) => void): void {
    if (!this.context || window.matchMedia(LESS_MOTION).matches) return;
    const now = performance.now();
    const current = this.running.get("emojis");
    if (current && this.emojis) return add(this.emojis, now - current.startedAt);
    const place = findEmojiPlace();
    if (!place) return;
    this.emojis = new FloatingEmojis(place.box, place.size, place.most, createRng(now));
    add(this.emojis, 0);
    if (this.emojis.duration > 0) this.play("emojis", this.emojis, null);
  }

  /**
   * The fan first sees where the ball goes. The word comes when it gets there: at the rope, in the hands of
   * the fielder, or at the stumps. A six leaves its path just before it comes down, and breaks the glass.
   */
  private playBall(ball: BallMessage): void {
    const isStill = window.matchMedia(LESS_MOTION).matches;
    if (!this.isSmall && !isStill) this.ballOnTop.set(ball.seq);
    clearTimeout(this.timer);
    const { endsAt } = planPlay(withPath(ball));
    const startsAt = ball.boundary === 6 ? endsAt - GLASS_BEFORE_END - IMPACT_AT : endsAt - WORD_AFTER;
    this.timer = setTimeout(
      () => {
        // After a pause, a phone can get many balls at once. Then this one is old news.
        if (lastSeqOf(matchFeed.get().feed) > ball.seq + 1) return;
        const scene = findScene(this.isSmall || isStill);
        if (!scene) return;
        // In the scoreboard the stumps stand for every wicket. On the ground nobody bowls a batter who is caught.
        const kind = ball.wicket?.kind;
        const breaksStumps = this.isSmall
          ? kind
          : kind === "bowled" || kind === "stumped" || kind === "runout";
        const shouts = SHOUTS[languageStore.get()];
        const word = ball.wicket
          ? { text: shouts.out, color: "#ff7a9f" }
          : ball.boundary === 6
            ? { text: shouts.six, color: "#ffc53d" }
            : { text: shouts.four, color: "#fff6ea" };
        const effect = isStill
          ? highlight(scene, word)
          : ball.boundary === 6
            ? glassBreak(scene, ball.direction ?? "straight", word, ball.seq)
            : breaksStumps && (this.isSmall || !document.querySelector('[data-testid="stadium"]'))
              ? stumpsShatter(scene, word, ball.seq)
              : wordOnly(scene, word, ball.wicket !== null);
        this.play("ball", effect, scene.stage);
        this.ballEndsAt = performance.now() + effect.duration;
        if (effect.joltsAt) this.timer = setTimeout(jolt, effect.joltsAt);
      },
      Math.max(HIT_AT, startsAt),
    );
  }

  /** Turns over the card of my own prediction. A six or a wicket on the last ball is shown first. */
  private playResult(result: PredictionResultMessage): void {
    clearTimeout(this.cardTimer);
    this.cardTimer = setTimeout(() => {
      const mine = findPrediction(myPredictions.get().list, result);
      const wait = this.ballEndsAt - performance.now();
      if (mine && wait > 0) this.cardTimer = setTimeout(() => this.playCard(mine), wait);
      else if (mine) this.playCard(mine);
    }, CARD_AFTER);
  }

  private playCard(mine: Prediction): void {
    const { feed } = matchFeed.get();
    const isStill = window.matchMedia(LESS_MOTION).matches;
    const isSmall = this.isSmall || isStill;
    const place = findCardPlace(isSmall);
    if (!place || document.hidden || mine.status !== "settled") return;
    // The big card lies where the ground would write FOUR.
    if (!isSmall) this.ballOnTop.set(lastSeqOf(feed));
    const ranks = ranksOf(feed, sessionStore.get()?.user.id);
    const options = { isExact: mine.points === EXACT_POINTS, isStill, seed: mine.over };
    this.play("card", turnCard(place, sidesOf(mine, ranks), options), place.stage);
  }

  /** Nothing is drawn outside the stage. Without one, the effect may use the whole screen. */
  private play(kind: Kind, effect: Effect, stage: Box | null): void {
    if (this.running.size === 0) this.showCanvas();
    this.running.set(kind, { effect, stage, startedAt: performance.now() });
    this.frame ||= requestAnimationFrame(this.draw);
  }

  private readonly draw = (now: number): void => {
    const { context } = this;
    if (!context) return;
    const { canvas } = context;
    context.clearRect(0, 0, canvas.width, canvas.height);
    for (const [kind, { effect, stage, startedAt }] of this.running) {
      const time = Math.max(0, now - startedAt);
      if (time >= effect.duration) {
        this.running.delete(kind);
        continue;
      }
      context.save();
      if (stage) {
        context.beginPath();
        context.rect(stage.x, stage.y, stage.width, stage.height);
        context.clip();
      }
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
    this.mine = {};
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
