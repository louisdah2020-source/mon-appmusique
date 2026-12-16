export type TrackSource = 'youtube' | 'local' | 'audius';
export type ExplorerSource = 'audius' | 'youtube';

export interface OfflineTrack {
  id: string;
  youtubeId?: string;
  title: string;
  artist: string;
  durationSeconds: number;
  sizeBytes: number;
  mimeType: string;
  format: string;
  audioBlob?: Blob;
  coverBlob?: Blob;
  coverUrlFallback?: string;
  addedAt: number;
  playCount: number;
  liked: boolean;
  source: TrackSource;
}

export interface OfflinePlaylist {
  id: string;
  name: string;
  description: string;
  coverImage: string;
  trackIds: string[];
  createdAt: number;
}

export interface YouTubeResult {
  id: string;
  title: string;
  artist: string;
  durationSeconds: number;
  durationText: string;
  thumbnailUrl: string;
  viewsText: string;
  source?: ExplorerSource;
}

export interface DownloadTask {
  videoId: string;
  title: string;
  artist: string;
  thumbnailUrl: string;
  status: 'downloading' | 'saving' | 'error' | 'done';
  progress: number;
  bytesLoaded: number;
  bytesTotal: number;
  errorCode?: string;
  errorMessage?: string;
}

export type NavTab = 'home' | 'explore' | 'library';
export type RepeatMode = 'off' | 'all' | 'one';
export type AudioQualityFormat = 'mp4' | 'm4a' | 'mp3';
export type ThemeMode = 'light' | 'dark';
