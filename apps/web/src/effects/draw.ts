/** One thing that is drawn over the page for a moment. `time` is in milliseconds since its start. */
export interface Effect {
  duration: number;
  /** When the fan should feel it: the scoreboard shakes, and a phone vibrates. */
  joltsAt?: number;
  draw(context: CanvasRenderingContext2D, time: number): void;
}

export interface Point {
  x: number;
  y: number;
}
export interface Box extends Point {
  width: number;
  height: number;
}

/** What an effect needs to know about the page. All numbers are pixels on the screen. */
export interface Scene {
  /** The part of the screen that the effect may use. */
  stage: Box;
  /** The middle of the big word, the size of its letters, and the most room it may take. */
  word: Point & { size: number; maxWidth: number };
  /** Where the ball is when the effect starts. */
  bat: Point;
}

export interface Word {
  text: string;
  color: string;
}

/** The share of the way from `start` to `end`, never below 0 or above 1. */
export const progress = (time: number, start: number, end: number) =>
  Math.min(1, Math.max(0, (time - start) / (end - start)));

export const mix = (from: number, to: number, share: number) => from + (to - from) * share;

/** Fast at first, then slower. */
export const easeOut = (share: number) => 1 - (1 - share) ** 3;

/** Goes a little too far and comes back, so a word or a card seems to land. */
export const overshoot = (share: number) => 1 + 2.7 * (share - 1) ** 3 + 1.7 * (share - 1) ** 2;

/** A word such as "SIX". It pops up, stands still and shrinks away. Times are in ms after it appeared. */
export function drawWord(
  context: CanvasRenderingContext2D,
  scene: Scene,
  word: Word,
  time: number,
  goesAt: number,
) {
  // Only its size changes. A see-through word would show its own outline through the letters.
  const share = overshoot(progress(time, 0, 260)) * (1 - progress(time, goesAt - 160, goesAt) ** 2);
  if (time < 0 || share <= 0) return;
  const { x, y, maxWidth } = scene.word;
  const setSize = (size: number) => {
    context.font = `italic 900 ${size}px "Archivo Variable", "Hind", sans-serif`;
  };
  context.save();
  // A word in Hindi is wider, so it may have to be smaller.
  setSize(scene.word.size);
  const size = scene.word.size * Math.min(1, maxWidth / context.measureText(word.text).width) * share;
  setSize(size);
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.lineJoin = "round";
  context.lineWidth = size * 0.1;
  context.strokeStyle = "#0d0e1f";
  context.strokeText(word.text, x, y);
  context.fillStyle = word.color;
  context.fillText(word.text, x, y);
  context.restore();
}

/** The white ball of a night match, with its seam. */
export function drawBall(context: CanvasRenderingContext2D, at: Point, radius: number, turn: number) {
  context.save();
  context.translate(at.x, at.y);
  context.rotate(turn);
  const light = context.createRadialGradient(-radius * 0.3, -radius * 0.4, 0, 0, 0, radius);
  light.addColorStop(0, "#ffffff");
  light.addColorStop(0.65, "#ece8da");
  light.addColorStop(1, "#8f9a90");
  context.fillStyle = light;
  context.beginPath();
  context.arc(0, 0, radius, 0, 2 * Math.PI);
  context.fill();
  context.strokeStyle = "#1f224a";
  context.lineWidth = Math.max(0.6, radius * 0.07);
  context.setLineDash([radius * 0.12, radius * 0.09]);
  for (const bend of [-0.16, 0, 0.16]) {
    context.beginPath();
    context.moveTo(radius * bend, -radius * 0.96);
    context.quadraticCurveTo(radius * bend * 3, 0, radius * bend, radius * 0.96);
    context.stroke();
  }
  context.restore();
}
