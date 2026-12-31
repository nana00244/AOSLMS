import { useState } from 'react';
import type { Skill } from '../recovery/content';
import type { Reading } from './validation';

const classroomVideos: [RegExp, string, string][] = [
  [/water cycle/i, 'B77sebHmfdk', 'The water cycle for kids'],
  [/photosynthesis/i, 'XCzFE0SB2N4', 'Introduction to photosynthesis'],
  [/divid.*fraction/i, '4lkq3DgvmJo', 'Dividing fractions'],
  [/\bfractions?\b/i, 'p33BYf1NDAE', 'Fractions for kids'],
  [
    /parts of (a |the )?computer|computer parts|computer hardware/i,
    '67TNabOXBc8',
    'Computer parts and functions',
  ],
  [/\bnouns?\b/i, 'gQsZr8yrsno', 'Common and proper nouns'],
];
export function ReadingPanel({
  skill,
  reading,
  remove,
  interactive,
}: {
  skill: Skill;
  reading?: Reading;
  remove?: () => void;
  interactive: boolean;
}) {
  const [play, setPlay] = useState(false);
  const query = skill.objective || skill.sub_strand;
  const fallback = classroomVideos.find(([pattern]) =>
    pattern.test(query + ' ' + skill.sub_strand),
  );
  const video = reading?.video ?? (fallback ? { id: fallback[1], title: fallback[2] } : undefined);
  const image = reading?.image;
  return (
    <div className="lesson-reading">
      <h4>
        {reading ? 'Teaching notes and sources' : 'Find teaching materials'} · {skill.sub_strand}
      </h4>
      {reading ? (
        <>
          <p>{reading.explanation}</p>
          <p>
            <strong>Demonstrate. </strong>
            {reading.example}
          </p>
          <p>
            <strong>Try it together. </strong>
            {reading.activity}
          </p>
          <p>
            <strong>Check understanding. </strong>
            {reading.question}
          </p>
          <p>
            <strong>Model answer. </strong>
            {reading.answer}
          </p>
          {image && (
            <>
              <figure>
                <img
                  src={image.photo}
                  alt={image.credit.split(' · ')[0]}
                  style={{ maxWidth: '100%', maxHeight: 300 }}
                />
              </figure>
              <p>
                <a href={image.url} target="_blank" rel="noreferrer">
                  {image.credit}
                </a>
              </p>
            </>
          )}
          {reading.sources.map((s, i) => (
            <p key={i}>
              <a href={s.url} target="_blank" rel="noreferrer">
                {s.title} · {new URL(s.url).hostname}
              </a>
            </p>
          ))}
        </>
      ) : (
        <p>
          <a
            target="_blank"
            rel="noreferrer"
            href={'https://en.wikipedia.org/w/index.php?search=' + encodeURIComponent(query)}
          >
            Search Wikipedia for {skill.sub_strand}
          </a>
        </p>
      )}
      {video ? (
        <>
          <p>
            <a
              target="_blank"
              rel="noreferrer"
              href={'https://www.youtube.com/watch?v=' + video.id}
            >
              YouTube · {video.title}
            </a>
          </p>
          {interactive && (
            <>
              <button type="button" onClick={() => setPlay(!play)}>
                {play ? 'Close video' : 'Preview video'}
              </button>
              {play && (
                <iframe
                  title={video.title}
                  style={{
                    display: 'block',
                    width: '100%',
                    maxWidth: 600,
                    aspectRatio: '16/9',
                    border: 0,
                  }}
                  referrerPolicy="strict-origin-when-cross-origin"
                  allowFullScreen
                  src={'https://www.youtube-nocookie.com/embed/' + video.id}
                />
              )}
            </>
          )}
        </>
      ) : (
        <p>
          <a
            target="_blank"
            rel="noreferrer"
            href={
              'https://www.youtube.com/results?search_query=' +
              encodeURIComponent(
                query +
                  ' ' +
                  skill.subject +
                  ' grade ' +
                  skill.level.replace(/^B(\d)$/, '$1') +
                  ' lesson',
              )
            }
          >
            Search YouTube for {skill.sub_strand}
          </a>
        </p>
      )}
      {reading && remove && (
        <button type="button" onClick={remove}>
          Remove online materials
        </button>
      )}
    </div>
  );
}
