import { useState } from 'react';
import { Field } from '../components/ui';
import type { FamilyEntry } from './familyModel';
export const packs = {
  count: [
    'Count and compare',
    'Collect ten large leaves. Touch and count each leaf aloud. Put four on one side and six on the other. Ask which group has more and how many more. Try another split.',
  ],
  share: [
    'Equal shares',
    'Fold one piece of scrap paper in half. Open it, then fold it into four equal parts. Ask the child to point to two quarters and explain how they match one half.',
  ],
  story: [
    'Tell a story',
    'Tell a short story about going to the market. Ask what happened first, next and last. Let the child tell it again with a different ending.',
  ],
  sort: [
    'Sort and explain',
    'Find two spoons and two cups. Group them by use. Ask the child to explain the rule. Mix them and find a different rule, such as size.',
  ],
  explain: [
    'Show and teach',
    'Ask the child to recall one thing from class. Let them draw it or demonstrate with familiar objects. Ask how they know. Change one detail and listen to the explanation.',
  ],
} as const;
export type Template = keyof typeof packs;
// Draft wording only. The teacher must obtain and record a local review for each pack.
const twi: Record<Template, string> = {
  sort: 'Fa ntere abien ne nkuruwa abien. Kyekyɛ nneɛma no mu sɛnea wɔde yɛ adwuma. Ma abofra no nkyerɛkyerɛ mu. Fa fra na kyekyɛ mu bio sɛnea ne kɛse te.',
  count:
    'Boaboa ahaban akɛse du ano. Fa wo nsa ka biara na kan no den. Fa anan to baabi na fa asia to baabi foforo. Emu nea ɛwɔ he na ɛdɔɔso? Ɛboro so ahe? Kyekyɛ mu bio.',
  share:
    'Bobɔ krataa bi mu abien pɛ. Bue mu na bobɔ mu anan pɛ. Ma abofra no nkyerɛ afã anan no mu abien. Ma ɔnkyerɛkyerɛ nea enti a ɛyɛ krataa no fã mu.',
  story:
    'Ka asɛm tiawa bi a ɛfa gua so kɔ ho. Dɛn na esii kan? Dɛn na esii ɛno akyi? Na awiei no nso ɛ? Ma abofra no nka asɛm no bio na ɔnsesa awiei no.',
  explain:
    'Ma abofra no nka ade biako a osuae wɔ sukuu. Ma ɔnyɛ ho mfonini anaa ɔmfa nneɛma a ɛwɔ fie nkyerɛ wo. Bisa no sɛ, “Woyɛɛ no dɛn na wuhui?” Sesa ade biako na tie ne nkyerɛkyerɛmu.',
};
export function PictureSteps({ template }: { template: Template }) {
  const captions = {
    count: ['Collect ten', 'Make two groups', 'Compare'],
    share: ['One whole', 'Two halves', 'Four quarters'],
    story: ['First', 'Next', 'Last'],
    sort: ['Collect', 'Group', 'Explain'],
    explain: ['Remember', 'Show', 'Explain'],
  }[template];
  const speech = (
    <g>
      <path d="M-24 -16h48v24h-20l-9 9v-9h-19z" />
      <path d="M-14 -7h28M-14 0h18" />
    </g>
  );
  const house = <path d="M-17 15v-22l17-12 17 12v22h-34M-4 15v-13h8v13" />;
  const cup = (
    <g>
      <path d="M-16 -12h28v27h-28zM12 -7q18 6 0 14" />
    </g>
  );
  const spoon = (
    <g>
      <ellipse rx="6" ry="9" cy="-8" />
      <path d="M0 1v16" />
    </g>
  );
  return (
    <div className="home-steps">
      {captions.map((text, i) => (
        <div key={text}>
          <svg
            role="img"
            aria-label={text}
            viewBox="-52 -26 104 52"
            stroke="currentColor"
            strokeWidth="1.7"
            fill="none"
          >
            {template === 'count' ? (
              <>
                {Array.from({ length: 10 }, (_, j) => (
                  <ellipse
                    key={j}
                    cx={
                      i
                        ? j < 4
                          ? -35 + (j % 2) * 11
                          : 11 + ((j - 4) % 3) * 11
                        : -24 + (j % 5) * 12
                    }
                    cy={j < (i ? 2 : 5) || (i && j >= 4 && j < 7) ? -7 : 8}
                    rx="4"
                    ry="6"
                  />
                ))}
                {i === 2 && <path d="M3 -7l-9 7 9 7" />}
              </>
            ) : template === 'share' ? (
              <>
                <rect x="-32" y="-16" width="64" height="32" />
                {i > 0 && <path d="M0 -16v32" />}
                {i === 2 && <path d="M-16 -16v32M16 -16v32" />}
              </>
            ) : template === 'story' ? (
              [
                house,
                <path key="stall" d="M-27 -4l6-14h42l6 14h-54M-21 -4v21h42v-21M-21 6h42" />,
                speech,
              ][i]
            ) : template === 'sort' ? (
              i === 2 ? (
                speech
              ) : (
                [0, 1, 2, 3].map((n) => (
                  <g key={n} transform={'translate(' + (-33 + n * 22) + ' 0) scale(.58)'}>
                    {(i ? n < 2 : n % 2 === 0) ? cup : spoon}
                  </g>
                ))
              )
            ) : (
              [speech, house, speech][i]
            )}
          </svg>
          <b>
            {i + 1} · {text}
          </b>
        </div>
      ))}
    </div>
  );
}

