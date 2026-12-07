import React from 'react';
import { X, Check } from 'lucide-react';
import type { QualityTierId } from '../types/iptv';
import { QUALITY_TIERS } from '../types/iptv';

interface QualitySelectorModalProps {
  selectedQuality: QualityTierId;
  onSelectQuality: (id: QualityTierId) => void;
  onClose: () => void;
}

export const QualitySelectorModal: React.FC<QualitySelectorModalProps> = ({
  selectedQuality,
  onSelectQuality,
  onClose,
}) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-6">
      <div
        data-dpad-modal="true"
        className="w-full max-w-2xl max-h-[86vh] flex flex-col rounded-2xl bg-[var(--sw-surface)] border border-[var(--sw-border)] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--sw-border)]">
          <div>
            <h2 className="font-display text-lg font-bold text-white">Stream Quality &amp; Resolution</h2>
            <p className="text-xs text-slate-400">
              Select a target resolution tier and adaptive bitrate cap for HLS and MPEG-DASH playback.
            </p>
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

        <div className="flex-1 overflow-y-auto sw-scroll p-5 space-y-2">
          {QUALITY_TIERS.map((tier) => {
            const active = selectedQuality === tier.id;
            return (
              <button
                key={tier.id}
                type="button"
                data-dpad="true"
                onClick={() => {
                  onSelectQuality(tier.id);
                  onClose();
                }}
                className={`w-full flex items-start justify-between gap-4 p-3.5 rounded-xl border text-left transition-colors ${
                  active
                    ? 'bg-[var(--sw-accent-soft)] border-[var(--sw-accent)] text-white'
                    : 'bg-black/25 border-[var(--sw-border)] text-slate-200 hover:bg-white/[0.04]'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5">
                    <span className="font-display text-sm font-bold text-white">
                      {tier.label}
                    </span>
                    {tier.maxBitrateKbps > 0 && (
                      <span className="font-mono-tabular text-[11px] text-slate-400">
                        Max {(tier.maxBitrateKbps / 1000).toFixed(1)} Mbps
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                    {tier.description}
                  </p>
                </div>
                {active && (
                  <Check className="h-4 w-4 text-[var(--sw-accent-text)] shrink-0 mt-0.5" />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
