import { defaultCrest } from '../currentSchool';
import { GraduationCap } from 'lucide-react';
import { gradeLetter, ordinal, studentGrades, type State, type Student } from '../data';
import { attitudeItems, readAttitudes } from '../reportAttitudes';
import type { ReportMetrics } from '../reportMetrics';
import { scoreRemark } from '../scoreRemarks';
import { StudentPhoto } from './StudentPhoto';

export async function waitForReportImages() {
  await document.fonts.ready;
  await Promise.all(
    Array.from(document.querySelectorAll<HTMLImageElement>('.report-print-stack img')).map(
      (image) => image.decode().catch(() => {}),
    ),
  );
}

function formatLongDate(dateStr: string) {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr + 'T12:00:00');
    if (isNaN(d.getTime())) return dateStr;
    const day = d.getDate();
    const ord = ordinal(day);
    const month = d.toLocaleDateString('en-GB', { month: 'long' });
    const year = d.getFullYear();
    return `${ord} ${month}, ${year}`;
  } catch {
    return dateStr;
  }
}

export function OfficialStamp({
  term = 1,
  year = '2023/2024',
  status = 'PASSED',
  image,
}: {
  term?: number;
  year?: string;
  status?: string;
  image?: string;
}) {
  if (image) {
    return (
      <img
        className="assessment-school-stamp-image"
        src={image}
        alt={`Official school stamp for ${year}, term ${term}`}
      />
    );
  }

  return null;
}

export function SignatureLine({ image }: { image?: string }) {
  return (
    <span className="report-signature-rule">
      {image && <img src={image} alt="Class teacher’s signature" />}
    </span>
  );
}

