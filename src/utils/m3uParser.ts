import type { Channel, StreamFormat } from '../types/iptv';

export interface ParsedM3U {
  channels: Channel[];
  detectedEpgUrl: string | null;
}

export function detectStreamFormat(url: string): StreamFormat {
  const lower = url.toLowerCase();
  if (lower.includes('.m3u8') || lower.includes('format=m3u8') || lower.includes('output=m3u8') || lower.includes('output=hls')) {
    return 'hls';
  }
  if (lower.includes('.mpd') || lower.includes('format=mpd')) return 'dash';
  if (
    lower.endsWith('.ts') ||
    lower.includes('.ts?') ||
    lower.includes('/ts/') ||
    lower.includes('output=ts') ||
    /\/(?:live\/)?[^/]+\/[^/]+\/\d+(?:\?.*)?$/i.test(url)
  ) {
    return 'mpegts';
  }
  if (
    lower.includes('.mp4') ||
    lower.includes('.webm') ||
    lower.includes('.mkv')
  ) {
    return 'mp4';
  }
  return 'auto';
}

export function deriveXtreamEpgUrl(playlistUrl: string): string | null {
  try {
    const u = new URL(playlistUrl);
    if (u.pathname.toLowerCase().endsWith('/get.php')) {
      const username = u.searchParams.get('username');
      const password = u.searchParams.get('password');
      if (username && password) {
        const epg = new URL(u.toString());
        epg.pathname = u.pathname.replace(/get\.php$/i, 'xmltv.php');
        epg.search = '';
        epg.searchParams.set('username', username);
        epg.searchParams.set('password', password);
        return epg.toString();
      }
    }
  } catch {
    // Ignore invalid URL
  }
  return null;
}

function extractAttr(line: string, attrName: string): string {
  const quoted = new RegExp(`${attrName}\\s*=\\s*"([^"]*)"`, 'i').exec(line);
  if (quoted) return quoted[1].trim();
  const singleQuoted = new RegExp(`${attrName}\\s*=\\s*'([^']*)'`, 'i').exec(line);
  if (singleQuoted) return singleQuoted[1].trim();
  const bare = new RegExp(`${attrName}\\s*=\\s*([^\\s,]+)`, 'i').exec(line);
  if (bare) return bare[1].trim();
  return '';
}

export function parseM3UPlaylist(content: string, sourceUrl?: string): ParsedM3U {
  const lines = content.split(/\r?\n/);
  let detectedEpgUrl: string | null = null;

  interface RawEntry {
    id: string;
    name: string;
    url: string;
    logo?: string;
    group: string;
    tvgId: string;
    tvgName: string;
    format: StreamFormat;
    explicitNumber?: number;
  }

  const rawChannels: RawEntry[] = [];
  let pendingMeta: {
    tvgId: string;
    tvgName: string;
    tvgLogo: string;
    group: string;
    name: string;
    explicitNumber?: number;
  } | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (line.startsWith('#EXTM3U')) {
      const urlTvg =
        extractAttr(line, 'url-tvg') ||
        extractAttr(line, 'x-tvg-url') ||
        extractAttr(line, 'tvg-url');
      if (urlTvg) {
        const firstUrl = urlTvg.split(',')[0].trim();
        if (firstUrl) {
          detectedEpgUrl = firstUrl;
        }
      }
      continue;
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
        if (Number.isFinite(parsedNum) && parsedNum > 0) {
          explicitNumber = parsedNum;
        }
      }

      pendingMeta = {
        tvgId: tvgId || resolvedName.toLowerCase().replace(/[^a-z0-9]+/g, '.'),
        tvgName: tvgName || resolvedName,
        tvgLogo,
        group,
        name: resolvedName,
        explicitNumber,
      };
      continue;
    }

    if (line.startsWith('#EXTGRP:')) {
      if (pendingMeta) {
        pendingMeta.group = line.slice('#EXTGRP:'.length).trim() || pendingMeta.group;
      }
      continue;
    }

    if (line.startsWith('#')) {
      continue;
    }

    if (/^https?:\/\//i.test(line)) {
      const idx = rawChannels.length + 1;
      const meta = pendingMeta || {
        tvgId: `stream.${idx}`,
        tvgName: `Channel ${idx}`,
        tvgLogo: '',
        group: 'General',
        name: `Channel ${idx}`,
      };
      rawChannels.push({
        id: `ch-${idx}-${meta.name.slice(0, 12).replace(/[^a-zA-Z0-9]/g, '')}`,
        name: meta.name,
        url: line,
        logo: meta.tvgLogo || undefined,
        group: meta.group || 'General',
        tvgId: meta.tvgId,
        tvgName: meta.tvgName,
        format: detectStreamFormat(line),
        explicitNumber: meta.explicitNumber,
      });
      pendingMeta = null;
    }
  }

  // O(N) channel number assignment using Sets
  const reservedExplicit = new Set<number>();
  for (let i = 0; i < rawChannels.length; i++) {
    const num = rawChannels[i].explicitNumber;
    if (num) reservedExplicit.add(num);
  }

  const assignedNumbers = new Set<number>();
  const channels: Channel[] = new Array(rawChannels.length);
  let nextAutoNumber = 101;

  for (let i = 0; i < rawChannels.length; i++) {
    const item = rawChannels[i];
    let assignedNumber: number;
    if (item.explicitNumber && !assignedNumbers.has(item.explicitNumber)) {
      assignedNumber = item.explicitNumber;
      assignedNumbers.add(assignedNumber);
    } else {
      while (assignedNumbers.has(nextAutoNumber) || reservedExplicit.has(nextAutoNumber)) {
        nextAutoNumber++;
      }
      assignedNumber = nextAutoNumber;
      assignedNumbers.add(assignedNumber);
      nextAutoNumber++;
    }

    channels[i] = {
      id: item.id,
      number: assignedNumber,
      name: item.name,
      url: item.url,
      logo: item.logo,
      group: item.group,
      tvgId: item.tvgId,
      tvgName: item.tvgName,
      format: item.format,
    };
  }

  channels.sort((a, b) => a.number - b.number);

  if (!detectedEpgUrl && sourceUrl) {
    detectedEpgUrl = deriveXtreamEpgUrl(sourceUrl);
  }

  return {
    channels,
    detectedEpgUrl,
  };
}
