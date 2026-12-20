// Additional short, teacher-marked checks. Kept separate from auto-marked Hub
// questions because equivalent wording, notation or reasoning may be valid.
import type { NaccaIndicator, NaccaQuestion } from '../nacca/types.ts';

type Prompt = [question: string, markingGuide: string];
const maths: Record<string, Prompt[]> = {
  'B5.2.3.1.3': [
    [
      'Write a sharing problem for x ÷ 4 = 7.',
      'A total of x items shared equally among four people gives seven each.',
    ],
    [
      'Write a story for x + 12 = 30.',
      'An unknown starting quantity increases by twelve to thirty.',
    ],
    ['Give a real example of 5x = 40.', 'Five equal groups of unknown size contain forty in all.'],
    [
      'Write a problem about fruit for x − 6 = 9.',
      'Six fruits are removed from an unknown quantity and nine remain.',
    ],
    ['Describe a purchase that fits 3x = 18.', 'Three equally priced items together cost GH₵18.'],
  ],
  'B5.3.1.1.2': [
    [
      'A paper square is folded along a diagonal. What happens to the two halves?',
      'They coincide. Both halves are congruent triangles.',
    ],
    [
      'Fold a rectangular sheet in half so the short sides meet. How does the fold divide the long sides?',
      'Each long side is bisected.',
    ],
    [
      'How many different folds, each through the centre, map a square exactly onto itself?',
      '4. Two along diagonals and two through opposite side midpoints.',
    ],
  ],
  'B5.4.2.1.2': [
    [
      'Design a bag of coloured counters so choosing blue without looking is certain.',
      'A non-empty bag with only blue counters.',
    ],
    [
      'Suggest a bag of five counters so choosing red at random is possible but unlikely.',
      'One or two red, and the rest another colour.',
    ],
    [
      'Choose two colours of counters to make picking green impossible.',
      'Any two colours other than green.',
    ],
    [
      'Make a spinner with four equal sectors where landing on yellow is likely but not certain. How many sectors should be yellow?',
      '3 yellow sectors.',
    ],
  ],
  'B6.1.1.1.1': [
    ['A counter represents 10,000. How many counters model 320,000?', '32'],
    [
      'Show 604,000 using disks worth 100,000 and 1,000. Use the fewest disks.',
      'Six 100,000 disks and four 1,000 disks.',
    ],
    ['A rod represents 1,000. How many rods make one block worth 10,000?', '10'],
    [
      'Six blocks each represent 100,000 and four rods each represent 1,000. What total is shown?',
      '604,000',
    ],
    [
      'Draw a place-value chart showing 308,500.',
      'Three hundred-thousands, zero ten-thousands, eight thousands, five hundreds and no tens or ones.',
    ],
    ['A model has 18 counters worth 10,000 each. How many more are needed to show 250,000?', '7'],
    [
      'A model for 430,000 uses four blocks of 100,000. How many rods worth 10,000 must be added?',
      '3',
    ],
    ['Each dot represents 100,000. Represent one million with dots.', '10 dots.'],
  ],
  'B7.1.3.1': [
    ['Write 7/20 as a percentage.', '35%'],
    ['A jug is 0.6 full. Write the fraction in lowest terms.', '3/5'],
    ['Write 9/25 as a decimal.', '0.36'],
    ['What is 45% of 80?', '36'],
    ['Which is larger, 0.72 or 7/10?', '0.72'],
    ['Ama reads 18 of 24 pages. What percentage has she read?', '75%'],
  ],
  'B7.1.3.2': [
    ['Calculate 2/3 + 1/6.', '5/6'],
    ['Subtract 3/10 from 4/5.', '1/2'],
    ['Find 5/8 + 1/4.', '7/8'],
    ['A 2 m strip loses 3/5 m. How long is the rest?', '1 2/5 m'],
    ['Add 2 1/3 kg and 1 1/2 kg.', '3 5/6 kg'],
    ['How much more is 5/6 L than 1/4 L?', '7/12 L'],
  ],
  'B7.2.3.1': [
    ['Solve 2x + 5 = 17.', 'x = 6'],
    ['Solve 4x − 8 = 20.', 'x = 7'],
    ['Solve x/3 + 2 = 8.', 'x = 18'],
    [
      'Four identical books and a GH₵3 pen cost GH₵31. Write an equation for the price x of a book.',
      '4x + 3 = 31',
    ],
    ['A number doubled then reduced by 3 gives 15. Find the number.', '9'],
    ['A taxi fare of GH₵17 includes GH₵5 plus GH₵2 per kilometre. Find the distance.', '6 km'],
  ],
  'B8.1.3.1': [
    ['Evaluate 3/4 ÷ 1/8.', '6'],
    ['Calculate 5/6 × 3/10.', '1/4'],
    ['Evaluate 2/5 ÷ 4/5.', '1/2'],
    ['Evaluate 1/3 + 2/3 × 1/2.', '2/3'],
    ['How many 3/8 m ribbons can be cut from 3 m?', '8'],
    ['Find 3/5 of 2 1/2 litres.', '1 1/2 L'],
  ],
  'B8.2.3.1': [
    ['Solve 2x ≤ 18.', 'x ≤ 9'],
    ['Solve x − 3 ≥ 8.', 'x ≥ 11'],
    ['Solve 3x + 1 < 16.', 'x < 5'],
    [
      'A basket can carry at most 12 kg. Write an inequality for its load m in kilograms.',
      'm ≤ 12',
    ],
    ['Write an inequality for an age a strictly below 16 years.', 'a < 16'],
    ['How many GH₵4 books can you buy at most with GH₵17?', '4'],
  ],
  'B8.4.2.1': [
    ['List all ordered results of two coin tosses using H and T.', 'HH, HT, TH, TT'],
    [
      'A coin is tossed and a six-sided die is rolled. How many ordered outcomes are possible?',
      '12',
    ],
    ['Two fair independent coin tosses are made. What is the chance of exactly one head?', '1/2'],
    ['Two independent fair dice are rolled. Find the probability of two sixes.', '1/36'],
    [
      'A spinner has three equal sectors in different colours. Find the chance of landing on a particular colour twice in two independent spins.',
      '1/9',
    ],
    [
      'A fair coin and a fair die are used independently. Find the chance of heads and an even number.',
      '1/4',
    ],
  ],
  'B9.1.4.1': [
    ['Six exercise books cost GH₵42. What do nine cost at the same rate?', 'GH₵63'],
    ['Four oranges cost GH₵6. What do ten cost at that rate?', 'GH₵15'],
    ['Five metres of fabric cost GH₵90. Find the price of three metres at that rate.', 'GH₵54'],
    ['Find the price after a 20% discount on GH₵150.', 'GH₵120'],
    ['Find the simple interest on GH₵300 at 6% per year for two years.', 'GH₵36'],
    ['A bag drops in price from GH₵80 to GH₵68. Find the percentage discount.', '15%'],
  ],
  'B9.2.3.1': [
    ['Solve x/5 − 1 ≥ 3.', 'x ≥ 20'],
    ['Solve 2x/3 < 8.', 'x < 12'],
    ['Solve x/4 + 5 > 9.', 'x > 16'],
    ['Solve −x/2 ≤ 4.', 'x ≥ −8'],
    ['Solve 3 − x/5 > 1.', 'x < 10'],
    ['Solve −2x/3 ≥ 6.', 'x ≤ −9'],
  ],
  'B9.4.1.2': [
    ['Find the mode of 2, 4, 4, 5, 7.', '4'],
    ['Find the range of 13, 8, 14, 20.', '12'],
    ['Find the mean of 5, 8, 9, 10.', '8'],
    ['Find the median of 4, 7, 9, 16.', '8'],
    [
      'Which better describes the usual score for 2, 3, 4, 5, 86, the mean or the median? Explain.',
      'Median, because the unusually high score pulls the mean upwards.',
    ],
    [
      'For 3, 4, 5, 6, 7, replace 7 with 70. Which stays unchanged, the mean or the median?',
      'Median. It remains 5.',
    ],
  ],
};

