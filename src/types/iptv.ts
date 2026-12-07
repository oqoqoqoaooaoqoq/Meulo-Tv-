export type StreamFormat = 'auto' | 'hls' | 'dash' | 'mpegts' | 'mp4';

export interface Channel {
  id: string;
  number: number;
  name: string;
  url: string;
  logo?: string;
  group: string;
  tvgId?: string;
  tvgName?: string;
  format: StreamFormat;
  deleted?: boolean;
  favorite?: boolean;
}

export interface EpgProgram {
  id: string;
  channelId: string;
  title: string;
  description: string;
  category?: string;
  start: number; // UTC epoch ms
  end: number;   // UTC epoch ms
}

export type GuideViewMode = 'split' | 'fullscreen-guide' | 'mini-overlay';

export type ThemeId =
  | 'electric-blue'
  | 'royal-purple'
  | 'hot-pink'
  | 'solar-yellow'
  | 'sunset-orange'
  | 'emerald-green'
  | 'crimson-red'
  | 'oled-dark';

export interface ThemePalette {
  id: ThemeId;
  name: string;
  swatch: string;
  bg: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  accent: string;
  accentSoft: string;
  accentGlow: string;
  accentText: string;
}

export const THEMES: Record<ThemeId, ThemePalette> = {
  'electric-blue': {
    id: 'electric-blue',
    name: 'Meulo Electric Blue',
    swatch: '#2d7ff9',
    bg: '#0b0e14',
    surface: '#121722',
    surfaceElevated: '#1b2333',
    border: 'rgba(255, 255, 255, 0.09)',
    accent: '#2d7ff9',
    accentSoft: 'rgba(45, 127, 249, 0.22)',
    accentGlow: 'rgba(45, 127, 249, 0.45)',
    accentText: '#7cb3ff',
  },
  'royal-purple': {
    id: 'royal-purple',
    name: 'Royal Purple',
    swatch: '#8b5cf6',
    bg: '#0b0917',
    surface: '#131024',
    surfaceElevated: '#1b1633',
    border: 'rgba(167, 139, 250, 0.16)',
    accent: '#8b5cf6',
    accentSoft: 'rgba(139, 92, 246, 0.2)',
    accentGlow: 'rgba(139, 92, 246, 0.45)',
    accentText: '#c4b5fd',
  },
  'hot-pink': {
    id: 'hot-pink',
    name: 'Hot Pink',
    swatch: '#ec4899',
    bg: '#130912',
    surface: '#1d0f1b',
    surfaceElevated: '#281526',
    border: 'rgba(244, 114, 182, 0.16)',
    accent: '#ec4899',
    accentSoft: 'rgba(236, 72, 153, 0.2)',
    accentGlow: 'rgba(236, 72, 153, 0.45)',
    accentText: '#f9a8d4',
  },
  'solar-yellow': {
    id: 'solar-yellow',
    name: 'Solar Yellow',
    swatch: '#eab308',
    bg: '#100e07',
    surface: '#19160b',
    surfaceElevated: '#231f10',
    border: 'rgba(250, 204, 21, 0.16)',
    accent: '#eab308',
    accentSoft: 'rgba(234, 179, 8, 0.18)',
    accentGlow: 'rgba(234, 179, 8, 0.4)',
    accentText: '#fde047',
  },
  'sunset-orange': {
    id: 'sunset-orange',
    name: 'Sunset Orange',
    swatch: '#f97316',
    bg: '#130b07',
    surface: '#1e120c',
    surfaceElevated: '#291810',
    border: 'rgba(251, 146, 60, 0.16)',
    accent: '#f97316',
    accentSoft: 'rgba(249, 115, 22, 0.2)',
    accentGlow: 'rgba(249, 115, 22, 0.45)',
    accentText: '#fdba74',
  },
  'emerald-green': {
    id: 'emerald-green',
    name: 'Emerald Green',
    swatch: '#10b981',
    bg: '#07110e',
    surface: '#0c1b16',
    surfaceElevated: '#12261f',
    border: 'rgba(52, 211, 153, 0.16)',
    accent: '#10b981',
    accentSoft: 'rgba(16, 185, 129, 0.18)',
    accentGlow: 'rgba(16, 185, 129, 0.42)',
    accentText: '#6ee7b7',
  },
  'crimson-red': {
    id: 'crimson-red',
    name: 'Crimson Red',
    swatch: '#ef4444',
    bg: '#130809',
    surface: '#1d0d0f',
    surfaceElevated: '#281215',
    border: 'rgba(248, 113, 113, 0.16)',
    accent: '#ef4444',
    accentSoft: 'rgba(239, 68, 68, 0.2)',
    accentGlow: 'rgba(239, 68, 68, 0.45)',
    accentText: '#fca5a5',
  },
  'oled-dark': {
    id: 'oled-dark',
    name: 'Pure OLED Dark',
    swatch: '#e2e8f0',
    bg: '#000000',
    surface: '#070709',
    surfaceElevated: '#101014',
    border: 'rgba(255, 255, 255, 0.12)',
    accent: '#f8fafc',
    accentSoft: 'rgba(248, 250, 252, 0.15)',
    accentGlow: 'rgba(248, 250, 252, 0.35)',
    accentText: '#ffffff',
  },
};

