import { describeRecord, formatOvers, getTeam, type InningsState } from "@krikbuzz/shared";
import { MATCH } from "../lib/currentMatch";
import { teamColor } from "../lib/match";

export interface CardFacts {
  name: string;
  teamId: string;
  /** Such as "76 off 59" and "2 for 18". */
  figures: string[];
  /** Points of win chance that this player won for the side. */
  percent: number;
  result: string;
}

export function figuresOf(playerId: string, innings: InningsState[]): string[] {
  return innings.flatMap(({ batters, bowlers }) => {
    const batter = batters.find((card) => card.playerId === playerId && card.balls > 0);
    const bowler = bowlers.find((card) => card.playerId === playerId);
    return [
      ...(batter ? [`${batter.runs}${batter.status === "out" ? "" : "*"} off ${batter.balls}`] : []),
      ...(bowler ? [`${bowler.wickets} for ${bowler.runs} in ${formatOvers(bowler.legalBalls)} overs`] : []),
    ];
  });
}

const FONT = "'Archivo Variable', sans-serif";

/** A picture for a chat, 1080 by 1350, with our own letters and shapes only. */
export function drawShareCard(canvas: HTMLCanvasElement, facts: CardFacts): void {
  const { width, height } = canvas;
  const context = canvas.getContext("2d")!;
  const color = teamColor(facts.teamId);
  const sky = context.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, "#222553");
  sky.addColorStop(0.55, "#7a2a62");
  sky.addColorStop(1, "#0d0e1f");
  context.fillStyle = sky;
  context.fillRect(0, 0, width, height);

  // The flight of a six, over the lower half.
  context.strokeStyle = "#ffffff40";
  context.lineWidth = 6;
  context.setLineDash([4, 22]);
  context.lineCap = "round";
  context.beginPath();
  context.moveTo(-20, 1_180);
  context.quadraticCurveTo(560, 330, 1_010, 640);
  context.stroke();
  context.setLineDash([]);
  context.fillStyle = "#fff6ea";
  context.beginPath();
  context.arc(1_010, 640, 26, 0, Math.PI * 2);
  context.fill();

  context.fillStyle = color;
  context.beginPath();
  context.moveTo(0, 700);
  context.lineTo(width, 610);
  context.lineTo(width, 1_010);
  context.lineTo(0, 1_100);
  context.fill();

  const text = (
    words: string,
    y: number,
    size: number,
    look: { color: string; weight?: number; italic?: boolean },
  ) => {
    const style = (px: number) => `${look.italic ? "italic " : ""}${look.weight ?? 600} ${px}px ${FONT}`;
    context.font = style(size);
    const wide = context.measureText(words).width;
    if (wide > width - 160) context.font = style((size * (width - 160)) / wide);
    context.fillStyle = look.color;
    context.fillText(words, 80, y);
  };
  text("KRIKBUZZ LIVE", 130, 44, { color: "#fff6ea", weight: 900, italic: true });
  text("Our player of the match", 300, 50, { color: "#ffc53d" });
  const [first, ...rest] = facts.name.split(" ");
  text(rest.length > 0 ? first! : "", 420, 100, { color: "#fff6ea", weight: 900, italic: true });
  text(rest.join(" ") || first!, 560, 150, { color: "#fff6ea", weight: 900, italic: true });
  text(`+${facts.percent} points`, 860, 150, { color: "#0d0e1f", weight: 900, italic: true });
  text(`of win chance for ${getTeam(facts.teamId).name}`, 950, 46, { color: "#0d0e1f" });
  text(facts.figures.join("  ·  "), 1_160, 54, { color: "#fff6ea", weight: 750 });
  text(facts.result, 1_230, 38, { color: "#fff6ea" });
  text(MATCH.record ? describeRecord(MATCH.record) : `${MATCH.title}, simulated match`, 1_285, 32, {
    color: "#b5b8da",
    weight: 500,
  });
}

/** Opens the share sheet of the phone, or saves the picture where there is none. Returns what to say. */
export async function shareCard(canvas: HTMLCanvasElement, facts: CardFacts): Promise<string> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) return "The picture could not be made. Take a screenshot instead.";
  const file = new File([blob], "player-of-the-match.png", { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text: `${facts.name}. ${facts.result}. ${location.href}` });
      return "";
    } catch (problem) {
      // The fan has closed the sheet, which is an answer too.
      if (problem instanceof DOMException && problem.name === "AbortError") return "";
    }
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  return "The picture is saved in your downloads.";
}
