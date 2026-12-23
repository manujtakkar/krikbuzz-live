import type { WicketKind } from "@krikbuzz/shared";
import type { BallFacts } from "./ballFacts";
import { toPatterns, type Vocabulary } from "./check";

/**
 * Words that say nothing about other balls, the match or the players. Left out on purpose: again,
 * another, more, still, continues, first, last, best, record, match, over (as a noun), captain, form.
 */
const SAFE = `
a an the this that these those it its he his him himself they them their who which what how it's that's there's
here's what's he's isn't doesn't didn't can't couldn't and or but as at by for from in into of off on onto over
past through across along around against between to towards toward up down away with without while so just only
not no is are was be been being has have had do does did can cannot could get gets got getting go goes going
come comes coming there here now then than any some such quite very too enough when where one ones anything
during under after ahead everyone

ball bat blade willow batter batsman bowler fielder fielders fielding field gap gaps crowd fans umpire signal
signals signalled arms shot shots stroke run runs running score scores scored scoring scoreboard total tally
crease delivery bowl bowls bowling deliver delivers delivered delivering middle middles middled connection
contact connects connected power timing placement touch style class elegance control confidence intent effort
energy skill technique precision patience discipline focus force authority flair poise ease joy delight drama
magic beauty brilliance quality composure aggression purpose conviction noise cheers applause pressure trouble
problem problems answer moment reward rewards rewarded result results resulting way work job contest battle duel
statement treat gift gifts gifted gifting things

hit hits hitting play plays played playing strike strikes striking struck smash smashes smashed smashing slam
slams slammed slamming hammer hammers hammered hammering crunch crunches crunched crunching crash crashes
crashed crashing launch launches launched launching dispatch dispatches dispatched dispatching send sends sent
sending push pushes pushed pushing place places placed placing find finds found finding time times timed powers
powered powering thump thumps thumped blast blasts blasted blasting muscle muscles muscled punish punishes
punished punishing clear clears cleared clearing pierce pierces pierced piercing pick picks picked picking take
takes took taking collect collects collected collecting steal steals earn earns earned earning add adds added
adding give gives gave given giving concede concedes conceded conceding cost costs bring brings brought bringing
put puts putting show shows showing make makes made making look looks looked looking watch watches watched
watching see sees seeing keep keeps kept keeping let lets letting try tries tried trying fail fails failed
failing unable deny denies denied denying restrict restricts restricted restricting
allow allows allowing race races raced racing rush rushes speeds speeding flies flying roll rolls rolled
disappears travels cheer cheered roar roars roared erupt erupts erupting applaud applauds celebrate celebrates
celebration love loves enjoy enjoys enjoyed thrill thrills thrilled excite excites rise rises raise raises
raised test tests testing attack attacks attacking move moves moving tick ticks ticking manage manages managed
squeeze squeezes negotiate negotiates handle handles handled handling respect respects challenge challenges
challenged command commands unleash unleashes produce produces produced producing execute executes executed
capitalise capitalises capitalize capitalizes use uses used using reach reaches face faces facing works worked
working batting display leave leaves leaving complete completes completed completing taken blow worth forces
forcing pinch pinches serves struggle struggles struggling apply applies room infield batters partner search
searches searching reply greets greeted
bisect bisects split splits thread threads threaded threading caress caresses caressed glide glides glided
whistles whistled thunders rockets scorches trickles cruises raising reaching gather gathers gathered jubilant
ecstatic delighted

crack cracks cracked cream creams creamed lace laces laced carve carves carved belt belts belted wallop
wallops walloped swat swats swatted slap slaps slapped spank spanks spanked smoke smokes smoked bludgeon
bludgeons bludgeoned whack whacks whacked clobber clobbers clobbered heave heaves heaved swing swings swung
swinging lean leans leaned leaning ease eases eased easing tap taps tapped dab dabs dabbed nurdle nurdles
nurdled strokes stroked fly flew zip zips zipped slip slips slipped sneak sneaks sneaked squeezed settle
settles settled wait waits waited waiting ask asks asked asking question questions answers answered pay pays
paid price punishment suffer suffers call calls called calling stay stays stayed smother smothers smothered
shut shuts frustrate frustrates tie ties tied lock locks locked thrash thrashes thrashed flay flays flayed

flash blink instant hurry doing money mess disaster side all nobody everybody else man right front far under
mile miles wall rock granite lightning bullet rocket tracer missile arrow gem jewel peach gold golden diamond
cracker ripper scorcher dream poetry feast party hush silence silences silenced alive wild loud louder
deafening song songs singing dance dances dancing breath breathtaking heart hearts perfection happy pleased
pumped helpless hapless silky smooth lusty hefty thumping crushing booming rasping ripping meaty crunchy

good great fine lovely beautiful brilliant superb excellent wonderful magnificent glorious gorgeous marvellous
splendid terrific fantastic fabulous incredible amazing stunning sensational spectacular perfect pure clean
crisp sweet elegant classy stylish graceful exquisite delightful delicious neat tidy smart clever cheeky sharp
quick swift fierce ferocious brutal savage powerful strong solid firm calm cool composed confident assured
patient careful cautious watchful sensible bold brave fearless positive aggressive mighty massive huge big
enormous colossal monstrous giant safe secure tight accurate precise disciplined probing tricky difficult hard
tough easy simple comfortable gentle soft little small tiny valuable vital crucial important key useful handy
clinical ruthless merciless emphatic thunderous blistering scorching dazzling electric thrilling exciting
pleasing impressive outstanding remarkable sublime majestic regal bright lively busy alert nimble brisk bad poor
costly quiet absolute real true sheer decisive dangerous frustrated frustrating free-flowing welcome

well nicely neatly cleanly crisply sweetly beautifully brilliantly superbly wonderfully magnificently gloriously
perfectly precisely smartly cleverly sharply quickly swiftly fiercely powerfully strongly firmly solidly calmly
coolly confidently patiently carefully cautiously watchfully sensibly boldly bravely aggressively brutally
mightily massively safely securely tightly accurately easily simply comfortably gently softly completely
absolutely really truly effortlessly majestically clinically ruthlessly elegantly gracefully emphatically
successfully efficiently effectively decisively smoothly impressively crucially hugely slightly

oh ooh whoa wow yes boom bang crash`;

