import React, {useCallback, useEffect, useState} from 'react';
import {
  Bell,
  Home,
  Library,
  RefreshCw,
  Search,
  Settings,
  WifiOff,
  X,
} from 'lucide-react';
import {DiscoverView} from './components/DiscoverView';
import {HomeView} from './components/HomeView';
import {LibraryView} from './components/LibraryView';
import {PlayerBar} from './components/PlayerBar';
import {PWAInstallButton} from './components/PWAInstallButton';
import {SettingsAppearanceView} from './components/SettingsAppearanceView';
import {SillageLogo} from './components/SillageLogo';
import {useAudioPlayer} from './hooks/useAudioPlayer';
import {useOnlineStatus} from './hooks/useOnlineStatus';
import {
  attachAudioFileToTrack,
  downloadAudiusTrack,
  downloadYouTubeTrack,
  importLocalAudioFiles,
  saveYouTubeStreamTrack,
} from './lib/audioImport';
import {applyAppUpdate, subscribePWAUpdate} from './lib/pwaUpdate';
import {isVideoTrack} from './lib/format';
import {
  clearAllTracks,
  DEFAULT_COVERS,
  deletePlaylist,
  deleteTrack,
  getAllPlaylists,
  getAllTracks,
  savePlaylist,
  updateTrack,
} from './lib/db';
import type {
  AudioQualityFormat,
  DownloadTask,
  NavTab,
  OfflinePlaylist,
  OfflineTrack,
  ThemeMode,
  YouTubeResult,
} from './types/music';

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: React.ComponentType<{className?: string}>;
}> = [
  {id: 'home', label: 'Accueil', icon: Home},
  {id: 'explore', label: 'Explorer', icon: Search},
  {id: 'library', label: 'Bibliothèque', icon: Library},
];

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('sillage-theme');
    return saved === 'light' ? 'light' : 'dark';
  });
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [showSettings, setShowSettings] = useState(false);
  const [showDownloadsPanel, setShowDownloadsPanel] = useState(false);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);

  const [tracks, setTracks] = useState<OfflineTrack[]>([]);
  const [playlists, setPlaylists] = useState<OfflinePlaylist[]>([]);
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(true);
  const [downloads, setDownloads] = useState<Record<string, DownloadTask>>({});
  const [toast, setToast] = useState<string | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [dismissedUpdateBanner, setDismissedUpdateBanner] = useState(false);

  const isOnline = useOnlineStatus();

  useEffect(() => subscribePWAUpdate((ready) => {
    setUpdateAvailable(ready);
    if (ready) setDismissedUpdateBanner(false);
  }), []);

  // Sync Tailwind .dark class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('sillage-theme', theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#0B0913' : '#FAF8FF');
    }
  }, [theme]);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const handleTrackPlayCount = useCallback((trackId: string) => {
    setTracks((prev) =>
      prev.map((t) => {
        if (t.id !== trackId) return t;
        const nextCount = t.playCount + 1;
        void updateTrack(trackId, {playCount: nextCount});
        return {...t, playCount: nextCount};
      }),
    );
  }, []);

  const player = useAudioPlayer({
    onTrackEndedCount: handleTrackPlayCount,
  });

  useEffect(() => {
    let active = true;
    Promise.all([getAllTracks(), getAllPlaylists()])
      .then(([loadedTracks, loadedPlaylists]) => {
        if (!active) return;
        setTracks(loadedTracks);
        setPlaylists(loadedPlaylists);
      })
      .finally(() => {
        if (active) setIsLoadingLibrary(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (player.currentTrack) {
        e.preventDefault();
        player.togglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [player]);

  const handleToggleLike = useCallback(async (track: OfflineTrack) => {
    const nextLiked = !track.liked;
    setTracks((prev) =>
      prev.map((t) => (t.id === track.id ? {...t, liked: nextLiked} : t)),
    );
    await updateTrack(track.id, {liked: nextLiked});
  }, []);

  const handleDeleteTrack = useCallback(
    async (trackId: string) => {
      await deleteTrack(trackId);
      setTracks((prev) => {
        const next = prev.filter((t) => t.id !== trackId);
        player.syncLibrary(next);
        return next;
      });
      setPlaylists((prev) =>
        prev.map((pl) => ({
          ...pl,
          trackIds: pl.trackIds.filter((id) => id !== trackId),
        })),
      );
      showToast('Morceau supprimé du stockage hors-ligne.');
    },
    [player, showToast],
  );

  const handleClearAll = useCallback(async () => {
    await clearAllTracks();
    setTracks([]);
    player.syncLibrary([]);
    setPlaylists((prev) => prev.map((pl) => ({...pl, trackIds: []})));
    showToast('Stockage audio vidé.');
  }, [player, showToast]);

  const handleImportFiles = useCallback(
    async (files: FileList | File[]) => {
      const imported = await importLocalAudioFiles(files);
      if (imported.length === 0) {
        showToast('Aucun fichier audio compatible sélectionné.');
        return;
      }
      setTracks((prev) => [...imported, ...prev]);
      setActiveTab('library');
      setShowSettings(false);
      showToast(
        `${imported.length} ${imported.length > 1 ? 'morceaux importés' : 'morceau importé'} hors-ligne.`,
      );
    },
    [showToast],
  );

  const handleAttachAudioFile = useCallback(
    async (trackId: string, file: File) => {
      const updated = await attachAudioFileToTrack(trackId, file);
      if (!updated) return;
      setTracks((prev) => {
        const next = prev.map((t) => (t.id === trackId ? updated : t));
        player.syncLibrary(next);
        return next;
      });
      showToast(`« ${updated.title} » est maintenant disponible hors-ligne !`);
    },
    [player, showToast],
  );

  const handleStartDownload = useCallback(
    async (item: YouTubeResult, format: AudioQualityFormat) => {
      setDownloads((prev) => ({
        ...prev,
        [item.id]: {
          videoId: item.id,
          title: item.title,
          artist: item.artist,
          thumbnailUrl: item.thumbnailUrl,
          status: 'downloading',
          progress: 12,
          bytesLoaded: 0,
          bytesTotal: 0,
        },
      }));

      if (item.source === 'audius') {
        try {
          const saved = await downloadAudiusTrack(item, (loaded, total, pct) => {
            setDownloads((prev) => ({
              ...prev,
              [item.id]: {
                ...prev[item.id],
                status: pct >= 99 ? 'saving' : 'downloading',
                progress: Math.max(15, pct),
                bytesLoaded: loaded,
                bytesTotal: total,
              },
            }));
          });
          setTracks((prev) => {
            const withoutDup = prev.filter((t) => t.id !== saved.id);
            return [saved, ...withoutDup];
          });
          setDownloads((prev) => ({
            ...prev,
            [item.id]: {
              ...prev[item.id],
              status: 'done',
              progress: 100,
            },
          }));
          showToast(
          isVideoTrack(saved)
            ? `« ${saved.title} » (clip MP4) téléchargé hors-ligne.`
            : `« ${saved.title} » téléchargé hors-ligne.`,
        );
        } catch (err) {
          const e = err as Error;
          setDownloads((prev) => ({
            ...prev,
            [item.id]: {
              ...prev[item.id],
              status: 'error',
              progress: 0,
              errorMessage: e.message || 'Échec du téléchargement MP3.',
            },
          }));
        }
        return;
      }

      try {
        const saved = await downloadYouTubeTrack(item, format, (loaded, total, pct) => {
          setDownloads((prev) => ({
            ...prev,
            [item.id]: {
              ...prev[item.id],
              status: pct >= 99 ? 'saving' : 'downloading',
              progress: Math.max(15, pct),
              bytesLoaded: loaded,
              bytesTotal: total,
            },
          }));
        });

        setTracks((prev) => {
          const withoutDup = prev.filter((t) => t.id !== saved.id);
          return [saved, ...withoutDup];
        });
        setDownloads((prev) => ({
          ...prev,
          [item.id]: {
            ...prev[item.id],
            status: 'done',
            progress: 100,
          },
        }));
        showToast(
          isVideoTrack(saved)
            ? `« ${saved.title} » (clip MP4) téléchargé hors-ligne.`
            : `« ${saved.title} » téléchargé hors-ligne.`,
        );
      } catch (err) {
        const e = err as Error & {code?: string};
        const alreadySaved = tracks.some((t) => t.youtubeId === item.id);
        if (!alreadySaved && e.code === 'YOUTUBE_BOT_CHECK') {
          try {
            setDownloads((prev) => ({
              ...prev,
              [item.id]: {
                ...prev[item.id],
                status: 'saving',
                progress: 85,
              },
            }));
            const saved = await saveYouTubeStreamTrack(item);
            setTracks((prev) => {
              const withoutDup = prev.filter((t) => t.id !== saved.id);
              return [saved, ...withoutDup];
            });
            setDownloads((prev) => ({
              ...prev,
              [item.id]: {
                ...prev[item.id],
                status: 'done',
                progress: 100,
              },
            }));
            showToast(
              `« ${saved.title} » ajouté en ligne. Connectez YouTube en haut pour le télécharger hors-ligne.`,
            );
            return;
          } catch {
            // Fall through only if IndexedDB persistence itself failed
          }
        }
        setDownloads((prev) => ({
          ...prev,
          [item.id]: {
            ...prev[item.id],
            status: 'error',
            progress: 0,
            errorCode: e.code,
            errorMessage: e.message || 'Échec du téléchargement.',
          },
        }));
        showToast(e.message || 'Échec du téléchargement hors-ligne.');
      }
    },
    [showToast, tracks],
  );

  const handleRetryOfflineDownload = useCallback(
    async (track: OfflineTrack) => {
      if (!track.youtubeId) return;
      const item: YouTubeResult = {
        id: track.youtubeId,
        title: track.title,
        artist: track.artist,
        durationSeconds: track.durationSeconds,
        durationText: '',
        thumbnailUrl: `/api/youtube/thumbnail?id=${track.youtubeId}`,
        viewsText: '',
        source: 'youtube',
      };
      await handleStartDownload(item, 'mp4');
    },
    [handleStartDownload],
  );

  const handlePlaySavedResult = useCallback(
    (item: YouTubeResult) => {
      const target = tracks.find((t) =>
        item.source === 'audius'
          ? t.id === `audius-${item.id}`
          : t.youtubeId === item.id,
      );
      if (target) {
        player.playTrack(target, tracks);
      }
    },
    [tracks, player],
  );

  const handleCreatePlaylist = useCallback(
    async (name: string, description: string) => {
      const cover = DEFAULT_COVERS[playlists.length % DEFAULT_COVERS.length];
      const nextPl: OfflinePlaylist = {
        id: `pl-${crypto.randomUUID()}`,
        name,
        description,
        coverImage: cover,
        trackIds: [],
        createdAt: Date.now(),
      };
      await savePlaylist(nextPl);
      setPlaylists((prev) => [nextPl, ...prev]);
      showToast(`Playlist « ${name} » créée.`);
    },
    [playlists.length, showToast],
  );

  const handleDeletePlaylist = useCallback(async (playlistId: string) => {
    await deletePlaylist(playlistId);
    setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
  }, []);

  const handleAddTrackToPlaylist = useCallback(
    async (playlistId: string, trackId: string) => {
      const target = playlists.find((p) => p.id === playlistId);
      if (!target || target.trackIds.includes(trackId)) return;
      const updated: OfflinePlaylist = {
        ...target,
        trackIds: [...target.trackIds, trackId],
      };
      await savePlaylist(updated);
      setPlaylists((prev) => prev.map((p) => (p.id === playlistId ? updated : p)));
      showToast(`Ajouté à « ${target.name} ».`);
    },
    [playlists, showToast],
  );

  const handleRemoveTrackFromPlaylist = useCallback(
    async (playlistId: string, trackId: string) => {
      const target = playlists.find((p) => p.id === playlistId);
      if (!target) return;
      const updated: OfflinePlaylist = {
        ...target,
        trackIds: target.trackIds.filter((id) => id !== trackId),
      };
      await savePlaylist(updated);
      setPlaylists((prev) => prev.map((p) => (p.id === playlistId ? updated : p)));
    },
    [playlists],
  );

  const activeDownloadCount = Object.values(downloads).filter(
    (d) => d.status === 'downloading' || d.status === 'saving',
  ).length;
  const recentDownloads = Object.values(downloads).slice(-5).reverse();

  const hasPlayer = Boolean(player.currentTrack);

  return (
    <div className="min-h-screen bg-[#FAF8FF] text-[#161224] dark:bg-[#0B0913] dark:text-[#F8F7FC] flex flex-col lg:flex-row transition-colors duration-200">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-[#E3DAF4] dark:border-white/8 bg-[#F4EFFC] dark:bg-[#110E1B] sticky top-0 h-screen p-5">
        <div className="px-2">
          <SillageLogo />
        </div>

        <nav className="mt-8 space-y-1.5 flex-1" aria-label="Navigation principale">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = !showSettings && activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setShowSettings(false);
                  setSelectedPlaylistId(null);
                  setActiveTab(item.id);
                }}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl flex items-center gap-3 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#E5D9FA] text-[#6D38C5] dark:bg-[#221C35] dark:text-[#C4B5FD]'
                    : 'text-[#675C80] dark:text-[#9E95B5] hover:text-[#161224] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/[0.04]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setShowSettings(true)}
            className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl flex items-center gap-3 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showSettings
                ? 'bg-[#E5D9FA] text-[#6D38C5] dark:bg-[#221C35] dark:text-[#C4B5FD]'
                : 'text-[#675C80] dark:text-[#9E95B5] hover:text-[#161224] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/[0.04]'
            }`}
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span>Apparence</span>
          </button>
        </nav>

        <div className="space-y-3 pt-4 border-t border-[#E3DAF4] dark:border-white/8">
          {!isOnline && (
            <div className="rounded-xl bg-[#ECE4FA] dark:bg-[#1E192D] px-3 py-2.5 flex items-center gap-2 text-xs text-[#6D38C5] dark:text-[#C4B5FD]">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>Hors-ligne actif</span>
            </div>
          )}
          <PWAInstallButton />
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Top Header (matches Figma Screen 1: sillage. + Settings Gear + Bell) */}
        {!showSettings && (
          <header className="lg:hidden sticky top-0 z-30 h-16 px-4 flex items-center justify-between bg-[#FAF8FF]/90 dark:bg-[#0B0913]/90 backdrop-blur-md">
            <SillageLogo />

            <div className="flex items-center gap-2">
              {!isOnline && (
                <span
                  aria-label="Hors-ligne"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6D38C5] dark:text-[#C4B5FD] mr-1"
                >
                  <WifiOff className="w-3.5 h-3.5" />
                </span>
              )}
              <PWAInstallButton compact />
              <button
                type="button"
                onClick={() => setShowSettings(true)}
                aria-label="Réglages et apparence"
                className="w-10 h-10 rounded-full bg-[#EFE8FA] dark:bg-[#1A1626] text-[#161224] dark:text-[#F8F7FC] flex items-center justify-center hover:opacity-85 cursor-pointer"
              >
                <Settings className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowDownloadsPanel((v) => !v)}
                aria-label="Activité et téléchargements"
                className="relative w-10 h-10 rounded-full bg-[#EFE8FA] dark:bg-[#1A1626] text-[#161224] dark:text-[#F8F7FC] flex items-center justify-center hover:opacity-85 cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {activeDownloadCount > 0 && (
                  <span className="absolute top-2 right-2.5 w-2 h-2 rounded-full bg-[#6D38C5] dark:bg-[#C4B5FD]" />
                )}
              </button>
            </div>
          </header>
        )}

        {/* Activity / Downloads Drawer when clicking Bell */}
        {showDownloadsPanel && (
          <div className="fixed top-16 right-4 z-50 w-72 rounded-2xl bg-white dark:bg-[#1A1626] border border-[#E3DAF4] dark:border-white/10 shadow-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold">Téléchargements</h3>
              <button
                type="button"
                onClick={() => setShowDownloadsPanel(false)}
                aria-label="Fermer"
                className="text-[#675C80] dark:text-[#9E95B5] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {recentDownloads.length === 0 ? (
              <p className="text-xs text-[#675C80] dark:text-[#9E95B5]">
                Aucun téléchargement récent. Utilisez l&apos;onglet Explorer pour ajouter des morceaux YouTube hors-ligne.
              </p>
            ) : (
              <div className="space-y-2">
                {recentDownloads.map((d) => (
                  <div key={d.videoId} className="text-xs">
                    <p className="font-medium truncate">{d.title}</p>
                    <p className="text-[#675C80] dark:text-[#9E95B5]">
                      {d.status === 'done'
                        ? 'Prêt dans la bibliothèque'
                        : d.status === 'error'
                          ? 'Erreur'
                          : `${d.progress}%`}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Main Content Area */}
        <main
          className={`flex-1 min-w-0 px-4 sm:px-8 py-4 sm:py-8 max-w-6xl mx-auto w-full ${
            hasPlayer ? 'pb-40 lg:pb-28' : 'pb-24 lg:pb-12'
          }`}
        >
          {updateAvailable && !dismissedUpdateBanner && (
            <div className="mb-6 rounded-2xl bg-[#ECE4FA] dark:bg-[#1E1830] border border-[#D8C8F6] dark:border-[#C4B5FD]/25 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#161224] dark:text-[#F8F7FC]">
                  Mise à jour de DNL disponible
                </p>
                <p className="text-xs text-[#675C80] dark:text-[#9E95B5]">
                  Actualisez pour profiter des dernières nouveautés sans perdre votre bibliothèque.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void applyAppUpdate()}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#6D38C5] dark:bg-[#C4B5FD] text-white dark:text-[#0E0B16] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Actualiser</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedUpdateBanner(true)}
                  aria-label="Plus tard"
                  className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[#675C80] dark:text-[#9E95B5] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {isLoadingLibrary ? (
            <div className="space-y-4 animate-pulse">
              <div className="h-9 w-48 rounded-xl bg-[#EFE8FA] dark:bg-white/10" />
              <div className="h-44 rounded-3xl bg-[#EFE8FA] dark:bg-white/10" />
            </div>
          ) : showSettings ? (
            <SettingsAppearanceView
              theme={theme}
              onChangeTheme={setTheme}
              onClose={() => setShowSettings(false)}
              tracks={tracks}
              isOnline={isOnline}
              onClearAll={handleClearAll}
            />
          ) : activeTab === 'home' ? (
            <HomeView
              tracks={tracks}
              playlists={playlists}
              currentTrackId={player.currentTrack?.id || null}
              isPlaying={player.isPlaying}
              onPlayTrack={player.playTrack}
              onTogglePlay={player.togglePlay}
              onToggleLike={handleToggleLike}
              onDeleteTrack={handleDeleteTrack}
              onOpenLibrary={() => {
                setSelectedPlaylistId(null);
                setActiveTab('library');
              }}
              onOpenExplore={() => setActiveTab('explore')}
              onOpenPlaylist={(playlistId) => {
                setSelectedPlaylistId(playlistId);
                setActiveTab('library');
              }}
            />
          ) : activeTab === 'explore' ? (
            <DiscoverView
              isOnline={isOnline}
              tracks={tracks}
              downloads={downloads}
              onStartDownload={handleStartDownload}
              onPlaySavedResult={handlePlaySavedResult}
              onImportFiles={handleImportFiles}
              onGoToLibrary={() => {
                setSelectedPlaylistId(null);
                setActiveTab('library');
              }}
            />
          ) : (
            <LibraryView
              tracks={tracks}
              playlists={playlists}
              selectedPlaylistId={selectedPlaylistId}
              onSelectPlaylist={setSelectedPlaylistId}
              currentTrackId={player.currentTrack?.id || null}
              isPlaying={player.isPlaying}
              onPlayTrack={player.playTrack}
              onTogglePlay={player.togglePlay}
              onToggleLike={handleToggleLike}
              onDeleteTrack={handleDeleteTrack}
              onAddTrackToPlaylist={handleAddTrackToPlaylist}
              onRemoveTrackFromPlaylist={handleRemoveTrackFromPlaylist}
              onCreatePlaylist={handleCreatePlaylist}
              onDeletePlaylist={handleDeletePlaylist}
              onImportFiles={handleImportFiles}
              onAttachAudioFile={handleAttachAudioFile}
              onRetryOfflineDownload={handleRetryOfflineDownload}
              onGoToExplore={() => setActiveTab('explore')}
            />
          )}
        </main>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed right-4 z-50 flex items-center gap-3 rounded-2xl bg-white dark:bg-[#1E192E] border border-[#E3DAF4] dark:border-white/15 px-4 py-3 text-xs font-medium text-[#161224] dark:text-[#F8F7FC] shadow-2xl ${
            hasPlayer ? 'bottom-36 lg:bottom-24' : 'bottom-20 lg:bottom-6'
          }`}
        >
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Fermer"
            className="text-[#675C80] dark:text-[#9E95B5] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Persistent Audio Player */}
      <PlayerBar
        currentTrack={player.currentTrack}
        queue={player.queue}
        currentIndex={player.currentIndex}
        isPlaying={player.isPlaying}
        currentTime={player.currentTime}
        duration={player.duration}
        volume={player.volume}
        isMuted={player.isMuted}
        shuffle={player.shuffle}
        repeat={player.repeat}
        playbackError={player.playbackError}
        onTogglePlay={player.togglePlay}
        onPrev={player.prevTrack}
        onNext={player.nextTrack}
        onSeek={player.seek}
        onVolumeChange={player.setVolume}
        onToggleMute={player.toggleMute}
        onToggleShuffle={player.toggleShuffle}
        onCycleRepeat={player.cycleRepeat}
        onToggleLike={handleToggleLike}
        onSelectQueueTrack={(track) => player.playTrack(track, player.queue)}
        onAttachVideoHost={player.attachVideoHost}
      />

      {/* Mobile 3-Tab Bottom Navigation (matches Figma Screen 1: Accueil, Explorer, Bibliothèque) */}
      {!showSettings && (
        <nav
          aria-label="Navigation mobile"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-[#FAF8FF]/95 dark:bg-[#110E1B]/95 backdrop-blur-md border-t border-[#E3DAF4] dark:border-white/10 grid grid-cols-3 items-center"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSelectedPlaylistId(null);
                  setActiveTab(item.id);
                }}
                className={`relative min-h-[48px] h-full flex flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'text-[#6D38C5] dark:text-[#C4B5FD]'
                    : 'text-[#675C80] dark:text-[#9E95B5]'
                }`}
              >
                {active && (
                  <span className="absolute top-0 w-10 h-0.5 rounded-full bg-[#6D38C5] dark:bg-[#C4B5FD]" />
                )}
                <Icon className="w-5 h-5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}
