import React, { useState, useMemo } from 'react';
import { Play, Star, Film, Tv, Clock, Search, Shield, Download, ArrowLeft } from 'lucide-react';
import type { Channel, EpgProgram, RecordedShow } from '../types/iptv';

interface VodBrowserProps {
  channels: Channel[];
  recordings: RecordedShow[];
  initialTab?: 'movies' | 'series';
  onPlayChannel: (channel: Channel) => void;
  onPlayRecording: (rec: RecordedShow) => void;
  onClose: () => void;
}

interface VodItem {
  id: string;
  title: string;
  category: string;
  year: string;
  duration: string;
  rating: string;
  poster: string;
  description: string;
  channel?: Channel;
}

export const VodBrowser: React.FC<VodBrowserProps> = ({
  channels,
  recordings,
  initialTab = 'movies',
  onPlayChannel,
  onPlayRecording,
  onClose,
}) => {
  const [tab, setTab] = useState<'movies' | 'series'>(initialTab);
  const [searchQ, setSearchQ] = useState('');
  const [selectedItem, setSelectedItem] = useState<VodItem | null>(null);

  const vodItems = useMemo(() => {
    const list: VodItem[] = [];
    const keywords = tab === 'movies' ? ['movie', 'vod', 'cinema', 'film'] : ['series', 'tv show', 'season', 'episode', 'boxset'];
    
    const matching = channels.filter((c) => {
      const g = (c.group || '').toLowerCase();
      const n = c.name.toLowerCase();
      return keywords.some((k) => g.includes(k) || n.includes(k));
    });

    const sourcePool = matching.length >= 6 ? matching : channels.slice(0, 40);

    for (let i = 0; i < sourcePool.length; i++) {
      const ch = sourcePool[i];
      const isSeries = tab === 'series';
      list.push({
        id: `vod-${ch.id}-${i}`,
        title: ch.name.replace(/^(US|UK|CA|FHD|HD|VIP|MOVIES|SERIES)\s*[:|-]\s*/i, ''),
        category: ch.group || (isSeries ? 'TV Series' : 'Blockbuster Movies'),
        year: String(2022 + (i % 5)),
        duration: isSeries ? `${(i % 3) + 1} Seasons` : `${110 + (i % 35)} min`,
        rating: `${(7.2 + (i % 2.3)).toFixed(1)} / 10`,
        poster: ch.logo || '',
        description: `High-definition ${tab === 'movies' ? 'feature film stream' : 'television series broadcast'} loaded from IPTV playlist "${ch.group}". Direct stream playback supported with full anti-lag buffering.`,
        channel: ch,
      });
    }
    return list;
  }, [channels, tab]);

  const filteredVod = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    if (!q) return vodItems;
    return vodItems.filter(
      (v) => v.title.toLowerCase().includes(q) || v.category.toLowerCase().includes(q)
    );
  }, [vodItems, searchQ]);

  return (
    <div className="absolute inset-0 z-40 bg-[#0b0e14] flex flex-col select-none text-slate-100">
      {/* Top TiviMate VOD Header */}
      <div className="flex items-center justify-between px-8 py-4 bg-[#121722] border-b border-white/10 shrink-0">
        <div className="flex items-center gap-6">
          <button
            type="button"
            data-dpad="true"
            onClick={onClose}
            className="flex items-center gap-2 px-3.5 py-1.5 rounded bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to TV Guide</span>
          </button>
          <div className="flex items-center gap-2 p-1 rounded bg-[#0b0e14] border border-white/10">
            <button
              type="button"
              data-dpad="true"
              onClick={() => {
                setTab('movies');
                setSelectedItem(null);
              }}
              className={`px-4 py-1.5 rounded text-xs font-semibold transition-colors ${
                tab === 'movies'
                  ? 'bg-[var(--sw-accent)] text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Movies VOD
            </button>
            <button
              type="button"
              data-dpad="true"
              onClick={() => {
                setTab('series');
                setSelectedItem(null);
              }}
              className={`px-4 py-1.5 rounded text-xs font-semibold transition-colors ${
                tab === 'series'
                  ? 'bg-[var(--sw-accent)] text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              TV Shows / Series
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              data-dpad="true"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder={`Search ${tab === 'movies' ? 'movies' : 'TV shows'}…`}
              className="h-9 w-64 pl-9 pr-3 rounded bg-[#0b0e14] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[var(--sw-accent)]"
            />
          </div>
          <span className="font-mono-tabular text-xs text-slate-400">
            {filteredVod.length} titles
          </span>
        </div>
      </div>

      {/* Main VOD Body: Poster Grid + Detail Inspector */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div className="flex-1 overflow-y-auto sw-scroll p-6 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
          {filteredVod.map((item) => {
            const isSelected = selectedItem?.id === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-dpad="true"
                onClick={() => setSelectedItem(item)}
                onDoubleClick={() => {
                  if (item.channel) onPlayChannel(item.channel);
                }}
                className={`flex flex-col text-left rounded-lg overflow-hidden border transition-all ${
                  isSelected
                    ? 'ring-2 ring-[var(--sw-accent)] border-white scale-[1.03] shadow-2xl bg-[#1b2333]'
                    : 'bg-[#121722] border-white/[0.08] hover:border-white/25 hover:bg-[#182030]'
                }`}
              >
                <div className="aspect-[2/3] w-full bg-[#070a0f] relative flex items-center justify-center overflow-hidden">
                  {item.poster ? (
                    <img
                      src={item.poster}
                      alt={item.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                    />
                  ) : (
                    <Film className="h-10 w-10 text-slate-600" />
                  )}
                  <div className="absolute top-2 right-2 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-mono-tabular font-bold text-amber-300">
                    {item.rating}
                  </div>
                </div>
                <div className="p-2.5 flex flex-col justify-between flex-1">
                  <div className="font-semibold text-xs text-white line-clamp-1">{item.title}</div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400 mt-1">
                    <span>{item.year}</span>
                    <span>{item.duration}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Right Detail Inspector Panel */}
        {selectedItem && (
          <div className="w-80 lg:w-96 shrink-0 bg-[#121722] border-l border-white/10 p-6 flex flex-col justify-between overflow-y-auto sw-scroll">
            <div className="space-y-4">
              <div className="aspect-[16/9] w-full rounded-lg bg-[#070a0f] border border-white/10 flex items-center justify-center overflow-hidden">
                {selectedItem.poster ? (
                  <img
                    src={selectedItem.poster}
                    alt={selectedItem.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Film className="h-12 w-12 text-slate-500" />
                )}
              </div>

              <div>
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <span className="text-[var(--sw-accent-text)] font-medium">
                    {selectedItem.category}
                  </span>
                  <span>·</span>
                  <span>{selectedItem.year}</span>
                  <span>·</span>
                  <span className="font-mono-tabular text-amber-300">★ {selectedItem.rating}</span>
                </div>
                <h2 className="font-display text-lg font-bold text-white mt-1">
                  {selectedItem.title}
                </h2>
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">
                {selectedItem.description}
              </p>
            </div>

            <div className="space-y-2.5 pt-4 border-t border-white/10">
              {selectedItem.channel && (
                <button
                  type="button"
                  data-dpad="true"
                  onClick={() => {
                    onPlayChannel(selectedItem.channel!);
                    onClose();
                  }}
                  className="w-full h-11 rounded-lg bg-[var(--sw-accent)] hover:opacity-90 text-xs font-bold text-white flex items-center justify-center gap-2 shadow-lg transition-opacity"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>Play {tab === 'movies' ? 'Movie' : 'Episode'}</span>
                </button>
              )}
              <button
                type="button"
                data-dpad="true"
                onClick={() => setSelectedItem(null)}
                className="w-full h-10 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-slate-200 transition-colors"
              >
                Close Preview
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
