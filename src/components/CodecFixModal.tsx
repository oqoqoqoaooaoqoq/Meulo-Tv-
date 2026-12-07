import React, { useEffect, useState } from 'react';
import { X, Cpu, Check, RefreshCw, AlertTriangle, CheckCircle2, Sparkles } from 'lucide-react';
import type { Channel, CodecFixMode, CodecProbeInfo } from '../types/iptv';

interface CodecFixModalProps {
  channel: Channel | null;
  codecFixMode: CodecFixMode;
  onSelectCodecMode: (mode: CodecFixMode) => void;
  onSwitchChannelUrl: (channelId: string, nextUrl: string) => void;
  onClose: () => void;
}

const CODEC_OPTIONS: Array<{
  id: CodecFixMode;
  title: string;
  subtitle: string;
}> = [
  {
    id: 'auto',
    title: 'Smart Auto-Fallback (Recommended)',
    subtitle:
      'Plays natively when browser-compatible and automatically activates server All-Codec Remux/Transcode if MPEG-TS, HEVC, MPEG-2, or AC-3/E-AC-3 fails.',
  },
  {
    id: 'all-codec',
    title: 'All-Codec Universal Transcode (H.264 + AAC)',
    subtitle:
      'Forces every stream (H.265/HEVC, MPEG-2, VC-1, AV1, AC-3, E-AC-3, DTS, MP2) through universal H.264 + Stereo AAC transcoding to maximize USA/CA/UK channel playback.',
  },
  {
    id: 'audio-fix',
    title: 'Audio-Only Codec Fix (Copy Video + AAC)',
    subtitle:
      'Keeps original H.264 video at zero quality loss while converting Dolby AC-3 / E-AC-3 / MP2 audio to browser-safe AAC.',
  },
  {
    id: 'h264-compat',
    title: 'H.264 Baseline TV Compatibility',
    subtitle:
      'Encodes H.264 Baseline 3.1 + Stereo AAC for older Smart TVs, set-top boxes, and strict mobile browsers.',
  },
  {
    id: 'smart',
    title: 'Always Probe & Auto-Remux on Server',
    subtitle:
      'Inspects each channel with ffprobe before playback and remuxes or transcodes only the incompatible tracks.',
  },
  {
    id: 'off',
    title: 'Direct / Proxy Only (No Codec Fix)',
    subtitle: 'Rely strictly on browser built-in HLS, MPEG-DASH, and MPEG-TS decoders.',
  },
];

