import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  LayoutGrid,
  Tv,
  Rows3,
  Settings,
  SlidersHorizontal,
  Shield,
  Film,
  Wrench,
  Cpu,
  RefreshCw,
  RotateCcw,
  Bookmark,
  Search,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  Volume2,
  ListFilter,
  Check,
} from 'lucide-react';
import type {
  Channel,
  CodecFixMode,
  CorsSettings,
  EpgProgram,
  GuideViewMode,
  QualityTierId,
  RecordedShow,
  ThemeId,
} from './types/iptv';
import { THEMES } from './types/iptv';
import { DEFAULT_CHANNELS, buildDefaultEpgPrograms } from './data/defaultPlaylist';
import { parseM3UPlaylist } from './utils/m3uParser';
import { formatOffsetLabel, getChannelPrograms, parseXmltv } from './utils/xmltvParser';
import { applyCorsProxy, isCapacitorNative } from './utils/streamRepair';
import {
  deleteChunkedArray,
  deleteLargeDataset,
  loadChunkedArray,
  loadLargeDataset,
  saveChunkedArray,
  saveLargeDataset,
} from './utils/storage';
import { useDpadNavigation } from './hooks/useDpadNavigation';
import { VideoPlayer } from './components/VideoPlayer';
import { StretchedEpgGuide } from './components/StretchedEpgGuide';
import { SettingsModal } from './components/SettingsModal';
import { ChannelManagerModal } from './components/ChannelManagerModal';
import { CorsProxyModal } from './components/CorsProxyModal';
import { QualitySelectorModal } from './components/QualitySelectorModal';
import { VoiceControlModal } from './components/VoiceControlModal';
import { DvrRecordingsModal } from './components/DvrRecordingsModal';
import { CodecFixModal } from './components/CodecFixModal';
import { VodBrowser } from './components/VodBrowser';

type ActiveModal =
  | null
  | 'settings-theme'
  | 'settings-playlist'
  | 'settings-repair'
  | 'channels'
  | 'cors'
  | 'quality'
  | 'voice'
  | 'dvr'
  | 'codec';

interface PersistedPlaylistMeta {
  playlistUrl: string;
  epgUrl: string;
  activeChannelId: string;
  activeChannelNumber: number | null;
  selectedGroup: string;
  lastEpgUpdate: number | null;
}

interface RestorePromptState {
  reason: 'restarted' | 'left';
  playlistUrl: string;
  channelCount: number;
  channelsSnapshot?: Channel[];
  epgSnapshot?: EpgProgram[];
  activeChannelId?: string;
  activeChannelNumber?: number | null;
  selectedGroup?: string;
  epgUrl?: string;
  lastEpgUpdate?: number | null;
}

const STORAGE_KEYS = {
  theme: 'streamwave_theme_v1',
  channels: 'streamwave_channels_v1',
  playlistUrl: 'streamwave_playlist_url_v1',
  epgUrl: 'streamwave_epg_url_v1',
  autoUpdateEpg: 'streamwave_auto_epg_v1',
  epgOffset: 'streamwave_epg_offset_v1',
  cors: 'streamwave_cors_v1',
  quality: 'streamwave_quality_v1',
  antiLag: 'streamwave_antilag_v1',
  guideMode: 'streamwave_guide_mode_v1',
  codecMode: 'streamwave_codec_mode_v1',
  activeChannelId: 'streamwave_active_channel_id_v1',
  activeChannelNumber: 'streamwave_active_channel_num_v1',
  selectedGroup: 'streamwave_selected_group_v1',
  lastEpgUpdate: 'streamwave_last_epg_update_v1',
  hasCustomPlaylist: 'streamwave_has_custom_playlist_v1',
  sidebarOpen: 'streamwave_sidebar_open_v1',
};

function loadJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveJsonStorage(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota issues
  }
}