export function ReportSheet({
  data,
  student,
  metrics,
  attendance,
  localDraft = false,
}: {
  data: State;
  student: Student;
  metrics?: ReportMetrics;
  attendance: { attended: number; total: number };
  localDraft?: boolean;
}) {
  // Older private snapshots have no class rankings. Never rank a pupil against just themselves.
  const grades = metrics?.grades ?? studentGrades(data, student);
  const classSize = metrics?.classSize;
  const position = metrics?.position;
  const hasGrades = grades.length > 0 && grades.every((g) => g.complete);
  const rk = `${student.id}|${data.settings.term}`;

  // Calculations for total aggregates
  const totalSBA = grades.reduce((sum, g) => sum + g.sba, 0);
  const totalExam = grades.reduce((sum, g) => sum + g.exam, 0);
  const grandTotal = totalSBA + totalExam;
  const overallPercent = grades.length ? (grandTotal / (grades.length * 100)) * 100 : 0;
  const overallGrade = gradeLetter(overallPercent);

  const conductData = data.conduct[rk] || {};
  const savedAttitudes = readAttitudes(conductData);
  const traits = attitudeItems.map(({ key, label }) => ({
    label: `${label}:`,
    value: savedAttitudes[key] || '-',
  }));

  const customRoll = conductData['rollOverride'] || (classSize ? `${classSize} Pupils` : '—');
  const customPosition =
    conductData['positionOverride'] ||
    (hasGrades && position ? `${ordinal(position)} of ${classSize}` : '—');

  const teacherRemark = data.remarks[rk] || '';
  const promotedTo = conductData['promotedTo'] || '';

  return (
    <article className="assessment-card-sheet">
      {localDraft && (
        <div className="report-local-draft">
          LOCAL DRAFT — this device’s records; reconnect and sync before issuing a final report.
        </div>
      )}
      {/* Header Section */}
      <header className="assessment-header">
        <img
          className="assessment-crest"
          src={data.settings.crest || defaultCrest}
          alt="School crest"
        />
        <h1 className="assessment-school-title">{data.settings.name}</h1>
        <div className="assessment-school-sub">
          {[data.settings.address, data.settings.motto].filter(Boolean).join(' • ')}
        </div>
        <div className="assessment-pill-title">BASIC SCHOOL ASSESSMENT CARD</div>
      </header>

      {/* Student Information Box */}
      <section className="assessment-info-box">
        <div className="assessment-info-grid">
          <div className="assessment-info-cell">
            <small>NAME OF PUPIL</small>
            <strong>{student.name.toUpperCase()}</strong>
          </div>
          <div className="assessment-info-cell">
            <small>CLASS</small>
            <strong>{student.classId.toUpperCase()}</strong>
          </div>
          <div className="assessment-info-cell">
            <small>TERM & ACADEMIC YEAR</small>
            <strong>
              Term {data.settings.term} ({data.settings.year})
            </strong>
          </div>
          <div className="assessment-info-cell">
            <small>NO. ON ROLL</small>
            <strong>{customRoll}</strong>
          </div>

          <div className="assessment-info-cell">
            <small>POSITION IN CLASS</small>
            <strong style={{ color: '#1d4ed8' }}>{customPosition}</strong>
          </div>
          <div className="assessment-info-cell">
            <small>ADMISSION NUMBER</small>
            <strong>{student.id.toUpperCase()}</strong>
          </div>
          <div className="assessment-info-cell">
            <small>VACATION DATE</small>
            <strong>{formatLongDate(data.settings.vacation)}</strong>
          </div>
          <div className="assessment-info-cell">
            <small>NEXT TERM BEGINS</small>
            <strong>{formatLongDate(data.settings.reopening)}</strong>
          </div>
        </div>

        <div className="assessment-photo-container">
          <div className="assessment-photo-frame">
            {student.photo ? (
              <StudentPhoto
                photo={student.photo}
                alt={student.name}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              <>
                <GraduationCap size={24} color="#94a3b8" />
                <span style={{ fontSize: '7.5px', color: '#475569', marginTop: 2 }}>
                  2" X 2" PHOTO
                </span>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Academic Performance Table */}
      <div className="assessment-table-wrap">
        <table className="assessment-table">
          <thead>
            <tr>
              <th style={{ textAlign: 'left', width: '35%' }}>SUBJECTS</th>
              <th style={{ width: '15%' }}>CLASS SCORE (SBA 50%)</th>
              <th style={{ width: '14%' }}>EXAMS SCORE (50%)</th>
              <th style={{ width: '14%' }}>TOTAL SCORE (100%)</th>
              <th style={{ width: '9%' }}>POS.</th>
              <th style={{ width: '13%' }}>REMARKS</th>
            </tr>
          </thead>
          <tbody>
            {grades.map((g) => {
              const recorded = g.complete;
              const total = g.sba + g.exam;
              const isSBAOnly = g.hasSba && !g.hasExam;
              const subjectRank = metrics ? ordinal(metrics.subjectPositions[g.subject]) : '—';

              const remarkText = scoreRemark(total, recorded, g.remark);

              return (
                <tr key={g.subject}>
                  <td className="subject-col">{g.subject}</td>
                  <td>{g.hasSba ? g.sba : '-'}</td>
                  <td>{g.hasExam ? g.exam : '-'}</td>
                  <td style={{ fontWeight: 800 }}>{recorded ? total : '-'}</td>
                  <td>{recorded ? subjectRank : '-'}</td>
                  <td>
                    {isSBAOnly ? (
                      <span
                        style={{
                          color: '#b91c1c',
                          fontWeight: '800',
                          fontSize: '9.5px',
                          lineHeight: '1.1',
                          display: 'block',
                        }}
                      >
                        SBA
                        <br />
                        ONLY
                      </span>
                    ) : (
                      <span style={{ fontWeight: 700, fontSize: '9.5px' }}>{remarkText}</span>
                    )}
                  </td>
                </tr>
              );
            })}
            {/* Total Aggregate Row */}
            <tr style={{ background: '#f8fafc', fontWeight: 800 }}>
              <td className="subject-col" style={{ fontWeight: 850 }}>
                TOTAL / AGGREGATE
              </td>
              <td style={{ color: '#1d4ed8', fontWeight: 800 }}>
                {grades.some((g) => g.hasSba) ? totalSBA : '-'}
              </td>
              <td style={{ fontWeight: 800 }}>{grades.some((g) => g.hasExam) ? totalExam : '-'}</td>
              <td style={{ fontWeight: 850, fontSize: '12px' }}>{hasGrades ? grandTotal : '-'}</td>
              <td style={{ fontWeight: 800 }}>{hasGrades && position ? ordinal(position) : '—'}</td>
              <td style={{ padding: '4px 6px' }}>
                <div style={{ lineHeight: '1.1' }}>
                  <span style={{ fontSize: '8px', color: '#64748b', display: 'block' }}>
                    OVERALL:
                  </span>
                  <strong style={{ fontSize: '10.5px' }}>
                    {hasGrades ? `${overallGrade} (${Math.round(overallPercent)}%)` : '—'}
                  </strong>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Attitudes & Personal Development */}
      <section className="assessment-box">
        <div className="assessment-box-title">ATTITUDES & PERSONAL DEVELOPMENT</div>
        <div className="assessment-attitudes-grid">
          {traits.map((t) => (
            <div key={t.label} className="assessment-attitude-item">
              <span>{t.label}</span> <strong>{t.value}</strong>
            </div>
          ))}
        </div>
      </section>

      {/* Attendance & Promotion Bar */}
      <section className="assessment-bar">
        <div>
          ATTENDANCE:{' '}
          <strong style={{ color: '#1d4ed8' }}>
            {attendance.total ? attendance.attended : '—'}
          </strong>{' '}
          OUT OF <strong>{attendance.total || '—'}</strong> SESSIONS
        </div>
        <div>
          PROMOTED TO: <strong>{promotedTo || '—'}</strong>
        </div>
      </section>

      {/* Remarks & Signatures */}
      <section className="assessment-remarks-container">
        <div className="assessment-remark-row">
          <div className="assessment-remark-content">
            <span className="assessment-remark-label">CLASS TEACHER'S REMARKS:</span>
            <p className="assessment-remark-text">"{teacherRemark}"</p>
            <div className="assessment-signature-line">
              Class Teacher's Signature{' '}
              <SignatureLine image={data.classSignatures?.[student.classId]} />
            </div>
          </div>
          <div className="assessment-school-stamp">
            <OfficialStamp
              term={data.settings.term}
              year={data.settings.year}
              status={grandTotal > 0 && overallPercent >= 40 ? 'PASSED' : 'VALIDATED'}
              image={data.settings.reportStamps?.[`${data.settings.year}|${data.settings.term}`]}
            />
          </div>
        </div>
      </section>
    </article>
  );
}