export const CodecFixModal: React.FC<CodecFixModalProps> = ({
  channel,
  codecFixMode,
  onSelectCodecMode,
  onSwitchChannelUrl,
  onClose,
}) => {
  const [probing, setProbing] = useState(false);
  const [probeInfo, setProbeInfo] = useState<CodecProbeInfo | null>(null);

  const runProbe = async () => {
    if (!channel) return;
    setProbing(true);
    try {
      const res = await fetch(`/api/codec/probe?url=${encodeURIComponent(channel.url)}`);
      const data = (await res.json()) as CodecProbeInfo;
      setProbeInfo(data);
    } catch {
      setProbeInfo({
        ok: false,
        formatName: 'unknown',
        videoCodec: 'unknown',
        audioCodec: 'unknown',
        width: 0,
        height: 0,
        needsVideoTranscode: true,
        needsAudioTranscode: true,
        reason: 'Unable to reach server codec prober.',
      });
    } finally {
      setProbing(false);
    }
  };

  useEffect(() => {
    if (channel) {
      void runProbe();
    }
  }, [channel?.id]);

  const canSwitchToM3u8 =
    channel &&
    (/\.ts(\?.*)?$/i.test(channel.url) ||
      /\/(?:live\/)?[^/]+\/[^/]+\/\d+(?:\?.*)?$/i.test(channel.url));

  const handleSwitchToM3u8 = () => {
    if (!channel) return;
    let nextUrl = channel.url;
    if (/\.ts(\?.*)?$/i.test(nextUrl)) {
      nextUrl = nextUrl.replace(/\.ts(\?.*)?$/i, '.m3u8$1');
    } else {
      nextUrl = `${nextUrl}.m3u8`;
    }
    onSwitchChannelUrl(channel.id, nextUrl);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-6">
      <div
        data-dpad-modal="true"
        className="w-full max-w-3xl max-h-[86vh] flex flex-col rounded-2xl bg-[var(--sw-surface)] border border-[var(--sw-border)] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--sw-border)]">
          <div className="flex items-center gap-2.5">
            <Cpu className="h-4 w-4 text-[var(--sw-accent-text)]" />
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                All-Codec Stream Fixer
              </h2>
              <p className="text-xs text-slate-400">
                Fix Disney Junior, USA, Canada, UK &amp; international channels using incompatible codecs (HEVC, MPEG-2, AC-3, E-AC-3, TS).
              </p>
            </div>
          </div>
          <button
            type="button"
            data-dpad="true"
            onClick={onClose}
            className="h-9 w-9 rounded-lg flex items-center justify-center bg-white/5 hover:bg-white/15 text-slate-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto sw-scroll p-6 space-y-5">
          {/* Live Channel Codec Probe Card */}
          {channel && (
            <div className="rounded-xl bg-black/35 border border-[var(--sw-border)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">
                    CH {channel.number} · {channel.name}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-tabular truncate mt-0.5">
                    {channel.url}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {canSwitchToM3u8 && (
                    <button
                      type="button"
                      data-dpad="true"
                      onClick={handleSwitchToM3u8}
                      className="h-8 px-3 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white whitespace-nowrap"
                    >
                      Try .m3u8 HLS
                    </button>
                  )}
                  <button
                    type="button"
                    data-dpad="true"
                    disabled={probing}
                    onClick={runProbe}
                    className="h-8 px-3 rounded-lg bg-[var(--sw-accent)] hover:opacity-90 disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${probing ? 'animate-spin' : ''}`} />
                    <span>{probing ? 'Probing…' : 'Probe Codecs'}</span>
                  </button>
                </div>
              </div>

              {probeInfo && (
                <div className="pt-2 border-t border-[var(--sw-border)] flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2">
                    {probeInfo.ok ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                    )}
                    <span className={probeInfo.ok ? 'text-emerald-300' : 'text-amber-300'}>
                      {probeInfo.reason}
                    </span>
                  </div>
                  {probeInfo.ok && (
                    <div className="font-mono-tabular text-[11px] text-slate-300">
                      Video: {probeInfo.videoCodec.toUpperCase()} · Audio:{' '}
                      {probeInfo.audioCodec.toUpperCase()}
                      {probeInfo.width > 0 ? ` · ${probeInfo.width}×${probeInfo.height}` : ''}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Codec Engine Modes */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-300">
                Select Codec Compatibility Mode
              </h3>
              <button
                type="button"
                data-dpad="true"
                onClick={() => {
                  onSelectCodecMode('all-codec');
                  onClose();
                }}
                className="flex items-center gap-1.5 text-xs font-semibold text-[var(--sw-accent-text)] hover:underline"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Force All-Codec Now</span>
              </button>
            </div>

            <div className="space-y-2">
              {CODEC_OPTIONS.map((opt) => {
                const active = codecFixMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-dpad="true"
                    onClick={() => {
                      onSelectCodecMode(opt.id);
                      onClose();
                    }}
                    className={`w-full flex items-start justify-between gap-4 p-3.5 rounded-xl border text-left transition-colors ${
                      active
                        ? 'bg-[var(--sw-accent-soft)] border-[var(--sw-accent)] text-white'
                        : 'bg-black/25 border-[var(--sw-border)] text-slate-200 hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white">{opt.title}</div>
                      <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                        {opt.subtitle}
                      </p>
                    </div>
                    {active && <Check className="h-4 w-4 text-[var(--sw-accent-text)] shrink-0 mt-0.5" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
