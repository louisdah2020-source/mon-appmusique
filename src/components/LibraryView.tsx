import React, {useMemo, useRef, useState} from 'react';
import {
  ArrowLeft,
  Download,
  FolderPlus,
  Heart,
  ListPlus,
  Pause,
  Play,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {exportTrackToDevice} from '../lib/audioImport';
import {DEFAULT_COVERS} from '../lib/db';
import {formatBytes, formatDuration, isVideoTrack} from '../lib/format';
import type {OfflinePlaylist, OfflineTrack} from '../types/music';
import {TrackArtwork} from './TrackArtwork';

type LibrarySection = 'tracks' | 'playlists';
type TrackFilter = 'all' | 'video' | 'offline' | 'liked' | 'youtube' | 'local';

interface LibraryViewProps {
  tracks: OfflineTrack[];
  playlists: OfflinePlaylist[];
  selectedPlaylistId: string | null;
  onSelectPlaylist: (id: string | null) => void;
  currentTrackId: string | null;
  isPlaying: boolean;
  onPlayTrack: (track: OfflineTrack, queue: OfflineTrack[]) => void;
  onTogglePlay: () => void;
  onToggleLike: (track: OfflineTrack) => void;
  onDeleteTrack: (trackId: string) => void;
  onAddTrackToPlaylist: (playlistId: string, trackId: string) => void;
  onRemoveTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  onCreatePlaylist: (name: string, description: string) => void;
  onDeletePlaylist: (playlistId: string) => void;
  onImportFiles: (files: FileList | File[]) => Promise<void>;
  onAttachAudioFile: (trackId: string, file: File) => Promise<void>;
  onRetryOfflineDownload: (track: OfflineTrack) => Promise<void>;
  onGoToExplore: () => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  tracks,
  playlists,
  selectedPlaylistId,
  onSelectPlaylist,
  currentTrackId,
  isPlaying,
  onPlayTrack,
  onTogglePlay,
  onToggleLike,
  onDeleteTrack,
  onAddTrackToPlaylist,
  onRemoveTrackFromPlaylist,
  onCreatePlaylist,
  onDeletePlaylist,
  onImportFiles,
  onAttachAudioFile,
  onRetryOfflineDownload,
  onGoToExplore,
}) => {
  const [section, setSection] = useState<LibrarySection>(
    selectedPlaylistId ? 'playlists' : 'tracks',
  );
  const [filter, setFilter] = useState<TrackFilter>('all');
  const [query, setQuery] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [playlistPickerTrackId, setPlaylistPickerTrackId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [showAddTrackModal, setShowAddTrackModal] = useState(false);
  const [attachTargetId, setAttachTargetId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const attachInputRef = useRef<HTMLInputElement | null>(null);

  const filteredTracks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tracks.filter((t) => {
      if (filter === 'video' && !isVideoTrack(t)) return false;
      if (filter === 'offline' && !t.audioBlob) return false;
      if (filter === 'liked' && !t.liked) return false;
      if (filter === 'youtube' && t.source !== 'youtube') return false;
      if (filter === 'local' && t.source !== 'local' && t.source !== 'audius') return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q)
      );
    });
  }, [tracks, filter, query]);

  const totalBytes = useMemo(
    () => tracks.reduce((sum, t) => sum + t.sizeBytes, 0),
    [tracks],
  );

  const trackMap = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);
  const activePlaylist =
    playlists.find((p) => p.id === selectedPlaylistId) || null;

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await onImportFiles(e.dataTransfer.files);
    }
  };

  // Playlist detail sub-view
  if (activePlaylist) {
    const playlistTracks = activePlaylist.trackIds
      .map((id) => trackMap.get(id))
      .filter((t): t is OfflineTrack => Boolean(t));
    const availableToAdd = tracks.filter(
      (t) => !activePlaylist.trackIds.includes(t.id),
    );

    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => onSelectPlaylist(null)}
          className="min-h-[40px] inline-flex items-center gap-2 text-sm text-[#675C80] dark:text-[#9E95B5] hover:text-[#161224] dark:hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Retour à la bibliothèque</span>
        </button>

        <div className="flex flex-col sm:flex-row sm:items-end gap-5">
          <img
            src={activePlaylist.coverImage || DEFAULT_COVERS[0]}
            alt={activePlaylist.name}
            referrerPolicy="no-referrer"
            className="w-32 h-32 sm:w-40 sm:h-40 rounded-2xl object-cover border border-[#E3DAF4] dark:border-white/10 shrink-0"
          />
          <div className="flex-1 min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#161224] dark:text-[#F8F7FC] truncate">
              {activePlaylist.name}
            </h1>
            {activePlaylist.description && (
              <p className="mt-1 text-sm text-[#675C80] dark:text-[#9E95B5]">
                {activePlaylist.description}
              </p>
            )}
            <p className="mt-2 font-mono-nums text-xs text-[#675C80] dark:text-[#9E95B5]">
              {playlistTracks.length} {playlistTracks.length > 1 ? 'morceaux' : 'morceau'}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {playlistTracks.length > 0 && (
                <button
                  type="button"
                  onClick={() => onPlayTrack(playlistTracks[0], playlistTracks)}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#6D38C5] dark:bg-[#C4B5FD] text-white dark:text-[#0E0B16] text-sm font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Tout lire</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowAddTrackModal(true)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E3DAF4] dark:border-white/12 bg-white dark:bg-[#171324] text-sm font-medium text-[#161224] dark:text-[#F8F7FC] flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4 text-[#6D38C5] dark:text-[#C4B5FD]" />
                <span>Ajouter un morceau</span>
              </button>
            </div>
          </div>
        </div>

        {playlistTracks.length === 0 ? (
          <div className="rounded-2xl bg-[#F2ECFC] dark:bg-[#151221] border border-[#E3DAF4] dark:border-white/8 p-10 text-center">
            <p className="text-sm text-[#675C80] dark:text-[#9E95B5]">
              Aucun morceau dans cette playlist.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E3DAF4] dark:divide-white/8 rounded-2xl bg-white dark:bg-[#151221] border border-[#E3DAF4] dark:border-white/8 overflow-hidden">
            {playlistTracks.map((track) => {
              const isCurrent = track.id === currentTrackId;
              return (
                <div
                  key={track.id}
                  className="flex items-center gap-3 px-4 py-3 hover:bg-[#FAF8FF] dark:hover:bg-white/[0.03]"
                >
                  <button
                    type="button"
                    onClick={() =>
                      isCurrent ? onTogglePlay() : onPlayTrack(track, playlistTracks)
                    }
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-[#6D38C5] dark:text-[#C4B5FD] cursor-pointer"
                  >
                    {isCurrent && isPlaying ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current" />
                    )}
                  </button>
                  <TrackArtwork track={track} className="w-10 h-10 rounded-xl" />
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-sm font-semibold truncate ${
                        isCurrent ? 'text-[#6D38C5] dark:text-[#C4B5FD]' : ''
                      }`}
                    >
                      {track.title}
                    </p>
                    <p className="text-xs text-[#675C80] dark:text-[#9E95B5] truncate">
                      {track.artist}
                    </p>
                  </div>
                  <span className="font-mono-nums text-xs text-[#675C80] dark:text-[#9E95B5]">
                    {formatDuration(track.durationSeconds)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onRemoveTrackFromPlaylist(activePlaylist.id, track.id)
                    }
                    aria-label={`Retirer ${track.title}`}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#8A7FA3] hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {showAddTrackModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
            <div className="w-full max-w-md rounded-2xl bg-[#FAF8FF] dark:bg-[#171324] border border-[#E3DAF4] dark:border-white/10 p-5 shadow-2xl max-h-[80vh] flex flex-col">
              <div className="flex items-center justify-between pb-3 border-b border-[#E3DAF4] dark:border-white/10">
                <h3 className="font-display text-base font-bold">
                  Ajouter à « {activePlaylist.name} »
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAddTrackModal(false)}
                  aria-label="Fermer"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="mt-3 overflow-y-auto space-y-1.5 flex-1">
                {availableToAdd.length === 0 ? (
                  <p className="py-8 text-center text-sm text-[#675C80] dark:text-[#9E95B5]">
                    Tous vos morceaux sont déjà dans cette playlist.
                  </p>
                ) : (
                  availableToAdd.map((track) => (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => onAddTrackToPlaylist(activePlaylist.id, track.id)}
                      className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-[#EFE8FA] dark:hover:bg-white/5 text-left cursor-pointer"
                    >
                      <TrackArtwork track={track} className="w-10 h-10 rounded-xl" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold truncate">{track.title}</p>
                        <p className="text-xs text-[#675C80] dark:text-[#9E95B5] truncate">
                          {track.artist}
                        </p>
                      </div>
                      <Plus className="w-4 h-4 text-[#6D38C5] dark:text-[#C4B5FD] shrink-0" />
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className="space-y-6"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
    >
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#161224] dark:text-[#F8F7FC]">
            Bibliothèque
          </h1>
          <p className="mt-1 text-sm text-[#675C80] dark:text-[#9E95B5] flex flex-wrap items-center gap-2">
            <span className="font-mono-nums">{tracks.length} {tracks.length > 1 ? 'morceaux' : 'morceau'}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-nums">{formatBytes(totalBytes)} hors-ligne</span>
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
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
          <input
            ref={attachInputRef}
            type="file"
            accept="audio/*,video/mp4,video/webm,.mp3,.m4a,.wav,.ogg,.flac,.aac,.webm,.opus,.mp4,.mov,.m4v"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file && attachTargetId) {
                void onAttachAudioFile(attachTargetId, file);
              }
              setAttachTargetId(null);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-[#E3DAF4] dark:border-white/12 bg-white dark:bg-[#171324] text-sm font-medium text-[#161224] dark:text-[#F8F7FC] hover:border-[#6D38C5]/40 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-4 h-4 text-[#6D38C5] dark:text-[#C4B5FD]" />
            <span>Importer audio</span>
          </button>
          {section === 'playlists' ? (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#6D38C5] dark:bg-[#C4B5FD] text-white dark:text-[#0E0B16] text-sm font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Nouvelle playlist</span>
            </button>
          ) : (
            filteredTracks.length > 0 && (
              <button
                type="button"
                onClick={() => onPlayTrack(filteredTracks[0], filteredTracks)}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#6D38C5] dark:bg-[#C4B5FD] text-white dark:text-[#0E0B16] text-sm font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Tout lire</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Section Switcher: Morceaux vs Playlists */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between border-b border-[#E3DAF4] dark:border-white/10 pb-4">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EFE8FA] dark:bg-[#171324] border border-[#E3DAF4] dark:border-white/8 overflow-x-auto">
          <button
            type="button"
            onClick={() => setSection('tracks')}
            className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              section === 'tracks'
                ? 'bg-white dark:bg-[#26203B] text-[#161224] dark:text-[#F8F7FC] shadow-sm'
                : 'text-[#675C80] dark:text-[#9E95B5]'
            }`}
          >
            Morceaux
          </button>
          <button
            type="button"
            onClick={() => setSection('playlists')}
            className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              section === 'playlists'
                ? 'bg-white dark:bg-[#26203B] text-[#161224] dark:text-[#F8F7FC] shadow-sm'
                : 'text-[#675C80] dark:text-[#9E95B5]'
            }`}
          >
            Playlists ({playlists.length})
          </button>
        </div>

        {section === 'tracks' && (
          <div className="flex flex-col sm:flex-row gap-2.5 sm:items-center">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EFE8FA] dark:bg-[#171324] border border-[#E3DAF4] dark:border-white/8 overflow-x-auto">
              {(
                [
                  {id: 'all', label: 'Tous'},
                  {id: 'video', label: 'Clips MP4'},
                  {id: 'offline', label: 'Hors-ligne'},
                  {id: 'liked', label: 'Favoris'},
                  {id: 'youtube', label: 'YouTube'},
                  {id: 'local', label: 'Locaux'},
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    filter === tab.id
                      ? 'bg-white dark:bg-[#26203B] text-[#161224] dark:text-[#F8F7FC] shadow-sm'
                      : 'text-[#675C80] dark:text-[#9E95B5]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-56">
              <Search className="w-4 h-4 text-[#8A7FA3] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filtrer..."
                aria-label="Filtrer la bibliothèque"
                className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-white dark:bg-[#151221] border border-[#E3DAF4] dark:border-white/10 text-sm text-[#161224] dark:text-[#F8F7FC] placeholder:text-[#8A7FA3] focus:outline-none focus:border-[#6D38C5] dark:focus:border-[#C4B5FD]"
              />
            </div>
          </div>
        )}
      </div>

      {isDragging && (
        <div className="rounded-2xl border-2 border-dashed border-[#6D38C5] dark:border-[#C4B5FD] bg-[#ECE4FA]/60 dark:bg-[#1E192D] p-8 text-center">
          <Upload className="w-8 h-8 text-[#6D38C5] dark:text-[#C4B5FD] mx-auto" />
          <p className="mt-2 font-display text-base font-semibold">
            Déposez vos fichiers audio ici
          </p>
        </div>
      )}

      {section === 'playlists' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {playlists.map((pl) => {
            const count = pl.trackIds.filter((id) => trackMap.has(id)).length;
            return (
              <div
                key={pl.id}
                className="group rounded-2xl bg-white dark:bg-[#151221] border border-[#E3DAF4] dark:border-white/8 p-4 flex flex-col hover:border-[#6D38C5]/40 dark:hover:border-[#C4B5FD]/30 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onSelectPlaylist(pl.id)}
                  className="text-left cursor-pointer flex-1"
                >
                  <div className="aspect-[16/10] w-full rounded-xl overflow-hidden bg-[#EFE8FA] dark:bg-[#1E192D]">
                    <img
                      src={pl.coverImage || DEFAULT_COVERS[0]}
                      alt={pl.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  </div>
                  <h3 className="mt-3 font-display text-base font-bold truncate">
                    {pl.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-[#675C80] dark:text-[#9E95B5] line-clamp-1">
                    {pl.description || 'Playlist hors-ligne'}
                  </p>
                </button>
                <div className="mt-3 pt-2.5 border-t border-[#E3DAF4] dark:border-white/8 flex items-center justify-between">
                  <span className="font-mono-nums text-xs text-[#675C80] dark:text-[#9E95B5]">
                    {count} {count > 1 ? 'morceaux' : 'morceau'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onDeletePlaylist(pl.id)}
                    aria-label={`Supprimer ${pl.name}`}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#8A7FA3] hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : tracks.length === 0 ? (
        <div className="rounded-2xl bg-[#F2ECFC] dark:bg-[#151221] border border-[#E3DAF4] dark:border-white/8 px-6 py-14 text-center max-w-2xl mx-auto">
          <div className="w-14 h-14 rounded-2xl bg-[#6D38C5]/12 dark:bg-[#C4B5FD]/15 flex items-center justify-center mx-auto text-[#6D38C5] dark:text-[#C4B5FD]">
            <FolderPlus className="w-7 h-7" />
          </div>
          <h2 className="mt-4 font-display text-xl font-bold">
            Bibliothèque hors-ligne vide
          </h2>
          <p className="mt-2 text-sm text-[#675C80] dark:text-[#9E95B5] max-w-md mx-auto">
            Téléchargez vos morceaux depuis YouTube ou importez des fichiers audio depuis votre appareil.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onGoToExplore}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#6D38C5] dark:bg-[#C4B5FD] text-white dark:text-[#0E0B16] text-sm font-semibold cursor-pointer"
            >
              Explorer YouTube
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] px-5 py-2.5 rounded-xl border border-[#E3DAF4] dark:border-white/12 bg-white dark:bg-[#1D182C] text-sm font-medium cursor-pointer"
            >
              Importer audio
            </button>
          </div>
        </div>
      ) : (
        <div className="divide-y divide-[#E3DAF4] dark:divide-white/8 rounded-2xl bg-white dark:bg-[#151221] border border-[#E3DAF4] dark:border-white/8 overflow-hidden">
          {filteredTracks.map((track, idx) => {
            const isCurrent = track.id === currentTrackId;
            return (
              <div
                key={track.id}
                className={`group flex items-center gap-3 sm:gap-4 px-3 sm:px-4 py-3 transition-colors ${
                  isCurrent
                    ? 'bg-[#ECE4FA]/70 dark:bg-[#1F1A30]'
                    : 'hover:bg-[#FAF8FF] dark:hover:bg-white/[0.03]'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    isCurrent ? onTogglePlay() : onPlayTrack(track, filteredTracks)
                  }
                  className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-[#675C80] dark:text-[#9E95B5] cursor-pointer shrink-0"
                >
                  {isCurrent && isPlaying ? (
                    <Pause className="w-4 h-4 text-[#6D38C5] dark:text-[#C4B5FD] fill-current" />
                  ) : isCurrent ? (
                    <Play className="w-4 h-4 text-[#6D38C5] dark:text-[#C4B5FD] fill-current" />
                  ) : (
                    <>
                      <span className="font-mono-nums text-xs group-hover:hidden">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <Play className="w-4 h-4 hidden group-hover:block text-[#6D38C5] dark:text-[#C4B5FD] fill-current" />
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    isCurrent ? onTogglePlay() : onPlayTrack(track, filteredTracks)
                  }
                  className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <TrackArtwork track={track} className="w-11 h-11 rounded-xl" />
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-sm font-semibold truncate ${
                        isCurrent ? 'text-[#6D38C5] dark:text-[#C4B5FD]' : ''
                      }`}
                    >
                      {track.title}
                    </p>
                    <p className="text-xs text-[#675C80] dark:text-[#9E95B5] truncate mt-0.5 flex items-center gap-1.5">
                      <span className="truncate">{track.artist}</span>
                      <span aria-hidden="true">·</span>
                      {track.audioBlob ? (
                        <>
                          <span className="uppercase">
                            {isVideoTrack(track) ? `Clip ${track.format}` : track.format}
                          </span>
                          <span aria-hidden="true" className="hidden sm:inline">·</span>
                          <span className="hidden sm:inline font-mono-nums">
                            {formatBytes(track.sizeBytes)}
                          </span>
                        </>
                      ) : (
                        <span>YouTube · En ligne</span>
                      )}
                    </p>
                  </div>
                </button>

                <span className="hidden sm:inline font-mono-nums text-xs text-[#675C80] dark:text-[#9E95B5] shrink-0">
                  {formatDuration(track.durationSeconds)}
                </span>

                <div className="flex items-center gap-1 shrink-0 relative">
                  <button
                    type="button"
                    onClick={() => onToggleLike(track)}
                    aria-label={track.liked ? 'Retirer des favoris' : 'Aimer'}
                    className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl cursor-pointer ${
                      track.liked
                        ? 'text-[#6D38C5] dark:text-[#C4B5FD]'
                        : 'text-[#8A7FA3] hover:text-[#161224] dark:hover:text-white'
                    }`}
                  >
                    <Heart className={`w-4 h-4 ${track.liked ? 'fill-current' : ''}`} />
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setPlaylistPickerTrackId(
                        playlistPickerTrackId === track.id ? null : track.id,
                      )
                    }
                    aria-label="Ajouter à une playlist"
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[#8A7FA3] hover:text-[#161224] dark:hover:text-white cursor-pointer"
                  >
                    <ListPlus className="w-4 h-4" />
                  </button>

                  {track.audioBlob ? (
                    <button
                      type="button"
                      onClick={() => exportTrackToDevice(track)}
                      title={`Enregistrer (${track.format.toUpperCase()}) sur l'appareil`}
                      aria-label={`Télécharger ${track.title}`}
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[#8A7FA3] hover:text-[#6D38C5] dark:hover:text-[#C4B5FD] cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                  ) : (
                    <>
                      {track.youtubeId && (
                        <button
                          type="button"
                          onClick={() => void onRetryOfflineDownload(track)}
                          title="Télécharger ce morceau YouTube hors-ligne"
                          aria-label={`Télécharger ${track.title} hors-ligne`}
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[#6D38C5] dark:text-[#C4B5FD] hover:bg-[#ECE4FA] dark:hover:bg-white/10 cursor-pointer"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setAttachTargetId(track.id);
                          attachInputRef.current?.click();
                        }}
                        title="Joindre un fichier audio pour écouter hors-ligne"
                        aria-label={`Joindre un fichier audio à ${track.title}`}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[#8A7FA3] hover:text-[#6D38C5] dark:hover:text-[#C4B5FD] cursor-pointer"
                      >
                        <Upload className="w-4 h-4" />
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => onDeleteTrack(track.id)}
                    aria-label={`Supprimer ${track.title}`}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[#8A7FA3] hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>

                  {playlistPickerTrackId === track.id && (
                    <div className="absolute right-0 top-11 z-30 w-56 rounded-xl bg-white dark:bg-[#1E192E] border border-[#E3DAF4] dark:border-white/12 shadow-2xl p-1.5">
                      <p className="px-2.5 py-1.5 text-[11px] font-semibold text-[#675C80] dark:text-[#9E95B5]">
                        Ajouter à une playlist
                      </p>
                      {playlists.map((pl) => {
                        const alreadyIn = pl.trackIds.includes(track.id);
                        return (
                          <button
                            key={pl.id}
                            type="button"
                            disabled={alreadyIn}
                            onClick={() => {
                              onAddTrackToPlaylist(pl.id, track.id);
                              setPlaylistPickerTrackId(null);
                            }}
                            className="w-full text-left px-2.5 py-2 rounded-lg text-xs hover:bg-[#F3EEFC] dark:hover:bg-white/8 disabled:opacity-45 flex items-center justify-between cursor-pointer"
                          >
                            <span className="truncate">{pl.name}</span>
                            {alreadyIn && (
                              <span className="text-[11px] text-[#6D38C5] dark:text-[#C4B5FD] ml-2">
                                Ajouté
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newName.trim()) return;
              onCreatePlaylist(newName.trim(), newDesc.trim());
              setNewName('');
              setNewDesc('');
              setShowCreateModal(false);
            }}
            className="w-full max-w-sm rounded-2xl bg-[#FAF8FF] dark:bg-[#171324] border border-[#E3DAF4] dark:border-white/10 p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">Nouvelle playlist</h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label="Fermer"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label htmlFor="pl-name" className="block text-xs font-medium mb-1.5">
                Nom
              </label>
              <input
                id="pl-name"
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ex. Trajet du soir"
                className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#0B0913] border border-[#E3DAF4] dark:border-white/12 text-sm focus:outline-none focus:border-[#6D38C5] dark:focus:border-[#C4B5FD]"
              />
            </div>
            <div>
              <label htmlFor="pl-desc" className="block text-xs font-medium mb-1.5">
                Description
              </label>
              <input
                id="pl-desc"
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Ambiance..."
                className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#0B0913] border border-[#E3DAF4] dark:border-white/12 text-sm focus:outline-none focus:border-[#6D38C5] dark:focus:border-[#C4B5FD]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="min-h-[42px] px-4 py-2 rounded-xl text-sm text-[#675C80] dark:text-[#9E95B5] cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="min-h-[42px] px-5 py-2 rounded-xl bg-[#6D38C5] dark:bg-[#C4B5FD] text-white dark:text-[#0E0B16] text-sm font-semibold cursor-pointer"
              >
                Créer
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
