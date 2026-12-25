import { TWO_COLUMNS } from "../lib/media";
import { ballProbe } from "../lib/camera";
import type { Box, Point, Scene } from "./draw";

/** The place of a part of the page on the screen. Null when it is not there. */
function boxOf(name: "score" | "digits" | "stats" | "over" | "ground" | "ball"): Box | null {
  const box = document.querySelector(`[data-part="${name}"]`)?.getBoundingClientRect();
  return box && box.width > 0 ? box : null;
}

const middleOf = ({ x, y, width, height }: Box): Point => ({ x: x + width / 2, y: y + height / 2 });

/** The ground, or null when the fan is on another tab or has scrolled it away. */
function groundInView(score: Box): Box | null {
  const ground = boxOf("ground");
  if (!ground) return null;
  // On wide screens it never scrolls, and the scoreboard is below it.
  return window.matchMedia(TWO_COLUMNS).matches || middleOf(ground).y > score.y + score.height
    ? ground
    : null;
}

/** Emojis rise over the ground. Without the ground there are fewer and smaller ones, over the scoreboard. */
export function findEmojiPlace(): { box: Box; size: number; most: number } | null {
  const score = boxOf("score");
  if (!score) return null;
  const ground = groundInView(score);
  if (!ground) return { box: score, size: 18, most: 8 };
  // On a phone the ground is low, so they go on over the score.
  const height = Math.max(ground.height, 220);
  const box = { x: ground.x, y: ground.y + ground.height - height, width: ground.width, height };
  return { box, size: ground.width > 600 ? 38 : 28, most: 25 };
}

/**
 * Where an effect plays. The big version uses the whole screen, with the word over the ground. The small
 * one stays inside the scoreboard, which is in view on every tab, with the word beside the runs.
 */
export function findScene(isSmall: boolean): Scene | null {
  const score = boxOf("score");
  if (!score) return null;
  if (isSmall) {
    const [digits, stats] = [boxOf("digits"), boxOf("stats")];
    if (!digits || !stats) return null;
    const left = digits.x + digits.width;
    return {
      stage: score,
      word: { x: (left + stats.x) / 2, y: middleOf(digits).y, size: 54, maxWidth: stats.x - left - 10 },
      bat: { x: middleOf(score).x, y: score.y + score.height },
    };
  }
  const stage = { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight };
  const ground = groundInView(score);
  const flat = ground && boxOf("ball");
  const ball = ground && (ballProbe.now?.() ?? (flat && middleOf(flat)));
  return {
    stage,
    word: {
      ...middleOf(ground ?? stage),
      size: Math.min(stage.width * 0.5, stage.height * 0.34),
      maxWidth: stage.width * 0.86,
    },
    bat: ball ?? { x: stage.width / 2, y: stage.height },
  };
}

const inside = (box: Box | null, frame: Box | null) =>
  box && frame && box.y >= frame.y && box.y + box.height <= frame.y + frame.height ? box : null;
const footOf = (board: Box | null): Box | null =>
  board && { x: board.x + 14, y: board.y + board.height - 42, width: board.width - 28, height: 30 };

/**
 * Where the card of a prediction turns over. The big one does it over the ground. The small one does it in the
 * scoreboard, on the line of the over that it is about.
 */
export function findCardPlace(isSmall: boolean): { stage: Box; card: Box } | null {
  const scene = findScene(isSmall);
  // On a phone this over is on the Live tab only. Elsewhere the card turns at the foot of the scoreboard.
  const board = boxOf("score");
  const over = isSmall ? (inside(boxOf("over"), board) ?? footOf(board)) : null;
  if (!scene || (isSmall && !over)) return null;
  const { stage, word } = scene;
  if (over) {
    const card = { x: over.x - 4, y: over.y - 6, width: over.width + 8, height: over.height + 12 };
    return { stage, card };
  }
  const width = Math.min(stage.width * 0.66, stage.height * 0.42, 340);
  const height = width * 0.6;
  return { stage, card: { x: word.x - width / 2, y: word.y - height / 2, width, height } };
}