export default function App() {
  // Core Persistent Preferences
  const [themeId, setThemeId] = useState<ThemeId>(() =>
    loadJsonStorage<ThemeId>(STORAGE_KEYS.theme, 'electric-blue')
  );
  const [channels, setChannels] = useState<Channel[]>(() =>
    loadJsonStorage<Channel[]>(STORAGE_KEYS.channels, DEFAULT_CHANNELS)
  );
  const [storageHydrated, setStorageHydrated] = useState(false);
  const [playlistUrl, setPlaylistUrl] = useState<string>(() =>
    loadJsonStorage<string>(STORAGE_KEYS.playlistUrl, '')
  );
  const [epgUrl, setEpgUrl] = useState<string>(() =>
    loadJsonStorage<string>(STORAGE_KEYS.epgUrl, '')
  );
  const [autoUpdateEpg, setAutoUpdateEpg] = useState<boolean>(() =>
    loadJsonStorage<boolean>(STORAGE_KEYS.autoUpdateEpg, true)
  );
  const [epgOffsetMinutes, setEpgOffsetMinutes] = useState<number>(() =>
    loadJsonStorage<number>(STORAGE_KEYS.epgOffset, 0)
  );
  const [corsSettings, setCorsSettings] = useState<CorsSettings>(() =>
    loadJsonStorage<CorsSettings>(STORAGE_KEYS.cors, {
      enabled: !isCapacitorNative(),
      universalMode: true,
      proxyPrefix: '/api/proxy?url=',
    })
  );
  const [qualityTier, setQualityTier] = useState<QualityTierId>(() =>
    loadJsonStorage<QualityTierId>(STORAGE_KEYS.quality, 'auto')
  );
  const [antiLagMode, setAntiLagMode] = useState<boolean>(() =>
    loadJsonStorage<boolean>(STORAGE_KEYS.antiLag, true)
  );
  const [guideMode, setGuideMode] = useState<GuideViewMode>(() =>
    loadJsonStorage<GuideViewMode>(STORAGE_KEYS.guideMode, 'split')
  );
  const [codecFixMode, setCodecFixMode] = useState<CodecFixMode>(() =>
    loadJsonStorage<CodecFixMode>(STORAGE_KEYS.codecMode, 'auto')
  );
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    loadJsonStorage<boolean>(STORAGE_KEYS.sidebarOpen, true)
  );

  // Runtime State
  const visibleChannels = useMemo(
    () => channels.filter((c) => !c.deleted).sort((a, b) => a.number - b.number),
    [channels]
  );
  const deletedChannels = useMemo(
    () => channels.filter((c) => c.deleted).sort((a, b) => a.number - b.number),
    [channels]
  );

  const [activeChannelId, setActiveChannelId] = useState<string>(() =>
    loadJsonStorage<string>(STORAGE_KEYS.activeChannelId, '')
  );
  const activeChannel = useMemo(
    () => visibleChannels.find((c) => c.id === activeChannelId) || visibleChannels[0] || null,
    [visibleChannels, activeChannelId]
  );

  const [selectedGroup, setSelectedGroup] = useState<string>(() =>
    loadJsonStorage<string>(STORAGE_KEYS.selectedGroup, 'All Channels')
  );
  const [epgPrograms, setEpgPrograms] = useState<EpgProgram[]>(() => buildDefaultEpgPrograms());
  const [lastEpgUpdate, setLastEpgUpdate] = useState<number | null>(() =>
    loadJsonStorage<number | null>(STORAGE_KEYS.lastEpgUpdate, null)
  );
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [isRestoringPlaylist, setIsRestoringPlaylist] = useState(false);
  const [reloadProgressMsg, setReloadProgressMsg] = useState<string | null>(null);
  const [hasCustomPlaylist, setHasCustomPlaylist] = useState<boolean>(
    () =>
      Boolean(loadJsonStorage<string>(STORAGE_KEYS.playlistUrl, '')) ||
      loadJsonStorage<boolean>(STORAGE_KEYS.hasCustomPlaylist, false)
  );
  const [restorePrompt, setRestorePrompt] = useState<RestorePromptState | null>(null);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreProgressMsg, setRestoreProgressMsg] = useState<string | null>(null);
  const [restoreErrorMsg, setRestoreErrorMsg] = useState<string | null>(null);
  const [streamReloadSignal, setStreamReloadSignal] = useState(0);

  // TiviMate Master Nav State
  const [tiviNav, setTiviNav] = useState<'tv' | 'movies' | 'series'>('tv');
  const [sidebarSearchQ, setSidebarSearchQ] = useState('');
  const [previewTarget, setPreviewTarget] = useState<{
    channel: Channel;
    program: EpgProgram | null;
  } | null>(null);
  const [clockTick, setClockTick] = useState(() => Date.now());
  const wasAwayRef = useRef(false);
  const suppressLeaveUntilRef = useRef(0);

  useEffect(() => {
    saveJsonStorage(STORAGE_KEYS.sidebarOpen, sidebarOpen);
  }, [sidebarOpen]);

  useEffect(() => {
    const id = setInterval(() => setClockTick(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    setPreviewTarget(null);
  }, [activeChannelId]);

  // Numeric Channel Tuning OSD
  const [typedDigits, setTypedDigits] = useState('');
  const digitTimerRef = useRef<number | null>(null);

  // DVR Recordings
  const [recordings, setRecordings] = useState<RecordedShow[]>([]);

  // Player command signals
  const [playPauseSignal, setPlayPauseSignal] = useState(0);
  const [recordToggleSignal, setRecordToggleSignal] = useState(0);

  // Voice Control State
  const [isListening, setIsListening] = useState(false);
  const [lastTranscript, setLastTranscript] = useState('');
  const [lastVoiceResult, setLastVoiceResult] = useState('');
  const recognitionRef = useRef<unknown>(null);

  const speechSupported = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const w = window as unknown as Record<string, unknown>;
    return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 3200);
    return () => clearTimeout(t);
  }, [toastMsg]);

  // Apply Dynamic Theme Variables
  useEffect(() => {
    const palette = THEMES[themeId] || THEMES['electric-blue'];
    const root = document.documentElement.style;
    root.setProperty('--sw-bg', palette.bg);
    root.setProperty('--sw-surface', palette.surface);
    root.setProperty('--sw-surface-elevated', palette.surfaceElevated);
    root.setProperty('--sw-border', palette.border);
    root.setProperty('--sw-accent', palette.accent);
    root.setProperty('--sw-accent-soft', palette.accentSoft);
    root.setProperty('--sw-accent-glow', palette.accentGlow);
    root.setProperty('--sw-accent-text', palette.accentText);
    saveJsonStorage(STORAGE_KEYS.theme, themeId);
  }, [themeId]);

  const skipNextChannelsSaveRef = useRef(false);

  const loadPlaylistUrlRef = useRef<
    (
      url: string,
      opts?: {
        restoreChannelId?: string;
        restoreChannelNumber?: number | null;
        restoreGroup?: string;
        toastPrefix?: string;
        onProgress?: (msg: string) => void;
      }
    ) => Promise<void>
  >(async () => {});

  // Hydrate large datasets from IndexedDB + localStorage on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let urlPlaylistParam = '';
      try {
        const searchParams = new URLSearchParams(window.location.search);
        urlPlaylistParam = (searchParams.get('playlist') || '').trim();
        if (!urlPlaylistParam && window.location.hash) {
          const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
          urlPlaylistParam = (hashParams.get('playlist') || '').trim();
        }
      } catch {
        // Ignore URL parsing issues
      }

      const [savedChannels, savedEpg, savedMeta] = await Promise.all([
        loadChunkedArray<Channel>('channels'),
        loadLargeDataset<EpgProgram[]>('epgPrograms'),
        loadLargeDataset<PersistedPlaylistMeta>('playlistMeta'),
      ]);

      if (cancelled) return;

      const storedPlaylistUrl = loadJsonStorage<string>(STORAGE_KEYS.playlistUrl, '');
      const effectivePlaylistUrl = urlPlaylistParam || storedPlaylistUrl || savedMeta?.playlistUrl || '';
      const savedActiveId =
        loadJsonStorage<string>(STORAGE_KEYS.activeChannelId, '') || savedMeta?.activeChannelId || '';
      const savedActiveNum =
        loadJsonStorage<number | null>(STORAGE_KEYS.activeChannelNumber, null) ??
        savedMeta?.activeChannelNumber ??
        null;
      const savedGroup =
        loadJsonStorage<string>(STORAGE_KEYS.selectedGroup, 'All Channels') ||
        savedMeta?.selectedGroup ||
        'All Channels';

      if (savedMeta?.epgUrl && !loadJsonStorage<string>(STORAGE_KEYS.epgUrl, '')) {
        setEpgUrl(savedMeta.epgUrl);
      }
      if (savedMeta?.lastEpgUpdate && !loadJsonStorage<number | null>(STORAGE_KEYS.lastEpgUpdate, null)) {
        setLastEpgUpdate(savedMeta.lastEpgUpdate);
      }

      if (urlPlaylistParam) {
        setPlaylistUrl(urlPlaylistParam);
        setHasCustomPlaylist(true);
        saveJsonStorage(STORAGE_KEYS.hasCustomPlaylist, true);
        setStorageHydrated(true);
        setIsRestoringPlaylist(true);
        setReloadProgressMsg('Loading playlist from URL…');
        showToast('Loading IPTV playlist…');
        try {
          await loadPlaylistUrlRef.current(urlPlaylistParam, {
            restoreChannelId: savedActiveId,
            restoreChannelNumber: savedActiveNum,
            restoreGroup: savedGroup,
            toastPrefix: 'Loaded playlist · ',
            onProgress: (msg) => setReloadProgressMsg(msg),
          });
        } catch (err) {
          showToast(
            err instanceof Error
              ? `Playlist could not load: ${err.message}`
              : 'Playlist could not load. Open Settings → Playlist to retry.'
          );
        } finally {
          if (!cancelled) {
            setIsRestoringPlaylist(false);
            setReloadProgressMsg(null);
          }
        }
        return;
      }

      const hasCustomSavedChannels =
        Boolean(savedChannels && savedChannels.length > 0) &&
        (loadJsonStorage<boolean>(STORAGE_KEYS.hasCustomPlaylist, false) ||
          Boolean(savedMeta?.playlistUrl) ||
          savedChannels!.length !== DEFAULT_CHANNELS.length);

      if (effectivePlaylistUrl) {
        setPlaylistUrl(effectivePlaylistUrl);
        saveJsonStorage(STORAGE_KEYS.playlistUrl, effectivePlaylistUrl);
      }

      if (savedChannels && savedChannels.length > 0 && hasCustomSavedChannels) {
        setHasCustomPlaylist(true);
        saveJsonStorage(STORAGE_KEYS.hasCustomPlaylist, true);
        skipNextChannelsSaveRef.current = true;
        setChannels(savedChannels);
        if (savedEpg && savedEpg.length > 0) {
          setEpgPrograms(savedEpg);
        }
        const activeTarget =
          savedChannels.find((c) => c.id === savedActiveId) ||
          savedChannels.find((c) => c.number === savedActiveNum) ||
          savedChannels[0];
        if (activeTarget) {
          setActiveChannelId(activeTarget.id);
        }
        setSelectedGroup(savedGroup || 'All Channels');
        setStorageHydrated(true);
        setRestorePrompt({
          reason: 'restarted',
          playlistUrl: effectivePlaylistUrl,
          channelCount: savedChannels.length,
          channelsSnapshot: savedChannels,
          epgSnapshot: savedEpg || [],
          activeChannelId: savedActiveId,
          activeChannelNumber: savedActiveNum,
          selectedGroup: savedGroup,
          epgUrl: savedMeta?.epgUrl || '',
          lastEpgUpdate: savedMeta?.lastEpgUpdate || null,
        });
        return;
      }

      // Default lineup with authentic United States TV channels (CNN, ESPN, Bally, HBO, AMC, etc.)
      skipNextChannelsSaveRef.current = true;
      setChannels(DEFAULT_CHANNELS);
      setActiveChannelId(savedActiveId || DEFAULT_CHANNELS[0]?.id || '');
      setSelectedGroup(savedGroup || 'All Channels');
      setStorageHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [showToast]);

  // Page leave/return detection
  useEffect(() => {
    if (!storageHydrated) return;

    const markLeft = () => {
      if (restoreBusy || isRestoringPlaylist) return;
      if (Date.now() < suppressLeaveUntilRef.current) return;
      if (!hasCustomPlaylist && !playlistUrl) return;
      wasAwayRef.current = true;
    };

    const handleReturn = () => {
      if (!wasAwayRef.current) return;
      wasAwayRef.current = false;
      if (Date.now() < suppressLeaveUntilRef.current) return;
      if (restoreBusy || isRestoringPlaylist) return;
      if (!hasCustomPlaylist && !playlistUrl) return;

      setRestoreErrorMsg(null);
      setRestoreProgressMsg(null);
      setRestorePrompt((prev) => {
        if (prev) return prev;
        return {
          reason: 'left',
          playlistUrl,
          channelCount: visibleChannels.length,
          activeChannelId,
          activeChannelNumber: activeChannel?.number ?? null,
          selectedGroup,
          epgUrl,
          lastEpgUpdate,
        };
      });
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        markLeft();
      } else if (document.visibilityState === 'visible') {
        handleReturn();
      }
    };

    const onPageHide = () => markLeft();
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted || wasAwayRef.current) {
        handleReturn();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [
    storageHydrated,
    hasCustomPlaylist,
    playlistUrl,
    restoreBusy,
    isRestoringPlaylist,
    visibleChannels.length,
    activeChannelId,
    activeChannel?.number,
    selectedGroup,
    epgUrl,
    lastEpgUpdate,
  ]);

  // Persist Preferences & Large Datasets
  useEffect(() => {
    if (!storageHydrated) return;
    if (skipNextChannelsSaveRef.current) {
      skipNextChannelsSaveRef.current = false;
      return;
    }
    void saveChunkedArray('channels', channels);
    if (channels.length <= 400) {
      saveJsonStorage(STORAGE_KEYS.channels, channels);
    } else {
      try {
        localStorage.removeItem(STORAGE_KEYS.channels);
      } catch {
        // Ignore storage error
      }
    }
  }, [channels, storageHydrated]);

  useEffect(() => {
    if (!storageHydrated) return;
    void saveLargeDataset('epgPrograms', epgPrograms);
  }, [epgPrograms, storageHydrated]);

  useEffect(() => {
    if (!storageHydrated) return;
    saveJsonStorage(STORAGE_KEYS.playlistUrl, playlistUrl);
    saveJsonStorage(STORAGE_KEYS.epgUrl, epgUrl);
    saveJsonStorage(STORAGE_KEYS.activeChannelId, activeChannelId);
    saveJsonStorage(STORAGE_KEYS.activeChannelNumber, activeChannel?.number ?? null);
    saveJsonStorage(STORAGE_KEYS.selectedGroup, selectedGroup);
    saveJsonStorage(STORAGE_KEYS.lastEpgUpdate, lastEpgUpdate);
    void saveLargeDataset<PersistedPlaylistMeta>('playlistMeta', {
      playlistUrl,
      epgUrl,
      activeChannelId,
      activeChannelNumber: activeChannel?.number ?? null,
      selectedGroup,
      lastEpgUpdate,
    });
  }, [
    storageHydrated,
    playlistUrl,
    epgUrl,
    activeChannelId,
    activeChannel?.number,
    selectedGroup,
    lastEpgUpdate,
  ]);

  useEffect(() => saveJsonStorage(STORAGE_KEYS.autoUpdateEpg, autoUpdateEpg), [autoUpdateEpg]);
  useEffect(() => saveJsonStorage(STORAGE_KEYS.epgOffset, epgOffsetMinutes), [epgOffsetMinutes]);
  useEffect(() => saveJsonStorage(STORAGE_KEYS.cors, corsSettings), [corsSettings]);
  useEffect(() => saveJsonStorage(STORAGE_KEYS.quality, qualityTier), [qualityTier]);
  useEffect(() => saveJsonStorage(STORAGE_KEYS.antiLag, antiLagMode), [antiLagMode]);
  useEffect(() => saveJsonStorage(STORAGE_KEYS.guideMode, guideMode), [guideMode]);
  useEffect(() => saveJsonStorage(STORAGE_KEYS.codecMode, codecFixMode), [codecFixMode]);

  // Fetch & Parse XMLTV EPG
  const fetchAndParseEpg = useCallback(
    async (urlToFetch: string) => {
      const clean = urlToFetch.trim();
      if (!clean) return;
      setEpgUrl(clean);
      try {
        let text = '';
        const directOrProxied = corsSettings.enabled
          ? applyCorsProxy(clean, true, corsSettings.proxyPrefix, false)
          : clean;

        try {
          const r = await fetch(directOrProxied);
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          text = await r.text();
        } catch {
          const proxied = `/api/proxy?url=${encodeURIComponent(clean)}`;
          const r2 = await fetch(proxied);
          if (!r2.ok) throw new Error(`EPG proxy HTTP ${r2.status}`);
          text = await r2.text();
        }

        const parsed = parseXmltv(text);
        if (parsed.length > 0) {
          const updatedAt = Date.now();
          setEpgPrograms(parsed);
          setLastEpgUpdate(updatedAt);
          saveJsonStorage(STORAGE_KEYS.lastEpgUpdate, updatedAt);
          void saveLargeDataset('epgPrograms', parsed);
          showToast(`Loaded ${parsed.length} EPG program entries`);
        } else {
          showToast('XMLTV fetched, but no <programme> entries found');
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to fetch XMLTV guide');
      }
    },
    [corsSettings, showToast]
  );

  // Auto-Update EPG every 60 minutes
  useEffect(() => {
    if (!autoUpdateEpg || !epgUrl) return;
    const intervalMs = 60 * 60 * 1000;
    const id = setInterval(() => {
      fetchAndParseEpg(epgUrl);
    }, intervalMs);
    return () => clearInterval(id);
  }, [autoUpdateEpg, epgUrl, fetchAndParseEpg]);

  // Load M3U Playlist from URL (chunked import)
  const handleLoadPlaylistUrl = useCallback(
    async (
      url: string,
      opts?: {
        restoreChannelId?: string;
        restoreChannelNumber?: number | null;
        restoreGroup?: string;
        toastPrefix?: string;
        onProgress?: (msg: string) => void;
      }
    ) => {
      const clean = url.trim();
      if (!clean) return;

      let loadedChannels: Channel[] = [];
      let detectedEpg: string | null = null;
      let jobId: string | null = null;

      if (isCapacitorNative()) {
        opts?.onProgress?.('Fetching playlist directly…');
        const directRes = await fetch(clean);
        if (!directRes.ok) {
          throw new Error(`Unable to fetch playlist (HTTP ${directRes.status})`);
        }
        const text = await directRes.text();
        const parsed = parseM3UPlaylist(text, clean);
        loadedChannels = parsed.channels;
        detectedEpg = parsed.detectedEpgUrl;
      } else {
        opts?.onProgress?.('Connecting to playlist server…');
        const startRes = await fetch('/api/playlist/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: clean }),
        });

        const startContentType = startRes.headers.get('content-type') || '';
      if (startRes.status === 404 || !startContentType.includes('application/json')) {
        const serverRes = await fetch('/api/playlist/fetch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: clean }),
        });
        const ct = serverRes.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const data = (await serverRes.json()) as {
            ok?: boolean;
            channels?: Channel[];
            detectedEpgUrl?: string | null;
            error?: string;
          };
          if (!serverRes.ok || !data.ok) {
            throw new Error(data.error || `Playlist fetch failed (HTTP ${serverRes.status})`);
          }
          loadedChannels = data.channels || [];
          detectedEpg = data.detectedEpgUrl || null;
        } else {
          const fallbackTarget = corsSettings.enabled
            ? applyCorsProxy(clean, true, corsSettings.proxyPrefix, false)
            : `/api/proxy?url=${encodeURIComponent(clean)}`;
          const rawRes = await fetch(fallbackTarget);
          if (!rawRes.ok) {
            throw new Error(`Unable to fetch playlist (HTTP ${rawRes.status})`);
          }
          const text = await rawRes.text();
          const parsed = parseM3UPlaylist(text, clean);
          loadedChannels = parsed.channels;
          detectedEpg = parsed.detectedEpgUrl;
        }
      } else {
        try {
          const startData = (await startRes.json().catch(() => ({}))) as {
            ok?: boolean;
            jobId?: string;
            error?: string;
          };
          if (startRes.ok && startData.ok && startData.jobId) {
            jobId = startData.jobId;

            let totalChannels = 0;
            let consecutiveErrors = 0;
            const pollDeadline = Date.now() + 210000;
            while (Date.now() < pollDeadline) {
              let stRes: globalThis.Response | null = null;
              try {
                stRes = await fetch(`/api/playlist/import/${jobId}/status`);
              } catch {
                consecutiveErrors++;
                if (consecutiveErrors >= 5) break;
                await new Promise((r) => setTimeout(r, 1000));
                continue;
              }

              if (!stRes || !stRes.ok) {
                consecutiveErrors++;
                if (consecutiveErrors >= 5) break;
                await new Promise((r) => setTimeout(r, 1000));
                continue;
              }
              consecutiveErrors = 0;

              const stData = (await stRes.json().catch(() => ({}))) as {
                ok?: boolean;
                status?: 'fetching' | 'parsing' | 'ready' | 'error';
                bytesReceived?: number;
                channelsFound?: number;
                totalChannels?: number;
                detectedEpgUrl?: string | null;
                error?: string;
              };

              if (stData.status === 'error') {
                console.warn('Background import status indicated error, falling back to direct stream fetch:', stData.error);
                break;
              }

              if (stData.status === 'ready') {
                totalChannels = stData.totalChannels || 0;
                detectedEpg = stData.detectedEpgUrl || null;
                break;
              }

              const mb = ((stData.bytesReceived || 0) / (1024 * 1024)).toFixed(1);
              const countStr = (stData.channelsFound || 0).toLocaleString();
              opts?.onProgress?.(
                stData.channelsFound
                  ? `Downloading playlist… ${countStr} channels (${mb} MB)`
                  : `Downloading playlist… (${mb} MB)`
              );

              await new Promise((r) => setTimeout(r, 550));
            }

            if (totalChannels > 0) {
              const chunkLimit = 20000;
              let offset = 0;
              let hasMore = true;
              while (hasMore) {
                opts?.onProgress?.(
                  `Syncing channels (${loadedChannels.length.toLocaleString()} / ${totalChannels.toLocaleString()})…`
                );
                const chRes = await fetch(
                  `/api/playlist/import/${jobId}/chunk?offset=${offset}&limit=${chunkLimit}`
                );
                const chData = (await chRes.json().catch(() => ({}))) as {
                  ok?: boolean;
                  channels?: Channel[];
                  hasMore?: boolean;
                  error?: string;
                };
                if (!chRes.ok || !chData.ok || !chData.channels) {
                  break;
                }
                for (let i = 0; i < chData.channels.length; i++) {
                  loadedChannels.push(chData.channels[i]);
                }
                offset += chData.channels.length;
                hasMore = Boolean(chData.hasMore) && chData.channels.length > 0;
              }
            }
          }
        } catch (jobErr) {
          console.warn('Chunked background import failed, falling back to direct proxy stream:', jobErr);
        } finally {
          if (jobId) {
            fetch(`/api/playlist/import/${jobId}`, { method: 'DELETE', keepalive: true }).catch(() => {});
          }
        }

        // Automatic fallback to direct stream proxy if chunked worker didn't populate channels
        if (loadedChannels.length === 0) {
          opts?.onProgress?.('Fetching playlist directly via proxy…');
          const fallbackTarget = corsSettings.enabled
            ? applyCorsProxy(clean, true, corsSettings.proxyPrefix, false)
            : `/api/proxy?url=${encodeURIComponent(clean)}`;
          const rawRes = await fetch(fallbackTarget);
          if (!rawRes.ok) {
            throw new Error(`Playlist server returned HTTP ${rawRes.status}`);
          }
          const text = await rawRes.text();
          const parsed = parseM3UPlaylist(text, clean);
          loadedChannels = parsed.channels;
          detectedEpg = parsed.detectedEpgUrl;
        }
      }
      }

      if (loadedChannels.length === 0) {
        throw new Error('No playable streams found in playlist.');
      }

      opts?.onProgress?.(`Saving ${loadedChannels.length.toLocaleString()} channels locally…`);

      const hasHttpStreams = loadedChannels.some((c) => c.url.startsWith('http://'));
      if (
        typeof window !== 'undefined' &&
        window.location.protocol === 'https:' &&
        hasHttpStreams &&
        !corsSettings.enabled
      ) {
        setCorsSettings((prev) => ({
          ...prev,
          enabled: true,
          universalMode: true,
        }));
      }

      const targetChannel =
        (opts?.restoreChannelId
          ? loadedChannels.find((c) => c.id === opts.restoreChannelId)
          : undefined) ||
        (opts?.restoreChannelNumber !== undefined && opts.restoreChannelNumber !== null
          ? loadedChannels.find((c) => c.number === opts.restoreChannelNumber)
          : undefined) ||
        (clean === playlistUrl && activeChannel
          ? loadedChannels.find((c) => c.number === activeChannel.number)
          : undefined) ||
        loadedChannels[0];

      const nextGroup =
        opts?.restoreGroup &&
        (opts.restoreGroup === 'All Channels' ||
          loadedChannels.some((c) => c.group === opts.restoreGroup))
          ? opts.restoreGroup
          : 'All Channels';

      saveJsonStorage(STORAGE_KEYS.playlistUrl, clean);
      saveJsonStorage(STORAGE_KEYS.hasCustomPlaylist, true);
      saveJsonStorage(STORAGE_KEYS.activeChannelId, targetChannel.id);
      saveJsonStorage(STORAGE_KEYS.activeChannelNumber, targetChannel.number);
      saveJsonStorage(STORAGE_KEYS.selectedGroup, nextGroup);
      if (loadedChannels.length > 400) {
        try {
          localStorage.removeItem(STORAGE_KEYS.channels);
        } catch {
          // Ignore storage error
        }
      } else {
        saveJsonStorage(STORAGE_KEYS.channels, loadedChannels);
      }

      await Promise.all([
        saveChunkedArray('channels', loadedChannels),
        saveLargeDataset<PersistedPlaylistMeta>('playlistMeta', {
          playlistUrl: clean,
          epgUrl: detectedEpg || epgUrl,
          activeChannelId: targetChannel.id,
          activeChannelNumber: targetChannel.number,
          selectedGroup: nextGroup,
          lastEpgUpdate,
        }),
      ]);

      skipNextChannelsSaveRef.current = true;
      setHasCustomPlaylist(true);
      setPlaylistUrl(clean);
      setChannels(loadedChannels);
      setActiveChannelId(targetChannel.id);
      setSelectedGroup(nextGroup);
      showToast(`${opts?.toastPrefix || 'Loaded '}${loadedChannels.length.toLocaleString()} channels`);

      if (detectedEpg) {
        setEpgUrl(detectedEpg);
        saveJsonStorage(STORAGE_KEYS.epgUrl, detectedEpg);
        await fetchAndParseEpg(detectedEpg);
      }
    },
    [activeChannel, corsSettings, epgUrl, fetchAndParseEpg, lastEpgUpdate, playlistUrl, showToast]
  );

  useEffect(() => {
    loadPlaylistUrlRef.current = handleLoadPlaylistUrl;
  }, [handleLoadPlaylistUrl]);

  const handleUploadPlaylistFile = useCallback(
    (content: string, filename: string) => {
      const parsed = parseM3UPlaylist(content);
      if (parsed.channels.length === 0) {
        showToast(`No valid streams found in ${filename}`);
        return;
      }
      const first = parsed.channels[0];
      skipNextChannelsSaveRef.current = true;
      setHasCustomPlaylist(true);
      setPlaylistUrl('');
      setChannels(parsed.channels);
      setActiveChannelId(first.id);
      setSelectedGroup('All Channels');
      saveJsonStorage(STORAGE_KEYS.playlistUrl, '');
      saveJsonStorage(STORAGE_KEYS.hasCustomPlaylist, true);
      saveJsonStorage(STORAGE_KEYS.activeChannelId, first.id);
      saveJsonStorage(STORAGE_KEYS.activeChannelNumber, first.number);
      saveJsonStorage(STORAGE_KEYS.selectedGroup, 'All Channels');
      if (parsed.channels.length > 400) {
        try {
          localStorage.removeItem(STORAGE_KEYS.channels);
        } catch {
          // Ignore storage error
        }
      } else {
        saveJsonStorage(STORAGE_KEYS.channels, parsed.channels);
      }
      void saveChunkedArray('channels', parsed.channels);
      void saveLargeDataset<PersistedPlaylistMeta>('playlistMeta', {
        playlistUrl: '',
        epgUrl: parsed.detectedEpgUrl || '',
        activeChannelId: first.id,
        activeChannelNumber: first.number,
        selectedGroup: 'All Channels',
        lastEpgUpdate,
      });

      showToast(`Imported ${parsed.channels.length.toLocaleString()} channels from ${filename}`);

      if (parsed.detectedEpgUrl) {
        setEpgUrl(parsed.detectedEpgUrl);
        fetchAndParseEpg(parsed.detectedEpgUrl);
      }
    },
    [fetchAndParseEpg, lastEpgUpdate, showToast]
  );

  const handleResetDefaultPlaylist = useCallback(() => {
    const defaultEpg = buildDefaultEpgPrograms();
    skipNextChannelsSaveRef.current = true;
    setHasCustomPlaylist(false);
    setChannels(DEFAULT_CHANNELS);
    setActiveChannelId(DEFAULT_CHANNELS[0].id);
    setEpgPrograms(defaultEpg);
    setPlaylistUrl('');
    setEpgUrl('');
    setLastEpgUpdate(null);
    setSelectedGroup('All Channels');
    saveJsonStorage(STORAGE_KEYS.playlistUrl, '');
    saveJsonStorage(STORAGE_KEYS.hasCustomPlaylist, false);
    saveJsonStorage(STORAGE_KEYS.epgUrl, '');
    saveJsonStorage(STORAGE_KEYS.channels, DEFAULT_CHANNELS);
    saveJsonStorage(STORAGE_KEYS.activeChannelId, DEFAULT_CHANNELS[0].id);
    saveJsonStorage(STORAGE_KEYS.activeChannelNumber, DEFAULT_CHANNELS[0].number);
    saveJsonStorage(STORAGE_KEYS.selectedGroup, 'All Channels');
    saveJsonStorage(STORAGE_KEYS.lastEpgUpdate, null);
    void Promise.all([
      deleteChunkedArray('channels'),
      deleteLargeDataset('epgPrograms'),
      deleteLargeDataset('playlistMeta'),
    ]);
    showToast('Restored built-in MEULO TV channel lineup');
  }, [showToast]);

  const handleReloadSavedPlaylist = useCallback(async () => {
    const targetUrl = playlistUrl.trim();
    if (!targetUrl) {
      setActiveModal('settings-playlist');
      showToast('Enter or upload an IPTV playlist URL to reload');
      return;
    }
    if (isRestoringPlaylist) return;
    setIsRestoringPlaylist(true);
    setReloadProgressMsg('Reloading saved IPTV playlist…');
    try {
      await handleLoadPlaylistUrl(targetUrl, {
        restoreChannelId: activeChannelId,
        restoreChannelNumber: activeChannel?.number ?? null,
        restoreGroup: selectedGroup,
        toastPrefix: 'Reloaded playlist · ',
        onProgress: (msg) => setReloadProgressMsg(msg),
      });
      setStreamReloadSignal((n) => n + 1);
    } catch (err) {
      showToast(
        err instanceof Error ? `Reload failed: ${err.message}` : 'Unable to reload playlist URL'
      );
    } finally {
      setIsRestoringPlaylist(false);
      setReloadProgressMsg(null);
    }
  }, [
    playlistUrl,
    isRestoringPlaylist,
    handleLoadPlaylistUrl,
    activeChannelId,
    activeChannel?.number,
    selectedGroup,
    showToast,
  ]);

  const applySavedChannelsSnapshot = useCallback(
    (snapshot: Channel[], prompt: RestorePromptState) => {
      const activeVisible = snapshot.filter((c) => !c.deleted).sort((a, b) => a.number - b.number);
      const restoredTarget =
        activeVisible.find((c) => c.id === prompt.activeChannelId) ||
        (prompt.activeChannelNumber !== undefined && prompt.activeChannelNumber !== null
          ? activeVisible.find((c) => c.number === prompt.activeChannelNumber)
          : undefined) ||
        activeVisible[0];

      const groupExists =
        prompt.selectedGroup === 'All Channels' ||
        activeVisible.some((c) => c.group === prompt.selectedGroup);

      const hasHttpStreams = snapshot.some((c) => c.url.startsWith('http://'));
      if (typeof window !== 'undefined' && window.location.protocol === 'https:' && hasHttpStreams) {
        setCorsSettings((prev) =>
          prev.enabled ? prev : { ...prev, enabled: true, universalMode: true }
        );
      }

      if (prompt.epgUrl) {
        setEpgUrl(prompt.epgUrl);
      }
      if (prompt.lastEpgUpdate) {
        setLastEpgUpdate(prompt.lastEpgUpdate);
      }

      skipNextChannelsSaveRef.current = true;
      setHasCustomPlaylist(true);
      setChannels(snapshot);
      if (restoredTarget) {
        setActiveChannelId(restoredTarget.id);
      }
      setSelectedGroup(groupExists && prompt.selectedGroup ? prompt.selectedGroup : 'All Channels');
      if (prompt.epgSnapshot && prompt.epgSnapshot.length > 0) {
        setEpgPrograms(prompt.epgSnapshot);
      }
      setStreamReloadSignal((n) => n + 1);
      showToast(`Restored ${activeVisible.length.toLocaleString()} saved channels`);
    },
    [showToast]
  );

  const handleConfirmRestoreChannels = useCallback(async () => {
    if (!restorePrompt || restoreBusy) return;
    setRestoreErrorMsg(null);

    if (restorePrompt.channelsSnapshot && restorePrompt.channelsSnapshot.length > 0) {
      applySavedChannelsSnapshot(restorePrompt.channelsSnapshot, restorePrompt);
      setRestorePrompt(null);
      return;
    }

    if (restorePrompt.reason === 'left' && hasCustomPlaylist && visibleChannels.length > 0) {
      setStreamReloadSignal((n) => n + 1);
      setRestorePrompt(null);
      showToast(`Restored ${visibleChannels.length.toLocaleString()} channels`);
      return;
    }

    if (restorePrompt.playlistUrl) {
      setRestoreBusy(true);
      setRestoreProgressMsg('Connecting to playlist server…');
      try {
        await handleLoadPlaylistUrl(restorePrompt.playlistUrl, {
          restoreChannelId: restorePrompt.activeChannelId,
          restoreChannelNumber: restorePrompt.activeChannelNumber ?? null,
          restoreGroup: restorePrompt.selectedGroup,
          toastPrefix: 'Restored playlist · ',
          onProgress: (msg) => setRestoreProgressMsg(msg),
        });
        setStreamReloadSignal((n) => n + 1);
        setRestorePrompt(null);
      } catch (err) {
        setRestoreErrorMsg(
          err instanceof Error ? err.message : 'Unable to reload saved playlist URL.'
        );
      } finally {
        setRestoreBusy(false);
        setRestoreProgressMsg(null);
      }
      return;
    }

    setRestorePrompt(null);
  }, [
    restorePrompt,
    restoreBusy,
    applySavedChannelsSnapshot,
    hasCustomPlaylist,
    visibleChannels.length,
    handleLoadPlaylistUrl,
    showToast,
  ]);

  const handleForceReloadFromPrompt = useCallback(async () => {
    if (!restorePrompt?.playlistUrl || restoreBusy) return;
    setRestoreErrorMsg(null);
    setRestoreBusy(true);
    setRestoreProgressMsg('Reloading playlist from server…');
    try {
      await handleLoadPlaylistUrl(restorePrompt.playlistUrl, {
        restoreChannelId: restorePrompt.activeChannelId,
        restoreChannelNumber: restorePrompt.activeChannelNumber ?? null,
        restoreGroup: restorePrompt.selectedGroup,
        toastPrefix: 'Reloaded playlist · ',
        onProgress: (msg) => setRestoreProgressMsg(msg),
      });
      setStreamReloadSignal((n) => n + 1);
      setRestorePrompt(null);
    } catch (err) {
      setRestoreErrorMsg(
        err instanceof Error ? err.message : 'Unable to reload playlist from server.'
      );
    } finally {
      setRestoreBusy(false);
      setRestoreProgressMsg(null);
    }
  }, [restorePrompt, restoreBusy, handleLoadPlaylistUrl]);

  const handleDismissRestorePrompt = useCallback(() => {
    if (restoreBusy) return;
    setRestoreErrorMsg(null);
    setRestoreProgressMsg(null);
    setRestorePrompt(null);
  }, [restoreBusy]);

  // Direct Numeric Channel Tuning
  const tuneToChannelNumber = useCallback(
    (targetNumber: number) => {
      if (visibleChannels.length === 0) return;
      const exact = visibleChannels.find((c) => c.number === targetNumber);
      if (exact) {
        setActiveChannelId(exact.id);
        setSelectedGroup('All Channels');
        showToast(`Tuned to CH ${exact.number} · ${exact.name}`);
        return;
      }
      let nearest = visibleChannels[0];
      let minDiff = Math.abs(nearest.number - targetNumber);
      for (const ch of visibleChannels) {
        const diff = Math.abs(ch.number - targetNumber);
        if (diff < minDiff) {
          minDiff = diff;
          nearest = ch;
        }
      }
      setActiveChannelId(nearest.id);
      setSelectedGroup('All Channels');
      showToast(`CH ${targetNumber} not found — jumped to nearest CH ${nearest.number} · ${nearest.name}`);
    },
    [visibleChannels, showToast]
  );

  const commitTypedDigits = useCallback(
    (digitsStr: string) => {
      if (!digitsStr) return;
      const num = parseInt(digitsStr, 10);
      setTypedDigits('');
      if (digitTimerRef.current) {
        window.clearTimeout(digitTimerRef.current);
        digitTimerRef.current = null;
      }
      if (Number.isFinite(num)) {
        tuneToChannelNumber(num);
      }
    },
    [tuneToChannelNumber]
  );

  const handleDigitPress = useCallback(
    (digit: string) => {
      setTypedDigits((prev) => {
        const next = (prev + digit).slice(0, 4);
        if (digitTimerRef.current) {
          window.clearTimeout(digitTimerRef.current);
        }
        digitTimerRef.current = window.setTimeout(() => {
          commitTypedDigits(next);
        }, 1200);
        return next;
      });
    },
    [commitTypedDigits]
  );

  const handleConfirmDigits = useCallback(() => {
    if (typedDigits) {
      commitTypedDigits(typedDigits);
      return true;
    }
    return false;
  }, [typedDigits, commitTypedDigits]);

  const handleChannelStep = useCallback(
    (delta: 1 | -1) => {
      if (visibleChannels.length === 0) return;
      const idx = visibleChannels.findIndex((c) => c.id === activeChannel?.id);
      const nextIdx =
        idx < 0
          ? 0
          : (idx + delta + visibleChannels.length) % visibleChannels.length;
      const nextCh = visibleChannels[nextIdx];
      setActiveChannelId(nextCh.id);
      showToast(`CH ${nextCh.number} · ${nextCh.name}`);
    },
    [visibleChannels, activeChannel, showToast]
  );

  // Voice & Smart Home Command Parser
  const executeVoiceCommand = useCallback(
    (rawPhrase: string) => {
      const phrase = rawPhrase.trim();
      const lower = phrase.toLowerCase();
      setLastTranscript(phrase);

      if (lower.includes('channel up') || lower.includes('next channel')) {
        handleChannelStep(1);
        setLastVoiceResult('Stepped to next channel');
        return;
      }
      if (lower.includes('channel down') || lower.includes('previous channel')) {
        handleChannelStep(-1);
        setLastVoiceResult('Stepped to previous channel');
        return;
      }
      if (lower.includes('record')) {
        setRecordToggleSignal((s) => s + 1);
        setLastVoiceResult('Toggled DVR recording');
        return;
      }
      if (lower.includes('pause') || lower.includes('play') || lower.includes('resume')) {
        setPlayPauseSignal((s) => s + 1);
        setLastVoiceResult('Toggled playback');
        return;
      }

      const numMatch = /(?:channel|tune(?:\s+to)?|go\s+to|switch\s+to)?\s*(\d{1,4})\b/i.exec(lower);
      if (numMatch) {
        const num = parseInt(numMatch[1], 10);
        if (Number.isFinite(num)) {
          tuneToChannelNumber(num);
          setLastVoiceResult(`Tuned to channel ${num}`);
          return;
        }
      }

      const strippedTarget = lower
        .replace(/^(hey\s+alexa|alexa|ok\s+google|hey\s+google)[,\s]*/i, '')
        .replace(
          /^(please\s+)?(change|switch|tune|turn|go|watch|play)\s+(the\s+)?(channel\s+)?(to\s+)?/i,
          ''
        )
        .trim();

      if (strippedTarget) {
        const exact = visibleChannels.find(
          (c) => c.name.toLowerCase() === strippedTarget
        );
        const partial =
          exact ||
          visibleChannels.find((c) => c.name.toLowerCase().includes(strippedTarget)) ||
          visibleChannels.find((c) => strippedTarget.includes(c.name.toLowerCase()));

        if (partial) {
          setActiveChannelId(partial.id);
          setSelectedGroup('All Channels');
          showToast(`Voice tuned to CH ${partial.number} · ${partial.name}`);
          setLastVoiceResult(`Switched to CH ${partial.number} · ${partial.name}`);
          return;
        }
      }

      setLastVoiceResult(`No matching channel found for "${phrase}"`);
      showToast(`No matching channel for "${phrase}"`);
    },
    [visibleChannels, handleChannelStep, tuneToChannelNumber, showToast]
  );

  // Web Speech API Toggle
  const toggleVoiceListener = useCallback(() => {
    if (isListening) {
      try {
        (recognitionRef.current as { stop?: () => void } | null)?.stop?.();
      } catch {
        // Ignore
      }
      setIsListening(false);
      return;
    }

    try {
      const w = window as unknown as Record<string, unknown>;
      const SpeechCtor = (w.SpeechRecognition || w.webkitSpeechRecognition) as
        | (new () => {
            lang: string;
            interimResults: boolean;
            maxAlternatives: number;
            onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
            onerror: (() => void) | null;
            onend: (() => void) | null;
            start: () => void;
            stop: () => void;
          })
        | undefined;

      if (!SpeechCtor) {
        showToast('Web Speech API is unavailable in this browser');
        return;
      }

      const rec = new SpeechCtor();
      rec.lang = 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript || '';
        if (transcript) {
          executeVoiceCommand(transcript);
        }
      };
      rec.onerror = () => {
        setIsListening(false);
      };
      rec.onend = () => {
        setIsListening(false);
      };
      suppressLeaveUntilRef.current = Date.now() + 8000;
      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
      showToast('Unable to access microphone for voice recognition');
    }
  }, [isListening, executeVoiceCommand, showToast]);

  // URL Hash / Query Command Listener
  useEffect(() => {
    const processLocationCommands = () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const tuneParam = params.get('tune');
        const channelParam = params.get('channel');
        if (tuneParam) {
          const num = parseInt(tuneParam, 10);
          if (Number.isFinite(num)) tuneToChannelNumber(num);
        } else if (channelParam) {
          executeVoiceCommand(`Change channel to ${channelParam}`);
        }

        const hash = window.location.hash.replace(/^#/, '');
        if (hash) {
          const hashParams = new URLSearchParams(hash);
          const hashChannel = hashParams.get('channel');
          const hashTune = hashParams.get('tune');
          if (hashTune) {
            const num = parseInt(hashTune, 10);
            if (Number.isFinite(num)) tuneToChannelNumber(num);
          } else if (hashChannel) {
            executeVoiceCommand(`Change channel to ${hashChannel}`);
          }
        }
      } catch {
        // Safe URL parse guard
      }
    };

    processLocationCommands();
    window.addEventListener('hashchange', processLocationCommands);
    return () => window.removeEventListener('hashchange', processLocationCommands);
  }, [tuneToChannelNumber, executeVoiceCommand]);

  // SSE Listener for Alexa / IFTTT / Home Assistant Webhook Bridge
  useEffect(() => {
    let source: EventSource | null = null;
    try {
      source = new EventSource('/api/voice-events');
      source.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data) as {
            command?: string;
            channelName?: string;
            channelNumber?: number;
          };
          if (typeof data.channelNumber === 'number') {
            tuneToChannelNumber(data.channelNumber);
          } else if (data.channelName) {
            executeVoiceCommand(`Change channel to ${data.channelName}`);
          } else if (data.command) {
            executeVoiceCommand(data.command);
          }
        } catch {
          // Ignore malformed SSE payload
        }
      };
    } catch {
      // Ignore SSE unavailable
    }
    return () => {
      source?.close();
    };
  }, [tuneToChannelNumber, executeVoiceCommand]);

  // D-Pad & Android TV Remote Navigation Hook
  useDpadNavigation({
    enabled: true,
    onDigitPress: handleDigitPress,
    onConfirmDigits: handleConfirmDigits,
    onChannelUp: () => handleChannelStep(1),
    onChannelDown: () => handleChannelStep(-1),
    onPlayPause: () => setPlayPauseSignal((s) => s + 1),
    onOpenSettings: () =>
      setActiveModal((m) => (m === 'settings-theme' ? null : 'settings-theme')),
    onBack: () => {
      if (restorePrompt && !restoreBusy) {
        handleDismissRestorePrompt();
      } else if (activeModal) {
        setActiveModal(null);
      } else if (isFullscreen) {
        setIsFullscreen(false);
      } else if (typedDigits) {
        setTypedDigits('');
      } else if (tiviNav !== 'tv') {
        setTiviNav('tv');
      }
    },
  });

  // Active & Next EPG Program for current channel
  const activeChannelPrograms = useMemo(() => {
    if (!activeChannel) return [];
    return getChannelPrograms(activeChannel, epgPrograms, epgOffsetMinutes);
  }, [activeChannel, epgPrograms, epgOffsetMinutes]);

  const adjustedNow = Date.now() + epgOffsetMinutes * 60 * 1000;
  const currentProgram = useMemo(() => {
    return (
      activeChannelPrograms.find((p) => adjustedNow >= p.start && adjustedNow < p.end) ||
      activeChannelPrograms[0] ||
      null
    );
  }, [activeChannelPrograms, adjustedNow]);

  const nextProgram = useMemo(() => {
    if (!currentProgram) return null;
    return (
      activeChannelPrograms.find((p) => p.start >= currentProgram.end) || null
    );
  }, [activeChannelPrograms, currentProgram]);

  const handleUpdateChannel = (id: string, updates: { number: number; name: string }) => {
    setChannels((prev) =>
      prev.map((c) => (c.id === id ? { ...c, number: updates.number, name: updates.name } : c))
    );
  };

  const handleDeleteChannel = (id: string) => {
    setChannels((prev) => prev.map((c) => (c.id === id ? { ...c, deleted: true } : c)));
    showToast('Channel removed (recoverable in Channel Manager)');
  };

  const handleDeleteGroup = (group: string) => {
    setChannels((prev) =>
      prev.map((c) => (c.group === group ? { ...c, deleted: true } : c))
    );
    if (selectedGroup === group) setSelectedGroup('All Channels');
    showToast(`Deleted group "${group}"`);
  };

  const handleRestoreChannel = (id: string) => {
    setChannels((prev) => prev.map((c) => (c.id === id ? { ...c, deleted: false } : c)));
  };

  const handleRestoreAllDeleted = () => {
    setChannels((prev) => prev.map((c) => ({ ...c, deleted: false })));
    showToast('Restored all deleted channels');
  };

  const handleToggleFavorite = useCallback(
    (id: string) => {
      setChannels((prev) => {
        const target = prev.find((c) => c.id === id);
        const nextFav = !target?.favorite;
        if (target) {
          showToast(
            nextFav
              ? `Added CH ${target.number} ${target.name} to Favorites`
              : `Removed CH ${target.number} ${target.name} from Favorites`
          );
        }
        return prev.map((c) => (c.id === id ? { ...c, favorite: nextFav } : c));
      });
    },
    [showToast]
  );

  const handleApplyRepairedStream = (
    channelId: string | null,
    repairedUrl: string,
    enableProxy: boolean
  ) => {
    if (enableProxy) {
      setCorsSettings((prev) => ({ ...prev, enabled: true, universalMode: true }));
    }
    if (channelId) {
      setChannels((prev) =>
        prev.map((c) => (c.id === channelId ? { ...c, url: repairedUrl } : c))
      );
    }
    showToast('Applied repaired stream URL & Anti-Lag buffer mode');
  };

  return (
    <div
      className="tv-safe-area flex flex-col gap-0 select-none overflow-hidden h-screen w-screen"
      style={{ backgroundColor: 'var(--sw-bg)' }}
    >
      {/* TiviMate Exact Layout Container */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* ============================================================== */}
        {/* Column 1: TiviMate Collapsible Master Navigation Sidebar       */}
        {/* Houses TV, Movies, TV shows, Recordings, My list, Tools, etc.  */}
        {/* ============================================================== */}
        <aside
          className={`${
            sidebarOpen ? 'w-64' : 'w-16'
          } shrink-0 flex flex-col bg-[#0b0e14] border-r border-white/10 select-none transition-all duration-200 z-30`}
        >
          {/* Top Brand Header + Sidebar Toggle */}
          <div className="h-14 px-3.5 border-b border-white/10 flex items-center justify-between shrink-0 bg-[#080b10]">
            {sidebarOpen ? (
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-display text-xl font-extrabold tracking-tight text-[var(--sw-accent-text)] truncate">
                  MEULO TV
                </span>
                <span className="rounded bg-[var(--sw-accent)]/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-[var(--sw-accent-text)] border border-[var(--sw-accent)]/40 shrink-0">
                  PRO
                </span>
              </div>
            ) : (
              <span className="font-display text-base font-extrabold text-[var(--sw-accent-text)] mx-auto">
                MTV
              </span>
            )}
            <button
              type="button"
              data-dpad="true"
              onClick={() => setSidebarOpen((v) => !v)}
              title={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
              className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white transition-colors shrink-0"
            >
              {sidebarOpen ? (
                <PanelLeftClose className="h-4 w-4" />
              ) : (
                <PanelLeftOpen className="h-4 w-4" />
              )}
            </button>
          </div>

          {/* Quick Search in Sidebar (matches TiviMate Search row) */}
          <div className="p-2 border-b border-white/5">
            {sidebarOpen ? (
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  data-dpad="true"
                  value={sidebarSearchQ}
                  onChange={(e) => {
                    const q = e.target.value;
                    setSidebarSearchQ(q);
                    if (q) {
                      setTiviNav('tv');
                      const match = visibleChannels.find(
                        (c) =>
                          c.name.toLowerCase().includes(q.toLowerCase()) ||
                          c.group.toLowerCase().includes(q.toLowerCase())
                      );
                      if (match) setActiveChannelId(match.id);
                    }
                  }}
                  placeholder="Search channels & shows…"
                  className="h-8 w-full pl-8 pr-2.5 rounded-lg bg-[#141924] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[var(--sw-accent)]"
                />
              </div>
            ) : (
              <button
                type="button"
                data-dpad="true"
                onClick={() => setSidebarOpen(true)}
                title="Search"
                className="w-full h-8 flex items-center justify-center rounded-lg hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
              >
                <Search className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Nav List */}
          <div className="flex-1 overflow-y-auto sw-scroll p-2 space-y-1">
            {/* 1. TV Guide */}
            <button
              type="button"
              data-dpad="true"
              onClick={() => {
                setTiviNav('tv');
                if (selectedGroup === '24/7 MOVIES' || selectedGroup.toLowerCase().includes('movie')) {
                  setSelectedGroup('All Channels');
                }
                setIsFullscreen(false);
              }}
              title="TV Guide (Live Channels)"
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold transition-all ${
                tiviNav === 'tv'
                  ? 'bg-[var(--sw-accent)] text-white shadow-md shadow-[var(--sw-accent)]/20'
                  : 'text-slate-300 hover:bg-white/[0.08] hover:text-white'
              }`}
            >
              <Tv className="h-4 w-4 shrink-0" />
              {sidebarOpen && <span className="truncate">TV</span>}
            </button>

            {/* 2. Movies (On-Demand VOD) */}
            <button
              type="button"
              data-dpad="true"
              onClick={() => {
                setTiviNav('movies');
                setIsFullscreen(false);
              }}
              title="Movies (On-Demand)"
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold transition-all ${
                tiviNav === 'movies'
                  ? 'bg-[var(--sw-accent)] text-white shadow-md shadow-[var(--sw-accent)]/20'
                  : 'text-slate-300 hover:bg-white/[0.08] hover:text-white'
              }`}
            >
              <Film className="h-4 w-4 shrink-0 text-amber-400" />
              {sidebarOpen && <span className="truncate">Movies</span>}
            </button>

            {/* 3. TV Shows (On-Demand Series) */}
            <button
              type="button"
              data-dpad="true"
              onClick={() => {
                setTiviNav('series');
                setIsFullscreen(false);
              }}
              title="TV shows (On-Demand)"
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold transition-all ${
                tiviNav === 'series'
                  ? 'bg-[var(--sw-accent)] text-white shadow-md shadow-[var(--sw-accent)]/20'
                  : 'text-slate-300 hover:bg-white/[0.08] hover:text-white'
              }`}
            >
              <Tv className="h-4 w-4 shrink-0 text-emerald-400" />
              {sidebarOpen && <span className="truncate">TV shows</span>}
            </button>

            {/* 4. Recordings (DVR) */}
            <button
              type="button"
              data-dpad="true"
              onClick={() => setActiveModal('dvr')}
              title={`Recordings (${recordings.length})`}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold text-slate-300 hover:bg-white/[0.08] hover:text-white transition-colors"
            >
              <Film className="h-4 w-4 shrink-0 text-red-400" />
              {sidebarOpen && (
                <div className="flex items-center justify-between flex-1 min-w-0">
                  <span className="truncate">Recordings</span>
                  {recordings.length > 0 && (
                    <span className="font-mono text-[10px] bg-red-500/25 text-red-300 px-1.5 py-0.5 rounded-full">
                      {recordings.length}
                    </span>
                  )}
                </div>
              )}
            </button>

            {/* 5. My list (Favorites) */}
            <button
              type="button"
              data-dpad="true"
              onClick={() => {
                setSelectedGroup('Favorites');
                setTiviNav('tv');
                setIsFullscreen(false);
              }}
              title="My list (Favorites)"
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold text-slate-300 hover:bg-white/[0.08] hover:text-white transition-colors"
            >
              <Bookmark className="h-4 w-4 shrink-0 text-amber-300" />
              {sidebarOpen && <span className="truncate">My list</span>}
            </button>

            {/* 6. Settings */}
            <button
              type="button"
              data-dpad="true"
              onClick={() => setActiveModal('settings-theme')}
              title="Settings & Themes"
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold text-slate-300 hover:bg-white/[0.08] hover:text-white transition-colors"
            >
              <Settings className="h-4 w-4 shrink-0 text-slate-400" />
              {sidebarOpen && <span className="truncate">Settings</span>}
            </button>

            {/* Tools Section from Previous Top Bar */}
            <div className="pt-2 pb-1 px-1">
              <div className="h-px bg-white/10" />
              {sidebarOpen && (
                <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider pt-2.5 pb-1 px-2">
                  Tools &amp; Controls
                </div>
              )}
            </div>

            {/* Channel Manager */}
            <button
              type="button"
              data-dpad="true"
              onClick={() => setActiveModal('channels')}
              title="Channel Manager"
              className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-white/[0.08] hover:text-white transition-colors"
            >
              <SlidersHorizontal className="h-4 w-4 shrink-0 text-[var(--sw-accent-text)]" />
              {sidebarOpen && <span className="truncate">Channel Manager</span>}
            </button>

            {/* Voice Control */}
            <button
              type="button"
              data-dpad="true"
              onClick={() => setActiveModal('voice')}
              title={isListening ? 'Voice Control (Listening…)' : 'Voice Control'}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-white/[0.08] hover:text-white transition-colors"
            >
              <Mic
                className={`h-4 w-4 shrink-0 ${
                  isListening ? 'text-red-400 animate-pulse' : 'text-[var(--sw-accent-text)]'
                }`}
              />
              {sidebarOpen && (
                <div className="flex items-center justify-between flex-1 min-w-0">
                  <span className="truncate">Voice Control</span>
                  {isListening && (
                    <span className="h-2 w-2 rounded-full bg-red-500 animate-ping" />
                  )}
                </div>
              )}
            </button>

            {/* CORS Proxy */}
            <button
              type="button"
              data-dpad="true"
              onClick={() => setActiveModal('cors')}
              title={`CORS Proxy (${corsSettings.enabled ? 'ON' : 'OFF'})`}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-white/[0.08] hover:text-white transition-colors"
            >
              <Shield
                className={`h-4 w-4 shrink-0 ${
                  corsSettings.enabled ? 'text-emerald-400' : 'text-slate-500'
                }`}
              />
              {sidebarOpen && (
                <div className="flex items-center justify-between flex-1 min-w-0">
                  <span className="truncate">CORS Proxy</span>
                  <span
                    className={`font-mono text-[9px] px-1.5 py-0.5 rounded font-bold ${
                      corsSettings.enabled
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-white/10 text-slate-400'
                    }`}
                  >
                    {corsSettings.enabled ? 'ON' : 'OFF'}
                  </span>
                </div>
              )}
            </button>

            {/* Fix Codec */}
            <button
              type="button"
              data-dpad="true"
              onClick={() => setActiveModal('codec')}
              title="Fix Codec & Audio/Video Engine"
              className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-white/[0.08] hover:text-white transition-colors"
            >
              <Cpu className="h-4 w-4 shrink-0 text-indigo-400" />
              {sidebarOpen && <span className="truncate">Fix Codec</span>}
            </button>

            {/* Repair M3U8 */}
            <button
              type="button"
              data-dpad="true"
              onClick={() => setActiveModal('settings-repair')}
              title="Repair M3U8 & Buffer Doctor"
              className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-white/[0.08] hover:text-white transition-colors"
            >
              <Wrench className="h-4 w-4 shrink-0 text-amber-300" />
              {sidebarOpen && <span className="truncate">Repair M3U8</span>}
            </button>

            {/* Reload Playlist */}
            {playlistUrl && (
              <button
                type="button"
                data-dpad="true"
                disabled={isRestoringPlaylist}
                onClick={handleReloadSavedPlaylist}
                title="Reload IPTV Playlist"
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-emerald-300 hover:bg-white/[0.08] hover:text-white disabled:opacity-50 transition-colors"
              >
                <RefreshCw
                  className={`h-4 w-4 shrink-0 ${isRestoringPlaylist ? 'animate-spin' : ''}`}
                />
                {sidebarOpen && (
                  <span className="truncate">
                    {isRestoringPlaylist ? 'Reloading…' : 'Reload Playlist'}
                  </span>
                )}
              </button>
            )}
          </div>

          {/* Sidebar Footer */}
          <div className="p-3 border-t border-white/10 bg-[#080b10] flex items-center justify-between text-[11px] text-slate-400">
            {sidebarOpen ? (
              <>
                <span className="font-mono-tabular text-slate-500">
                  {new Date(clockTick + epgOffsetMinutes * 60 * 1000).toLocaleTimeString([], {
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </span>
                <span className="font-mono text-[10px] text-slate-500">
                  {visibleChannels.length.toLocaleString()} CH
                </span>
              </>
            ) : (
              <span className="mx-auto font-mono text-[10px] text-slate-500">
                {visibleChannels.length}
              </span>
            )}
          </div>
        </aside>

        {/* ============================================================== */}
        {/* Main Content Workspace (Right of Master Sidebar)               */}
        {/* ============================================================== */}
        <main className="flex-1 min-w-0 flex flex-col bg-[var(--sw-surface)] relative overflow-hidden">
          {(() => {
            // Mode A: On-Demand Movies or TV Series VOD Catalog
            if (tiviNav === 'movies' || tiviNav === 'series') {
              return (
                <VodBrowser
                  channels={visibleChannels}
                  recordings={recordings}
                  initialTab={tiviNav === 'series' ? 'series' : 'movies'}
                  onPlayChannel={(ch) => {
                    setActiveChannelId(ch.id);
                    setSelectedGroup('All Channels');
                    setTiviNav('tv');
                  }}
                  onPlayRecording={(_rec) => {
                    setActiveModal('dvr');
                  }}
                  onClose={() => {
                    setSelectedGroup('All Channels');
                    setTiviNav('tv');
                  }}
                />
              );
            }

            // Mode B: Fullscreen Video Player
            if (isFullscreen) {
              return (
                <div className="relative w-full h-full">
                  <VideoPlayer
                    channel={storageHydrated ? activeChannel : null}
                    currentProgram={currentProgram}
                    nextProgram={nextProgram}
                    epgOffsetMinutes={epgOffsetMinutes}
                    corsSettings={corsSettings}
                    antiLagMode={antiLagMode}
                    qualityTier={qualityTier}
                    codecFixMode={codecFixMode}
                    isFullscreen={true}
                    onToggleFullscreen={() => setIsFullscreen(false)}
                    onOpenQualityModal={() => setActiveModal('quality')}
                    onOpenRepairModal={() => setActiveModal('settings-repair')}
                    onOpenCodecModal={() => setActiveModal('codec')}
                    onRecordingSaved={(show) => {
                      setRecordings((prev) => [show, ...prev]);
                      showToast(`Saved DVR recording: ${show.filename}`);
                    }}
                    onStreamErrorNotice={showToast}
                    externalPlayPauseSignal={playPauseSignal}
                    externalRecordToggleSignal={recordToggleSignal}
                    externalReloadSignal={streamReloadSignal}
                  />
                </div>
              );
            }

            // Mode C: Full-Screen Stretched Guide (90% EPG + live background)
            if (guideMode === 'fullscreen-guide') {
              return (
                <div className="relative flex-1 min-h-0 flex flex-col gap-2.5 p-3">
                  <div className="absolute inset-0 z-0 opacity-40 pointer-events-none">
                    <VideoPlayer
                      channel={storageHydrated ? activeChannel : null}
                      currentProgram={currentProgram}
                      nextProgram={nextProgram}
                      epgOffsetMinutes={epgOffsetMinutes}
                      corsSettings={corsSettings}
                      antiLagMode={antiLagMode}
                      qualityTier={qualityTier}
                      codecFixMode={codecFixMode}
                      backgroundMode={true}
                      isFullscreen={false}
                      onToggleFullscreen={() => setIsFullscreen(true)}
                      onOpenQualityModal={() => setActiveModal('quality')}
                      onOpenRepairModal={() => setActiveModal('settings-repair')}
                      onOpenCodecModal={() => setActiveModal('codec')}
                      onRecordingSaved={(show) => setRecordings((prev) => [show, ...prev])}
                      onStreamErrorNotice={showToast}
                      externalPlayPauseSignal={playPauseSignal}
                      externalRecordToggleSignal={recordToggleSignal}
                      externalReloadSignal={streamReloadSignal}
                    />
                  </div>

                  {/* Guide Mode & Active Channel Header */}
                  <div className="relative z-10 flex items-center justify-between gap-4 px-4 py-2 rounded-lg bg-[var(--sw-surface)]/92 backdrop-blur-xl border border-[var(--sw-border)] shrink-0">
                    <div className="flex items-center gap-3 min-w-0">
                      {activeChannel && (
                        <div className="flex items-center gap-2 text-xs min-w-0">
                          <span className="font-mono-tabular font-bold text-[var(--sw-accent-text)] whitespace-nowrap">
                            CH {activeChannel.number}
                          </span>
                          <span aria-hidden="true" className="text-slate-500">·</span>
                          <span className="font-semibold text-white truncate">
                            {activeChannel.name}
                          </span>
                          {currentProgram && (
                            <>
                              <span aria-hidden="true" className="text-slate-500">·</span>
                              <span className="text-slate-300 truncate">
                                {currentProgram.title}
                              </span>
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    <GuideToolbarControls
                      guideMode={guideMode}
                      onChangeGuideMode={setGuideMode}
                      isListening={isListening}
                      onToggleVoice={toggleVoiceListener}
                      epgOffsetMinutes={epgOffsetMinutes}
                      onOpenPlaylistSettings={() => setActiveModal('settings-playlist')}
                    />
                  </div>

                  <div className="relative z-10 flex-1 min-h-0">
                    <StretchedEpgGuide
                      channels={visibleChannels}
                      activeChannel={activeChannel}
                      allPrograms={epgPrograms}
                      epgOffsetMinutes={epgOffsetMinutes}
                      selectedGroup={selectedGroup}
                      onSelectGroup={setSelectedGroup}
                      onSelectChannel={(ch) => setActiveChannelId(ch.id)}
                      onQuickDeleteChannel={handleDeleteChannel}
                      onToggleFavorite={handleToggleFavorite}
                    />
                  </div>
                </div>
              );
            }

            // Mode D: Mini Overlay Guide over Live Video
            if (guideMode === 'mini-overlay') {
              return (
                <div className="relative flex-1 min-h-0">
                  <VideoPlayer
                    channel={storageHydrated ? activeChannel : null}
                    currentProgram={currentProgram}
                    nextProgram={nextProgram}
                    epgOffsetMinutes={epgOffsetMinutes}
                    corsSettings={corsSettings}
                    antiLagMode={antiLagMode}
                    qualityTier={qualityTier}
                    codecFixMode={codecFixMode}
                    isFullscreen={false}
                    onToggleFullscreen={() => setIsFullscreen(true)}
                    onOpenQualityModal={() => setActiveModal('quality')}
                    onOpenRepairModal={() => setActiveModal('settings-repair')}
                    onOpenCodecModal={() => setActiveModal('codec')}
                    onRecordingSaved={(show) => {
                      setRecordings((prev) => [show, ...prev]);
                      showToast(`Saved DVR recording: ${show.filename}`);
                    }}
                    onStreamErrorNotice={showToast}
                    externalPlayPauseSignal={playPauseSignal}
                    externalRecordToggleSignal={recordToggleSignal}
                    externalReloadSignal={streamReloadSignal}
                  />

                  <div className="absolute top-3 right-3 z-20">
                    <GuideToolbarControls
                      guideMode={guideMode}
                      onChangeGuideMode={setGuideMode}
                      isListening={isListening}
                      onToggleVoice={toggleVoiceListener}
                      epgOffsetMinutes={epgOffsetMinutes}
                      onOpenPlaylistSettings={() => setActiveModal('settings-playlist')}
                    />
                  </div>

                  <div className="absolute bottom-12 left-3.5 right-3.5 z-20">
                    <StretchedEpgGuide
                      channels={visibleChannels}
                      activeChannel={activeChannel}
                      allPrograms={epgPrograms}
                      epgOffsetMinutes={epgOffsetMinutes}
                      selectedGroup={selectedGroup}
                      onSelectGroup={setSelectedGroup}
                      onSelectChannel={(ch) => setActiveChannelId(ch.id)}
                      onQuickDeleteChannel={handleDeleteChannel}
                      onToggleFavorite={handleToggleFavorite}
                      compactMiniOverlay={true}
                    />
                  </div>
                </div>
              );
            }

            // Mode E (Default): TiviMate 3-Zone Layout (Left Show Details + Right Live TV PiP Preview on top, Full-Width Groups + Stretched EPG below)
            const infoChannel = previewTarget?.channel || activeChannel;
            const infoProgram = previewTarget ? previewTarget.program : currentProgram;
            const nowWithOffset = clockTick + epgOffsetMinutes * 60 * 1000;
            const infoProgress =
              infoProgram && nowWithOffset >= infoProgram.start && nowWithOffset < infoProgram.end
                ? Math.max(
                    0,
                    Math.min(
                      100,
                      ((nowWithOffset - infoProgram.start) /
                        Math.max(1, infoProgram.end - infoProgram.start)) *
                        100
                    )
                  )
                : 0;
            const minsRemaining =
              infoProgram && nowWithOffset >= infoProgram.start && nowWithOffset < infoProgram.end
                ? Math.max(1, Math.ceil((infoProgram.end - nowWithOffset) / 60000))
                : null;

            return (
              <div className="flex-1 min-h-0 flex flex-col gap-2.5 p-3">
                {/* Top Split Row (~38% height): Program Info + Live Video PiP */}
                <div className="h-[38%] min-h-[200px] grid grid-cols-1 lg:grid-cols-12 gap-2.5 shrink-0">
                  {/* Left: TiviMate Show Info Card */}
                  <div className="lg:col-span-7 h-full rounded-lg bg-[var(--sw-surface)] border border-[var(--sw-border)] px-5 py-3.5 flex flex-col justify-between min-h-0">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-center gap-3.5 min-w-0">
                        {infoChannel && (
                          <div className="h-11 w-14 rounded bg-[#090c12] border border-white/[0.08] flex items-center justify-center p-1.5 shrink-0">
                            {infoChannel.logo ? (
                              <img
                                src={infoChannel.logo}
                                alt={infoChannel.name}
                                referrerPolicy="no-referrer"
                                className="max-h-full max-w-full object-contain"
                                onError={(e) => {
                                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                                }}
                              />
                            ) : (
                              <Tv className="h-4 w-4 text-slate-500" />
                            )}
                          </div>
                        )}
                        <div className="min-w-0">
                          {infoChannel ? (
                            <div className="flex items-center gap-2 text-xs text-slate-400">
                              <span className="font-mono-tabular font-bold text-[var(--sw-accent-text)]">
                                CH {infoChannel.number}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="text-slate-100 font-semibold truncate">
                                {infoChannel.name}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{infoChannel.group}</span>
                            </div>
                          ) : (
                            <div className="text-xs text-slate-400">MEULO TV Guide</div>
                          )}
                          <h1 className="font-display text-xl lg:text-2xl font-bold text-white mt-0.5 truncate">
                            {infoProgram
                              ? infoProgram.title
                              : infoChannel
                                ? `${infoChannel.name} Live`
                                : 'No Active Channel'}
                          </h1>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {infoChannel && (
                          <button
                            type="button"
                            data-dpad="true"
                            onClick={() => handleToggleFavorite(infoChannel.id)}
                            title={infoChannel.favorite ? 'Remove Favorite' : 'Add Favorite'}
                            className={`h-8 w-8 rounded flex items-center justify-center border transition-all ${
                              infoChannel.favorite
                                ? 'bg-amber-400/20 border-amber-400/50 text-amber-300'
                                : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                            }`}
                          >
                            <Bookmark className="h-3.5 w-3.5 fill-current" />
                          </button>
                        )}
                        <GuideToolbarControls
                          guideMode={guideMode}
                          onChangeGuideMode={setGuideMode}
                          isListening={isListening}
                          onToggleVoice={toggleVoiceListener}
                          epgOffsetMinutes={epgOffsetMinutes}
                          onOpenPlaylistSettings={() => setActiveModal('settings-playlist')}
                        />
                      </div>
                    </div>

                    {/* Show Time Range + Live Progress Bar */}
                    <div className="space-y-1.5 my-1">
                      {infoProgram && (
                        <div className="flex items-center justify-between gap-4 text-xs">
                          <div className="flex items-center gap-2 font-mono-tabular text-slate-300">
                            <span>
                              {new Date(infoProgram.start).toLocaleTimeString([], {
                                hour: 'numeric',
                                minute: '2-digit',
                              })}{' '}
                              –{' '}
                              {new Date(infoProgram.end).toLocaleTimeString([], {
                                hour: 'numeric',
                                minute: '2-digit',
                              })}
                            </span>
                            {infoProgram.category && (
                              <>
                                <span aria-hidden="true" className="text-slate-600">·</span>
                                <span className="font-sans text-slate-400">
                                  {infoProgram.category}
                                </span>
                              </>
                            )}
                          </div>
                          {minsRemaining !== null && (
                            <span className="font-mono-tabular text-[11px] text-[var(--sw-accent-text)]">
                              {minsRemaining} min left
                            </span>
                          )}
                        </div>
                      )}
                      {infoProgram && minsRemaining !== null && (
                        <div className="h-1 w-full bg-white/10 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[var(--sw-accent)]"
                            style={{ width: `${infoProgress}%` }}
                          />
                        </div>
                      )}
                      <p className="text-xs text-slate-300 leading-relaxed line-clamp-2 pt-0.5">
                        {infoProgram?.description ||
                          'Browse channels and upcoming shows below, or type any channel number (0–9) on your keyboard or Android TV remote to tune directly.'}
                      </p>
                    </div>

                    {/* Bottom Strip: Up Next + Quick Actions */}
                    <div className="flex items-center justify-between gap-4 pt-2 border-t border-[var(--sw-border)] text-xs text-slate-400">
                      <div className="truncate">
                        {nextProgram ? (
                          <>
                            <span className="text-slate-500">Up Next: </span>
                            <span className="text-slate-200 font-medium">{nextProgram.title}</span>
                            <span className="font-mono-tabular text-slate-400 ml-2">
                              {new Date(nextProgram.start).toLocaleTimeString([], {
                                hour: 'numeric',
                                minute: '2-digit',
                              })}
                            </span>
                          </>
                        ) : (
                          <span>Live Broadcast · Press 0–9 for Direct Channel Tuning</span>
                        )}
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        {playlistUrl && (
                          <button
                            type="button"
                            data-dpad="true"
                            disabled={isRestoringPlaylist}
                            onClick={handleReloadSavedPlaylist}
                            className="text-emerald-300 hover:underline disabled:opacity-50 whitespace-nowrap flex items-center gap-1"
                          >
                            <RefreshCw
                              className={`h-3 w-3 ${isRestoringPlaylist ? 'animate-spin' : ''}`}
                            />
                            <span>{isRestoringPlaylist ? 'Reloading…' : 'Reload Playlist'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          data-dpad="true"
                          onClick={() => setActiveModal('settings-playlist')}
                          className="text-[var(--sw-accent-text)] hover:underline whitespace-nowrap"
                        >
                          Change Playlist / EPG
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Right: TiviMate Live TV Preview PiP Window */}
                  <div className="lg:col-span-5 h-full rounded-lg bg-[var(--sw-surface)] border border-[var(--sw-border)] overflow-hidden relative min-h-0">
                    <VideoPlayer
                      channel={storageHydrated ? activeChannel : null}
                      currentProgram={currentProgram}
                      nextProgram={nextProgram}
                      epgOffsetMinutes={epgOffsetMinutes}
                      corsSettings={corsSettings}
                      antiLagMode={antiLagMode}
                      qualityTier={qualityTier}
                      codecFixMode={codecFixMode}
                      backgroundMode={false}
                      isFullscreen={false}
                      onToggleFullscreen={() => setIsFullscreen(true)}
                      onOpenQualityModal={() => setActiveModal('quality')}
                      onOpenRepairModal={() => setActiveModal('settings-repair')}
                      onOpenCodecModal={() => setActiveModal('codec')}
                      onRecordingSaved={(show) => {
                        setRecordings((prev) => [show, ...prev]);
                        showToast(`Saved DVR recording: ${show.filename}`);
                      }}
                      onStreamErrorNotice={showToast}
                      externalPlayPauseSignal={playPauseSignal}
                      externalRecordToggleSignal={recordToggleSignal}
                      externalReloadSignal={streamReloadSignal}
                    />
                  </div>
                </div>

                {/* Bottom: Full-Width TiviMate Groups Sidebar + Stretched EPG Guide */}
                <div
                  className="flex-1 min-h-0"
                  onMouseLeave={() => setPreviewTarget(null)}
                >
                  <StretchedEpgGuide
                    channels={visibleChannels}
                    activeChannel={activeChannel}
                    allPrograms={epgPrograms}
                    epgOffsetMinutes={epgOffsetMinutes}
                    selectedGroup={selectedGroup}
                    onSelectGroup={setSelectedGroup}
                    onSelectChannel={(ch) => setActiveChannelId(ch.id)}
                    onQuickDeleteChannel={handleDeleteChannel}
                    onToggleFavorite={handleToggleFavorite}
                    onPreviewProgram={(channel, program) => setPreviewTarget({ channel, program })}
                  />
                </div>
              </div>
            );
          })()}
        </main>
      </div>

      {/* Floating Direct Numeric Channel OSD Badge (Top-Right) */}
      {typedDigits && (
        <div className="pointer-events-none fixed top-6 right-10 z-50 rounded-2xl bg-[var(--sw-surface-elevated)]/95 backdrop-blur-xl border-2 border-[var(--sw-accent)] px-6 py-3.5 shadow-[0_12px_40px_rgba(0,0,0,0.65)]">
          <div className="text-[11px] font-medium text-slate-400">Direct Tune</div>
          <div className="font-mono-tabular text-3xl font-bold tracking-wider text-white mt-0.5">
            CH {typedDigits}
          </div>
        </div>
      )}

      {/* Restoring Saved IPTV Playlist Banner */}
      {isRestoringPlaylist && (
        <div className="pointer-events-none fixed top-6 left-1/2 -translate-x-1/2 z-50 rounded-xl bg-[var(--sw-surface-elevated)]/95 backdrop-blur-xl border border-[var(--sw-accent)] px-5 py-2.5 text-xs font-semibold text-white shadow-2xl">
          {reloadProgressMsg || 'Restoring your saved IPTV playlist…'}
        </div>
      )}

      {/* Brief Notification Toast */}
      {toastMsg && (
        <div className="pointer-events-none fixed bottom-8 right-10 z-50 rounded-xl bg-[var(--sw-surface-elevated)]/95 backdrop-blur-xl border border-[var(--sw-accent)]/60 px-4 py-2.5 text-xs font-medium text-white shadow-2xl">
          {toastMsg}
        </div>
      )}

      {/* Restore Channels Prompt Modal */}
      {restorePrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-6">
          <div
            data-dpad-modal="true"
            className="w-full max-w-lg rounded-2xl bg-[var(--sw-surface)] border border-[var(--sw-border)] shadow-2xl overflow-hidden p-6 space-y-5"
          >
            <div className="flex items-start gap-3.5">
              <div className="h-11 w-11 rounded-xl bg-[var(--sw-accent-soft)] border border-[var(--sw-accent)]/40 flex items-center justify-center shrink-0">
                <RotateCcw className="h-5 w-5 text-[var(--sw-accent-text)]" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-base font-bold text-white leading-snug">
                  You left the page or restarted your browser. Restore your channels?
                </h2>
                <p className="text-xs text-slate-300 mt-1.5 leading-relaxed break-all line-clamp-3">
                  {restorePrompt.channelCount > 0
                    ? `${restorePrompt.channelCount.toLocaleString()} saved channels ready to restore.`
                    : 'Your saved IPTV playlist is ready to reload.'}
                  {restorePrompt.playlistUrl ? ` Source: ${restorePrompt.playlistUrl}` : ''}
                </p>
              </div>
            </div>

            {restoreProgressMsg && (
              <div className="rounded-lg border border-[var(--sw-accent)] bg-[var(--sw-accent-soft)] px-4 py-2.5 text-xs text-white flex items-center gap-2">
                <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
                <span className="truncate">{restoreProgressMsg}</span>
              </div>
            )}

            {restoreErrorMsg && (
              <div className="rounded-lg border border-red-500/50 bg-red-500/15 px-4 py-2.5 text-xs text-red-200">
                {restoreErrorMsg}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                data-dpad="true"
                disabled={restoreBusy}
                onClick={handleDismissRestorePrompt}
                className="h-10 px-4 rounded-lg bg-white/10 hover:bg-white/15 disabled:opacity-50 text-xs font-medium text-slate-200 whitespace-nowrap"
              >
                {restorePrompt.reason === 'restarted' ? 'Use Built-in Channels' : 'Dismiss'}
              </button>
              {restorePrompt.playlistUrl && (
                <button
                  type="button"
                  data-dpad="true"
                  disabled={restoreBusy}
                  onClick={handleForceReloadFromPrompt}
                  className="h-10 px-4 rounded-lg bg-white/10 hover:bg-white/15 disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-2 whitespace-nowrap"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${restoreBusy ? 'animate-spin' : ''}`} />
                  <span>Reload Playlist</span>
                </button>
              )}
              <button
                type="button"
                data-dpad="true"
                disabled={restoreBusy}
                onClick={handleConfirmRestoreChannels}
                className="h-10 px-5 rounded-lg bg-[var(--sw-accent)] hover:opacity-90 disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-2 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{restoreBusy ? 'Restoring…' : 'Restore Channels'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      {(activeModal === 'settings-theme' ||
        activeModal === 'settings-playlist' ||
        activeModal === 'settings-repair') && (
        <SettingsModal
          initialTab={
            activeModal === 'settings-playlist'
              ? 'playlist'
              : activeModal === 'settings-repair'
                ? 'repair'
                : 'theme'
          }
          currentTheme={themeId}
          onSelectTheme={setThemeId}
          playlistUrl={playlistUrl}
          epgUrl={epgUrl}
          autoUpdateEpg={autoUpdateEpg}
          epgOffsetMinutes={epgOffsetMinutes}
          lastEpgUpdate={lastEpgUpdate}
          activeChannel={activeChannel}
          antiLagMode={antiLagMode}
          onToggleAntiLag={setAntiLagMode}
          onLoadPlaylistUrl={(u, onProgress) => handleLoadPlaylistUrl(u, { onProgress })}
          onUploadPlaylistFile={handleUploadPlaylistFile}
          onLoadEpgUrl={fetchAndParseEpg}
          onToggleAutoUpdateEpg={setAutoUpdateEpg}
          onChangeEpgOffset={setEpgOffsetMinutes}
          onResetDefaultPlaylist={handleResetDefaultPlaylist}
          onApplyRepairedStream={handleApplyRepairedStream}
          onBeforeFilePicker={() => {
            suppressLeaveUntilRef.current = Date.now() + 15000;
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'channels' && (
        <ChannelManagerModal
          channels={visibleChannels}
          deletedChannels={deletedChannels}
          onUpdateChannel={handleUpdateChannel}
          onDeleteChannel={handleDeleteChannel}
          onDeleteGroup={handleDeleteGroup}
          onRestoreChannel={handleRestoreChannel}
          onRestoreAllDeleted={handleRestoreAllDeleted}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'cors' && (
        <CorsProxyModal
          settings={corsSettings}
          onChange={setCorsSettings}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'quality' && (
        <QualitySelectorModal
          selectedQuality={qualityTier}
          onSelectQuality={(id) => {
            setQualityTier(id);
            showToast(`Quality set to ${id.toUpperCase()}`);
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'voice' && (
        <VoiceControlModal
          isListening={isListening}
          lastTranscript={lastTranscript}
          lastActionResult={lastVoiceResult}
          speechSupported={speechSupported}
          onToggleListen={toggleVoiceListener}
          onExecuteVoiceCommand={executeVoiceCommand}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'dvr' && (
        <DvrRecordingsModal
          recordings={recordings}
          onDeleteRecording={(id) => {
            setRecordings((prev) => {
              const target = prev.find((r) => r.id === id);
              if (target) URL.revokeObjectURL(target.blobUrl);
              return prev.filter((r) => r.id !== id);
            });
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'codec' && (
        <CodecFixModal
          channel={activeChannel}
          codecFixMode={codecFixMode}
          onSelectCodecMode={(mode) => {
            setCodecFixMode(mode);
            showToast(`Codec engine set to ${mode}`);
          }}
          onSwitchChannelUrl={(chId, nextUrl) => {
            setChannels((prev) =>
              prev.map((c) => (c.id === chId ? { ...c, url: nextUrl, format: 'auto' } : c))
            );
            showToast('Switched stream to HLS (.m3u8) variant');
          }}
          onClose={() => setActiveModal(null)}
        />
      )}
    </div>
  );
}

interface GuideToolbarControlsProps {
  guideMode: GuideViewMode;
  onChangeGuideMode: (mode: GuideViewMode) => void;
  isListening: boolean;
  onToggleVoice: () => void;
  epgOffsetMinutes: number;
  onOpenPlaylistSettings: () => void;
}

const GuideToolbarControls: React.FC<GuideToolbarControlsProps> = ({
  guideMode,
  onChangeGuideMode,
  isListening,
  onToggleVoice,
  epgOffsetMinutes,
  onOpenPlaylistSettings,
}) => {
  return (
    <div className="flex items-center gap-1.5 shrink-0">
      <div className="flex items-center gap-0.5 p-0.5 rounded bg-[#0a0e16] border border-[var(--sw-border)]">
        <button
          type="button"
          data-dpad="true"
          onClick={() => onChangeGuideMode('split')}
          title="TV Guide Split View (Info + Preview + EPG)"
          className={`flex items-center gap-1 px-2.5 py-1 rounded-sm text-xs font-medium whitespace-nowrap transition-colors ${
            guideMode === 'split'
              ? 'bg-[var(--sw-accent)] text-white'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <LayoutGrid className="h-3.5 w-3.5" />
          <span>TV Guide</span>
        </button>
        <button
          type="button"
          data-dpad="true"
          onClick={() => onChangeGuideMode('fullscreen-guide')}
          title="Full-Screen Stretched Guide"
          className={`flex items-center gap-1 px-2.5 py-1 rounded-sm text-xs font-medium whitespace-nowrap transition-colors ${
            guideMode === 'fullscreen-guide'
              ? 'bg-[var(--sw-accent)] text-white'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <Rows3 className="h-3.5 w-3.5" />
          <span>Stretched 90%</span>
        </button>
        <button
          type="button"
          data-dpad="true"
          onClick={() => onChangeGuideMode('mini-overlay')}
          title="Mini Overlay Guide over Fullscreen Video"
          className={`flex items-center gap-1 px-2.5 py-1 rounded-sm text-xs font-medium whitespace-nowrap transition-colors ${
            guideMode === 'mini-overlay'
              ? 'bg-[var(--sw-accent)] text-white'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <Tv className="h-3.5 w-3.5" />
          <span>Mini Overlay</span>
        </button>
      </div>

      <button
        type="button"
        data-dpad="true"
        onClick={onOpenPlaylistSettings}
        title="EPG Time Offset"
        className="px-2 py-1 rounded bg-[#0a0e16] hover:bg-white/10 border border-[var(--sw-border)] font-mono-tabular text-[11px] text-slate-300 whitespace-nowrap"
      >
        EPG {formatOffsetLabel(epgOffsetMinutes).split(' ')[0]}
      </button>

      <button
        type="button"
        data-dpad="true"
        onClick={onToggleVoice}
        title={isListening ? 'Stop Voice Listener' : 'Quick Voice Command'}
        className={`h-7 w-7 rounded flex items-center justify-center border transition-all ${
          isListening
            ? 'bg-red-600 border-red-400 text-white animate-pulse'
            : 'bg-[#0a0e16] hover:bg-white/10 border-[var(--sw-border)] text-slate-200'
        }`}
      >
        {isListening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
      </button>
    </div>
  );
};