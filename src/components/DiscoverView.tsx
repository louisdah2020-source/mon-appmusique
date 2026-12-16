import React, {useEffect, useRef, useState} from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Link2,
  Loader2,
  LogOut,
  Music,
  Play,
  RefreshCw,
  Search,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import {exportTrackToDevice} from '../lib/audioImport';
import {formatBytes, isVideoTrack} from '../lib/format';
import {getYouTubeSessionHeaders} from '../lib/ytSession';
import type {
  AudioQualityFormat,
  DownloadTask,
  ExplorerSource,
  OfflineTrack,
  YouTubeResult,
} from '../types/music';

interface YouTubeAuthState {
  connected: boolean;
  hasServerCookie: boolean;
  pending: {
    verificationUrl: string;
    userCode: string;
    startedAt: number;
  } | null;
  error: string | null;
}

interface DiscoverViewProps {
  isOnline: boolean;
  tracks: OfflineTrack[];
  downloads: Record<string, DownloadTask>;
  onStartDownload: (item: YouTubeResult, format: AudioQualityFormat) => void;
  onPlaySavedResult: (item: YouTubeResult) => void;
  onImportFiles: (files: FileList | File[]) => Promise<void>;
  onGoToLibrary: () => void;
}

const YOUTUBE_SUGGESTIONS = [
  'Électro douce synthés',
  'Dream pop indie',
  'Lofi hip hop beats',
  'Ambient piano nocturne',
];

const AUDIUS_SUGGESTIONS = [
  'Lofi beats',
  'Synthwave',
  'House chill',
  'Ambient piano',
];