export function PackEditor({
  language,
  history,
  select,
  template,
}: {
  language: string;
  history: FamilyEntry[];
  select: (t: Template | '', text: string) => void;
  template: Template | '';
}) {
  const local = language.trim().toLowerCase() !== 'english';
  const previous = history.find(
    (e) =>
      !e.pending &&
      e.pack?.template === template &&
      e.language.toLowerCase() === language.trim().toLowerCase(),
  );
  return (
    <div className="home-kit">
      <Field label="Picture and oral home pack">
        <select
          value={template}
          onChange={(e) => {
            const t = e.target.value as Template | '';
            select(t, t && !local ? packs[t][1] : '');
          }}
        >
          <option value="">Write my own activity</option>
          {(Object.keys(packs) as Template[]).map((k) => (
            <option key={k} value={k}>
              {packs[k][0]}
            </option>
          ))}
        </select>
      </Field>
      {template && (
        <>
          <PictureSteps template={template} />
          <p>{packs[template][1]}</p>
          {local && (
            <>
              <small>
                Add the family’s wording below. A fluent local reviewer should check the meaning
                against the English version before printing.
              </small>
              {language.trim().toLowerCase() === 'twi' && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => select(template, twi[template])}
                >
                  Load Twi draft for local review
                </button>
              )}
              {previous && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => select(template, previous.message)}
                >
                  Use previous {language} wording
                </button>
              )}
            </>
          )}
          <Field label={local ? 'Local language reviewer' : 'Reviewing teacher'}>
            <input name="reviewer" required minLength={2} maxLength={100} />
          </Field>
          <label className="lp-home-link">
            <input type="checkbox" name="approved" required />I confirm that the named reviewer
            checked the instructions and pictures for this family.
          </label>
        </>
      )}
    </div>
  );
}

export function Reminder({ due }: { due: string }) {
  const [confirmed, setConfirmed] = useState(false);
  const body =
    'School reminder. Please return the home activity slip by ' +
    due +
    ' or speak to the teacher. Thank you.';
  return (
    <details className="coord-history">
      <summary>Optional SMS reminder</summary>
      <p>{body}</p>
      <small>
        Check permission and the recipient again before sending. AOS does not send or log this
        message automatically.
      </small>
      <label className="lp-home-link">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
        />
        I have checked the family’s permission and private phone.
      </label>
      {confirmed && <a href={'sms:?body=' + encodeURIComponent(body)}>Open SMS draft</a>}
    </details>
  );
}
