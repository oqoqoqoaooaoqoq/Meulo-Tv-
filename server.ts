import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import dns from 'dns/promises';
import net from 'net';
import { Readable } from 'stream';
import type { ReadableStream as NodeReadableStream } from 'stream/web';
import { spawn, execFile } from 'child_process';
import type { ChildProcess } from 'child_process';
import crypto from 'crypto';
import os from 'os';

function findSystemBinary(cmd: string): string {
  const pathDirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const candidateDirs = Array.from(new Set(['/usr/bin', '/usr/local/bin', ...pathDirs]));
  for (const dir of candidateDirs) {
    const sysPath = path.join(dir, cmd);
    try {
      if (fs.existsSync(sysPath) && fs.statSync(sysPath).isFile()) {
        return sysPath;
      }
    } catch {
      // Ignore stat error
    }
  }
  return cmd;
}

const FFMPEG_BIN = findSystemBinary('ffmpeg');
const FFPROBE_BIN = findSystemBinary('ffprobe');

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

interface VoiceEventPayload {
  id: string;
  command: string;
  channelName?: string;
  channelNumber?: number;
  source: string;
  timestamp: number;
}

const sseClients = new Set<Response>();
let lastVoiceEvent: VoiceEventPayload | null = null;
const activeTranscodes = new Set<ChildProcess>();

interface HlsSession {
  id: string;
  dir: string;
  proc: ChildProcess | null;
  abortController?: AbortController;
  lastAccessedAt: number;
  lastSegmentChangeAt: number;
  lastPlaylistMtimeMs: number;
  stderr: string;
  exited: boolean;
}

const HLS_BASE_DIR = path.resolve(os.tmpdir(), 'streamwave-hls');
const hlsSessions = new Map<string, HlsSession>();

function destroyHlsSession(sessionId: string) {
  const sess = hlsSessions.get(sessionId);
  if (!sess) return;
  hlsSessions.delete(sessionId);
  try {
    sess.abortController?.abort();
  } catch {
    // Ignore
  }
  try {
    if (sess.proc && !sess.proc.killed) sess.proc.kill('SIGKILL');
  } catch {
    // Ignore
  }
  try {
    fs.rmSync(sess.dir, { recursive: true, force: true });
  } catch {
    // Ignore
  }
}

setInterval(() => {
  const now = Date.now();
  for (const [id, sess] of hlsSessions.entries()) {
    if (now - sess.lastAccessedAt > 180000 || (sess.exited && now - sess.lastAccessedAt > 15000)) {
      destroyHlsSession(id);
    }
  }
  for (const [jobId, job] of playlistImportJobs.entries()) {
    if (now - job.lastAccessedAt > 300000) {
      job.abortController.abort();
      playlistImportJobs.delete(jobId);
    }
  }
}, 15000);

interface ParsedChannelItem {
  id: string;
  number: number;
  name: string;
  url: string;
  logo?: string;
  group: string;
  tvgId?: string;
  tvgName?: string;
  format: 'auto' | 'hls' | 'dash' | 'mpegts' | 'mp4';
}

interface PlaylistImportJob {
  id: string;
  status: 'fetching' | 'parsing' | 'ready' | 'error';
  bytesReceived: number;
  channelsFound: number;
  totalChannels: number;
  detectedEpgUrl: string | null;
  channels: ParsedChannelItem[];
  error?: string;
  lastAccessedAt: number;
  abortController: AbortController;
}

const playlistImportJobs = new Map<string, PlaylistImportJob>();

interface CodecProbeResult {
  ok: boolean;
  formatName: string;
  videoCodec: string;
  audioCodec: string;
  width: number;
  height: number;
  needsVideoTranscode: boolean;
  needsAudioTranscode: boolean;
  reason: string;
}

function runFfprobe(
  streamUrl: string,
  timeoutMs = 9000,
  userAgent = 'VLC/3.0.20 LibVLC/3.0.20'
): Promise<CodecProbeResult> {
  return new Promise((resolve) => {
    const args = [
      '-v',
      'quiet',
      '-print_format',
      'json',
      '-show_streams',
      '-show_format',
      '-user_agent',
      userAgent,
      '-analyzeduration',
      '3000000',
      '-probesize',
      '2000000',
      streamUrl,
    ];

    execFile(FFPROBE_BIN, args, { timeout: timeoutMs, maxBuffer: 1024 * 1024 }, (err, stdout) => {
      if (err || !stdout) {
        const isEnoent = (err as NodeJS.ErrnoException)?.code === 'ENOENT';
        resolve({
          ok: isEnoent ? true : false,
          formatName: isEnoent ? 'hls' : 'unknown',
          videoCodec: isEnoent ? 'h264' : 'unknown',
          audioCodec: isEnoent ? 'aac' : 'unknown',
          width: isEnoent ? 1920 : 0,
          height: isEnoent ? 1080 : 0,
          needsVideoTranscode: false,
          needsAudioTranscode: false,
          reason: isEnoent
            ? 'Stream ready for direct proxy playback'
            : err?.message?.includes('ETIMEDOUT')
              ? 'Stream timed out (may be offline or region-blocked)'
              : 'Unable to probe stream codecs (upstream may be offline or geo-blocked)',
        });
        return;
      }

      try {
        const parsed = JSON.parse(stdout) as {
          format?: { format_name?: string };
          streams?: Array<{
            codec_type?: string;
            codec_name?: string;
            pix_fmt?: string;
            width?: number;
            height?: number;
          }>;
        };
        const streams = parsed.streams || [];
        const vStream = streams.find((s) => s.codec_type === 'video');
        const aStream = streams.find((s) => s.codec_type === 'audio');
        const vCodec = (vStream?.codec_name || 'none').toLowerCase();
        const aCodec = (aStream?.codec_name || 'none').toLowerCase();
        const pixFmt = (vStream?.pix_fmt || '').toLowerCase();
        const formatName = parsed.format?.format_name || 'mpegts';

        const videoOk = vCodec === 'h264' && (!pixFmt || pixFmt === 'yuv420p' || pixFmt === 'yuvj420p');
        const audioOk = aCodec === 'aac' || aCodec === 'mp3' || aCodec === 'none';

        resolve({
          ok: true,
          formatName,
          videoCodec: vCodec,
          audioCodec: aCodec,
          width: vStream?.width || 0,
          height: vStream?.height || 0,
          needsVideoTranscode: vCodec !== 'none' && !videoOk,
          needsAudioTranscode: aCodec !== 'none' && !audioOk,
          reason:
            videoOk && audioOk
              ? 'Browser-compatible H.264/AAC stream'
              : `Requires codec conversion (${vCodec.toUpperCase()} / ${aCodec.toUpperCase()})`,
        });
      } catch {
        resolve({
          ok: false,
          formatName: 'unknown',
          videoCodec: 'unknown',
          audioCodec: 'unknown',
          width: 0,
          height: 0,
          needsVideoTranscode: true,
          needsAudioTranscode: true,
          reason: 'Malformed stream probe metadata',
        });
      }
    });
  });
}

