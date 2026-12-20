import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { hubLessons } from '../src/learningHub/catalog.ts';
import { naccaQuestions, naccaIndicators } from '../src/learningHub/naccaBank.ts';
import { indicatorLessonId } from '../src/learningHub/indicatorLessonId.ts';
import { answerFromFormula } from './check-answer-formula.mjs';
import { skills } from '../src/recovery/content.ts';

const checkOnly = process.argv.includes('--check');
const ids = new Set();
const lessons = new Map();
const indicators = naccaIndicators.map(({ code, subject }) => {
  const id = indicatorLessonId(subject, code);
  if (lessons.has(id) || id.length > 150) throw Error('Invalid or duplicate lesson ID: ' + id);
  lessons.set(id, { code, subject });
  return { code, subject };
});
for (const lesson of hubLessons) {
  const indicator = lessons.get(lesson.id);
  if (indicator?.code !== lesson.standard || indicator?.subject !== lesson.subject)
    throw Error('Lesson has no matching adaptive assignment ID: ' + lesson.id);
}

const questions = [];
let verified = 0;
for (const q of naccaQuestions) {
  function fail(message) {
    throw Error(q.id + ': ' + message);
  }
  if (q.uncertain?.length) fail('Resolve the flagged question before publication.');
  if (!q.id || q.id.trim() !== q.id || ids.has(q.id) || q.id.length > 150)
    fail('Invalid or duplicate question ID.');
  ids.add(q.id);
  const indicator = lessons.get(indicatorLessonId(q.subject, q.indicator_code));
  if (indicator?.code !== q.indicator_code || indicator?.subject !== q.subject)
    fail('Question has no matching indicator.');
  if (!['mcq', 'numeric', 'short_answer'].includes(q.type)) continue;
  if (q.type === 'mcq') {
    if (
      !Array.isArray(q.options) ||
      q.options.length < 2 ||
      !Number.isInteger(q.answer) ||
      !q.options[q.answer]?.trim()
    )
      fail('Missing or invalid correct choice.');
    // Case matters for spelling, punctuation and chemical symbols. Browser whitespace collapses.
    const choices = q.options.map((option) => option.trim().replace(/\s+/g, ' '));
    if (choices.includes('') || new Set(choices).size !== choices.length)
      fail('Blank or indistinguishable answer choices.');
  } else if (q.type === 'numeric') {
    if (!Number.isFinite(q.answer)) fail('Numeric answer required.');
    if (q.check_formula) {
      let expected;
      try {
        expected = answerFromFormula(q.check_formula);
      } catch (error) {
        fail(error.message);
      }
      if (Math.abs(expected - q.answer) >= 1e-6) fail('Answer does not match ' + q.check_formula);
      verified++;
    }
  } else {
    const keys = Array.isArray(q.answer) ? q.answer : [q.answer];
    if (
      !q.stem?.trim() ||
      !keys.length ||
      keys.some((key) => typeof key !== 'string' || !key.trim())
    )
      fail('Short answer requires a prompt and non-empty answer keys.');
  }
  questions.push({
    id: q.id,
    indicator_code: q.indicator_code,
    subject: q.subject,
    type: q.type,
    answer: q.answer,
    ...(q.type === 'short_answer' ? { stem: q.stem } : {}),
    ...(q.type === 'mcq' ? { optionCount: q.options.length } : {}),
  });
}

// Compare the decompressed content to avoid false positives from different zlib versions.
function publish(name, data) {
  const path = 'supabase/functions/learning-hub/' + name + '.json';
  const payload = JSON.stringify(data);
  if (checkOnly) {
    const actual = gunzipSync(Buffer.from(JSON.parse(readFileSync(path, 'utf8')), 'base64'));
    if (actual.toString('utf8') !== payload)
      throw Error(path + ' is out of date. Run npm run grading:generate and review the diff.');
    return;
  }
  const compressed = gzipSync(payload, { level: 9 }).toString('base64');
  writeFileSync(path, JSON.stringify(compressed) + '\n');
}
publish('adaptive-bank', { indicators, questions });
publish('lesson-catalog', hubLessons);
// The staff overview and reminder service only need the labels of assessable skills.
const indexPath = 'src/recovery/skillIndex.json';
const index = JSON.stringify(
  skills.map(({ id, subject, code, sub_strand }) => [id, subject, code, sub_strand]),
);
if (checkOnly) {
  if (readFileSync(indexPath, 'utf8').trim() !== index)
    throw Error(indexPath + ' is out of date. Run npm run grading:generate.');
} else writeFileSync(indexPath, index + '\n');
console.log(
  'Verified',
  questions.length,
  'grading keys,',
  indicators.length,
  'indicators and',
  verified,
  'arithmetic formulas.',
);
