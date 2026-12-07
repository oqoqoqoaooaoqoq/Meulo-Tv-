import type { Channel, EpgProgram } from '../types/iptv';

/**
 * Parses XMLTV timestamp strings such as:
 * "20261206200000 -0800" or "20261206200000 +0000" or "20261206200000"
 */
export function parseXmltvDate(raw: string): number {
  const cleaned = raw.trim();
  const match =
    /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\s*([+-])(\d{2})(\d{2}))?/.exec(cleaned);
  if (!match) {
    const fallback = Date.parse(cleaned);
    return Number.isFinite(fallback) ? fallback : Date.now();
  }

  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);

  let utcMs = Date.UTC(year, month, day, hour, minute, second);

  if (match[7]) {
    const sign = match[7] === '+' ? 1 : -1;
    const tzHours = Number(match[8]);
    const tzMins = Number(match[9]);
    const offsetMs = sign * (tzHours * 60 + tzMins) * 60 * 1000;
    utcMs -= offsetMs;
  }

  return utcMs;
}

export function parseXmltv(xmlText: string): EpgProgram[] {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'text/xml');
    const parseErr = doc.querySelector('parsererror');
    if (parseErr) {
      throw new Error('Invalid XMLTV format');
    }

    const programmes = Array.from(doc.getElementsByTagName('programme'));
    const result: EpgProgram[] = [];

    for (let i = 0; i < programmes.length; i++) {
      const node = programmes[i];
      const channelId = node.getAttribute('channel')?.trim() || '';
      const startAttr = node.getAttribute('start') || '';
      const stopAttr = node.getAttribute('stop') || '';
      if (!channelId || !startAttr) continue;

      const start = parseXmltvDate(startAttr);
      const end = stopAttr ? parseXmltvDate(stopAttr) : start + 30 * 60 * 1000;
      if (end <= start) continue;

      const titleEl = node.getElementsByTagName('title')[0];
      const descEl = node.getElementsByTagName('desc')[0];
      const catEl = node.getElementsByTagName('category')[0];

      result.push({
        id: `xmltv-${channelId}-${start}-${i}`,
        channelId,
        title: titleEl?.textContent?.trim() || 'Untitled Program',
        description: descEl?.textContent?.trim() || '',
        category: catEl?.textContent?.trim() || undefined,
        start,
        end,
      });
    }

    return result;
  } catch (err) {
    console.warn('XMLTV parse failed:', err);
    return [];
  }
}

/**
 * Matches EPG programs to a given channel by tvgId, tvgName, or normalized channel name,
 * shifting all start/end timestamps by epgOffsetMinutes.
 */
export function getChannelPrograms(
  channel: Channel,
  allPrograms: EpgProgram[],
  epgOffsetMinutes: number
): EpgProgram[] {
  const offsetMs = epgOffsetMinutes * 60 * 1000;
  const tvgIdLower = (channel.tvgId || '').toLowerCase();
  const tvgNameLower = (channel.tvgName || '').toLowerCase();
  const nameLower = channel.name.toLowerCase();

  return allPrograms
    .filter((p) => {
      const pid = p.channelId.toLowerCase();
      return (
        (tvgIdLower && pid === tvgIdLower) ||
        (tvgNameLower && pid === tvgNameLower) ||
        pid === nameLower
      );
    })
    .map((p) => ({
      ...p,
      start: p.start + offsetMs,
      end: p.end + offsetMs,
    }))
    .sort((a, b) => a.start - b.start);
}

export function formatOffsetLabel(minutes: number): string {
  if (minutes === 0) return '+0:00 (UTC / Local)';
  const sign = minutes >= 0 ? '+' : '-';
  const abs = Math.abs(minutes);
  const hrs = Math.floor(abs / 60);
  const mins = abs % 60;
  return `${sign}${hrs}:${mins === 0 ? '00' : String(mins).padStart(2, '0')}`;
}
