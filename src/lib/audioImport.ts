import {DEFAULT_COVERS, saveTrack, updateTrack} from './db';
import {getYouTubeSessionHeaders} from './ytSession';
import type {AudioQualityFormat, OfflineTrack, YouTubeResult} from '../types/music';

function parseArtistAndTitle(filename: string): {title: string; artist: string} {
  const base = filename.replace(/\.[^/.]+$/, '').replace(/_/g, ' ').trim();
  const dashIdx = base.indexOf(' - ');
  if (dashIdx > 0 && dashIdx < base.length - 3) {
    return {
      artist: base.slice(0, dashIdx).trim(),
      title: base.slice(dashIdx + 3).trim(),
    };
  }
  return {
    title: base || 'Morceau importé',
    artist: 'Fichier local',
  };
}

function readMediaDuration(blob: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const isVideo = blob.type.startsWith('video/');
    const media = document.createElement(isVideo ? 'video' : 'audio');
    media.preload = 'metadata';
    const cleanup = () => URL.revokeObjectURL(url);
    media.onloadedmetadata = () => {
      const dur = Number.isFinite(media.duration) ? Math.round(media.duration) : 0;
      cleanup();
      resolve(dur);
    };
    media.onerror = () => {
      cleanup();
      resolve(0);
    };
    media.src = url;
  });
}

function inferLocalMimeType(file: File, ext: string): string {
  if (file.type) return file.type;
  if (ext === 'mp4' || ext === 'm4v' || ext === 'mov') return 'video/mp4';
  if (ext === 'webm') return 'video/webm';
  if (ext === 'm4a') return 'audio/mp4';
  return 'audio/mpeg';
}

export async function importLocalAudioFiles(files: FileList | File[]): Promise<OfflineTrack[]> {
  const list = Array.from(files);
  const imported: OfflineTrack[] = [];

  for (let i = 0; i < list.length; i++) {
    const file = list[i];
    if (
      !file.type.startsWith('audio/') &&
      !file.type.startsWith('video/') &&
      !/\.(mp3|m4a|wav|ogg|flac|aac|webm|opus|mp4|mov|m4v)$/i.test(file.name)
    ) {
      continue;
    }
    const {title, artist} = parseArtistAndTitle(file.name);
    const ext = file.name.split('.').pop()?.toLowerCase() || 'audio';
    const mimeType = inferLocalMimeType(file, ext);
    const durationSeconds = await readMediaDuration(file);
    const coverFallback = DEFAULT_COVERS[i % DEFAULT_COVERS.length];

    const track: OfflineTrack = {
      id: `local-${crypto.randomUUID()}`,
      title,
      artist,
      durationSeconds,
      sizeBytes: file.size,
      mimeType,
      format: ext,
      audioBlob: file,
      coverUrlFallback: coverFallback,
      addedAt: Date.now() + i,
      playCount: 0,
      liked: false,
      source: 'local',
    };
    await saveTrack(track);
    imported.push(track);
  }

  return imported;
}

export async function downloadYouTubeTrack(
  item: YouTubeResult,
  format: AudioQualityFormat,
  onProgress: (loaded: number, total: number, pct: number) => void,
): Promise<OfflineTrack> {
  const connectController = new AbortController();
  const connectTimer = window.setTimeout(() => connectController.abort(), 20000);
  let response: Response;
  try {
    response = await fetch(
      `/api/youtube/download?videoId=${encodeURIComponent(item.id)}&format=${format}`,
      {
        signal: connectController.signal,
        credentials: 'include',
        headers: getYouTubeSessionHeaders(),
      },
    );
  } finally {
    window.clearTimeout(connectTimer);
  }

  if (!response.ok) {
    let code = 'DOWNLOAD_FAILED';
    let message =
      format === 'mp4'
        ? 'Impossible de télécharger ce clip depuis YouTube.'
        : 'Impossible de télécharger ce morceau depuis YouTube.';
    try {
      const errData = (await response.json()) as {code?: string; error?: string};
      if (errData.code) code = errData.code;
      if (errData.error) message = errData.error;
    } catch {
      // Ignore JSON parse fallback
    }
    const err = new Error(message) as Error & {code?: string};
    err.code = code;
    throw err;
  }

  const contentLengthHeader = response.headers.get('Content-Length');
  const totalBytes = contentLengthHeader ? Number(contentLengthHeader) : 0;
  const trackFormat = response.headers.get('X-Track-Format') || format;
  const defaultMime =
    format === 'mp4' ? 'video/mp4' : format === 'mp3' ? 'audio/mpeg' : 'audio/mp4';
  const mimeType = response.headers.get('Content-Type') || defaultMime;

  if (!response.body) {
    throw new Error('Flux média vide.');
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;

  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.byteLength;
      const pct =
        totalBytes > 0
          ? Math.min(99, Math.round((loaded / totalBytes) * 100))
          : Math.min(95, 15 + Math.round(loaded / 262144) * 3);
      onProgress(loaded, totalBytes, pct);
    }
  }

  const audioBlob = new Blob(chunks as BlobPart[], {type: mimeType});
  if (audioBlob.size < 1024) {
    throw new Error('Le fichier téléchargé est invalide ou vide.');
  }

  // Fetch thumbnail blob locally for 100% offline cover display
  let coverBlob: Blob | undefined;
  try {
    const thumbRes = await fetch(item.thumbnailUrl, {
      signal: AbortSignal.timeout(2500),
    });
    if (thumbRes.ok) {
      coverBlob = await thumbRes.blob();
    }
  } catch {
    // Fallback to studio cover if thumbnail unavailable
  }

  const measuredDuration =
    item.durationSeconds > 0 ? item.durationSeconds : await readMediaDuration(audioBlob);

  const track: OfflineTrack = {
    id: `yt-${item.id}`,
    youtubeId: item.id,
    title: item.title,
    artist: item.artist,
    durationSeconds: measuredDuration,
    sizeBytes: audioBlob.size,
    mimeType,
    format: trackFormat,
    audioBlob,
    coverBlob,
    coverUrlFallback: DEFAULT_COVERS[0],
    addedAt: Date.now(),
    playCount: 0,
    liked: false,
    source: 'youtube',
  };

  await saveTrack(track);
  onProgress(audioBlob.size, audioBlob.size, 100);
  return track;
}

