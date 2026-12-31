// Topic IDs travel with a plan and never become catalogue or learner practice IDs.
export const topicLimit = 120;
export function topicId(level: string, value: string) {
  level = level
    .replace(/^Basic\s*/i, 'B')
    .replace(/^JHS\s*([123])$/i, (_, n) => 'B' + (Number(n) + 6));
  const topic = value.trim().replace(/\s+/g, ' ');
  return /^B[1-9]$/.test(level) &&
    topic.length <= topicLimit &&
    /[\p{L}\p{N}]/u.test(topic) &&
    !/[\u0000-\u001f\u007f<>]/.test(topic) &&
    !/(?:https?:|www\.|@)/i.test(topic)
    ? 'topic:' + level + ':' + topic
    : '';
}
export function readTopic(id: string) {
  if (!id.startsWith('topic:')) return;
  const level = id.slice(6, 8),
    topic = id.slice(9);
  if (topicId(level, topic) === id) return { level, topic };
}