function isPrivateOrBlockedIp(ip: string): boolean {
  const normalized = ip.toLowerCase().replace(/^::ffff:/, '');
  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    return false;
  }
  if (net.isIPv6(normalized)) {
    if (
      normalized === '::1' ||
      normalized === '::' ||
      normalized.startsWith('fe80:') ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

async function validatePublicHttpUrl(rawUrl: string): Promise<URL> {
  if (!rawUrl || typeof rawUrl !== 'string' || rawUrl.length > 4096) {
    throw new Error('Invalid URL length');
  }
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are permitted');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    throw new Error('Blocked internal hostname');
  }
  if (net.isIP(hostname)) {
    if (isPrivateOrBlockedIp(hostname)) {
      throw new Error('Blocked private or loopback IP');
    }
    return parsed;
  }
  try {
    const resolved = await dns.lookup(hostname, { all: true });
    if (!resolved.length) {
      throw new Error('Hostname did not resolve');
    }
    for (const entry of resolved) {
      if (isPrivateOrBlockedIp(entry.address)) {
        throw new Error('Hostname resolved to private or loopback IP');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('Blocked')) {
      throw err;
    }
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
      throw new Error(`IPTV server "${hostname}" is offline or unreachable (DNS not found)`);
    }
    throw new Error(`Unable to resolve stream host "${hostname}"`);
  }
  return parsed;
}

function isHlsPlaylistUrl(u: string): boolean {
  const lower = u.toLowerCase();
  return (
    lower.includes('.m3u8') ||
    lower.includes('output=m3u8') ||
    lower.includes('output=hls') ||
    lower.includes('format=m3u8') ||
    lower.includes('/playlist') ||
    lower.includes('/chunklist')
  );
}

const STREAM_USER_AGENTS = [
  'TiviMate/4.7.0 (Linux; Android 11)',
  'VLC/3.0.20 LibVLC/3.0.20',
  'AppleCoreMedia/1.0.0.20F66 (iPhone; U; CPU OS 16_5 like Mac OS X; en_us)',
  'okhttp/4.9.2',
  'IPTVSmartersPro',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
];

function setStreamCorsHeaders(res: Response) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Origin, Accept, Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
}

function rewriteHlsManifest(
  manifestText: string,
  baseUrl: string,
  proxyOriginPrefix: string,
  universalMode: boolean
): string {
  const lines = manifestText.split(/\r?\n/);
  const rewritten = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return line;
    if (trimmed.startsWith('#')) {
      // Rewrite URI="..." inside tags like #EXT-X-KEY or #EXT-X-MEDIA or #EXT-X-MAP
      if (universalMode && trimmed.includes('URI="')) {
        return line.replace(/URI="([^"]+)"/g, (_match, rawUri: string) => {
          try {
            const abs = new URL(rawUri, baseUrl).toString();
            const isSubPlaylist = isHlsPlaylistUrl(abs);
            return `URI="${proxyOriginPrefix}${encodeURIComponent(abs)}${isSubPlaylist ? '&rewrite=1' : ''}"`;
          } catch {
            return `URI="${rawUri}"`;
          }
        });
      }
      return line;
    }
    // Segment or sub-playlist URI line
    try {
      const absUrl = new URL(trimmed, baseUrl).toString();
      if (universalMode) {
        const isSubPlaylist = isHlsPlaylistUrl(absUrl);
        return `${proxyOriginPrefix}${encodeURIComponent(absUrl)}${isSubPlaylist ? '&rewrite=1' : ''}`;
      }
      return absUrl;
    } catch {
      return line;
    }
  });
  return rewritten.join('\n');
}

function detectFormatFromUrlAndType(urlStr: string, contentType: string): 'hls' | 'dash' | 'mpegts' | 'mp4' {
  const lowerUrl = urlStr.toLowerCase();
  const lowerType = contentType.toLowerCase();
  if (
    lowerUrl.includes('.m3u8') ||
    lowerUrl.includes('output=m3u8') ||
    lowerType.includes('mpegurl') ||
    lowerType.includes('apple.mpegurl')
  ) {
    return 'hls';
  }
  if (lowerUrl.includes('.mpd') || lowerType.includes('dash+xml')) {
    return 'dash';
  }
  if (
    lowerUrl.includes('.ts') ||
    lowerUrl.includes('output=ts') ||
    lowerType.includes('mp2t') ||
    lowerType.includes('video/mpeg')
  ) {
    return 'mpegts';
  }
  if (/\.(mp4|mkv|webm|avi|mov)(\?|$)/i.test(lowerUrl)) {
    return 'mp4';
  }
  return 'mpegts';
}

