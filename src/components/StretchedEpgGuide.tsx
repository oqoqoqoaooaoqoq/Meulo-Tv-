import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Tv,
  Trash2,
  Search,
  Star,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import type { Channel, EpgProgram } from '../types/iptv';

interface StretchedEpgGuideProps {
  channels: Channel[];
  activeChannel: Channel | null;
  allPrograms: EpgProgram[];
  epgOffsetMinutes: number;
  selectedGroup: string;
  onSelectGroup: (group: string) => void;
  onSelectChannel: (channel: Channel) => void;
  onQuickDeleteChannel: (channelId: string) => void;
  onToggleFavorite: (channelId: string) => void;
  onPreviewProgram?: (channel: Channel, program: EpgProgram | null) => void;
  compactMiniOverlay?: boolean;
}

const PIXELS_PER_MINUTE = 6.5;
const TOTAL_HOURS = 8;
const ROW_HEIGHT = 56;
const OVERSCAN_ROWS = 6;
const CHANNEL_COL_WIDTH = 256;

function formatClock(epochMs: number): string {
  const d = new Date(epochMs);
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function formatDayLabel(epochMs: number): string {
  const d = new Date(epochMs);
  return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

export const StretchedEpgGuide: React.FC<StretchedEpgGuideProps> = ({
  channels,
  activeChannel,
  allPrograms,
  epgOffsetMinutes,
  selectedGroup,
  onSelectGroup,
  onSelectChannel,
  onQuickDeleteChannel,
  onToggleFavorite,
  onPreviewProgram,
  compactMiniOverlay = false,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [searchQuery, setSearchQuery] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(480);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    setViewportHeight(el.clientHeight || 480);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.height > 0) {
          setViewportHeight(entry.contentRect.height);
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [compactMiniOverlay]);

  const groupEntries = useMemo(() => {
    const counts = new Map<string, number>();
    let favoritesCount = 0;
    for (let i = 0; i < channels.length; i++) {
      const ch = channels[i];
      if (ch.favorite) favoritesCount++;
      const g = ch.group || 'General';
      counts.set(g, (counts.get(g) || 0) + 1);
    }
    const list: { name: string; count: number }[] = [
      { name: 'All Channels', count: channels.length },
      { name: 'Favorites', count: favoritesCount },
    ];
    for (const [name, count] of counts.entries()) {
      list.push({ name, count });
    }
    return list;
  }, [channels]);

  const filteredChannels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return channels.filter((c) => {
      const groupOk =
        selectedGroup === 'All Channels'
          ? true
          : selectedGroup === 'Favorites'
            ? Boolean(c.favorite)
            : c.group === selectedGroup;
      if (!groupOk) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        String(c.number).includes(q) ||
        c.group.toLowerCase().includes(q)
      );
    });
  }, [channels, selectedGroup, searchQuery]);

  // O(1) EPG index by lowercase channel key
  const indexedPrograms = useMemo(() => {
    const offsetMs = epgOffsetMinutes * 60 * 1000;
    const map = new Map<string, EpgProgram[]>();
    for (let i = 0; i < allPrograms.length; i++) {
      const p = allPrograms[i];
      const key = p.channelId.toLowerCase();
      let list = map.get(key);
      if (!list) {
        list = [];
        map.set(key, list);
      }
      list.push({
        ...p,
        start: p.start + offsetMs,
        end: p.end + offsetMs,
      });
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.start - b.start);
    }
    return map;
  }, [allPrograms, epgOffsetMinutes]);

  const lookupChannelPrograms = (ch: Channel): EpgProgram[] => {
    if (ch.tvgId) {
      const hit = indexedPrograms.get(ch.tvgId.toLowerCase());
      if (hit) return hit;
    }
    if (ch.tvgName) {
      const hit = indexedPrograms.get(ch.tvgName.toLowerCase());
      if (hit) return hit;
    }
    return indexedPrograms.get(ch.name.toLowerCase()) || [];
  };

  const windowStart = useMemo(() => {
    const halfHour = 30 * 60 * 1000;
    const adjustedNow = nowMs + epgOffsetMinutes * 60 * 1000;
    const boundary = Math.floor(adjustedNow / halfHour) * halfHour;
    return boundary - 60 * 60 * 1000;
  }, [nowMs, epgOffsetMinutes]);

  const windowEnd = windowStart + TOTAL_HOURS * 60 * 60 * 1000;
  const totalTimelineWidth = TOTAL_HOURS * 60 * PIXELS_PER_MINUTE;

  const adjustedNow = nowMs + epgOffsetMinutes * 60 * 1000;
  const currentTimeLeftPx = Math.max(
    0,
    Math.min(
      totalTimelineWidth,
      ((adjustedNow - windowStart) / (60 * 1000)) * PIXELS_PER_MINUTE
    )
  );

  const timeTicks = useMemo(() => {
    const ticks: number[] = [];
    const step = 30 * 60 * 1000;
    for (let t = windowStart; t < windowEnd; t += step) {
      ticks.push(t);
    }
    return ticks;
  }, [windowStart, windowEnd]);

  useEffect(() => {
    if (!activeChannel || compactMiniOverlay) return;
    const el = scrollContainerRef.current;
    if (!el) return;
    const idx = filteredChannels.findIndex((c) => c.id === activeChannel.id);
    if (idx < 0) return;
    const targetTop = Math.max(0, idx * ROW_HEIGHT - (el.clientHeight - 38) / 2);
    el.scrollTo({ top: targetTop, behavior: 'smooth' });
  }, [activeChannel?.id, compactMiniOverlay]);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollLeft = Math.max(0, currentTimeLeftPx - 120);
    }
  }, []);

  if (compactMiniOverlay) {
    const activeIdx = activeChannel
      ? filteredChannels.findIndex((c) => c.id === activeChannel.id)
      : 0;
    const startIdx = Math.max(0, activeIdx - 20);
    const slice = filteredChannels.slice(startIdx, startIdx + 60);

    return (
      <div className="w-full rounded-lg bg-[#0d1119]/92 backdrop-blur-xl border border-white/10 p-3 shadow-2xl">
        <div className="flex items-center justify-between gap-4 mb-2 px-1">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <span className="font-semibold text-white">{selectedGroup}</span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span className="font-mono-tabular text-slate-400">
              {filteredChannels.length.toLocaleString()} channels
            </span>
          </div>
          <span className="font-mono-tabular text-xs font-medium text-[var(--sw-accent-text)]">
            {formatClock(adjustedNow)}
          </span>
        </div>
        <div className="flex items-stretch gap-2 overflow-x-auto sw-scroll pb-1">
          {slice.map((ch) => {
            const isActive = activeChannel?.id === ch.id;
            const progs = lookupChannelPrograms(ch);
            const liveProg =
              progs.find((p) => adjustedNow >= p.start && adjustedNow < p.end) || progs[0];
            const progressPct = liveProg
              ? Math.max(
                  0,
                  Math.min(
                    100,
                    ((adjustedNow - liveProg.start) / Math.max(1, liveProg.end - liveProg.start)) *
                      100
                  )
                )
              : 0;
            return (
              <button
                key={ch.id}
                type="button"
                data-dpad="true"
                onClick={() => onSelectChannel(ch)}
                className={`relative flex flex-col justify-between text-left min-w-[240px] max-w-[260px] rounded-md px-3 py-2.5 border transition-colors shrink-0 overflow-hidden ${
                  isActive
                    ? 'bg-[var(--sw-accent-soft)] border-[var(--sw-accent)] text-white'
                    : 'bg-[#141a26]/90 border-white/[0.08] text-slate-200 hover:bg-[#1b2333]'
                }`}
              >
                <div className="flex items-center gap-2.5 text-xs">
                  <span className="font-mono-tabular font-bold text-[var(--sw-accent-text)] shrink-0">
                    {ch.number}
                  </span>
                  {ch.logo ? (
                    <img
                      src={ch.logo}
                      alt={ch.name}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="h-5 w-6 rounded-sm object-contain bg-black/50 p-0.5 shrink-0"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                    />
                  ) : null}
                  <span className="font-semibold text-white truncate">{ch.name}</span>
                </div>
                <div className="mt-1.5 text-xs text-slate-300 truncate">
                  {liveProg ? liveProg.title : 'Live Broadcast'}
                </div>
                {liveProg && (
                  <div className="mt-2 h-0.5 w-full bg-white/10 overflow-hidden rounded-full">
                    <div
                      className="h-full bg-[var(--sw-accent)]"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const totalHeight = filteredChannels.length * ROW_HEIGHT;
  const startRow = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN_ROWS);
  const visibleRowCount = Math.ceil(viewportHeight / ROW_HEIGHT) + OVERSCAN_ROWS * 2;
  const endRow = Math.min(filteredChannels.length, startRow + visibleRowCount);
  const visibleSlice = filteredChannels.slice(startRow, endRow);
  const offsetY = startRow * ROW_HEIGHT;

  return (
    <div className="flex w-full h-full rounded-lg bg-[var(--sw-surface)] border border-[var(--sw-border)] overflow-hidden">
      {/* TiviMate Left Vertical Channel Groups Drawer */}
      {sidebarOpen && (
        <aside className="w-52 lg:w-56 shrink-0 flex flex-col bg-[#0d111a] border-r border-[var(--sw-border)]">
          <div className="p-2.5 border-b border-[var(--sw-border)] space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-semibold text-slate-300">Groups</span>
              <span className="font-mono-tabular text-[11px] text-slate-400">
                {groupEntries.length - 1}
              </span>
            </div>
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                data-dpad="true"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (scrollContainerRef.current) {
                    scrollContainerRef.current.scrollTop = 0;
                  }
                }}
                placeholder="Search # or name…"
                className="h-8 w-full pl-8 pr-2.5 rounded bg-[#141a26] border border-white/[0.08] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[var(--sw-accent)]"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto sw-scroll p-1.5 space-y-0.5">
            {groupEntries.slice(0, 180).map((grp) => {
              const active = selectedGroup === grp.name;
              return (
                <button
                  key={grp.name}
                  type="button"
                  data-dpad="true"
                  onClick={() => {
                    onSelectGroup(grp.name);
                    if (scrollContainerRef.current) {
                      scrollContainerRef.current.scrollTop = 0;
                    }
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded text-left text-xs transition-colors ${
                    active
                      ? 'bg-[var(--sw-accent)] text-white font-semibold'
                      : 'text-slate-300 hover:bg-white/[0.06] hover:text-white font-medium'
                  }`}
                >
                  <span className="flex items-center gap-1.5 min-w-0 truncate">
                    {grp.name === 'Favorites' && (
                      <Star
                        className={`h-3 w-3 shrink-0 ${
                          active ? 'text-white fill-white' : 'text-amber-400 fill-amber-400'
                        }`}
                      />
                    )}
                    <span className="truncate">{grp.name}</span>
                  </span>
                  <span
                    className={`font-mono-tabular text-[11px] shrink-0 ${
                      active ? 'text-white/90' : 'text-slate-500'
                    }`}
                  >
                    {grp.count.toLocaleString()}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>
      )}

      {/* Right Full-Width Stretched TV Guide Grid */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Subheader Bar when Sidebar is collapsed or for quick search */}
        {!sidebarOpen && (
          <div className="flex items-center justify-between gap-3 px-3 py-1.5 border-b border-[var(--sw-border)] bg-[#0d111a] shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-semibold text-white truncate">{selectedGroup}</span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span className="font-mono-tabular text-xs text-slate-400">
                {filteredChannels.length.toLocaleString()} ch
              </span>
            </div>
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                data-dpad="true"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (scrollContainerRef.current) {
                    scrollContainerRef.current.scrollTop = 0;
                  }
                }}
                placeholder="Search # or name…"
                className="h-7 w-48 pl-8 pr-2.5 rounded bg-[#141a26] border border-white/[0.08] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[var(--sw-accent)]"
              />
            </div>
          </div>
        )}

        <div
          ref={scrollContainerRef}
          onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
          className="relative flex-1 w-full overflow-auto sw-scroll bg-[#0c1018]"
        >
          <div
            style={{ minWidth: `${CHANNEL_COL_WIDTH + totalTimelineWidth}px` }}
            className="relative w-full"
          >
            {/* Sticky Time Ruler Header */}
            <div className="sticky top-0 z-20 flex bg-[#101520] border-b border-white/10">
              <div
                style={{ width: `${CHANNEL_COL_WIDTH}px` }}
                className="sticky left-0 z-30 shrink-0 px-2.5 h-9 bg-[#101520] border-r border-white/10 flex items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <button
                    type="button"
                    data-dpad="true"
                    onClick={() => setSidebarOpen((v) => !v)}
                    title={sidebarOpen ? 'Hide Groups Sidebar' : 'Show Groups Sidebar'}
                    className="p-1 rounded hover:bg-white/10 text-slate-300 hover:text-white transition-colors shrink-0"
                  >
                    {sidebarOpen ? (
                      <PanelLeftClose className="h-3.5 w-3.5" />
                    ) : (
                      <PanelLeftOpen className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <span className="font-medium text-slate-200 truncate">
                    {formatDayLabel(adjustedNow)}
                  </span>
                </div>
                <span className="font-mono-tabular font-semibold text-[var(--sw-accent-text)] shrink-0">
                  {formatClock(adjustedNow)}
                </span>
              </div>

              <div className="relative flex-1 h-9" style={{ width: `${totalTimelineWidth}px` }}>
                {timeTicks.map((tick) => {
                  const leftPx = ((tick - windowStart) / (60 * 1000)) * PIXELS_PER_MINUTE;
                  return (
                    <div
                      key={tick}
                      style={{ left: `${leftPx}px`, width: `${30 * PIXELS_PER_MINUTE}px` }}
                      className="absolute top-0 bottom-0 border-l border-white/[0.08] px-2.5 flex items-center text-xs font-mono-tabular text-slate-300"
                    >
                      {formatClock(tick)}
                    </div>
                  );
                })}

                {/* TiviMate Current Time Top Marker */}
                <div
                  style={{ left: `${currentTimeLeftPx}px` }}
                  className="pointer-events-none absolute bottom-0 top-0 -translate-x-1/2 flex flex-col items-center justify-end"
                >
                  <div className="w-2.5 h-1.5 rounded-t-sm bg-[var(--sw-accent)]" />
                </div>
              </div>
            </div>

            {/* Virtualized Channel Rows */}
            {filteredChannels.length === 0 ? (
              <div className="py-16 px-6 text-center space-y-3">
                <p className="text-sm text-slate-300">
                  {selectedGroup === 'Favorites'
                    ? 'No favorite channels yet. Click the star icon on any channel to pin it here.'
                    : `No channels currently found in group "${selectedGroup}".`}
                </p>
                <button
                  type="button"
                  data-dpad="true"
                  onClick={() => {
                    onSelectGroup('All Channels');
                    setSearchQuery('');
                  }}
                  className="px-5 py-2.5 rounded-lg bg-[var(--sw-accent)] text-white text-xs font-bold hover:opacity-90 shadow-lg transition-opacity"
                >
                  Show All United States &amp; International Channels ({channels.length.toLocaleString()})
                </button>
              </div>
            ) : (
              <div className="relative" style={{ height: `${totalHeight}px` }}>
                {/* Vertical Current Time Progress Line */}
                <div
                  style={{ left: `${CHANNEL_COL_WIDTH + currentTimeLeftPx}px` }}
                  className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] bg-[var(--sw-accent)] z-10 shadow-[0_0_8px_var(--sw-accent-glow)]"
                />

                <div
                  style={{ transform: `translateY(${offsetY}px)` }}
                  className="divide-y divide-white/[0.06]"
                >
                  {visibleSlice.map((channel) => {
                    const isActive = activeChannel?.id === channel.id;
                    const progs = lookupChannelPrograms(channel).filter(
                      (p) => p.end > windowStart && p.start < windowEnd
                    );

                    const displayBlocks: EpgProgram[] =
                      progs.length > 0
                        ? progs
                        : [
                            {
                              id: `fallback-${channel.id}`,
                              channelId: channel.tvgId || channel.id,
                              title: `${channel.name}`,
                              description: `Live broadcast in ${channel.group}`,
                              category: channel.group,
                              start: windowStart,
                              end: windowEnd,
                            },
                          ];

                    return (
                      <div
                        key={channel.id}
                        style={{ height: `${ROW_HEIGHT}px` }}
                        className={`group flex items-stretch transition-colors ${
                          isActive ? 'bg-[var(--sw-accent-soft)]/35' : 'hover:bg-white/[0.025]'
                        }`}
                      >
                        {/* Sticky TiviMate Channel Column */}
                        <div
                          style={{ width: `${CHANNEL_COL_WIDTH}px` }}
                          className={`sticky left-0 z-10 shrink-0 px-2.5 flex items-center justify-between gap-1.5 border-r border-white/10 ${
                            isActive ? 'bg-[#192336]' : 'bg-[#111622]'
                          }`}
                        >
                          <button
                            type="button"
                            data-dpad="true"
                            onClick={() => onSelectChannel(channel)}
                            onMouseEnter={() => {
                              const live =
                                displayBlocks.find(
                                  (p) => adjustedNow >= p.start && adjustedNow < p.end
                                ) || displayBlocks[0] || null;
                              onPreviewProgram?.(channel, live);
                            }}
                            onFocus={() => {
                              const live =
                                displayBlocks.find(
                                  (p) => adjustedNow >= p.start && adjustedNow < p.end
                                ) || displayBlocks[0] || null;
                              onPreviewProgram?.(channel, live);
                            }}
                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left py-1 rounded focus:outline-none"
                          >
                            <span
                              className={`font-mono-tabular text-xs font-bold w-10 text-right shrink-0 ${
                                isActive ? 'text-[var(--sw-accent-text)]' : 'text-slate-400'
                              }`}
                            >
                              {channel.number}
                            </span>

                            <div className="h-8 w-10 rounded bg-[#090c12] border border-white/[0.08] flex items-center justify-center p-1 shrink-0 overflow-hidden">
                              {channel.logo ? (
                                <img
                                  src={channel.logo}
                                  alt={channel.name}
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  className="max-h-full max-w-full object-contain"
                                  onError={(e) => {
                                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                                  }}
                                />
                              ) : (
                                <Tv className="h-3.5 w-3.5 text-slate-500" />
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div
                                className={`text-[13px] truncate ${
                                  isActive ? 'font-bold text-white' : 'font-semibold text-slate-100'
                                }`}
                              >
                                {channel.name}
                              </div>
                            </div>
                          </button>

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              data-dpad="true"
                              onClick={() => onToggleFavorite(channel.id)}
                              title={channel.favorite ? 'Remove from Favorites' : 'Add to Favorites'}
                              className={`p-1 rounded transition-colors ${
                                channel.favorite
                                  ? 'text-amber-400 hover:bg-amber-400/10'
                                  : 'text-slate-600 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-amber-300'
                              }`}
                            >
                              <Star
                                className={`h-3.5 w-3.5 ${channel.favorite ? 'fill-amber-400' : ''}`}
                              />
                            </button>
                            <button
                              type="button"
                              data-dpad="true"
                              onClick={() => onQuickDeleteChannel(channel.id)}
                              title={`Remove CH ${channel.number} ${channel.name}`}
                              className="p-1 rounded text-slate-600 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Stretched TiviMate Program Cells */}
                        <div
                          className="relative flex-1"
                          style={{ width: `${totalTimelineWidth}px` }}
                        >
                          {displayBlocks.map((prog) => {
                            const clampedStart = Math.max(windowStart, prog.start);
                            const clampedEnd = Math.min(windowEnd, prog.end);
                            const leftPx =
                              ((clampedStart - windowStart) / (60 * 1000)) * PIXELS_PER_MINUTE;
                            const widthPx = Math.max(
                              64,
                              ((clampedEnd - clampedStart) / (60 * 1000)) * PIXELS_PER_MINUTE - 2
                            );
                            const isLiveNow =
                              adjustedNow >= prog.start && adjustedNow < prog.end;
                            const progressPct = isLiveNow
                              ? Math.max(
                                  0,
                                  Math.min(
                                    100,
                                    ((adjustedNow - prog.start) /
                                      Math.max(1, prog.end - prog.start)) *
                                      100
                                  )
                                )
                              : 0;

                            return (
                              <button
                                key={prog.id}
                                type="button"
                                data-dpad="true"
                                onClick={() => onSelectChannel(channel)}
                                onMouseEnter={() => onPreviewProgram?.(channel, prog)}
                                onFocus={() => onPreviewProgram?.(channel, prog)}
                                style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                                className={`absolute top-[3px] bottom-[3px] rounded-[4px] px-3 text-left flex flex-col justify-center overflow-hidden border transition-colors ${
                                  isActive && isLiveNow
                                    ? 'bg-[var(--sw-accent-soft)] border-[var(--sw-accent)] text-white'
                                    : isLiveNow
                                      ? 'bg-[#19202e] border-white/[0.1] text-slate-100 hover:bg-[#222c3f]'
                                      : 'bg-[#101520] border-white/[0.05] text-slate-300 hover:bg-[#192130]'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 w-full">
                                  <span className="text-[13px] font-semibold truncate">
                                    {prog.title}
                                  </span>
                                  <span className="font-mono-tabular text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                                    {formatClock(prog.start)} – {formatClock(prog.end)}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-400 truncate mt-0.5">
                                  {prog.category ? `${prog.category} · ` : ''}
                                  {prog.description || `CH ${channel.number} ${channel.name}`}
                                </div>
                                {isLiveNow && (
                                  <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-white/10">
                                    <div
                                      className="h-full bg-[var(--sw-accent)]"
                                      style={{ width: `${progressPct}%` }}
                                    />
                                  </div>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
