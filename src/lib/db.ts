import {openDB, type DBSchema, type IDBPDatabase} from 'idb';
import type {OfflinePlaylist, OfflineTrack} from '../types/music';

interface SillageDBSchema extends DBSchema {
  tracks: {
    key: string;
    value: OfflineTrack;
    indexes: {
      'by-addedAt': number;
      'by-youtubeId': string;
    };
  };
  playlists: {
    key: string;
    value: OfflinePlaylist;
    indexes: {
      'by-createdAt': number;
    };
  };
}

const DB_NAME = 'sillage-offline-music';
const DB_VERSION = 1;

export const SILLAGE_ARTWORKS = {
  mixFrequences: '/src/assets/images/sillage_mix_frequences_1797422117371.jpg',
  echappeeBelle: '/src/assets/images/sillage_echappee_belle_1797422115973.jpg',
  ondeCalme: '/src/assets/images/sillage_onde_calme_1797422116732.jpg',
  minuitMagnetique: '/src/assets/images/sillage_minuit_magnetique_1797422117023.jpg',
};

export const DEFAULT_COVERS = [
  SILLAGE_ARTWORKS.minuitMagnetique,
  SILLAGE_ARTWORKS.mixFrequences,
  SILLAGE_ARTWORKS.echappeeBelle,
  SILLAGE_ARTWORKS.ondeCalme,
];

function createAmbientPadWavBlob(
  frequencies: number[],
  durationSeconds: number,
): Blob {
  const sampleRate = 22050;
  const numSamples = Math.floor(sampleRate * durationSeconds);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const fadeIn = Math.min(1, t / 1.5);
    const fadeOut = Math.min(1, (durationSeconds - t) / 1.5);
    const env = fadeIn * fadeOut;
    const lfo = 0.72 + 0.28 * Math.sin(2 * Math.PI * 0.25 * t);
    let sample = 0;
    for (let f = 0; f < frequencies.length; f++) {
      const freq = frequencies[f];
      sample += Math.sin(2 * Math.PI * freq * t + f * 0.7) / frequencies.length;
    }
    const pcm = Math.max(-1, Math.min(1, sample * 0.28 * env * lfo));
    view.setInt16(44 + i * 2, Math.round(pcm * 32767), true);
  }

  return new Blob([buffer], {type: 'audio/wav'});
}

const STARTER_PLAYLISTS: OfflinePlaylist[] = [
  {
    id: 'pl-frequences',
    name: 'Fréquences de nuit',
    description: 'Électro douce & synthés',
    coverImage: SILLAGE_ARTWORKS.mixFrequences,
    trackIds: ['starter-minuit-magnetique', 'starter-horizon-pale'],
    createdAt: Date.now() - 3000,
  },
  {
    id: 'pl-echappee',
    name: 'Échappée belle',
    description: 'Indie & dream pop',
    coverImage: SILLAGE_ARTWORKS.echappeeBelle,
    trackIds: ['starter-horizon-pale'],
    createdAt: Date.now() - 2000,
  },
  {
    id: 'pl-onde-calme',
    name: 'Onde calme',
    description: 'Ambient & textures',
    coverImage: SILLAGE_ARTWORKS.ondeCalme,
    trackIds: ['starter-minuit-magnetique'],
    createdAt: Date.now() - 1000,
  },
];

let dbPromise: Promise<IDBPDatabase<SillageDBSchema>> | null = null;
let seeded = false;