export const DiscoverView: React.FC<DiscoverViewProps> = ({
  isOnline,
  tracks,
  downloads,
  onStartDownload,
  onPlaySavedResult,
  onImportFiles,
  onGoToLibrary,
}) => {
  const [source, setSource] = useState<ExplorerSource>('youtube');
  const [query, setQuery] = useState('');
  const [format, setFormat] = useState<AudioQualityFormat>('mp4');
  const [results, setResults] = useState<YouTubeResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [previewItem, setPreviewItem] = useState<YouTubeResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [ytAuth, setYtAuth] = useState<YouTubeAuthState>({
    connected: false,
    hasServerCookie: false,
    pending: null,
    error: null,
  });
  const [startingAuth, setStartingAuth] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const fetchAuthStatus = async () => {
    try {
      const res = await fetch('/api/youtube/auth/status', {
        credentials: 'include',
        headers: getYouTubeSessionHeaders(),
      });
      if (!res.ok) return;
      const data = (await res.json()) as YouTubeAuthState;
      setYtAuth(data);
    } catch {
      // Ignore offline status poll error
    }
  };

  useEffect(() => {
    if (!isOnline) return;
    void fetchAuthStatus();
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void fetchAuthStatus();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [isOnline]);

  useEffect(() => {
    if (!ytAuth.pending || !isOnline) return;
    const timer = window.setInterval(() => {
      void fetchAuthStatus();
    }, 2500);
    return () => window.clearInterval(timer);
  }, [ytAuth.pending, isOnline]);

  const handleStartYouTubeAuth = async (force = false) => {
    setStartingAuth(true);
    try {
      const res = await fetch('/api/youtube/auth/start', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...getYouTubeSessionHeaders(),
        },
        body: JSON.stringify({force}),
      });
      const data = (await res.json()) as YouTubeAuthState & {error?: string};
      if (!res.ok) {
        setYtAuth((prev) => ({
          ...prev,
          error: data.error || 'Impossible de lancer la connexion YouTube.',
        }));
      } else {
        setYtAuth((prev) => ({
          ...prev,
          connected: Boolean(data.connected),
          pending: data.pending || null,
          error: null,
        }));
      }
    } catch {
      setYtAuth((prev) => ({
        ...prev,
        error: 'Erreur réseau lors de la connexion YouTube.',
      }));
    } finally {
      setStartingAuth(false);
    }
  };

  const handleLogoutYouTube = async () => {
    try {
      await fetch('/api/youtube/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: getYouTubeSessionHeaders(),
      });
      setYtAuth((prev) => ({
        ...prev,
        connected: false,
        pending: null,
        error: null,
      }));
    } catch {
      // Ignore
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const audiusTrackMap = new Map(
    tracks
      .filter((t) => t.source === 'audius' && t.audioBlob)
      .map((t) => [t.id.replace(/^audius-/, ''), t]),
  );
  const youtubeTrackMap = new Map(
    tracks
      .filter((t) => Boolean(t.youtubeId))
      .map((t) => [t.youtubeId!, t]),
  );

  const offlineCount = tracks.filter((t) => Boolean(t.audioBlob)).length;
  const isYtReadyOffline = ytAuth.connected || ytAuth.hasServerCookie;

  const executeSearch = async (searchTerm: string, targetSource: ExplorerSource = source) => {
    const trimmed = searchTerm.trim();
    if (!trimmed) return;
    setLoading(true);
    setSearchError(null);
    setHasSearched(true);
    setPreviewItem(null);

    const endpoint =
      targetSource === 'audius'
        ? `/api/audius/search?q=${encodeURIComponent(trimmed)}`
        : `/api/youtube/search?q=${encodeURIComponent(trimmed)}`;

    try {
      const res = await fetch(endpoint);
      const data = (await res.json()) as {results?: YouTubeResult[]; error?: string};
      if (!res.ok) {
        throw new Error(data.error || 'La recherche a échoué.');
      }
      setResults(data.results || []);
    } catch (err) {
      setSearchError(
        err instanceof Error ? err.message : 'Erreur réseau lors de la recherche.',
      );
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void executeSearch(query, source);
  };

  const handleSwitchSource = (next: ExplorerSource) => {
    setSource(next);
    setSearchError(null);
    setPreviewItem(null);
    if (query.trim()) {
      void executeSearch(query, next);
    } else {
      setResults([]);
      setHasSearched(false);
    }
  };

  const activeDownloads = Object.values(downloads).filter(
    (d) => d.status === 'downloading' || d.status === 'saving' || d.status === 'error',
  );

  const suggestions = source === 'youtube' ? YOUTUBE_SUGGESTIONS : AUDIUS_SUGGESTIONS;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#161224] dark:text-[#F8F7FC]">
            Explorer
          </h1>
          <p className="mt-1 text-sm text-[#675C80] dark:text-[#9E95B5]">
            {source === 'youtube'
              ? 'Recherchez un clip ou collez un lien YouTube pour le télécharger en vidéo MP4 hors-ligne.'
              : 'Catalogue libre MP3 téléchargeable instantanément sans connexion.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EFE8FA] dark:bg-[#171324] border border-[#E3DAF4] dark:border-white/8">
            <button
              type="button"
              onClick={() => handleSwitchSource('youtube')}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                source === 'youtube'
                  ? 'bg-white dark:bg-[#26203B] text-[#6D38C5] dark:text-[#C4B5FD] shadow-sm'
                  : 'text-[#675C80] dark:text-[#9E95B5]'
              }`}
            >
              YouTube
            </button>
            <button
              type="button"
              onClick={() => handleSwitchSource('audius')}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                source === 'audius'
                  ? 'bg-white dark:bg-[#26203B] text-[#6D38C5] dark:text-[#C4B5FD] shadow-sm'
                  : 'text-[#675C80] dark:text-[#9E95B5]'
              }`}
            >
              MP3 Hors-ligne
            </button>
          </div>

          {source === 'youtube' && (
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EFE8FA] dark:bg-[#171324] border border-[#E3DAF4] dark:border-white/8">
              <button
                type="button"
                onClick={() => setFormat('mp4')}
                className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  format === 'mp4'
                    ? 'bg-white dark:bg-[#26203B] text-[#6D38C5] dark:text-[#C4B5FD] shadow-sm'
                    : 'text-[#675C80] dark:text-[#9E95B5]'
                }`}
              >
                Clip MP4
              </button>
              <button
                type="button"
                onClick={() => setFormat('m4a')}
                className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  format === 'm4a'
                    ? 'bg-white dark:bg-[#26203B] text-[#161224] dark:text-[#F8F7FC] shadow-sm'
                    : 'text-[#675C80] dark:text-[#9E95B5]'
                }`}
              >
                M4A
              </button>
              <button
                type="button"
                onClick={() => setFormat('mp3')}
                className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  format === 'mp3'
                    ? 'bg-white dark:bg-[#26203B] text-[#161224] dark:text-[#F8F7FC] shadow-sm'
                    : 'text-[#675C80] dark:text-[#9E95B5]'
                }`}
              >
                MP3
              </button>
            </div>
          )}
        </div>
      </div>

      {/* YouTube OAuth Device Connection Card for Offline Downloads */}
      {source === 'youtube' && isOnline && (
        <div className="rounded-2xl bg-[#F2ECFC] dark:bg-[#171324] border border-[#E3DAF4] dark:border-white/10 p-4">
          {isYtReadyOffline ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs sm:text-sm">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <span className="font-medium text-[#161224] dark:text-[#F8F7FC]">
                  YouTube connecté — Téléchargement hors-ligne actif ({format === 'mp4' ? 'Clip MP4' : format.toUpperCase()})
                </span>
              </div>
              {ytAuth.connected && (
                <button
                  type="button"
                  onClick={() => void handleLogoutYouTube()}
                  className="text-xs text-[#675C80] dark:text-[#9E95B5] hover:text-rose-500 inline-flex items-center gap-1 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Déconnecter</span>
                </button>
              )}
            </div>
          ) : ytAuth.pending ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[#161224] dark:text-[#F8F7FC]">
                  Validation YouTube requise (1 seule fois)
                </p>
                <span className="inline-flex items-center gap-1.5 text-xs text-[#6D38C5] dark:text-[#C4B5FD]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>En attente de confirmation...</span>
                </span>
              </div>
              <p className="text-xs text-[#675C80] dark:text-[#9E95B5]">
                1. Copiez ce code, ouvrez le lien Google ci-dessous et entrez le code pour autoriser DNL à télécharger vos morceaux YouTube hors-ligne :
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="px-3.5 py-2 rounded-xl bg-white dark:bg-[#0B0913] border border-[#D8C8F6] dark:border-[#C4B5FD]/30 font-mono-nums text-sm font-bold tracking-wider text-[#6D38C5] dark:text-[#C4B5FD]">
                  {ytAuth.pending.userCode}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyCode(ytAuth.pending!.userCode)}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#221C35] border border-[#E3DAF4] dark:border-white/10 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedCode ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Copié</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copier le code</span>
                    </>
                  )}
                </button>
                <a
                  href={ytAuth.pending.verificationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#6D38C5] dark:bg-[#C4B5FD] text-white dark:text-[#0E0B16] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Ouvrir google.com/device</span>
                </a>
                <button
                  type="button"
                  onClick={() => void fetchAuthStatus()}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#221C35] border border-[#E3DAF4] dark:border-white/10 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>J&apos;ai validé</span>
                </button>
                <button
                  type="button"
                  disabled={startingAuth}
                  onClick={() => void handleStartYouTubeAuth(true)}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs text-[#675C80] dark:text-[#9E95B5] hover:underline cursor-pointer disabled:opacity-50"
                >
                  Nouveau code
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-[#161224] dark:text-[#F8F7FC]">
                  Activer le téléchargement YouTube hors-ligne
                </p>
                <p className="text-xs text-[#675C80] dark:text-[#9E95B5]">
                  YouTube bloque les téléchargements anonymes depuis ce serveur. Connectez votre compte une seule fois pour télécharger vos clips en {format === 'mp4' ? 'MP4 vidéo' : format.toUpperCase()} hors-ligne.
                </p>
                {ytAuth.error && (
                  <p className="text-xs text-rose-500 pt-1">{ytAuth.error}</p>
                )}
              </div>
              <button
                type="button"
                disabled={startingAuth}
                onClick={() => void handleStartYouTubeAuth(false)}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#6D38C5] hover:bg-[#5B2BB0] dark:bg-[#C4B5FD] dark:hover:bg-[#D5C8FE] text-white dark:text-[#0E0B16] text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {startingAuth ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Link2 className="w-4 h-4" />
                )}
                <span>Connecter YouTube</span>
              </button>
            </div>
          )}
        </div>
      )}

      {!isOnline && (
        <div className="rounded-2xl bg-[#ECE4FA] dark:bg-[#1C162B] border border-[#D8C8F6] dark:border-[#C4B5FD]/25 p-4 flex items-start gap-3">
          <WifiOff className="w-5 h-5 text-[#6D38C5] dark:text-[#C4B5FD] shrink-0 mt-0.5" />
          <div className="text-sm">
            <p className="font-semibold text-[#161224] dark:text-[#F8F7FC]">
              Mode hors-ligne actif
            </p>
            <p className="text-[#675C80] dark:text-[#9E95B5] mt-0.5">
              La recherche nécessite Internet, mais vos {offlineCount} morceaux téléchargés sont prêts à être écoutés dans Bibliothèque.
            </p>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#8A7FA3] dark:text-[#72688A] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              source === 'youtube'
                ? 'Artiste, titre ou lien https://youtube.com/watch?v=...'
                : 'Rechercher un morceau, artiste ou style en MP3 hors-ligne...'
            }
            aria-label="Rechercher de la musique"
            disabled={!isOnline}
            className="w-full min-h-[48px] pl-11 pr-4 rounded-2xl bg-white dark:bg-[#151221] border border-[#E3DAF4] dark:border-white/10 text-sm text-[#161224] dark:text-[#F8F7FC] placeholder:text-[#8A7FA3] dark:placeholder:text-[#72688A] focus:outline-none focus:border-[#6D38C5] dark:focus:border-[#C4B5FD] disabled:opacity-50"
          />
        </div>
        <button
          type="submit"
          disabled={!isOnline || loading || !query.trim()}
          className="min-h-[48px] px-6 py-2.5 rounded-2xl bg-[#6D38C5] hover:bg-[#5B2BB0] dark:bg-[#C4B5FD] dark:hover:bg-[#D5C8FE] text-white dark:text-[#0E0B16] text-sm font-semibold disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center justify-center gap-2"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Recherche...</span>
            </>
          ) : (
            <span>Rechercher</span>
          )}
        </button>
      </form>

      {previewItem && previewItem.source !== 'audius' && isOnline && (
        <div className="rounded-2xl bg-white dark:bg-[#151221] border border-[#E3DAF4] dark:border-white/10 p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">{previewItem.title}</p>
              <p className="text-xs text-[#675C80] dark:text-[#9E95B5] truncate">
                Aperçu en ligne · {previewItem.artist}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPreviewItem(null)}
              aria-label="Fermer l'aperçu"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl bg-[#EFE8FA] dark:bg-[#221C35] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="aspect-video w-full max-h-64 rounded-xl overflow-hidden bg-black">
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(previewItem.id)}?autoplay=1`}
              title={previewItem.title}
              allow="autoplay; encrypted-media"
              allowFullScreen
              className="w-full h-full border-0"
            />
          </div>
        </div>
      )}

      {!hasSearched && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-[#675C80] dark:text-[#9E95B5] mr-1">
              Idées :
            </span>
            {suggestions.map((term) => (
              <button
                key={term}
                type="button"
                disabled={!isOnline}
                onClick={() => {
                  setQuery(term);
                  void executeSearch(term, source);
                }}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#F2ECFC] dark:bg-[#171324] border border-[#E3DAF4] dark:border-white/8 text-xs text-[#161224] dark:text-[#F8F7FC] hover:border-[#6D38C5]/50 dark:hover:border-[#C4B5FD]/40 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-45"
              >
                {term}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#171324] border border-[#E3DAF4] dark:border-white/10 text-xs font-medium text-[#161224] dark:text-[#F8F7FC] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5 text-[#6D38C5] dark:text-[#C4B5FD]" />
            <span>Importer depuis l&apos;appareil</span>
          </button>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,video/mp4,video/webm,.mp3,.m4a,.wav,.ogg,.flac,.aac,.webm,.opus,.mp4,.mov,.m4v"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void onImportFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {activeDownloads.length > 0 && (
        <div className="space-y-2">
          {activeDownloads.map((task) => (
            <div
              key={task.videoId}
              className="rounded-2xl bg-[#F2ECFC] dark:bg-[#171324] border border-[#E3DAF4] dark:border-white/10 p-4"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#161224] dark:text-[#F8F7FC] truncate">
                    {task.title}
                  </p>
                  <p className="text-xs text-[#675C80] dark:text-[#9E95B5] mt-0.5">
                    {task.status === 'error'
                      ? task.errorMessage
                      : task.status === 'saving'
                        ? 'Enregistrement dans votre appareil...'
                        : `Téléchargement · ${formatBytes(task.bytesLoaded)}${
                            task.bytesTotal > 0 ? ` / ${formatBytes(task.bytesTotal)}` : ''
                          }`}
                  </p>
                </div>

                {task.status === 'error' ? (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#241E36] border border-[#E3DAF4] dark:border-white/10 text-xs font-medium text-[#161224] dark:text-[#F8F7FC] whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#6D38C5] dark:text-[#C4B5FD]" />
                    <span>Importer audio</span>
                  </button>
                ) : (
                  <span className="font-mono-nums text-xs font-semibold text-[#6D38C5] dark:text-[#C4B5FD] shrink-0">
                    {task.progress}%
                  </span>
                )}
              </div>

              {task.status !== 'error' && (
                <div className="mt-2.5 h-1.5 w-full rounded-full bg-[#DDD2F5] dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-[#6D38C5] dark:bg-[#C4B5FD] transition-[width] duration-150"
                    style={{width: `${Math.max(4, task.progress)}%`}}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {searchError && (
        <div className="rounded-2xl bg-rose-500/10 border border-rose-500/25 p-4 flex items-start gap-3 text-sm text-rose-700 dark:text-rose-200">
          <AlertCircle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
          <p>{searchError}</p>
        </div>
      )}

      {loading && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {Array.from({length: 6}).map((_, i) => (
            <div
              key={i}
              className="rounded-2xl bg-[#F2ECFC] dark:bg-[#151221] border border-[#E3DAF4] dark:border-white/8 p-3 flex items-center gap-3 animate-pulse"
            >
              <div className="w-24 h-16 rounded-xl bg-[#E3DAF4] dark:bg-white/10 shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-4 bg-[#E3DAF4] dark:bg-white/10 rounded w-3/4" />
                <div className="h-3 bg-[#E3DAF4] dark:bg-white/10 rounded w-1/2" />
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && results.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {results.map((item) => {
            const savedTrack =
              item.source === 'audius'
                ? audiusTrackMap.get(item.id)
                : youtubeTrackMap.get(item.id);
            const hasOfflineMedia = Boolean(savedTrack?.audioBlob);
            const savedIsVideo = savedTrack ? isVideoTrack(savedTrack) : false;
            const needsClipUpgrade =
              item.source !== 'audius' &&
              format === 'mp4' &&
              hasOfflineMedia &&
              !savedIsVideo;
            const task = downloads[item.id];
            const isBusy =
              task?.status === 'downloading' || task?.status === 'saving';

            return (
              <div
                key={`${item.source || 'youtube'}-${item.id}`}
                className="rounded-2xl bg-white dark:bg-[#151221] border border-[#E3DAF4] dark:border-white/8 p-3 flex items-center gap-3.5 hover:border-[#6D38C5]/40 dark:hover:border-[#C4B5FD]/30 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (item.source === 'audius') {
                      if (hasOfflineMedia) {
                        onPlaySavedResult(item);
                      } else if (!isBusy && isOnline) {
                        onStartDownload(item, 'mp3');
                      }
                    } else {
                      setPreviewItem(item);
                    }
                  }}
                  aria-label={
                    item.source === 'audius'
                      ? `Télécharger et écouter ${item.title}`
                      : `Aperçu de ${item.title}`
                  }
                  className="relative w-20 h-16 sm:w-24 sm:h-16 rounded-xl overflow-hidden bg-[#EFE8FA] dark:bg-[#1E192D] shrink-0 group cursor-pointer flex items-center justify-center"
                >
                  <Music className="w-6 h-6 text-[#6D38C5]/45 dark:text-[#C4B5FD]/45" />
                  <img
                    src={item.thumbnailUrl}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <span className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                    <Play className="w-5 h-5 fill-current" />
                  </span>
                  <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/75 font-mono-nums text-[10px] font-medium text-white">
                    {item.durationText}
                  </span>
                </button>

                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[#161224] dark:text-[#F8F7FC] line-clamp-2 leading-snug">
                    {item.title}
                  </p>
                  <p className="mt-1 text-xs text-[#675C80] dark:text-[#9E95B5] truncate flex items-center gap-1.5">
                    <span className="truncate">{item.artist}</span>
                    {item.viewsText && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="shrink-0">{item.viewsText}</span>
                      </>
                    )}
                  </p>
                </div>

                <div className="shrink-0 flex items-center gap-1.5">
                  {isBusy ? (
                    <div className="min-h-[40px] px-3 py-2 rounded-xl bg-[#EFE8FA] dark:bg-[#1E192D] text-[#6D38C5] dark:text-[#C4B5FD] text-xs font-mono-nums font-semibold flex items-center gap-1.5 whitespace-nowrap">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{task.progress}%</span>
                    </div>
                  ) : hasOfflineMedia && savedTrack ? (
                    <>
                      {needsClipUpgrade ? (
                        <button
                          type="button"
                          disabled={!isOnline}
                          onClick={() => onStartDownload(item, 'mp4')}
                          title="Télécharger le clip vidéo MP4"
                          aria-label={`Télécharger le clip ${item.title} en MP4`}
                          className="min-h-[40px] px-3 py-2 rounded-xl bg-[#ECE4FA] hover:bg-[#6D38C5] hover:text-white dark:bg-[#231D36] dark:hover:bg-[#C4B5FD] dark:hover:text-[#0E0B16] text-[#6D38C5] dark:text-[#C4B5FD] text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-40"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Clip MP4</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => exportTrackToDevice(savedTrack)}
                          title={`Enregistrer le fichier ${savedTrack.format.toUpperCase()} sur votre appareil`}
                          aria-label={`Enregistrer ${item.title} sur l'appareil`}
                          className="min-h-[40px] min-w-[40px] px-2.5 py-2 rounded-xl bg-[#EFE8FA] hover:bg-[#E2D6F8] dark:bg-[#231D36] dark:hover:bg-[#2F2748] text-[#6D38C5] dark:text-[#C4B5FD] text-xs font-semibold transition-colors flex items-center justify-center cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onPlaySavedResult(item)}
                        className="min-h-[40px] px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-500/25 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>{savedIsVideo ? 'Regarder' : 'Écouter'}</span>
                      </button>
                    </>
                  ) : savedTrack ? (
                    <>
                      <button
                        type="button"
                        disabled={!isOnline}
                        onClick={() => onStartDownload(item, format)}
                        title="Télécharger hors-ligne"
                        aria-label={`Télécharger ${item.title} hors-ligne`}
                        className="min-h-[40px] min-w-[40px] px-2.5 py-2 rounded-xl bg-[#ECE4FA] hover:bg-[#6D38C5] hover:text-white dark:bg-[#231D36] dark:hover:bg-[#C4B5FD] dark:hover:text-[#0E0B16] text-[#6D38C5] dark:text-[#C4B5FD] text-xs font-semibold transition-colors flex items-center justify-center cursor-pointer disabled:opacity-40"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onPlaySavedResult(item)}
                        className="min-h-[40px] px-3 py-2 rounded-xl bg-[#EFE8FA] dark:bg-[#231D36] text-[#161224] dark:text-[#F8F7FC] text-xs font-semibold hover:opacity-85 transition-opacity flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Écouter</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={!isOnline}
                      onClick={() => onStartDownload(item, item.source === 'audius' ? 'mp3' : format)}
                      aria-label={`Télécharger ${item.title} hors-ligne`}
                      className="min-h-[40px] px-3 py-2 rounded-xl bg-[#ECE4FA] hover:bg-[#6D38C5] hover:text-white dark:bg-[#231D36] dark:hover:bg-[#C4B5FD] dark:hover:text-[#0E0B16] text-[#6D38C5] dark:text-[#C4B5FD] text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-40"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{item.source !== 'audius' && format === 'mp4' ? 'Clip MP4' : 'Hors-ligne'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!loading && hasSearched && !searchError && results.length === 0 && (
        <div className="rounded-2xl bg-[#F2ECFC] dark:bg-[#151221] border border-[#E3DAF4] dark:border-white/8 p-10 text-center space-y-3">
          <p className="text-sm text-[#675C80] dark:text-[#9E95B5]">
            Aucun résultat trouvé.
          </p>
        </div>
      )}

      {(offlineCount > 0 || youtubeTrackMap.size > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#F2ECFC] dark:bg-[#171324] border border-[#E3DAF4] dark:border-white/8 px-4 py-3 text-xs text-[#675C80] dark:text-[#9E95B5]">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>
              {offlineCount} {offlineCount > 1 ? 'morceaux téléchargés hors-ligne' : 'morceau téléchargé hors-ligne'} dans votre bibliothèque.
            </span>
          </div>
          <button
            type="button"
            onClick={onGoToLibrary}
            className="font-semibold text-[#6D38C5] dark:text-[#C4B5FD] hover:underline cursor-pointer whitespace-nowrap"
          >
            Ouvrir la bibliothèque
          </button>
        </div>
      )}
    </div>
  );
};
