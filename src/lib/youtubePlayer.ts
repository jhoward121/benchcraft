import { useCallback, useEffect, useRef, type MouseEvent } from 'react';

const YOUTUBE_EMBED_ORIGINS = new Set([
  'https://www.youtube-nocookie.com',
  'https://www.youtube.com',
  'https://youtube.com',
  'https://youtube-nocookie.com',
]);

let bridgeCounter = 1;

/**
 * Builds a YouTube embed URL with the IFrame postMessage JS API enabled
 * (`enablejsapi=1` + `origin`) so we can track playback time and pause
 * the embedded player when handing playback off to YouTube.
 */
export function buildYouTubeEmbedSrc(
  embedUrl: string,
  options: { autoplay?: boolean } = {}
): string {
  try {
    const u = new URL(embedUrl);
    u.searchParams.set('enablejsapi', '1');
    u.searchParams.set('playsinline', '1');
    if (options.autoplay) {
      u.searchParams.set('autoplay', '1');
    }
    if (typeof window !== 'undefined' && window.location?.origin) {
      u.searchParams.set('origin', window.location.origin);
    }
    return u.toString();
  } catch {
    const sep = embedUrl.includes('?') ? '&' : '?';
    const originParam =
      typeof window !== 'undefined' && window.location?.origin
        ? `&origin=${encodeURIComponent(window.location.origin)}`
        : '';
    return `${embedUrl}${sep}enablejsapi=1&playsinline=1${options.autoplay ? '&autoplay=1' : ''}${originParam}`;
  }
}

/**
 * Builds a YouTube watch URL that resumes playback at the exact current second
 * for standard videos/VODs. Live broadcasts and upcoming streams open directly
 * at the live edge / waiting room without rewinding via `&t=`.
 */
export function buildYouTubeResumeUrl(
  watchUrl: string,
  currentTimeSeconds: number,
  options: { isLive?: boolean; isUpcoming?: boolean } = {}
): string {
  const sec = Math.floor(Number.isFinite(currentTimeSeconds) ? currentTimeSeconds : 0);
  if (options.isLive || options.isUpcoming || sec < 1) {
    return watchUrl;
  }
  try {
    const u = new URL(watchUrl);
    u.searchParams.set('t', `${sec}s`);
    return u.toString();
  } catch {
    const sep = watchUrl.includes('?') ? '&' : '?';
    return `${watchUrl}${sep}t=${sec}s`;
  }
}

/**
 * Connects to an embedded YouTube / youtube-nocookie iframe via YouTube's
 * native postMessage widget protocol (no external script tags required, so it
 * remains 100% compatible with strict Content-Security-Policy).
 *
 * Tracks live playback timestamp (`infoDelivery.currentTime`) and exposes
 * `pausePlayer()` + `handleOpenOnYouTube()` to pause the embedded player and
 * resume playback seamlessly on YouTube at the exact second.
 */
export function useYouTubeIframeBridge(playerKey: string | null) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const currentTimeRef = useRef<number>(0);
  const playerStateRef = useRef<number>(-1);
  const hasHandshakeRef = useRef<boolean>(false);
  const bridgeIdRef = useRef<number>(bridgeCounter++);
  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const postToYouTube = useCallback((payload: Record<string, unknown>) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(JSON.stringify(payload), '*');
    } catch {
      // Ignore cross-origin postMessage edge cases if iframe unmounted
    }
  }, []);

  const sendListeningHandshake = useCallback(() => {
    postToYouTube({
      event: 'listening',
      id: bridgeIdRef.current,
      channel: 'widget',
    });
  }, [postToYouTube]);

  const onIframeLoad = useCallback(() => {
    hasHandshakeRef.current = false;
    clearTimers();
    sendListeningHandshake();
    // Retry briefly in case YouTube's internal player widget finishes initializing after iframe load
    for (const delay of [250, 800, 1800]) {
      const id = window.setTimeout(() => {
        if (!hasHandshakeRef.current) {
          sendListeningHandshake();
        }
      }, delay);
      timersRef.current.push(id);
    }
  }, [clearTimers, sendListeningHandshake]);

  useEffect(() => {
    currentTimeRef.current = 0;
    playerStateRef.current = -1;
    hasHandshakeRef.current = false;
    clearTimers();

    if (!playerKey) return;

    const onMessage = (event: MessageEvent) => {
      if (!YOUTUBE_EMBED_ORIGINS.has(event.origin)) return;
      const win = iframeRef.current?.contentWindow;
      if (!win || event.source !== win) return;

      let msg: Record<string, unknown> | null = null;
      if (typeof event.data === 'string') {
        try {
          msg = JSON.parse(event.data) as Record<string, unknown>;
        } catch {
          return;
        }
      } else if (event.data && typeof event.data === 'object') {
        msg = event.data as Record<string, unknown>;
      }
      if (!msg) return;

      const evt = typeof msg.event === 'string' ? msg.event : '';
      if (evt === 'onReady' || evt === 'initialDelivery' || evt === 'infoDelivery') {
        hasHandshakeRef.current = true;
        clearTimers();
      }
      const info =
        msg.info && typeof msg.info === 'object' ? (msg.info as Record<string, unknown>) : null;
      if (info) {
        if (typeof info.currentTime === 'number' && Number.isFinite(info.currentTime)) {
          currentTimeRef.current = info.currentTime;
        }
        if (typeof info.playerState === 'number') {
          playerStateRef.current = info.playerState;
        }
      }
    };

    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      clearTimers();
    };
  }, [playerKey, clearTimers]);

  const pausePlayer = useCallback(() => {
    postToYouTube({
      event: 'command',
      func: 'pauseVideo',
      args: [],
    });
    // Send one quick follow-up pause in case the player was transitioning out of buffering
    window.setTimeout(() => {
      postToYouTube({
        event: 'command',
        func: 'pauseVideo',
        args: [],
      });
    }, 120);
  }, [postToYouTube]);

  const handleOpenOnYouTube = useCallback(
    (
      e: MouseEvent<HTMLAnchorElement>,
      watchUrl: string,
      options: { isLive?: boolean; isUpcoming?: boolean } = {}
    ) => {
      pausePlayer();
      const resumeUrl = buildYouTubeResumeUrl(watchUrl, currentTimeRef.current, options);
      e.currentTarget.href = resumeUrl;
    },
    [pausePlayer]
  );

  return {
    iframeRef,
    onIframeLoad,
    pausePlayer,
    handleOpenOnYouTube,
    getCurrentTime: () => currentTimeRef.current,
  };
}
