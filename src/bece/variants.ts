import type { Objective, SubjectBank } from './types.ts';
// Each row links a term, an observable example and a defining feature.
// Rotate the direction of the task, keeping alternatives in the same topic.
const cases: Record<string, string> = {
  Science: `
Matter
solid|ice cube|fixed shape and volume
liquid|cooking oil at room temperature|fixed volume but takes the container’s shape
gas|steam in a kettle|expands to fill the vessel
plasma|ionised matter inside a lightning bolt|free ions and electrons in an ionised gas
Mixtures and changes
filtration|trapping sand on paper|insoluble particles stay behind a porous barrier
distillation|recovering pure water from brine|vapour is cooled and collected
magnetic separation|lifting iron from sulphur with a magnet|one component is attracted by a magnetic field
chromatography|splitting ink into bands on paper|components travel at different rates with a solvent
Living cells
nucleus|a cell copies its chromosomes before division|stores most DNA in a plant cell
chloroplast|a leaf cell absorbs sunlight to make sugar|contains chlorophyll for photosynthesis
cell wall|a rigid outer layer supports an onion cell|provides cellulose reinforcement
mitochondrion|muscle cells use oxygen to release energy|site of most aerobic ATP production
Plant systems
transpiration|water vapour leaves a leaf|water loss through stomata
pollination|a bee carries pollen to a stigma|transfer of pollen from anther to stigma
germination|a root emerges from a soaked seed|embryo resumes growth
dispersal|wind carries winged fruits away|offspring can grow away from the parent
Human body systems
heart|blood is pumped to the lungs|muscular chambers drive circulation
kidney|urea leaves the blood in urine|filters blood and regulates water balance
lung|oxygen passes from air to blood|gas exchange in alveoli
small intestine|glucose enters blood through villi|absorbs most digested nutrients
Ecosystems
producer|grass makes its own food|converts light into stored chemical energy
primary consumer|a grasshopper eats grass|feeds directly on plants
secondary consumer|a frog eats a plant-eating insect|feeds on herbivores
decomposer|fungi break down fallen leaves|recycles nutrients from dead tissue
Forces and motion
friction|brake pads slow a wheel|opposes sliding between surfaces
gravity|a released mango falls|attraction between masses
upthrust|water supports a boat|upward force from displaced fluid
tension|a taut rope pulls a bucket|pull transmitted along a stretched cord
Energy
conduction|the handle of a metal spoon in soup heats up|thermal transfer along a solid
convection|warm water rises above cooler water|heat moves with circulating fluid
radiation|sunlight warms a roof|energy travels across a vacuum
evaporation|sweat dries and cools skin|energetic particles escape a liquid surface
Light and sound
reflection|a face appears in a mirror|a wave bounces from a surface
refraction|a straw appears bent in water|a wave bends as its speed changes at a boundary
dispersion|a prism makes a spectrum|white light separates into colours
absorption|a black surface gains heat in sunlight|incident energy is taken into the material
Electricity
switch|a pupil opens a circuit by pressing a lever|makes or breaks a conducting path
fuse|a thin wire melts during an overload|interrupts excessive current once
ammeter|a technician reads 0.3 A|measures current in series
voltmeter|a pupil checks potential difference across a lamp|measures voltage in parallel`,
  'Social Studies': `
Map skills
scale|1 cm represents 5 km|relates map distance to actual distance
key|a blue line stands for a river|explains symbols
north arrow|a pointer marks north|indicates orientation
contour|a line links sites at 200 metres|joins points of equal elevation
Weather and climate
rain gauge|the station records 15 mm of rainfall|collects precipitation
anemometer|a rotating cup device records wind speed|measures how fast air moves
wind vane|an arrow points towards the source of wind|shows wind direction
barometer|a reading falls to 990 hPa|measures atmospheric pressure
Environment
afforestation|trees establish woodland on formerly treeless land|creates new forest cover
terracing|a slope is shaped into steps|reduces slope length on hillsides
mulching|dry grass covers bare garden beds|surface cover limits moisture loss
crop rotation|maize alternates with beans in successive seasons|changes crops over time on one plot
Population and settlement
immigration|a family arrives from abroad to settle in Ghana|entry into a country to live
emigration|a resident leaves Ghana to settle abroad|departure from a country to live elsewhere
internal migration|a family moves from Tamale to Wa|change of residence within national borders
natural increase|births exceed deaths by 200|population gain from births minus deaths
Family and identity
nuclear family|two parents and their children form a household|parents and children only
extended family|a household includes cousins and grandparents|kin beyond parents and children
patrilineal descent|a child belongs to the father’s clan|lineage traced through males
matrilineal descent|a child belongs to the mother’s clan|lineage traced through females
Governance
legislature|Parliament passes a bill|makes laws
executive|ministers implement a national programme|implements public policy
judiciary|a court interprets a disputed law|resolves legal disputes
electoral commission|officials organise a national poll|administers public elections
Citizenship and peace
mediation|a neutral neighbour helps two families find their own settlement|third party facilitates agreement
arbitration|both sides accept a binding ruling by a chosen expert|a neutral person decides the dispute
negotiation|two traders directly agree on a new price|parties bargain without an intermediary
litigation|a judge hears a civil claim|settlement through court proceedings
Resources and production
land|a farmer uses fertile soil|natural resources used in production
labour|an assistant spends hours harvesting|human effort in production
capital|a workshop buys a machine|produced equipment used to make goods
enterprise|a founder risks savings to organise a factory|coordinates inputs and bears business risk
Trade and enterprise
export|Ghana sells cocoa to another country|goods leave the country for sale
import|Ghana buys machinery from abroad|goods enter the country from overseas
barter|a farmer swaps maize for fish directly|exchange without money
retail|a shop sells one pen to a pupil for cash|sale to the final consumer
Money and development
saving|a pupil keeps part of a weekly allowance|reserves income for later
borrowing|a trader receives a loan|creates an obligation to repay
budgeting|a class plans income and spending before a trip|allocates expected resources
taxation|a government collects a compulsory levy|raises public revenue by mandatory payments`,
  Computing: `
Computer systems
RAM|open applications lose working data after a power cut|volatile working memory
SSD|documents survive shutdown on flash storage|persistent storage without moving parts
CPU|a processor executes an instruction|carries out program instructions
GPU|a chip renders a complex 3D scene|parallel graphics processing
Computer systems
scanner|a paper drawing becomes a digital image|captures flat documents
projector|a laptop image fills a wall|enlarges a display onto a surface
microphone|a pupil records a speech|captures sound as input
printer|a class gets paper copies of its newsletter|produces hard copies
Document production
header|the school name repeats at the top of each page|repeating upper margin content
footer|page numbers appear at the bottom of each sheet|repeating lower margin content
mail merge|each letter has a different recipient from a register|combines a template and records
page break|the next chapter starts on a fresh page|forces content onto the next page
Presentations and publishing
transition|one slide fades into the next|effect between slides
animation|a title flies in after a click|effect applied to a slide object
speaker notes|a presenter privately reads prompts|provides cues outside the projected slide
slide master|a logo is positioned once for every layout|central control of repeated slide design
Spreadsheets
SUM|a teacher adds all fees collected|total of numeric values
AVERAGE|a pupil divides total marks by the number of marks|arithmetic mean
MAX|a coach finds the longest jump|greatest numeric value
COUNT|a clerk counts cells containing numbers|number of numeric entries
Spreadsheets
absolute reference|$B$3|column and row both stay fixed on copying
relative reference|B3|both coordinates adjust when copied diagonally
fixed column|$B3|only the row can adjust
fixed row|B$3|only the column can adjust
Networks and digital communication
router|traffic moves between networks|forwards packets across networks
network switch|wired computers on a LAN exchange frames|forwards frames by hardware address
wireless access point|a tablet joins the school LAN by Wi-Fi|provides wireless access to a local network
network cable|a technician connects two Ethernet ports with copper wire|physical medium for wired signals
Algorithms and programming
sequence|instructions run once in the listed order|straight-line execution
selection|a program chooses a message based on a score|conditional branching
iteration|a loop prints each name in a register|repetition of instructions
assignment|a program stores 10 in a variable|sets a variable’s value
Algorithms and programming
integer|number of desks|whole number type
Boolean|whether a door is open|true or false value
string|a pupil’s full name|sequence of text characters
floating point|a temperature of 23.75 degrees|numeric type for fractional measurements
Robotics and artificial intelligence
sensor|a robot detects a nearby wall|measures a physical condition
actuator|a motor turns the wheels|converts a control signal into movement
controller|a board processes inputs to decide direction|runs the control algorithm
battery|stored chemical energy powers a rover|provides electrical energy from cells`,
  'Religious and Moral Education': `
God and creation
stewardship|a class protects a stream from waste|responsible care for creation
gratitude|a family gives thanks after harvest|appreciation for benefits received
compassion|a pupil comforts a grieving friend|concern for another’s suffering
humility|a winner acknowledges others without boasting|modesty about achievements
Worship and festivals
Eid al-Fitr|Muslims celebrate the end of Ramadan|festival following the fasting month
Christmas|Christians celebrate the birth of Jesus|commemorates the Nativity
Easter|Christians celebrate the resurrection of Jesus|commemorates the risen Christ
Homowo|Ga communities remember overcoming hunger|festival associated with hooting at hunger
Worship and festivals
prayer|a worshipper asks God for guidance|communication with the divine
fasting|a believer abstains from food for a religious period|voluntary abstinence as spiritual discipline
pilgrimage|a believer travels to a sacred place for worship|religious journey
almsgiving|a worshipper gives supplies to people in need|charitable giving to those in need
Rites of passage
naming|relatives formally give a baby a name|welcomes an infant into a community
puberty rite|a community marks a young person’s transition towards adulthood|recognises coming of age
marriage|two consenting adults exchange wedding vows|recognises a union of spouses
funeral|mourners gather to honour a deceased relative|communal farewell after death
Family and community
cooperation|neighbours pool labour to repair a path|working jointly towards a goal
tolerance|a pupil respects a different belief without adopting it|acceptance of differences
confidentiality|a friend keeps a harmless private matter private|protecting entrusted information
hospitality|a household welcomes a traveller|kind treatment of guests
Religious leadership
imam|a leader guides congregational Islamic prayer|leads worship in a mosque
pastor|a minister cares for a Christian congregation|guides a church community
traditional priest|a custodian leads rites at a traditional shrine|officiates in indigenous shrine worship
chief|a traditional ruler presides over a durbar|customary leadership of a traditional area
Moral choices
honesty|a pupil admits breaking a window|truthfulness despite possible loss
punctuality|a prefect arrives at the agreed time|keeping time commitments
perseverance|a learner keeps trying after setbacks|sustained effort despite difficulty
forgiveness|a friend lets go of resentment after an apology|releasing a personal grievance
Moral choices
bribery|a player offers money to influence a referee|offering a benefit for unfair favour
nepotism|a manager favours an unqualified relative|unfair preference based on family ties
plagiarism|a pupil submits another author’s poem as original|claiming another person’s creative work
gossip|a group spreads rumours about an absent friend|idle talk about another’s private life
Work, money and leisure
thrift|a pupil avoids wasteful purchases|careful use of limited money
generosity|a child freely shares a meal|willingness to give
accountability|a treasurer explains every payment to the class|answering for entrusted resources
contentment|a pupil values what is available without envy|satisfaction with what one has
Family and community
apology|a pupil says sorry for an insult|expresses regret for wrongdoing
restitution|a pupil replaces a damaged book|restores a loss caused to another
mediation|a neutral elder helps opponents reach agreement|facilitates dialogue between parties
reconciliation|former rivals restore their friendship|repairs a broken relationship`,
  'Creative Arts and Design': `
Design process
research|a designer interviews market traders|collects user needs
ideation|a team sketches many alternative logos|generates possible solutions
prototyping|a pupil builds a trial model from card|makes a sample to try out
evaluation|users rate the finished sign against the brief|judges success against criteria
Elements and principles
line|a pencil traces a continuous path|a mark with length and direction
texture|a clay pot has a rough surface|surface quality felt or seen
value|a painter moves from light grey to dark grey|degree of lightness or darkness
shape|a closed outline forms a triangle|enclosed two-dimensional area
Elements and principles
contrast|a white title stands against black|strong difference between elements
symmetry|both halves of a mask mirror each other|matching parts across an axis
rhythm|a motif repeats at regular intervals|repetition creates visual movement
proportion|a portrait compares head size to body size|size relationship between parts
Drawing and visual communication
hatching|parallel strokes create shade|single-direction shading lines
cross-hatching|two layers of lines intersect|crossed sets of shading strokes
stippling|tiny dots build a shadow|tone created by dot density
blending|a pupil smooths charcoal with a stump|softens boundaries between tones
Visual arts practice
weaving|a weft passes over and under warp threads|interlaces two sets of yarn
batik|wax prevents dye reaching parts of cloth|wax-resist decoration
collage|newspaper pieces are pasted onto card|assembles attached fragments
carving|a sculptor cuts shapes out of wood|removes material from a solid block
Visual arts practice
coiling|clay ropes are stacked into a pot|builds walls with rolled strips
pinching|a thumb opens a clay ball and fingers squeeze the walls|forms clay through direct finger pressure
slab building|flat clay sheets join into a box|constructs with flat clay panels
throwing|a potter shapes spinning clay|uses a rotating potter’s wheel
Music notation
semibreve|four crotchet beats|equal in duration to two minims
minim|two crotchet beats|half a semibreve
crotchet|one crotchet beat|equal to two quavers
quaver|half a crotchet beat|one eighth of a semibreve
Music performance
crescendo|a choir grows gradually louder|increasing volume
diminuendo|a chorus gradually becomes softer|decreasing volume
accelerando|a drummer steadily speeds up|increasing tempo
ritardando|a band slows towards the end|gradual reduction in tempo
Dance
locomotor movement|a dancer travels across the stage|moves the body from place to place
non-locomotor movement|a dancer twists on one spot|movement without travelling
unison|all dancers perform the same gesture together|identical simultaneous movement
canon|one group repeats a phrase after another starts it|staggered entry of the same phrase
Drama
monologue|one actor delivers a long solo speech|extended speech by one character
dialogue|two characters exchange spoken lines|conversation between characters
mime|an actor silently shows pulling a rope|action communicated without speech
improvisation|actors invent a scene as they perform|spontaneous unscripted performance`,
  'Career Technology': `
Hygiene and environment
reduction|a shop orders less packaging|prevents waste at source
reuse|a jar becomes a pencil holder|uses an object again without reprocessing
recycling|old paper is pulped into new sheets|reprocesses waste into new material
composting|vegetable scraps decay into soil conditioner|biological breakdown of organic waste
Food ingredients and preparation
boiling|yam cooks immersed in bubbling water|cooking in liquid at boiling point
steaming|food cooks over rising water vapour|heat supplied by vapour above water
baking|bread cooks in a dry oven|dry enclosed oven heat
deep frying|dough cooks submerged in hot oil|cooking by immersion in fat
Food ingredients and preparation
sieving|flour passes through fine mesh|separates particles by size
whisking|egg whites become foamy|incorporates air by rapid beating
kneading|bread dough is repeatedly pressed and folded|develops the gluten network through working dough
grating|a carrot is rubbed over sharp perforations|produces thin shreds
Textiles and sewing
tacking|long removable stitches hold pieces before machining|temporary stitching
hemming|a folded skirt edge is secured|finishes a turned garment edge
gathering|threads are pulled to fit a wide skirt to a narrow band|draws fullness into a smaller space
darning|threads are woven across a hole in a sock|repairs worn fabric by replacing missing threads
Materials
thermoplastic|a plastic sheet softens again on heating|can be reshaped repeatedly by heat
thermosetting plastic|a cured resin cannot be remelted for moulding|permanently sets after curing
ferrous metal|a steel rod contains mostly iron|metal based on iron
non-ferrous metal|a copper wire contains no iron|metal without an iron base
Tools and processes
try square|a pupil checks a right angle on timber|tests squareness
marking gauge|a line is scratched parallel to a board edge|marks a constant offset from an edge
compasses|a pupil draws a circle from a centre|marks arcs at a set radius
steel rule|a pupil measures a strip in millimetres|reads linear dimensions from graduations
Tools and processes
vice|a bench fixture holds a workpiece firmly|clamps material between jaws
plane|a blade removes thin shavings along timber|smooths wood with a set cutting iron
drill|a rotating bit makes a hole|bores circular openings
file|a toothed bar smooths a metal edge|removes small amounts with many cutting teeth
Mechanisms and circuits
pulley|a rope runs over a grooved wheel to lift a flag|redirects a pull using a wheel and cord
lever|a bar pivots on a fulcrum|rigid arm turns about a fixed point
inclined plane|a ramp helps load a cart|sloping surface trades distance for effort
gear pair|two toothed wheels mesh|transmits rotation through interlocking teeth
Design and making
brief|a client describes a need for a portable stool|states the design problem
specification|a stool must support a stated load|sets measurable requirements
working drawing|a maker follows dimensioned front and side views|communicates construction details graphically
prototype|a maker builds a trial stool|physical model for testing
Careers and enterprise
revenue|a trader adds up sales receipts before expenses|total income from sales
profit|sales income exceeds all costs|positive difference after costs
loss|total costs exceed sales income|shortfall after expenses
break-even|sales exactly cover total costs|neither gain nor shortfall`,
};
function caseItems(source: string, variant: number): Objective[] {
  const lines = source.trim().split('\n');
  const items: Objective[] = [];
  for (let i = 0; i < lines.length; i += 5) {
    const topic = lines[i],
      rows = lines.slice(i + 1, i + 5).map((line) => line.split('|'));
    const direction = (variant + i / 5) % 4;
    const answer = [0, 2, 1, 0][direction];
    for (const row of rows) {
      const [term, example, feature] = row;
      const prompt = [
        `Which term best fits this example? “${example}”`,
        `Which feature best describes ${term}?`,
        `Which example best illustrates the following description? “${feature}”`,
        `Which term matches this description? “${feature}”`,
      ][direction];
      const [b, c, d] = rows.filter((r) => r !== row).map((r) => r[answer]);
      items.push([
        topic,
        prompt,
        row[answer],
        b,
        c,
        d,
        `${term} — ${feature}. Example — ${example}.`,
      ]);
    }
  }
  return items;
}

