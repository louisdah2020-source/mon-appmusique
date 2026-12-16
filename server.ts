import 'dotenv/config';
import express, {type Request, type Response} from 'express';
import {spawn} from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Readable} from 'node:stream';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import {Ytdl} from '@distube/ytdl-core';
import ytSearch from 'yt-search';
import {Innertube, Platform} from 'youtubei.js';

// Provide sandboxed JS evaluator required by youtubei.js v18+ to decipher stream URLs
Platform.shim.eval = async (data) => {
  const code = `(function() { ${data.output} })()`;
  return vm.runInNewContext(
    code,
    {
      URL,
      URLSearchParams,
      encodeURIComponent,
      decodeURIComponent,
      Math,
      Date,
      Array,
      Object,
      String,
      Number,
      Boolean,
      RegExp,
      JSON,
      parseInt,
      parseFloat,
      isNaN,
      isFinite,
      Error,
      TypeError,
      RangeError,
    },
    {timeout: 2000},
  ) as Record<string, unknown>;
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
const AUDIUS_ID_REGEX = /^[a-zA-Z0-9_-]{3,32}$/;
const SESSION_ID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const YT_SESSION_STORE_PATH = path.join(os.tmpdir(), 'dnl-yt-oauth-sessions.json');

interface YouTubeSearchResult {
  id: string;
  title: string;
  artist: string;
  durationSeconds: number;
  durationText: string;
  thumbnailUrl: string;
  viewsText: string;
  source?: 'youtube' | 'audius';
}

let cachedInnertube: Innertube | null = null;
let innertubePromise: Promise<Innertube> | null = null;
let botBlockedUntil = 0;

type OAuthCredentials = Parameters<Innertube['session']['signIn']>[0];

interface YouTubeAuthSession {
  yt?: Innertube;
  credentials?: OAuthCredentials;
  pending?: {
    verificationUrl: string;
    userCode: string;
    startedAt: number;
  };
  error?: string;
}

const youtubeAuthSessions = new Map<string, YouTubeAuthSession>();

// Restore persisted session OAuth tokens across dev server restarts
try {
  if (fs.existsSync(YT_SESSION_STORE_PATH)) {
    const raw = fs.readFileSync(YT_SESSION_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, OAuthCredentials>;
    for (const [sid, creds] of Object.entries(parsed)) {
      if (SESSION_ID_REGEX.test(sid) && creds) {
        youtubeAuthSessions.set(sid, {credentials: creds});
      }
    }
  }
} catch {
  // Ignore corrupted temp store
}

function persistYouTubeSessions(): void {
  try {
    const serializable: Record<string, OAuthCredentials> = {};
    for (const [sid, sess] of youtubeAuthSessions.entries()) {
      if (sess.credentials) {
        serializable[sid] = sess.credentials;
      }
    }
    fs.writeFileSync(YT_SESSION_STORE_PATH, JSON.stringify(serializable), {
      mode: 0o600,
    });
  } catch {
    // Ignore disk write failure in read-only sandboxes
  }
}

function getOrCreateSessionId(req: Request, res: Response): string {
  const headerSid = req.headers['x-dnl-session'];
  if (typeof headerSid === 'string' && SESSION_ID_REGEX.test(headerSid.trim())) {
    return headerSid.trim();
  }
  const rawCookie = req.headers.cookie || '';
  for (const part of rawCookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === 'dnl_sid') {
      const val = decodeURIComponent(rest.join('='));
      if (SESSION_ID_REGEX.test(val)) {
        return val;
      }
    }
  }
  const newSid = crypto.randomUUID();
  const isHttps =
    req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = [
    `dnl_sid=${encodeURIComponent(newSid)}`,
    'Path=/',
    'HttpOnly',
    'Max-Age=2592000',
    isHttps ? 'SameSite=None; Secure' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
  return newSid;
}

async function getAuthenticatedInnertube(
  sid: string,
): Promise<Innertube | null> {
  const sess = youtubeAuthSessions.get(sid);
  if (!sess?.credentials) return null;
  if (sess.yt && sess.yt.session.logged_in) {
    return sess.yt;
  }
  const yt = await Innertube.create({generate_session_locally: true});
  yt.session.on('update-credentials', ({credentials}) => {
    if (credentials) {
      sess.credentials = credentials;
      persistYouTubeSessions();
    }
  });
  await yt.session.signIn(sess.credentials);
  sess.yt = yt;
  return yt;
}

async function getInnertube(): Promise<Innertube> {
  if (cachedInnertube) {
    return cachedInnertube;
  }
  if (!innertubePromise) {
    const cookie = process.env.YOUTUBE_COOKIE?.trim();
    innertubePromise = Innertube.create(
      cookie ? {cookie} : {generate_session_locally: true},
    )
      .then((yt) => {
        cachedInnertube = yt;
        return yt;
      })
      .catch((err) => {
        innertubePromise = null;
        throw err;
      });
  }
  return innertubePromise;
}

function createYtdlClient(): Ytdl {
  const cookie = process.env.YOUTUBE_COOKIE?.trim();
  return new Ytdl(cookie ? {cookie, timeoutMs: 4000} : {timeoutMs: 4000});
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timeout`)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

async function checkWatchPageRestriction(
  videoId: string,
  cookie?: string,
): Promise<'bot' | 'unplayable' | null> {
  try {
    const headers: Record<string, string> = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
    };
    if (cookie) {
      headers.Cookie = cookie;
    }
    const resp = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
      headers,
      signal: AbortSignal.timeout(3000),
    });
    if (!resp.ok) return null;
    const html = await resp.text();
    if (
      html.includes('"status":"LOGIN_REQUIRED"') ||
      html.includes('Sign in to confirm you') ||
      html.includes('confirm you’re not a bot')
    ) {
      return 'bot';
    }
    if (
      html.includes('"status":"UNPLAYABLE"') ||
      html.includes('"status":"ERROR"')
    ) {
      return 'unplayable';
    }
    return null;
  } catch {
    return null;
  }
}

function extractYouTubeVideoId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (VIDEO_ID_REGEX.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const allowedHosts = new Set([
      'youtube.com',
      'www.youtube.com',
      'm.youtube.com',
      'music.youtube.com',
      'youtu.be',
    ]);
    if (!allowedHosts.has(host)) {
      return null;
    }
    if (host === 'youtu.be') {
      const candidate = parsed.pathname.replace(/^\//, '').split('/')[0] ?? '';
      return VIDEO_ID_REGEX.test(candidate) ? candidate : null;
    }
    const vParam = parsed.searchParams.get('v') ?? '';
    if (VIDEO_ID_REGEX.test(vParam)) {
      return vParam;
    }
    const parts = parsed.pathname.split('/').filter(Boolean);
    if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && parts[1]) {
      return VIDEO_ID_REGEX.test(parts[1]) ? parts[1] : null;
    }
    return null;
  } catch {
    return null;
  }
}

function formatSeconds(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return '0:00';
  }
  const s = Math.floor(totalSeconds);
  const hours = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatViewsFr(views: number): string {
  if (!Number.isFinite(views) || views <= 0) return '';
  if (views >= 1_000_000) {
    return `${(views / 1_000_000).toFixed(1).replace('.0', '')} M vues`;
  }
  if (views >= 1_000) {
    return `${Math.round(views / 1_000)} k vues`;
  }
  return `${views} vues`;
}

function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[^a-zA-Z0-9\s\-_().]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return cleaned || 'dnl-track';
}

function isBotCheckError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  return (
    lower.includes('not a bot') ||
    lower.includes('login_required') ||
    lower.includes('login required') ||
    lower.includes('confirm you') ||
    lower.includes('sign in') ||
    lower.includes('status code 403') ||
    lower.includes('player request failed')
  );
}

async function resolveVideoMetadata(videoId: string): Promise<YouTubeSearchResult> {
  // Primary: yt-search video lookup
  try {
    const v = await ytSearch({videoId});
    if (v && v.title) {
      const dur = Number(v.seconds || 0);
      return {
        id: videoId,
        title: v.title,
        artist: v.author?.name || 'YouTube',
        durationSeconds: dur,
        durationText: v.timestamp || formatSeconds(dur),
        thumbnailUrl: `/api/youtube/thumbnail?id=${videoId}`,
        viewsText: formatViewsFr(Number(v.views || 0)),
      };
    }
  } catch {
    // Fallback to oEmbed below
  }

  // Fallback: official YouTube oEmbed endpoint
  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
    `https://www.youtube.com/watch?v=${videoId}`,
  )}&format=json`;
  const oRes = await fetch(oembedUrl, {signal: AbortSignal.timeout(5000)});
  if (oRes.ok) {
    const data = (await oRes.json()) as {title?: string; author_name?: string};
    return {
      id: videoId,
      title: data.title || 'Titre YouTube',
      artist: data.author_name || 'YouTube',
      durationSeconds: 0,
      durationText: '0:00',
      thumbnailUrl: `/api/youtube/thumbnail?id=${videoId}`,
      viewsText: '',
    };
  }

  throw new Error('Metadata lookup failed');
}

function formatPlaysFr(plays: number): string {
  if (!Number.isFinite(plays) || plays <= 0) return '';
  if (plays >= 1_000_000) {
    return `${(plays / 1_000_000).toFixed(1).replace('.0', '')} M écoutes`;
  }
  if (plays >= 1_000) {
    return `${Math.round(plays / 1_000)} k écoutes`;
  }
  return `${plays} écoutes`;
}

function pipeStreamAsMp3(
  sourceStream: Readable,
  res: Response,
  title: string,
): void {
  const ff = spawn(
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      'pipe:0',
      '-vn',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '192k',
      '-f',
      'mp3',
      'pipe:1',
    ],
    {shell: false},
  );

  let settled = false;
  ff.on('error', (err) => {
    if (settled) return;
    settled = true;
    sourceStream.destroy();
    if (!res.headersSent) {
      res.status(501).json({
        code: 'FFMPEG_UNAVAILABLE',
        error:
          'Conversion MP3 indisponible (ffmpeg absent sur ce serveur). Choisissez Clip MP4 ou M4A.',
      });
    } else {
      res.end();
    }
    console.warn('ffmpeg spawn error:', err);
  });

  sourceStream.on('error', () => {
    if (!settled) {
      settled = true;
      ff.kill('SIGKILL');
    }
  });
  res.on('close', () => {
    settled = true;
    sourceStream.destroy();
    ff.kill('SIGKILL');
  });

  res.setHeader('Content-Type', 'audio/mpeg');
  res.setHeader('Content-Disposition', `attachment; filename="${title}.mp3"`);
  res.setHeader('X-Track-Format', 'mp3');

  sourceStream.pipe(ff.stdin);
  ff.stdout.pipe(res);
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({limit: '1mb'}));

  // YouTube TV Device-Code OAuth status for offline extraction
  app.get('/api/youtube/auth/status', (req: Request, res: Response) => {
    const sid = getOrCreateSessionId(req, res);
    const sess = youtubeAuthSessions.get(sid);
    res.json({
      connected: Boolean(sess?.credentials),
      hasServerCookie: Boolean(process.env.YOUTUBE_COOKIE?.trim()),
      pending: sess?.pending || null,
      error: sess?.error || null,
    });
  });

  app.post('/api/youtube/auth/start', async (req: Request, res: Response) => {
    const sid = getOrCreateSessionId(req, res);
    const force = Boolean((req.body as {force?: boolean} | undefined)?.force);
    let sess = youtubeAuthSessions.get(sid);
    if (sess?.credentials && !force) {
      res.json({connected: true});
      return;
    }
    if (!force && sess?.pending && Date.now() - sess.pending.startedAt < 120_000) {
      res.json({connected: false, pending: sess.pending});
      return;
    }

    sess = {};
    youtubeAuthSessions.set(sid, sess);

    try {
      const yt = await Innertube.create({generate_session_locally: true});
      sess.yt = yt;

      const pendingPromise = new Promise<{
        verificationUrl: string;
        userCode: string;
      }>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error('Délai dépassé pour le code Google.')),
          6000,
        );
        yt.session.on('auth-pending', (data) => {
          clearTimeout(timer);
          sess!.pending = {
            verificationUrl: data.verification_url,
            userCode: data.user_code,
            startedAt: Date.now(),
          };
          sess!.error = undefined;
          resolve({
            verificationUrl: data.verification_url,
            userCode: data.user_code,
          });
        });
        yt.session.on('auth', ({credentials}) => {
          clearTimeout(timer);
          if (credentials) {
            sess!.credentials = credentials;
            sess!.pending = undefined;
            sess!.error = undefined;
            persistYouTubeSessions();
          }
        });
        yt.session.on('update-credentials', ({credentials}) => {
          if (credentials) {
            sess!.credentials = credentials;
            persistYouTubeSessions();
          }
        });
        yt.session.on('auth-error', (err) => {
          clearTimeout(timer);
          sess!.pending = undefined;
          sess!.error = err?.message || 'Authentification YouTube refusée.';
          reject(err);
        });
      });

      void yt.session.signIn().catch((err) => {
        sess!.pending = undefined;
        sess!.error =
          err instanceof Error ? err.message : 'Erreur d’authentification YouTube.';
      });

      const pending = await pendingPromise;
      res.json({connected: false, pending});
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : 'Impossible de démarrer la connexion YouTube.',
      });
    }
  });

  app.post('/api/youtube/auth/logout', async (req: Request, res: Response) => {
    const sid = getOrCreateSessionId(req, res);
    const sess = youtubeAuthSessions.get(sid);
    if (sess?.yt) {
      try {
        await sess.yt.session.signOut();
      } catch {
        // Ignore signOut failures
      }
    }
    youtubeAuthSessions.delete(sid);
    persistYouTubeSessions();
    res.json({connected: false});
  });

  // Audius open MP3 catalog search (guaranteed offline MP3 download)
  app.get('/api/audius/search', async (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q || q.length > 200) {
      res.status(400).json({error: 'Requête de recherche invalide.'});
      return;
    }

    try {
      const url = `https://api.audius.co/v1/tracks/search?query=${encodeURIComponent(q)}&app_name=DNL`;
      const upstream = await fetch(url, {signal: AbortSignal.timeout(7000)});
      if (!upstream.ok) {
        throw new Error(`Audius HTTP ${upstream.status}`);
      }
      const payload = (await upstream.json()) as {
        data?: Array<{
          id?: string;
          title?: string;
          duration?: number;
          play_count?: number;
          is_streamable?: boolean;
          user?: {name?: string};
        }>;
      };

      const results: YouTubeSearchResult[] = [];
      for (const item of payload.data || []) {
        if (!item.id || !AUDIUS_ID_REGEX.test(item.id)) continue;
        if (item.is_streamable === false) continue;
        const dur = Number(item.duration || 0);
        results.push({
          id: item.id,
          title: item.title || 'Sans titre',
          artist: item.user?.name || 'Artiste indépendant',
          durationSeconds: dur,
          durationText: formatSeconds(dur),
          thumbnailUrl: `/api/audius/thumbnail?id=${item.id}`,
          viewsText: formatPlaysFr(Number(item.play_count || 0)),
          source: 'audius',
        });
        if (results.length >= 20) break;
      }

      res.json({results});
    } catch (err) {
      console.error('Audius search failed:', err);
      res.status(502).json({
        error: 'Impossible de contacter le catalogue audio libre pour la recherche.',
      });
    }
  });

  // SSRF-safe Audius artwork proxy
  app.get('/api/audius/thumbnail', async (req: Request, res: Response) => {
    const id = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    if (!AUDIUS_ID_REGEX.test(id)) {
      res.status(400).send('Invalid track id');
      return;
    }

    try {
      const metaRes = await fetch(
        `https://api.audius.co/v1/tracks/${id}?app_name=DNL`,
        {signal: AbortSignal.timeout(5000)},
      );
      if (!metaRes.ok) {
        res.status(404).send('Track unavailable');
        return;
      }
      const meta = (await metaRes.json()) as {
        data?: {artwork?: {'480x480'?: string; '150x150'?: string}};
      };
      const artUrl =
        meta.data?.artwork?.['480x480'] || meta.data?.artwork?.['150x150'];
      if (!artUrl || !artUrl.startsWith('https://')) {
        res.status(404).send('Artwork unavailable');
        return;
      }

      const imgRes = await fetch(artUrl, {signal: AbortSignal.timeout(5000)});
      if (!imgRes.ok) {
        res.status(imgRes.status).send('Artwork fetch failed');
        return;
      }
      const buffer = Buffer.from(await imgRes.arrayBuffer());
      res.setHeader(
        'Content-Type',
        imgRes.headers.get('content-type') || 'image/jpeg',
      );
      res.setHeader('Cache-Control', 'public, max-age=604800');
      res.send(buffer);
    } catch {
      res.status(502).send('Artwork proxy error');
    }
  });

  // Fast direct MP3 stream download from Audius for offline IndexedDB storage
  app.get('/api/audius/download', async (req: Request, res: Response) => {
    const trackId =
      typeof req.query.trackId === 'string' ? req.query.trackId.trim() : '';
    if (!AUDIUS_ID_REGEX.test(trackId)) {
      res.status(400).json({error: 'Identifiant audio invalide.'});
      return;
    }

    try {
      const streamUrl = `https://api.audius.co/v1/tracks/${trackId}/stream?app_name=DNL`;
      const upstream = await fetch(streamUrl, {
        redirect: 'follow',
        signal: AbortSignal.timeout(15000),
      });
      if (!upstream.ok || !upstream.body) {
        res.status(502).json({
          code: 'AUDIUS_DOWNLOAD_FAILED',
          error: 'Flux MP3 indisponible pour ce morceau.',
        });
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'audio/mpeg';
      const contentLength = upstream.headers.get('content-length');
      res.setHeader('Content-Type', contentType);
      res.setHeader('X-Track-Format', 'mp3');
      if (contentLength) {
        res.setHeader('Content-Length', contentLength);
      }

      const nodeStream = Readable.fromWeb(
        upstream.body as unknown as import('node:stream/web').ReadableStream,
      );
      res.on('close', () => nodeStream.destroy());
      nodeStream.pipe(res);
    } catch (err) {
      console.error('Audius download failed:', err);
      res.status(502).json({
        code: 'AUDIUS_DOWNLOAD_FAILED',
        error: 'Échec du téléchargement MP3.',
      });
    }
  });

  // Search YouTube videos
  app.get('/api/youtube/search', async (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q || q.length > 200) {
      res.status(400).json({error: 'Requête de recherche invalide.'});
      return;
    }

    const directId = extractYouTubeVideoId(q);
    try {
      if (directId) {
        const item = await resolveVideoMetadata(directId);
        res.json({results: [item]});
        return;
      }

      // Primary search via yt-search (scrapes standard results page cleanly)
      try {
        const searchRes = await ytSearch(q);
        const results: YouTubeSearchResult[] = [];
        for (const v of searchRes.videos || []) {
          if (!v.videoId || !VIDEO_ID_REGEX.test(v.videoId)) continue;
          const dur = Number(v.seconds || 0);
          results.push({
            id: v.videoId,
            title: v.title || 'Sans titre',
            artist: v.author?.name || 'Artiste inconnu',
            durationSeconds: dur,
            durationText: v.timestamp || formatSeconds(dur),
            thumbnailUrl: `/api/youtube/thumbnail?id=${v.videoId}`,
            viewsText: formatViewsFr(Number(v.views || 0)),
          });
          if (results.length >= 18) break;
        }
        if (results.length > 0) {
          res.json({results});
          return;
        }
      } catch (ytSearchErr) {
        console.warn('yt-search failed, falling back to youtubei.js:', ytSearchErr);
      }

      // Fallback search via youtubei.js
      const yt = await getInnertube();
      const search = await yt.search(q, {type: 'video'});
      const results: YouTubeSearchResult[] = [];
      for (const video of search.videos) {
        const v = video as unknown as {
          id?: string;
          title?: {toString(): string};
          author?: {name?: string};
          duration?: {seconds?: number; text?: string};
          short_view_count?: {toString(): string};
        };
        if (!v.id || !VIDEO_ID_REGEX.test(v.id)) continue;
        const durationSec = Number(v.duration?.seconds || 0);
        results.push({
          id: v.id,
          title: v.title?.toString() || 'Sans titre',
          artist: v.author?.name || 'Artiste inconnu',
          durationSeconds: durationSec,
          durationText: v.duration?.text || formatSeconds(durationSec),
          thumbnailUrl: `/api/youtube/thumbnail?id=${v.id}`,
          viewsText: v.short_view_count?.toString() || '',
        });
        if (results.length >= 18) break;
      }

      res.json({results});
    } catch (err) {
      console.error('YouTube search failed:', err);
      res.status(502).json({
        error: 'Impossible de contacter YouTube pour la recherche.',
      });
    }
  });

  // Resolve YouTube URL metadata
  app.get('/api/youtube/info', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const videoId = extractYouTubeVideoId(rawUrl);
    if (!videoId) {
      res.status(400).json({error: 'Lien ou identifiant YouTube invalide.'});
      return;
    }

    try {
      const item = await resolveVideoMetadata(videoId);
      res.json({item});
    } catch (err) {
      console.error('YouTube info failed:', err);
      res.status(502).json({error: 'Impossible de lire les informations de la vidéo.'});
    }
  });

  // Safe SSRF-locked thumbnail proxy for CORS-free IndexedDB offline cover storage
  app.get('/api/youtube/thumbnail', async (req: Request, res: Response) => {
    const id = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    if (!VIDEO_ID_REGEX.test(id)) {
      res.status(400).send('Invalid video id');
      return;
    }
    const targetUrl = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
    try {
      const upstream = await fetch(targetUrl, {
        signal: AbortSignal.timeout(8000),
      });
      if (!upstream.ok) {
        res.status(upstream.status).send('Thumbnail unavailable');
        return;
      }
      const buffer = Buffer.from(await upstream.arrayBuffer());
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=604800');
      res.send(buffer);
    } catch {
      res.status(502).send('Thumbnail fetch failed');
    }
  });

  // Download video clip (mp4) or audio (m4a / mp3) from YouTube
  app.get('/api/youtube/download', async (req: Request, res: Response) => {
    const videoId = typeof req.query.videoId === 'string' ? req.query.videoId.trim() : '';
    const requestedFormat: 'mp4' | 'm4a' | 'mp3' =
      req.query.format === 'mp3'
        ? 'mp3'
        : req.query.format === 'm4a'
          ? 'm4a'
          : 'mp4';
    const isVideoRequest = requestedFormat === 'mp4';
    const streamType: 'video+audio' | 'audio' = isVideoRequest ? 'video+audio' : 'audio';

    if (!VIDEO_ID_REGEX.test(videoId)) {
      res.status(400).json({error: 'Identifiant vidéo YouTube invalide.'});
      return;
    }

    const sid = getOrCreateSessionId(req, res);
    const cookie = process.env.YOUTUBE_COOKIE?.trim();
    const authYt = await getAuthenticatedInnertube(sid).catch(() => null);
    const isAuthenticated = Boolean(cookie || authYt);

    if (!isAuthenticated && Date.now() < botBlockedUntil) {
      res.status(422).json({
        code: 'YOUTUBE_BOT_CHECK',
        error:
          'Connectez votre compte YouTube pour télécharger les clips hors-ligne.',
      });
      return;
    }

    // Fast <1s watch-page check when unauthenticated before spending time on player retries
    if (!isAuthenticated) {
      const watchStatus = await checkWatchPageRestriction(videoId, cookie);
      if (watchStatus === 'bot') {
        botBlockedUntil = Date.now() + 30_000;
        res.status(422).json({
          code: 'YOUTUBE_BOT_CHECK',
          error:
            'Connectez votre compte YouTube pour télécharger les clips hors-ligne.',
        });
        return;
      }
      if (watchStatus === 'unplayable') {
        res.status(422).json({
          code: 'YOUTUBE_UNPLAYABLE',
          error:
            'Flux média direct indisponible pour cette vidéo (direct ou restriction).',
        });
        return;
      }
    }

    const ytUrl = `https://www.youtube.com/watch?v=${videoId}`;

    // Strategy 1: youtubei.js Innertube download (prefers authenticated TV client when signed in)
    try {
      const yt = authYt || (await withTimeout(getInnertube(), 4000, 'Innertube init'));
      const downloadClients: Array<'TV' | 'TV_SIMPLY' | 'WEB'> = authYt
        ? ['TV', 'TV_SIMPLY', 'WEB']
        : ['WEB'];
      let title = videoId;
      let webStream: ReadableStream<Uint8Array> | null = null;
      let chosenMime = isVideoRequest ? 'video/mp4' : 'audio/mp4';
      let chosenExt: 'mp4' | 'm4a' | 'webm' = isVideoRequest ? 'mp4' : 'm4a';
      let chosenLength: number | undefined;
      let lastClientErr: unknown = null;

      for (const client of downloadClients) {
        try {
          const info = await withTimeout(
            yt.getBasicInfo(videoId, client === 'WEB' ? undefined : {client}),
            8000,
            `Innertube info ${client}`,
          );
          if (info.playability_status?.status === 'LOGIN_REQUIRED') {
            throw new Error(`LOGIN_REQUIRED (${client}): ${info.playability_status.reason || ''}`);
          }
          if (
            info.playability_status?.status === 'UNPLAYABLE' ||
            info.playability_status?.status === 'ERROR'
          ) {
            throw new Error(`UNPLAYABLE (${client}): ${info.playability_status.reason || ''}`);
          }
          title = sanitizeFilename(info.basic_info.title || videoId);

          let chosenFormat: ReturnType<typeof info.chooseFormat> | null = null;
          try {
            chosenFormat = info.chooseFormat({
              type: streamType,
              quality: 'best',
              format: 'mp4',
            });
          } catch {
            chosenFormat = info.chooseFormat({
              type: streamType,
              quality: 'best',
              format: 'any',
            });
          }

          const isWebm = chosenFormat.mime_type.includes('webm');
          chosenMime = isVideoRequest
            ? isWebm
              ? 'video/webm'
              : 'video/mp4'
            : isWebm
              ? 'audio/webm'
              : 'audio/mp4';
          chosenExt = isWebm ? 'webm' : isVideoRequest ? 'mp4' : 'm4a';
          chosenLength = chosenFormat.content_length;

          webStream = await withTimeout(
            info.download({
              itag: chosenFormat.itag,
              type: streamType,
            }),
            15000,
            `Innertube stream ${client}`,
          );
          break;
        } catch (clientErr) {
          lastClientErr = clientErr;
          if (authYt) {
            console.warn(`Authenticated Innertube client ${client} failed for ${videoId}:`, clientErr);
          }
        }
      }

      if (!webStream) {
        throw lastClientErr || new Error('Stream unavailable');
      }

      const nodeStream = Readable.fromWeb(
        webStream as unknown as import('node:stream/web').ReadableStream,
      );

      if (requestedFormat === 'mp3') {
        pipeStreamAsMp3(nodeStream, res, title);
        return;
      }

      res.setHeader('Content-Type', chosenMime);
      res.setHeader('Content-Disposition', `attachment; filename="${title}.${chosenExt}"`);
      res.setHeader('X-Track-Format', chosenExt);
      if (chosenLength && Number.isFinite(chosenLength)) {
        res.setHeader('Content-Length', String(chosenLength));
      }
      res.on('close', () => nodeStream.destroy());
      nodeStream.pipe(res);
      return;
    } catch (innertubeErr) {
      const innertubeBotBlocked = isBotCheckError(innertubeErr);
      if (innertubeBotBlocked) {
        if (isAuthenticated) {
          console.error('Authenticated YouTube download still blocked:', innertubeErr);
          res.status(422).json({
            code: 'YOUTUBE_AUTH_EXPIRED',
            error:
              'YouTube demande une nouvelle validation du compte. Déconnectez puis reconnectez YouTube dans Explorer.',
          });
          return;
        }
        botBlockedUntil = Date.now() + 30_000;
        res.status(422).json({
          code: 'YOUTUBE_BOT_CHECK',
          error:
            'Connectez votre compte YouTube pour télécharger les clips hors-ligne.',
        });
        return;
      }
      console.warn('youtubei.js extraction failed, trying ytdl fallback:', innertubeErr);
    }

    // Strategy 2: @distube/ytdl-core fallback (strictly bounded timeout)
    try {
      const ytdl = createYtdlClient();
      const info = await withTimeout(ytdl.getInfo(ytUrl), 6000, 'ytdl getInfo');
      const candidates = isVideoRequest
        ? info.formats
            .filter((f) => f.hasAudio && f.hasVideo)
            .sort((a, b) => (b.height || 0) - (a.height || 0))
        : info.formats
            .filter((f) => f.hasAudio && !f.hasVideo)
            .sort((a, b) => (b.audioBitrate || 0) - (a.audioBitrate || 0));

      const preferred =
        candidates.find((f) => f.container === 'mp4') ||
        candidates[0] ||
        (isVideoRequest ? undefined : info.formats.find((f) => f.hasAudio));

      if (preferred) {
        const title = sanitizeFilename(info.videoDetails.title || videoId);
        const sourceStream = ytdl.download(ytUrl, {
          format: preferred,
          highWaterMark: 1 << 20,
        });

        if (requestedFormat === 'mp3') {
          pipeStreamAsMp3(sourceStream, res, title);
          return;
        }

        const isWebm = preferred.container === 'webm';
        const ext = isWebm ? 'webm' : isVideoRequest ? 'mp4' : 'm4a';
        const mime = isVideoRequest
          ? isWebm
            ? 'video/webm'
            : 'video/mp4'
          : isWebm
            ? 'audio/webm'
            : 'audio/mp4';
        res.setHeader('Content-Type', mime);
        res.setHeader('Content-Disposition', `attachment; filename="${title}.${ext}"`);
        res.setHeader('X-Track-Format', ext);
        if (preferred.contentLength) {
          res.setHeader('Content-Length', preferred.contentLength);
        }
        res.on('close', () => sourceStream.destroy());
        sourceStream.pipe(res);
        return;
      }
    } catch (ytdlErr) {
      if (isBotCheckError(ytdlErr)) {
        if (!cookie) botBlockedUntil = Date.now() + 30_000;
        res.status(422).json({
          code: 'YOUTUBE_BOT_CHECK',
          error:
            'YouTube bloque le téléchargement depuis cette IP serveur (anti-bot).',
        });
        return;
      }
      console.error('YouTube download failed:', ytdlErr);
    }

    res.status(502).json({
      code: 'DOWNLOAD_FAILED',
      error: isVideoRequest
        ? 'Échec du téléchargement du clip vidéo depuis YouTube.'
        : 'Échec du téléchargement audio depuis YouTube.',
    });
  });

  // Frontend serving (Vite dev middleware or static dist/)
  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DNL music server listening on http://0.0.0.0:${PORT}`);
    void getInnertube().catch(() => {});
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
