import type { Box, Point, Scene } from "./draw";

/** The place of a part of the page on the screen. Null when it is not there. */
function boxOf(name: "score" | "digits" | "stats" | "ground" | "batter"): Box | null {
  const box = document.querySelector(`[data-part="${name}"]`)?.getBoundingClientRect();
  return box && box.width > 0 ? box : null;
}

const middleOf = ({ x, y, width, height }: Box): Point => ({ x: x + width / 2, y: y + height / 2 });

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
  const ground = boxOf("ground");
  // On a phone the ground moves away when the fan scrolls down through the balls.
  const isInView = ground !== null && middleOf(ground).y > score.y + score.height;
  const batter = isInView ? boxOf("batter") : null;
  return {
    stage,
    word: {
      ...(isInView ? middleOf(ground) : middleOf(stage)),
      size: Math.min(stage.width * 0.5, stage.height * 0.34),
      maxWidth: stage.width * 0.86,
    },
    bat: batter ? middleOf(batter) : { x: stage.width / 2, y: stage.height },
  };
}
