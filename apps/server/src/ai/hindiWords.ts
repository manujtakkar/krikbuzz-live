import type { WicketKind } from "@krikbuzz/shared";
import type { BallFacts } from "./ballFacts";
import { toPatterns, type Condition, type Vocabulary } from "./check";

/** Each part of a player's name in Devanagari. First the invented players of the old demo match, then the real ones. */
const NAME_PARTS: Record<string, string> = {
  Ishvar: "ईश्वर",
  Talekar: "तालेकर",
  Devan: "देवन",
  Morwal: "मोरवाल",
  Kabir: "कबीर",
  Zaveri: "ज़वेरी",
  Neelan: "नीलन",
  Achari: "आचारी",
  Tanish: "तनीश",
  Goradia: "गोराडिया",
  Samar: "समर",
  Dhunna: "धुन्ना",
  Omkar: "ओंकार",
  Paldhe: "पालधे",
  Jatin: "जतिन",
  Revankar: "रेवणकर",
  Yuvan: "युवान",
  Kesarwal: "केसरवाल",
  Farid: "फ़रीद",
  Mominkar: "मोमिनकर",
  Arjav: "आर्जव",
  Lokhil: "लोखिल",
  Nikhil: "निखिल",
  Barodkar: "बारोडकर",
  Pranav: "प्रणव",
  Sohalia: "सोहालिया",
  Zubin: "ज़ुबिन",
  Katrak: "कात्रक",
  Adil: "आदिल",
  Merchanti: "मर्चेंटी",
  Vihaan: "विहान",
  Tolani: "तोलानी",
  Manav: "मानव",
  Chitrakar: "चित्रकार",
  Gautam: "गौतम",
  Rindani: "रिंदानी",
  Imran: "इमरान",
  Qasbati: "क़स्बाती",
  Lakshan: "लक्षण",
  Devrukh: "देवरुख",
  Eshan: "ईशान",
  Bhotkar: "भोटकर",
  Nakul: "नकुल",
  Sardeshi: "सरदेशी",

  Rohit: "रोहित",
  Sharma: "शर्मा",
  Virat: "विराट",
  Kohli: "कोहली",
  Rishabh: "ऋषभ",
  Pant: "पंत",
  Suryakumar: "सूर्यकुमार",
  Yadav: "यादव",
  Axar: "अक्षर",
  Patel: "पटेल",
  Shivam: "शिवम",
  Dube: "दुबे",
  Hardik: "हार्दिक",
  Pandya: "पांड्या",
  Ravindra: "रवींद्र",
  Jadeja: "जडेजा",
  Kuldeep: "कुलदीप",
  Arshdeep: "अर्शदीप",
  Singh: "सिंह",
  Jasprit: "जसप्रीत",
  Bumrah: "बुमराह",
  KL: "केएल",
  Rahul: "राहुल",
  Dinesh: "दिनेश",
  Karthik: "कार्तिक",
  Ravichandran: "रविचंद्रन",
  Ashwin: "अश्विन",
  Mohammed: "मोहम्मद",
  Shami: "शमी",
  Bhuvneshwar: "भुवनेश्वर",
  Kumar: "कुमार",
  Sanju: "संजू",
  Samson: "सैमसन",
  Abhishek: "अभिषेक",
  Ishan: "ईशान",
  Kishan: "किशन",
  Tilak: "तिलक",
  Varma: "वर्मा",
  Varun: "वरुण",
  Chakaravarthy: "चक्रवर्ती",
  Reeza: "रीज़ा",
  Hendricks: "हेंड्रिक्स",
  Quinton: "क्विंटन",
  de: "डी",
  Kock: "कॉक",
  Aiden: "एडन",
  Markram: "मार्करम",
  Tristan: "ट्रिस्टन",
  Stubbs: "स्टब्स",
  Heinrich: "हेनरिक",
  Klaasen: "क्लासेन",
  David: "डेविड",
  Miller: "मिलर",
  Marco: "मार्को",
  Jansen: "यानसन",
  Keshav: "केशव",
  Maharaj: "महाराज",
  Kagiso: "कगिसो",
  Rabada: "रबाडा",
  Anrich: "एनरिक",
  Nortje: "नॉर्खिया",
  Tabraiz: "तबरेज़",
  Shamsi: "शम्सी",
  Mohammad: "मोहम्मद",
  Rizwan: "रिज़वान",
  Babar: "बाबर",
  Azam: "आज़म",
  Shan: "शान",
  Masood: "मसूद",
  Iftikhar: "इफ़्तिख़ार",
  Ahmed: "अहमद",
  Shadab: "शादाब",
  Khan: "ख़ान",
  Haider: "हैदर",
  Ali: "अली",
  Nawaz: "नवाज़",
  Asif: "आसिफ़",
  Shaheen: "शाहीन",
  Shah: "शाह",
  Afridi: "अफ़रीदी",
  Haris: "हारिस",
  Rauf: "रऊफ़",
  Naseem: "नसीम",
  Tim: "टिम",
  Seifert: "साइफ़र्ट",
  Finn: "फ़िन",
  Allen: "एलन",
  Rachin: "रचिन",
  Glenn: "ग्लेन",
  Phillips: "फ़िलिप्स",
  Mark: "मार्क",
  Chapman: "चैपमैन",
  Daryl: "डेरिल",
  Mitchell: "मिचेल",
  Santner: "सैंटनर",
  James: "जेम्स",
  Neesham: "नीशम",
  Matt: "मैट",
  Henry: "हेनरी",
  Lockie: "लॉकी",
  Ferguson: "फ़र्ग्यूसन",
  Jacob: "जैकब",
  Duffy: "डफ़ी",

  Jake: "जेक",
  "Fraser-McGurk": "फ़्रेज़र-मैकगर्क",
  Marsh: "मार्श",
  Mitch: "मिच",
  Owen: "ओवेन",
  Sam: "सैम",
  Harper: "हार्पर",
  Jack: "जैक",
  Edwards: "एडवर्ड्स",
  Chaudhary: "चौधरी",
  Ben: "बेन",
  Dwarshuis: "ड्वारशुइस",
  Xavier: "ज़ेवियर",
  Bartlett: "बार्टलेट",
  Spencer: "स्पेंसर",
  Johnson: "जॉनसन",
  Adam: "एडम",
  Zampa: "ज़ैम्पा",
  Prabhsimran: "प्रभसिमरन",
  Shreyas: "श्रेयस",
  Iyer: "अय्यर",
  Siraj: "सिराज",
  Prince: "प्रिंस",
};
export const hindiName = (name: string) =>
  name
    .split(" ")
    .map((part) => NAME_PARTS[part] ?? part)
    .join(" ");

