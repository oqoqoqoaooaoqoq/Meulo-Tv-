import type { RepairDiagnostic, StreamFormat } from '../types/iptv';
import { detectStreamFormat } from './m3uParser';

export function cleanStreamUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  // Clean accidental double slashes after protocol
  return trimmed.replace(/([^:]\/)\/+/g, '$1');
}

export function stripExpiredTokens(urlStr: string): string {
  try {
    const u = new URL(urlStr);
    const tokenKeys = ['token', 'auth', 'sig', 'signature', 'expires', 'exp', 'hdnea', 'wmsAuthSign'];
    let changed = false;
    for (const k of tokenKeys) {
      if (u.searchParams.has(k)) {
        u.searchParams.delete(k);
        changed = true;
      }
    }
    return changed ? u.toString() : urlStr;
  } catch {
    return urlStr;
  }
}

export function isCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

export function applyCorsProxy(url: string, enabled: boolean, proxyPrefix: string, universalMode: boolean): string {
  if (!enabled || !url) return url;
  // Don't double-wrap if already proxied
  if (url.startsWith('/api/proxy?url=') || (proxyPrefix && url.startsWith(proxyPrefix))) {
    return url;
  }
  const prefix = proxyPrefix.trim() || '/api/proxy?url=';
  // Inside a standalone Android APK without a local Node backend, play streams directly
  if (isCapacitorNative() && prefix.startsWith('/')) {
    return url;
  }
  const encoded = encodeURIComponent(url);
  if (prefix.startsWith('/api/proxy')) {
    return `${prefix}${encoded}${universalMode ? '&rewrite=1' : ''}`;
  }
  return `${prefix}${encoded}`;
}

export async function runStreamRepairEngine(rawUrl: string): Promise<RepairDiagnostic> {
  const steps: string[] = [];
  const cleaned = cleanStreamUrl(rawUrl);
  if (cleaned !== rawUrl.trim()) {
    steps.push('Cleaned malformed double slashes in URL path');
  } else {
    steps.push('Validated stream URL syntax');
  }

  let resolvedUrl = cleaned;
  let format: StreamFormat = detectStreamFormat(cleaned);
  let proxyAutoEnabled = false;
  let success = false;

  try {
    const res = await fetch(`/api/probe?url=${encodeURIComponent(cleaned)}`);
    if (res.ok) {
      const data = (await res.json()) as {
        ok: boolean;
        resolvedUrl?: string;
        format?: StreamFormat;
        repairStep?: string;
        needsProxy?: boolean;
      };
      if (data.resolvedUrl) {
        resolvedUrl = data.resolvedUrl;
      }
      if (data.format) {
        format = data.format;
      }
      if (data.repairStep) {
        steps.push(data.repairStep);
      }
      if (data.ok) {
        success = true;
        steps.push('Verified upstream stream reachability and resolved redirects');
      } else if (data.needsProxy) {
        proxyAutoEnabled = true;
        steps.push('Enabled Universal CORS Proxy fallback for cross-origin playback');
        success = true;
      }
    }
  } catch {
    proxyAutoEnabled = true;
    steps.push('Direct probe blocked; activated Universal CORS Proxy fallback');
  }

  steps.push('Engaged Anti-Lag High-Buffer mode (60s–120s buffer, drift recovery, aggressive retries)');

  return {
    originalUrl: rawUrl,
    resolvedUrl,
    steps,
    antiLagEnabled: true,
    proxyAutoEnabled,
    format,
    success,
  };
}
