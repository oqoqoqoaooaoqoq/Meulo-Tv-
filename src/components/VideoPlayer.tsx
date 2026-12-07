import React, { useEffect, useRef, useState, useCallback } from 'react';
import Hls from 'hls.js';
import mpegts from 'mpegts.js';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  Sliders,
  Wrench,
  Circle,
  Square,
  AlertTriangle,
  RefreshCw,
  Cpu,
} from 'lucide-react';
import type {
  Channel,
  CodecFixMode,
  CorsSettings,
  EpgProgram,
  QualityTier,
  QualityTierId,
  RecordedShow,
} from '../types/iptv';
import { QUALITY_TIERS } from '../types/iptv';
import { applyCorsProxy } from '../utils/streamRepair';
import { detectStreamFormat } from '../utils/m3uParser';

interface DashPlayerInstance {
  extend: (name: string, factory: () => unknown, override?: boolean) => void;
  updateSettings: (settings: Record<string, unknown>) => void;
  on: (event: string, cb: () => void) => void;
  initialize: (view: HTMLVideoElement, source: string, autoPlay: boolean) => void;
  reset: () => void;
}

interface DashJsGlobal {
  MediaPlayer: {
    (): { create: () => DashPlayerInstance };
    events: { ERROR: string };
  };
}

let dashJsLoaderPromise: Promise<DashJsGlobal> | null = null;

function loadDashJs(): Promise<DashJsGlobal> {
  const existing = (window as unknown as { dashjs?: DashJsGlobal }).dashjs;
  if (existing) return Promise.resolve(existing);
  if (dashJsLoaderPromise) return dashJsLoaderPromise;

  dashJsLoaderPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/dashjs@4.7.4/dist/dash.all.min.js';
    script.async = true;
    script.onload = () => {
      const loaded = (window as unknown as { dashjs?: DashJsGlobal }).dashjs;
      if (loaded) resolve(loaded);
      else reject(new Error('MPEG-DASH runtime unavailable'));
    };
    script.onerror = () => reject(new Error('Failed to load MPEG-DASH player'));
    document.head.appendChild(script);
  });
  return dashJsLoaderPromise;
}

type PlaybackStage = 'primary' | 'xtream-hls' | 'transcode-smart' | 'transcode-all';

function toXtreamHlsUrl(url: string): string {
  if (/\.ts(\?.*)?$/i.test(url)) {
    return url.replace(/\.ts(\?.*)?$/i, '.m3u8$1');
  }
  if (/([?&]output=)ts\b/i.test(url)) {
    return url.replace(/([?&]output=)ts\b/i, '$1m3u8');
  }
  if (/\/(?:[^/]+\/){2,4}\d+(?:\?.*)?$/i.test(url)) {
    return url.replace(/(\/\d+)(\?.*)?$/i, '$1.m3u8$2');
  }
  return url;
}

interface VideoPlayerProps {
  channel: Channel | null;
  currentProgram: EpgProgram | null;
  nextProgram?: EpgProgram | null;
  epgOffsetMinutes?: number;
  corsSettings: CorsSettings;
  antiLagMode: boolean;
  qualityTier: QualityTierId;
  codecFixMode: CodecFixMode;
  compactMode?: boolean;
  backgroundMode?: boolean;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onOpenQualityModal: () => void;
  onOpenRepairModal: () => void;
  onOpenCodecModal: () => void;
  onRecordingSaved: (show: RecordedShow) => void;
  onStreamErrorNotice: (msg: string) => void;
  externalPlayPauseSignal?: number;
  externalRecordToggleSignal?: number;
  externalReloadSignal?: number;
}

