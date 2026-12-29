export const resourceLimitMB = 50;
export const resourceFormats: Record<string, string> = {
  pdf: 'application/pdf',
  txt: 'text/plain',
  csv: 'text/csv',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  mp4: 'video/mp4',
  webm: 'video/webm',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  doc: 'application/msword',
  xls: 'application/vnd.ms-excel',
  ppt: 'application/vnd.ms-powerpoint',
};
export function extension(name: string) {
  return name.split('.').pop()!.toLowerCase();
}
export function resourceFileError(file: File, limitMB = resourceLimitMB) {
  if (!file.size) return 'Choose a file that isn’t empty.';
  if (file.size > limitMB * 1024 ** 2) return 'Choose a file up to ' + limitMB + ' MB.';
  if (!Object.hasOwn(resourceFormats, extension(file.name)))
    return 'Choose a supported document, image, audio or video file.';
  return '';
}
export function webLink(value?: string) {
  if (!value || !/^https?:\/\//i.test(value)) return;
  try {
    const url = new URL(value);
    if (!url.username && !url.password) return url;
  } catch {
    return;
  }
}
export function youtubeEmbed(value?: string) {
  const url = webLink(value);
  if (!url) return;
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  const [, route, video] = url.pathname.split('/');
  const id =
    host === 'youtu.be'
      ? route
      : ['youtube.com', 'youtube-nocookie.com'].includes(host)
        ? route === 'watch'
          ? url.searchParams.get('v')
          : ['embed', 'shorts', 'live'].includes(route)
            ? video
            : null
        : null;
  if (!id || !/^[\w-]{11}$/.test(id)) return;
  const time = url.searchParams.get('t') || url.searchParams.get('start') || '';
  const parts = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(time);
  const seconds =
    parts && Number(parts[1] || 0) * 3600 + Number(parts[2] || 0) * 60 + Number(parts[3] || 0);
  return (
    'https://www.youtube-nocookie.com/embed/' +
    id +
    (seconds && Number.isSafeInteger(seconds) ? '?start=' + seconds : '')
  );
}
