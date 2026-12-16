import {useCallback, useEffect, useRef, useState} from 'react';
import {isVideoTrack} from '../lib/format';
import type {OfflineTrack, RepeatMode} from '../types/music';

interface UseAudioPlayerOptions {
  onTrackEndedCount?: (trackId: string) => void;
}

interface YTPlayerInstance {
  loadVideoById: (videoId: string) => void;
  cueVideoById: (videoId: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement,
    options: {
      height?: string | number;
      width?: string | number;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: {target: YTPlayerInstance}) => void;
        onStateChange?: (event: {data: number; target: YTPlayerInstance}) => void;
        onError?: (event: {data: number}) => void;
      };
    },
  ) => YTPlayerInstance;
  PlayerState: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Navigateur requis'));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) {
    return ytApiPromise;
  }

  ytApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        reject(new Error('YouTube API indisponible'));
      }
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]',
    );
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        ytApiPromise = null;
        reject(new Error('Impossible de charger le lecteur YouTube.'));
      };
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

export function useAudioPlayer(options?: UseAudioPlayerOptions) {
  const audioRef = useRef<HTMLVideoElement | null>(null);
  const offscreenVideoHostRef = useRef<HTMLDivElement | null>(null);
  const ytContainerRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyRef = useRef(false);
  const pendingYtTrackRef = useRef<{
    trackId: string;
    youtubeId: string;
    autoPlay: boolean;
  } | null>(null);
  const countedTrackRef = useRef<string | null>(null);
  const activeEngineRef = useRef<'audio' | 'youtube'>('audio');

  const objectUrlRef = useRef<string | null>(null);
  const coverUrlRef = useRef<string | null>(null);

  const [queue, setQueue] = useState<OfflineTrack[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState<number>(() => {
    const saved = localStorage.getItem('onde-volume');
    const parsed = saved ? Number(saved) : 0.85;
    return Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : 0.85;
  });
  const [isMuted, setIsMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  const currentTrack =
    currentIndex >= 0 && currentIndex < queue.length ? queue[currentIndex] : null;

  const stateRef = useRef({
    queue,
    currentIndex,
    shuffle,
    repeat,
    volume,
    isMuted,
    onTrackEndedCount: options?.onTrackEndedCount,
  });
  stateRef.current = {
    queue,
    currentIndex,
    shuffle,
    repeat,
    volume,
    isMuted,
    onTrackEndedCount: options?.onTrackEndedCount,
  };

  const nextTrackRef = useRef<() => void>(() => {});

  const ensureYtPlayer = useCallback(async (): Promise<YTPlayerInstance> => {
    if (ytPlayerRef.current && ytReadyRef.current) {
      return ytPlayerRef.current;
    }

    const YT = await loadYouTubeIframeApi();

    if (!ytContainerRef.current) {
      const host = document.createElement('div');
      host.setAttribute('aria-hidden', 'true');
      host.style.position = 'fixed';
      host.style.left = '-9999px';
      host.style.top = '0';
      host.style.width = '240px';
      host.style.height = '135px';
      host.style.opacity = '0';
      host.style.pointerEvents = 'none';
      const inner = document.createElement('div');
      host.appendChild(inner);
      document.body.appendChild(host);
      ytContainerRef.current = host;
    }

    if (ytPlayerRef.current) {
      return ytPlayerRef.current;
    }

    return new Promise<YTPlayerInstance>((resolve) => {
      const targetEl = ytContainerRef.current!.firstElementChild as HTMLElement;
      const player = new YT.Player(targetEl, {
        height: '135',
        width: '240',
        playerVars: {
          autoplay: 0,
          controls: 0,
          disablekb: 1,
          fs: 0,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
          origin: window.location.origin,
        },
        events: {
          onReady: (event) => {
            ytPlayerRef.current = event.target;
            ytReadyRef.current = true;
            event.target.setVolume(Math.round(stateRef.current.volume * 100));
            if (stateRef.current.isMuted) {
              event.target.mute();
            } else {
              event.target.unMute();
            }
            resolve(event.target);
          },
          onStateChange: (event) => {
            if (activeEngineRef.current !== 'youtube') return;
            const YTState = window.YT?.PlayerState;
            if (!YTState) return;

            if (event.data === YTState.PLAYING) {
              setIsPlaying(true);
              setPlaybackError(null);
              const d = event.target.getDuration();
              if (Number.isFinite(d) && d > 0) {
                setDuration(d);
              }
              const pending = pendingYtTrackRef.current;
              if (pending && countedTrackRef.current !== pending.trackId) {
                countedTrackRef.current = pending.trackId;
                stateRef.current.onTrackEndedCount?.(pending.trackId);
              }
            } else if (event.data === YTState.PAUSED) {
              setIsPlaying(false);
            } else if (event.data === YTState.ENDED) {
              if (stateRef.current.repeat === 'one') {
                event.target.seekTo(0, true);
                event.target.playVideo();
                return;
              }
              nextTrackRef.current();
            }
          },
          onError: () => {
            if (activeEngineRef.current !== 'youtube') return;
            setIsPlaying(false);
            setPlaybackError(
              'Lecture YouTube impossible pour cette vidéo (restriction ou connexion).',
            );
          },
        },
      });
      ytPlayerRef.current = player;
    });
  }, []);

  const updateMediaSession = useCallback((target: OfflineTrack) => {
    if (coverUrlRef.current) {
      URL.revokeObjectURL(coverUrlRef.current);
      coverUrlRef.current = null;
    }
    if ('mediaSession' in navigator) {
      let artworkSrc = target.coverUrlFallback || '/pwa-512x512.png';
      if (target.coverBlob) {
        coverUrlRef.current = URL.createObjectURL(target.coverBlob);
        artworkSrc = coverUrlRef.current;
      }
      navigator.mediaSession.metadata = new MediaMetadata({
        title: target.title,
        artist: target.artist,
        album: target.audioBlob
          ? isVideoTrack(target)
            ? 'DNL · Clip hors-ligne'
            : 'DNL Hors-Ligne'
          : 'DNL · YouTube',
        artwork: [{src: artworkSrc, sizes: '512x512', type: 'image/jpeg'}],
      });
    }
  }, []);

  const loadAndPlayIndex = useCallback(
    (list: OfflineTrack[], idx: number, autoPlay = true) => {
      const audio = audioRef.current;
      const target = list[idx];
      if (!audio || !target) return;

      setPlaybackError(null);
      countedTrackRef.current = null;

      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }

      setCurrentTime(0);
      setDuration(target.durationSeconds || 0);
      updateMediaSession(target);

      // Branch 1: Local / Downloaded offline audioBlob
      if (target.audioBlob) {
        activeEngineRef.current = 'audio';
        pendingYtTrackRef.current = null;
        if (ytPlayerRef.current && ytReadyRef.current) {
          try {
            ytPlayerRef.current.pauseVideo();
          } catch {
            // Ignore YT pause errors when switching engine
          }
        }

        const blobUrl = URL.createObjectURL(target.audioBlob);
        objectUrlRef.current = blobUrl;
        audio.src = blobUrl;
        audio.currentTime = 0;

        if (autoPlay) {
          audio
            .play()
            .then(() => {
              setIsPlaying(true);
              if (countedTrackRef.current !== target.id) {
                countedTrackRef.current = target.id;
                stateRef.current.onTrackEndedCount?.(target.id);
              }
            })
            .catch(() => {
              setIsPlaying(false);
              setPlaybackError('Format audio non pris en charge par ce navigateur.');
            });
        } else {
          setIsPlaying(false);
        }
        return;
      }

      // Branch 2: Streamed YouTube track in library
      if (target.youtubeId) {
        activeEngineRef.current = 'youtube';
        audio.pause();
        audio.removeAttribute('src');

        if (!navigator.onLine) {
          setIsPlaying(false);
          setPlaybackError(
            'Connexion Internet requise pour lire ce morceau YouTube.',
          );
          return;
        }

        pendingYtTrackRef.current = {
          trackId: target.id,
          youtubeId: target.youtubeId,
          autoPlay,
        };
        setIsPlaying(autoPlay);

        void ensureYtPlayer()
          .then((ytPlayer) => {
            // Abort if user switched tracks while loading API
            if (
              activeEngineRef.current !== 'youtube' ||
              pendingYtTrackRef.current?.trackId !== target.id
            ) {
              return;
            }
            ytPlayer.setVolume(Math.round(stateRef.current.volume * 100));
            if (stateRef.current.isMuted) {
              ytPlayer.mute();
            } else {
              ytPlayer.unMute();
            }
            if (autoPlay) {
              ytPlayer.loadVideoById(target.youtubeId!);
            } else {
              ytPlayer.cueVideoById(target.youtubeId!);
            }
          })
          .catch(() => {
            setIsPlaying(false);
            setPlaybackError('Impossible de démarrer la lecture YouTube.');
          });
        return;
      }

      setIsPlaying(false);
      setPlaybackError('Aucune source audio disponible pour ce morceau.');
    },
    [ensureYtPlayer, updateMediaSession],
  );

  const playTrack = useCallback(
    (track: OfflineTrack, contextQueue?: OfflineTrack[]) => {
      const list = contextQueue && contextQueue.length > 0 ? contextQueue : [track];
      const idx = list.findIndex((t) => t.id === track.id);
      const safeIdx = idx >= 0 ? idx : 0;
      setQueue(list);
      setCurrentIndex(safeIdx);
      loadAndPlayIndex(list, safeIdx, true);
    },
    [loadAndPlayIndex],
  );

  const togglePlay = useCallback(() => {
    if (!currentTrack) return;

    if (activeEngineRef.current === 'youtube') {
      const ytPlayer = ytPlayerRef.current;
      if (!ytPlayer || !ytReadyRef.current) return;
      const YTState = window.YT?.PlayerState;
      const state = ytPlayer.getPlayerState();
      if (YTState && state === YTState.PLAYING) {
        ytPlayer.pauseVideo();
        setIsPlaying(false);
      } else {
        if (!navigator.onLine) {
          setPlaybackError('Connexion Internet requise pour lire ce morceau YouTube.');
          return;
        }
        ytPlayer.playVideo();
        setIsPlaying(true);
      }
      return;
    }

    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }, [currentTrack]);

  const nextTrack = useCallback(() => {
    const {queue: q, currentIndex: idx, shuffle: isShuffle, repeat: rep} = stateRef.current;
    if (q.length === 0) return;

    let nextIdx = idx + 1;
    if (isShuffle && q.length > 1) {
      do {
        nextIdx = Math.floor(Math.random() * q.length);
      } while (nextIdx === idx);
    } else if (nextIdx >= q.length) {
      if (rep === 'all') {
        nextIdx = 0;
      } else {
        setIsPlaying(false);
        return;
      }
    }
    setCurrentIndex(nextIdx);
    loadAndPlayIndex(q, nextIdx, true);
  }, [loadAndPlayIndex]);

  nextTrackRef.current = nextTrack;

  const prevTrack = useCallback(() => {
    const {queue: q, currentIndex: idx} = stateRef.current;
    if (q.length === 0) return;

    if (activeEngineRef.current === 'youtube') {
      const ytPlayer = ytPlayerRef.current;
      if (ytPlayer && ytReadyRef.current && ytPlayer.getCurrentTime() > 3) {
        ytPlayer.seekTo(0, true);
        setCurrentTime(0);
        return;
      }
    } else {
      const audio = audioRef.current;
      if (audio && audio.currentTime > 3) {
        audio.currentTime = 0;
        setCurrentTime(0);
        return;
      }
    }

    const prevIdx = idx - 1 < 0 ? q.length - 1 : idx - 1;
    setCurrentIndex(prevIdx);
    loadAndPlayIndex(q, prevIdx, true);
  }, [loadAndPlayIndex]);

  const seek = useCallback((seconds: number) => {
    if (activeEngineRef.current === 'youtube') {
      const ytPlayer = ytPlayerRef.current;
      if (!ytPlayer || !ytReadyRef.current) return;
      const ytDur = ytPlayer.getDuration() || seconds;
      const clamped = Math.max(0, Math.min(seconds, ytDur));
      ytPlayer.seekTo(clamped, true);
      setCurrentTime(clamped);
      return;
    }

    const audio = audioRef.current;
    if (!audio) return;
    const clamped = Math.max(0, Math.min(seconds, audio.duration || seconds));
    audio.currentTime = clamped;
    setCurrentTime(clamped);
  }, []);

  const setVolume = useCallback((val: number) => {
    const clamped = Math.max(0, Math.min(1, val));
    setVolumeState(clamped);
    localStorage.setItem('onde-volume', String(clamped));
    if (audioRef.current) {
      audioRef.current.volume = clamped;
      if (clamped > 0 && audioRef.current.muted) {
        audioRef.current.muted = false;
        setIsMuted(false);
      }
    }
    if (ytPlayerRef.current && ytReadyRef.current) {
      ytPlayerRef.current.setVolume(Math.round(clamped * 100));
      if (clamped > 0 && ytPlayerRef.current.isMuted()) {
        ytPlayerRef.current.unMute();
        setIsMuted(false);
      }
    }
  }, []);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const nextMuted = !prev;
      if (audioRef.current) {
        audioRef.current.muted = nextMuted;
      }
      if (ytPlayerRef.current && ytReadyRef.current) {
        if (nextMuted) {
          ytPlayerRef.current.mute();
        } else {
          ytPlayerRef.current.unMute();
        }
      }
      return nextMuted;
    });
  }, []);

  const toggleShuffle = useCallback(() => setShuffle((prev) => !prev), []);

  const cycleRepeat = useCallback(() => {
    setRepeat((prev) => (prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'));
  }, []);

  // Poll playback progress while YouTube player is active
  useEffect(() => {
    if (!isPlaying || activeEngineRef.current !== 'youtube') return;
    const timer = window.setInterval(() => {
      const ytPlayer = ytPlayerRef.current;
      if (!ytPlayer || !ytReadyRef.current || activeEngineRef.current !== 'youtube') {
        return;
      }
      const cur = ytPlayer.getCurrentTime();
      const dur = ytPlayer.getDuration();
      if (Number.isFinite(cur) && cur >= 0) {
        setCurrentTime(cur);
      }
      if (Number.isFinite(dur) && dur > 0) {
        setDuration(dur);
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [isPlaying, currentTrack?.id]);

  // Initialize single Media (Video/Audio) element once
  useEffect(() => {
    const offscreenHost = document.createElement('div');
    offscreenHost.setAttribute('aria-hidden', 'true');
    offscreenHost.style.position = 'fixed';
    offscreenHost.style.left = '-9999px';
    offscreenHost.style.top = '0';
    offscreenHost.style.width = '1px';
    offscreenHost.style.height = '1px';
    offscreenHost.style.opacity = '0';
    offscreenHost.style.pointerEvents = 'none';
    document.body.appendChild(offscreenHost);
    offscreenVideoHostRef.current = offscreenHost;

    const audio = document.createElement('video');
    audio.preload = 'metadata';
    audio.playsInline = true;
    audio.controls = false;
    audio.className = 'w-full h-full object-contain bg-black';
    audio.volume = volume;
    offscreenHost.appendChild(audio);
    audioRef.current = audio;

    const onTimeUpdate = () => {
      if (activeEngineRef.current === 'audio') {
        setCurrentTime(audio.currentTime || 0);
      }
    };
    const onLoadedMetadata = () => {
      if (
        activeEngineRef.current === 'audio' &&
        Number.isFinite(audio.duration) &&
        audio.duration > 0
      ) {
        setDuration(audio.duration);
      }
    };
    const onPlay = () => {
      if (activeEngineRef.current === 'audio') {
        setIsPlaying(true);
      }
    };
    const onPause = () => {
      if (activeEngineRef.current === 'audio') {
        setIsPlaying(false);
      }
    };
    const onEnded = () => {
      if (activeEngineRef.current !== 'audio') return;
      const {repeat: rep} = stateRef.current;
      if (rep === 'one') {
        audio.currentTime = 0;
        audio.play().catch(() => {});
        return;
      }
      nextTrack();
    };
    const onError = () => {
      if (activeEngineRef.current !== 'audio') return;
      setIsPlaying(false);
      setPlaybackError('Impossible de lire ce fichier audio.');
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);

    if ('mediaSession' in navigator) {
      navigator.mediaSession.setActionHandler('play', () => {
        if (activeEngineRef.current === 'youtube') {
          ytPlayerRef.current?.playVideo();
          setIsPlaying(true);
        } else {
          audio.play().catch(() => {});
        }
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        if (activeEngineRef.current === 'youtube') {
          ytPlayerRef.current?.pauseVideo();
          setIsPlaying(false);
        } else {
          audio.pause();
        }
      });
      navigator.mediaSession.setActionHandler('previoustrack', () => prevTrack());
      navigator.mediaSession.setActionHandler('nexttrack', () => nextTrack());
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') {
          seek(details.seekTime);
        }
      });
    }

    if (navigator.onLine) {
      void ensureYtPlayer().catch(() => {});
    }

    return () => {
      audio.pause();
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // Ignore YT cleanup errors
        }
        ytPlayerRef.current = null;
        ytReadyRef.current = false;
      }
      if (ytContainerRef.current) {
        ytContainerRef.current.remove();
        ytContainerRef.current = null;
      }
      if (offscreenVideoHostRef.current) {
        offscreenVideoHostRef.current.remove();
        offscreenVideoHostRef.current = null;
      }
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      if (coverUrlRef.current) URL.revokeObjectURL(coverUrlRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync queue if tracks are updated or deleted externally
  const syncLibrary = useCallback(
    (updatedTracks: OfflineTrack[]) => {
      setQueue((prevQueue) => {
        if (prevQueue.length === 0) return prevQueue;
        const map = new Map(updatedTracks.map((t) => [t.id, t]));
        const nextQueue = prevQueue
          .map((item) => map.get(item.id))
          .filter((item): item is OfflineTrack => Boolean(item));
        if (currentTrack && !map.has(currentTrack.id)) {
          audioRef.current?.pause();
          if (ytPlayerRef.current && ytReadyRef.current) {
            try {
              ytPlayerRef.current.stopVideo();
            } catch {
              // Ignore
            }
          }
          setIsPlaying(false);
          setCurrentIndex(-1);
        } else if (currentTrack) {
          const newIdx = nextQueue.findIndex((t) => t.id === currentTrack.id);
          setCurrentIndex(newIdx);
        }
        return nextQueue;
      });
    },
    [currentTrack],
  );

  const attachVideoHost = useCallback((host: HTMLElement | null) => {
    const media = audioRef.current;
    const target = host || offscreenVideoHostRef.current;
    if (!media || !target || media.parentElement === target) return;
    const wasPlaying = !media.paused;
    target.appendChild(media);
    if (wasPlaying && media.paused) {
      void media.play().catch(() => {});
    }
  }, []);

  return {
    currentTrack,
    queue,
    currentIndex,
    isPlaying,
    currentTime,
    duration,
    volume,
    isMuted,
    shuffle,
    repeat,
    playbackError,
    playTrack,
    togglePlay,
    nextTrack,
    prevTrack,
    seek,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    syncLibrary,
    attachVideoHost,
  };
}