/**
 * Words that say nothing about other balls, the match or the players. Left out on purpose: again (फिर),
 * in a row (लगातार), first (पहला), last (आखिरी), match (मैच), innings (पारी), over (ओवर), captain (कप्तान).
 */
const SAFE = `
का की के को से में पर ने तक ओर तरफ़ और या लेकिन मगर भी ही तो न नहीं कि जो वो वह ये यह इस उस इसे उसे इन उन इनका
उनका उनकी उनके उन्होंने इसका इसकी इसके उसका उसकी उसके अपने अपनी अपना क्या कैसे कैसा कैसी कितना कितनी कितने बस अब
यहां वहां जहां जब तब साथ लिए द्वारा बिना नीचे पार बीच पास सामने दूर एक कोई कुछ पूरी पूरा पूरे है हैं था थे थी थीं हो हुआ हुई हुईं हुए
होकर होता होती बेहद बहुत काफ़ी ज़रा थोड़ा इतना इतनी इतने ऐसा ऐसी ऐसे वाला वाली वाले

गया गई गईं गए जा जाता जाती जाते रहा रही रहे कर करके करते करता करती किया किए करने दिया दी दीं दिए दे देता देती देते देकर
लिया ली लीं ले लेता लेते लेकर लगाया लगाई लगाए लगा लगी लगे लगाते लगाकर मारा मारी मारे मारते मारकर भेजा भेजी भेजे भेज
भेजते भेजकर खेला खेली खेले खेल खेलते खेलकर खेलने जड़ा जड़ी जड़े जड़ जड़ते जड़कर निकला निकली निकले निकल निकाला निकाली
निकाले निकालते निकालकर पहुंचा पहुंची पहुंच पहुंचाया पहुंचाई पहुंचाते आया आई आए आ आती आते मिला मिली मिले मिलता जुड़ा
जुड़े जोड़ा जोड़े जोड़ जोड़ते बटोरा बटोरे बटोर बटोरते चुराया चुराए चुरा चुराते दौड़ा दौड़े दौड़ दौड़कर दौड़ते दौड़ी भागे भागकर भागते
रोका रोकी रोके रोक रोकते रोककर संभाला संभाली संभल संभलकर देखा देखी देखते देखकर देखिए देखो देख रखा रखी रखे रख
रखते रखकर दिखाया दिखाई दिखाए दिखा दिखाते सका सके सकी पाया पाए पाई पाते बनाया बनाए बनाई बनाते बनाकर बना बनी बने
झूम झूमे झूमा झूमी उठा उठी उठे उठकर गूंज गूंजी गूंजा गूंजे बजी बजाई बजा बजाते छू छूकर गुज़री गुज़र गुज़रती चली चला चले चल घुमाया
घुमाकर घुमा मोड़ा मोड़कर धकेला धकेलकर चीरती चीरते चीरकर पड़ा पड़ी पड़े कहा कहते कहिए बोल बोला
लगकर सीधे रूप उठाई उठाया हल्का हल्की हल्के बखूबी खूब एकदम बिल्कुल कामयाब सफल लेने रह हैरान बेबस परेशान निराश
निराशा खुश सिर्फ़ केवल मात्र ढूंढा ढूंढी ढूंढ ढूंढकर ढूंढते बदली बदलते बदलकर तैनात मौजूद खड़ा खड़े भेजने मारने
लगाने राह रास्ता बैठे बाज़ी घातक जानदार कसकर सम्मान आक्रमण प्रदर्शन लायक देखने कहने गड़गड़ाहट टकराकर टकराई सा सी
होते समय टाइम हासिल दिलाया दिलाई ठोका ठोक जमाया जमाई रवाना तरह चलते धीरे

गेंद बल्ला बल्ले बल्लेबाज़ बल्लेबाज़ी गेंदबाज़ गेंदबाज़ी शॉट रन रनों फ़ील्डर फ़ील्डरों फ़ील्डिंग गैप जगह अंपायर इशारा स्कोर
स्कोरबोर्ड खाते नाम टीम क्रीज़ मैदान दिशा दर्शक दर्शकों भीड़ फ़ैंस स्टेडियम मुकाबला टक्कर जंग तालियां ताली तालियों सीटी सीटियां
ढोल नगाड़े शोर जश्न धूम माहौल रौनक आवाज़ नज़ारा नज़र नज़रें दिल बात मज़ा मज़े तारीफ़ जवाब दबाव राहत खुशी जोश जलवा
जादू कमाल अंदाज़ टाइमिंग प्लेसमेंट नियंत्रण कौशल हुनर मेहनत कोशिश प्रयास ताकत ताक़त दम ज़ोर तेज़ी फुर्ती चतुराई समझदारी
सावधानी सूझबूझ आत्मविश्वास धैर्य संयम नज़ाकत नफ़ासत शान सफ़ाई मज़बूती आसानी आराम प्रहार हमला वार धमाका

शानदार ज़बरदस्त बेहतरीन लाजवाब खूबसूरत ख़ूबसूरत सुंदर दमदार करारा करारी करारे ज़ोरदार ताकतवर दिलकश क्लासिक सटीक सधा सधी
सधे कसा कसी कसे अच्छा अच्छी अच्छे बढ़िया गज़ब अद्भुत बेजोड़ बेमिसाल उम्दा मज़ेदार रोमांचक मज़बूत ठोस साफ़ सही बड़ा बड़ी बड़े
लंबा लंबी लंबे विशाल भारी आसान मुश्किल कठिन कड़ा कड़ी कड़े कड़क तगड़ा तगड़ी निडर बहादुर आक्रामक शांत चतुर चालाक समझदार
सतर्क सावधान सुरक्षित फुर्तीला फुर्तीले चुस्त मुस्तैद तैयार धमाकेदार धुआंधार तूफ़ानी आतिशी झन्नाटेदार महत्वपूर्ण अहम कीमती
उपयोगी खतरनाक शाही प्यारा प्यारी नन्हा छोटा छोटी

निकाल चीरता देखता देखती पूछा पूछे बनकर बन खुला खोला खोले गोली तीर रॉकेट बिजली धूल आग बवाल तहलका जान ध्यान चैन सांसें
तोहफ़ा तोहफ़े इनाम सज़ा कीमत सवाल दीवार चट्टान पलक झपकते पल बिछाया बिछाई बांधकर बांधा बांधे चौकन्ना चौकन्ने खुद अकेले
मुस्कान बल्लेबाजी घुमाई घुमाते घुमाने बॉल जबर्दस्त खिलाफ थमा थमी थम छाया छा जैसा जैसी जैसे मानो मान बांहें बाहें फैलाईं फैलाए फैलाकर जाने जाना
आने आना बढ़ाया बढ़ाई बढ़े पहुंचे पहुंचकर सरका सरकाया सरकाकर थपकी थपकाया दे डाला डाली कूटा कूट ठोंका ठोंक तोड़ा तोड़
फोड़ा पटका पटक रौंदा उधेड़ा उधेड़ झोंक झोंका झोंकी थर्राया

वाह अरे ओह भई जनाब दोस्तों लीजिए सुनिए हां जी साहब सलाम ओहो अहा उफ़ बाप रे`;

