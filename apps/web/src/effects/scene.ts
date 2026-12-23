import type { Box, Point, Scene } from "./draw";

/** The place of a part of the page on the screen. Null when it is not there. */
function boxOf(name: "score" | "stats" | "ground" | "batter"): Box | null {
  const box = document.querySelector(`[data-part="${name}"]`)?.getBoundingClientRect();
  return box && box.width > 0 ? box : null;
}

const middleOf = ({ x, y, width, height }: Box): Point => ({ x: x + width / 2, y: y + height / 2 });

/**
 * Where an effect plays. The big version uses the whole screen, with the word over the ground. The small
 * one stays inside the scoreboard, which is in view on every tab, and its word stands beside the numbers.
 */
export function findScene(isSmall: boolean): Scene | null {
  const score = boxOf("score");
  if (!score) return null;
  if (isSmall) {
    const stats = boxOf("stats");
    if (!stats) return null;
    return {
      stage: score,
      word: { x: stats.x - 58, y: middleOf(stats).y, size: 54 },
      bat: { x: middleOf(score).x, y: score.y + score.height },
    };
  }
  const stage = { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight };
  const ground = boxOf("ground");
  // On a phone the ground moves away when the fan scrolls down through the balls.
  const isInView = ground !== null && middleOf(ground).y > score.y + score.height;
  const batter = isInView ? boxOf("batter") : null;
  return {
    stage,
    word: {
      ...(isInView ? middleOf(ground) : middleOf(stage)),
      size: Math.min(stage.width * 0.5, stage.height * 0.34),
    },
    bat: batter ? middleOf(batter) : { x: stage.width / 2, y: stage.height },
  };
}
