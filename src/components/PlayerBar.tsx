import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ChevronDown,
  Download,
  Film,
  Heart,
  ListMusic,
  Maximize2,
  MoreHorizontal,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {exportTrackToDevice} from '../lib/audioImport';
import {formatDuration, isVideoTrack} from '../lib/format';
import type {OfflineTrack, RepeatMode} from '../types/music';
import {TrackArtwork} from './TrackArtwork';

interface PlayerBarProps {
  currentTrack: OfflineTrack | null;
  queue: OfflineTrack[];
  currentIndex: number;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  playbackError: string | null;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
  onVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleLike: (track: OfflineTrack) => void;
  onSelectQueueTrack: (track: OfflineTrack) => void;
  onAttachVideoHost: (host: HTMLElement | null) => void;
}

function generateWaveformBars(seedId: string, count = 48): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seedId.length; i++) {
    hash ^= seedId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < count; i++) {
    hash = Math.imul(hash ^ (i + 17), 2246822519);
    const norm = ((hash >>> 0) % 100) / 100;
    const envelope = 0.45 + 0.55 * Math.sin((i / count) * Math.PI);
    bars.push(Math.round((20 + norm * 80) * envelope));
  }
  return bars;
}

export const PlayerBar: React.FC<PlayerBarProps> = ({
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
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
  onToggleLike,
  onSelectQueueTrack,
  onAttachVideoHost,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [showFullQueue, setShowFullQueue] = useState(false);
  const waveformRef = useRef<HTMLDivElement | null>(null);
  const videoHostRef = useRef<HTMLDivElement | null>(null);
  const videoFrameRef = useRef<HTMLDivElement | null>(null);

  const isVideo = currentTrack ? isVideoTrack(currentTrack) : false;

  useEffect(() => {
    if (expanded && !showFullQueue && isVideo && videoHostRef.current) {
      onAttachVideoHost(videoHostRef.current);
      return () => {
        onAttachVideoHost(null);
      };
    }
    onAttachVideoHost(null);
  }, [expanded, showFullQueue, isVideo, currentTrack?.id, onAttachVideoHost]);

  const safeDuration = duration > 0 ? duration : 1;
  const progressRatio = Math.min(1, Math.max(0, currentTime / safeDuration));
  const progressPct = progressRatio * 100;

  const waveformBars = useMemo(
    () => (currentTrack ? generateWaveformBars(currentTrack.id, 48) : []),
    [currentTrack],
  );

  if (!currentTrack) {
    return null;
  }

  const nextInQueue =
    queue.length > 1 ? queue[(currentIndex + 1) % queue.length] : null;

  const handleWaveformSeek = (clientX: number) => {
    const el = waveformRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    onSeek(ratio * safeDuration);
  };

  return (
    <>
      {/* Screen 2: Full-Screen "En cours" Player */}
      {expanded && (
        <div className="fixed inset-0 z-50 bg-[#FAF8FF] dark:bg-[#0B0913] text-[#161224] dark:text-[#F8F7FC] flex flex-col overflow-y-auto">
          <div className="max-w-5xl w-full mx-auto px-5 sm:px-8 py-5 sm:py-8 flex-1 flex flex-col justify-between gap-6">
            {/* Top Header */}
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setExpanded(false);
                  setShowFullQueue(false);
                }}
                aria-label="Réduire le lecteur"
                className="w-10 h-10 rounded-full bg-[#EFE8FA] dark:bg-[#1C172B] text-[#161224] dark:text-[#F8F7FC] flex items-center justify-center hover:opacity-85 cursor-pointer"
              >
                <ChevronDown className="w-5 h-5" />
              </button>

              <div className="text-center">
                <p className="text-[10px] font-semibold tracking-widest uppercase text-[#6D38C5] dark:text-[#9E95B5]">
                  En cours
                </p>
                <p className="font-display text-xs font-semibold text-[#161224] dark:text-[#F8F7FC] mt-0.5">
                  {currentTrack.audioBlob
                    ? isVideo
                      ? 'Clip MP4 hors-ligne'
                      : currentTrack.source === 'youtube'
                        ? 'YouTube Hors-ligne'
                        : 'Lecture hors-ligne'
                    : 'YouTube · En ligne'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowFullQueue((v) => !v)}
                aria-label="Afficher la file d'attente"
                className="w-10 h-10 rounded-full bg-[#EFE8FA] dark:bg-[#1C172B] text-[#161224] dark:text-[#F8F7FC] flex items-center justify-center hover:opacity-85 cursor-pointer"
              >
                <MoreHorizontal className="w-5 h-5" />
              </button>
            </div>

            {showFullQueue ? (
              <div className="flex-1 rounded-3xl bg-[#F2ECFC] dark:bg-[#161222] border border-[#E3DAF4] dark:border-white/10 p-4 sm:p-6 overflow-y-auto max-h-[70vh]">
                <div className="flex items-center justify-between pb-3 border-b border-[#E3DAF4] dark:border-white/10">
                  <div className="flex items-center gap-2">
                    <ListMusic className="w-4 h-4 text-[#6D38C5] dark:text-[#C4B5FD]" />
                    <h3 className="font-display text-sm font-bold">
                      File d&apos;attente ({queue.length})
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowFullQueue(false)}
                    className="text-xs font-medium text-[#6D38C5] dark:text-[#C4B5FD] cursor-pointer"
                  >
                    Fermer
                  </button>
                </div>
                <div className="mt-3 space-y-1">
                  {queue.map((item) => {
                    const active = item.id === currentTrack.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onSelectQueueTrack(item);
                          setShowFullQueue(false);
                        }}
                        className={`w-full flex items-center gap-3 p-2.5 rounded-2xl text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#E5D9FA] dark:bg-[#231D36]'
                            : 'hover:bg-black/5 dark:hover:bg-white/5'
                        }`}
                      >
                        <TrackArtwork track={item} className="w-11 h-11 rounded-xl" />
                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-sm font-semibold truncate ${
                              active ? 'text-[#6D38C5] dark:text-[#C4B5FD]' : ''
                            }`}
                          >
                            {item.title}
                          </p>
                          <p className="text-xs text-[#675C80] dark:text-[#9E95B5] truncate">
                            {item.artist}
                          </p>
                        </div>
                        <span className="font-mono-nums text-xs text-[#675C80] dark:text-[#9E95B5]">
                          {formatDuration(item.durationSeconds)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className={`${isVideo ? 'max-w-2xl' : 'max-w-md'} mx-auto w-full flex flex-col items-center`}>
                {/* Large Video Stage or Artwork */}
                {isVideo ? (
                  <div
                    ref={videoFrameRef}
                    className="relative w-full aspect-video max-h-[46vh] rounded-2xl overflow-hidden bg-black shadow-2xl border border-[#E3DAF4] dark:border-white/10 group"
                  >
                    <div
                      ref={videoHostRef}
                      onClick={onTogglePlay}
                      className="w-full h-full cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const el = videoFrameRef.current;
                        if (!el) return;
                        if (document.fullscreenElement) {
                          void document.exitFullscreen();
                        } else {
                          void el.requestFullscreen?.();
                        }
                      }}
                      aria-label="Plein écran vidéo"
                      className="absolute bottom-3 right-3 w-9 h-9 rounded-xl bg-black/60 text-white hover:bg-black/80 flex items-center justify-center opacity-85 hover:opacity-100 transition-opacity cursor-pointer"
                    >
                      <Maximize2 className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="relative w-full aspect-square max-w-[320px] sm:max-w-[350px]">
                    <div className="hidden dark:block absolute -inset-4 rounded-3xl bg-[#7C3AED]/25 blur-2xl pointer-events-none" />
                    <TrackArtwork
                      track={currentTrack}
                      className="relative w-full h-full rounded-3xl shadow-2xl border border-[#E3DAF4] dark:border-white/10"
                    />
                  </div>
                )}

                {/* Title, Artist, Save & Like */}
                <div className="mt-7 w-full flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-display text-2xl font-bold tracking-tight truncate">
                      {currentTrack.title}
                    </h2>
                    <p className="text-sm text-[#675C80] dark:text-[#9E95B5] truncate mt-0.5">
                      {currentTrack.artist}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {currentTrack.audioBlob && (
                      <button
                        type="button"
                        onClick={() => exportTrackToDevice(currentTrack)}
                        title={`Enregistrer (${currentTrack.format.toUpperCase()}) sur l'appareil`}
                        aria-label={`Enregistrer ${currentTrack.title} sur l'appareil`}
                        className="w-11 h-11 rounded-full border border-[#E3DAF4] dark:border-white/15 text-[#675C80] dark:text-[#9E95B5] hover:text-[#6D38C5] dark:hover:text-[#C4B5FD] flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Download className="w-5 h-5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onToggleLike(currentTrack)}
                      aria-label={currentTrack.liked ? 'Retirer des favoris' : 'Aimer'}
                      className={`w-11 h-11 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                        currentTrack.liked
                          ? 'border-[#6D38C5] bg-[#ECE4FA] text-[#6D38C5] dark:border-[#C4B5FD] dark:bg-[#C4B5FD]/15 dark:text-[#C4B5FD]'
                          : 'border-[#E3DAF4] dark:border-white/15 text-[#675C80] dark:text-[#9E95B5] hover:text-[#161224] dark:hover:text-white'
                      }`}
                    >
                      <Heart className={`w-5 h-5 ${currentTrack.liked ? 'fill-current' : ''}`} />
                    </button>
                  </div>
                </div>

                {playbackError && (
                  <p className="mt-2 text-xs text-rose-500 w-full">{playbackError}</p>
                )}

                {/* Interactive Waveform Scrubber */}
                <div className="mt-6 w-full">
                  <div
                    ref={waveformRef}
                    role="slider"
                    tabIndex={0}
                    aria-label="Position de lecture"
                    aria-valuemin={0}
                    aria-valuemax={Math.round(safeDuration)}
                    aria-valuenow={Math.round(currentTime)}
                    onClick={(e) => handleWaveformSeek(e.clientX)}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowRight') onSeek(currentTime + 5);
                      if (e.key === 'ArrowLeft') onSeek(currentTime - 5);
                    }}
                    className="h-11 flex items-center justify-between gap-[3px] cursor-pointer select-none"
                  >
                    {waveformBars.map((heightPct, idx) => {
                      const barPos = (idx + 0.5) / waveformBars.length;
                      const played = barPos <= progressRatio;
                      return (
                        <span
                          key={idx}
                          className={`flex-1 rounded-full transition-colors duration-100 ${
                            played
                              ? 'bg-[#6D38C5] dark:bg-[#C4B5FD]'
                              : 'bg-[#D8CEEA] dark:bg-[#362E4A]'
                          }`}
                          style={{height: `${Math.max(18, heightPct)}%`}}
                        />
                      );
                    })}
                  </div>
                  <div className="mt-2 flex items-center justify-between font-mono-nums text-xs">
                    <span className="text-[#6D38C5] dark:text-[#C4B5FD] font-medium">
                      {formatDuration(currentTime)}
                    </span>
                    <span className="text-[#675C80] dark:text-[#9E95B5]">
                      {formatDuration(duration)}
                    </span>
                  </div>
                </div>

                {/* Main Transport Controls */}
                <div className="mt-6 w-full flex items-center justify-between max-w-xs mx-auto">
                  <button
                    type="button"
                    onClick={onToggleShuffle}
                    aria-label="Lecture aléatoire"
                    className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full cursor-pointer ${
                      shuffle
                        ? 'text-[#6D38C5] dark:text-[#C4B5FD]'
                        : 'text-[#675C80] dark:text-[#9E95B5]'
                    }`}
                  >
                    <Shuffle className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={onPrev}
                    aria-label="Morceau précédent"
                    className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-full text-[#161224] dark:text-[#F8F7FC] hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer"
                  >
                    <SkipBack className="w-6 h-6 fill-current" />
                  </button>

                  <button
                    type="button"
                    onClick={onTogglePlay}
                    aria-label={isPlaying ? 'Pause' : 'Lecture'}
                    className="w-16 h-16 rounded-full bg-[#6D38C5] hover:bg-[#5B2BB0] dark:bg-[#C4B5FD] dark:hover:bg-[#D5C8FE] text-white dark:text-[#0E0B16] flex items-center justify-center shadow-xl transition-transform active:scale-95 cursor-pointer"
                  >
                    {isPlaying ? (
                      <Pause className="w-7 h-7 fill-current" />
                    ) : (
                      <Play className="w-7 h-7 fill-current ml-0.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={onNext}
                    aria-label="Morceau suivant"
                    className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-full text-[#161224] dark:text-[#F8F7FC] hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer"
                  >
                    <SkipForward className="w-6 h-6 fill-current" />
                  </button>

                  <button
                    type="button"
                    onClick={onCycleRepeat}
                    aria-label="Mode répétition"
                    className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full cursor-pointer ${
                      repeat !== 'off'
                        ? 'text-[#6D38C5] dark:text-[#C4B5FD]'
                        : 'text-[#675C80] dark:text-[#9E95B5]'
                    }`}
                  >
                    {repeat === 'one' ? (
                      <Repeat1 className="w-5 h-5" />
                    ) : (
                      <Repeat className="w-5 h-5" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* À SUIVRE Bottom Card */}
            {!showFullQueue && (
              <div className="max-w-md mx-auto w-full rounded-2xl bg-[#F2ECFC] dark:bg-[#171324] border border-[#E3DAF4] dark:border-white/8 p-3.5">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-semibold tracking-wider uppercase text-[#675C80] dark:text-[#9E95B5]">
                    À suivre
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowFullQueue(true)}
                    aria-label="Ouvrir la file d'attente"
                    className="text-[#675C80] dark:text-[#9E95B5] hover:text-[#161224] dark:hover:text-white cursor-pointer"
                  >
                    <ListMusic className="w-4 h-4" />
                  </button>
                </div>
                {nextInQueue ? (
                  <button
                    type="button"
                    onClick={() => onSelectQueueTrack(nextInQueue)}
                    className="w-full flex items-center gap-3 text-left cursor-pointer group"
                  >
                    <TrackArtwork track={nextInQueue} className="w-10 h-10 rounded-xl" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold truncate group-hover:text-[#6D38C5] dark:group-hover:text-[#C4B5FD]">
                        {nextInQueue.title}
                      </p>
                      <p className="text-xs text-[#675C80] dark:text-[#9E95B5] truncate">
                        {nextInQueue.artist}
                      </p>
                    </div>
                    <span className="font-mono-nums text-xs text-[#675C80] dark:text-[#9E95B5]">
                      {formatDuration(nextInQueue.durationSeconds)}
                    </span>
                  </button>
                ) : (
                  <p className="text-xs text-[#675C80] dark:text-[#9E95B5]">
                    Fin de la file d&apos;attente
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mobile Floating Mini-Player + Desktop Bottom Bar */}
      <div className="fixed bottom-[68px] lg:bottom-0 left-3 right-3 lg:left-0 lg:right-0 z-40">
        {/* Mobile Floating Mini-Player Card (matches Screen 1) */}
        <div className="lg:hidden rounded-2xl overflow-hidden bg-[#ECE4FA]/95 dark:bg-[#1E192D]/95 backdrop-blur-xl border border-[#DDD2F5] dark:border-white/10 shadow-xl">
          <div className="h-0.5 w-full bg-[#D8CEEA] dark:bg-white/10">
            <div
              className="h-full bg-[#6D38C5] dark:bg-[#C4B5FD]"
              style={{width: `${progressPct}%`}}
            />
          </div>
          <div className="px-3 py-2 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
            >
              <TrackArtwork track={currentTrack} className="w-10 h-10 rounded-xl" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#161224] dark:text-[#F8F7FC] truncate">
                  {currentTrack.title}
                </p>
                <p className="text-xs text-[#675C80] dark:text-[#9E95B5] truncate">
                  {currentTrack.artist}
                </p>
              </div>
            </button>
            <div className="flex items-center gap-1.5 shrink-0">
              {isVideo && (
                <button
                  type="button"
                  onClick={() => setExpanded(true)}
                  className="min-h-[34px] px-2.5 rounded-xl bg-[#6D38C5] dark:bg-[#C4B5FD] text-white dark:text-[#0E0B16] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Film className="w-3 h-3" />
                  <span>Clip</span>
                </button>
              )}
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Pause' : 'Lecture'}
                className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-[#161224] dark:text-[#F8F7FC] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
              >
                {isPlaying ? (
                  <Pause className="w-5 h-5 fill-current" />
                ) : (
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Desktop Full-Width Bottom Bar */}
        <div className="hidden lg:block bg-[#FAF8FF]/95 dark:bg-[#120F1D]/95 backdrop-blur-xl border-t border-[#E3DAF4] dark:border-white/10">
          <div className="max-w-screen-2xl mx-auto px-6 h-20 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 w-72 min-w-0">
              <button
                type="button"
                onClick={() => setExpanded(true)}
                className="flex items-center gap-3 min-w-0 text-left cursor-pointer group"
              >
                <TrackArtwork track={currentTrack} className="w-12 h-12 rounded-xl" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#161224] dark:text-[#F8F7FC] truncate group-hover:text-[#6D38C5] dark:group-hover:text-[#C4B5FD]">
                    {currentTrack.title}
                  </p>
                  <p className="text-xs text-[#675C80] dark:text-[#9E95B5] truncate">
                    {currentTrack.artist}
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => onToggleLike(currentTrack)}
                aria-label="Favori"
                className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg cursor-pointer shrink-0 ${
                  currentTrack.liked
                    ? 'text-[#6D38C5] dark:text-[#C4B5FD]'
                    : 'text-[#8A7FA3] hover:text-[#161224] dark:hover:text-white'
                }`}
              >
                <Heart className={`w-4 h-4 ${currentTrack.liked ? 'fill-current' : ''}`} />
              </button>
            </div>

            <div className="flex flex-col items-center flex-1 max-w-xl gap-1.5">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onToggleShuffle}
                  aria-label="Aléatoire"
                  className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg cursor-pointer ${
                    shuffle
                      ? 'text-[#6D38C5] dark:text-[#C4B5FD]'
                      : 'text-[#675C80] dark:text-[#9E95B5]'
                  }`}
                >
                  <Shuffle className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onPrev}
                  aria-label="Précédent"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#161224] dark:text-[#F8F7FC] cursor-pointer"
                >
                  <SkipBack className="w-4 h-4 fill-current" />
                </button>
                <button
                  type="button"
                  onClick={onTogglePlay}
                  aria-label={isPlaying ? 'Pause' : 'Lecture'}
                  className="w-10 h-10 rounded-full bg-[#6D38C5] hover:bg-[#5B2BB0] dark:bg-[#C4B5FD] dark:hover:bg-[#D5C8FE] text-white dark:text-[#0E0B16] flex items-center justify-center transition-colors cursor-pointer"
                >
                  {isPlaying ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={onNext}
                  aria-label="Suivant"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#161224] dark:text-[#F8F7FC] cursor-pointer"
                >
                  <SkipForward className="w-4 h-4 fill-current" />
                </button>
                <button
                  type="button"
                  onClick={onCycleRepeat}
                  aria-label="Répéter"
                  className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg cursor-pointer ${
                    repeat !== 'off'
                      ? 'text-[#6D38C5] dark:text-[#C4B5FD]'
                      : 'text-[#675C80] dark:text-[#9E95B5]'
                  }`}
                >
                  {repeat === 'one' ? (
                    <Repeat1 className="w-4 h-4" />
                  ) : (
                    <Repeat className="w-4 h-4" />
                  )}
                </button>
              </div>

              <div className="w-full flex items-center gap-2.5">
                <span className="font-mono-nums text-[11px] text-[#675C80] dark:text-[#9E95B5] w-10 text-right">
                  {formatDuration(currentTime)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={safeDuration}
                  step={0.5}
                  value={Math.min(currentTime, safeDuration)}
                  onChange={(e) => onSeek(Number(e.target.value))}
                  aria-label="Progression"
                  className="sillage-range flex-1"
                  style={{
                    background: `linear-gradient(to right, currentColor ${progressPct}%, rgba(138,127,163,0.28) ${progressPct}%)`,
                    color: '#7C3AED',
                    borderRadius: '9999px',
                    height: '4px',
                  }}
                />
                <span className="font-mono-nums text-[11px] text-[#675C80] dark:text-[#9E95B5] w-10">
                  {formatDuration(duration)}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 w-72 justify-end">
              <div className="flex items-center gap-2 w-32">
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-label={isMuted ? 'Réactiver le son' : 'Couper le son'}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#675C80] dark:text-[#9E95B5] cursor-pointer"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="w-4 h-4" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => onVolumeChange(Number(e.target.value))}
                  aria-label="Volume"
                  className="sillage-range flex-1"
                  style={{
                    background: `linear-gradient(to right, #7C3AED ${(isMuted ? 0 : volume) * 100}%, rgba(138,127,163,0.28) ${(isMuted ? 0 : volume) * 100}%)`,
                    borderRadius: '9999px',
                    height: '4px',
                  }}
                />
              </div>
              <button
                type="button"
                onClick={() => setExpanded(true)}
                className="min-h-[36px] px-3 rounded-xl bg-[#EFE8FA] dark:bg-[#1E192D] text-xs font-medium text-[#6D38C5] dark:text-[#C4B5FD] hover:opacity-85 cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
              >
                {isVideo && <Film className="w-3.5 h-3.5" />}
                <span>{isVideo ? 'Voir le clip' : 'En cours'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