export interface VideoStats {
  resolutionLabel: string;
  codecLabel: string;
  levelsCount: number;
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({
  channel,
  currentProgram,
  nextProgram = null,
  epgOffsetMinutes = 0,
  corsSettings,
  antiLagMode,
  qualityTier,
  codecFixMode,
  compactMode = false,
  backgroundMode = false,
  isFullscreen,
  onToggleFullscreen,
  onOpenQualityModal,
  onOpenRepairModal,
  onOpenCodecModal,
  onRecordingSaved,
  onStreamErrorNotice,
  externalPlayPauseSignal = 0,
  externalRecordToggleSignal = 0,
  externalReloadSignal = 0,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const dashRef = useRef<DashPlayerInstance | null>(null);
  const mpegtsRef = useRef<mpegts.Player | null>(null);
  const activeHlsSessionIdRef = useRef<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordStartRef = useRef<number>(0);

  // Playback health & anti-freeze watchdog state
  const hasPlayedOnStageRef = useRef<boolean>(false);
  const userPausedRef = useRef<boolean>(false);
  const isFetchingSessionRef = useRef<boolean>(false);
  const autoReconnectCountRef = useRef<number>(0);
  const lastNudgeAtRef = useRef<number>(0);
  const lastProgressRef = useRef<{
    videoTime: number;
    wallTime: number;
    stableSince: number;
  }>({
    videoTime: 0,
    wallTime: Date.now(),
    stableSince: 0,
  });

  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [autoMutedNotice, setAutoMutedNotice] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const isSafariBrowser =
    typeof navigator !== 'undefined' &&
    ((/AppleWebKit/i.test(navigator.userAgent) &&
      !/Chrome|CriOS|Chromium|Edg|OPR|Android/i.test(navigator.userAgent)) ||
      /iPhone|iPad|iPod/i.test(navigator.userAgent));

  const computeInitialStage = useCallback(
    (ch: Channel | null, mode: CodecFixMode): PlaybackStage => {
      const isTsChannel = Boolean(
        ch && (ch.format === 'mpegts' || detectStreamFormat(ch.url) === 'mpegts')
      );
      if (mode === 'all-codec' || mode === 'h264-compat') {
        return 'transcode-all';
      }
      if (mode === 'smart' || mode === 'audio-fix') {
        return 'transcode-smart';
      }
      if (mode === 'auto' && isSafariBrowser && isTsChannel && ch) {
        return toXtreamHlsUrl(ch.url) !== ch.url ? 'xtream-hls' : 'transcode-smart';
      }
      return 'primary';
    },
    [isSafariBrowser]
  );

  const stageKey = `${channel?.id ?? ''}|${channel?.url ?? ''}|${channel?.format ?? ''}|${codecFixMode}`;

  const [stageState, setStageState] = useState<{ key: string; stage: PlaybackStage }>(() => ({
    key: stageKey,
    stage: computeInitialStage(channel, codecFixMode),
  }));
  const stage = stageState.key === stageKey ? stageState.stage : computeInitialStage(channel, codecFixMode);
  const [stageNotice, setStageNotice] = useState<string | null>(null);
  const [stats, setStats] = useState<VideoStats>({
    resolutionLabel: 'Auto',
    codecLabel: 'HLS',
    levelsCount: 0,
  });

  const activeTier: QualityTier =
    QUALITY_TIERS.find((t) => t.id === qualityTier) || QUALITY_TIERS[0];

  // Reset playback stage whenever channel or codecFixMode changes
  useEffect(() => {
    setErrorText(null);
    setStageNotice(null);
    hasPlayedOnStageRef.current = false;
    userPausedRef.current = false;
    autoReconnectCountRef.current = 0;
    lastProgressRef.current = {
      videoTime: 0,
      wallTime: Date.now(),
      stableSince: 0,
    };
    setStageState({
      key: stageKey,
      stage: computeInitialStage(channel, codecFixMode),
    });
  }, [stageKey, channel, codecFixMode, computeInitialStage]);

  const advanceFallbackStage = useCallback(
    (reasonMsg: string) => {
      hasPlayedOnStageRef.current = false;
      autoReconnectCountRef.current = 0;

      if (codecFixMode === 'off') {
        setIsBuffering(false);
        setErrorText(
          reasonMsg ||
            'Channel stream offline, region-blocked, or requires CORS proxy. Try Repair M3U8.'
        );
        return;
      }

      setStageState((prevState) => {
        const prev = prevState.key === stageKey ? prevState.stage : computeInitialStage(channel, codecFixMode);
        if (prev === 'primary') {
          if (channel && toXtreamHlsUrl(channel.url) !== channel.url) {
            setStageNotice('Trying Safari HLS (.m3u8) stream variant…');
            return { key: stageKey, stage: 'xtream-hls' };
          }
          setStageNotice('Switching to Safari HLS Compatibility Mode…');
          return { key: stageKey, stage: 'transcode-smart' };
        }
        if (prev === 'xtream-hls') {
          setStageNotice('Switching to Safari HLS Compatibility Mode…');
          return { key: stageKey, stage: 'transcode-smart' };
        }
        if (prev === 'transcode-smart') {
          setStageNotice('Switching to All-Codec HLS Transcode (H.264 + AAC)…');
          return { key: stageKey, stage: 'transcode-all' };
        }
        setIsBuffering(false);
        setErrorText(
          reasonMsg ||
            'Channel unavailable, region-blocked, or unsupported source. Try Repair M3U8 or another channel.'
        );
        return { key: stageKey, stage: prev };
      });
    },
    [channel, codecFixMode, stageKey, computeInitialStage]
  );

  const handlePlaybackFailure = useCallback(
    (reasonMsg: string) => {
      // If this stream WAS playing fine and then dropped/froze,
      // reconnect briefly on the working mode before falling back
      if (hasPlayedOnStageRef.current && autoReconnectCountRef.current < 2) {
        autoReconnectCountRef.current += 1;
        setStageNotice(`Reconnecting live stream (${autoReconnectCountRef.current}/2)…`);
        setIsBuffering(true);
        lastProgressRef.current.wallTime = Date.now();
        lastProgressRef.current.stableSince = 0;
        setReloadNonce((n) => n + 1);
        return;
      }
      advanceFallbackStage(reasonMsg);
    },
    [advanceFallbackStage]
  );

  const cleanupPlayers = useCallback(() => {
    const sid = activeHlsSessionIdRef.current;
    if (sid) {
      activeHlsSessionIdRef.current = null;
      fetch(`/api/hls-session/${sid}`, { method: 'DELETE', keepalive: true }).catch(() => {});
    }
    try {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    } catch {
      hlsRef.current = null;
    }
    try {
      if (dashRef.current) {
        dashRef.current.reset();
        dashRef.current = null;
      }
    } catch {
      dashRef.current = null;
    }
    try {
      if (mpegtsRef.current) {
        mpegtsRef.current.pause();
        mpegtsRef.current.unload();
        mpegtsRef.current.detachMediaElement();
        mpegtsRef.current.destroy();
        mpegtsRef.current = null;
      }
    } catch {
      mpegtsRef.current = null;
    }
    try {
      if (videoRef.current) {
        videoRef.current.pause();
        videoRef.current.removeAttribute('src');
      }
    } catch {
      // Ignore reset error
    }
  }, []);

  // Load stream whenever channel, stage, CORS settings, anti-lag, or reloadNonce changes
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !channel || stageState.key !== stageKey) return;

    let cancelled = false;
    const abortCtrl = new AbortController();

    cleanupPlayers();
    setErrorText(null);
    setIsBuffering(true);
    lastProgressRef.current.wallTime = Date.now();
    lastProgressRef.current.stableSince = 0;

    const isTranscodeStage = stage === 'transcode-smart' || stage === 'transcode-all';
    const isMpegTsSource =
      channel.format === 'mpegts' || detectStreamFormat(channel.url) === 'mpegts';
    const rawSourceUrl =
      stage === 'xtream-hls' || (isSafariBrowser && isMpegTsSource)
        ? toXtreamHlsUrl(channel.url)
        : channel.url;

    const detected =
      stage === 'xtream-hls'
        ? 'hls'
        : isSafariBrowser && isMpegTsSource && rawSourceUrl !== channel.url
          ? 'hls'
          : channel.format === 'auto'
            ? detectStreamFormat(rawSourceUrl)
            : channel.format;

    const effectiveUrl = applyCorsProxy(
      rawSourceUrl,
      corsSettings.enabled,
      corsSettings.proxyPrefix,
      corsSettings.universalMode
    );

    const canNativeHls = Boolean(
      video.canPlayType('application/vnd.apple.mpegurl') ||
        video.canPlayType('application/x-mpegURL')
    );

    const safePlay = () => {
      if (userPausedRef.current) return;
      video
        .play()
        .then(() => {
          if (!video.muted) setAutoMutedNotice(false);
        })
        .catch(() => {
          // Safari / mobile autoplay policy fallback: try muted play so video starts smoothly
          video.muted = true;
          setIsMuted(true);
          setAutoMutedNotice(true);
          video.play().catch(() => {});
        });
    };

    const startHlsPlayback = (hlsUrl: string, allowCorsRewrite: boolean, codecBadge: string) => {
      lastProgressRef.current.wallTime = Date.now();

      // On Safari / iOS WebKit, native AVPlayer HLS is vastly more reliable than MSE hls.js
      if ((isSafariBrowser && canNativeHls) || (!Hls.isSupported() && canNativeHls)) {
        setStats({
          resolutionLabel: activeTier.label,
          codecLabel: `${codecBadge} (Safari Native)`,
          levelsCount: 0,
        });
        video.src = hlsUrl;
        video.load();
        safePlay();
        return;
      }

      if (Hls.isSupported()) {
        setStats({ resolutionLabel: activeTier.label, codecLabel: codecBadge, levelsCount: 0 });
        let networkRetries = 0;
        let mediaRetries = 0;

        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          liveSyncDurationCount: 3,
          liveMaxLatencyDurationCount: 15,
          liveDurationInfinity: true,
          backBufferLength: 30,
          maxBufferLength: 60,
          maxMaxBufferLength: 120,
          maxBufferHole: 2.0,
          nudgeMaxRetry: 20,
          fragLoadingMaxRetry: 12,
          manifestLoadingMaxRetry: 10,
          levelLoadingMaxRetry: 10,
          fragLoadingRetryDelay: 1000,
          manifestLoadingRetryDelay: 1000,
          xhrSetup: (xhr, reqUrl) => {
            if (allowCorsRewrite && corsSettings.enabled && corsSettings.universalMode) {
              const proxied = applyCorsProxy(
                reqUrl,
                true,
                corsSettings.proxyPrefix,
                true
              );
              if (proxied !== reqUrl) {
                xhr.open('GET', proxied, true);
              }
            }
          },
        });
        hlsRef.current = hls;

        hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
          setStats({
            resolutionLabel: activeTier.label,
            codecLabel: codecBadge,
            levelsCount: data.levels.length,
          });
          applyQualityToHls(hls, activeTier);
          safePlay();
        });

        hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
          const level = hls.levels[data.level];
          if (level && level.height) {
            setStats((prev) => ({
              ...prev,
              resolutionLabel: `${level.height}p`,
            }));
          }
        });

        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal) {
            if (data.details === Hls.ErrorDetails.BUFFER_STALLED_ERROR && video.buffered.length > 0) {
              try {
                for (let i = 0; i < video.buffered.length; i++) {
                  const start = video.buffered.start(i);
                  const end = video.buffered.end(i);
                  if (video.currentTime < start && start - video.currentTime < 6) {
                    video.currentTime = start + 0.1;
                    break;
                  }
                  if (video.currentTime >= start && video.currentTime < end - 0.5 && video.readyState < 3) {
                    video.currentTime = Math.min(end - 0.2, video.currentTime + 0.35);
                    break;
                  }
                }
              } catch {
                // Ignore seek nudge errors
              }
            }
            return;
          }

          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            if (networkRetries < 3) {
              networkRetries += 1;
              setIsBuffering(true);
              setStageNotice(`Reconnecting live stream (${networkRetries}/3)…`);
              setTimeout(() => {
                if (!cancelled && hlsRef.current === hls) {
                  hls.startLoad(-1);
                }
              }, 1200);
            } else {
              handlePlaybackFailure('Network stream interrupted — switching compatibility mode…');
            }
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            if (mediaRetries === 0) {
              mediaRetries += 1;
              try {
                hls.recoverMediaError();
              } catch {
                handlePlaybackFailure('Media decoder error — reconnecting…');
              }
            } else if (mediaRetries === 1) {
              mediaRetries += 1;
              try {
                hls.swapAudioCodec();
                hls.recoverMediaError();
              } catch {
                handlePlaybackFailure('Media decoder error — reconnecting…');
              }
            } else {
              handlePlaybackFailure('Media decoder error. Try Fix Codec (All Codecs).');
            }
          } else {
            handlePlaybackFailure('Stream failed to load. Try Fix Codec or Repair M3U8.');
            onStreamErrorNotice(`Switching CH ${channel.number} ${channel.name} to compatibility mode`);
          }
        });

        hls.loadSource(hlsUrl);
        hls.attachMedia(video);
      } else {
        setStats({
          resolutionLabel: activeTier.label,
          codecLabel: codecBadge,
          levelsCount: 0,
        });
        video.src = hlsUrl;
        video.load();
        safePlay();
      }
    };

    try {
      if (isTranscodeStage) {
        const modeParam =
          codecFixMode === 'h264-compat'
            ? 'h264-compat'
            : codecFixMode === 'audio-fix'
              ? 'audio-fix'
              : stage === 'transcode-all' || codecFixMode === 'all-codec'
                ? 'all-codec'
                : 'smart';

        const codecBadge =
          modeParam === 'all-codec' || modeParam === 'h264-compat'
            ? 'All-Codec H.264/AAC HLS'
            : 'Smart Codec HLS';

        setStats({
          resolutionLabel: activeTier.label,
          codecLabel: codecBadge,
          levelsCount: 0,
        });

        isFetchingSessionRef.current = true;
        void (async () => {
          try {
            const resp = await fetch('/api/hls-session', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ url: channel.url, codecMode: modeParam }),
              signal: abortCtrl.signal,
            });
            const data = (await resp.json().catch(() => ({}))) as {
              ok?: boolean;
              sessionId?: string;
              playlistUrl?: string;
              error?: string;
            };

            isFetchingSessionRef.current = false;

            if (cancelled) {
              if (data.sessionId) {
                fetch(`/api/hls-session/${data.sessionId}`, {
                  method: 'DELETE',
                  keepalive: true,
                }).catch(() => {});
              }
              return;
            }

            if (!resp.ok || !data.ok || !data.playlistUrl || !data.sessionId) {
              const errMsg = data.error || 'Unable to start compatibility stream';
              handlePlaybackFailure(errMsg);
              return;
            }

            activeHlsSessionIdRef.current = data.sessionId;
            startHlsPlayback(data.playlistUrl, false, codecBadge);
          } catch (err) {
            isFetchingSessionRef.current = false;
            if (cancelled) return;
            const msg = err instanceof Error ? err.message : 'Unable to start compatibility stream';
            handlePlaybackFailure(msg);
          }
        })();

        return () => {
          isFetchingSessionRef.current = false;
          cancelled = true;
          abortCtrl.abort();
          cleanupPlayers();
        };
      }

      if (detected === 'dash') {
        if (isSafariBrowser) {
          advanceFallbackStage('Safari does not support MPEG-DASH directly — switching to HLS codec fix…');
          return () => {
            cancelled = true;
            abortCtrl.abort();
            cleanupPlayers();
          };
        }

        setStats({ resolutionLabel: activeTier.label, codecLabel: 'MPEG-DASH', levelsCount: 0 });
        void loadDashJs()
          .then((dashjsLib) => {
            if (cancelled) return;
            const player = dashjsLib.MediaPlayer().create();
            dashRef.current = player;

            if (corsSettings.enabled && corsSettings.universalMode) {
              player.extend(
                'RequestModifier',
                () => ({
                  modifyRequestURL: (reqUrl: string) =>
                    applyCorsProxy(
                      reqUrl,
                      true,
                      corsSettings.proxyPrefix,
                      true
                    ),
                }),
                true
              );
            }

            player.updateSettings({
              streaming: {
                buffer: {
                  fastSwitchEnabled: true,
                  bufferTimeAtTopQuality: antiLagMode ? 60 : 20,
                  bufferTimeAtTopQualityLongForm: antiLagMode ? 120 : 40,
                },
                abr: {
                  autoSwitchBitrate: { video: activeTier.id === 'auto', audio: true },
                  maxBitrate: {
                    video: activeTier.maxBitrateKbps > 0 ? activeTier.maxBitrateKbps : -1,
                  },
                },
              },
            });

            player.on(dashjsLib.MediaPlayer.events.ERROR, () => {
              handlePlaybackFailure('MPEG-DASH playback interrupted. Reconnecting…');
            });

            player.initialize(video, effectiveUrl, true);
          })
          .catch(() => {
            if (!cancelled) {
              handlePlaybackFailure('MPEG-DASH player failed to load — switching to compatibility mode…');
            }
          });
      } else if (detected === 'mpegts') {
        // Safari MSE cannot play raw MPEG-TS reliably; escalate to Xtream HLS or Live HLS Transcode
        if (isSafariBrowser || !mpegts.getFeatureList().mseLivePlayback) {
          advanceFallbackStage('Safari requires HLS compatibility mode for MPEG-TS channels.');
          return () => {
            cancelled = true;
            abortCtrl.abort();
            cleanupPlayers();
          };
        }

        setStats({ resolutionLabel: activeTier.label, codecLabel: 'MPEG-TS', levelsCount: 0 });
        const absoluteTsUrl =
          typeof window !== 'undefined'
            ? new URL(effectiveUrl, window.location.href).toString()
            : effectiveUrl;
        const tsPlayer = mpegts.createPlayer(
          {
            type: 'mpegts',
            isLive: true,
            url: absoluteTsUrl,
          },
          {
            enableWorker: false,
            autoCleanupSourceBuffer: true,
            autoCleanupMaxBackwardDuration: 20,
            autoCleanupMinBackwardDuration: 10,
            liveBufferLatencyChasing: !antiLagMode,
            liveBufferLatencyMaxLatency: antiLagMode ? 12 : 4,
            liveBufferLatencyMinRemain: antiLagMode ? 3.5 : 1.0,
            stashInitialSize: antiLagMode ? 512 : 192,
          }
        );
        mpegtsRef.current = tsPlayer;
        tsPlayer.attachMediaElement(video);
        tsPlayer.load();
        safePlay();
        tsPlayer.on(mpegts.Events.ERROR, () => {
          handlePlaybackFailure('MPEG-TS stream interrupted — reconnecting…');
        });
        tsPlayer.on(mpegts.Events.LOADING_COMPLETE, () => {
          if (!cancelled && !userPausedRef.current) {
            handlePlaybackFailure('Upstream live feed closed — reconnecting…');
          }
        });
      } else if (detected === 'hls' || detected === 'auto') {
        startHlsPlayback(effectiveUrl, true, 'HLS');
      } else {
        // Native HTML5 playback (MP4, WebM, MKV)
        setStats({
          resolutionLabel: activeTier.label,
          codecLabel: detected.toUpperCase(),
          levelsCount: 0,
        });
        video.src = effectiveUrl;
        video.load();
        safePlay();
      }
    } catch (err) {
      handlePlaybackFailure(err instanceof Error ? err.message : 'Unable to initialize stream');
    }

    return () => {
      cancelled = true;
      abortCtrl.abort();
      cleanupPlayers();
    };
  }, [channel, stage, stageState.key, stageKey, codecFixMode, corsSettings, antiLagMode, reloadNonce, isSafariBrowser, cleanupPlayers, advanceFallbackStage, handlePlaybackFailure]);

  // Apply quality changes smoothly without restarting the player
  useEffect(() => {
    if (hlsRef.current) {
      applyQualityToHls(hlsRef.current, activeTier);
    }
    if (dashRef.current) {
      try {
        dashRef.current.updateSettings({
          streaming: {
            abr: {
              autoSwitchBitrate: { video: activeTier.id === 'auto', audio: true },
              maxBitrate: {
                video: activeTier.maxBitrateKbps > 0 ? activeTier.maxBitrateKbps : -1,
              },
            },
          },
        });
      } catch {
        // Ignore if dash player is resetting
      }
    }
  }, [activeTier]);

  function applyQualityToHls(hls: Hls, tier: QualityTier) {
    try {
      if (tier.id === 'auto' || hls.levels.length === 0) {
        hls.currentLevel = -1;
        hls.autoLevelCapping = -1;
        return;
      }
      // Find closest matching level by height
      let bestIdx = 0;
      let minDiff = Infinity;
      hls.levels.forEach((lvl, idx) => {
        const diff = Math.abs((lvl.height || 0) - tier.targetHeight);
        if (diff < minDiff) {
          minDiff = diff;
          bestIdx = idx;
        }
      });
      hls.currentLevel = bestIdx;
      hls.autoLevelCapping = bestIdx;
    } catch {
      // Safe fallback
    }
  }

  // Video element play/pause/buffering/progress listeners & anti-freeze watchdog
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const onPlay = () => {
      setIsPlaying(true);
      setIsBuffering(false);
      lastProgressRef.current.wallTime = Date.now();
    };
    const onPause = () => setIsPlaying(false);
    const onWaiting = () => {
      if (!userPausedRef.current) setIsBuffering(true);
    };
    const onStalled = () => {
      if (!userPausedRef.current) setIsBuffering(true);
    };
    const onPlaying = () => {
      setIsBuffering(false);
      setErrorText(null);
      setStageNotice(null);
      hasPlayedOnStageRef.current = true;
      lastProgressRef.current.wallTime = Date.now();
      if (lastProgressRef.current.stableSince === 0) {
        lastProgressRef.current.stableSince = Date.now();
      }
    };
    const onCanPlay = () => {
      setIsBuffering(false);
      if (video.paused && !userPausedRef.current && channel) {
        video.play().catch(() => {
          video.muted = true;
          setIsMuted(true);
          setAutoMutedNotice(true);
          video.play().catch(() => {});
        });
      }
    };
    const onTimeUpdate = () => {
      const now = Date.now();
      if (Math.abs(video.currentTime - lastProgressRef.current.videoTime) > 0.05) {
        lastProgressRef.current.videoTime = video.currentTime;
        lastProgressRef.current.wallTime = now;
        hasPlayedOnStageRef.current = true;
        setIsBuffering(false);
        if (lastProgressRef.current.stableSince === 0) {
          lastProgressRef.current.stableSince = now;
        } else if (now - lastProgressRef.current.stableSince > 8000) {
          // Played continuously for 8+ seconds: reset consecutive reconnect counter
          autoReconnectCountRef.current = 0;
        }
      }
    };
    const onEnded = () => {
      if (!userPausedRef.current && channel) {
        handlePlaybackFailure('Live stream ended upstream — switching mode…');
      }
    };
    const onError = () => {
      if (video.error && video.getAttribute('src')) {
        handlePlaybackFailure('Playback stream interrupted — switching mode…');
      }
    };
    const onVisibilityChange = () => {
      if (!document.hidden) {
        lastProgressRef.current.wallTime = Date.now();
        if (video.paused && !userPausedRef.current && channel) {
          video.play().catch(() => {});
        }
      }
    };

    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('stalled', onStalled);
    video.addEventListener('playing', onPlaying);
    video.addEventListener('canplay', onCanPlay);
    video.addEventListener('loadedmetadata', onCanPlay);
    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('ended', onEnded);
    video.addEventListener('error', onError);
    document.addEventListener('visibilitychange', onVisibilityChange);

    // Watchdog: checks every 3s whether live video froze silently without emitting an error
    const watchdog = window.setInterval(() => {
      if (!channel || errorText || userPausedRef.current || isFetchingSessionRef.current || document.hidden) return;

      if (video.ended) {
        handlePlaybackFailure('Live stream ended upstream — switching mode…');
        return;
      }

      const now = Date.now();
      const stalledMs = now - lastProgressRef.current.wallTime;

      if (video.paused && hasPlayedOnStageRef.current) {
        video.play().catch(() => {});
      }

      const nudgeThreshold = hasPlayedOnStageRef.current ? 12000 : 22000;
      const reconnectThreshold = hasPlayedOnStageRef.current ? 24000 : 35000;

      if (stalledMs >= reconnectThreshold) {
        lastProgressRef.current.wallTime = now;
        lastProgressRef.current.stableSince = 0;
        handlePlaybackFailure('Playback stalled upstream — switching compatibility mode…');
        return;
      }

      if (stalledMs >= nudgeThreshold && now - lastNudgeAtRef.current > 8000) {
        lastNudgeAtRef.current = now;
        setIsBuffering(true);
        setStageNotice('Buffering live stream…');
        try {
          if (hlsRef.current) {
            hlsRef.current.startLoad(-1);
          }
          if (video.buffered.length > 0) {
            for (let i = 0; i < video.buffered.length; i++) {
              const start = video.buffered.start(i);
              const end = video.buffered.end(i);
              if (video.currentTime < start && start - video.currentTime < 10) {
                video.currentTime = start + 0.1;
                break;
              }
              if (video.currentTime >= start && video.currentTime < end - 0.5) {
                video.currentTime = Math.min(end - 0.25, video.currentTime + 0.5);
                break;
              }
            }
          }
          video.play().catch(() => {});
        } catch {
          // Watchdog reconnect will catch it next cycle
        }
      }
    }, 3000);

    return () => {
      window.clearInterval(watchdog);
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('stalled', onStalled);
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('canplay', onCanPlay);
      video.removeEventListener('loadedmetadata', onCanPlay);
      video.removeEventListener('timeupdate', onTimeUpdate);
      video.removeEventListener('ended', onEnded);
      video.removeEventListener('error', onError);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [channel, errorText, handlePlaybackFailure]);

  const togglePlayPause = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      userPausedRef.current = false;
      lastProgressRef.current.wallTime = Date.now();
      video.play().catch(() => {});
    } else {
      userPausedRef.current = true;
      video.pause();
    }
  }, []);

  // Respond to external D-Pad / Voice play-pause signals
  useEffect(() => {
    if (externalPlayPauseSignal > 0) {
      togglePlayPause();
    }
  }, [externalPlayPauseSignal, togglePlayPause]);

  // Respond to external restore/reload stream signal
  useEffect(() => {
    if (externalReloadSignal > 0) {
      userPausedRef.current = false;
      setErrorText(null);
      setStageNotice('Refreshing live stream…');
      setReloadNonce((n) => n + 1);
    }
  }, [externalReloadSignal]);

  // DVR Recording timer
  useEffect(() => {
    if (!isRecording) return;
    const timer = setInterval(() => {
      setRecordSeconds(Math.floor((Date.now() - recordStartRef.current) / 1000));
    }, 500);
    return () => clearInterval(timer);
  }, [isRecording]);

  const stopDvrRecording = useCallback(() => {
    try {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
    } catch {
      setIsRecording(false);
    }
  }, []);

  const startDvrRecording = useCallback(() => {
    const video = videoRef.current as
      | (HTMLVideoElement & { captureStream?: () => MediaStream; mozCaptureStream?: () => MediaStream })
      | null;
    if (!video || !channel) return;

    try {
      const stream = video.captureStream ? video.captureStream() : video.mozCaptureStream?.();
      if (!stream) {
        onStreamErrorNotice('Browser does not support captureStream() on this video element.');
        return;
      }

      const mimeCandidates = [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
        'video/mp4',
      ];
      const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';

      recordedChunksRef.current = [];
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      recordStartRef.current = Date.now();
      setRecordSeconds(0);
      setIsRecording(true);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        setIsRecording(false);
        const finalMime = recorder.mimeType || mimeType || 'video/webm';
        const blob = new Blob(recordedChunksRef.current, { type: finalMime });
        const ext = finalMime.includes('mp4') ? 'mp4' : 'webm';
        const safeName = channel.name.replace(/[^a-zA-Z0-9_-]+/g, '_');
        const filename = `StreamWave_CH${channel.number}_${safeName}_${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.${ext}`;
        const blobUrl = URL.createObjectURL(blob);

        // Trigger immediate download
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        onRecordingSaved({
          id: `rec-${Date.now()}`,
          channelNumber: channel.number,
          channelName: channel.name,
          programTitle: currentProgram?.title || 'Live Broadcast',
          startedAt: recordStartRef.current,
          durationSec: Math.max(1, Math.floor((Date.now() - recordStartRef.current) / 1000)),
          sizeBytes: blob.size,
          blobUrl,
          filename,
          mimeType: finalMime,
        });
      };

      recorder.start(1000);
    } catch {
      setIsRecording(false);
      onStreamErrorNotice(
        'DVR recording requires same-origin/CORS stream access. Enable Universal CORS Proxy in Settings.'
      );
    }
  }, [channel, currentProgram, onRecordingSaved, onStreamErrorNotice]);

  useEffect(() => {
    if (externalRecordToggleSignal > 0) {
      if (isRecording) stopDvrRecording();
      else startDvrRecording();
    }
  }, [externalRecordToggleSignal, isRecording, startDvrRecording, stopDvrRecording]);

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
    if (!video.muted) {
      setAutoMutedNotice(false);
      video.play().catch(() => {});
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const isSameOriginVideo =
    stage === 'transcode-smart' ||
    stage === 'transcode-all' ||
    corsSettings.enabled ||
    Boolean(channel?.url.startsWith('/'));

  const adjustedNow = Date.now() + epgOffsetMinutes * 60 * 1000;
  const programProgressPct = currentProgram
    ? Math.max(
        0,
        Math.min(
          100,
          ((adjustedNow - currentProgram.start) /
            Math.max(1, currentProgram.end - currentProgram.start)) *
            100
        )
      )
    : 0;

  return (
    <div
      className={`relative w-full h-full overflow-hidden rounded-lg bg-black border border-[var(--sw-border)] ${
        backgroundMode ? 'pointer-events-none' : ''
      }`}
    >
      <video
        ref={videoRef}
        className={`w-full h-full object-contain bg-black transition-opacity duration-300 ${
          backgroundMode ? 'opacity-30 blur-[2px] scale-105' : 'opacity-100'
        }`}
        playsInline
        crossOrigin={isSameOriginVideo && !isSafariBrowser ? 'anonymous' : undefined}
      />

      {/* Contrast Scrim */}
      {!backgroundMode && (
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/50" />
      )}

      {/* Top Overlay: Minimal Channel & Codec Strip (PiP) or Clock & REC Badge (Fullscreen) */}
      {!backgroundMode && channel && (
        <div className="absolute top-2.5 left-3 right-3 flex items-start justify-between gap-4 pointer-events-none">
          <div className="flex items-center gap-2 text-[11px] text-slate-300 min-w-0 drop-shadow">
            <span className="font-mono-tabular font-bold text-[var(--sw-accent-text)]">
              CH {channel.number}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-white truncate">{channel.name}</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">
              {stats.codecLabel} · {stats.resolutionLabel}
            </span>
            {antiLagMode && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-300 whitespace-nowrap">Anti-Lag</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {isRecording && (
              <div className="flex items-center gap-1.5 rounded bg-red-600/95 px-2 py-0.5 text-[11px] font-semibold text-white shadow-lg">
                <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                <span>REC</span>
                <span className="font-mono-tabular">{formatTimer(recordSeconds)}</span>
              </div>
            )}
            {isFullscreen && (
              <div className="font-mono-tabular text-sm font-semibold text-white/90 drop-shadow">
                {new Date(adjustedNow).toLocaleTimeString([], {
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Safari Autoplay Muted Prompt */}
      {!backgroundMode && isMuted && autoMutedNotice && !errorText && (
        <div className="absolute top-2.5 right-3 z-10">
          <button
            type="button"
            data-dpad="true"
            onClick={toggleMute}
            className="flex items-center gap-1.5 rounded bg-[var(--sw-accent)] hover:opacity-90 px-3 py-1.5 text-xs font-semibold text-white shadow-lg whitespace-nowrap shrink-0 transition-opacity"
          >
            <VolumeX className="h-3.5 w-3.5" />
            <span>Tap to Unmute</span>
          </button>
        </div>
      )}

      {/* Buffering / Error State */}
      {!backgroundMode && isBuffering && !errorText && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="flex items-center gap-2.5 rounded bg-[#0c1018]/90 px-4 py-2 text-xs font-medium text-slate-200 border border-white/10 backdrop-blur-md">
            <RefreshCw className="h-3.5 w-3.5 animate-spin text-[var(--sw-accent)]" />
            <span>{stageNotice || 'Buffering stream…'}</span>
          </div>
        </div>
      )}

      {!backgroundMode && errorText && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="max-w-md text-center space-y-3">
            <AlertTriangle className="h-7 w-7 text-amber-400 mx-auto" />
            <p className="text-sm text-slate-200">{errorText}</p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                data-dpad="true"
                onClick={() => {
                  userPausedRef.current = false;
                  autoReconnectCountRef.current = 0;
                  hasPlayedOnStageRef.current = false;
                  lastProgressRef.current.wallTime = Date.now();
                  setStageState({
                    key: stageKey,
                    stage: computeInitialStage(channel, codecFixMode),
                  });
                  setReloadNonce((n) => n + 1);
                }}
                className="px-3.5 py-2 rounded bg-white/10 hover:bg-white/20 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors"
              >
                Retry Stream
              </button>
              <button
                type="button"
                data-dpad="true"
                onClick={onOpenCodecModal}
                className="px-3.5 py-2 rounded bg-[var(--sw-accent)] hover:opacity-90 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-opacity"
              >
                Fix Codec (All Codecs)
              </button>
              <button
                type="button"
                data-dpad="true"
                onClick={onOpenRepairModal}
                className="px-3.5 py-2 rounded bg-white/10 hover:bg-white/20 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors"
              >
                Repair M3U8
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TiviMate Fullscreen Bottom Info Banner + Controls OR Compact Preview Control Strip */}
      {!backgroundMode && (
        <div
          className={
            isFullscreen
              ? 'absolute bottom-0 left-0 right-0 bg-[#0c1018]/88 backdrop-blur-xl border-t border-white/10 px-6 py-4 space-y-3'
              : 'absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between gap-1.5'
          }
        >
          {isFullscreen && channel && (
            <div className="flex items-center justify-between gap-6">
              <div className="flex items-center gap-4 min-w-0 flex-1">
                <div className="h-12 w-16 rounded bg-[#070a0f] border border-white/10 flex items-center justify-center p-1.5 shrink-0">
                  {channel.logo ? (
                    <img
                      src={channel.logo}
                      alt={channel.name}
                      referrerPolicy="no-referrer"
                      className="max-h-full max-w-full object-contain"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                    />
                  ) : (
                    <span className="font-mono-tabular text-xs font-bold text-[var(--sw-accent-text)]">
                      {channel.number}
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span className="font-mono-tabular font-bold text-[var(--sw-accent-text)]">
                      CH {channel.number}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-slate-200 truncate">{channel.name}</span>
                    {currentProgram && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular whitespace-nowrap">
                          {new Date(currentProgram.start).toLocaleTimeString([], {
                            hour: 'numeric',
                            minute: '2-digit',
                          })}{' '}
                          –{' '}
                          {new Date(currentProgram.end).toLocaleTimeString([], {
                            hour: 'numeric',
                            minute: '2-digit',
                          })}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="font-display text-lg font-bold text-white truncate">
                    {currentProgram ? currentProgram.title : `${channel.name} Live`}
                  </div>

                  {currentProgram && (
                    <div className="h-1 w-full max-w-xl bg-white/10 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[var(--sw-accent)]"
                        style={{ width: `${programProgressPct}%` }}
                      />
                    </div>
                  )}
                </div>
              </div>

              {nextProgram && (
                <div className="hidden md:block text-right max-w-xs shrink-0">
                  <div className="text-[11px] text-slate-400">
                    Up Next ·{' '}
                    <span className="font-mono-tabular">
                      {new Date(nextProgram.start).toLocaleTimeString([], {
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-slate-200 truncate mt-0.5">
                    {nextProgram.title}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 w-full">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-dpad="true"
                onClick={togglePlayPause}
                title={isPlaying ? 'Pause' : 'Play'}
                className="flex items-center justify-center h-8 w-8 rounded bg-[#111622]/90 hover:bg-[#1b2333] text-white border border-white/10 backdrop-blur-md transition-colors"
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                data-dpad="true"
                onClick={toggleMute}
                title={isMuted ? 'Unmute' : 'Mute'}
                className="flex items-center justify-center h-8 w-8 rounded bg-[#111622]/90 hover:bg-[#1b2333] text-white border border-white/10 backdrop-blur-md transition-colors"
              >
                {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                data-dpad="true"
                onClick={isRecording ? stopDvrRecording : startDvrRecording}
                title={isRecording ? 'Stop DVR Recording' : 'Record Live Show'}
                className={`flex items-center gap-1.5 h-8 px-2.5 rounded text-xs font-medium border backdrop-blur-md whitespace-nowrap shrink-0 transition-colors ${
                  isRecording
                    ? 'bg-red-600/90 hover:bg-red-600 text-white border-red-400/40'
                    : 'bg-[#111622]/90 hover:bg-[#1b2333] text-slate-200 border-white/10'
                }`}
              >
                {isRecording ? (
                  <>
                    <Square className="h-3 w-3 fill-current" />
                    <span>Stop DVR</span>
                  </>
                ) : (
                  <>
                    <Circle className="h-3 w-3 text-red-400 fill-red-400" />
                    <span>Record</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-dpad="true"
                onClick={onOpenQualityModal}
                className="flex items-center gap-1.5 h-8 px-2.5 rounded bg-[#111622]/90 hover:bg-[#1b2333] text-xs font-medium text-slate-200 border border-white/10 backdrop-blur-md whitespace-nowrap shrink-0 transition-colors"
              >
                <Sliders className="h-3.5 w-3.5 text-[var(--sw-accent-text)]" />
                <span>{activeTier.label}</span>
              </button>
              <button
                type="button"
                data-dpad="true"
                onClick={onOpenCodecModal}
                className="flex items-center gap-1.5 h-8 px-2.5 rounded bg-[#111622]/90 hover:bg-[#1b2333] text-xs font-medium text-slate-200 border border-white/10 backdrop-blur-md whitespace-nowrap shrink-0 transition-colors"
              >
                <Cpu className="h-3.5 w-3.5 text-[var(--sw-accent-text)]" />
                <span>Fix Codec</span>
              </button>
              {!compactMode && (
                <button
                  type="button"
                  data-dpad="true"
                  onClick={onOpenRepairModal}
                  className="flex items-center gap-1.5 h-8 px-2.5 rounded bg-[#111622]/90 hover:bg-[#1b2333] text-xs font-medium text-slate-200 border border-white/10 backdrop-blur-md whitespace-nowrap shrink-0 transition-colors"
                >
                  <Wrench className="h-3.5 w-3.5 text-amber-300" />
                  <span>Repair</span>
                </button>
              )}
              <button
                type="button"
                data-dpad="true"
                onClick={onToggleFullscreen}
                title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Video'}
                className="flex items-center justify-center h-8 w-8 rounded bg-[#111622]/90 hover:bg-[#1b2333] text-white border border-white/10 backdrop-blur-md transition-colors"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