/** One spelling for sounds that people write in several ways, such as फ़ and फ, or गये and गए. */
const normalise = (text: string) =>
  text
    .normalize("NFC")
    .replace(/[\u093c\u200c\u200d]/g, "") // the dot below a letter, and invisible joiners
    .replace(/\u0901/g, "\u0902") // पाँच and पांच
    .replace(/[ङञणनम]\u094d(?=[क-घच-झट-ढत-धप-भ])/g, "\u0902") // लॉन्ग and लॉंग
    .replace(/(?<=[\p{L}\p{M}])ये(?![\p{L}\p{M}])/gu, "ए")
    .replace(/(?<=[\p{L}\p{M}])यी(?![\p{L}\p{M}])/gu, "ई")
    .replace(/[\u0966-\u096f]/g, (digit) => String(digit.charCodeAt(0) - 0x0966))
    .replace(/[-\s]+/g, " ");

const kindIs =
  (...kinds: WicketKind[]) =>
  ({ wicket }: BallFacts) =>
    wicket !== null && kinds.includes(wicket.kind);
const isWicket = ({ wicket }: BallFacts) => wicket !== null;
const isSix = ({ boundary }: BallFacts) => boundary === 6;
const isBoundary = ({ boundary }: BallFacts) => boundary !== null;
const isNoBall = ({ extraType }: BallFacts) => extraType === "noball";
const never = () => false;

