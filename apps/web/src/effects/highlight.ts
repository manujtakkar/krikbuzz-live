import { drawWord, type Effect, type Scene, type Word } from "./draw";

const DURATION = 1_600;

/** For people who asked their device for less motion: a frame around the score and the word. Nothing moves. */
export function highlight(scene: Scene, word: Word): Effect {
  const { x, y, width, height } = scene.stage;
  return {
    duration: DURATION,
    draw(context) {
      context.strokeStyle = word.color;
      context.lineWidth = 4;
      context.strokeRect(x + 2, y + 2, width - 4, height - 4);
      drawWord(context, scene, word, 300, DURATION);
    },
  };
}
