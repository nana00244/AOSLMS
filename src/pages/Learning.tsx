import { useEffect, useState } from 'react';
import { downloadLearningFile, uploadLearningFile } from '../backend';
import { canTeach } from '../backendAccess';
import { ResourceReader } from '../components/ResourceReader';
import {
  extension,
  resourceFileError,
  resourceFormats,
  webLink,
  youtubeEmbed,
} from '../services/resourceMedia';
import { isSupabaseConfigured } from '../supabase';
import { Link } from 'react-router-dom';
import {
  Plus,
  Printer,
  ShieldCheck,
  CalendarDays,
  User,
  MapPin,
  FileText,
  Download,
  ExternalLink,
  PlayCircle,
  Search,
  MessageSquare,
  ArrowLeft,
  ArrowRight,
  School,
  Pencil,
  Trash2,
  Users,
  GraduationCap,
} from 'lucide-react';
import { useStore, download } from '../store';
import {
  subjects,
  classSubjects,
  today,
  uid,
  conflicts,
  type Period,
  type Resource,
} from '../data';
import { canManageResource, filterResources } from '../services/resourceService';
import {
  PageHeader,
  Button,
  Card,
  CardTitle,
  Badge,
  Modal,
  Field,
  SearchBox,
  Tabs,
  Empty,
  Person,
  Stat,
} from '../components/ui';
const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
export function Timetable() {
  const { data, role, allowedClasses, update, notify } = useStore();
  const [cls, setCls] = useState(allowedClasses[0]),
    [teacher, setTeacher] = useState('All teachers'),
    [editing, setEditing] = useState<Period | null>(null),
    [error, setError] = useState(''),
    [day, setDay] = useState('Monday'),
    [week, setWeek] = useState(0);
  const periods = data.periods.filter(
    (p) => p.classId === cls && (teacher === 'All teachers' || p.teacher === teacher),
  );
  const teachers = [...new Set(data.periods.map((p) => p.teacher))];
  const base = new Date();
  base.setDate(base.getDate() - ((base.getDay() + 6) % 7) + week * 7);
  const end = new Date(base);
  end.setDate(end.getDate() + 4);
  const times = ['08:00', '09:00', '10:00', '11:30', '12:30', '13:30', '14:30'];
  const extra = [...new Set(periods.map((p) => p.start).filter((t) => !times.includes(t)))];
  const startTimes = [...times, ...extra].sort();
  return (
    <>
      <PageHeader
        eyebrow="A LITTLE STRUCTURE, A LOT OF POSSIBILITY"
        title="Master timetable"
        description={`Academic year ${data.settings.year} · Term ${data.settings.term}`}
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                const found = data.periods.some((p, i) =>
                  data.periods.slice(i + 1).some((other) => conflicts(p, other)),
                );
                notify(
                  found
                    ? 'Schedule conflicts found. Edit overlapping periods to resolve them.'
                    : 'All clear — no teacher, room, or class conflicts found.',
                );
              }}
            >
              <ShieldCheck size={16} />
              Conflict audit
            </Button>
            <Button variant="secondary" onClick={() => window.print()}>
              <Printer size={16} />
              Print
            </Button>
            {role === 'Administrator' && (
              <Button
                onClick={() => {
                  setError('');
                  setEditing({
                    id: '',
                    day: 'Monday',
                    start: '08:00',
                    end: '09:00',
                    classId: cls,
                    subject: subjects[0],
                    teacher: teachers[0] || 'Sarah Mensah',
                    room: 'Room 102',
                  });
                }}
              >
                <Plus size={16} />
                Add period
              </Button>
            )}
          </>
        }
      />
      <Card className="filter-bar">
        <select aria-label="Timetable class" value={cls} onChange={(e) => setCls(e.target.value)}>
          {allowedClasses.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select
          aria-label="Filter teacher"
          value={teacher}
          onChange={(e) => setTeacher(e.target.value)}
        >
          {['All teachers', ...teachers].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <div className="week-picker">
          <button className="icon-btn" aria-label="Previous week" onClick={() => setWeek(week - 1)}>
            <ArrowLeft size={17} />
          </button>
          <span>
            {base.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} –{' '}
            {end.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
          </span>
          <button className="icon-btn" aria-label="Next week" onClick={() => setWeek(week + 1)}>
            <ArrowRight size={17} />
          </button>
        </div>
      </Card>
      <div className="mobile-days">
        <Tabs items={days} value={day} onChange={setDay} />
      </div>
      <div className="timetable-wrap print-area">
        <div className="timetable">
          <div className="time-label">TIME</div>
          {days.map((d) => (
            <div key={d} className={`day-label ${d === day ? 'chosen-day' : ''}`}>
              {d.slice(0, 3)}
              <small>{d}</small>
            </div>
          ))}
          <div className="time-label">07:30</div>
          {days.map((d) => (
            <div key={d} className={`schedule-break ${d === day ? 'chosen-day' : ''}`}>
              Morning assembly
            </div>
          ))}
          {startTimes.map((time, i) => (
            <div className="timetable-row" key={time}>
              <div className="time-label">{time}</div>
              {days.map((d, j) => {
                const slots = periods.filter((p) => p.day === d && p.start === time);
                return (
                  <div key={d} className={`schedule-cell ${d === day ? 'chosen-day' : ''}`}>
                    {slots.length ? (
                      slots.map((p) => (
                        <button
                          disabled={role !== 'Administrator'}
                          className={`period-card tone-${(i + j) % 4}`}
                          key={p.id}
                          onClick={() => {
                            setError('');
                            setEditing(p);
                          }}
                        >
                          <span className="period-subject">{p.subject}</span>
                          <span>
                            <User size={12} />
                            {p.teacher}
                          </span>
                          <span>
                            <MapPin size={12} />
                            {p.room}
                          </span>
                          <small>
                            {p.start} – {p.end}
                          </small>
                        </button>
                      ))
                    ) : (
                      <div className="free-period">Independent study</div>
                    )}
                  </div>
                );
              })}
              {time === '10:00' && (
                <>
                  <div className="time-label">11:00</div>
                  {days.map((d) => (
                    <div
                      key={d}
                      className={`schedule-break lunch ${d === day ? 'chosen-day' : ''}`}
                    >
                      Lunch & recess
                    </div>
                  ))}
                </>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="notice">
        <CalendarDays size={18} />
        Weekly schedule repeats throughout the active term.{' '}
        {role === 'Administrator'
          ? 'Select a period to edit its subject, teacher, or room.'
          : 'Your class schedule, all in one place.'}
      </div>
      {editing && (
        <Modal
          title={editing.id ? 'Edit period' : 'Add a teaching period'}
          onClose={() => setEditing(null)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const p: Period = {
                id: editing.id || uid(),
                day: String(f.get('day')),
                start: String(f.get('start')),
                end: String(f.get('end')),
                classId: String(f.get('class')),
                subject: String(f.get('subject')),
                teacher: String(f.get('teacher')).trim(),
                room: String(f.get('room')).trim(),
              };
              if (p.start >= p.end) {
                setError('The end time must be after the start time.');
                return;
              }
              const clash = data.periods.find((x) => conflicts(p, x));
              if (clash) {
                setError(
                  `Conflict: ${clash.teacher} teaches ${clash.subject} in ${clash.classId}, ${clash.room}, from ${clash.start}–${clash.end}. Choose another time, room, or teacher.`,
                );
                return;
              }
              if (
                !(await update(
                  (s) => ({ ...s, periods: [...s.periods.filter((x) => x.id !== p.id), p] }),
                  'Timetable period saved',
                ))
              )
                return;
              notify('Period saved. No scheduling conflicts.');
              setEditing(null);
            }}
          >
            <div className="form-grid">
              <Field label="Day">
                <select name="day" defaultValue={editing.day}>
                  {days.map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </select>
              </Field>
              <Field label="Class">
                <select name="class" defaultValue={editing.classId}>
                  {(data.classes || []).map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </Field>
              <Field label="Subject">
                <select name="subject" defaultValue={editing.subject}>
                  {[...subjects, 'Social Studies', 'Sports', 'Library'].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </Field>
              <Field label="Teacher">
                <input name="teacher" required defaultValue={editing.teacher} list="teachers" />
                <datalist id="teachers">
                  {teachers.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </datalist>
              </Field>
              <Field label="Start time">
                <input required type="time" name="start" defaultValue={editing.start} />
              </Field>
              <Field label="End time">
                <input required type="time" name="end" defaultValue={editing.end} />
              </Field>
              <Field label="Room">
                <input required name="room" defaultValue={editing.room} />
              </Field>
            </div>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <div className="modal-actions">
              {editing.id && (
                <Button
                  variant="danger"
                  type="button"
                  onClick={async () => {
                    if (
                      !(await update(
                        (d) => ({ ...d, periods: d.periods.filter((p) => p.id !== editing.id) }),
                        'Timetable period removed',
                      ))
                    )
                      return;
                    setEditing(null);
                    notify('Period removed.');
                  }}
                >
                  Remove period
                </Button>
              )}
              <Button type="submit">Save period</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
export function Resources() {
  const { data, role, user, allowedClasses, update, notify } = useStore();
  const [activeTab, setActiveTab] = useState<'all' | 'my_uploads'>('all'),
    [q, setQ] = useState(''),
    [cls, setCls] = useState('all'),
    [selectedCategory, setSelectedCategory] = useState('all'),
    [selectedFileType, setSelectedFileType] = useState('all'),
    [selectedSubject, setSelectedSubject] = useState('all'),
    [term, setTerm] = useState('all'),
    [upload, setUpload] = useState(false),
    [editing, setEditing] = useState<Resource | null>(null),
    [viewId, setViewId] = useState('');
  const view = data.resources.find((r) => r.id === viewId);
  const staff = role === 'Administrator' || role === 'Teacher';
  const resourceTypes = [...new Set(data.resources.map((r) => r.fileType || r.type))].sort();
  const resourceSubjects = [...new Set(data.resources.map((r) => r.subject))].sort();
  const resources = filterResources({
    resources: data.resources,
    role,
    userId: user?.id || '',
    activeTab,
    selectedClassFilter: cls,
    selectedCategory,
    selectedFileType,
    selectedSubject,
    searchQuery: q,
    assignedClasses: allowedClasses,
    activeTerm: data.settings.term,
  }).filter((r) => term === 'all' || !r.term || String(r.term).replace(/^Term /, '') === term);
  function resetFilters() {
    setQ('');
    setCls('all');
    setSelectedCategory('all');
    setSelectedFileType('all');
    setSelectedSubject('all');
    setTerm('all');
  }
  return (
    <>
      <PageHeader
        title="Resource library"
        description="Find handouts, videos and files by class, subject or term."
        actions={
          staff && (
            <Button onClick={() => setUpload(true)}>
              <Plus size={17} />
              Add resource
            </Button>
          )
        }
      />
      {staff && (
        <Tabs
          items={['All resources', 'My uploads']}
          value={activeTab === 'all' ? 'All resources' : 'My uploads'}
          onChange={(value) => setActiveTab(value === 'My uploads' ? 'my_uploads' : 'all')}
        />
      )}
      <div className="filter-bar resource-filter">
        <SearchBox value={q} onChange={setQ} placeholder="Search titles, files or handout text" />
        <select aria-label="Resource class" value={cls} onChange={(e) => setCls(e.target.value)}>
          <option value="all">All classes</option>
          {data.classes.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select
          aria-label="Resource category"
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
        >
          <option value="all">All categories</option>
          {[...new Set(data.resources.map((r) => r.category))].sort().map((category) => (
            <option key={category}>{category}</option>
          ))}
        </select>
        <select
          aria-label="Resource file type"
          value={selectedFileType}
          onChange={(e) => setSelectedFileType(e.target.value)}
        >
          <option value="all">All file types</option>
          {resourceTypes.map((type) => (
            <option key={type}>{type}</option>
          ))}
        </select>
        <select
          aria-label="Resource subject"
          value={selectedSubject}
          onChange={(e) => setSelectedSubject(e.target.value)}
        >
          <option value="all">All subjects</option>
          {resourceSubjects.map((subject) => (
            <option key={subject}>{subject}</option>
          ))}
        </select>
        <select aria-label="Resource term" value={term} onChange={(e) => setTerm(e.target.value)}>
          <option value="all">All terms</option>
          {[1, 2, 3].map((t) => (
            <option key={t} value={t}>
              Term {t}
            </option>
          ))}
        </select>
      </div>
      <div className="reader-row library-count">
        <span role="status">
          {resources.length} {resources.length === 1 ? 'resource' : 'resources'}
        </span>
        {(q ||
          [cls, selectedCategory, selectedFileType, selectedSubject, term].some(
            (f) => f !== 'all',
          )) && (
          <Button variant="ghost" onClick={resetFilters}>
            Clear filters
          </Button>
        )}
      </div>
      {resources.length ? (
        <Card className="library-list">
          {resources.map((r) => {
            const video = !!youtubeEmbed(r.url);
            const Icon = video
              ? PlayCircle
              : r.url && !r.url.startsWith('data:')
                ? ExternalLink
                : FileText;
            return (
              <div className="library-item" key={r.id}>
                <button
                  className="library-open"
                  aria-label={'View ' + r.title}
                  onClick={() => setViewId(r.id)}
                >
                  <span className="library-format">
                    <Icon size={22} />
                    {video ? 'YouTube' : r.type}
                  </span>
                  <span>
                    <strong>{r.title}</strong>
                    <span className="library-meta">
                      {r.subject} / {r.category}
                    </span>
                  </span>
                  <span className="library-meta">
                    {resourceAudience(r)}
                    <br />
                    {r.date}
                  </span>
                </button>
                <div className="row-actions">
                  <Button variant="secondary" onClick={() => setViewId(r.id)}>
                    Open
                  </Button>
                  {(r.storagePath || (!r.url && r.content)) && (
                    <button
                      className="icon-btn"
                      aria-label={'Download ' + r.title}
                      onClick={() =>
                        r.storagePath
                          ? void downloadLearningFile(r.storagePath).catch((e) => notify(e.message))
                          : download(r.title + '.txt', r.content)
                      }
                    >
                      <Download size={17} />
                    </button>
                  )}
                  {canManageResource(r, user?.id || '', role) && (
                    <>
                      <button
                        className="icon-btn"
                        aria-label={'Edit ' + r.title}
                        onClick={() => setEditing(r)}
                      >
                        <Pencil size={17} />
                      </button>
                      <button
                        className="icon-btn"
                        aria-label={'Delete ' + r.title}
                        onClick={async () => {
                          if (
                            !window.confirm(
                              'Delete “' + r.title + '” from the library for everyone?',
                            )
                          )
                            return;
                          if (
                            await update(
                              (state) => ({
                                ...state,
                                resources: state.resources.filter((item) => item.id !== r.id),
                              }),
                              'Resource removed: ' + r.title,
                            )
                          )
                            notify('Resource removed.');
                        }}
                      >
                        <Trash2 size={17} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </Card>
      ) : (
        <Empty
          title="No resources found"
          text={
            data.resources.length
              ? 'Try changing your filters or search.'
              : 'Share the first handout, file or link.'
          }
        />
      )}
      {view && <ResourceReader resource={view} onClose={() => setViewId('')} />}
      {upload && <ResourceForm cls={cls} onClose={() => setUpload(false)} />}
      {editing && (
        <ResourceForm cls={editing.classId} resource={editing} onClose={() => setEditing(null)} />
      )}
    </>
  );
}

function resourceAudience(r: Resource) {
  const audience = r.targetClassIds?.length ? r.targetClassIds : [r.classId];
  return (
    (audience.includes('all') ? 'All classes' : audience.join(', ')) +
    ' / ' +
    (r.term ? 'Term ' + String(r.term).replace(/^Term /, '') : 'All terms')
  );
}

function ResourceForm({
  cls,
  resource,
  onClose,
}: {
  cls: string;
  resource?: Resource;
  onClose: () => void;
}) {
  const { data, allowedClasses, role, user, update, notify } = useStore();
  const admin = role === 'Administrator';
  const fixed = !!resource && !admin;
  const classes = admin ? data.classes : allowedClasses;
  const [target, setTarget] = useState(
    resource?.targetClassIds?.includes('all')
      ? 'all'
      : classes.includes(cls)
        ? cls
        : admin
          ? 'all'
          : classes[0] || '',
  );
  const options = admin
    ? [...new Set([...classSubjects(target), ...data.resources.map((r) => r.subject)])]
    : classSubjects(target).filter((subject) => user && canTeach(user, target, subject));
  const categories = [
    ...new Set([
      'Lecture Notes',
      'Worksheets',
      'Syllabus Guides',
      ...data.resources.map((r) => r.category),
    ]),
  ];
  const [category, setCategory] = useState(resource?.category || categories[0]);
  const [file, setFile] = useState<File>();
  const [removed, setRemoved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const keep = !removed && !file;
  const legacy = keep && resource?.url?.startsWith('data:') ? resource.url : '';
  const attached = keep && (resource?.storagePath || legacy);
  const existingTarget = resource?.targetClassIds?.includes('all') ? 'all' : resource?.classId;
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving || !user || !(admin || role === 'Teacher')) return;
    const fields = new FormData(e.currentTarget);
    const get = (name: string) => String(fields.get(name) || '').trim();
    const url = get('url'),
      content = get('content'),
      title = get('title');
    const choice = category || get('newCategory').replace(/\s+/g, ' ');
    const selected = categories.find((c) => c.toLowerCase() === choice.toLowerCase()) || choice;
    if (!title || !choice || choice === 'all')
      return setError('Enter a title and a category other than “all”.');
    if (url && !webLink(url)) return setError('Enter a valid http or https link.');
    if (!content && !url && !file && !attached)
      return setError('Add a text handout, file or link.');
    if (!fixed && (!target || !get('subject') || !classes.length))
      return setError('Choose an available class and subject.');
    if ((legacy || (!isSupabaseConfigured && file)) && url)
      return setError('Remove the old attachment before adding a link.');
    setError('');
    setSaving(true);
    try {
      let storagePath = keep ? resource?.storagePath : undefined;
      let fileUrl = legacy;
      if (file) {
        if (isSupabaseConfigured) storagePath = await uploadLearningFile(file, 'resource');
        else
          fileUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(file);
          });
      }
      const filename = file?.name || (attached ? resource?.filename : undefined);
      const type = filename
        ? extension(filename).toUpperCase()
        : attached && resource
          ? resource.type
          : url
            ? 'LINK'
            : 'TXT';
      const subject = get('subject');
      const r: Resource = {
        ...resource,
        id: resource?.id || uid(),
        title,
        content,
        description: get('description'),
        category: selected,
        date: today(),
        type,
        fileType: type,
        url: fileUrl || url,
        filename,
        storagePath,
        uploadedBy: resource ? resource.uploadedBy : user.id,
        uploadedByRole: resource ? resource.uploadedByRole : role,
        classId:
          resource && (fixed || target === existingTarget)
            ? resource.classId
            : target === 'all'
              ? data.classes[0]
              : target,
        targetClassIds:
          resource && (fixed || target === existingTarget) ? resource.targetClassIds : [target],
        subject: fixed ? resource.subject : subject,
        subjectId:
          resource && (fixed || subject === resource.subject) ? resource.subjectId : subject,
        term: fixed ? resource.term : admin ? Number(get('term')) || undefined : data.settings.term,
      };
      if (
        !(await update(
          (d) => ({
            ...d,
            resources: resource
              ? d.resources.map((item) => (item.id === r.id ? r : item))
              : [r, ...d.resources],
          }),
          (resource ? 'Resource updated: ' : 'Resource shared: ') + title,
        ))
      )
        return;
      notify(resource ? 'Resource updated.' : 'Resource shared with the class.');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the resource. Try again.');
    } finally {
      setSaving(false);
    }
  }
  return (
    <Modal
      wide
      title={resource ? 'Edit resource' : 'Share a classroom resource'}
      onClose={() => {
        if (!saving) onClose();
      }}
    >
      <form onSubmit={save}>
        <fieldset className="library-fields" disabled={saving}>
          <Field label="Resource title">
            <input name="title" defaultValue={resource?.title} required />
          </Field>
          {fixed && (
            <p>
              {resourceAudience(resource)} / {resource.subject}
            </p>
          )}
          <div className="form-grid">
            {!fixed && (
              <>
                <Field label="Class">
                  <select value={target} onChange={(e) => setTarget(e.target.value)} required>
                    {admin && <option value="all">All classes (school-wide)</option>}
                    {classes.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Subject">
                  <select key={target} name="subject" defaultValue={resource?.subject} required>
                    {options.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </Field>
              </>
            )}
            <Field label="Category">
              <select
                name="category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
                <option value="">+ Add category</option>
              </select>
            </Field>
            {!category && (
              <Field label="New category">
                <input
                  name="newCategory"
                  required
                  maxLength={80}
                  placeholder="e.g. Revision guides"
                />
              </Field>
            )}
            {admin && (
              <Field label="Academic term">
                <select
                  name="term"
                  defaultValue={
                    resource
                      ? String(resource.term || '').replace(/^Term /, '')
                      : data.settings.term
                  }
                >
                  <option value="">All terms</option>
                  {[1, 2, 3].map((t) => (
                    <option key={t} value={t}>
                      Term {t}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>
          <Field label="Description">
            <textarea name="description" defaultValue={resource?.description} rows={2} />
          </Field>
          <Field label="Text handout">
            <textarea name="content" defaultValue={resource?.content} maxLength={600000} rows={6} />
          </Field>
          <Field label="Resource or video link">
            <input
              name="url"
              type="url"
              placeholder="https://… or a YouTube link"
              defaultValue={resource?.url?.startsWith('data:') ? '' : resource?.url}
            />
          </Field>
          {attached && (
            <div className="reader-row">
              {resource?.filename || 'Attached file'}
              <Button type="button" variant="secondary" onClick={() => setRemoved(true)}>
                Remove file
              </Button>
            </div>
          )}
          <Field
            label={attached ? 'Replace attachment' : 'Upload a resource file'}
            hint="PDF, Office, text, CSV, images, audio or video up to 50 MB. Older DOC, PPT and XLS files require a download."
          >
            <input
              type="file"
              accept={Object.keys(resourceFormats)
                .map((ext) => '.' + ext)
                .join(',')}
              onChange={(e) => {
                const next = e.target.files?.[0];
                const problem = next ? resourceFileError(next) : '';
                setError(problem);
                if (problem) e.target.value = '';
                setFile(problem ? undefined : next);
              }}
            />
          </Field>
        </fieldset>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <Button type="submit" disabled={saving}>
            {saving
              ? file
                ? 'Uploading…'
                : 'Saving…'
              : resource
                ? 'Save resource'
                : 'Share resource'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
export { CertificateStudio as Certificates } from './CertificateStudio';
export function Community() {
  const { data, role, me, allowedClasses, update, notify } = useStore();
  const isAdmin = role === 'Administrator';
  const classList = isAdmin ? data.classes || [] : allowedClasses;
  const [tab, setTab] = useState(isAdmin ? 'Classrooms & Streams' : 'Classroom updates');
  const [createPost, setCreatePost] = useState(false);
  const [createClass, setCreateClass] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [editTarget, setEditTarget] = useState<string | null>(null);
  const [editClassName, setEditClassName] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [reassignClass, setReassignClass] = useState<string>('');
  const [classError, setClassError] = useState('');

  const messages = data.messages.filter(
    (m) => m.classId === 'All classes' || allowedClasses.includes(m.classId),
  );

  async function handleCreateClass(e: React.FormEvent) {
    e.preventDefault();
    const name = newClassName.trim();
    if (!name) {
      setClassError('Please enter a valid class name.');
      return;
    }
    if (classList.some((c) => c.toLowerCase() === name.toLowerCase())) {
      setClassError('A class with this name already exists.');
      return;
    }

    if (
      !(await update((d) => {
        const currentClasses = d.classes || [];
        const nextClasses = [...currentClasses, name];
        return {
          ...d,
          classes: nextClasses,
        };
      }, `Class created: ${name}`))
    )
      return;

    setNewClassName('');
    setClassError('');
    setCreateClass(false);
    notify(`Class "${name}" created successfully.`);
  }

  async function handleEditClass(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    const oldName = editTarget;
    const newName = editClassName.trim();

    if (!newName) {
      setClassError('Please enter a valid class name.');
      return;
    }
    if (
      newName.toLowerCase() !== oldName.toLowerCase() &&
      classList.some((c) => c.toLowerCase() === newName.toLowerCase())
    ) {
      setClassError('A class with this name already exists.');
      return;
    }

    if (
      !(await update((d) => {
        const currentClasses = d.classes || [];
        const nextClasses = currentClasses.map((c) => (c === oldName ? newName : c));
        const nextStudents = d.students.map((s) =>
          s.classId === oldName ? { ...s, classId: newName } : s,
        );
        const nextAssignments = d.assignments.map((a) =>
          a.classId === oldName ? { ...a, classId: newName } : a,
        );
        const nextResources = d.resources.map((r) =>
          r.classId === oldName ? { ...r, classId: newName } : r,
        );
        const nextPeriods = d.periods.map((p) =>
          p.classId === oldName ? { ...p, classId: newName } : p,
        );
        const nextMessages = d.messages.map((m) =>
          m.classId === oldName ? { ...m, classId: newName } : m,
        );
        const nextUsers = d.users.map((u) => ({
          ...u,
          classes: u.classes.map((c) => (c === oldName ? newName : c)),
          classAllowedSubjects: Object.fromEntries(
            Object.entries(u.classAllowedSubjects || {}).map(([c, subjects]) => [
              c === oldName ? newName : c,
              subjects,
            ]),
          ),
        }));

        const nextFees = { ...d.fees };
        if (nextFees[oldName]) {
          nextFees[newName] = nextFees[oldName];
          delete nextFees[oldName];
        }

        return {
          ...d,
          classes: nextClasses,
          students: nextStudents,
          assignments: nextAssignments,
          resources: nextResources,
          periods: nextPeriods,
          messages: nextMessages,
          users: nextUsers,
          fees: nextFees,
        };
      }, `Class renamed: ${oldName} to ${newName}`))
    )
      return;

    setEditTarget(null);
    setEditClassName('');
    setClassError('');
    notify(`Class renamed from "${oldName}" to "${newName}".`);
  }

  async function handleDeleteClass() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    const remaining = classList.filter((c) => c !== target);

    if (remaining.length === 0) {
      setClassError('The school must have at least one active class.');
      return;
    }

    const fallbackClass = reassignClass || remaining[0];

    if (
      !(await update((d) => {
        const currentClasses = d.classes || [];
        const nextClasses = currentClasses.filter((c) => c !== target);
        // Reassign students in this class to fallback class
        const nextStudents = d.students.map((s) =>
          s.classId === target ? { ...s, classId: fallbackClass } : s,
        );
        const nextAssignments = d.assignments.map((a) =>
          a.classId === target ? { ...a, classId: fallbackClass } : a,
        );
        const nextResources = d.resources.map((r) =>
          r.classId === target ? { ...r, classId: fallbackClass } : r,
        );
        const nextPeriods = d.periods.filter((p) => p.classId !== target);
        const nextMessages = d.messages.map((m) =>
          m.classId === target ? { ...m, classId: fallbackClass } : m,
        );
        const nextUsers = d.users.map((u) => ({
          ...u,
          classes: u.classes.filter((c) => c !== target),
        }));

        const nextFees = { ...d.fees };
        delete nextFees[target];

        return {
          ...d,
          classes: nextClasses,
          students: nextStudents,
          assignments: nextAssignments,
          resources: nextResources,
          periods: nextPeriods,
          messages: nextMessages,
          users: nextUsers,
          fees: nextFees,
        };
      }, `Class deleted: ${target}`))
    )
      return;

    setDeleteTarget(null);
    setReassignClass('');
    setClassError('');
    notify(`Class "${target}" has been deleted.`);
  }

  return (
    <>
      <PageHeader
        eyebrow="ACADEMICS & COMMUNITY"
        title="Classroom"
        description="Manage active classes, classrooms, streams, and school community announcements."
        actions={
          <div style={{ display: 'flex', gap: 8 }}>
            {isAdmin && tab === 'Classrooms & Streams' && (
              <Button
                onClick={() => {
                  setClassError('');
                  setNewClassName('');
                  setCreateClass(true);
                }}
              >
                <Plus size={17} />
                Create new class
              </Button>
            )}
            {role !== 'Student' && tab === 'Classroom updates' && (
              <Button onClick={() => setCreatePost(true)}>
                <Plus size={17} />
                Post an update
              </Button>
            )}
          </div>
        }
      />

      <div style={{ marginBottom: 20 }}>
        <Tabs items={['Classrooms & Streams', 'Classroom updates']} value={tab} onChange={setTab} />
      </div>

      {tab === 'Classrooms & Streams' ? (
        <>
          <div className="stats-grid three" style={{ marginBottom: 24 }}>
            <Stat
              label="Active Classrooms"
              value={classList.length}
              icon={<School />}
              tone="navy"
            />
            <Stat
              label="Enrolled Learners"
              value={
                data.students.filter((s) => s.status === 'Active' && classList.includes(s.classId))
                  .length
              }
              icon={<GraduationCap />}
              tone="green"
            />
            <Stat
              label="Teaching Staff"
              value={data.users.filter((u) => u.role === 'Teacher' && u.active).length}
              icon={<Users />}
              tone="blue"
            />
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(min(320px, 100%), 1fr))',
              gap: 20,
            }}
          >
            {classList.map((c) => {
              const studentsInClass = data.students.filter((s) => s.classId === c);
              const activeStudents = studentsInClass.filter((s) => s.status === 'Active').length;
              const girls = studentsInClass.filter((s) => s.gender === 'Female').length;
              const boys = studentsInClass.filter((s) => s.gender === 'Male').length;
              const teachersForClass = data.users.filter(
                (u) => u.role === 'Teacher' && u.classes.includes(c),
              );
              const assignmentsInClass = data.assignments.filter((a) => a.classId === c).length;
              const periodsInClass = data.periods.filter((p) => p.classId === c).length;
              const isJHS = c.toUpperCase().startsWith('JHS');

              return (
                <Card
                  key={c}
                  style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                    }}
                  >
                    <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                      <span className={`icon-tile ${isJHS ? 'navy' : 'blue'}`}>
                        <School size={22} />
                      </span>
                      <div>
                        <h3 style={{ fontSize: 16, margin: 0 }}>{c}</h3>
                        <small style={{ color: 'var(--muted)' }}>
                          {isJHS ? 'Junior High School Stream' : 'Primary Basic Stream'}
                        </small>
                      </div>
                    </div>
                    <Badge tone={isJHS ? 'amber' : 'blue'}>{isJHS ? 'JHS' : 'Basic'}</Badge>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: 12,
                      padding: '12px 14px',
                      background: 'var(--line)',
                      borderRadius: 8,
                    }}
                  >
                    <div>
                      <small style={{ color: 'var(--muted)', display: 'block' }}>Students</small>
                      <strong>{activeStudents} enrolled</strong>
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                        {girls} girls · {boys} boys
                      </div>
                    </div>
                    <div>
                      <small style={{ color: 'var(--muted)', display: 'block' }}>Coursework</small>
                      <strong>{assignmentsInClass} assignments</strong>
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                        {periodsInClass} periods / wk
                      </div>
                    </div>
                  </div>

                  <div>
                    <small style={{ color: 'var(--muted)', display: 'block', marginBottom: 4 }}>
                      Assigned Teachers
                    </small>
                    <div style={{ fontSize: 13, fontWeight: 500 }}>
                      {teachersForClass.length > 0
                        ? teachersForClass.map((t) => t.name).join(', ')
                        : 'No assigned teacher'}
                    </div>
                  </div>

                  {isAdmin && (
                    <div
                      style={{
                        display: 'flex',
                        gap: 8,
                        justifyContent: 'flex-end',
                        marginTop: 'auto',
                        paddingTop: 8,
                        borderTop: '1px solid var(--line)',
                      }}
                    >
                      <Button
                        variant="secondary"
                        onClick={() => {
                          setClassError('');
                          setEditTarget(c);
                          setEditClassName(c);
                        }}
                      >
                        <Pencil size={14} />
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        style={{ color: 'var(--red)' }}
                        onClick={() => {
                          setClassError('');
                          setDeleteTarget(c);
                          const others = classList.filter((x) => x !== c);
                          setReassignClass(others[0] || '');
                        }}
                      >
                        <Trash2 size={14} />
                        Delete
                      </Button>
                    </div>
                  )}
                  {(isAdmin || role === 'Teacher') && (
                    <Link className="btn btn-secondary" to={`/classes/${encodeURIComponent(c)}`}>
                      Open classroom
                    </Link>
                  )}
                </Card>
              );
            })}
          </div>
        </>
      ) : (
        <div className="community-layout">
          <div className="feed">
            {messages.map((m) => (
              <Card key={m.id} className="post">
                <div className="post-meta">
                  <Person
                    name={m.author}
                    sub={new Date(m.date).toLocaleDateString('en-GB', {
                      day: 'numeric',
                      month: 'long',
                    })}
                  />
                  <Badge tone="blue">{m.classId}</Badge>
                </div>
                <h2>{m.title}</h2>
                <p>{m.body}</p>
              </Card>
            ))}
            {!messages.length && (
              <Empty title="Your classroom is quiet" text="School updates will appear here." />
            )}
          </div>
          <Card className="community-side">
            <MessageSquare size={32} />
            <h2>A little connection goes a long way.</h2>
            <p>
              Check in here for class announcements, upcoming activities, and notes from your
              teachers.
            </p>
            <div className="notice">Direct messaging will be connected in a later phase.</div>
          </Card>
        </div>
      )}

      {/* Create Class Modal */}
      {createClass && (
        <Modal title="Create a new class" onClose={() => setCreateClass(false)}>
          <form onSubmit={handleCreateClass}>
            <p style={{ marginBottom: 16, color: 'var(--muted)', fontSize: 13 }}>
              Enter the name of the new class or stream (e.g. <em>Basic 5 - Diamond</em>,{' '}
              <em>JHS 1 - Beta</em>, <em>Nursery 2</em>).
            </p>
            <Field label="Class name">
              <input
                required
                value={newClassName}
                placeholder="e.g. Basic 5 - Emerald"
                onChange={(e) => {
                  setNewClassName(e.target.value);
                  setClassError('');
                }}
              />
            </Field>
            {classError && (
              <p className="error" role="alert" style={{ marginTop: 10 }}>
                {classError}
              </p>
            )}
            <div className="modal-actions" style={{ marginTop: 20 }}>
              <Button type="button" variant="secondary" onClick={() => setCreateClass(false)}>
                Cancel
              </Button>
              <Button type="submit">Create class</Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Edit Class Modal */}
      {editTarget && (
        <Modal title={`Edit Class: ${editTarget}`} onClose={() => setEditTarget(null)}>
          <form onSubmit={handleEditClass}>
            <p style={{ marginBottom: 16, color: 'var(--muted)', fontSize: 13 }}>
              Renaming this class will automatically update all enrolled students, assignments,
              timetable periods, fee structures, and teacher assignments.
            </p>
            <Field label="Class name">
              <input
                required
                value={editClassName}
                onChange={(e) => {
                  setEditClassName(e.target.value);
                  setClassError('');
                }}
              />
            </Field>
            {classError && (
              <p className="error" role="alert" style={{ marginTop: 10 }}>
                {classError}
              </p>
            )}
            <div className="modal-actions" style={{ marginTop: 20 }}>
              <Button type="button" variant="secondary" onClick={() => setEditTarget(null)}>
                Cancel
              </Button>
              <Button type="submit">Save changes</Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Delete Class Modal */}
      {deleteTarget && (
        <Modal title={`Delete Class: ${deleteTarget}`} onClose={() => setDeleteTarget(null)}>
          <div>
            {(() => {
              const studentsCount = data.students.filter((s) => s.classId === deleteTarget).length;
              const otherClasses = classList.filter((c) => c !== deleteTarget);

              return (
                <>
                  <div
                    style={{
                      padding: '14px 16px',
                      background: 'rgba(195, 84, 85, 0.08)',
                      borderRadius: 8,
                      border: '1px solid rgba(195, 84, 85, 0.25)',
                      marginBottom: 16,
                    }}
                  >
                    <strong>Are you sure you want to delete {deleteTarget}?</strong>
                    <p style={{ fontSize: 13, marginTop: 4 }}>
                      There are currently <strong>{studentsCount} students</strong> enrolled in this
                      class.
                    </p>
                  </div>

                  {otherClasses.length > 0 ? (
                    studentsCount > 0 && (
                      <Field label="Reassign enrolled students to:">
                        <select
                          value={reassignClass || otherClasses[0]}
                          onChange={(e) => setReassignClass(e.target.value)}
                        >
                          {otherClasses.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </Field>
                    )
                  ) : (
                    <p className="error">You cannot delete the only class in the school system.</p>
                  )}

                  {classError && (
                    <p className="error" role="alert" style={{ marginTop: 10 }}>
                      {classError}
                    </p>
                  )}

                  <div className="modal-actions" style={{ marginTop: 20 }}>
                    <Button type="button" variant="secondary" onClick={() => setDeleteTarget(null)}>
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      disabled={otherClasses.length === 0}
                      onClick={handleDeleteClass}
                    >
                      Delete class
                    </Button>
                  </div>
                </>
              );
            })()}
          </div>
        </Modal>
      )}

      {/* Post Update Modal */}
      {createPost && (
        <Modal title="Share a classroom update" onClose={() => setCreatePost(false)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              if (
                !(await update(
                  (d) => ({
                    ...d,
                    messages: [
                      {
                        id: uid(),
                        author: me,
                        title: String(f.get('title')),
                        body: String(f.get('body')),
                        classId: String(f.get('class')),
                        date: new Date().toISOString(),
                      },
                      ...d.messages,
                    ],
                  }),
                  'Classroom update posted',
                ))
              )
                return;
              setCreatePost(false);
              notify('Update shared with your classroom.');
            }}
          >
            <Field label="Audience">
              <select name="class">
                {(role === 'Administrator'
                  ? ['All classes', ...allowedClasses]
                  : allowedClasses
                ).map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label="Title">
              <input name="title" required />
            </Field>
            <Field label="Message">
              <textarea name="body" required rows={5} />
            </Field>
            <div className="modal-actions">
              <Button type="button" variant="secondary" onClick={() => setCreatePost(false)}>
                Cancel
              </Button>
              <Button type="submit">Post update</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
