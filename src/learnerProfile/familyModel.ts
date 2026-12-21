import { z } from 'zod';
import { today } from '../data.ts';

const key = z.string().trim().min(1).max(200);
export const familySchema = z
  .strictObject({
    id: z.uuid(),
    studentId: key,
    classId: key,
    year: key,
    subject: key,
    skillId: key.optional(),
    planId: z.uuid().optional(),
    replyTo: z.uuid().optional(),
    callOn: z.iso.date().optional(),
    pack: z
      .strictObject({
        template: z.enum(['count', 'share', 'story', 'sort', 'explain']),
        reviewer: z.string().trim().min(2).max(100),
        english: z.string().trim().min(3).max(800),
      })
      .optional(),
    preference: z
      .strictObject({
        access: z.enum(['No phone', 'Basic phone', 'Smartphone', 'Shared phone']),
        permission: z.boolean(),
        alternative: z.string().trim().max(100),
        time: z.string().trim().max(80),
        at: z.iso.datetime(),
      })
      .optional(),
    delivery: z
      .strictObject({
        activity: z.uuid(),
        status: z.enum(['Attempted', 'Delivered', 'Receipt confirmed']),
        at: z.iso.datetime(),
      })
      .optional(),
    kind: z.enum(['Activity', 'Response', 'Conversation']),
    channel: z.enum(['Paper', 'Phone', 'In person', 'SMS']),
    language: z.string().trim().min(1).max(60),
    message: z.string().trim().min(1).max(1200),
    date: z.iso.date(),
    due: z.iso.date().optional(),
  })
  .refine(
    (e) =>
      e.date <= today() &&
      (!e.callOn ||
        (e.kind === 'Activity' && e.callOn >= e.date && !!e.due && e.callOn <= e.due)) &&
      (!e.pack ||
        (e.kind === 'Activity' &&
          (e.language.toLowerCase() === 'english' || e.pack.english !== e.message))) &&
      (!e.preference ||
        (e.kind === 'Conversation' &&
          (e.preference.access !== 'No phone' || !e.preference.permission) &&
          !(e.preference.access === 'Shared phone' && e.channel === 'SMS') &&
          !e.delivery &&
          !e.skillId &&
          (!['SMS', 'Phone'].includes(e.channel) ||
            (e.preference.access !== 'No phone' && e.preference.permission)))) &&
      (!e.delivery || e.kind === 'Conversation') &&
      (!e.planId || !!e.skillId) &&
      (e.kind === 'Activity' ? !!e.due && e.due >= e.date : !e.due) &&
      (e.kind === 'Response') === !!e.replyTo,
  );
export type FamilyEntry = z.infer<typeof familySchema> & {
  pending?: boolean;
  originClass?: string;
};
export type FamilyLink = Pick<
  FamilyEntry,
  | 'id'
  | 'studentId'
  | 'classId'
  | 'subject'
  | 'year'
  | 'skillId'
  | 'planId'
  | 'replyTo'
  | 'date'
  | 'due'
  | 'kind'
  | 'pending'
  | 'callOn'
  | 'delivery'
> & { channel?: FamilyEntry['channel'] };
export function validReply(response: FamilyLink, activity?: FamilyLink) {
  return (
    !!activity &&
    activity.id === response.replyTo &&
    activity.kind === 'Activity' &&
    activity.studentId === response.studentId &&
    activity.subject === response.subject &&
    activity.skillId === response.skillId &&
    activity.planId === response.planId &&
    activity.date <= response.date
  );
}
export function combineFamily(saved: FamilyEntry[], local: FamilyEntry[]) {
  const byId = new Map(local.map((e) => [e.id, { ...e, pending: true } as FamilyEntry]));
  for (const item of saved) byId.set(item.id, item);
  return [...byId.values()].sort((a, b) => b.date.localeCompare(a.date));
}