function stripAuthTokens(urlStr: string): string {
  try {
    const u = new URL(urlStr);
    const tokenKeys = ['token', 'auth', 'sig', 'signature', 'expires', 'exp', 'hdnea', 'wmsAuthSign'];
    let modified = false;
    for (const key of tokenKeys) {
      if (u.searchParams.has(key)) {
        u.searchParams.delete(key);
        modified = true;
      }
    }
    return modified ? u.toString() : urlStr;
  } catch {
    return urlStr;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  // Health endpoint
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'StreamWave' });
  });

  app.options('/api/*', (_req: Request, res: Response) => {
    setStreamCorsHeaders(res);
    res.status(204).end();
  });

  // SSRF-Hardened CORS Proxy for M3U, XMLTV EPG, HLS, DASH, and MPEG-TS streams
  app.get('/api/proxy', async (req: Request, res: Response) => {
    setStreamCorsHeaders(res);
    const rawTarget = typeof req.query.url === 'string' ? req.query.url : '';
    const rewriteMode = req.query.rewrite === '1' || req.query.universal === '1';

    let targetUrl: URL;
    try {
      targetUrl = await validatePublicHttpUrl(rawTarget);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid target URL' });
      return;
    }

    req.setTimeout(0);
    res.setTimeout(0);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 120000);
    res.on('close', () => {
      if (!res.writableEnded) {
        controller.abort();
      }
    });

    try {
      let upstream: globalThis.Response | null = null;
      for (let attempt = 0; attempt < STREAM_USER_AGENTS.length; attempt++) {
        const forwardHeaders: Record<string, string> = {
          'User-Agent': STREAM_USER_AGENTS[attempt],
          Accept: '*/*',
          'Accept-Encoding': 'identity',
        };
        if (typeof req.headers.range === 'string') {
          forwardHeaders.Range = req.headers.range;
        }

        const resp = await fetch(targetUrl.toString(), {
          method: 'GET',
          headers: forwardHeaders,
          redirect: 'follow',
          signal: controller.signal,
        });

        upstream = resp;
        if (resp.status !== 401 && resp.status !== 403 && resp.status !== 406 && resp.status !== 451) {
          break;
        }
        await resp.body?.cancel().catch(() => {});
      }

      clearTimeout(timeout);
      if (!upstream) {
        res.status(502).json({ error: 'No response from upstream server' });
        return;
      }

      // Verify final redirected URL is also public
      if (upstream.url && upstream.url !== targetUrl.toString()) {
        await validatePublicHttpUrl(upstream.url);
      }

      const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
      const finalUrl = upstream.url || targetUrl.toString();
      const lowerUrl = finalUrl.toLowerCase();
      const lowerType = contentType.toLowerCase();
      const isM3u8Manifest =
        isHlsPlaylistUrl(lowerUrl) ||
        lowerType.includes('mpegurl') ||
        (rewriteMode && lowerType.includes('text/plain'));

      res.status(upstream.status);

      if (isM3u8Manifest && rewriteMode && upstream.ok) {
        const text = (await upstream.text()).replace(/^\uFEFF/, '');
        if (text.trimStart().startsWith('#EXTM3U')) {
          const proxyPrefix = '/api/proxy?url=';
          const rewritten = rewriteHlsManifest(
            text,
            finalUrl,
            proxyPrefix,
            true
          );
          res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.send(rewritten);
          return;
        }
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'no-store');
        res.send(text);
        return;
      }

      res.setHeader('Content-Type', contentType);
      const acceptRanges = upstream.headers.get('accept-ranges');
      const contentRange = upstream.headers.get('content-range');
      const contentLength = upstream.headers.get('content-length');
      if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
      if (contentRange) res.setHeader('Content-Range', contentRange);
      if (contentLength) res.setHeader('Content-Length', contentLength);
      res.setHeader('Cache-Control', 'no-store');

      if (!upstream.body) {
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(upstream.body as unknown as NodeReadableStream);
      nodeStream.on('error', () => {
        if (!res.headersSent) {
          res.status(502).end();
        } else {
          res.end();
        }
      });
      nodeStream.pipe(res);
    } catch (err) {
      clearTimeout(timeout);
      if (!res.headersSent) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Upstream stream fetch failed',
        });
      }
    }
  });

  async function fetchAndParseM3uPlaylistStream(
    targetUrl: URL,
    signal: AbortSignal,
    onProgress?: (info: { bytesReceived: number; channelsFound: number; detectedEpgUrl: string | null }) => void
  ): Promise<{ channels: ParsedChannelItem[]; detectedEpgUrl: string | null; bytesReceived: number }> {
    const userAgents = [
      'TiviMate/4.7.0 (Linux; Android 11)',
      'TiviMate/5.0.4',
      'okhttp/4.9.2',
      'VLC/3.0.20 LibVLC/3.0.20',
      'IPTVSmartersPro',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    ];

    let upstream: globalThis.Response | null = null;
    for (let i = 0; i < userAgents.length; i++) {
      const resp = await fetch(targetUrl.toString(), {
        method: 'GET',
        headers: {
          'User-Agent': userAgents[i],
          Accept: '*/*',
        },
        redirect: 'follow',
        signal,
      });
      upstream = resp;
      if (resp.ok || (resp.status !== 403 && resp.status !== 406 && resp.status !== 401)) {
        break;
      }
      await resp.body?.cancel().catch(() => {});
    }

    if (!upstream) {
      throw new Error('Playlist server did not respond.');
    }

    if (upstream.url && upstream.url !== targetUrl.toString()) {
      await validatePublicHttpUrl(upstream.url);
    }

    if (!upstream.ok) {
      throw new Error(`Playlist server returned HTTP ${upstream.status} ${upstream.statusText || ''}`.trim());
    }

    if (!upstream.body) {
      throw new Error('Empty response body from playlist server.');
    }

    const extractAttr = (line: string, attrName: string): string => {
      const quoted = new RegExp(`${attrName}\\s*=\\s*"([^"]*)"`, 'i').exec(line);
      if (quoted) return quoted[1].trim();
      const singleQuoted = new RegExp(`${attrName}\\s*=\\s*'([^']*)'`, 'i').exec(line);
      if (singleQuoted) return singleQuoted[1].trim();
      const bare = new RegExp(`${attrName}\\s*=\\s*([^\\s,]+)`, 'i').exec(line);
      if (bare) return bare[1].trim();
      return '';
    };

    const rawList: Array<{
      id: string;
      name: string;
      url: string;
      logo?: string;
      group: string;
      tvgId?: string;
      tvgName?: string;
      format: 'auto' | 'hls' | 'dash' | 'mpegts' | 'mp4';
      explicitNumber?: number;
    }> = [];
    let detectedEpgUrl: string | null = null;
    let pendingMeta: {
      tvgId: string;
      tvgName: string;
      tvgLogo: string;
      group: string;
      name: string;
      explicitNumber?: number;
    } | null = null;

    let leftover = '';
    let bytesReceived = 0;
    const decoder = new TextDecoder('utf-8');
    const reader = upstream.body.getReader();

    const processLine = (rawLine: string) => {
      const line = rawLine.trim();
      if (!line) return;

      if (line.startsWith('#EXTM3U')) {
        const urlTvg =
          extractAttr(line, 'url-tvg') ||
          extractAttr(line, 'x-tvg-url') ||
          extractAttr(line, 'tvg-url');
        if (urlTvg) {
          const firstUrl = urlTvg.split(',')[0].trim();
          if (firstUrl) detectedEpgUrl = firstUrl;
        }
        return;
      }

      if (line.startsWith('#EXTINF')) {
        const tvgId = extractAttr(line, 'tvg-id');
        const tvgName = extractAttr(line, 'tvg-name');
        const tvgLogo = extractAttr(line, 'tvg-logo');
        const group = extractAttr(line, 'group-title') || 'General';
        const rawChno = extractAttr(line, 'tvg-chno') || extractAttr(line, 'channel-id');
        const commaIdx = line.lastIndexOf(',');
        const displayName = commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : '';
        const resolvedName = displayName || tvgName || 'Unnamed Channel';

        let explicitNumber: number | undefined;
        if (rawChno) {
          const parsedNum = parseInt(rawChno, 10);
          if (Number.isFinite(parsedNum) && parsedNum > 0) explicitNumber = parsedNum;
        }

        pendingMeta = {
          tvgId,
          tvgName: tvgName && tvgName !== resolvedName ? tvgName : '',
          tvgLogo,
          group,
          name: resolvedName,
          explicitNumber,
        };
        return;
      }

      if (line.startsWith('#EXTGRP:')) {
        if (pendingMeta) {
          pendingMeta.group = line.slice('#EXTGRP:'.length).trim() || pendingMeta.group;
        }
        return;
      }

      if (line.startsWith('#')) return;

      if (/^https?:\/\//i.test(line)) {
        const idx = rawList.length + 1;
        const meta = pendingMeta || {
          tvgId: '',
          tvgName: '',
          tvgLogo: '',
          group: 'General',
          name: `Channel ${idx}`,
        };
        rawList.push({
          id: `ch-${idx}`,
          name: meta.name,
          url: line,
          logo: meta.tvgLogo || undefined,
          group: meta.group || 'General',
          tvgId: meta.tvgId || undefined,
          tvgName: meta.tvgName || undefined,
          format: detectFormatFromUrlAndType(line, ''),
          explicitNumber: meta.explicitNumber,
        });
        pendingMeta = null;
      }
    };

    let lastProgressReport = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        bytesReceived += value.byteLength;
        const chunkText = leftover + decoder.decode(value, { stream: true });
        const lines = chunkText.split(/\r?\n/);
        leftover = lines.pop() ?? '';
        for (let i = 0; i < lines.length; i++) {
          processLine(lines[i]);
        }
        const now = Date.now();
        if (onProgress && now - lastProgressReport > 350) {
          lastProgressReport = now;
          onProgress({ bytesReceived, channelsFound: rawList.length, detectedEpgUrl });
        }
      }
    }
    if (leftover) {
      processLine(leftover);
    }

    if (rawList.length === 0) {
      throw new Error('Connected to playlist URL, but no #EXTINF stream entries were found.');
    }

    // O(N) channel numbering
    const reservedExplicit = new Set<number>();
    for (let i = 0; i < rawList.length; i++) {
      const num = rawList[i].explicitNumber;
      if (num) reservedExplicit.add(num);
    }
    const assignedNumbers = new Set<number>();
    const channels: ParsedChannelItem[] = new Array(rawList.length);
    let nextAuto = 101;
    for (let i = 0; i < rawList.length; i++) {
      const item = rawList[i];
      let num: number;
      if (item.explicitNumber && !assignedNumbers.has(item.explicitNumber)) {
        num = item.explicitNumber;
        assignedNumbers.add(num);
      } else {
        while (assignedNumbers.has(nextAuto) || reservedExplicit.has(nextAuto)) {
          nextAuto++;
        }
        num = nextAuto;
        assignedNumbers.add(num);
        nextAuto++;
      }
      channels[i] = {
        id: item.id,
        number: num,
        name: item.name,
        url: item.url,
        ...(item.logo ? { logo: item.logo } : {}),
        group: item.group,
        ...(item.tvgId ? { tvgId: item.tvgId } : {}),
        ...(item.tvgName ? { tvgName: item.tvgName } : {}),
        format: item.format,
      };
    }
    channels.sort((a, b) => a.number - b.number);

    // Auto-derive Xtream EPG URL if #EXTM3U header omitted url-tvg
    if (!detectedEpgUrl && targetUrl.pathname.toLowerCase().endsWith('/get.php')) {
      const username = targetUrl.searchParams.get('username');
      const password = targetUrl.searchParams.get('password');
      if (username && password) {
        const epg = new URL(targetUrl.toString());
        epg.pathname = targetUrl.pathname.replace(/get\.php$/i, 'xmltv.php');
        epg.search = '';
        epg.searchParams.set('username', username);
        epg.searchParams.set('password', password);
        detectedEpgUrl = epg.toString();
      }
    }

    return { channels, detectedEpgUrl, bytesReceived };
  }

  // Chunked Background Playlist Importer (bypasses Cloud Run 32MB HTTP cap & 60s timeout for massive m3u_plus playlists)
  app.post('/api/playlist/import', async (req: Request, res: Response) => {
    const body = (req.body || {}) as { url?: unknown };
    const rawTarget = typeof body.url === 'string' ? body.url.trim() : '';

    let targetUrl: URL;
    try {
      targetUrl = await validatePublicHttpUrl(rawTarget);
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Invalid playlist URL' });
      return;
    }

    // Keep max 50 cached import jobs in memory
    if (playlistImportJobs.size >= 50) {
      const oldestKey = playlistImportJobs.keys().next().value;
      if (oldestKey) {
        const oldJob = playlistImportJobs.get(oldestKey);
        oldJob?.abortController.abort();
        playlistImportJobs.delete(oldestKey);
      }
    }

    const jobId = crypto.randomUUID();
    const abortController = new AbortController();
    const job: PlaylistImportJob = {
      id: jobId,
      status: 'fetching',
      bytesReceived: 0,
      channelsFound: 0,
      totalChannels: 0,
      detectedEpgUrl: null,
      channels: [],
      lastAccessedAt: Date.now(),
      abortController,
    };
    playlistImportJobs.set(jobId, job);

    // Respond immediately so reverse proxies never time out during 50s+ M3U downloads
    res.json({ ok: true, jobId });

    const timeout = setTimeout(() => abortController.abort(), 180000);
    void fetchAndParseM3uPlaylistStream(targetUrl, abortController.signal, (info) => {
      job.status = 'parsing';
      job.bytesReceived = info.bytesReceived;
      job.channelsFound = info.channelsFound;
      job.detectedEpgUrl = info.detectedEpgUrl;
      job.lastAccessedAt = Date.now();
    })
      .then((result) => {
        clearTimeout(timeout);
        job.channels = result.channels;
        job.totalChannels = result.channels.length;
        job.channelsFound = result.channels.length;
        job.bytesReceived = result.bytesReceived;
        job.detectedEpgUrl = result.detectedEpgUrl;
        job.status = 'ready';
        job.lastAccessedAt = Date.now();
      })
      .catch((err) => {
        clearTimeout(timeout);
        job.status = 'error';
        job.error =
          err instanceof Error && err.name === 'AbortError'
            ? 'Playlist download timed out or was cancelled.'
            : err instanceof Error
              ? err.message
              : 'Failed to fetch playlist from upstream host.';
        job.lastAccessedAt = Date.now();
      });
  });

  app.get('/api/playlist/import/:jobId/status', (req: Request, res: Response) => {
    const jobId = String(req.params.jobId || '');
    if (!/^[a-f0-9-]{36}$/i.test(jobId)) {
      res.status(400).json({ ok: false, error: 'Invalid import job ID' });
      return;
    }
    const job = playlistImportJobs.get(jobId);
    if (!job) {
      res.status(404).json({ ok: false, error: 'Import session expired. Please retry.' });
      return;
    }
    job.lastAccessedAt = Date.now();
    res.json({
      ok: true,
      status: job.status,
      bytesReceived: job.bytesReceived,
      channelsFound: job.channelsFound,
      totalChannels: job.totalChannels,
      detectedEpgUrl: job.detectedEpgUrl,
      error: job.error,
    });
  });

  app.get('/api/playlist/import/:jobId/chunk', (req: Request, res: Response) => {
    const jobId = String(req.params.jobId || '');
    if (!/^[a-f0-9-]{36}$/i.test(jobId)) {
      res.status(400).json({ ok: false, error: 'Invalid import job ID' });
      return;
    }
    const job = playlistImportJobs.get(jobId);
    if (!job) {
      res.status(404).json({ ok: false, error: 'Import session expired. Please retry.' });
      return;
    }
    job.lastAccessedAt = Date.now();
    if (job.status !== 'ready') {
      res.status(409).json({ ok: false, error: 'Playlist still downloading' });
      return;
    }
    const offset = Math.max(0, parseInt(String(req.query.offset || '0'), 10) || 0);
    const limit = Math.min(25000, Math.max(1, parseInt(String(req.query.limit || '20000'), 10) || 20000));
    const slice = job.channels.slice(offset, offset + limit);
    res.json({
      ok: true,
      offset,
      limit,
      totalChannels: job.totalChannels,
      hasMore: offset + slice.length < job.totalChannels,
      channels: slice,
    });
  });

  app.delete('/api/playlist/import/:jobId', (req: Request, res: Response) => {
    const jobId = String(req.params.jobId || '');
    if (/^[a-f0-9-]{36}$/i.test(jobId)) {
      const job = playlistImportJobs.get(jobId);
      job?.abortController.abort();
      playlistImportJobs.delete(jobId);
    }
    res.json({ ok: true });
  });

  // Streaming M3U / M3U8 Playlist Fetch & Fast Server-Side Parser (single-shot for small/medium lists)
  app.post('/api/playlist/fetch', async (req: Request, res: Response) => {
    req.setTimeout(0);
    res.setTimeout(0);
    const body = (req.body || {}) as { url?: unknown };
    const rawTarget = typeof body.url === 'string' ? body.url.trim() : '';

    let targetUrl: URL;
    try {
      targetUrl = await validatePublicHttpUrl(rawTarget);
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Invalid playlist URL' });
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 180000);
    res.on('close', () => {
      if (!res.writableEnded) {
        controller.abort();
      }
    });

    try {
      const result = await fetchAndParseM3uPlaylistStream(targetUrl, controller.signal);
      clearTimeout(timeout);
      res.json({
        ok: true,
        channels: result.channels,
        totalChannels: result.channels.length,
        detectedEpgUrl: result.detectedEpgUrl,
        bytesReceived: result.bytesReceived,
      });
    } catch (err) {
      clearTimeout(timeout);
      if (!res.headersSent) {
        res.status(502).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to fetch playlist from upstream host.',
        });
      }
    }
  });

  // Codec Inspection Endpoint (ffprobe)
  app.get('/api/codec/probe', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    try {
      const targetUrl = await validatePublicHttpUrl(rawUrl);
      const result = await runFfprobe(targetUrl.toString());
      res.json(result);
    } catch (err) {
      res.status(400).json({
        ok: false,
        reason: err instanceof Error ? err.message : 'Invalid stream URL',
      });
    }
  });

  // Live All-Codec Transcode & Remux Streamer (converts HEVC/MPEG-2/AC3/EAC3/DTS/MP2/TS -> browser-safe fMP4 H.264+AAC)
  app.get('/api/transcode/stream', async (req: Request, res: Response) => {
    req.setTimeout(0);
    res.setTimeout(0);
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const requestedMode = typeof req.query.codecMode === 'string' ? req.query.codecMode : 'smart';
    const codecMode: 'smart' | 'all-codec' | 'audio-fix' | 'h264-compat' =
      requestedMode === 'all-codec' ||
      requestedMode === 'audio-fix' ||
      requestedMode === 'h264-compat'
        ? requestedMode
        : 'smart';

    let targetUrl: URL;
    try {
      targetUrl = await validatePublicHttpUrl(rawUrl);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid stream URL' });
      return;
    }

    // Kill older idle transcodes if too many are active so a single TV client never piles up ffmpeg processes
    if (activeTranscodes.size >= 3) {
      for (const oldProc of activeTranscodes) {
        try {
          oldProc.kill('SIGKILL');
        } catch {
          // Ignore
        }
        activeTranscodes.delete(oldProc);
      }
    }

    let videoArgs: string[];
    let audioArgs: string[];

    if (codecMode === 'all-codec' || codecMode === 'h264-compat') {
      videoArgs = [
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-tune',
        'zerolatency',
        '-pix_fmt',
        'yuv420p',
        ...(codecMode === 'h264-compat' ? ['-profile:v', 'baseline', '-level', '3.1'] : []),
        '-g',
        '48',
        '-keyint_min',
        '48',
      ];
      audioArgs = ['-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-ar', '48000'];
    } else if (codecMode === 'audio-fix') {
      videoArgs = ['-c:v', 'copy'];
      audioArgs = ['-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-ar', '48000'];
    } else {
      // Smart mode: probe first for ~3-5s to copy H.264 when compatible or transcode HEVC/MPEG-2/AC3/EAC3 automatically
      const probe = await runFfprobe(targetUrl.toString(), 6000);
      if (probe.ok && !probe.needsVideoTranscode) {
        videoArgs = ['-c:v', 'copy'];
      } else {
        videoArgs = [
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-tune',
          'zerolatency',
          '-pix_fmt',
          'yuv420p',
          '-g',
          '48',
          '-keyint_min',
          '48',
        ];
      }
      if (probe.ok && !probe.needsAudioTranscode) {
        audioArgs = ['-c:a', 'copy'];
      } else {
        audioArgs = ['-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-ar', '48000'];
      }
    }

    const ffArgs = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-user_agent',
      'VLC/3.0.20 LibVLC/3.0.20',
      '-reconnect',
      '1',
      '-reconnect_streamed',
      '1',
      '-reconnect_delay_max',
      '3',
      '-rw_timeout',
      '15000000',
      '-fflags',
      '+genpts+discardcorrupt',
      '-i',
      targetUrl.toString(),
      '-map',
      '0:v:0?',
      '-map',
      '0:a:0?',
      ...videoArgs,
      ...audioArgs,
      '-movflags',
      'frag_keyframe+empty_moov+default_base_moof',
      '-f',
      'mp4',
      'pipe:1',
    ];

    const ff = spawn(FFMPEG_BIN, ffArgs, { shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    activeTranscodes.add(ff);

    let sentBytes = false;
    let stderrLogs = '';

    const cleanup = () => {
      activeTranscodes.delete(ff);
      try {
        if (!ff.killed) ff.kill('SIGKILL');
      } catch {
        // Ignore
      }
    };

    res.on('close', () => {
      cleanup();
    });

    ff.stderr.on('data', (chunk: Buffer) => {
      if (stderrLogs.length < 2048) {
        stderrLogs += chunk.toString('utf8');
      }
    });

    ff.stdout.on('data', (chunk: Buffer) => {
      if (!sentBytes) {
        sentBytes = true;
        if (!res.headersSent) {
          res.status(200);
          res.setHeader('Content-Type', 'video/mp4');
          res.setHeader('Cache-Control', 'no-store');
        }
      }
      if (!res.writableEnded) {
        const ok = res.write(chunk);
        if (!ok) {
          ff.stdout.pause();
          res.once('drain', () => ff.stdout.resume());
        }
      }
    });

    ff.on('error', () => {
      cleanup();
      if (!res.headersSent) {
        res.status(502).json({ error: 'Transcoder process failed to start' });
      } else {
        res.end();
      }
    });

    ff.on('close', () => {
      activeTranscodes.delete(ff);
      if (!sentBytes && !res.headersSent) {
        const msg = stderrLogs.includes('403') || stderrLogs.includes('451')
          ? 'Upstream stream returned Forbidden / Region-Blocked (403/451)'
          : stderrLogs.includes('404')
            ? 'Channel stream offline or not found (404)'
            : 'Unable to open upstream channel stream';
        res.status(502).json({ error: msg });
      } else if (!res.writableEnded) {
        res.end();
      }
    });
  });

  // Safari & Universal Live HLS Transcoding Session (outputs standard .m3u8 + .ts segments with Range support)
  app.post('/api/hls-session', async (req: Request, res: Response) => {
    const body = (req.body || {}) as { url?: unknown; codecMode?: unknown };
    const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
    const requestedMode = typeof body.codecMode === 'string' ? body.codecMode : 'smart';
    const codecMode: 'smart' | 'all-codec' | 'audio-fix' | 'h264-compat' =
      requestedMode === 'all-codec' ||
      requestedMode === 'audio-fix' ||
      requestedMode === 'h264-compat'
        ? requestedMode
        : 'smart';

    let targetUrl: URL;
    try {
      targetUrl = await validatePublicHttpUrl(rawUrl);
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Invalid stream URL' });
      return;
    }

    // Cap active HLS sessions to prevent runaway ffmpeg processes
    if (hlsSessions.size >= 3) {
      const oldestKey = hlsSessions.keys().next().value;
      if (oldestKey) destroyHlsSession(oldestKey);
    }

    const sessionId = crypto.randomUUID();
    const sessionDir = path.resolve(HLS_BASE_DIR, sessionId);
    if (!sessionDir.startsWith(HLS_BASE_DIR + path.sep)) {
      res.status(400).json({ ok: false, error: 'Invalid session path' });
      return;
    }
    fs.mkdirSync(sessionDir, { recursive: true });

    const isHlsInput = isHlsPlaylistUrl(targetUrl.toString());

    const startPureJsMpegTsHlsSession = async (): Promise<{ ok: boolean; error?: string }> => {
      const abortCtrl = new AbortController();
      const session: HlsSession = {
        id: sessionId,
        dir: sessionDir,
        proc: null,
        abortController: abortCtrl,
        lastAccessedAt: Date.now(),
        lastSegmentChangeAt: Date.now(),
        lastPlaylistMtimeMs: 0,
        stderr: '',
        exited: false,
      };
      hlsSessions.set(sessionId, session);

      const playlistFile = path.join(sessionDir, 'index.m3u8');
      let upstream: globalThis.Response | null = null;
      try {
        for (const ua of STREAM_USER_AGENTS) {
          const resp = await fetch(targetUrl.toString(), {
            method: 'GET',
            headers: { 'User-Agent': ua, Accept: '*/*', 'Accept-Encoding': 'identity' },
            redirect: 'follow',
            signal: abortCtrl.signal,
          });
          upstream = resp;
          if (resp.status !== 401 && resp.status !== 403 && resp.status !== 406 && resp.status !== 451) {
            break;
          }
          await resp.body?.cancel().catch(() => {});
        }
      } catch (err) {
        session.exited = true;
        return { ok: false, error: err instanceof Error ? err.message : 'Unable to reach live stream' };
      }

      if (!upstream || !upstream.ok || !upstream.body) {
        session.exited = true;
        const st = upstream?.status;
        return {
          ok: false,
          error:
            st === 401 || st === 403 || st === 451
              ? `Blocked by IPTV provider (HTTP ${st} — provider may block cloud server IPs or credentials expired)`
              : st === 404
                ? 'Channel stream not found on server (HTTP 404)'
                : st
                  ? `Upstream returned HTTP ${st}`
                  : 'Upstream stream unavailable',
        };
      }

      if (upstream.url && upstream.url !== targetUrl.toString()) {
        try {
          await validatePublicHttpUrl(upstream.url);
        } catch {
          await upstream.body.cancel().catch(() => {});
          session.exited = true;
          return { ok: false, error: 'Blocked redirect target' };
        }
      }

      const reader = upstream.body.getReader();
      let segIndex = 0;
      const keepSegments: Array<{ name: string; duration: number }> = [];
      let chunks: Buffer[] = [];
      let segByteLen = 0;
      let segStartAt = Date.now();
      let alignedCarry = Buffer.alloc(0);

      const writeSegment = (buf: Buffer, durSec: number) => {
        if (buf.length < 188) return;
        const name = `seg_${String(segIndex).padStart(5, '0')}.ts`;
        const segPath = path.join(sessionDir, name);
        fs.writeFileSync(segPath, buf);
        keepSegments.push({ name, duration: Math.max(1.5, Math.min(8, durSec)) });
        segIndex += 1;

        while (keepSegments.length > 10) {
          const old = keepSegments.shift();
          if (old) {
            try {
              fs.unlinkSync(path.join(sessionDir, old.name));
            } catch {
              // Ignore
            }
          }
        }

        const mediaSeq = Math.max(0, segIndex - keepSegments.length);
        const targetDur = Math.max(4, Math.ceil(Math.max(...keepSegments.map((s) => s.duration), 4)));
        const lines = [
          '#EXTM3U',
          '#EXT-X-VERSION:3',
          `#EXT-X-TARGETDURATION:${targetDur}`,
          `#EXT-X-MEDIA-SEQUENCE:${mediaSeq}`,
          '#EXT-X-INDEPENDENT-SEGMENTS',
        ];
        for (const s of keepSegments) {
          lines.push(`#EXTINF:${s.duration.toFixed(3)},`);
          lines.push(s.name);
        }
        const tmpPlaylist = playlistFile + '.tmp';
        fs.writeFileSync(tmpPlaylist, lines.join('\n') + '\n');
        fs.renameSync(tmpPlaylist, playlistFile);
        session.lastPlaylistMtimeMs = Date.now();
        session.lastSegmentChangeAt = Date.now();
      };

      void (async () => {
        try {
          while (!abortCtrl.signal.aborted) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!value || value.byteLength === 0) continue;

            const combined = alignedCarry.length > 0 ? Buffer.concat([alignedCarry, Buffer.from(value)]) : Buffer.from(value);
            // Align to 188-byte MPEG-TS packet sync (0x47 at packet start + 188 bytes ahead)
            let startOffset = 0;
            while (
              startOffset + 188 <= combined.length &&
              !(
                combined[startOffset] === 0x47 &&
                (startOffset + 188 >= combined.length || combined[startOffset + 188] === 0x47)
              )
            ) {
              startOffset += 1;
            }
            const usablePackets = Math.floor((combined.length - startOffset) / 188);
            const usableBytes = usablePackets * 188;
            if (usableBytes > 0) {
              const packetSlice = combined.subarray(startOffset, startOffset + usableBytes);
              chunks.push(packetSlice);
              segByteLen += usableBytes;
              alignedCarry = combined.subarray(startOffset + usableBytes);
            } else {
              alignedCarry = combined.subarray(startOffset);
            }

            const elapsed = (Date.now() - segStartAt) / 1000;
            if ((elapsed >= 1.8 && segByteLen >= 37600) || segByteLen >= 1410000) {
              const segBuf = Buffer.concat(chunks);
              chunks = [];
              segByteLen = 0;
              segStartAt = Date.now();
              writeSegment(segBuf, elapsed);
            }
          }
        } catch {
          // Stream ended or aborted
        } finally {
          session.exited = true;
        }
      })();

      const waitStart = Date.now();
      while (Date.now() - waitStart < 15000) {
        if (session.exited) break;
        if (fs.existsSync(playlistFile)) {
          return { ok: true };
        }
        await new Promise((r) => setTimeout(r, 200));
      }
      return { ok: false, error: 'Live TS stream timed out waiting for packets' };
    };

    const spawnFfmpegHls = async (userAgent: string): Promise<{ ok: boolean; error?: string }> => {
      let videoArgs: string[];
      let audioArgs: string[];

      if (codecMode === 'all-codec' || codecMode === 'h264-compat') {
        videoArgs = [
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-tune',
          'zerolatency',
          '-pix_fmt',
          'yuv420p',
          ...(codecMode === 'h264-compat' ? ['-profile:v', 'baseline', '-level', '3.1'] : ['-profile:v', 'main', '-level', '4.0']),
          '-g',
          '48',
          '-keyint_min',
          '48',
          '-sc_threshold',
          '0',
        ];
        audioArgs = ['-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-ar', '48000'];
      } else if (codecMode === 'audio-fix') {
        videoArgs = ['-c:v', 'copy'];
        audioArgs = ['-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-ar', '48000'];
      } else {
        // Smart mode: copy H.264/AAC directly when compatible, or transcode to AAC/H.264 if needed
        const probe = await runFfprobe(targetUrl.toString(), 3500, userAgent);
        if (probe.ok && !probe.needsVideoTranscode) {
          videoArgs = ['-c:v', 'copy'];
        } else {
          videoArgs = [
            '-c:v',
            'libx264',
            '-preset',
            'ultrafast',
            '-tune',
            'zerolatency',
            '-pix_fmt',
            'yuv420p',
            '-profile:v',
            'main',
            '-level',
            '4.0',
            '-g',
            '48',
            '-keyint_min',
            '48',
            '-sc_threshold',
            '0',
          ];
        }
        if (probe.ok && !probe.needsAudioTranscode) {
          audioArgs = ['-c:a', 'copy'];
        } else {
          audioArgs = ['-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-ar', '48000'];
        }
      }

      const playlistFile = path.join(sessionDir, 'index.m3u8');
      const segmentPattern = path.join(sessionDir, 'seg_%05d.ts');

      const ffArgs = [
        '-hide_banner',
        '-loglevel',
        'error',
        '-user_agent',
        userAgent,
        ...(isHlsInput
          ? []
          : [
              '-reconnect',
              '1',
              '-reconnect_on_network_error',
              '1',
              '-reconnect_delay_max',
              '3',
            ]),
        '-rw_timeout',
        '15000000',
        '-analyzeduration',
        '1500000',
        '-probesize',
        '1500000',
        '-fflags',
        '+genpts+discardcorrupt',
        '-avoid_negative_ts',
        'make_zero',
        '-i',
        targetUrl.toString(),
        '-map',
        '0:v:0?',
        '-map',
        '0:a:0?',
        ...videoArgs,
        ...audioArgs,
        '-max_muxing_queue_size',
        '1024',
        '-f',
        'hls',
        '-hls_time',
        '2',
        '-hls_list_size',
        '12',
        '-hls_delete_threshold',
        '12',
        '-hls_flags',
        'delete_segments+independent_segments+omit_endlist',
        '-hls_segment_filename',
        segmentPattern,
        playlistFile,
      ];

      let spawnFailed = false;
      let exitedWithSignal: NodeJS.Signals | null = null;
      let exitedCode: number | null = null;
      const ff = spawn(FFMPEG_BIN, ffArgs, { shell: false, stdio: ['ignore', 'ignore', 'pipe'] });
      const nowMs = Date.now();
      const session: HlsSession = {
        id: sessionId,
        dir: sessionDir,
        proc: ff,
        lastAccessedAt: nowMs,
        lastSegmentChangeAt: nowMs,
        lastPlaylistMtimeMs: 0,
        stderr: '',
        exited: false,
      };
      hlsSessions.set(sessionId, session);

      ff.on('error', (err) => {
        spawnFailed = true;
        session.exited = true;
        if (session.stderr.length < 2048) {
          session.stderr += err.message || 'spawn error';
        }
      });

      ff.stderr.on('data', (chunk: Buffer) => {
        if (session.stderr.length < 2048) {
          session.stderr += chunk.toString('utf8');
        }
      });

      ff.on('close', (code, signal) => {
        exitedCode = code;
        exitedWithSignal = signal;
        session.exited = true;
      });

      const waitStart = Date.now();
      while (Date.now() - waitStart < 18000) {
        if (session.exited) break;
        try {
          if (fs.existsSync(playlistFile)) {
            const content = fs.readFileSync(playlistFile, 'utf8');
            if (content.includes('.ts')) {
              const st = fs.statSync(playlistFile);
              session.lastPlaylistMtimeMs = st.mtimeMs;
              session.lastSegmentChangeAt = Date.now();
              return { ok: true };
            }
          }
        } catch {
          // Keep waiting
        }
        await new Promise((r) => setTimeout(r, 200));
      }

      const errText = session.stderr;
      try {
        if (!ff.killed) ff.kill('SIGKILL');
      } catch {
        // Ignore
      }
      const crashedUnexpectedly = spawnFailed || Boolean(exitedWithSignal) || (exitedCode !== null && !errText.trim());
      return { ok: false, error: crashedUnexpectedly ? 'TRANSCODER_UNAVAILABLE' : errText };
    };

    // Try primary IPTV User-Agent first (single connection!)
    let attempt = await spawnFfmpegHls('TiviMate/4.7.0 (Linux; Android 11)');
    if (
      !attempt.ok &&
      attempt.error &&
      attempt.error !== 'TRANSCODER_UNAVAILABLE' &&
      /(?:400|401|403|406|451)/.test(attempt.error)
    ) {
      attempt = await spawnFfmpegHls('VLC/3.0.20 LibVLC/3.0.20');
    }

    // If ffmpeg binary is unavailable or crashed in container, fall back to Pure Node.js MPEG-TS -> HLS Segmenter
    if (!attempt.ok && !isHlsInput && attempt.error === 'TRANSCODER_UNAVAILABLE') {
      attempt = await startPureJsMpegTsHlsSession();
    }

    if (attempt.ok) {
      setStreamCorsHeaders(res);
      res.json({
        ok: true,
        sessionId,
        playlistUrl: `/api/hls-session/${sessionId}/index.m3u8`,
      });
      return;
    }

    // For HLS playlists when transcoder is unavailable in minimal containers, pass through via Universal CORS Proxy
    if (isHlsInput && attempt.error === 'TRANSCODER_UNAVAILABLE') {
      destroyHlsSession(sessionId);
      setStreamCorsHeaders(res);
      res.json({
        ok: true,
        sessionId,
        playlistUrl: `/api/proxy?url=${encodeURIComponent(targetUrl.toString())}&rewrite=1`,
      });
      return;
    }

    const errText = attempt.error || '';
    destroyHlsSession(sessionId);
    const reason =
      errText.includes('403') || errText.includes('451') || errText.includes('401')
        ? 'Blocked by IPTV provider (HTTP 403/401 — provider may block cloud server IPs or account expired)'
        : errText.includes('404')
          ? 'Channel stream offline or not found on server (HTTP 404)'
          : errText.includes('429') || errText.includes('503')
            ? 'IPTV server busy or connection limit reached (HTTP 429/503)'
            : errText && errText !== 'TRANSCODER_UNAVAILABLE'
              ? errText
              : 'Timed out waiting for stream segments (channel may be offline or blocked)';
    res.status(502).json({ ok: false, error: reason });
  });

  app.get('/api/hls-session/:sessionId/index.m3u8', (req: Request, res: Response) => {
    setStreamCorsHeaders(res);
    const sessionId = String(req.params.sessionId || '');
    if (!/^[a-f0-9-]{36}$/i.test(sessionId)) {
      res.status(400).end();
      return;
    }
    const sess = hlsSessions.get(sessionId);
    if (!sess) {
      res.status(404).end();
      return;
    }
    if (sess.exited) {
      destroyHlsSession(sessionId);
      res.status(503).end();
      return;
    }
    sess.lastAccessedAt = Date.now();
    const playlistPath = path.resolve(sess.dir, 'index.m3u8');
    if (!playlistPath.startsWith(sess.dir + path.sep) || !fs.existsSync(playlistPath)) {
      res.status(404).end();
      return;
    }
    try {
      const st = fs.statSync(playlistPath);
      if (st.mtimeMs > sess.lastPlaylistMtimeMs) {
        sess.lastPlaylistMtimeMs = st.mtimeMs;
        sess.lastSegmentChangeAt = Date.now();
      } else if (Date.now() - sess.lastSegmentChangeAt > 45000) {
        // Upstream stalled completely for >45s: fail fast so player auto-reconnects
        destroyHlsSession(sessionId);
        res.status(503).end();
        return;
      }
    } catch {
      res.status(503).end();
      return;
    }
    res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(playlistPath);
  });

  app.get('/api/hls-session/:sessionId/:segment', (req: Request, res: Response) => {
    setStreamCorsHeaders(res);
    const sessionId = String(req.params.sessionId || '');
    const segment = String(req.params.segment || '');
    if (!/^[a-f0-9-]{36}$/i.test(sessionId) || !/^seg_\d{5}\.ts$/.test(segment)) {
      res.status(400).end();
      return;
    }
    const sess = hlsSessions.get(sessionId);
    if (!sess) {
      res.status(404).end();
      return;
    }
    sess.lastAccessedAt = Date.now();
    const segPath = path.resolve(sess.dir, segment);
    if (!segPath.startsWith(sess.dir + path.sep) || !fs.existsSync(segPath)) {
      res.status(404).end();
      return;
    }

    const stat = fs.statSync(segPath);
    const total = stat.size;
    res.setHeader('Content-Type', 'video/mp2t');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'no-store');

    const rangeHeader = req.headers.range;
    if (typeof rangeHeader === 'string' && rangeHeader.startsWith('bytes=')) {
      const [rawStart, rawEnd] = rangeHeader.replace('bytes=', '').split('-');
      const start = rawStart ? parseInt(rawStart, 10) : 0;
      const end = rawEnd ? Math.min(total - 1, parseInt(rawEnd, 10)) : total - 1;
      if (Number.isFinite(start) && Number.isFinite(end) && start <= end && start >= 0) {
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        res.setHeader('Content-Length', String(end - start + 1));
        fs.createReadStream(segPath, { start, end }).pipe(res);
        return;
      }
    }

    res.setHeader('Content-Length', String(total));
    fs.createReadStream(segPath).pipe(res);
  });

  app.delete('/api/hls-session/:sessionId', (req: Request, res: Response) => {
    const sessionId = String(req.params.sessionId || '');
    if (/^[a-f0-9-]{36}$/i.test(sessionId)) {
      destroyHlsSession(sessionId);
    }
    res.json({ ok: true });
  });

  // Stream Probe & Repair Helper (resolves redirects, tests protocol fallback, cleans URL)
  app.get('/api/probe', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ ok: false, error: 'Missing stream URL' });
      return;
    }

    // Clean double slashes (preserving protocol://)
    const cleaned = rawUrl.replace(/([^:]\/)\/+/g, '$1');
    const candidates: Array<{ url: string; label: string }> = [
      { url: cleaned, label: 'Cleaned direct URL' },
    ];

    if (/\.ts(\?.*)?$/i.test(cleaned)) {
      candidates.push({
        url: cleaned.replace(/\.ts(\?.*)?$/i, '.m3u8$1'),
        label: 'Switched Xtream .ts to HLS .m3u8',
      });
    }

    if (cleaned.startsWith('http://')) {
      candidates.push({ url: cleaned.replace(/^http:\/\//i, 'https://'), label: 'HTTPS upgrade' });
    } else if (cleaned.startsWith('https://')) {
      candidates.push({ url: cleaned.replace(/^https:\/\//i, 'http://'), label: 'HTTP fallback' });
    }

    const stripped = stripAuthTokens(cleaned);
    if (stripped !== cleaned) {
      candidates.push({ url: stripped, label: 'Stripped expired token params' });
    }

    for (const candidate of candidates) {
      try {
        const validated = await validatePublicHttpUrl(candidate.url);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 7000);
        const resp = await fetch(validated.toString(), {
          method: 'GET',
          headers: {
            'User-Agent': 'VLC/3.0.20 LibVLC/3.0.20',
            Range: 'bytes=0-1024',
          },
          redirect: 'follow',
          signal: controller.signal,
        });
        clearTimeout(timer);

        if (resp.url && resp.url !== validated.toString()) {
          await validatePublicHttpUrl(resp.url);
        }

        const ctype = resp.headers.get('content-type') || '';
        const finalUrl = resp.url || validated.toString();
        // Cancel reading body immediately after headers
        await resp.body?.cancel().catch(() => {});

        if (resp.ok || resp.status === 206) {
          res.json({
            ok: true,
            originalUrl: rawUrl,
            resolvedUrl: finalUrl,
            status: resp.status,
            format: detectFormatFromUrlAndType(finalUrl, ctype),
            repairStep: candidate.label,
            needsProxy: false,
          });
          return;
        }
      } catch {
        // Try next candidate
      }
    }

    res.json({
      ok: false,
      originalUrl: rawUrl,
      resolvedUrl: cleaned,
      format: detectFormatFromUrlAndType(cleaned, ''),
      repairStep: 'Recommend enabling Universal CORS Proxy & Anti-Lag buffer mode',
      needsProxy: true,
    });
  });

  // Voice Control Webhook Bridge (Alexa / IFTTT / Home Assistant / Google Assistant)
  app.get('/api/voice-events', (req: Request, res: Response) => {
    req.setTimeout(0);
    res.setTimeout(0);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    sseClients.add(res);
    if (lastVoiceEvent && Date.now() - lastVoiceEvent.timestamp < 5000) {
      res.write(`data: ${JSON.stringify(lastVoiceEvent)}\n\n`);
    }

    const heartbeat = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 25000);

    res.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  });

  const handleVoiceWebhook = (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawCommand =
      (typeof body.command === 'string' && body.command) ||
      (typeof req.query.command === 'string' && req.query.command) ||
      '';
    const rawChannel =
      (typeof body.channel === 'string' && body.channel) ||
      (typeof req.query.channel === 'string' && req.query.channel) ||
      '';
    const rawNumber =
      body.number !== undefined
        ? Number(body.number)
        : req.query.tune !== undefined
          ? Number(req.query.tune)
          : undefined;

    const cleanStr = (val: string) => val.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, 120);
    const payload: VoiceEventPayload = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      command: cleanStr(rawCommand || (rawChannel ? `Change channel to ${rawChannel}` : `Tune to ${rawNumber}`)),
      channelName: rawChannel ? cleanStr(rawChannel) : undefined,
      channelNumber: rawNumber !== undefined && Number.isFinite(rawNumber) ? rawNumber : undefined,
      source: cleanStr(String(body.source || req.query.source || 'Webhook')),
      timestamp: Date.now(),
    };

    if (!payload.channelName && payload.channelNumber === undefined && !payload.command) {
      res.status(400).json({ ok: false, error: 'Provide channel, tune number, or command' });
      return;
    }

    lastVoiceEvent = payload;
    const msg = `data: ${JSON.stringify(payload)}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(msg);
      } catch {
        sseClients.delete(client);
      }
    }
    res.json({ ok: true, dispatched: payload });
  };

  app.post('/api/voice-webhook', handleVoiceWebhook);
  app.get('/api/voice-webhook', handleVoiceWebhook);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found');
      }
    });
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`StreamWave server listening on http://0.0.0.0:${PORT}`);
  });
  httpServer.requestTimeout = 0;
  httpServer.setTimeout(0);
}

startServer().catch((err) => {
  console.error('Failed to start StreamWave server:', err);
  process.exit(1);
});
