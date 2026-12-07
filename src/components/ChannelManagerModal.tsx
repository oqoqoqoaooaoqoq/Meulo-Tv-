import React, { useMemo, useState } from 'react';
import { X, Trash2, RotateCcw, FolderX } from 'lucide-react';
import type { Channel } from '../types/iptv';

interface ChannelManagerModalProps {
  channels: Channel[];
  deletedChannels: Channel[];
  onUpdateChannel: (id: string, updates: { number: number; name: string }) => void;
  onDeleteChannel: (id: string) => void;
  onDeleteGroup: (group: string) => void;
  onRestoreChannel: (id: string) => void;
  onRestoreAllDeleted: () => void;
  onClose: () => void;
}

export const ChannelManagerModal: React.FC<ChannelManagerModalProps> = ({
  channels,
  deletedChannels,
  onUpdateChannel,
  onDeleteChannel,
  onDeleteGroup,
  onRestoreChannel,
  onRestoreAllDeleted,
  onClose,
}) => {
  const [filterText, setFilterText] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(150);

  const groups = useMemo(() => {
    const map = new Map<string, number>();
    for (const ch of channels) {
      map.set(ch.group, (map.get(ch.group) || 0) + 1);
    }
    return Array.from(map.entries());
  }, [channels]);

  const filtered = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return channels;
    return channels.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        String(c.number).includes(q) ||
        c.group.toLowerCase().includes(q)
    );
  }, [channels, filterText]);

  const visibleSlice = useMemo(
    () => filtered.slice(0, visibleLimit),
    [filtered, visibleLimit]
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-6">
      <div
        data-dpad-modal="true"
        className="w-full max-w-4xl max-h-[86vh] flex flex-col rounded-2xl bg-[var(--sw-surface)] border border-[var(--sw-border)] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--sw-border)]">
          <div>
            <h2 className="font-display text-lg font-bold text-white">Channel &amp; Group Manager</h2>
            <p className="text-xs text-slate-400">
              Edit channel numbers &amp; names, delete unwanted channels or entire groups, or restore deleted items.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {deletedChannels.length > 0 && (
              <button
                type="button"
                data-dpad="true"
                onClick={onRestoreAllDeleted}
                className="h-9 px-3.5 rounded-lg bg-[var(--sw-accent)] text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Restore Deleted ({deletedChannels.length})</span>
              </button>
            )}
            <button
              type="button"
              data-dpad="true"
              onClick={onClose}
              className="h-9 w-9 rounded-lg flex items-center justify-center bg-white/5 hover:bg-white/15 text-slate-300"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto sw-scroll p-6 space-y-6">
          {/* Delete Entire Groups */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-300">
              Bulk Delete Entire Channel Groups ({groups.length})
            </h3>
            <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto sw-scroll pr-1">
              {groups.map(([groupName, count]) => (
                <button
                  key={groupName}
                  type="button"
                  data-dpad="true"
                  onClick={() => onDeleteGroup(groupName)}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-black/30 hover:bg-red-500/15 border border-[var(--sw-border)] hover:border-red-400/40 text-xs text-slate-200 transition-colors"
                >
                  <FolderX className="h-3.5 w-3.5 text-red-400" />
                  <span>Delete {groupName}</span>
                  <span className="font-mono-tabular text-slate-400">({count})</span>
                </button>
              ))}
            </div>
          </div>

          {/* Search Filter */}
          <div className="flex items-center justify-between gap-4">
            <input
              type="text"
              data-dpad="true"
              value={filterText}
              onChange={(e) => {
                setFilterText(e.target.value);
                setVisibleLimit(150);
              }}
              placeholder="Search channels by number, name, or group…"
              className="flex-1 h-9 px-3.5 rounded-lg bg-black/35 border border-[var(--sw-border)] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[var(--sw-accent)]"
            />
            <span className="font-mono-tabular text-xs text-slate-400">
              {filtered.length.toLocaleString()} active channels
            </span>
          </div>

          {/* Active Channels List */}
          <div className="divide-y divide-[var(--sw-border)] rounded-xl border border-[var(--sw-border)] bg-black/20 overflow-hidden">
            {visibleSlice.map((ch) => (
              <div
                key={ch.id}
                className="flex items-center gap-3 px-4 py-2.5 hover:bg-white/[0.02]"
              >
                <input
                  type="number"
                  data-dpad="true"
                  value={ch.number}
                  min={1}
                  max={999999}
                  onChange={(e) => {
                    const num = parseInt(e.target.value, 10);
                    if (Number.isFinite(num) && num > 0) {
                      onUpdateChannel(ch.id, { number: num, name: ch.name });
                    }
                  }}
                  aria-label={`Channel number for ${ch.name}`}
                  className="w-24 h-8 px-2.5 rounded bg-black/40 border border-[var(--sw-border)] font-mono-tabular text-xs font-semibold text-[var(--sw-accent-text)] focus:outline-none focus:border-[var(--sw-accent)]"
                />
                <input
                  type="text"
                  data-dpad="true"
                  value={ch.name}
                  onChange={(e) =>
                    onUpdateChannel(ch.id, { number: ch.number, name: e.target.value })
                  }
                  aria-label={`Channel name for ${ch.number}`}
                  className="flex-1 h-8 px-3 rounded bg-black/40 border border-[var(--sw-border)] text-xs font-medium text-white focus:outline-none focus:border-[var(--sw-accent)]"
                />
                <span className="hidden sm:inline text-xs text-slate-400 w-36 truncate">
                  {ch.group}
                </span>
                <button
                  type="button"
                  data-dpad="true"
                  onClick={() => onDeleteChannel(ch.id)}
                  className="h-8 px-3 rounded-lg bg-red-500/10 hover:bg-red-500/25 text-xs font-medium text-red-300 flex items-center gap-1.5 shrink-0 transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            ))}
          </div>

          {filtered.length > visibleSlice.length && (
            <div className="flex justify-center">
              <button
                type="button"
                data-dpad="true"
                onClick={() => setVisibleLimit((prev) => prev + 250)}
                className="px-4 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white"
              >
                Show 250 More ({(filtered.length - visibleSlice.length).toLocaleString()} remaining)
              </button>
            </div>
          )}

          {/* Deleted Channels Recovery Section */}
          {deletedChannels.length > 0 && (
            <div className="space-y-2.5 pt-2">
              <h3 className="text-xs font-semibold text-slate-300">
                Deleted Channels ({deletedChannels.length})
              </h3>
              <div className="divide-y divide-[var(--sw-border)] rounded-xl border border-[var(--sw-border)] bg-black/15">
                {deletedChannels.map((ch) => (
                  <div key={ch.id} className="flex items-center justify-between px-4 py-2 text-xs">
                    <div className="flex items-center gap-2.5 text-slate-400">
                      <span className="font-mono-tabular">CH {ch.number}</span>
                      <span>·</span>
                      <span className="text-slate-300">{ch.name}</span>
                      <span>·</span>
                      <span>{ch.group}</span>
                    </div>
                    <button
                      type="button"
                      data-dpad="true"
                      onClick={() => onRestoreChannel(ch.id)}
                      className="px-3 py-1 rounded bg-white/10 hover:bg-white/20 text-xs font-medium text-white"
                    >
                      Restore
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
