import React, { useState } from 'react';
import { X, Download, Play, Trash2, Film } from 'lucide-react';
import type { RecordedShow } from '../types/iptv';

interface DvrRecordingsModalProps {
  recordings: RecordedShow[];
  onDeleteRecording: (id: string) => void;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const DvrRecordingsModal: React.FC<DvrRecordingsModalProps> = ({
  recordings,
  onDeleteRecording,
  onClose,
}) => {
  const [previewShow, setPreviewShow] = useState<RecordedShow | null>(null);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-6">
      <div
        data-dpad-modal="true"
        className="w-full max-w-3xl max-h-[86vh] flex flex-col rounded-2xl bg-[var(--sw-surface)] border border-[var(--sw-border)] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--sw-border)]">
          <div className="flex items-center gap-2.5">
            <Film className="h-4 w-4 text-red-400" />
            <h2 className="font-display text-lg font-bold text-white">Recorded Shows (DVR)</h2>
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

        <div className="flex-1 overflow-y-auto sw-scroll p-6 space-y-4">
          {previewShow && (
            <div className="rounded-xl overflow-hidden bg-black border border-[var(--sw-border)]">
              <video
                src={previewShow.blobUrl}
                controls
                autoPlay
                className="w-full max-h-64 bg-black"
              />
              <div className="px-4 py-2 flex items-center justify-between text-xs text-slate-300 bg-black/60">
                <span>
                  CH {previewShow.channelNumber} · {previewShow.channelName} · {previewShow.programTitle}
                </span>
                <button
                  type="button"
                  data-dpad="true"
                  onClick={() => setPreviewShow(null)}
                  className="text-slate-400 hover:text-white"
                >
                  Close Preview
                </button>
              </div>
            </div>
          )}

          {recordings.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-sm font-medium text-slate-300">No recorded shows yet.</p>
              <p className="text-xs text-slate-400">
                Click the Record button on the live player to capture any stream directly to a downloadable video file.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--sw-border)] rounded-xl border border-[var(--sw-border)] bg-black/25 overflow-hidden">
              {recordings.map((rec) => (
                <div
                  key={rec.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">
                      {rec.programTitle}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 font-mono-tabular">
                      CH {rec.channelNumber} · {rec.channelName} · {rec.durationSec}s · {formatBytes(rec.sizeBytes)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      data-dpad="true"
                      onClick={() => setPreviewShow(rec)}
                      className="h-8 px-3 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white flex items-center gap-1.5"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>Watch</span>
                    </button>
                    <a
                      href={rec.blobUrl}
                      download={rec.filename}
                      data-dpad="true"
                      className="h-8 px-3 rounded-lg bg-[var(--sw-accent)] hover:opacity-90 text-xs font-semibold text-white flex items-center gap-1.5"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Download</span>
                    </a>
                    <button
                      type="button"
                      data-dpad="true"
                      onClick={() => onDeleteRecording(rec.id)}
                      className="h-8 w-8 rounded-lg bg-red-500/10 hover:bg-red-500/25 text-red-300 flex items-center justify-center"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
