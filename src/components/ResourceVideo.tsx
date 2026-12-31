import { useEffect, useLayoutEffect, useRef } from 'react';
import { useBookmark } from './ReadingProgress';

export function RecordedMedia({
  src,
  onError,
  audio = false,
}: {
  src: string;
  onError: () => void;
  audio?: boolean;
}) {
  const mark = useBookmark();
  const current = useRef<HTMLMediaElement | null>(null);
  function update(el: HTMLMediaElement) {
    if (el.readyState < 1 || el.seeking) return;
    mark.save({ seconds: el.ended ? 0 : Math.max(0, el.currentTime) });
  }
  useLayoutEffect(
    () => () => {
      if (current.current) update(current.current);
      mark.flush();
    },
    [mark],
  );
  const Tag = audio ? 'audio' : 'video';
  return (
    <Tag
      controls
      playsInline
      src={src}
      onError={onError}
      ref={(el) => {
        current.current = el;
      }}
      onLoadedMetadata={({ currentTarget: el }) => {
        if (mark.seconds > 0 && mark.seconds < el.duration) el.currentTime = mark.seconds;
      }}
      onTimeUpdate={(e) => update(e.currentTarget)}
      onSeeked={(e) => update(e.currentTarget)}
      onPause={(e) => {
        update(e.currentTarget);
        mark.flush();
      }}
      onEnded={() => {
        mark.save({ seconds: 0 });
        mark.flush();
      }}
    />
  );
}

type Player = {
  getCurrentTime(): number;
  destroy(): void;
};
type YouTube = {
  Player: new (
    frame: HTMLIFrameElement,
    options: { events: { onStateChange: (e: { data: number }) => void } },
  ) => Player;
};
let pending: Promise<YouTube> | undefined;
function youtubeApi() {
  const host = window as Window & { YT?: YouTube; onYouTubeIframeAPIReady?: () => void };
  if (host.YT?.Player) return Promise.resolve(host.YT);
  if (!pending)
    pending = new Promise<YouTube>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      const previous = host.onYouTubeIframeAPIReady;
      host.onYouTubeIframeAPIReady = () => {
        previous?.();
        if (host.YT) resolve(host.YT);
      };
      script.onerror = () => {
        pending = undefined;
        host.onYouTubeIframeAPIReady = previous;
        script.remove();
        reject();
      };
      document.head.appendChild(script);
    });
  return pending;
}

export function YouTubeVideo({ title, embed }: { title: string; embed: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const mark = useBookmark('link');
  const url = new URL(embed);
  url.searchParams.set('enablejsapi', '1');
  url.searchParams.set('origin', location.origin);
  if (mark.seconds >= 1) url.searchParams.set('start', String(Math.floor(mark.seconds)));
  useEffect(() => {
    let closed = false,
      started = false;
    let player: Player | undefined, timer: number | undefined;
    function sample() {
      if (!player || !started) return;
      const seconds = player.getCurrentTime();
      if (Number.isFinite(seconds) && seconds >= 0) mark.save({ seconds });
    }
    function checkpoint() {
      sample();
      mark.flush();
    }
    void youtubeApi()
      .then((api) => {
        if (closed || !frame.current) return;
        player = new api.Player(frame.current, {
          events: {
            onStateChange({ data }) {
              if (closed) return;
              window.clearInterval(timer);
              if (data === 1) {
                started = true;
                timer = window.setInterval(sample, 1000);
              }
              if (data === 2) checkpoint();
              if (data === 0) {
                started = false;
                mark.save({ seconds: 0 });
                mark.flush();
              }
            },
          },
        });
      })
      .catch(() => {
        /* The embedded video still plays if the API is blocked. */
      });
    window.addEventListener('pagehide', checkpoint);
    return () => {
      closed = true;
      window.removeEventListener('pagehide', checkpoint);
      window.clearInterval(timer);
      checkpoint();
      player?.destroy();
    };
  }, [mark]);
  return (
    <iframe
      ref={frame}
      title={title}
      src={url.href}
      allow="fullscreen; encrypted-media; picture-in-picture"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
    />
  );
}