type Reading = {
  topic: string;
  names: string;
  days: string;
  places: string;
  goods: string;
  questions: string;
  passage: (who: string, when: string, where: string, what: string, n: number, m: number) => string;
  reason: (n: number, m: number) => string;
};
const readings: Record<string, Reading> = {
  'English Language': {
    topic: 'Reading comprehension',
    names: 'Adjoa Kojo Akosua Esi Kofi Yaa Kwesi Ama',
    days: 'Monday Tuesday Wednesday Thursday Friday Saturday Sunday',
    places:
      'at school|at the market|at the library|at the church|at home|at the station|at the park|at the community centre',
    goods: 'books|pens|rulers|pencils|erasers|folders|bags|markers',
    questions:
      'Who received the supplies?|On which day did the delivery arrive?|Where did the handover take place?|What did the club send?|How many items remained after sharing?',
    passage: (w, d, p, g, n, m) =>
      `Our club arranged a delivery for the exhibition. On ${d}, ${w} received ${n} ${g} ${p}. After giving ${m} to a friend, ${w} kept the rest for the exhibition.`,
    reason: (n, m) =>
      `Subtract the amount shared from the original delivery. ${n} − ${m} = ${n - m}.`,
  },
  French: {
    topic: 'Compréhension écrite',
    names: 'Fatou Kofi Aïcha Jean Marie Éric Adama Yao',
    days: 'lundi mardi mercredi jeudi vendredi samedi dimanche',
    places:
      'au marché|à la gare|au stade|à la ferme|à la bibliothèque|au parc|à la maison|à la plage',
    goods: 'livres|stylos|cahiers|crayons|sacs|ballons|paniers|chapeaux',
    questions:
      'Qui reçoit le colis ?|Quel jour le colis arrive-t-il ?|Où arrive le colis ?|Que contient le colis ?|Combien d’objets reste-t-il après le don ?',
    passage: (w, d, p, g, n, m) =>
      `Le club prépare une fête. Le colis arrive ${d} ${p}. ${w} reçoit le colis de ${n} ${g} et en donne ${m} à une amie. Le reste est pour la fête.`,
    reason: (n, m) => `On retire les objets donnés. ${n} − ${m} = ${n - m}.`,
  },
  'Ghanaian Language (Twi)': {
    topic: 'Akenkan ne nteaseɛ',
    names: 'Kofi Ama Kwame Afia Yaw Abena Kojo Akua',
    days: 'Dwoada Benada Wukuada Yawda Fida Memeneda Kwasida',
    places: 'sukuu mu|gua so|afuo mu|fie|asɔredan mu|adanseɛbea|adidibea|agoprama so',
    goods: 'nwoma|pɛn|ankaa|mango|kosua|nkukuo|bɔɔl|nkotokuo',
    questions:
      'Hwan na ɔnyaa nneɛma no?|Da bɛn na ɔnyaa nneɛma no?|Ɛhe na ɔnyaa nneɛma no?|Dɛn na ɔnyaeɛ?|Bere a ɔmaa n’adamfo bi no, ɛkaa sɛn?',
    passage: (w, d, p, g, n, m) =>
      `${d} anɔpa no, ${w} nyaa ${g} ${n} wɔ ${p}. Ɔmaa n’adamfo emu ${m}. Ɔde deɛ ɛkaeɛ no kɔmaa ne maame.`,
    reason: (n, m) => `Yi deɛ ɔde maa n’adamfo no firi ne nyinaa mu. ${n} − ${m} = ${n - m}.`,
  },
  Arabic: {
    topic: 'القراءة',
    names: 'علي عمر خالد حامد يوسف أحمد حسن سامي',
    days: 'السبت الأحد الاثنين الثلاثاء الأربعاء الخميس الجمعة',
    places: 'المدرسة|السوق|المكتبة|الحديقة|البيت|المحطة|المزرعة|الملعب',
    goods: 'كتابًا|قلمًا|دفترًا|كيسًا|صندوقًا|كوبًا|طبقًا|مفتاحًا',
    questions:
      'من تسلم الهدية؟|في أي يوم تسلم الهدية؟|أين تسلم الهدية؟|ماذا تسلم؟|كم بقي معه بعد أن أعطى صديقه نصيبه؟',
    passage: (w, d, p, g, n, m) =>
      `يوم ${d} تسلم ${w} هدية في ${p}. كانت الهدية ${n} ${g}. أعطى صديقه ${m} منها واحتفظ بالباقي.`,
    reason: (n, m) => `نطرح ما أعطاه لصديقه من العدد الكلي. ${n} − ${m} = ${n - m}.`,
  },
};
const vocabulary: Record<string, string> = {
  'Reading comprehension': `Vocabulary|Which word fits the meaning|Which meaning matches|Which sentence takes the word
cautious|careful to avoid danger|The ___ driver checked both ways twice.
generous|willing to give freely|The ___ farmer donated half the harvest.
patient|able to wait calmly|The ___ visitor waited quietly for hours.
curious|eager to learn|The ___ child asked how the engine worked.
reluctant|unwilling to act|Despite encouragement, she remained ___ to speak.
fragile|easily broken|Handle this ___ glass with care.
scarce|in short supply|During the drought clean water became ___.
ancient|belonging to the distant past|The historian studied an ___ civilisation.
transparent|allowing a clear view through it|We could see through the ___ sheet.
portable|easy to carry|The tiny radio is light and ___.
whisper|speak very softly|We must ___ so the baby stays asleep.
borrow|take for a time and return|May I ___ your pen until lunch?
mend|repair a damaged object|Can you ___ this torn shirt?
postpone|move to a later date|Rain forced us to ___ the game until next week.
predict|say what will happen|Can you ___ tomorrow’s weather?
although|introduces a contrast|___ the path was steep, we climbed it easily.
because|shows a cause|She stayed home ___ she was ill.
unless|except if|You cannot enter ___ you have a ticket.
before|earlier than|Wash your hands ___ you begin cooking.
until|up to the time that|Wait here ___ I return.
herd|group of cattle|A ___ of cows crossed the road.
flock|group of birds|A ___ of geese flew overhead.
swarm|large group of insects|A ___ of bees surrounded the hive.
fleet|group of ships|A ___ of fishing vessels left port.
choir|group of singers|The church ___ sang three hymns.
their|belonging to them|The pupils packed ___ bags.
there|in that place|Put the basket over ___.
they’re|short form of they are|I think ___ ready to leave.
your|belonging to you|Please tell me ___ name.
you’re|short form of you are|I know ___ a good friend.`,
  'Compréhension écrite': `Vocabulaire|Quel mot correspond à cette définition|Quelle définition correspond à ce mot|Quelle phrase complète-t-on avec ce mot
boulanger|personne qui fabrique du pain|Le ___ prépare les baguettes.
médecin|personne qui soigne les malades|Le ___ examine le patient.
tailleur|personne qui confectionne des vêtements|Le ___ coud un pantalon.
pêcheur|personne qui attrape des poissons|Le ___ lance son filet dans la mer.
maçon|personne qui construit des murs|Le ___ pose les briques.
école|lieu où les élèves étudient|Les élèves vont à l’___ pour apprendre.
marché|lieu de vente avec des étals|Les marchands installent leurs étals au ___.
gare|lieu de départ des trains|Le train entre en ___.
hôpital|lieu où on soigne des patients|Le chirurgien travaille à l’___.
bibliothèque|lieu où on emprunte des livres|Je rends mon roman à la ___.
stylo|instrument pour écrire à l’encre|Mon ___ n’a plus d’encre.
gomme|objet pour effacer le crayon|Je retire le trait de crayon avec une ___.
règle|instrument pour tracer des lignes droites|Je mesure le trait avec une ___ graduée.
cahier|ensemble de pages pour écrire|Je note la leçon dans mon ___.
cartable|sac pour les affaires scolaires|Je range mes livres dans mon ___.
boire|avaler un liquide|J’ai soif, je veux ___ de l’eau.
dormir|se reposer en fermant les yeux pendant la nuit|Je vais au lit pour ___.
lire|comprendre un texte écrit|Elle ouvre un livre pour ___ un conte.
courir|se déplacer rapidement à pied|Les athlètes vont ___ cent mètres.
chanter|produire une mélodie avec la voix|La chorale va ___ un hymne.
hier|le jour précédent|___, nous avons joué au football.
demain|le jour suivant|___, nous partirons à huit heures.
maintenant|en ce moment|Que fais-tu en ce moment, là, ___ ?
souvent|à de nombreuses reprises|Il vient très ___ nous voir.
jamais|à aucun moment|Il ne ment ___.
heureux|qui ressent de la joie|Il sourit car il est très ___.
triste|qui ressent du chagrin|La perte de son ami le rend ___.
fatigué|qui a besoin de repos|Après la course il est trop ___ pour continuer.
affamé|qui a très faim|Après deux jours sans manger il est ___.
malade|qui souffre d’une maladie|Il a la grippe, il est ___.`,
  'Akenkan ne nteaseɛ': `Nsɛmfua|Asɛmfua bɛn na ɛkyerɛ yei|Deɛn na asɛmfua yi kyerɛ|Kasamu bɛn na asɛmfua yi hyɛ mu
ɔkyerɛkyerɛfoɔ|obi a ɔkyerɛ adesua|___ no kyerɛ sukuufoɔ no adeɛ.
ɔkuafoɔ|obi a ɔyɛ kuayɛ|___ no dua aburoo wɔ n’afuo mu.
ɔpɔnkɔtefoɔ|obi a ɔte pɔnkɔ so|___ no te pɔnkɔ no so.
ɔtɔnfoɔ|obi a ɔtɔn nneɛma|___ no gye sika firi adetɔfoɔ hɔ.
ɔyarefoɔ|obi a ne ho nyɛ|___ no kɔɔ ayaresabea kɔgyee aduro.
ani|deɛ yɛde hwɛ adeɛ|Yɛde yɛn ___ hwɛ adeɛ.
aso|deɛ yɛde te asɛm|Yɛde yɛn ___ te asɛm.
hwene|deɛ yɛde te hua|Yɛde yɛn ___ te hua.
nsa|deɛ yɛde kyere adeɛ|Yɛde yɛn ___ kyere adeɛ.
nan|deɛ yɛde nante|Yɛde yɛn ___ nante.
nsuo|adeɛ a yɛnom de kum sukɔm|Sukɔm de me nti memaa me ho ___ nom.
aduane|deɛ yɛdi de kum ɛkɔm|Ɛkɔm de no nti ɔdii ___.
mpaboa|deɛ yɛhyɛ wɔ nan ase|Ɔhyɛɛ ___ wɔ ne nan ase.
kyɛ|deɛ yɛhyɛ wɔ tiri so|Ɔhyɛɛ ___ wɔ ne tiri so.
kente|ntoma a wɔnwene no nnidisoɔ|Ɔnwenee ___ maa ɔhene no.
agya|ɔbarima a ɔwoo wo|Me ___ yɛ ɔbarima a ɔwoo me.
ɛna|ɔbaa a ɔwoo wo|Me ___ yɛ ɔbaa a ɔwoo me.
wofa|wo maame nuabarima|Me maame nuabarima yɛ me ___.
sewaa|wo papa nuabaa|Me papa nuabaa yɛ me ___.
nana|wo maame anaa wo papa awofoɔ mu baako|Me maame maame yɛ me ___.
ɔkyena|da a ɛdi ɛnnɛ akyi|Sɛ ɛnnɛ yɛ Dwoada a, ___ yɛ Benada.
ɛnnora|da a ɛdi ɛnnɛ anim|Sɛ ɛnnɛ yɛ Fida a, ___ yɛ Yawda.
anɔpa|berɛ a adeɛ rekye|Yɛka maakye ___.
awia|berɛ a owia wɔ soro pɛɛ|Yɛka maaha ___.
anwummerɛ|berɛ a owia rekɔtɔ|Yɛka maadwo ___.
sukuu|baabi a mmɔfra kɔsua adeɛ|Mmɔfra kɔ ___ kɔsua adeɛ.
ayaresabea|baabi a wɔsa yadeɛ|Wɔde ɔyarefoɔ no kɔɔ ___.
gua|baabi a wɔdi dwa|Adetɔnfoɔ tɔn nneɛma wɔ ___ so.
asɔredan|dan a Kristofoɔ som wɔ mu|Kristofoɔ hyiaeɛ wɔ ___ mu.
afuo|baabi a wɔdua nnɔbaeɛ|Ɔkuafoɔ no dua bayere wɔ ___ mu.`,
  القراءة: `المفردات|ما الكلمة المناسبة لهذا التعريف|ما معنى هذه الكلمة|أي جملة تكملها هذه الكلمة
طبيب|شخص يعالج المرضى|أبي ___ يعالج المرضى.
معلم|شخص يدرس التلاميذ|عمي ___ يشرح الدرس.
فلاح|شخص يزرع الأرض|جدي ___ يزرع الذرة.
نجار|شخص يصنع الأثاث من الخشب|أخي ___ يصنع الأبواب الخشبية.
خباز|شخص يصنع الخبز|جاري ___ يخبز الأرغفة.
المدرسة|مكان يتعلم فيه التلاميذ|يذهب التلاميذ إلى ___ للدراسة.
المستشفى|مكان لعلاج المرضى|نقلت سيارة الإسعاف المريض إلى ___.
السوق|مكان لبيع السلع وشرائها|ذهبت أمي إلى ___ لشراء الخضار.
المكتبة|مكان لاستعارة الكتب|استعرت قصة من ___.
المسجد|مكان يصلي فيه المسلمون جماعة|ذهب أبي إلى ___ لصلاة الجمعة.
القلم|أداة للكتابة بالحبر|أكتب بالحبر مستخدما ___.
الممحاة|أداة لمحو الخطأ|أزيل أثر الرصاص باستخدام ___.
المسطرة|أداة لقياس الطول ورسم الخطوط|أرسم خطا مستقيما باستخدام ___.
الحقيبة|وعاء لحمل الكتب|أضع كتبي في ___ وأحملها على ظهري.
السبورة|لوحة يكتب عليها المعلم|كتب المعلم الدرس بالطباشير على ___.
يقرأ|يطالع نصا مكتوبا|فتح الولد الكتاب وهو ___ القصة.
يشرب|يتناول سائلا|العطشان ___ الماء.
ينام|يستريح مغمضا عينيه في الليل|الطفل ___ في فراشه طوال الليل.
يسمع|يدرك الصوت بأذنه|هو ___ صوت الطائر بأذنه.
يكتب|يسجل الكلمات بالقلم|التلميذ ___ رسالة بالقلم.
الأم|المرأة التي ولدت الطفل|___ هي التي ولدت الطفل.
الأب|والد الطفل|___ هو والد الطفل.
العم|أخو الأب|___ هو أخو أبي.
الخال|أخو الأم|___ هو أخو أمي.
الجد|والد الأب أو الأم|___ هو والد أبي.
أمس|اليوم السابق|زرنا المدرسة ___ قبل يومنا هذا.
غدا|اليوم التالي|سنذهب ___ بعد يومنا هذا.
صباحا|في أول النهار|أستيقظ عند شروق الشمس ___.
ليلا|بعد غروب الشمس وحلول الظلام|نرى النجوم في الظلام ___.
دائما|في كل وقت|هو صادق في كل وقت، فهو يقول الحق ___.`,
};
function lexical(spec: Reading, v: number) {
  const [header, ...entries] = vocabulary[spec.topic].split('\n');
  const [topic, ...questions] = header.split('|');
  const out: Objective[] = [];
  for (let i = 0; i < entries.length; i += 5) {
    const group = entries.slice(i, i + 5).map((line) => line.split('|'));
    const direction = (v + i / 5) % 4;
    for (const row of group) {
      const [word, definition, sentence] = row;
      const prompt =
        direction === 3
          ? sentence
          : questions[direction] +
            ' — ' +
            (direction ? word : definition) +
            (spec === readings.Arabic ? '؟' : '?');
      const a = direction === 3 ? 0 : direction;
      const [b, c, d] = group.filter((r) => r !== row).map((r) => r[a]);
      out.push([
        topic,
        prompt,
        row[a],
        b,
        c,
        d,
        word + ' — ' + definition + '. ' + sentence.replace('___', word),
      ]);
    }
  }
  return out;
}
function language(spec: Reading, v: number): Objective[] {
  const out: Objective[] = [];
  for (let i = 0; i < 2; i++) {
    const fields = [
      spec.names.split(' '),
      spec.days.split(' '),
      spec.places.split('|'),
      spec.goods.split('|'),
    ];
    const n = 22 + v * 8 + i,
      m = 2 + ((i * 3 + v) % 8);
    const indices = [i, (i * 2 + v) % 7, (i * 3 + v * 2) % 8, (i * 5 + v * 3) % 8];
    const [w, d, p, g] = fields.map((f, k) => f[indices[k]]);
    const passage = spec.passage(w, d, p, g, n, m);
    for (const [j, q] of spec.questions.split('|').entries()) {
      const options =
        j === 4
          ? [n - m, n + m, n, m].map(String)
          : [0, 1, 2, 3].map(
              (k) => fields[j][(indices[j] + k * (v % 2 ? 3 : 1)) % fields[j].length],
            );
      const audio = spec === readings.French && i === 0;
      out.push([
        audio ? 'Compréhension orale' : spec.topic,
        passage + '\n\n' + q,
        options[0],
        options[1],
        options[2],
        options[3],
        j === 4 ? spec.reason(n, m) : options[0] + ' — ' + passage,
      ]);
    }
  }
  return out.concat(lexical(spec, v));
}
function maths(v: number): Objective[] {
  const out: Objective[] = [];
  function item(topic: string, prompt: string, key: number, why: string, ...wrong: number[]) {
    const choices = [
      ...new Set([...wrong, key + 1, key - 1, key + 2, key + 3].filter((x) => x !== key && x >= 0)),
    ];
    out.push([
      topic,
      prompt,
      String(key),
      ...choices.slice(0, 3).map(String),
      why + ' = ' + key + '.',
    ] as Objective);
  }
  for (let k = 0; k < 2; k++) {
    const a = 3 + v * 2 + k,
      b = a + 2,
      c = 2 + k + v,
      x = a * b;
    const number = 'Number',
      fraction = 'Fractions and percentages',
      rate = 'Ratio and rates',
      algebra = 'Algebra',
      graph = 'Patterns and graphs',
      geo = 'Geometry',
      area = 'Mensuration',
      stats = 'Statistics and probability';
    item(
      number,
      `Evaluate ${b} + ${a} × ${c}.`,
      b + a * c,
      `Multiply first. ${b} + ${a * c}`,
      (a + b) * c,
      x + c,
      a + b + c,
    );
    item(
      number,
      `What is the square root of ${x * x}?`,
      x,
      `${x} × ${x} gives the radicand. √${x * x}`,
      2 * x,
      x * x,
      x + 10,
    );
    item(
      fraction,
      `Find ${a * 5}% of ${20 * b}.`,
      x,
      `${a * 5} × ${20 * b} ÷ 100`,
      x * 2,
      x * 5,
      b,
    );
    item(
      fraction,
      `A bag costing GH₵${10 * x} is discounted by 20%. How much is paid in cedis?`,
      8 * x,
      `Keep 80% of the price. 0.8 × ${10 * x}`,
      2 * x,
      12 * x,
      10 * x - 20,
    );
    item(
      rate,
      `A car travels ${x * c} km in ${c} hours at constant speed. How many kilometres will it cover in ${b} hours?`,
      x * b,
      `${x * c} ÷ ${c} × ${b}`,
      x,
      x * c,
      x * b * c,
    );
    item(
      rate,
      `Divide ${(a + b) * c} oranges in the ratio ${a} to ${b}. Find the smaller share.`,
      a * c,
      `${a} × ${(a + b) * c} ÷ ${a + b}`,
      b * c,
      a + b,
      c,
    );
    item(
      'Sets',
      `Of a class, ${a * 2} play football, ${b * 2} play netball and ${c} play both. How many play at least one?`,
      2 * (a + b) - c,
      `Subtract the overlap once. ${2 * a} + ${2 * b} − ${c}`,
      2 * (a + b),
      2 * (a + b) + c,
      2 * (a + b - c),
    );
    item(
      'Sets',
      `How many subsets, including the empty set, does a set of ${a} distinct objects have?`,
      2 ** a,
      `Two choices per object. 2^${a}`,
      a * a,
      a * 2,
      a,
    );
    item(
      algebra,
      `Solve ${a}x + ${c} = ${x + c}.`,
      b,
      `Subtract ${c} then divide by ${a}. ${x} ÷ ${a}`,
      x,
      a,
      x + c,
    );
    item(
      algebra,
      `If y = ${a}, evaluate y² − ${c}.`,
      a * a - c,
      `${a}² − ${c}`,
      a * a + c,
      2 * a - c,
      (a - c) ** 2,
    );
    item(
      graph,
      `Find the next term in the arithmetic progression ${b}, ${b + a}, ${b + 2 * a}, …`,
      b + 3 * a,
      `Add the common difference. ${b + 2 * a} + ${a}`,
      b + 4 * a,
      2 * (b + 2 * a),
      b + 2 * a + 1,
    );
    item(
      graph,
      `What is the gradient through (0, ${b}) and (${c}, ${b + x * c})?`,
      x,
      `Change in y divided by change in x. ${x * c} ÷ ${c}`,
      x * c,
      b + x * c,
      b,
    );
    item(
      geo,
      `Two angles of a triangle measure ${5 * a}° and ${5 * b}°. Find the third in degrees.`,
      180 - 5 * (a + b),
      `180 − ${5 * a} − ${5 * b}`,
      5 * (a + b),
      180 - 5 * a,
      360 - 5 * (a + b),
    );
    item(
      geo,
      `Find the sum in degrees of the interior angles of a convex polygon with ${b} sides.`,
      180 * a,
      `(${b} − 2) × 180`,
      b * 180,
      (b - 1) * 180,
      360,
    );
    item(
      area,
      `A rectangle measures ${a} cm by ${b} cm. What is its perimeter in cm?`,
      2 * (a + b),
      `2 × (${a} + ${b})`,
      x,
      a + b,
      2 * x,
    );
    item(
      area,
      `Find the volume in cm³ of a cuboid with edges ${a}, ${b} and ${c} cm.`,
      x * c,
      `${a} × ${b} × ${c}`,
      x,
      a + b + c,
      2 * (x + a * c + b * c),
    );
    item(
      area,
      `A circle has radius ${7 * a} cm. Using π = 22/7, calculate its circumference in cm.`,
      44 * a,
      `2 × 22/7 × ${7 * a}`,
      22 * a,
      14 * a,
      154 * a * a,
    );
    item(
      stats,
      `Find the median of ${b}, ${a - 1}, ${b + 1}, ${a}, ${a + 1}.`,
      a + 1,
      `Order the five values. The third value is ${a} + 1`,
      a,
      b,
      b + 1,
    );
    item(
      stats,
      `The mean of three numbers is ${x}. Two are ${b} and ${a}. Find the third.`,
      3 * x - a - b,
      `3 × ${x} − ${b} − ${a}`,
      3 * x,
      x - a - b,
      x + a + b,
    );
    item(
      stats,
      `A bag contains ${a} red beads and ${20 - a} blue beads. One bead is picked at random. What percentage chance is there of red?`,
      5 * a,
      `${a} ÷ 20 × 100`,
      100 - 5 * a,
      a,
      20 - a,
    );
  }
  return out;
}
export function expand(p: SubjectBank): SubjectBank {
  const more = [0, 1, 2, 3].flatMap((v) =>
    p.subject === 'Mathematics'
      ? maths(v)
      : readings[p.subject]
        ? language(readings[p.subject], v)
        : caseItems(cases[p.subject], v),
  );
  return { ...p, objective: p.objective.concat(more) };
}