const CONDITIONS: Condition[] = [
  // Our own notes to the model, read out: "Batter's name Miller", "Place square leg".
  ["(?:बल्लेबाज|गेंदबाज) का नाम|^जगह", never],

  // Phrases whose words mean something else when they stand alone.
  ["कोई (?:गलती|चूक|भूल) नहीं", isWicket],
  ["हवा में (?:बल्ला|बल्ले)|बाल बाल(?: बचे| बचा)?", ({ stroke }) => stroke === "miss"],
  ["उंगली ऊपर", kindIs("lbw")],
  ["सीधा बल्ला|सीधे बल्ले|दिन में तारे", () => true],
  ["तेज (?:दौड़|दौड़कर|भागकर|कदमों)", ({ runs, boundary }) => runs > 0 && boundary === null],
  ["दर्शकों की गोद", isSix],
  ["सन्नाटा|सन्नाटे|चारों खाने चित", isWicket],

  // Where the ball went.
  ["फाइन लेग", ({ zone }) => zone === "fine leg"],
  ["स्क्व[ाे]यर लेग", ({ zone }) => zone === "square leg"],
  ["मिड ?विकेट", ({ zone }) => zone === "midwicket"],
  ["ल[ॉो]ंग ऑन", ({ zone }) => zone === "long on"],
  ["ल[ॉो]ंग ऑफ", ({ zone }) => zone === "long off"],
  ["(?:एक्स्ट्रा )?कवर(?:्स)?", ({ zone }) => zone === "cover"],
  ["पॉइंट|प्वाइंट", ({ zone }) => zone === "point"],
  ["थर्ड ?मैन", ({ zone }) => zone === "third man"],

  // What the batter did.
  ["ड्राइव", ({ stroke }) => stroke === "drive"],
  ["कट", ({ stroke }) => stroke === "cut"],
  ["पुल", ({ stroke }) => stroke === "pull"],
  ["फ्लिक", ({ stroke }) => stroke === "flick"],
  ["स्वीप", ({ stroke }) => stroke === "sweep"],
  ["ग्लांस", ({ stroke }) => stroke === "glance"],
  ["कलाई|कलाइयों", ({ stroke }) => stroke === "flick" || stroke === "glance"],
  ["किनारा|किनारे|एज", ({ stroke }) => stroke === "edge"],
  ["डिफेंस|डिफेंड|रक्षात्मक|बचाव|ब्लॉक", ({ stroke }) => stroke === "block"],
  [
    "चूक|चूके|चूका|चूकी|छका|छकाया|छकाकर|छकाती|चकमा|बीट",
    ({ stroke, extraType }) => stroke === "miss" || extraType === "bye",
  ],
  ["दोनों", ({ extraType }) => extraType === "bye"],

  // Leaving the ball alone. The facts never say so.
  ["जाने (?:दिया|दी)", never],

  // How the batter got out. "रन आउट" has to come before "आउट".
  ["रन ?आउट|थ्रो", kindIs("runout")],
  ["ऑल आउट|नॉट आउट|नाबाद", never],
  ["एलबीडब्ल्यू|पगबाधा|उंगली", kindIs("lbw")],
  ["स्टंपिंग|स्टंप आउट", kindIs("stumped")],
  ["कैच आउट|कैच|लपका|लपकी|लपके|लपक|लपककर|पकड़ा|पकड़ी|पकड़े|पकड़|पकड़कर|हाथ|हाथों", kindIs("caught")],
  ["क्लीन बोल्ड|बोल्ड", kindIs("bowled")],
  ["गिल्ली|गिल्लियां|गिल्लियों|स्टंप|स्टंप्स|डंडे|बिखेर|बिखर|बिखरीं|बिखरी|उखाड़|उखड़", kindIs("bowled", "stumped", "runout")],
  [
    "विकेटकीपर|विकेट के पीछे|कीपर",
    ({ stroke, extraType, wicket }) =>
      stroke === "miss" ||
      stroke === "edge" ||
      extraType === "wide" ||
      extraType === "bye" ||
      wicket?.kind === "stumped",
  ],
  [
    "विकेट|विकेटों|आउट|पवेलियन|पैवेलियन|झटका|चटकाया|कामयाबी|सफलता|लौटे|लौटना|लौटा|लौट|वापस|विदा|शिकार|छुट्टी|" +
      "गंवा|गंवाया|गंवाकर|जाल|फंसे|फंसाया|फंस|चलते बने|होगा|चले पवेलियन",
    isWicket,
  ],

  // Totals and scores. The facts only hold the runs of this one ball.
  ["(?:स्कोर|स्कोरबोर्ड)(?: \\S+){0,3} \\d+|(?:\\d+|शून्य) (?:रन )?पर|\\d+ के पार", never],
  // After a comma or a verb, "और एक रन" is "and one run". Elsewhere it is "one more run".
  ["(?<=, |किया |खेला |मारा |गेंद )और एक रन", ({ runs, batRuns }) => runs === 1 || batRuns === 1],
  ["एक और|और एक", never],

  // Runs and extras.
  ["(?:कोई )?रन नहीं|डॉट|खाली गेंद", ({ runs }) => runs === 0],
  ["एक रन|सिंगल", ({ runs, batRuns }) => runs === 1 || batRuns === 1],
  ["स्ट्राइक", ({ runs, boundary }) => runs % 2 === 1 && boundary === null],
  ["चौका|चौके", ({ boundary }) => boundary === 4],
  ["छक्का|छक्के|दर्शकों (?:के बीच|में)|दीर्घा|स्टैंड|स्टैंड्स|गगनचुंबी|आसमान|आसमानी|सैर", isSix],
  ["सीमा रेखा|सीमा|बाउंड्री लाइन|बाउंड्री|रस्सी|रस्सियों", isBoundary],
  ["हवा|हवाई|ऊपर|ऊंचा|ऊंची|उठाकर", (facts) => isSix(facts) || kindIs("caught")(facts)],
  ["उड़|उड़ी|उड़ा|उड़ाया|उड़ाई", (facts) => isSix(facts) || kindIs("caught", "bowled")(facts)],
  ["फ्री ?हिट", (facts) => facts.freeHit || isNoBall(facts)],
  ["नो ?बॉल|रेखा के बाहर|रेखा|लाइन|मौका|मिलेगी|भूल|गलती", isNoBall],
  ["वाइड|भटका|भटकी|भटके|भटक", ({ extraType }) => extraType === "wide"],
  ["लेग बाई", ({ extraType }) => extraType === "legbye"],
  ["बाई", ({ extraType }) => extraType === "bye"],
  ["पैड|पैड्स|पैर", (facts) => facts.extraType === "legbye" || isNoBall(facts) || kindIs("lbw")(facts)],
  ["अतिरिक्त|एक्स्ट्रा", ({ extraType }) => extraType !== null],
  ["बाहर", (facts) => isBoundary(facts) || facts.extraType === "wide" || kindIs("stumped", "runout")(facts)],
];

