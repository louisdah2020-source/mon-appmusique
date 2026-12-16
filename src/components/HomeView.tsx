import React, {useState} from 'react';
import {
  Download,
  DownloadCloud,
  Heart,
  MoreHorizontal,
  Pause,
  Play,
  Trash2,
} from 'lucide-react';
import {exportTrackToDevice} from '../lib/audioImport';
import {SILLAGE_ARTWORKS} from '../lib/db';
import {formatDuration, isVideoTrack} from '../lib/format';
import type {OfflinePlaylist, OfflineTrack} from '../types/music';
import {TrackArtwork} from './TrackArtwork';

interface HomeViewProps {
  tracks: OfflineTrack[];
  playlists: OfflinePlaylist[];
  currentTrackId: string | null;
  isPlaying: boolean;
  onPlayTrack: (track: OfflineTrack, queue: OfflineTrack[]) => void;
  onTogglePlay: () => void;
  onToggleLike: (track: OfflineTrack) => void;
  onDeleteTrack: (trackId: string) => void;
  onOpenLibrary: () => void;
  onOpenExplore: () => void;
  onOpenPlaylist: (playlistId: string) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  tracks,
  playlists,
  currentTrackId,
  isPlaying,
  onPlayTrack,
  onTogglePlay,
  onToggleLike,
  onDeleteTrack,
  onOpenLibrary,
  onOpenExplore,
  onOpenPlaylist,
}) => {
  const [menuTrackId, setMenuTrackId] = useState<string | null>(null);

  const hour = new Date().getHours();
  const greeting = hour >= 18 || hour < 5 ? 'Bonsoir' : 'Bonjour';

  const featuredCards = [
    {
      id: playlists[1]?.id || 'pl-echappee',
      title: playlists[1]?.name || 'Échappée belle',
      subtitle: playlists[1]?.description || 'Indie & dream pop',
      image: playlists[1]?.coverImage || SILLAGE_ARTWORKS.echappeeBelle,
    },
    {
      id: playlists[2]?.id || 'pl-onde-calme',
      title: playlists[2]?.name || 'Onde calme',
      subtitle: playlists[2]?.description || 'Ambient & textures',
      image: playlists[2]?.coverImage || SILLAGE_ARTWORKS.ondeCalme,
    },
  ];

  const rotationTracks = tracks.slice(0, 6);

  const handlePlayMix = () => {
    if (tracks.length > 0) {
      onPlayTrack(tracks[0], tracks);
    } else {
      onOpenExplore();
    }
  };

  return (
    <div className="space-y-8">
      {/* Greeting */}
      <div>
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#161224] dark:text-[#F8F7FC]">
          {greeting}
        </h1>
        <p className="mt-1 text-sm text-[#675C80] dark:text-[#9E95B5]">
          Qu&apos;est-ce qu&apos;on écoute ce soir ?
        </p>
      </div>

      {/* Featured Mix Hero Card */}
      <div className="relative overflow-hidden rounded-3xl min-h-[188px] sm:min-h-[220px] border border-[#E3DAF4] dark:border-white/10 shadow-sm">
        <img
          src={SILLAGE_ARTWORKS.mixFrequences}
          alt="Fréquences de nuit"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0E091B]/95 via-[#18102D]/70 to-transparent" />

        <div className="relative z-10 p-5 sm:p-7 h-full min-h-[188px] sm:min-h-[220px] flex flex-col justify-between">
          <div>
            <span className="inline-block px-2.5 py-1 rounded-md bg-white/12 backdrop-blur-sm text-[10px] font-semibold tracking-wider uppercase text-violet-200">
              Mix du jour
            </span>
            <h2 className="mt-3 font-display text-2xl sm:text-3xl font-bold leading-tight text-white max-w-xs">
              Fréquences de nuit
            </h2>
            <p className="mt-1.5 text-xs sm:text-sm text-violet-200/80">
              Électro douce &amp; synthés · {tracks.filter((t) => Boolean(t.audioBlob)).length}{' '}
              {tracks.filter((t) => Boolean(t.audioBlob)).length > 1
                ? 'morceaux hors-ligne'
                : 'morceau hors-ligne'}
            </p>
          </div>

          <div className="flex items-center justify-between pt-4">
            <button
              type="button"
              onClick={onOpenExplore}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white/12 hover:bg-white/20 text-xs font-medium text-white backdrop-blur-sm transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <DownloadCloud className="w-3.5 h-3.5 text-[#C4B5FD]" />
              <span>Télécharger un clip YouTube</span>
            </button>

            <button
              type="button"
              onClick={handlePlayMix}
              aria-label="Lire Fréquences de nuit"
              className="w-12 h-12 rounded-full bg-[#C4B5FD] hover:bg-[#D5C8FE] text-[#140E24] flex items-center justify-center shadow-lg transition-transform active:scale-95 cursor-pointer shrink-0"
            >
              <Play className="w-5 h-5 fill-current ml-0.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Pensés pour toi */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-[#161224] dark:text-[#F8F7FC]">
            Pensés pour toi
          </h2>
          <button
            type="button"
            onClick={onOpenLibrary}
            className="text-xs font-medium text-[#6D38C5] dark:text-[#C4B5FD] hover:underline cursor-pointer whitespace-nowrap"
          >
            Tout voir
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
          {featuredCards.map((card) => (
            <button
              key={card.id}
              type="button"
              onClick={() => onOpenPlaylist(card.id)}
              className="group text-left cursor-pointer focus:outline-none"
            >
              <div className="aspect-[16/10] w-full rounded-2xl overflow-hidden bg-[#EFE8FA] dark:bg-[#1A1626] border border-[#E3DAF4] dark:border-white/8">
                <img
                  src={card.image}
                  alt={card.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
              </div>
              <p className="mt-2 font-display text-sm font-semibold text-[#161224] dark:text-[#F8F7FC] truncate">
                {card.title}
              </p>
              <p className="text-xs text-[#675C80] dark:text-[#9E95B5] truncate">
                {card.subtitle}
              </p>
            </button>
          ))}

          {/* Desktop 3rd card slot: Quick YouTube Offline CTA */}
          <button
            type="button"
            onClick={onOpenExplore}
            className="hidden lg:flex flex-col justify-between text-left rounded-2xl p-4 bg-[#F2ECFC] dark:bg-[#171324] border border-[#E3DAF4] dark:border-white/8 hover:border-[#6D38C5]/40 dark:hover:border-[#C4B5FD]/40 transition-colors cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-[#6D38C5]/12 dark:bg-[#C4B5FD]/15 text-[#6D38C5] dark:text-[#C4B5FD] flex items-center justify-center">
              <DownloadCloud className="w-5 h-5" />
            </div>
            <div>
              <p className="font-display text-sm font-semibold text-[#161224] dark:text-[#F8F7FC]">
                Importer depuis YouTube
              </p>
              <p className="mt-0.5 text-xs text-[#675C80] dark:text-[#9E95B5]">
                Téléchargez en MP3 ou M4A hors-ligne
              </p>
            </div>
          </button>
        </div>
      </section>

      {/* En rotation */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-[#161224] dark:text-[#F8F7FC]">
            En rotation
          </h2>
          <button
            type="button"
            onClick={onOpenLibrary}
            className="text-xs font-medium text-[#6D38C5] dark:text-[#C4B5FD] hover:underline cursor-pointer whitespace-nowrap"
          >
            Cette semaine
          </button>
        </div>

        {rotationTracks.length === 0 ? (
          <div className="rounded-2xl bg-[#F3EEFC] dark:bg-[#151221] border border-[#E3DAF4] dark:border-white/8 p-6 text-center">
            <p className="text-sm text-[#675C80] dark:text-[#9E95B5]">
              Aucun morceau enregistré hors-ligne pour le moment.
            </p>
            <button
              type="button"
              onClick={onOpenExplore}
              className="mt-3 min-h-[40px] px-4 py-2 rounded-xl bg-[#6D38C5] dark:bg-[#C4B5FD] text-white dark:text-[#0E0B16] text-xs font-semibold cursor-pointer"
            >
              Chercher sur YouTube
            </button>
          </div>
        ) : (
          <div className="space-y-1">
            {rotationTracks.map((track, idx) => {
              const isCurrent = track.id === currentTrackId;
              return (
                <div
                  key={track.id}
                  className={`relative flex items-center gap-3 px-2.5 py-2 rounded-2xl transition-colors ${
                    isCurrent
                      ? 'bg-[#ECE4FA] dark:bg-[#1F1A30]'
                      : 'hover:bg-[#F3EEFC]/80 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <span className="font-mono-nums text-xs text-[#8A7FA3] dark:text-[#72688A] w-5 text-center shrink-0">
                    {String(idx + 1).padStart(2, '0')}
                  </span>

                  <button
                    type="button"
                    onClick={() =>
                      isCurrent ? onTogglePlay() : onPlayTrack(track, tracks)
                    }
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="relative shrink-0">
                      <TrackArtwork track={track} className="w-12 h-12 rounded-xl" />
                      {isCurrent && (
                        <span className="absolute inset-0 rounded-xl bg-black/40 flex items-center justify-center text-white">
                          {isPlaying ? (
                            <Pause className="w-4 h-4 fill-current" />
                          ) : (
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          )}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-sm font-semibold truncate ${
                          isCurrent
                            ? 'text-[#6D38C5] dark:text-[#C4B5FD]'
                            : 'text-[#161224] dark:text-[#F8F7FC]'
                        }`}
                      >
                        {track.title}
                      </p>
                      <p className="text-xs text-[#675C80] dark:text-[#9E95B5] truncate mt-0.5">
                        {track.artist}
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span className="font-mono-nums">{formatDuration(track.durationSeconds)}</span>
                        {isVideoTrack(track) && (
                          <>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span>Clip {track.format.toUpperCase()}</span>
                          </>
                        )}
                        {!track.audioBlob && (
                          <>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span>En ligne</span>
                          </>
                        )}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setMenuTrackId(menuTrackId === track.id ? null : track.id)
                    }
                    aria-label={`Options pour ${track.title}`}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#675C80] dark:text-[#9E95B5] hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer shrink-0"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>

                  {menuTrackId === track.id && (
                    <div className="absolute right-2 top-13 z-30 w-44 rounded-xl bg-white dark:bg-[#1E192E] border border-[#E3DAF4] dark:border-white/12 shadow-xl p-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onToggleLike(track);
                          setMenuTrackId(null);
                        }}
                        className="w-full px-3 py-2 rounded-lg text-xs text-left text-[#161224] dark:text-[#F8F7FC] hover:bg-[#F3EEFC] dark:hover:bg-white/8 flex items-center gap-2 cursor-pointer"
                      >
                        <Heart className={`w-3.5 h-3.5 ${track.liked ? 'fill-current text-[#6D38C5] dark:text-[#C4B5FD]' : ''}`} />
                        <span>{track.liked ? 'Retirer des favoris' : 'Aimer ce titre'}</span>
                      </button>
                      {track.audioBlob && (
                        <button
                          type="button"
                          onClick={() => {
                            exportTrackToDevice(track);
                            setMenuTrackId(null);
                          }}
                          className="w-full px-3 py-2 rounded-lg text-xs text-left text-[#161224] dark:text-[#F8F7FC] hover:bg-[#F3EEFC] dark:hover:bg-white/8 flex items-center gap-2 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 text-[#6D38C5] dark:text-[#C4B5FD]" />
                          <span>Télécharger fichier</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteTrack(track.id);
                          setMenuTrackId(null);
                        }}
                        className="w-full px-3 py-2 rounded-lg text-xs text-left text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 flex items-center gap-2 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Supprimer hors-ligne</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