export async function saveYouTubeStreamTrack(item: YouTubeResult): Promise<OfflineTrack> {
  let coverBlob: Blob | undefined;
  try {
    const thumbRes = await fetch(item.thumbnailUrl, {
      signal: AbortSignal.timeout(2500),
    });
    if (thumbRes.ok) {
      coverBlob = await thumbRes.blob();
    }
  } catch {
    // Fallback to studio cover
  }

  const track: OfflineTrack = {
    id: `yt-${item.id}`,
    youtubeId: item.id,
    title: item.title,
    artist: item.artist,
    durationSeconds: item.durationSeconds,
    sizeBytes: 0,
    mimeType: 'video/youtube',
    format: 'youtube',
    coverBlob,
    coverUrlFallback: DEFAULT_COVERS[0],
    addedAt: Date.now(),
    playCount: 0,
    liked: false,
    source: 'youtube',
  };

  await saveTrack(track);
  return track;
}

export async function downloadAudiusTrack(
  item: YouTubeResult,
  onProgress: (loaded: number, total: number, pct: number) => void,
): Promise<OfflineTrack> {
  const connectController = new AbortController();
  const connectTimer = window.setTimeout(() => connectController.abort(), 15000);
  let response: Response;
  try {
    response = await fetch(
      `/api/audius/download?trackId=${encodeURIComponent(item.id)}`,
      {signal: connectController.signal},
    );
  } finally {
    window.clearTimeout(connectTimer);
  }

  if (!response.ok || !response.body) {
    throw new Error('Impossible de télécharger ce morceau MP3.');
  }

  const contentLengthHeader = response.headers.get('Content-Length');
  const totalBytes = contentLengthHeader ? Number(contentLengthHeader) : 0;
  const mimeType = response.headers.get('Content-Type') || 'audio/mpeg';

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;

  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.byteLength;
      const pct =
        totalBytes > 0
          ? Math.min(99, Math.round((loaded / totalBytes) * 100))
          : Math.min(95, 15 + Math.round(loaded / 65536) * 5);
      onProgress(loaded, totalBytes, pct);
    }
  }

  const audioBlob = new Blob(chunks as BlobPart[], {type: mimeType});
  if (audioBlob.size < 1024) {
    throw new Error('Le fichier MP3 téléchargé est vide.');
  }

  let coverBlob: Blob | undefined;
  try {
    const thumbRes = await fetch(item.thumbnailUrl, {
      signal: AbortSignal.timeout(3000),
    });
    if (thumbRes.ok) {
      coverBlob = await thumbRes.blob();
    }
  } catch {
    // Fallback to studio cover
  }

  const measuredDuration =
    item.durationSeconds > 0
      ? item.durationSeconds
      : await readMediaDuration(audioBlob);

  const track: OfflineTrack = {
    id: `audius-${item.id}`,
    title: item.title,
    artist: item.artist,
    durationSeconds: measuredDuration,
    sizeBytes: audioBlob.size,
    mimeType,
    format: 'mp3',
    audioBlob,
    coverBlob,
    coverUrlFallback: DEFAULT_COVERS[0],
    addedAt: Date.now(),
    playCount: 0,
    liked: false,
    source: 'audius',
  };

  await saveTrack(track);
  onProgress(audioBlob.size, audioBlob.size, 100);
  return track;
}

export async function attachAudioFileToTrack(
  trackId: string,
  file: File,
): Promise<OfflineTrack | undefined> {
  const ext = file.name.split('.').pop()?.toLowerCase() || 'mp4';
  const mimeType = inferLocalMimeType(file, ext);
  const durationSeconds = await readMediaDuration(
    file.type ? file : new Blob([file], {type: mimeType}),
  );
  const patch: Partial<Omit<OfflineTrack, 'id'>> = {
    audioBlob: file,
    sizeBytes: file.size,
    mimeType,
    format: ext,
  };
  if (durationSeconds > 0) {
    patch.durationSeconds = durationSeconds;
  }
  return updateTrack(trackId, patch);
}

export function exportTrackToDevice(track: OfflineTrack): void {
  if (!track.audioBlob) return;
  const safeBase = `${track.artist} - ${track.title}`
    .replace(/[^a-zA-Z0-9À-ÿ\s\-_().]/g, '')
    .trim() || 'dnl-morceau';
  const ext = track.format || 'm4a';
  const url = URL.createObjectURL(track.audioBlob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${safeBase}.${ext}`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

