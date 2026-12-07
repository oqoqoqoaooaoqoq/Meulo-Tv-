import React from 'react';
import { X, Shield } from 'lucide-react';
import type { CorsSettings } from '../types/iptv';

interface CorsProxyModalProps {
  settings: CorsSettings;
  onChange: (next: CorsSettings) => void;
  onClose: () => void;
}

export const CorsProxyModal: React.FC<CorsProxyModalProps> = ({
  settings,
  onChange,
  onClose,
}) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-6">
      <div
        data-dpad-modal="true"
        className="w-full max-w-xl rounded-2xl bg-[var(--sw-surface)] border border-[var(--sw-border)] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--sw-border)]">
          <div className="flex items-center gap-2.5">
            <Shield className="h-4 w-4 text-[var(--sw-accent-text)]" />
            <h2 className="font-display text-lg font-bold text-white">CORS Proxy &amp; Universal Mode</h2>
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

        <div className="p-6 space-y-4">
          <button
            type="button"
            data-dpad="true"
            onClick={() => onChange({ ...settings, enabled: !settings.enabled })}
            className="w-full flex items-center justify-between p-4 rounded-xl bg-black/25 border border-[var(--sw-border)] text-left"
          >
            <div>
              <div className="text-sm font-semibold text-white">Master CORS Proxy</div>
              <div className="text-xs text-slate-400 mt-0.5">
                Routes playlist manifests, XMLTV guides, and stream entry URLs through the CORS proxy.
              </div>
            </div>
            <span
              className={`px-3 py-1 rounded text-xs font-bold shrink-0 ${
                settings.enabled
                  ? 'bg-[var(--sw-accent)] text-white'
                  : 'bg-white/10 text-slate-400'
              }`}
            >
              {settings.enabled ? 'ON' : 'OFF'}
            </span>
          </button>

          <button
            type="button"
            data-dpad="true"
            onClick={() => onChange({ ...settings, universalMode: !settings.universalMode })}
            className="w-full flex items-center justify-between p-4 rounded-xl bg-black/25 border border-[var(--sw-border)] text-left"
          >
            <div>
              <div className="text-sm font-semibold text-white">Universal Segment Mode</div>
              <div className="text-xs text-slate-400 mt-0.5">
                Rewrites both manifest playlists and every .ts / .m4s video chunk via hls.js xhrSetup &amp; dash.js modifiers.
              </div>
            </div>
            <span
              className={`px-3 py-1 rounded text-xs font-bold shrink-0 ${
                settings.universalMode
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white/10 text-slate-400'
              }`}
            >
              {settings.universalMode ? 'ON' : 'OFF'}
            </span>
          </button>

          <div className="space-y-2 pt-1">
            <label className="text-xs font-medium text-slate-300 block">
              CORS Proxy URL Prefix
            </label>
            <input
              type="text"
              data-dpad="true"
              value={settings.proxyPrefix}
              onChange={(e) => onChange({ ...settings, proxyPrefix: e.target.value })}
              placeholder="/api/proxy?url="
              className="w-full h-10 px-3.5 rounded-lg bg-black/35 border border-[var(--sw-border)] font-mono-tabular text-xs text-white focus:outline-none focus:border-[var(--sw-accent)]"
            />
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Built-in SSRF-protected StreamWave proxy: /api/proxy?url=</span>
              <button
                type="button"
                data-dpad="true"
                onClick={() => onChange({ ...settings, proxyPrefix: '/api/proxy?url=' })}
                className="text-[var(--sw-accent-text)] hover:underline"
              >
                Use Built-in Proxy
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