const science: Record<string, Prompt[]> = {
  'B7.1.1.1': [
    ['Name the state of matter with definite shape and volume.', 'Solid'],
    ['What state of matter expands to fill its container?', 'Gas'],
    [
      'A substance flows but keeps the same volume when poured into a wider cup. What state is it in?',
      'Liquid',
    ],
    ['What change of state occurs as ice turns into liquid water?', 'Melting'],
    ['Water vapour forms droplets on a cold bottle. Name the change.', 'Condensation'],
    [
      'Why can air be compressed more easily than liquid water?',
      'There is more space between the particles of air.',
    ],
  ],
  'B7.1.1.2': [
    ['Give the chemical symbol for oxygen.', 'O'],
    ['Which element has the symbol Fe?', 'Iron'],
    ['Write the correctly capitalised symbol for calcium.', 'Ca'],
    ['What are horizontal rows in the periodic table called?', 'Periods'],
    ['What property makes copper useful for electric cables?', 'It conducts electricity well.'],
    [
      'Which number determines the order of elements in the modern periodic table?',
      'Atomic number.',
    ],
  ],
  'B7.1.2.1': [
    ['Which structure contains most of the genetic material in a typical plant cell?', 'Nucleus'],
    ['Which rigid outer layer supports a plant cell?', 'Cell wall'],
    ['Name the jelly-like material surrounding the nucleus inside a cell.', 'Cytoplasm'],
    ['What does a large central vacuole contain in a plant cell?', 'Cell sap'],
    [
      'Name an organelle in both plant and animal cells where aerobic respiration takes place.',
      'Mitochondrion',
    ],
    [
      'Why do leaf cells exposed to light often contain many chloroplasts?',
      'To capture light for photosynthesis.',
    ],
  ],
  'B8.1.1.1': [
    ['Name the solvent in a solution of salt and water.', 'Water'],
    ['Name the solute when sugar dissolves in water.', 'Sugar'],
    ['Which is usually a suspension, muddy water or salt solution?', 'Muddy water.'],
    [
      'Fine soil settles at the bottom of a jar of water. What kind of mixture did the soil form with the water?',
      'Suspension',
    ],
    [
      'Why does ordinary filter paper fail to remove dissolved sugar from water?',
      'Dissolved sugar particles pass through the pores.',
    ],
    [
      'Salt water looks clear. How could a teacher show that salt is still present?',
      'Let the water evaporate and observe salt crystals.',
    ],
  ],
  'B8.1.1.1.2': [
    ['Name a method to remove iron filings from dry sand.', 'Magnetic separation.'],
    [
      'Which separation method uses a difference in particle size to remove stones from flour?',
      'Sieving.',
    ],
    ['Name a method for separating the colours in a water-soluble ink.', 'Paper chromatography.'],
    ['Name the solid left on filter paper after filtration.', 'Residue.'],
    [
      'Which method recovers salt crystals from seawater by removing the water?',
      'Evaporation leading to crystallisation.',
    ],
    ['What change turns water vapour into collected liquid during distillation?', 'Condensation.'],
  ],
  'B8.1.1.2': [
    ['Name the positively charged particle in an atom.', 'Proton'],
    ['Which particle in the nucleus has no electric charge?', 'Neutron'],
    ['Which part of the atom contains protons and neutrons?', 'Nucleus'],
    ['An atom has mass number 23 and 11 protons. Find its neutron count.', '12'],
    ['An atom has 6 protons and 6 neutrons. Find its atomic number.', '6'],
    ['A neutral atom has 9 electrons and 10 neutrons. Find its mass number.', '19'],
  ],
  'B9.1.1.1.2': [
    ['How many atoms in total are in one molecule of H₂O?', '3'],
    ['Which two elements are present in NaCl?', 'Sodium and chlorine.'],
    ['How many oxygen atoms are shown in one formula unit of MgO?', '1'],
    [
      'Explain why O₂ is an element even though its molecules have two atoms.',
      'Both atoms are oxygen, so only one element is present.',
    ],
    [
      'Is clean dry air a compound or a mixture? Give one reason.',
      'A mixture. Its gases are not chemically bonded together in fixed proportions.',
    ],
    [
      'Is CaCO₃ a binary compound? Give a reason.',
      'No. It contains three elements: calcium, carbon and oxygen.',
    ],
  ],
  'B9.1.1.1.3': [
    ['What pH is neutral in water at 25 °C?', '7'],
    ['What colour does blue litmus become in an acidic solution?', 'Red'],
    ['Is a solution of pH 10 acidic, neutral or alkaline?', 'Alkaline.'],
    ['Which solution is more acidic, pH 2 or pH 5?', 'pH 2'],
    [
      'Which paper indicates an alkali by changing colour, red or blue litmus?',
      'Red litmus. It turns blue.',
    ],
    [
      'An indicator shows a solution changing from pH 4 to pH 6. Has its acidity increased or decreased?',
      'Decreased. The solution is still acidic.',
    ],
  ],
  'B9.1.1.2': [
    ['What type of bond holds the atoms in an oxygen molecule together?', 'Covalent'],
    ['What type of bonding occurs in solid sodium chloride?', 'Ionic'],
    ['Which type of bonding is found in a piece of pure copper?', 'Metallic'],
    ['What charge does a neutral atom acquire when it gains one electron?', '−1'],
    [
      'Why does molten sodium chloride conduct electricity while solid sodium chloride does not?',
      'The ions can move in the liquid but are fixed in the solid lattice.',
    ],
    ['Which particles are shared between two atoms in a covalent bond?', 'Electrons.'],
  ],
};
const handwriting: Prompt[] = [
  [
    'Copy clearly: We will visit Tamale in July.',
    'One mark for legible letters with clear spacing between words.',
  ],
  [
    'Copy clearly: Amina enjoys story time.',
    'One mark for clearly formed letters with consistent spacing.',
  ],
  [
    'Copy clearly: Our class planted a tree.',
    'One mark for distinct, legible letters and clearly separated words.',
  ],
  [
    'Write a short sentence about your school. Keep letters on a steady line.',
    'One mark for a legible sentence with consistent alignment.',
  ],
  [
    'Write one sentence about a favourite book. Leave space between words.',
    'One mark for legibility and consistent word spacing.',
  ],
  [
    'Write a sentence about your town. Keep letters of similar height where appropriate.',
    'One mark for legibility and consistent letter sizing.',
  ],
  [
    'Copy clearly: The bright stars shine at night.',
    'One mark for a legible sentence with clear spaces between words.',
  ],
];

export function supplementalChecks(
  indicator: Pick<NaccaIndicator, 'level' | 'code' | 'subject'>,
): NaccaQuestion[] {
  const { code, subject, level } = indicator;
  const prompts =
    subject === 'Science'
      ? science[code]
      : subject === 'Mathematics'
        ? maths[code]
        : subject === 'English Language' && code === 'B6.4.2.1.1'
          ? handwriting
          : undefined;
  return (prompts ?? []).map(([stem, answer], index) => ({
    id: 'paper-' + subject + '-' + code + '-' + (index + 1),
    indicator_code: code,
    subject,
    level,
    stem,
    answer,
    type: 'short_answer',
    hints: [],
    difficulty: 2,
  }));
}
