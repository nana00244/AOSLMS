import { campusId, defaultCrest, primarySlug, schoolSlug, schoolUrl } from '../currentSchool';
import '../interventions/coordination.css';
import { RecoverPendingEntries } from '../components/RecoverPendingEntries';
import { MfaSecurity } from '../components/MfaSecurity';
import { AcademicYearClose } from '../components/AcademicYearClose';
import { SchoolMaintenance } from '../components/SchoolMaintenance';
import { equalJson } from '../workspaceDelta';
import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Save,
  Download,
  Upload,
  ShieldCheck,
  School,
  CalendarDays,
  Plus,
  Pencil,
  Search,
  Trash2,
  Sun,
  Moon,
} from 'lucide-react';
import { useStore, backup, csv } from '../store';
import { readWorkspaceBackup } from '../workspaceBackup';
import { uid, classSubjects, courseworkSubjectId, type State, type User, type Role } from '../data';
import {
  PageHeader,
  Button,
  Card,
  CardTitle,
  Field,
  Tabs,
  Modal,
  Badge,
  SearchBox,
  Person,
  Empty,
} from '../components/ui';
import { adminService } from '../services/adminService';
import { authStorageKey, isSupabaseConfigured } from '../supabase';
import { invokeBackend } from '../backend';
import { normalizeUsername, usernameAuthEmail, normalizeTeachingAccess } from '../accountRules';
export function SettingsPage() {
  const [securityOpen, setSecurityOpen] = useState(false);
  const { data, update, notify, theme, setTheme, pendingCount, connected } = useStore();
  const [checkingBackup, setCheckingBackup] = useState(false);
  const [settings, setSettings] = useState(data.settings),
    [restore, setRestore] = useState<Awaited<ReturnType<typeof readWorkspaceBackup>> | null>(null),
    [confirm, setConfirm] = useState(''),
    [error, setError] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  async function readRestore(f?: File) {
    if (!f) return;
    setCheckingBackup(true);
    setRestore(null);
    try {
      setRestore(await readWorkspaceBackup(f, authStorageKey, data));
      setConfirm('');
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to restore this file.');
    } finally {
      setCheckingBackup(false);
    }
  }
  return (
    <>
      <Card>
        <CardTitle title="Account security" />
        <p>Protect your administrator account and keep a backup authenticator.</p>
        <Button variant="secondary" onClick={() => setSecurityOpen(!securityOpen)}>
          {securityOpen ? 'Close authenticator settings' : 'Manage authenticators'}
        </Button>
        {securityOpen && <MfaSecurity />}
      </Card>
      <PageHeader
        eyebrow="MAKE IT YOUR SCHOOL"
        title="System settings"
        description="Your school’s identity, academic cycle, and workspace care."
        actions={
          <Button form="settings-form" type="submit" disabled={savingSettings}>
            <Save size={16} />
            {savingSettings ? 'Saving…' : 'Save all changes'}
          </Button>
        }
      />
      <div className="settings-grid">
        <form
          id="settings-form"
          className="settings-column"
          onSubmit={async (e) => {
            e.preventDefault();
            setSavingSettings(true);
            try {
              const saved = await update(
                (d) => ({ ...d, settings }),
                'Institution settings updated',
              );
              if (saved) notify('School settings and logo saved.');
            } finally {
              setSavingSettings(false);
            }
          }}
        >
          <Card>
            <CardTitle
              title="Institution profile"
              description="The details that appear on reports and receipts."
            />
            <div className="crest-upload">
              <img src={settings.crest || defaultCrest} alt="School crest" />
              <Field
                label="Upload school crest"
                hint="PNG or JPEG, up to 500 KB. Choose Save all changes to publish this logo across the system."
              >
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    if (f.size > 500000) {
                      notify('Choose an image under 500 KB.');
                      return;
                    }
                    const r = new FileReader();
                    r.onload = () => {
                      const crest = String(r.result);
                      setSettings((current) => ({ ...current, crest }));
                      e.target.value = '';
                      notify('School logo selected. Choose Save all changes to publish it.');
                    };
                    r.onerror = () => notify('The school logo could not be read.');
                    r.readAsDataURL(f);
                  }}
                />
              </Field>
            </div>
            {(['name', 'motto', 'address', 'phone', 'email'] as const).map((k) => (
              <Field
                label={
                  {
                    name: 'School name',
                    motto: 'School motto',
                    address: 'Address',
                    phone: 'Contact phone',
                    email: 'School email',
                  }[k]
                }
                key={k}
              >
                <input
                  required
                  type={k === 'email' ? 'email' : 'text'}
                  value={settings[k]}
                  onChange={(e) => setSettings({ ...settings, [k]: e.target.value })}
                />
              </Field>
            ))}
          </Card>
          <Card>
            <CardTitle
              title="Academic cycle"
              description="Keep the whole school on the same page."
            />
            <Field
              label="Academic year"
              hint={
                data.settings.year.trim()
                  ? 'Use Close academic year to start a new year.'
                  : 'Enter the initial academic year, for example 2026/2027.'
              }
            >
              <input
                required
                readOnly={!!data.settings.year.trim()}
                value={settings.year}
                onChange={(e) => setSettings({ ...settings, year: e.target.value })}
              />
            </Field>
            <Field label="Active term">
              <div className="term-selector">
                {[1, 2, 3].map((t) => (
                  <button
                    type="button"
                    aria-pressed={settings.term === t}
                    className={settings.term === t ? 'active' : ''}
                    key={t}
                    onClick={() =>
                      setSettings({
                        ...settings,
                        term: t,
                        termStartedOn:
                          t === data.settings.term ? data.settings.termStartedOn : undefined,
                      })
                    }
                  >
                    Term {t}
                  </button>
                ))}
              </div>
            </Field>
            <div className="form-grid">
              <Field label="Vacation date">
                <input
                  required
                  type="date"
                  value={settings.vacation}
                  onChange={(e) => setSettings({ ...settings, vacation: e.target.value })}
                />
              </Field>
              <Field label="Current term start for baseline checks">
                <input
                  type="date"
                  value={settings.termStartedOn ?? ''}
                  onChange={(e) =>
                    setSettings({ ...settings, termStartedOn: e.target.value || undefined })
                  }
                />
              </Field>
              <Field label="Next term reopening">
                <input
                  required
                  type="date"
                  value={settings.reopening}
                  onChange={(e) => setSettings({ ...settings, reopening: e.target.value })}
                />
              </Field>
            </div>
            <Field
              label="Holidays and school closures"
              hint="Exclude these dates from suggested intervention and assessment dates."
            >
              <div className="coord-row">
                <input
                  type="date"
                  aria-label="Add school closure"
                  onChange={(e) => {
                    const day = e.target.value;
                    e.target.value = '';
                    if (day)
                      setSettings({
                        ...settings,
                        schoolClosures: Array.from(
                          new Set([...(settings.schoolClosures ?? []), day]),
                        ).sort(),
                      });
                  }}
                />
                {settings.schoolClosures?.map((day) => (
                  <Button
                    type="button"
                    key={day}
                    variant="secondary"
                    onClick={() =>
                      setSettings({
                        ...settings,
                        schoolClosures: settings.schoolClosures?.filter((d) => d !== day),
                      })
                    }
                  >
                    {day} ×
                  </Button>
                ))}
              </div>
            </Field>
            <div className="notice">
              <CalendarDays size={18} />
              Saving a new term updates gradebooks, report cards, and fee balances throughout this
              workspace.
            </div>
          </Card>
        </form>
        <div className="settings-column">
          <AcademicYearClose unsaved={!equalJson(settings, data.settings)} />
          <Card>
            <CardTitle
              title="Appearance & Theme"
              description="Customize your workspace display according to your preference."
            />
            <div className="theme-switcher-grid">
              <button
                type="button"
                className={`theme-option-btn ${theme === 'light' ? 'active' : ''}`}
                onClick={() => setTheme('light')}
              >
                <Sun size={20} />
                <div>
                  <strong>Light mode</strong>
                  <small>Clean, high-clarity daylight theme</small>
                </div>
              </button>
              <button
                type="button"
                className={`theme-option-btn ${theme === 'dark' ? 'active' : ''}`}
                onClick={() => setTheme('dark')}
              >
                <Moon size={20} />
                <div>
                  <strong>Dark mode</strong>
                  <small>Comfortable, low-glare nighttime theme</small>
                </div>
              </button>
            </div>
          </Card>
          <Card>
            <CardTitle
              title="Workspace backup & restore"
              description="Export this device’s current school records, including unsynced edits."
            />
            <div className="backup-panel">
              <span className="icon-tile blue">
                <ShieldCheck size={27} />
              </span>
              <h3>Workspace records only</h3>
              <p>Keep this unencrypted JSON private. Its SHA-256 checksum detects file damage.</p>
              <Button
                variant="secondary"
                onClick={() =>
                  backup(data)
                    .then(() => notify('Backup downloaded.'))
                    .catch(() => notify('Backup could not be generated.'))
                }
              >
                <Download size={16} />
                Download backup
              </Button>
            </div>
            <RecoverPendingEntries />
            <h3>Restore a saved workspace</h3>
            <p className="muted">
              {checkingBackup
                ? 'Checking your backup…'
                : !connected || pendingCount
                  ? 'Reconnect and finish syncing all pending changes before restoring.'
                  : 'Choose a trusted backup from this academic year to preview changes. Maximum 64 MiB.'}
            </p>
            <Field label="Upload restore file">
              <input
                type="file"
                accept=".json"
                disabled={checkingBackup || !connected || pendingCount > 0}
                onChange={(e) => {
                  readRestore(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </Field>
            {error && (
              <div className="error" role="alert">
                {error}
              </div>
            )}
            <div className="notice">
              <ShieldCheck size={18} />
              This file excludes Learning Hub records, archived years, attachment contents and login
              credentials. Ask your operator for an encrypted school backup and a separate account
              backup.
            </div>
          </Card>
          <SchoolMaintenance unsaved={savingSettings || !equalJson(settings, data.settings)} />
        </div>
      </div>
      {restore && (
        <Modal
          title="Restore school records"
          onClose={() => {
            setRestore(null);
            setConfirm('');
          }}
        >
          <p>
            {restore.replacement.settings.name} · {restore.replacement.settings.year} ·{' '}
            {restore.replacement.students.length} learners · {restore.replacement.payments.length}{' '}
            payments. This will queue {restore.count} changes including {restore.removals} removals.
            Accounts and existing audit logs are retained.
          </p>
          {restore.legacy && (
            <p>This older backup lacks a project identifier. Verify its origin.</p>
          )}
          {(!connected || pendingCount > 0) && (
            <p>Reconnect and finish syncing before restoring.</p>
          )}
          <Field label="Type RESTORE SYSTEM to confirm">
            <input value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </Field>
          <div className="modal-actions">
            <Button
              variant="secondary"
              onClick={() => {
                setRestore(null);
                setConfirm('');
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={confirm !== 'RESTORE SYSTEM' || !connected || pendingCount > 0}
              onClick={async () => {
                const { replacement } = restore;
                if (
                  !(await update((current) => {
                    if (
                      current !== restore.previous &&
                      JSON.stringify(current) !== JSON.stringify(restore.previous)
                    )
                      throw Error(
                        'Records changed. Close the preview and select the backup again.',
                      );
                    return replacement;
                  }, 'School backup restored'))
                )
                  return;
                setSettings(replacement.settings);
                setRestore(null);
                setConfirm('');
                notify(
                  restore.count
                    ? 'Restore saved on this device. Check sync before closing.'
                    : 'School records restored. No changes were needed.',
                );
              }}
            >
              Confirm restore
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
export function UsersPage() {
  const { data, user: adminUser, update, notify, refresh } = useStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const [savingAccount, setSavingAccount] = useState(false);
  const [q, setQ] = useState(''),
    [edit, setEdit] = useState<User | null>(null),
    [remove, setRemove] = useState<User | null>(null);
  useEffect(() => {
    const studentId = searchParams.get('student');
    if (!studentId) return;
    const student = data.students.find((s) => s.id === studentId);
    if (!student) return;
    setEdit(
      data.users.find((u) => u.studentId === studentId) || {
        id: '',
        name: student.name,
        email: '',
        role: 'Student',
        active: true,
        classes: [],
        studentId,
      },
    );
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams, data.students, data.users]);
  const setClassSubjectAccess = (
    user: User,
    classId: string,
    subject: string,
    checked: boolean,
  ) => {
    const current = user.classAllowedSubjects || {};
    const currentSubjects = current[classId] || [];
    const nextSubjects = checked
      ? [...new Set([...currentSubjects, subject])]
      : currentSubjects.filter((item) => item !== subject);
    setEdit({
      ...user,
      classAllowedSubjects: { ...current, [classId]: nextSubjects },
    });
  };
  const shareSlug = campusId ? schoolSlug : primarySlug;
  const users = data.users.filter((u) =>
    (u.name + (u.username || u.email) + u.role).toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <>
      <PageHeader
        eyebrow={campusId ? data.settings.name : 'YOUR SCHOOL TEAM'}
        title="Users & access"
        description="Manage staff and student logins, passwords, roles, and teaching assignments."
        actions={
          <Button
            onClick={() =>
              setEdit({ id: '', name: '', email: '', role: 'Teacher', active: true, classes: [] })
            }
          >
            <Plus size={16} />
            Add user
          </Button>
        }
      />
      <div className="notice">
        {campusId || (primarySlug && isSupabaseConfigured) ? (
          <div>
            <strong>{data.settings.name}</strong>
            <p>
              {campusId
                ? 'These usernames work only at this school.'
                : 'Usernames do not need an email address or @ symbol. Existing email accounts can still sign in.'}
            </p>
            {shareSlug ? (
              <div style={{ overflowWrap: 'anywhere' }}>
                Website ·{' '}
                <a href={schoolUrl(shareSlug, '/school')}>{schoolUrl(shareSlug, '/school')}</a>
                <br />
                Sign in · <a href={schoolUrl(shareSlug)}>{schoolUrl(shareSlug)}</a>
              </div>
            ) : (
              <p>Reconnect and reload to see the school’s links.</p>
            )}
          </div>
        ) : isSupabaseConfigured ? (
          'Create a username and password for each user. Usernames do not need an email address or @ symbol. Existing email accounts can still sign in.'
        ) : (
          'User records are for the frontend preview. Configure Supabase to create real login accounts.'
        )}
      </div>
      <Card>
        <div className="filter-bar">
          <SearchBox value={q} onChange={setQ} placeholder="Search people, roles, or username..." />
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Team member</th>
                <th>Role</th>
                <th>Assigned classes</th>
                <th>Teaching scope</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <Person name={u.name} sub={u.username || u.email} />
                  </td>
                  <td>{u.role}</td>
                  <td>{u.classes.join(', ') || '—'}</td>
                  <td>
                    {u.role === 'Teacher'
                      ? u.classes
                          .map((classId) => {
                            const whitelist = u.classAllowedSubjects?.[classId];
                            const scope =
                              whitelist === undefined
                                ? 'Class teacher · all subjects'
                                : classSubjects(classId)
                                    .filter(
                                      (subject) =>
                                        whitelist.includes(subject) ||
                                        whitelist.includes(courseworkSubjectId(subject)),
                                    )
                                    .join(', ') || 'No subjects selected';
                            return `${classId}: ${scope}`;
                          })
                          .join(' · ') || 'No class assigned'
                      : '—'}
                  </td>
                  <td>
                    <Badge tone={u.active ? 'green' : 'amber'}>
                      {u.active ? 'Active' : 'Inactive'}
                    </Badge>
                  </td>
                  <td>
                    <div className="row-actions">
                      <button
                        className="icon-btn"
                        aria-label={`Edit ${u.name}`}
                        onClick={() => setEdit(u)}
                      >
                        <Pencil size={16} />
                      </button>
                      {u.id !== (isSupabaseConfigured ? adminUser?.id : 'u1') && (
                        <button
                          className="icon-btn"
                          aria-label={`Remove ${u.name}`}
                          onClick={() => setRemove(u)}
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!users.length && <Empty title="No people found" />}
      </Card>
      {edit && (
        <Modal
          title={
            edit.role === 'Student'
              ? 'Student login credentials'
              : edit.id
                ? 'Edit user profile'
                : 'Add a team member'
          }
          onClose={() => setEdit(null)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              let username: string | undefined;
              let teaching: { classes: string[]; classAllowedSubjects: Record<string, string[]> };
              try {
                username = edit.username?.trim() ? normalizeUsername(edit.username) : undefined;
                if ((!edit.id || campusId) && !username)
                  throw new Error('Choose a username for the new account.');
                if (edit.role === 'Student') {
                  if (!data.students.some((s) => s.id === edit.studentId))
                    throw new Error('Choose a student record for this login.');
                  if (data.users.some((u) => u.studentId === edit.studentId && u.id !== edit.id))
                    throw new Error(
                      'This student already has a login. Edit the existing account to reset its password.',
                    );
                }
                teaching =
                  edit.role === 'Teacher'
                    ? normalizeTeachingAccess(
                        edit.classes,
                        edit.classAllowedSubjects || {},
                        data.classes,
                      )
                    : { classes: [], classAllowedSubjects: {} };
              } catch (error) {
                notify(error instanceof Error ? error.message : 'Check account details.');
                return;
              }
              if (isSupabaseConfigured) {
                const form = e.currentTarget;
                const formData = new FormData(form);
                const password = String(formData.get('temporaryPassword') || '');
                if ((!edit.id || password) && password.length < 12) {
                  notify('Temporary password must contain at least 12 characters.');
                  return;
                }
                if (savingAccount) return;
                setSavingAccount(true);
                void invokeBackend(
                  'admin-create-user',
                  {
                    action: edit.id ? 'update' : 'create',
                    id: edit.id || undefined,
                    email: username ? undefined : edit.email,
                    username,
                    fullName: edit.name,
                    role: edit.role,
                    password: password || undefined,
                    active: edit.active,
                    studentId: edit.studentId,
                    classes: teaching.classes,
                    classAllowedSubjects: teaching.classAllowedSubjects,
                  },
                  adminUser?.id,
                )
                  .then(async () => {
                    await refresh();
                    notify('Login account saved. Share any new password securely.');
                    setEdit(null);
                  })
                  .catch((error: unknown) =>
                    notify(
                      error instanceof Error ? error.message : 'Could not create login account.',
                    ),
                  )
                  .finally(() => setSavingAccount(false));
                return;
              }
              if (
                data.users.some(
                  (u) =>
                    (username
                      ? u.username === username
                      : u.email.toLowerCase() === edit.email.toLowerCase()) && u.id !== edit.id,
                )
              ) {
                notify('This login already belongs to another user.');
                return;
              }
              const user = {
                ...edit,
                ...teaching,
                username,
                email: username ? usernameAuthEmail(username) : edit.email,
                id: edit.id || uid(),
              };
              if (
                !(await update(
                  (d) => {
                    let next: State = {
                      ...d,
                      users: [...d.users.filter((existing) => existing.id !== user.id), user],
                    };
                    next = adminService.syncTeacherAssignments(next, user, adminUser?.id || 'u1');
                    return next;
                  },
                  `${user.role === 'Teacher' ? 'Teacher assignment/profile' : 'User profile'} saved: ${user.name}`,
                ))
              )
                return;
              setEdit(null);
              notify('User profile saved.');
            }}
          >
            <Field label="Full name">
              <input
                required
                value={edit.name}
                onChange={(e) => setEdit({ ...edit, name: e.target.value })}
              />
            </Field>
            <Field
              label="Username"
              hint={
                campusId
                  ? 'Use 3–32 letters, numbers, dots, underscores or hyphens. Start with a letter or number.'
                  : '3–32 letters, numbers, dots, underscores or hyphens. No @ symbol. Existing email accounts may leave this blank to keep email login.'
              }
            >
              <input
                type="text"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                required={
                  !!campusId || !edit.id || !!data.users.find((u) => u.id === edit.id)?.username
                }
                minLength={3}
                maxLength={32}
                pattern="[a-zA-Z0-9][a-zA-Z0-9._\-]{2,31}"
                value={edit.username || ''}
                onChange={(e) => setEdit({ ...edit, username: e.target.value.toLowerCase() })}
              />
            </Field>
            {!campusId && edit.id && !edit.username && (
              <Field label="Email address (existing login)">
                <input
                  required
                  type="email"
                  value={edit.email}
                  onChange={(e) => setEdit({ ...edit, email: e.target.value })}
                />
              </Field>
            )}
            {isSupabaseConfigured && (
              <Field
                label={
                  edit.id
                    ? 'New password (leave blank to keep current)'
                    : 'Temporary password (minimum 12 characters)'
                }
              >
                <input
                  required={!edit.id}
                  type="password"
                  name="temporaryPassword"
                  minLength={12}
                  autoComplete="new-password"
                />
              </Field>
            )}
            <div className="form-grid">
              <Field label="Role">
                <select
                  disabled={edit.id === (isSupabaseConfigured ? adminUser?.id : 'u1')}
                  value={edit.role}
                  onChange={(e) => setEdit({ ...edit, role: e.target.value as Role })}
                >
                  {['Administrator', 'Teacher', 'Student', 'Accountant'].map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
              </Field>
              <Field label="Status">
                <select
                  disabled={edit.id === (isSupabaseConfigured ? adminUser?.id : 'u1')}
                  value={edit.active ? 'Active' : 'Inactive'}
                  onChange={(e) => setEdit({ ...edit, active: e.target.value === 'Active' })}
                >
                  <option>Active</option>
                  <option>Inactive</option>
                </select>
              </Field>
            </div>
            {edit.role === 'Student' && (
              <Field label="Linked student record">
                <select
                  required={isSupabaseConfigured}
                  value={edit.studentId || ''}
                  onChange={(e) =>
                    setEdit({
                      ...edit,
                      studentId: e.target.value || undefined,
                      name: data.students.find((s) => s.id === e.target.value)?.name || edit.name,
                    })
                  }
                >
                  <option value="">Choose a student</option>
                  {data.students
                    .filter(
                      (student) =>
                        !data.users.some((u) => u.studentId === student.id && u.id !== edit.id),
                    )
                    .map((student) => (
                      <option key={student.id} value={student.id}>
                        {student.name} · {student.classId}
                      </option>
                    ))}
                </select>
              </Field>
            )}
            {edit.role === 'Teacher' && (
              <fieldset className="class-checkboxes">
                <legend>Assigned classes</legend>
                {(data.classes || []).map((c) => (
                  <label key={c}>
                    <input
                      type="checkbox"
                      checked={edit.classes.includes(c)}
                      onChange={(e) => {
                        const restrictions = { ...(edit.classAllowedSubjects || {}) };
                        delete restrictions[c];
                        setEdit({
                          ...edit,
                          classAllowedSubjects: restrictions,
                          classes: e.target.checked
                            ? [...edit.classes, c]
                            : edit.classes.filter((x) => x !== c),
                        });
                      }}
                    />
                    {c}
                  </label>
                ))}
              </fieldset>
            )}
            {edit.role === 'Teacher' && (
              <fieldset className="class-checkboxes">
                <legend>Subject access by class</legend>
                <p className="muted">
                  Choose the subjects each teacher manages for coursework in each class. Both class
                  and subject teachers can view and edit all subjects on current report cards for
                  their assigned classes.
                </p>
                {edit.classes.map((classId) => {
                  const restricted = edit.classAllowedSubjects?.[classId] !== undefined;
                  return (
                    <div key={classId} className="teacher-subject-access">
                      <Field label={`${classId} teaching role`}>
                        <select
                          value={restricted ? 'selected' : 'all'}
                          onChange={(event) => {
                            const next = { ...(edit.classAllowedSubjects || {}) };
                            if (event.target.value === 'selected') next[classId] = [];
                            else delete next[classId];
                            setEdit({ ...edit, classAllowedSubjects: next });
                          }}
                        >
                          <option value="all">All subjects (class teacher)</option>
                          <option value="selected">Selected subjects (subject teacher)</option>
                        </select>
                      </Field>
                      {restricted && (
                        <div className="class-checkboxes teacher-subject-options">
                          {[...classSubjects(classId), 'Career Technology', 'French', 'Arabic'].map(
                            (subject) => {
                              const subjectId = courseworkSubjectId(subject);
                              const allowed = edit.classAllowedSubjects?.[classId] || [];
                              return (
                                <label key={subjectId}>
                                  <input
                                    type="checkbox"
                                    checked={
                                      allowed.includes(subjectId) || allowed.includes(subject)
                                    }
                                    onChange={(event) =>
                                      setClassSubjectAccess(
                                        edit,
                                        classId,
                                        subjectId,
                                        event.target.checked,
                                      )
                                    }
                                  />
                                  {subject}
                                </label>
                              );
                            },
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </fieldset>
            )}
            <div className="modal-actions">
              <Button type="submit" disabled={savingAccount}>
                {isSupabaseConfigured && !edit.id ? 'Create login account' : 'Save user profile'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
      {remove && (
        <Modal title="Remove user profile?" onClose={() => setRemove(null)}>
          <p>
            {isSupabaseConfigured
              ? `Deactivate ${remove.name}'s login and database access? Their historical records will be retained.`
              : `Remove ${remove.name} from the school team directory?`}
          </p>
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setRemove(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={savingAccount}
              onClick={async () => {
                if (isSupabaseConfigured) {
                  setSavingAccount(true);
                  void invokeBackend(
                    'admin-create-user',
                    { action: 'deactivate', id: remove.id },
                    adminUser?.id,
                  )
                    .then(async () => {
                      await refresh();
                      setRemove(null);
                      notify('Account deactivated.');
                    })
                    .catch((error: Error) => notify(error.message))
                    .finally(() => setSavingAccount(false));
                  return;
                }
                if (
                  !(await update(
                    (d) => ({ ...d, users: d.users.filter((u) => u.id !== remove.id) }),
                    'User profile removed',
                  ))
                )
                  return;
                setRemove(null);
                notify('User profile removed.');
              }}
            >
              Remove profile
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
export function Audit() {
  const { data } = useStore();
  const [q, setQ] = useState('');
  const logs = data.logs.filter((l) =>
    (l.action + l.actor + l.type).toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <>
      <PageHeader
        eyebrow="A CLEARER PICTURE"
        title="Activity log"
        description="A chronological record of changes in the school workspace."
        actions={
          <Button
            variant="secondary"
            onClick={() =>
              csv('activity-log.csv', [
                ['Time', 'User', 'Action', 'Type'],
                ...logs.map((l) => [l.date, l.actor, l.action, l.type]),
              ])
            }
          >
            <Download size={16} />
            Export log
          </Button>
        }
      />
      <Card>
        <div className="filter-bar">
          <SearchBox value={q} onChange={setQ} placeholder="Search activities or people..." />
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Activity</th>
                <th>User</th>
                <th>Time</th>
                <th>Type</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td>
                    <strong>{l.action}</strong>
                  </td>
                  <td>{l.actor}</td>
                  <td>{new Date(l.date).toLocaleString()}</td>
                  <td>
                    <Badge tone="blue">{l.type}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!logs.length && <Empty title="No matching activity" />}
      </Card>
      <p className="muted">
        {isSupabaseConfigured
          ? 'These events are recorded by the backend with the authenticated actor and server timestamp.'
          : 'School activity is recorded in the database.'}
      </p>
    </>
  );
}