async function getDB(): Promise<IDBPDatabase<SillageDBSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<SillageDBSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('tracks')) {
          const trackStore = db.createObjectStore('tracks', {keyPath: 'id'});
          trackStore.createIndex('by-addedAt', 'addedAt');
          trackStore.createIndex('by-youtubeId', 'youtubeId');
        }
        if (!db.objectStoreNames.contains('playlists')) {
          const playlistStore = db.createObjectStore('playlists', {keyPath: 'id'});
          playlistStore.createIndex('by-createdAt', 'createdAt');
        }
      },
    });
  }
  const db = await dbPromise;
  if (!seeded) {
    seeded = true;
    const plCount = await db.count('playlists');
    if (plCount === 0 && !localStorage.getItem('sillage-initialized')) {
      const starterTracks: OfflineTrack[] = [
        {
          id: 'starter-minuit-magnetique',
          title: 'Minuit magnétique',
          artist: 'Nova Lune',
          durationSeconds: 18,
          sizeBytes: createAmbientPadWavBlob([220, 277.18, 329.63, 440], 18).size,
          mimeType: 'audio/wav',
          format: 'wav',
          audioBlob: createAmbientPadWavBlob([220, 277.18, 329.63, 440], 18),
          coverUrlFallback: SILLAGE_ARTWORKS.minuitMagnetique,
          addedAt: Date.now() - 1000,
          playCount: 12,
          liked: true,
          source: 'local',
        },
        {
          id: 'starter-horizon-pale',
          title: 'Horizon pâle',
          artist: 'Elio Serein',
          durationSeconds: 16,
          sizeBytes: createAmbientPadWavBlob([196, 246.94, 293.66, 392], 16).size,
          mimeType: 'audio/wav',
          format: 'wav',
          audioBlob: createAmbientPadWavBlob([196, 246.94, 293.66, 392], 16),
          coverUrlFallback: SILLAGE_ARTWORKS.ondeCalme,
          addedAt: Date.now() - 2000,
          playCount: 8,
          liked: false,
          source: 'local',
        },
      ];

      const tx = db.transaction(['tracks', 'playlists'], 'readwrite');
      for (const tr of starterTracks) {
        await tx.objectStore('tracks').put(tr);
      }
      for (const pl of STARTER_PLAYLISTS) {
        await tx.objectStore('playlists').put(pl);
      }
      await tx.done;
      localStorage.setItem('sillage-initialized', '1');
    }
  }
  return db;
}

export async function getAllTracks(): Promise<OfflineTrack[]> {
  const db = await getDB();
  const items = await db.getAllFromIndex('tracks', 'by-addedAt');
  return items.reverse();
}

export async function saveTrack(track: OfflineTrack): Promise<void> {
  const db = await getDB();
  await db.put('tracks', track);
}

export async function updateTrack(
  id: string,
  patch: Partial<Omit<OfflineTrack, 'id'>>,
): Promise<OfflineTrack | undefined> {
  const db = await getDB();
  const existing = await db.get('tracks', id);
  if (!existing) return undefined;
  const updated: OfflineTrack = {...existing, ...patch};
  await db.put('tracks', updated);
  return updated;
}

export async function deleteTrack(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('tracks', id);
  const playlists = await db.getAll('playlists');
  const tx = db.transaction('playlists', 'readwrite');
  for (const pl of playlists) {
    if (pl.trackIds.includes(id)) {
      await tx.store.put({
        ...pl,
        trackIds: pl.trackIds.filter((tid) => tid !== id),
      });
    }
  }
  await tx.done;
}

export async function clearAllTracks(): Promise<void> {
  const db = await getDB();
  await db.clear('tracks');
  const playlists = await db.getAll('playlists');
  const tx = db.transaction('playlists', 'readwrite');
  for (const pl of playlists) {
    await tx.store.put({...pl, trackIds: []});
  }
  await tx.done;
}

export async function getAllPlaylists(): Promise<OfflinePlaylist[]> {
  const db = await getDB();
  const items = await db.getAllFromIndex('playlists', 'by-createdAt');
  return items.reverse();
}

export async function savePlaylist(playlist: OfflinePlaylist): Promise<void> {
  const db = await getDB();
  await db.put('playlists', playlist);
}

export async function deletePlaylist(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('playlists', id);
}

export async function getStorageUsage(): Promise<{usage: number; quota: number}> {
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      return {
        usage: est.usage ?? 0,
        quota: est.quota ?? 0,
      };
    } catch {
      return {usage: 0, quota: 0};
    }
  }
  return {usage: 0, quota: 0};
}
