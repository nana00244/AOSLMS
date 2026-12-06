import { useState } from 'react';
import { ArrowLeft, Eye, Pencil, Plus } from 'lucide-react';
import { useStore } from '../store';
import { today, type CertificateDesign, type DigitalCertificate } from '../data';
import {
  certificateTemplates,
  certificateTemplate,
  makeCertificateDesign,
  resolveCertificateDesign,
  type CertificateTemplate,
} from '../certificateTemplates';
import { certificateService, isCertificateIssuedBy } from '../services/certificateService';
import { Button, Card, Empty, Field, PageHeader } from '../components/ui';
import { CertificateDocument, CertificateViewer } from '../components/CertificateDocument';

export function CertificateStudio({ studentPortal = false }: { studentPortal?: boolean }) {
  const { data, role, ownId, user, allowedClasses, update, notify } = useStore();
  const [tab, setTab] = useState<'templates' | 'issued' | 'received'>(
    studentPortal ? 'received' : 'templates',
  );
  const [category, setCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<DigitalCertificate | null>(null);
  const [editing, setEditing] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [view, setView] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [zoom, setZoom] = useState(false);
  const students = data.students.filter(
    (s) => role === 'Administrator' || allowedClasses.includes(s.classId),
  );
  const teachers = data.users.filter((u) => u.role === 'Teacher' && u.active);
  const nameFor = (c: DigitalCertificate) =>
    c.recipientName ||
    (c.recipientType === 'teacher'
      ? data.users.find((u) => u.id === c.recipientUserId)?.name
      : data.students.find((s) => s.id === c.studentId)?.name) ||
    'Recipient';
  const documentProps = (c: DigitalCertificate) => ({
    certificate: c,
    recipientName: nameFor(c),
    schoolName: data.settings.name,
    crest: data.settings.crest,
  });
  const received = data.certificates.filter((c) =>
    studentPortal
      ? c.recipientType !== 'teacher' && Boolean(ownId) && c.studentId === ownId
      : c.recipientType === 'teacher' && c.recipientUserId === user?.id,
  );
  const issued = data.certificates.filter(
    (c) =>
      role === 'Administrator' ||
      (c.recipientType !== 'teacher' &&
        students.some((s) => s.id === c.studentId) &&
        [
          user?.id,
          ...(data.teacherAssignments || [])
            .filter((a) => a.teacherUserId === user?.id)
            .map((a) => a.teacherId),
        ].some((teacherId) => isCertificateIssuedBy(c, user?.id || '', teacherId, user?.name))),
  );
  const visible = studentPortal || tab === 'received' ? received : issued;
  const current = visible.find((c) => c.id === view);
  const selectTemplate = (template: CertificateTemplate) => {
    setError('');
    setDraft((previous) =>
      previous
        ? {
            ...previous,
            templateId: template.id,
            design: {
              ...resolveCertificateDesign(previous, data.settings.name, data.settings.crest),
              palette: template.palette,
              font: template.font,
            },
          }
        : {
            id: '',
            studentId: '',
            recipientType: 'student',
            type: template.award,
            date: today(),
            templateId: template.id,
            design: makeCertificateDesign(
              template,
              data.settings.name,
              data.settings.crest,
              user?.name,
            ),
          },
    );
    setChoosing(false);
    setZoom(false);
  };
  const changeDesign = (key: keyof CertificateDesign, value: string) =>
    setDraft(
      (d) =>
        d && {
          ...d,
          design: {
            ...resolveCertificateDesign(d, data.settings.name, data.settings.crest),
            [key]: value,
          },
        },
    );
  const leaveEditor = () => {
    if (draft && !window.confirm('Discard your unsaved certificate changes?')) return;
    setDraft(null);
    setEditing(false);
    setChoosing(false);
    setError('');
  };
  const design = draft && resolveCertificateDesign(draft, data.settings.name, data.settings.crest);
  const templates = certificateTemplates.filter(
    (t) =>
      (category === 'All' || t.category === category) &&
      `${t.name} ${t.category} ${t.award}`.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="certificate-studio">
      <PageHeader
        title={studentPortal ? 'My digital certificates' : 'Certificates & honours'}
        description={
          studentPortal
            ? 'Your achievements, ready to view, print and keep.'
            : 'Choose a design, make it personal and celebrate an achievement.'
        }
        actions={
          !studentPortal &&
          tab !== 'templates' &&
          !draft && (
            <Button onClick={() => setTab('templates')}>
              <Plus size={16} />
              Create certificate
            </Button>
          )
        }
      />
      {!draft && !studentPortal && (
        <nav className="certificate-tabs" aria-label="Certificate sections">
          <Button
            variant={tab === 'templates' ? 'primary' : 'secondary'}
            aria-pressed={tab === 'templates'}
            onClick={() => setTab('templates')}
          >
            Template library
          </Button>
          <Button
            variant={tab === 'issued' ? 'primary' : 'secondary'}
            aria-pressed={tab === 'issued'}
            onClick={() => setTab('issued')}
          >
            Issued certificates ({issued.length})
          </Button>
          {role === 'Teacher' && (
            <Button
              variant={tab === 'received' ? 'primary' : 'secondary'}
              aria-pressed={tab === 'received'}
              onClick={() => setTab('received')}
            >
              My awards ({received.length})
            </Button>
          )}
        </nav>
      )}
      {draft && !choosing && design ? (
        <>
          <div className="certificate-editor-heading">
            <Button variant="ghost" onClick={leaveEditor}>
              <ArrowLeft size={16} />
              Back to certificates
            </Button>
            <span>{editing ? 'Edit awarded certificate' : 'Personalise your certificate'}</span>
          </div>
          <div className="certificate-editor">
            <form
              className="card certificate-form"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!user || saving) return;
                if (
                  !(draft.recipientType === 'teacher' ? draft.recipientUserId : draft.studentId)
                ) {
                  setError('Choose a recipient before awarding the certificate.');
                  return;
                }
                setSaving(true);
                setError('');
                try {
                  const saved = editing
                    ? draft
                    : certificateService.createCertificate(draft, user.id, user.name);
                  const ok = await update(
                    (d) => ({
                      ...d,
                      certificates: editing
                        ? d.certificates.map((c) => (c.id === saved.id ? saved : c))
                        : [...d.certificates, saved],
                    }),
                    editing ? 'Certificate updated' : 'Certificate awarded',
                  );
                  if (!ok) {
                    setError(
                      'The certificate could not be saved. Your edits are still here; please try again.',
                    );
                    return;
                  }
                  setDraft(null);
                  setEditing(false);
                  setTab('issued');
                  setView(saved.id);
                  notify(
                    'Certificate saved. It becomes available in the recipient portal after syncing.',
                  );
                } catch {
                  setError('The certificate could not be saved. Please try again.');
                } finally {
                  setSaving(false);
                }
              }}
            >
              <h2>{editing ? 'Award details' : '1. Choose a recipient'}</h2>
              {editing ? (
                <p>
                  {nameFor(draft)} / {draft.recipientType === 'teacher' ? 'Teacher' : 'Student'}
                </p>
              ) : (
                <>
                  {role === 'Administrator' && (
                    <Field label="Recipient type">
                      <select
                        value={draft.recipientType || 'student'}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            recipientType: e.target.value as 'student' | 'teacher',
                            studentId: '',
                            recipientUserId: undefined,
                            recipientName: undefined,
                          })
                        }
                      >
                        <option value="student">Student</option>
                        <option value="teacher">Teacher</option>
                      </select>
                    </Field>
                  )}
                  <Field label={draft.recipientType === 'teacher' ? 'Teacher' : 'Student'}>
                    <select
                      required
                      value={
                        draft.recipientType === 'teacher'
                          ? draft.recipientUserId || ''
                          : draft.studentId
                      }
                      onChange={(e) => {
                        const id = e.target.value;
                        setDraft(
                          draft.recipientType === 'teacher'
                            ? {
                                ...draft,
                                recipientUserId: id,
                                recipientName: teachers.find((u) => u.id === id)?.name,
                              }
                            : {
                                ...draft,
                                studentId: id,
                                recipientName: students.find((s) => s.id === id)?.name,
                              },
                        );
                      }}
                    >
                      <option value="">
                        Choose {draft.recipientType === 'teacher' ? 'a teacher' : 'a student'}
                      </option>
                      {draft.recipientType === 'teacher'
                        ? teachers.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name}
                            </option>
                          ))
                        : students.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} / {s.classId}
                            </option>
                          ))}
                    </select>
                  </Field>
                  {!(draft.recipientType === 'teacher' ? teachers : students).length && (
                    <p role="status">
                      No eligible recipients are available.{' '}
                      {role === 'Teacher'
                        ? 'Ask an administrator to check your class assignments.'
                        : 'Add an active teacher account or a student first.'}
                    </p>
                  )}
                </>
              )}
              <h2>2. Edit the wording</h2>
              <Field label="Certificate title">
                <input
                  required
                  maxLength={100}
                  value={design.title}
                  onChange={(e) => changeDesign('title', e.target.value)}
                />
              </Field>
              <Field label="Presentation line">
                <input
                  maxLength={160}
                  value={design.subtitle}
                  onChange={(e) => changeDesign('subtitle', e.target.value)}
                />
              </Field>
              <Field label="Achievement">
                <input
                  required
                  maxLength={160}
                  value={draft.type}
                  onChange={(e) => setDraft({ ...draft, type: e.target.value })}
                />
              </Field>
              <Field label="Citation">
                <textarea
                  rows={4}
                  maxLength={600}
                  value={design.citation}
                  onChange={(e) => changeDesign('citation', e.target.value)}
                />
              </Field>
              <Field label="Date awarded">
                <input
                  required
                  type="date"
                  value={draft.date}
                  onChange={(e) => setDraft({ ...draft, date: e.target.value })}
                />
              </Field>
              <details className="certificate-options">
                <summary>Signatures & school name</summary>
                <Field label="School name">
                  <input
                    required
                    maxLength={160}
                    value={design.schoolName}
                    onChange={(e) => changeDesign('schoolName', e.target.value)}
                  />
                </Field>
                <Field label="Signatory name">
                  <input
                    maxLength={100}
                    value={design.signerName}
                    onChange={(e) => changeDesign('signerName', e.target.value)}
                  />
                </Field>
                <Field label="Signatory title">
                  <input
                    maxLength={100}
                    value={design.signerTitle}
                    onChange={(e) => changeDesign('signerTitle', e.target.value)}
                  />
                </Field>
                <Field label="Second signatory name (optional)">
                  <input
                    maxLength={100}
                    value={design.secondSignerName}
                    onChange={(e) => changeDesign('secondSignerName', e.target.value)}
                  />
                </Field>
                <Field label="Second signatory title">
                  <input
                    maxLength={100}
                    value={design.secondSignerTitle}
                    onChange={(e) => changeDesign('secondSignerTitle', e.target.value)}
                  />
                </Field>
              </details>
              <h2>3. Finish the design</h2>
              <Field label="Colour palette">
                <select
                  value={design.palette}
                  onChange={(e) => changeDesign('palette', e.target.value)}
                >
                  {['school', 'gold', 'forest', 'burgundy', 'teal', 'slate'].map((p) => (
                    <option key={p} value={p}>
                      {p[0].toUpperCase() + p.slice(1)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Typography">
                <select value={design.font} onChange={(e) => changeDesign('font', e.target.value)}>
                  <option value="classic">Classic serif</option>
                  <option value="modern">Modern sans serif</option>
                </select>
              </Field>
              <p className="certificate-save-note">
                Awarded certificates appear in the recipient’s Certificates page once synced. You
                can update the wording and design later.
              </p>
              {error && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving…' : editing ? 'Save certificate changes' : 'Award certificate'}
              </Button>
            </form>
            <section className="certificate-preview-panel" aria-label="Live certificate preview">
              <div className="certificate-preview-toolbar">
                <h2>Live preview</h2>
                <Button type="button" variant="secondary" onClick={() => setChoosing(true)}>
                  Change template
                </Button>
                <Button type="button" variant="ghost" onClick={() => setZoom(!zoom)}>
                  {zoom ? 'Fit preview' : 'Zoom preview'}
                </Button>
              </div>
              <div
                className={`certificate-view-scroll ${zoom ? 'is-zoomed' : ''}`}
                tabIndex={zoom ? 0 : undefined}
                aria-label="Scrollable certificate preview"
              >
                <CertificateDocument
                  {...documentProps(draft)}
                  recipientName={
                    draft.studentId || draft.recipientUserId
                      ? nameFor(draft)
                      : draft.recipientType === 'teacher'
                        ? 'Teacher name'
                        : 'Student name'
                  }
                />
              </div>
              <p>
                {certificateTemplate(draft.templateId).name} / A4 landscape / Preview updates as you
                type
              </p>
            </section>
          </div>
        </>
      ) : !studentPortal && (tab === 'templates' || choosing) ? (
        <>
          {choosing && (
            <Button variant="ghost" onClick={() => setChoosing(false)}>
              <ArrowLeft size={16} />
              Return to editor
            </Button>
          )}
          <div className="certificate-library-heading">
            <div>
              <h2>Find the right design</h2>
              <p>12 original templates. Every word, colour and signature is yours to edit.</p>
            </div>
            <Field label="Search templates">
              <input
                type="search"
                placeholder="Academic, teaching, sports…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </Field>
          </div>
          <div className="certificate-categories" aria-label="Template categories">
            {['All', ...new Set(certificateTemplates.map((t) => t.category))].map((c) => (
              <button
                type="button"
                key={c}
                aria-pressed={category === c}
                onClick={() => setCategory(c)}
              >
                {c}
              </button>
            ))}
          </div>
          <div className="certificate-gallery">
            {templates.map((t) => (
              <article className="certificate-template-card" key={t.id}>
                <div className="certificate-thumbnail" aria-hidden="true">
                  <CertificateDocument
                    certificate={{
                      id: '',
                      studentId: '',
                      type: t.award,
                      date: today(),
                      templateId: t.id,
                      design: makeCertificateDesign(t, data.settings.name, data.settings.crest),
                    }}
                    recipientName="Recipient name"
                    schoolName={data.settings.name}
                  />
                </div>
                <div className="certificate-template-caption">
                  <div>
                    <h3>{t.name}</h3>
                    <p>{t.category}</p>
                  </div>
                  <Button
                    variant="secondary"
                    onClick={() => selectTemplate(t)}
                    aria-label={`Use ${t.name} template`}
                  >
                    Use template
                  </Button>
                </div>
              </article>
            ))}
          </div>
          {!templates.length && (
            <Empty
              title="No matching templates"
              text="Try another search or choose a different category."
            />
          )}
        </>
      ) : (
        <>
          <div className="certificate-gallery">
            {[...visible].reverse().map((c) => (
              <article className="certificate-template-card" key={c.id}>
                <div className="certificate-thumbnail" aria-hidden="true">
                  <CertificateDocument {...documentProps(c)} />
                </div>
                <div className="certificate-award-caption">
                  <h2>{c.type}</h2>
                  <p>
                    {nameFor(c)} / {c.date}
                  </p>
                  <div className="certificate-card-actions">
                    <Button variant="secondary" onClick={() => setView(c.id)}>
                      <Eye size={16} />
                      View certificate
                    </Button>
                    {!studentPortal && tab === 'issued' && (
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setDraft({
                            ...c,
                            design: resolveCertificateDesign(
                              c,
                              data.settings.name,
                              data.settings.crest,
                            ),
                          });
                          setEditing(true);
                          setError('');
                        }}
                      >
                        <Pencil size={16} />
                        Edit
                      </Button>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
          {!visible.length && (
            <Card>
              <Empty
                title={
                  studentPortal || tab === 'received'
                    ? 'No certificates awarded yet'
                    : 'No certificates issued yet'
                }
                text={
                  studentPortal || tab === 'received'
                    ? 'Your awarded certificates will appear here.'
                    : 'Choose a template to celebrate your first achievement.'
                }
              />
            </Card>
          )}
        </>
      )}
      {current && <CertificateViewer {...documentProps(current)} onClose={() => setView('')} />}
    </div>
  );
}
