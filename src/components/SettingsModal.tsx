import React, { useEffect, useState } from 'react';
import { X, Upload, RefreshCw, Wrench, CheckCircle2, Palette, Radio } from 'lucide-react';
import type { Channel, RepairDiagnostic, ThemeId } from '../types/iptv';
import { THEMES } from '../types/iptv';
import { formatOffsetLabel } from '../utils/xmltvParser';
import { runStreamRepairEngine } from '../utils/streamRepair';

interface SettingsModalProps {
  initialTab?: 'theme' | 'playlist' | 'repair';
  currentTheme: ThemeId;
  onSelectTheme: (theme: ThemeId) => void;
  playlistUrl: string;
  epgUrl: string;
  autoUpdateEpg: boolean;
  epgOffsetMinutes: number;
  lastEpgUpdate: number | null;
  activeChannel: Channel | null;
  antiLagMode: boolean;
  onToggleAntiLag: (val: boolean) => void;
  onLoadPlaylistUrl: (url: string, onProgress?: (msg: string) => void) => Promise<void>;
  onUploadPlaylistFile: (content: string, filename: string) => void;
  onLoadEpgUrl: (url: string) => Promise<void>;
  onToggleAutoUpdateEpg: (val: boolean) => void;
  onChangeEpgOffset: (minutes: number) => void;
  onResetDefaultPlaylist: () => void;
  onApplyRepairedStream: (channelId: string | null, repairedUrl: string, enableProxy: boolean) => void;
  onBeforeFilePicker?: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  initialTab = 'theme',
  currentTheme,
  onSelectTheme,
  playlistUrl,
  epgUrl,
  autoUpdateEpg,
  epgOffsetMinutes,
  lastEpgUpdate,
  activeChannel,
  antiLagMode,
  onToggleAntiLag,
  onLoadPlaylistUrl,
  onUploadPlaylistFile,
  onLoadEpgUrl,
  onToggleAutoUpdateEpg,
  onChangeEpgOffset,
  onResetDefaultPlaylist,
  onApplyRepairedStream,
  onBeforeFilePicker,
  onClose,
}) => {
  const [tab, setTab] = useState<'theme' | 'playlist' | 'repair'>(initialTab);
  const [m3uInput, setM3uInput] = useState(playlistUrl);
  const [epgInput, setEpgInput] = useState(epgUrl);
  const [busyPlaylist, setBusyPlaylist] = useState(false);
  const [busyEpg, setBusyEpg] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [repairUrlInput, setRepairUrlInput] = useState(activeChannel?.url || '');
  const [repairBusy, setRepairBusy] = useState(false);
  const [diagnostic, setDiagnostic] = useState<RepairDiagnostic | null>(null);

  useEffect(() => {
    setM3uInput(playlistUrl);
  }, [playlistUrl]);

  useEffect(() => {
    setEpgInput(epgUrl);
  }, [epgUrl]);

  useEffect(() => {
    if (activeChannel?.url) {
      setRepairUrlInput(activeChannel.url);
    }
  }, [activeChannel?.url]);

  const offsetOptions: number[] = [];
  for (let m = -720; m <= 720; m += 30) {
    offsetOptions.push(m);
  }

  const handleLoadM3u = async () => {
    if (!m3uInput.trim()) return;
    setBusyPlaylist(true);
    setStatusMessage('Connecting to playlist server…');
    try {
      await onLoadPlaylistUrl(m3uInput.trim(), (progressMsg) => {
        setStatusMessage(progressMsg);
      });
      setStatusMessage('Playlist loaded and saved automatically across page refreshes.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to load playlist URL.');
    } finally {
      setBusyPlaylist(false);
    }
  };

  const handleReloadSavedPlaylist = async () => {
    const targetUrl = (playlistUrl || m3uInput).trim();
    if (!targetUrl) return;
    setBusyPlaylist(true);
    setStatusMessage('Reloading saved playlist…');
    try {
      await onLoadPlaylistUrl(targetUrl, (progressMsg) => {
        setStatusMessage(progressMsg);
      });
      setStatusMessage('Playlist reloaded and saved.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to reload playlist.');
    } finally {
      setBusyPlaylist(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      if (text) {
        onUploadPlaylistFile(text, file.name);
        setStatusMessage(`Loaded ${file.name} and scanned for EPG headers.`);
      }
    };
    reader.readAsText(file);
  };

  const handleFetchEpg = async () => {
    if (!epgInput.trim()) return;
    setBusyEpg(true);
    setStatusMessage(null);
    try {
      await onLoadEpgUrl(epgInput.trim());
      setStatusMessage('XMLTV EPG guide refreshed.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to fetch XMLTV EPG.');
    } finally {
      setBusyEpg(false);
    }
  };

  const handleRunRepair = async () => {
    if (!repairUrlInput.trim()) return;
    setRepairBusy(true);
    try {
      const result = await runStreamRepairEngine(repairUrlInput.trim());
      setDiagnostic(result);
      onToggleAntiLag(true);
      onApplyRepairedStream(activeChannel?.id || null, result.resolvedUrl, result.proxyAutoEnabled);
    } finally {
      setRepairBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-6">
      <div
        data-dpad-modal="true"
        className="w-full max-w-4xl max-h-[86vh] flex flex-col rounded-2xl bg-[var(--sw-surface)] border border-[var(--sw-border)] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--sw-border)]">
          <div className="flex items-center gap-3">
            <h2 className="font-display text-lg font-bold text-white">MEULO TV Settings</h2>
          </div>
          <button
            type="button"
            data-dpad="true"
            onClick={onClose}
            className="h-9 w-9 rounded-lg flex items-center justify-center bg-white/5 hover:bg-white/15 text-slate-300 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sub-Navigation Tabs */}
        <div className="flex items-center gap-2 px-6 py-3 border-b border-[var(--sw-border)] bg-black/20">
          <button
            type="button"
            data-dpad="true"
            onClick={() => setTab('theme')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'theme'
                ? 'bg-[var(--sw-accent)] text-white'
                : 'text-slate-300 hover:bg-white/5'
            }`}
          >
            <Palette className="h-3.5 w-3.5" />
            <span>Themes &amp; Display</span>
          </button>
          <button
            type="button"
            data-dpad="true"
            onClick={() => setTab('playlist')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'playlist'
                ? 'bg-[var(--sw-accent)] text-white'
                : 'text-slate-300 hover:bg-white/5'
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            <span>Playlist, EPG &amp; Time Offset</span>
          </button>
          <button
            type="button"
            data-dpad="true"
            onClick={() => setTab('repair')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'repair'
                ? 'bg-[var(--sw-accent)] text-white'
                : 'text-slate-300 hover:bg-white/5'
            }`}
          >
            <Wrench className="h-3.5 w-3.5" />
            <span>Broken M3U8 Fixer &amp; Anti-Lag</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto sw-scroll p-6 space-y-6">
          {tab === 'theme' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-white">Dynamic Theme Color Switcher</h3>
                <p className="text-xs text-slate-400 mt-1">
                  Instantly switch the StreamWave interface palette across the player, stretched EPG guide, and D-Pad focus accents.
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {Object.values(THEMES).map((theme) => {
                  const active = currentTheme === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      data-dpad="true"
                      onClick={() => onSelectTheme(theme.id)}
                      className={`flex items-center gap-3 p-3.5 rounded-xl border text-left transition-all ${
                        active
                          ? 'bg-[var(--sw-accent-soft)] border-[var(--sw-accent)] text-white'
                          : 'bg-black/25 border-[var(--sw-border)] text-slate-300 hover:border-slate-500/60'
                      }`}
                    >
                      <span
                        className="h-6 w-6 rounded-md shrink-0 border border-white/20"
                        style={{ backgroundColor: theme.swatch }}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{theme.name}</div>
                        <div className="text-[11px] text-slate-400">
                          {active ? 'Active' : 'Select'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'playlist' && (
            <div className="space-y-6">
              {statusMessage && (
                <div className="rounded-lg border border-[var(--sw-accent)] bg-[var(--sw-accent-soft)] px-4 py-2.5 text-xs text-white">
                  {statusMessage}
                </div>
              )}

              {/* M3U Playlist Loader */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white">M3U / M3U8 Playlist Source</h3>
                  {playlistUrl && (
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Saved · Persists across refresh
                    </span>
                  )}
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="url"
                    data-dpad="true"
                    value={m3uInput}
                    onChange={(e) => setM3uInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && m3uInput.trim() && !busyPlaylist) {
                        e.preventDefault();
                        void handleLoadM3u();
                      }
                    }}
                    placeholder="https://example.com/playlist.m3u8"
                    className="flex-1 h-10 px-3.5 rounded-lg bg-black/35 border border-[var(--sw-border)] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[var(--sw-accent)]"
                  />
                  <button
                    type="button"
                    data-dpad="true"
                    disabled={busyPlaylist || !m3uInput.trim()}
                    onClick={handleLoadM3u}
                    className="h-10 px-4 rounded-lg bg-[var(--sw-accent)] hover:opacity-90 disabled:opacity-50 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                  >
                    {busyPlaylist ? 'Loading…' : 'Load Playlist URL'}
                  </button>
                  {playlistUrl && (
                    <button
                      type="button"
                      data-dpad="true"
                      disabled={busyPlaylist}
                      onClick={handleReloadSavedPlaylist}
                      className="h-10 px-4 rounded-lg bg-white/10 hover:bg-white/15 disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${busyPlaylist ? 'animate-spin' : ''}`} />
                      <span>Reload Playlist</span>
                    </button>
                  )}
                  <label
                    data-dpad="true"
                    tabIndex={0}
                    onClick={() => onBeforeFilePicker?.()}
                    className="h-10 px-4 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload .m3u</span>
                    <input
                      type="file"
                      accept=".m3u,.m3u8,.txt"
                      onClick={() => onBeforeFilePicker?.()}
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </label>
                </div>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Automatically scans #EXTM3U for url-tvg / x-tvg-url &amp; saves locally across refreshes.</span>
                  <button
                    type="button"
                    data-dpad="true"
                    onClick={onResetDefaultPlaylist}
                    className="text-[var(--sw-accent-text)] hover:underline whitespace-nowrap ml-3"
                  >
                    Restore Built-in Channels
                  </button>
                </div>
              </div>

              <div className="h-px bg-[var(--sw-border)]" />

              {/* XMLTV EPG & Auto-Update */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white">XMLTV EPG Guide &amp; Auto-Update</h3>
                  {lastEpgUpdate && (
                    <span className="font-mono-tabular text-xs text-slate-400">
                      Last synced {new Date(lastEpgUpdate).toLocaleTimeString()}
                    </span>
                  )}
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="url"
                    data-dpad="true"
                    value={epgInput}
                    onChange={(e) => setEpgInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && epgInput.trim() && !busyEpg) {
                        e.preventDefault();
                        void handleFetchEpg();
                      }
                    }}
                    placeholder="Auto-detected from playlist or enter XMLTV URL…"
                    className="flex-1 h-10 px-3.5 rounded-lg bg-black/35 border border-[var(--sw-border)] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[var(--sw-accent)]"
                  />
                  <button
                    type="button"
                    data-dpad="true"
                    disabled={busyEpg}
                    onClick={handleFetchEpg}
                    className="h-10 px-4 rounded-lg bg-white/10 hover:bg-white/15 disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-2 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${busyEpg ? 'animate-spin' : ''}`} />
                    <span>Refresh Guide</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <button
                    type="button"
                    data-dpad="true"
                    onClick={() => onToggleAutoUpdateEpg(!autoUpdateEpg)}
                    className="flex items-center justify-between p-3.5 rounded-xl bg-black/25 border border-[var(--sw-border)] text-left"
                  >
                    <div>
                      <div className="text-xs font-semibold text-white">Auto-Update EPG</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Refreshes XMLTV guide data every 60 minutes
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded text-xs font-semibold ${
                        autoUpdateEpg
                          ? 'bg-[var(--sw-accent)] text-white'
                          : 'bg-white/10 text-slate-400'
                      }`}
                    >
                      {autoUpdateEpg ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  {/* EPG Time Offset Fixer */}
                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-black/25 border border-[var(--sw-border)] gap-3">
                    <div>
                      <div className="text-xs font-semibold text-white">EPG Time Offset Fixer</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Shift guide (-12h to +12h in 30m steps)
                      </div>
                    </div>
                    <select
                      data-dpad="true"
                      value={epgOffsetMinutes}
                      onChange={(e) => onChangeEpgOffset(Number(e.target.value))}
                      className="h-9 px-2.5 rounded-lg bg-[var(--sw-surface-elevated)] border border-[var(--sw-border)] text-xs font-mono-tabular text-white focus:outline-none focus:border-[var(--sw-accent)]"
                    >
                      {offsetOptions.map((mins) => (
                        <option key={mins} value={mins}>
                          {formatOffsetLabel(mins)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'repair' && (
            <div className="space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Broken M3U8 Fixer &amp; Anti-Lag Stream Repair Engine
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Cleans malformed slashes, strips expired auth tokens, resolves redirects and http/https fallbacks, enables 60s–120s Anti-Lag buffering, and toggles Universal CORS Proxy automatically if blocked.
                </p>
              </div>

              <div className="space-y-2.5">
                <label className="text-xs font-medium text-slate-300 block">
                  Stream URL to Repair {activeChannel ? `(CH ${activeChannel.number} · ${activeChannel.name})` : ''}
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="url"
                    data-dpad="true"
                    value={repairUrlInput}
                    onChange={(e) => setRepairUrlInput(e.target.value)}
                    placeholder="Paste broken .m3u8, .mpd, or .ts stream URL…"
                    className="flex-1 h-10 px-3.5 rounded-lg bg-black/35 border border-[var(--sw-border)] text-xs font-mono-tabular text-white placeholder:text-slate-500 focus:outline-none focus:border-[var(--sw-accent)]"
                  />
                  <button
                    type="button"
                    data-dpad="true"
                    disabled={repairBusy}
                    onClick={handleRunRepair}
                    className="h-10 px-5 rounded-lg bg-[var(--sw-accent)] hover:opacity-90 disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-2 whitespace-nowrap shrink-0"
                  >
                    <Wrench className="h-3.5 w-3.5" />
                    <span>{repairBusy ? 'Repairing…' : 'Fix / Repair M3U8 Stream'}</span>
                  </button>
                </div>
              </div>

              <button
                type="button"
                data-dpad="true"
                onClick={() => onToggleAntiLag(!antiLagMode)}
                className="w-full flex items-center justify-between p-4 rounded-xl bg-black/25 border border-[var(--sw-border)] text-left"
              >
                <div>
                  <div className="text-xs font-semibold text-white">
                    Anti-Lag High-Buffer / Low-Stall Mode
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Sets maxBufferLength: 60s, maxMaxBufferLength: 120s, drift recovery, and aggressive segment retries.
                  </div>
                </div>
                <span
                  className={`px-3 py-1 rounded text-xs font-semibold ${
                    antiLagMode
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white/10 text-slate-400'
                  }`}
                >
                  {antiLagMode ? 'ENABLED' : 'OFF'}
                </span>
              </button>

              {diagnostic && (
                <div className="rounded-xl bg-black/35 border border-[var(--sw-border)] p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Repair Diagnostics Completed · Format: {diagnostic.format.toUpperCase()}</span>
                  </div>
                  <div className="text-xs text-slate-300 font-mono-tabular break-all">
                    Resolved URL: {diagnostic.resolvedUrl}
                  </div>
                  <ul className="space-y-1 text-xs text-slate-400 list-disc list-inside">
                    {diagnostic.steps.map((step, idx) => (
                      <li key={idx}>{step}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