export const HINDI_WORDS: Vocabulary = {
  normalise,
  nameOf: hindiName,
  safe: new Set(normalise(SAFE).trim().split(" ")),
  numbers: { शून्य: 0, दो: 2, तीन: 3, चार: 4, पांच: 5, छह: 6, छः: 6, छे: 6, सात: 7 },
  // The patterns get the same spelling as the text that they are compared with.
  conditions: toPatterns(CONDITIONS.map(([words, isTrue]) => [normalise(words), isTrue])),
  mixUps: ({ batter, bowler, out, fielder }) => {
    const notOut = [batter, bowler, fielder].filter((name) => name !== null && name !== out);
    return [
      [`${bowler} का (?:\\S+ )?(?:चौका|छक्का|शॉट|बल्ला)`, "the bowler was not batting"],
      [normalise(`${bowler} ने (?:\\S+ ){0,4}(?:मारा|लगाया|जड़ा|खेला)`), "the bowler was not batting"],
      [`${batter} की (?:\\S+ )?(?:गेंद|गेंदबाजी)`, "the batter was not bowling"],
      [`(?:${notOut.join("|")}) (?:आउट|बोल्ड|कैच आउट|रन आउट|एलबीडब्ल्यू)`, "that player did not get out"],
    ];
  },
};
