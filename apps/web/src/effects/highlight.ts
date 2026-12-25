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

/** Only the word. In the 3D stadium the real stumps fly, and drawn ones on top would look like a cartoon. */
export function wordOnly(scene: Scene, word: Word, isWicket: boolean): Effect {
  const duration = isWicket ? 1_200 : 850;
  return {
    duration,
    joltsAt: isWicket ? 240 : undefined,
    draw: (context, time) => drawWord(context, scene, word, time - 40, duration - 40),
  };
}