export type QualityTierId =
  | 'auto'
  | '144p'
  | '240p'
  | '340p'
  | '480p'
  | '720p'
  | '1080p'
  | '1440p'
  | '2k'
  | '4k';

export interface QualityTier {
  id: QualityTierId;
  label: string;
  targetHeight: number; // 0 for auto
  maxBitrateKbps: number; // 0 for auto
  description: string;
}

export const QUALITY_TIERS: QualityTier[] = [
  {
    id: 'auto',
    label: 'Auto',
    targetHeight: 0,
    maxBitrateKbps: 0,
    description: 'Automatic quality based on current connection.',
  },
  {
    id: '144p',
    label: '144p',
    targetHeight: 144,
    maxBitrateKbps: 300,
    description: 'Not good quality; good for phones using or only having about 6 MB per second.',
  },
  {
    id: '240p',
    label: '240p',
    targetHeight: 240,
    maxBitrateKbps: 500,
    description: 'Kind of better, but not really, but it’s good for some lightweight phones.',
  },
  {
    id: '340p',
    label: '340p',
    targetHeight: 340,
    maxBitrateKbps: 800,
    description: 'Now it is a good quality, but some lightweight phones can’t really play it.',
  },
  {
    id: '480p',
    label: '480p',
    targetHeight: 480,
    maxBitrateKbps: 1500,
    description:
      'Now this is where if you have about 12 MB per second of download speed on your phone, this is where you could play this.',
  },
  {
    id: '720p',
    label: '720p',
    targetHeight: 720,
    maxBitrateKbps: 3500,
    description:
      'Normal quality for household equipment like Gogglebox, small TV boxes, and some TVs that are kind of old.',
  },
  {
    id: '1080p',
    label: '1080p',
    targetHeight: 1080,
    maxBitrateKbps: 6500,
    description:
      'Now this is normal for some households and some newest phones or some phones that are from like five years ago.',
  },
  {
    id: '1440p',
    label: '1440p',
    targetHeight: 1440,
    maxBitrateKbps: 12000,
    description:
      'Now lightweight phones or horrible signal cannot play this. This is the good quality for some expensive TVs and normal boxes.',
  },
  {
    id: '2k',
    label: '2K',
    targetHeight: 1440,
    maxBitrateKbps: 18000,
    description:
      'This is very good quality, feels realistic. If you have internet that is about 50 MB it cannot play it much.',
  },
  {
    id: '4k',
    label: '4K',
    targetHeight: 2160,
    maxBitrateKbps: 35000,
    description:
      'Perfect quality, feels like it’s real life oh my God. Internets with only 300 MB can play it. Expensive TVs include these like $400 TVs.',
  },
];

export interface CorsSettings {
  enabled: boolean;
  universalMode: boolean;
  proxyPrefix: string;
}

export interface RecordedShow {
  id: string;
  channelNumber: number;
  channelName: string;
  programTitle: string;
  startedAt: number;
  durationSec: number;
  sizeBytes: number;
  blobUrl: string;
  filename: string;
  mimeType: string;
}

export interface RepairDiagnostic {
  originalUrl: string;
  resolvedUrl: string;
  steps: string[];
  antiLagEnabled: boolean;
  proxyAutoEnabled: boolean;
  format: StreamFormat;
  success: boolean;
}

export type CodecFixMode =
  | 'auto'
  | 'off'
  | 'smart'
  | 'audio-fix'
  | 'all-codec'
  | 'h264-compat';

export interface CodecProbeInfo {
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

