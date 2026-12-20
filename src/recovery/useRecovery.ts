import { useEffect, useState } from 'react';
import { isAccessDenied, isMfaRequired } from '../backend';
import { canTeach } from '../backendAccess';
import type { Student, User } from '../data';
import { loadHub } from '../learningHub/api';
import { forgetCachedHub } from '../learningHub/offlineHub';
import { listPlans, type PlanRecord } from '../studyApi';
import { skillLabels } from './outcomes';
import {
  localRecovery,
  saveDownload,
  syncRecovery,
  enqueueRecovery,
  project,
  type Local,
  type Change,
} from './offline';

export function useRecovery(user: User, students: Student[], year: string) {
  const [state, setState] = useState<Local>();
  const [message, setMessage] = useState('');
  const [offline, setOffline] = useState(!navigator.onLine);
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion((v) => v + 1);
  const scope = JSON.stringify([user.id, user.role, user.classes, user.classAllowedSubjects, year]);
  const { id, role } = user;
  useEffect(() => {
    let cancelled = false;
    const owner = { id, role };
    const show = (data: Local) => {
      if (!cancelled) setState(data);
    };
    const fail = () => {
      if (!cancelled)
        setMessage('Device storage unavailable. Allow site storage and refresh before saving.');
    };
    const read = () => localRecovery(owner).then(show, fail);
    const disconnect = () => setOffline(true);
    async function prepare() {
      const old = await localRecovery(owner);
      if (cancelled) return;
      if (!navigator.onLine) {
        show(old);
        disconnect();
        return;
      }
      setMessage('');
      try {
        await syncRecovery(owner);
        const prev = await localRecovery(owner);
        const [plans, hub] = await Promise.all([listPlans(id), loadHub(undefined, false, id)]);
        if (cancelled) return;
        if (hub.offline) throw Error('No connection');
        const fresh = await saveDownload(
          owner,
          {
            scope,
            plans,
            attempts: hub.attempts,
            assignments: hub.assignments,
            asOf: new Date().toISOString(),
          },
          prev.copy?.revision,
        );
        if (!cancelled) {
          show(fresh);
          setOffline(false);
        }
      } catch (e) {
        if (cancelled) return;
        if (isAccessDenied(e) || isMfaRequired(e)) {
          await forgetCachedHub(id);
          show({ queue: [] });
          setMessage(
            'Verify your account and refresh to reopen recovery. Unsent work is retained.',
          );
        } else {
          await read();
          disconnect();
        }
      }
    }
    window.addEventListener('aos-recovery-changed', read);
    window.addEventListener('aos-recovery-conflict', refresh);
    window.addEventListener('online', refresh);
    window.addEventListener('offline', disconnect);
    window.addEventListener('focus', read);
    void prepare().catch(fail);
    return () => {
      cancelled = true;
      window.removeEventListener('aos-recovery-changed', read);
      window.removeEventListener('aos-recovery-conflict', refresh);
      window.removeEventListener('online', refresh);
      window.removeEventListener('offline', disconnect);
      window.removeEventListener('focus', read);
    };
  }, [id, role, scope, version]);
  const copy = state?.copy?.scope === scope ? state.copy : undefined;
  const active = new Map(
    students.filter((s) => s.status === 'Active').map((s) => [s.id, s.classId]),
  );
  const ok = (studentId: string, classId: string, subject: string) =>
    active.get(studentId) === classId &&
    (role === 'Administrator' || canTeach(user, classId, subject));
  const queue = copy
    ? state!.queue.filter((c) =>
        c.plan
          ? ok(c.plan.studentId, c.plan.classId, c.plan.subject)
          : c.practice.studentIds.every((s) =>
              ok(s, c.practice.classId, skillLabels.get(c.practice.lessonId)?.subject ?? ''),
            ),
      )
    : [];
  const hub = copy ? project({ copy, queue }) : undefined;
  const plans = hub?.plans ?? [];
  async function save(changes: Change[]) {
    setState(await enqueueRecovery(user, scope, changes, plans));
  }
  async function persist(records: PlanRecord[], reason?: string) {
    await save(
      records.map((plan) => {
        const original = plans.find((p) => p.id === plan.id);
        if (original?.document.baseline)
          plan = { ...plan, document: { ...plan.document, baseline: original.document.baseline } };
        return { op: crypto.randomUUID(), plan, reason };
      }),
    );
  }
  async function assign(classId: string, studentIds: string[], lessonId: string, dueDate: string) {
    const op = crypto.randomUUID();
    await save([
      {
        op,
        practice: {
          classId,
          studentIds,
          lessonId,
          dueDate,
          id: op,
          createdBy: id,
          createdAt: new Date().toISOString(),
        },
      },
    ]);
  }
  return {
    refresh,
    copy,
    restricted: (state?.queue.length ?? 0) - queue.length,
    queue,
    offline,
    message,
    loading: !state && !message,
    hub,
    plans,
    persist,
    assign,
  };
}
