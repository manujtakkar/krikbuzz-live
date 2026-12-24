import { EXACT_POINTS, type Prediction } from "@krikbuzz/shared";
import { bandOf, bandText } from "../lib/match";
import { confetti } from "./confetti";
import { overshoot, progress, type Box, type Effect } from "./draw";

/** All times are in milliseconds after the start. */
const TURNS_AT = 460;
const TURNED_AT = 800;
const GOES_AT = 1_780;
const ENDS_AT = 1_940;

/** One side of the card. */
export interface Side {
  /** The one in the middle is big. The others are above and below it, or left and right on a flat card. */
  texts: [string, string, string];
  background: string;
  ink: string;
}

/** What the card says: my call in front, and how it went on the back. */
export function sidesOf(
  mine: Prediction,
  ranks: { now: number | null; before: number | null },
): [Side, Side] {
  const { over, bucket, actualRuns, points } = mine;
  const rank =
    ranks.now === null
      ? `Over ${over}`
      : ranks.before === null || ranks.before === ranks.now
        ? `Rank ${ranks.now}`
        : `Rank ${ranks.before} → ${ranks.now}`;
  const [background, ink] =
    points === EXACT_POINTS
      ? ["#ffc53d", "#0d0e1f"]
      : points
        ? ["#fff6ea", "#0d0e1f"]
        : ["#0f1126", "#b5b8da"];
  return [
    { texts: [`Over ${over}`, bandText(bucket), "Your call"], background: "#0f1126", ink: "#fff6ea" },
    {
      texts: [
        `${actualRuns} ${actualRuns === 1 ? "run" : "runs"} (${bandOf(actualRuns!)})`,
        points ? `+${points} points` : "No points",
        rank,
      ],
      background: background!,
      ink: ink!,
    },
  ];
}

/**
 * The card of a prediction. It shows my call, turns over and shows the result. Ten points also throw
 * confetti. A card that stands still shows the result from the start.
 */
export function turnCard(
  place: { stage: Box; card: Box },
  [front, back]: [Side, Side],
  options: { isExact: boolean; isStill: boolean; seed: number },
): Effect {
  const { x, y, width, height } = place.card;
  const middle = { x: x + width / 2, y: y + height / 2 };
  const burstAt = (TURNS_AT + TURNED_AT) / 2;
  const paper =
    options.isExact && !options.isStill
      ? confetti(middle, place.stage, ENDS_AT - burstAt, options.seed)
      : undefined;

  return {
    duration: ENDS_AT,
    draw(context, time) {
      const angle = options.isStill ? Math.PI : easeInOut(progress(time, TURNS_AT, TURNED_AT)) * Math.PI;
      const grown = options.isStill
        ? 1
        : overshoot(progress(time, 0, 240)) * (1 - progress(time, GOES_AT, ENDS_AT) ** 2);
      paper?.(context, time - burstAt);
      context.save();
      context.translate(middle.x, middle.y);
      // It turns like a plate on an old scoreboard. In the middle of the turn only its edge can be seen.
      context.scale(grown, grown * Math.max(0.02, Math.abs(Math.cos(angle))));
      drawSide(context, width, height, angle < Math.PI / 2 ? front : back);
      context.restore();
    },
  };
}

const easeInOut = (share: number) => (1 - Math.cos(share * Math.PI)) / 2;

/** Draws one side around 0, 0. */
function drawSide(context: CanvasRenderingContext2D, width: number, height: number, side: Side) {
  const [first, big, last] = side.texts;
  const isFlat = width > height * 4;
  const small = isFlat ? 14 : height * 0.13;
  const write = (text: string, x: number, y: number, align: CanvasTextAlign) => {
    context.textAlign = align;
    context.fillText(text, x, y);
  };

  context.beginPath();
  context.roundRect(-width / 2, -height / 2, width, height, isFlat ? 6 : 10);
  context.fillStyle = side.background;
  context.fill();
  context.lineWidth = 2;
  context.strokeStyle = "#ffc53d";
  context.stroke();

  context.textBaseline = "middle";
  context.fillStyle = side.ink;
  context.font = `600 ${small}px "Hind", sans-serif`;
  const edge = width / 2 - small * 0.9;
  const beside = Math.max(context.measureText(first).width, context.measureText(last).width);
  if (isFlat) {
    write(first, -edge, 1, "left");
    write(last, edge, 1, "right");
  } else {
    write(first, 0, height * -0.33, "center");
    write(last, 0, height * 0.35, "center");
  }

  const setSize = (size: number) =>
    (context.font = `italic 900 ${size}px "Archivo Variable", "Hind", sans-serif`);
  const room = 2 * edge - (isFlat ? 2 * beside + small * 1.4 : 0);
  const most = height * (isFlat ? 0.72 : 0.46);
  setSize(most);
  setSize(most * Math.min(1, room / context.measureText(big).width));
  write(big, 0, isFlat ? 1 : height * 0.02, "center");
}
