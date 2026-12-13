import compressed from './adaptive-bank.json' with { type: 'json' };

interface GradingIndicator {
  subject: string;
  code: string;
}

interface GradingQuestion {
  id: string;
  indicator_code: string;
  subject: string;
  type: 'mcq' | 'numeric' | 'short_answer';
  answer: number | string | string[];
  optionCount?: number;
  stem?: string;
}

// Decode the compact grading data once per worker, keeping the function upload small.
const bytes = Uint8Array.from(atob(compressed), (char) => char.charCodeAt(0));
const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
const bank: { indicators: GradingIndicator[]; questions: GradingQuestion[] } = await new Response(
  stream,
).json();
export default bank;
