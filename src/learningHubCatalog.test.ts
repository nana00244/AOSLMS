import { describe, expect, it } from 'vitest';
import { gunzipSync } from 'node:zlib';
import serverCatalog from '../supabase/functions/learning-hub/lesson-catalog.json';
import { hubLessons } from './learningHub/catalog';
import * as publicSources from './learningHub/sources';
import {
  basicFiveEnglishLessons,
  basicFourEnglishLessons,
  basicSixEnglishLessons,
  basicThreeEnglishLessons,
  basicTwoEnglishLessons,
} from './learningHub/englishBank';
import { getLessonPracticeIndicator } from './learningHub/practiceNavigation';
import {
  naccaQuestions,
  naccaHubLessons,
  naccaIndicators,
  naccaLevels,
  naccaSubjects,
} from './learningHub/naccaBank';
import { summarizeQuestionBank } from './learningHub/questionBankSummary';
import englishB3Bank from './learningHub/englishB3Bank.json';
import englishB4Bank from './learningHub/englishB4Bank.json';
import englishB5Bank from './learningHub/englishB5Bank.json';
import englishB6Bank from './learningHub/englishB6Bank.json';

// Protect stable references used by saved assignments and server-graded attempts.
describe('Learning Hub curriculum integrity', () => {
  it('keeps the deployed lesson catalog in sync with its source', () => {
    expect(JSON.parse(gunzipSync(Buffer.from(serverCatalog, 'base64')).toString())).toEqual(
      hubLessons,
    );
  });
  it('includes catalog JHS lessons in the question bank and displays all represented levels', () => {
    const jhsIndicators = naccaIndicators.filter((indicator) => /^B[789]$/.test(indicator.level));
    const jhsQuestions = naccaQuestions.filter((question) => /^B[789]$/.test(question.level));
    expect(jhsIndicators).toHaveLength(1525);
    expect(jhsQuestions).toHaveLength(11041);
    const prompts = jhsQuestions.filter(
      (q) => q.type === 'mcq' && q.indicator_code.split('.').length >= 5,
    );
    expect(new Set(prompts.map((q) => q.stem.normalize().trim().toLowerCase())).size).toBe(
      prompts.length,
    );
    expect(naccaLevels.filter((level) => /^B[789]$/.test(level.name))).toHaveLength(3);
    const subjects = new Set(jhsIndicators.map((i) => i.subject));
    expect(subjects.size).toBe(12);
    for (const subject of subjects) {
      expect(naccaSubjects.filter((s) => s.name === subject)).toHaveLength(1);
      for (const level of ['B7', 'B8', 'B9']) {
        const lessons = hubLessons.filter(
          (l) => l.subject === subject && l.level === level && l.questions.length === 8,
        );
        expect(lessons, subject + level).toHaveLength(4);
        for (const lesson of lessons) {
          const items = jhsQuestions.filter(
            (q) => q.subject === subject && q.indicator_code === lesson.standard,
          );
          expect(new Set(items.map((q) => q.stem)).size).toBe(10);
          expect(new Set(items.map((q) => q.difficulty))).toEqual(new Set([1, 2]));
          expect(getLessonPracticeIndicator(lesson)?.source_page).toBe(lesson.sourcePage);
        }
      }
    }
    const summary = summarizeQuestionBank(naccaQuestions, naccaIndicators);
    expect(summary.questionCount).toBe(38049);
    expect(summary.indicatorCount).toBe(2958);
    expect(summary.subjects).toEqual([
      'English Language',
      'Mathematics',
      'Science',
      'Arabic',
      'Career Technology',
      'Computing',
      'Creative Arts',
      'Creative Arts and Design',
      'French',
      'Ghanaian Language',
      'History',
      'Physical Education and Health',
      'Religious and Moral Education',
      'Social Studies',
    ]);
    expect(summary.levels).toEqual([
      'Basic 1',
      'Basic 2',
      'Basic 3',
      'Basic 4',
      'Basic 5',
      'Basic 6',
      'JHS 1',
      'JHS 2',
      'JHS 3',
    ]);
  });
  it('routes all 1,510 Common Core outcomes to cited lessons and practice', () => {
    // Counts from the B7, B8 and B9 indicator tables, excluding the 15 older standard-level lessons.
    const expected = {
      Mathematics: [74, 58, 52],
      'Social Studies': [17, 18, 20],
      Computing: [56, 39, 37],
      Science: [53, 46, 56],
      'Career Technology': [44, 43, 48],
      'Creative Arts and Design': [33, 34, 34],
      'Religious and Moral Education': [27, 22, 20],
      'Ghanaian Language': [48, 28, 28],
      French: [64, 55, 48],
      'English Language': [53, 49, 51],
      Arabic: [69, 71, 61],
      'Physical Education and Health': [19, 18, 17],
    };
    const lessons = [...hubLessons, ...naccaHubLessons].filter((l) =>
      /^B[789](\.\d+){4,}$/.test(l.standard),
    );
    expect(new Set(lessons.map((l) => l.id)).size).toBe(1510);
    expect(new Set(lessons.map((l) => l.introduction?.teaching)).size).toBe(1510);
    expect(new Set(lessons.map((l) => l.introduction?.worked)).size).toBe(1510);
    const cases = new Map(naccaQuestions.filter((q) => q.lessonCheck).map((q) => [q.id, q]));
    expect(new Set([...cases.values()].map((q) => q.stem.trim().toLowerCase())).size).toBe(3020);
    for (const [subject, counts] of Object.entries(expected)) {
      expect(
        ['B7', 'B8', 'B9'].map(
          (level) => lessons.filter((l) => l.level === level && l.subject === subject).length,
        ),
        subject,
      ).toEqual(counts);
    }
    const tasks = new Set(
      naccaQuestions
        .filter((q) => q.rubric?.criteria.length && /^B[789]$/.test(q.level))
        .map((q) => q.subject + ':' + q.indicator_code),
    );
    for (const lesson of lessons) {
      const item = getLessonPracticeIndicator(lesson)!;
      expect(item.code).toBe(lesson.standard);
      expect(item.source_page).toBeGreaterThan(0);
      expect(item.source_page).toBe(lesson.sourcePage);
      expect(lesson.questions.length).toBeGreaterThanOrEqual(3);
      expect(lesson.introduction?.teaching.trim()).toBeTruthy();
      expect(lesson.introduction?.worked.trim()).toBeTruthy();
      for (const suffix of ['a', 'b']) {
        const question = cases.get(lesson.id + '-case-' + suffix)!;
        expect(question.indicator_code).toBe(item.code);
        expect(question.subject).toBe(item.subject);
        expect(question.explanation?.trim()).toBeTruthy();
        expect(question.options?.[Number(question.answer)]).toBeTruthy();
      }
      if (tasks.has(item.subject + ':' + item.code)) {
        expect(lesson.practiceQuestionCount).toBe(7);
        expect(new Set(lesson.questions.map((q) => q.prompt)).size).toBe(6);
        expect(lesson.body.join(' ')).not.toMatch(/undefined|�/);
        const [first, second, third, fourth] = lesson.body
          .slice(1, 5)
          .map((line) => line.split(' → '));
        const correct = new Map(lesson.questions.map((q) => [q.id, q.options[q.answer]]));
        const paired = lesson.questions.find((q) => q.id === lesson.id + '-q3')!;
        expect(paired.prompt.startsWith(item.sub_strand + ' · ')).toBe(false);
        expect(paired.options.filter((option) => option.startsWith(third[1] + ' • '))).toHaveLength(
          2,
        );
        expect(paired.options.filter((option) => option.endsWith(' • ' + first[1]))).toHaveLength(
          2,
        );
        expect(correct.get(lesson.id + '-q1')).toBe(first[1]);
        expect(correct.get(lesson.id + '-q2')).toBe(second[0]);
        expect(correct.get(lesson.id + '-q3')).toBe(third[1] + ' • ' + first[1]);
        expect(correct.get(lesson.id + '-q4')).toBe(fourth.join(' → '));
      } else {
        expect(lesson.practiceQuestionCount).toBe(lesson.questions.length + 2);
      }
    }
  });
  it('keeps JHS feedback independent of shuffled option positions', () => {
    const positional =
      /\b(?:the (?:first|second) (?:option|wording|choice|answer|comment|contribution)|the (?:first|second) (?:identifies|attributes|suggests|directs|states|multiplies))\b/i;
    expect(
      naccaQuestions
        .filter((q) => q.lessonCheck && positional.test(q.explanation!))
        .map((q) => q.id),
    ).toEqual([]);
  });
  it('supplies the data needed for a frequency table and the correct digit when rounding', () => {
    const lesson = (code: string) =>
      naccaHubLessons.find((l) => l.subject === 'Mathematics' && l.standard === code)!;
    expect(lesson('B8.4.1.1.3').body[0]).toContain('1, 2, 2, 2, 3, 3');
    const rounding = lesson('B7.1.1.1.3').introduction!.worked;
    const count = 1284942376;
    expect(rounding).toContain('hundred-thousands digit is ' + (Math.floor(count / 100000) % 10));
    expect(rounding).toContain((Math.round(count / 100000) * 100000).toLocaleString('en-GB'));
  });
  it('includes the 49 supplied Basic 2 English indicators and only scores authentic MCQs', () => {
    expect(basicTwoEnglishLessons).toHaveLength(49);
    expect(new Set(basicTwoEnglishLessons.map((lesson) => lesson.standard)).size).toBe(49);
    expect(basicTwoEnglishLessons.every((lesson) => lesson.subject === 'English Language')).toBe(
      true,
    );
    expect(basicTwoEnglishLessons.every((lesson) => lesson.level === 'B2')).toBe(true);
    expect(
      basicTwoEnglishLessons.reduce((total, lesson) => total + lesson.questions.length, 0),
    ).toBe(502);
    expect(
      basicTwoEnglishLessons.some((lesson) => lesson.body.join(' ').includes('teacher-assessed')),
    ).toBe(true);
  });
  it('routes Basic 2 English course practice into the one-question-at-a-time bank', () => {
    const lesson = basicTwoEnglishLessons.find((item) => item.standard === 'B2.6.1.1.1')!;
    const indicator = getLessonPracticeIndicator(lesson);
    expect(indicator?.code).toBe(lesson.standard);
    expect(indicator?.level).toBe('Basic 2');
    expect(
      naccaQuestions.filter((question) => question.indicator_code === lesson.standard),
    ).toHaveLength(lesson.questions.length);
    expect(
      naccaIndicators.filter(
        (item) => item.level === 'Basic 2' && item.subject === 'English Language',
      ),
    ).toHaveLength(49);
  });
  it('includes the 66 supplied Basic 3 English indicators in the adaptive practice bank', () => {
    expect(basicThreeEnglishLessons).toHaveLength(66);
    expect(new Set(basicThreeEnglishLessons.map((lesson) => lesson.standard)).size).toBe(66);
    expect(basicThreeEnglishLessons.every((lesson) => lesson.subject === 'English Language')).toBe(
      true,
    );
    expect(basicThreeEnglishLessons.every((lesson) => lesson.level === 'B3')).toBe(true);
    expect(
      basicThreeEnglishLessons.reduce((total, lesson) => total + lesson.questions.length, 0),
    ).toBe(839);
    expect(englishB3Bank.reduce((total, bank) => total + bank.excludedMcqCount, 0)).toBe(2);
    const lesson = basicThreeEnglishLessons.find((item) => item.standard === 'B3.6.1.1.1')!;
    const indicator = getLessonPracticeIndicator(lesson);
    expect(indicator?.code).toBe(lesson.standard);
    expect(indicator?.level).toBe('Basic 3');
    expect(
      naccaQuestions.filter((question) => question.indicator_code === lesson.standard),
    ).toHaveLength(lesson.questions.length);
    expect(
      naccaIndicators.filter(
        (item) => item.level === 'Basic 3' && item.subject === 'English Language',
      ),
    ).toHaveLength(66);
  });
  it('includes the supplied Basic 4 English question banks in one-question practice', () => {
    expect(englishB4Bank).toHaveLength(120);
    expect(englishB4Bank.reduce((total, bank) => total + (bank.duplicateSourceCount || 0), 0)).toBe(
      1,
    );
    expect(basicFourEnglishLessons).toHaveLength(120);
    expect(new Set(basicFourEnglishLessons.map((lesson) => lesson.standard)).size).toBe(120);
    expect(basicFourEnglishLessons.every((lesson) => lesson.subject === 'English Language')).toBe(
      true,
    );
    expect(basicFourEnglishLessons.every((lesson) => lesson.level === 'B4')).toBe(true);
    expect(
      basicFourEnglishLessons.reduce((total, lesson) => total + lesson.questions.length, 0),
    ).toBe(1925);
    expect(englishB4Bank.reduce((total, bank) => total + bank.questionCount, 0)).toBe(2375);
    expect(englishB4Bank.reduce((total, bank) => total + bank.excludedMcqCount, 0)).toBe(20);
    const lesson = basicFourEnglishLessons.find((item) => item.standard === 'B4.3.2.1.1')!;
    const indicator = getLessonPracticeIndicator(lesson);
    expect(indicator?.code).toBe(lesson.standard);
    expect(indicator?.level).toBe('Basic 4');
    expect(
      naccaQuestions.filter(
        (question) =>
          question.indicator_code === lesson.standard &&
          question.level === 'Basic 4' &&
          question.subject === 'English Language',
      ),
    ).toHaveLength(lesson.questions.length);
    expect(
      naccaIndicators.filter(
        (item) => item.level === 'Basic 4' && item.subject === 'English Language',
      ),
    ).toHaveLength(120);
  });
  it('includes the supplied Basic 5 English bank and preserves one-question practice scoring', () => {
    expect(englishB5Bank).toHaveLength(101);
    expect(basicFiveEnglishLessons).toHaveLength(101);
    expect(new Set(basicFiveEnglishLessons.map((lesson) => lesson.standard)).size).toBe(101);
    expect(basicFiveEnglishLessons.every((lesson) => lesson.subject === 'English Language')).toBe(
      true,
    );
    expect(basicFiveEnglishLessons.every((lesson) => lesson.level === 'B5')).toBe(true);
    expect(
      basicFiveEnglishLessons.reduce((total, lesson) => total + lesson.questions.length, 0),
    ).toBe(1441);
    expect(englishB5Bank.reduce((total, bank) => total + bank.questions.length, 0)).toBe(2024);
    expect(
      naccaQuestions.filter(
        (question) => question.level === 'Basic 5' && question.subject === 'English Language',
      ),
    ).toHaveLength(2008);
    expect(
      naccaIndicators.filter(
        (indicator) => indicator.level === 'Basic 5' && indicator.subject === 'English Language',
      ),
    ).toHaveLength(101);
    const lesson = basicFiveEnglishLessons.find((item) => item.standard === 'B5.6.1.1.1')!;
    expect(getLessonPracticeIndicator(lesson)?.code).toBe(lesson.standard);
    expect(getLessonPracticeIndicator(lesson)?.level).toBe('Basic 5');
    expect(
      basicFiveEnglishLessons.some((item) =>
        item.body.join(' ').includes('omitted from student practice'),
      ),
    ).toBe(true);
  });
  it('includes the supplied Basic 6 English bank and preserves one-question practice scoring', () => {
    expect(englishB6Bank).toHaveLength(132);
    expect(basicSixEnglishLessons).toHaveLength(132);
    expect(new Set(basicSixEnglishLessons.map((lesson) => lesson.standard)).size).toBe(132);
    expect(basicSixEnglishLessons.every((lesson) => lesson.subject === 'English Language')).toBe(
      true,
    );
    expect(basicSixEnglishLessons.every((lesson) => lesson.level === 'B6')).toBe(true);
    expect(
      basicSixEnglishLessons.reduce((total, lesson) => total + lesson.questions.length, 0),
    ).toBe(1150);
    expect(englishB6Bank.reduce((total, bank) => total + bank.questions.length, 0)).toBe(2503);
    expect(
      naccaQuestions.filter(
        (question) => question.level === 'Basic 6' && question.subject === 'English Language',
      ),
    ).toHaveLength(2486);
    expect(
      naccaIndicators.filter(
        (indicator) => indicator.level === 'Basic 6' && indicator.subject === 'English Language',
      ),
    ).toHaveLength(132);
    expect(naccaLevels.filter((level) => level.name.toLowerCase() === 'basic 6')).toHaveLength(1);
    const lesson = basicSixEnglishLessons.find((item) => item.standard === 'B6.6.1.1.1')!;
    expect(getLessonPracticeIndicator(lesson)?.code).toBe(lesson.standard);
    expect(getLessonPracticeIndicator(lesson)?.level).toBe('Basic 6');
    expect(
      basicSixEnglishLessons.some((item) =>
        item.body.join(' ').includes('omitted from student practice'),
      ),
    ).toBe(true);
  });
  it('has unique references, valid answer options and level-consistent standard codes', () => {
    expect(new Set(hubLessons.map((lesson) => lesson.id)).size).toBe(hubLessons.length);
    for (const lesson of hubLessons) {
      expect(lesson.standard.split('.')[0], lesson.id).toBe(lesson.level);
      expect(lesson.standard, lesson.id).toMatch(/^B[1-9](?:\.[1-9]\d*){3,5}$/);
      expect(lesson.body.length, lesson.id).toBeGreaterThan(0);
      expect(lesson.questions.length, lesson.id).toBeGreaterThan(0);
      expect(new Set(lesson.questions.map((question) => question.id)).size, lesson.id).toBe(
        lesson.questions.length,
      );
      for (const question of lesson.questions) {
        expect(Number.isInteger(question.answer), `${lesson.id}/${question.id}`).toBe(true);
        expect(question.answer).toBeGreaterThanOrEqual(0);
        expect(question.answer).toBeLessThan(question.options.length);
        expect(question.options.length).toBeGreaterThan(1);
        expect(new Set(question.options.map((option) => option.trim())).size).toBe(
          question.options.length,
        );
        expect(question.explanation.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('keeps the public reference directory free of lesson answer keys and connects lesson citations', () => {
    expect(Object.keys(publicSources)).toEqual(['curriculumSources']);
    const sources = publicSources.curriculumSources;
    expect(new Set(sources.map((source) => source.url)).size).toBe(sources.length);
    for (const source of sources) {
      const url = new URL(source.url);
      expect(url.protocol).toBe('https:');
      expect([
        'nacca.gov.gh',
        'curriculumresources.edu.gh',
        'mingycomputersgh.wordpress.com',
      ]).toContain(url.hostname);
      expect(source.levels.length).toBeGreaterThan(0);
      expect(source.subjects.length).toBeGreaterThan(0);
      expect(Object.keys(source).sort()).toEqual(
        ['title', 'url', 'description', 'levels', 'subjects'].sort(),
      );
    }
    for (const lesson of hubLessons) {
      const source = sources.find((source) => source.url === lesson.sourceUrl);
      expect(source, lesson.id).toBeDefined();
      expect(source!.levels).toContain(lesson.level);
      expect(source!.subjects).toContain(lesson.subject);
    }
  });

  it('keys representative multi-step numeric questions to independently calculated results', () => {
    const answer = (lessonId: string, questionId: string) => {
      const question = hubLessons
        .find((lesson) => lesson.id === lessonId)!
        .questions.find((question) => question.id === questionId)!;
      return question.options[question.answer];
    };
    expect(answer('b9-math-proportion', 'r2')).toBe(`GH₵${120 * (1 - 25 / 100)}`);
    expect(answer('b9-math-proportion', 'r3')).toBe(`GH₵${200 * (5 / 100) * 3}`);
    expect(Number(answer('b7-math-equations', 'e2'))).toBe((25 - 4) / 3);
    expect(Number(answer('b8-math-operations', 'o2'))).toBe(1.5 / 0.25);
    expect(Number(answer('b9-math-statistics', 's1'))).toBe((4 + 6 + 8) / 3);
  });
});
