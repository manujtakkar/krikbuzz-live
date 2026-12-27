/** The pictures are in `public/tour`. Nobody loads them before the tour is open. */
export const SLIDES = [
  {
    picture: "stadium",
    alt: "A six in the 3D stadium: the ball has broken the glass of the screen",
    title: "Cricket in a 3D stadium",
    text: "India v Australia, simulated ball by ball, day and night. The camera follows every shot, and a six breaks your screen. No login needed.",
  },
  {
    picture: "predict",
    alt: "Three buttons to predict the runs of the next over",
    title: "Call the next over",
    text: "Guess the runs before the over starts and win up to 10 points. Open a room, and friends join with a QR code.",
  },
  {
    picture: "ask",
    alt: "Questions about the match, with their answers",
    title: "AI that sticks to the facts",
    text: "Commentary on every ball, in English and हिन्दी. Ask anything about the match. Every number is counted, and if the answer is not there, it says so.",
  },
  {
    picture: "what-if",
    alt: "The 2024 final with the win chance of India after each ball",
    title: "Change history",
    text: "Turn the famous catch of the 2024 final into a six, and see what happens to India's chance. Or watch the highlights in 3D.",
  },
  {
    picture: "stats",
    alt: "Batting leaders of real T20 cricket",
    title: "Real cricket too",
    text: "Real scores, careers, teams and rankings. And three famous T20 matches, played again ball by ball.",
  },
] as const;