const kindIs =
  (...kinds: WicketKind[]) =>
  ({ wicket }: BallFacts) =>
    wicket !== null && kinds.includes(wicket.kind);
const isWicket = ({ wicket }: BallFacts) => wicket !== null;
const isSix = ({ boundary }: BallFacts) => boundary === 6;
const isBoundary = ({ boundary }: BallFacts) => boundary !== null;
const inTheAir = ({ boundary, wicket }: BallFacts) => boundary === 6 || wicket?.kind === "caught";
const never = () => false;

/** Deeds of only the batter, or only the bowler. Words that suit both, such as "strikes", are left out. */
const BATTING =
  "hits?|plays?|played|smash(?:es|ed)?|slam(?:s|med)?|hammer(?:s|ed)?|crunch(?:es|ed)?|launch(?:es|ed)?|drives?|" +
  "drove|cuts?|pull(?:s|ed)?|flick(?:s|ed)?|sweeps?|swept|glanc(?:es|ed)|loft(?:s|ed)?|edg(?:es|ed)|" +
  "block(?:s|ed)?|defend(?:s|ed)?|miss(?:es|ed)?|picks? up|scampers?|shot|stroke|bat|blade";
const BOWLING = "bowls|bowling|delivers|delivered|delivery|conced(?:es|ed)|strays|strayed|overstep(?:s|ped)";
const GOT_OUT = "out|caught|bowled|lbw|stumped|run out|trapped|dismissed|gone";

export const ENGLISH_WORDS: Vocabulary = {
  normalise: (text) =>
    text
      .toLowerCase()
      .replace(/[’‘]/g, "'")
      .replace(/(?<=[a-z])-(?=[a-z])/g, " ")
      .replace(/\s+/g, " "),
  nameOf: (name) => name,
  safe: new Set(SAFE.replace(/-/g, " ").trim().split(/\s+/)),
  numbers: {
    zero: 0,
    two: 2,
    couple: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
  },
  conditions: toPatterns([
    // Words that are harmless alone, but not in these phrases.
    ["(?:right|left) (?:hand|arm)\\w*|(?:front|back) foot|(?:leg|off|on) side", never],
    ["(?:full|top) (?:marks|value|credit|power|reward)", () => true],
    ["straight (?:to|at|into) (?:the |a )?(?:field\\w*|hands|crowd)|straight bat", () => true],
    ["on (?:its|their) feet|(?:silence|noise|cheers|joy|delight) in the stands", () => true],
    ["(?:at|to|in|through|first|the) (?:the )?slips?", never],
    ["left the bat", ({ batRuns }) => batRuns > 0],

    // Where the ball went.
    ["down the ground", ({ zone }) => zone === "long on" || zone === "long off"],
    ["fine leg", ({ zone }) => zone === "fine leg"],
    ["square leg", ({ zone }) => zone === "square leg"],
    ["mid ?wicket", ({ zone }) => zone === "midwicket"],
    ["long on", ({ zone }) => zone === "long on"],
    ["long off", ({ zone }) => zone === "long off"],
    ["(?:extra )?covers?", ({ zone }) => zone === "cover"],
    ["point", ({ zone }) => zone === "point"],
    ["third man", ({ zone }) => zone === "third man"],

    // What the batter did.
    ["drives?|driven|driving|drove|drill(?:s|ed)|punch(?:es|ed)", ({ stroke }) => stroke === "drive"],
    ["cuts?|cutting|slash(?:es|ed)", ({ stroke }) => stroke === "cut"],
    ["pull(?:s|ed|ing)?|swivels", ({ stroke }) => stroke === "pull"],
    ["flick(?:s|ed|ing)?|clip(?:s|ped)|whip(?:s|ped)", ({ stroke }) => stroke === "flick"],
    ["sweep(?:s|ing)?|swept", ({ stroke }) => stroke === "sweep"],
    ["glanc(?:e|es|ed|ing)", ({ stroke }) => stroke === "glance"],
    ["loft(?:s|ed|ing)?", ({ stroke }) => stroke === "loft"],
    ["edg(?:e|es|ed|ing)|nick(?:s|ed)?", ({ stroke }) => stroke === "edge"],
    ["wrists?|wristy|tuck(?:s|ed)|nudg(?:es|ed)", ({ stroke }) => stroke === "flick" || stroke === "glance"],
    ["guid(?:es|ed)|steer(?:s|ed)", ({ stroke }) => stroke === "cut" || stroke === "glance"],
    [
      "block(?:s|ed|ing)?|defen[cs]e|defensive(?:ly)?|defend(?:s|ed|ing)?|dead bat",
      ({ stroke }) => stroke === "block",
    ],
    ["miss(?:es|ed|ing)?|(?:thin|fresh) air|close", ({ stroke }) => stroke === "miss"],
    ["beat(?:s|en|ing)?", ({ stroke, boundary }) => stroke === "miss" || boundary !== null],

    // How the batter got out. "Run out" has to come before "out". The runs a batter had are not known.
    ["(?:out|gone|caught|bowled|lbw|stumped|falls|departs|dismissed) for \\w+", never],
    ["run out|runout|throws?|thrown", kindIs("runout")],
    ["all out|not out", never],
    ["out of the middle", ({ batRuns }) => batRuns > 0],
    ["out of (?:the park|here|the ground|sight)|deep into|ends? up in|never coming back", isSix],
    ["out of reach|(?:nobody|no one) (?:can|could) stop|no stopping", isBoundary],
    ["(?:makes?|made) no mistakes?", (facts) => isWicket(facts) || isBoundary(facts)],
    ["leg before(?: wicket)?|lbw|plumb|trap(?:s|ped|ping)?|pinn(?:ed|ing)|pins", kindIs("lbw")],
    ["stump(?:ed|ing)", kindIs("stumped")],
    ["(?:caught )?behind", ({ stroke, wicket }) => stroke === "edge" && wicket?.kind === "caught"],
    ["caught|catch(?:es)?|holds?|held", kindIs("caught")],
    ["hands?|palms|gloves", kindIs("caught", "stumped")],
    ["taken by", ({ wicket, batRuns }) => wicket?.kind === "caught" || batRuns > 0],
    ["leav(?:e|es|ing) (?:it|that|the ball)", never],
    ["stop(?:s|ped|ping)?", ({ boundary }) => boundary === null],
    ["castle[sd]?|clean(?:s|ed) up|timber|gate|shatter(?:s|ed|ing)?|rattle[sd]?|rattling", kindIs("bowled")],
    ["knock(?:s|ed)? over|uproot(?:s|ed)?", kindIs("bowled")],
    ["bowled", kindIs("bowled", "caught", "lbw")],
    ["stumps|bails", kindIs("bowled", "stumped", "runout")],
    ["short of|is short|was short", kindIs("stumped", "runout")],
    ["pads?", ({ extraType, wicket }) => extraType === "legbye" || wicket?.kind === "lbw"],
    ["between (?:the )?wickets", ({ runs, boundary }) => runs > 0 && boundary === null],
    [
      "back for (?:two|2|a second|the second)|(?:a|the) second(?: run)?",
      ({ runs, boundary }) => runs === 2 && !boundary,
    ],
    [
      "back for (?:three|3|a third|the third)|(?:a|the) third(?: run)?",
      ({ runs, boundary }) => runs === 3 && !boundary,
    ],
    [
      "wicket|dismiss(?:es|ed|al|ing)?|depart(?:s|ed|ing|ure)?|out|finger|falls?|fallen|falling|walks?|walking|" +
        "trudges|pavilion|break(?:s|ing)? through|breakthrough|back|packing|removes?|claims?|setback|heartbreak",
      isWicket,
    ],
    ["gone", (facts) => isWicket(facts) || isSix(facts)],

    // A total, for the team or for a player. The facts only hold the runs of this one ball.
    ["(?:total|score|scoreboard|tally)(?: [a-z]+){0,2} \\d+|\\d+ on the (?:score)?board", never],
    ["(?:has|have|had|is on|now on|moves? to|moving to|goes to|gets to|up to|reach(?:es|ing)?) \\d+", never],

    // Runs and extras.
    ["(?:the|this|an?|his|good|great|tight|quiet|costly|solid|strong|big|poor) over", never],
    ["no runs?|scoreless|dots?|nothing|empty", ({ runs }) => runs === 0],
    ["one run|singles?", ({ runs, batRuns }) => runs === 1 || batRuns === 1],
    ["(?:over|beyond) the (?:rope|ropes|fence|boundary|field)|into the (?:crowd|stands)|stands", isSix],
    ["six|sixer|maximum|sails?|sailing|soars?|soaring|towering|distance", isSix],
    ["boundary|ropes?|fence", isBoundary],
    ["fours?", ({ runs, batRuns }) => runs === 4 || batRuns === 4],
    ["air|aerial|high|sky|skies|skied", inTheAir],
    ["along the (?:ground|carpet|turf)", (facts) => facts.zone !== null && !inTheAir(facts)],
    [
      "scamper(?:s|ed|ing)?|scrambl(?:e|es|ed|ing)|sprint(?:s|ed|ing)?|hustles?|strolls?|jogs?|trots?|cross(?:es)?",
      ({ runs, boundary }) => runs > 0 && boundary === null,
    ],
    ["rotat(?:e|es|ed|ing|ion)", ({ runs, boundary }) => runs % 2 === 1 && boundary === null],
    ["free hit", ({ freeHit, extraType }) => freeHit || extraType === "noball"],
    ["no ball|overstep(?:s|ped|ping)?|follows?", ({ extraType }) => extraType === "noball"],
    ["wides?|stray(?:s|ed|ing)?|wayward|drifts", ({ extraType }) => extraType === "wide"],
    ["leg byes?", ({ extraType }) => extraType === "legbye"],
    ["byes?", ({ extraType }) => extraType === "bye"],
    ["extras?|penalty|free", ({ extraType }) => extraType !== null],
    [
      "keeper|wicketkeeper",
      ({ stroke, extraType, wicket }) =>
        stroke === "miss" ||
        stroke === "edge" ||
        extraType === "wide" ||
        extraType === "bye" ||
        wicket?.kind === "stumped",
    ],
  ]),
  mixUps: ({ batter, bowler, out, fielder }) => {
    const notOut = [batter, bowler, fielder].filter((name) => name !== null && name !== out);
    return [
      [`${bowler}(?:'s)? (?:[a-z]+ly )?(?:${BATTING})`, "the bowler was not batting"],
      [`${batter}(?:'s)? (?:[a-z]+ly )?(?:${BOWLING})`, "the batter was not bowling"],
      [
        `(?:${notOut.join("|")}) (?:(?:is|was|gets) (?:${GOT_OUT})|departs|walks|falls|has to go)`,
        "that player did not get out",
      ],
      [`(?:${GOT_OUT}) by ${out}`, "that player is the one who got out"],
    ];
  },
};
