import React, { useState } from 'react';
import { X, Mic, MicOff, Copy, Check, ExternalLink } from 'lucide-react';

interface VoiceControlModalProps {
  isListening: boolean;
  lastTranscript: string;
  lastActionResult: string;
  speechSupported: boolean;
  onToggleListen: () => void;
  onExecuteVoiceCommand: (text: string) => void;
  onClose: () => void;
}

export const VoiceControlModal: React.FC<VoiceControlModalProps> = ({
  isListening,
  lastTranscript,
  lastActionResult,
  speechSupported,
  onToggleListen,
  onExecuteVoiceCommand,
  onClose,
}) => {
  const [manualText, setManualText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://your-streamwave-url';
  const webhookUrl = `${origin}/api/voice-webhook`;
  const hashExampleUrl = `${origin}/#channel=Cartoon%20Network`;
  const queryExampleUrl = `${origin}/?tune=206`;

  const alexaJson = JSON.stringify(
    {
      source: 'Alexa',
      command: 'Change the channel to Cartoon Network',
      channel: 'Cartoon Network',
    },
    null,
    2
  );

  const copyText = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-6">
      <div
        data-dpad-modal="true"
        className="w-full max-w-3xl max-h-[86vh] flex flex-col rounded-2xl bg-[var(--sw-surface)] border border-[var(--sw-border)] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--sw-border)]">
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              Voice Control &amp; Smart Home Bridge
            </h2>
            <p className="text-xs text-slate-400">
              Speak directly via microphone or connect Alexa, IFTTT, and Home Assistant webhooks.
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

        <div className="flex-1 overflow-y-auto sw-scroll p-6 space-y-6">
          {/* Built-in Web Speech Listener */}
          <div className="rounded-xl bg-black/30 border border-[var(--sw-border)] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-white">1. Web Speech API Voice Listener</h3>
                <p className="text-xs text-slate-400 mt-1">
                  Try saying “Change the channel to Cartoon Network”, “Tune to channel 206”, “Channel up”, or “Record show”.
                </p>
              </div>
              <button
                type="button"
                data-dpad="true"
                onClick={onToggleListen}
                disabled={!speechSupported}
                className={`h-11 px-5 rounded-xl text-xs font-semibold flex items-center gap-2.5 whitespace-nowrap shrink-0 transition-all ${
                  isListening
                    ? 'bg-red-600 text-white shadow-[0_0_24px_rgba(220,38,38,0.5)] animate-pulse'
                    : 'bg-[var(--sw-accent)] hover:opacity-90 text-white disabled:opacity-40'
                }`}
              >
                {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                <span>
                  {!speechSupported
                    ? 'Speech API Unavailable'
                    : isListening
                      ? 'Listening… Click to Stop'
                      : 'Start Voice Listener'}
                </span>
              </button>
            </div>

            {(lastTranscript || lastActionResult) && (
              <div className="rounded-lg bg-black/40 border border-[var(--sw-border)] px-4 py-2.5 text-xs space-y-1">
                {lastTranscript && (
                  <div className="text-slate-300">
                    Heard: <span className="text-white font-medium">“{lastTranscript}”</span>
                  </div>
                )}
                {lastActionResult && (
                  <div className="text-[var(--sw-accent-text)] font-medium">{lastActionResult}</div>
                )}
              </div>
            )}

            <div className="flex gap-2.5">
              <input
                type="text"
                data-dpad="true"
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && manualText.trim()) {
                    onExecuteVoiceCommand(manualText.trim());
                    setManualText('');
                  }
                }}
                placeholder='Simulate voice phrase, e.g. "Change the channel to Cartoon Network"'
                className="flex-1 h-9 px-3.5 rounded-lg bg-black/40 border border-[var(--sw-border)] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[var(--sw-accent)]"
              />
              <button
                type="button"
                data-dpad="true"
                onClick={() => {
                  if (manualText.trim()) {
                    onExecuteVoiceCommand(manualText.trim());
                    setManualText('');
                  }
                }}
                className="h-9 px-4 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white whitespace-nowrap"
              >
                Run Command
              </button>
            </div>
          </div>

          {/* Alexa & Google Assistant Bridge */}
          <div className="rounded-xl bg-black/30 border border-[var(--sw-border)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">
                2. Alexa &amp; Smart Home Webhook / URL Bridge
              </h3>
              <span className="text-xs font-medium text-amber-300">
                Google Assistant Support: Coming Soon
              </span>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              Point an Alexa Routine (via IFTTT / Home Assistant / Voice Monkey) to the StreamWave webhook endpoint or open a deep-link URL to switch channels hands-free:
            </p>

            <div className="space-y-3">
              {/* Webhook POST Endpoint */}
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-slate-300">
                  IFTTT / Home Assistant Webhook Endpoint (POST or GET)
                </div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 px-3 py-2 rounded-lg bg-black/50 border border-[var(--sw-border)] font-mono-tabular text-xs text-slate-200 truncate">
                    {webhookUrl}
                  </code>
                  <button
                    type="button"
                    data-dpad="true"
                    onClick={() => copyText('webhook', webhookUrl)}
                    className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-white flex items-center gap-1.5 shrink-0"
                  >
                    {copiedId === 'webhook' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>Copy</span>
                  </button>
                </div>
              </div>

              {/* JSON Payload */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-300">Webhook JSON Body</span>
                  <button
                    type="button"
                    data-dpad="true"
                    onClick={() => copyText('json', alexaJson)}
                    className="text-xs text-[var(--sw-accent-text)] hover:underline"
                  >
                    {copiedId === 'json' ? 'Copied!' : 'Copy JSON'}
                  </button>
                </div>
                <pre className="p-3 rounded-lg bg-black/50 border border-[var(--sw-border)] font-mono-tabular text-xs text-slate-300 overflow-x-auto">
                  {alexaJson}
                </pre>
              </div>

              {/* URL Hash / Query Examples */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="p-3 rounded-lg bg-black/40 border border-[var(--sw-border)] space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-400">URL Hash Channel Command</div>
                  <div className="font-mono-tabular text-xs text-slate-200 truncate">{hashExampleUrl}</div>
                  <button
                    type="button"
                    data-dpad="true"
                    onClick={() => {
                      window.location.hash = 'channel=Cartoon%20Network';
                    }}
                    className="inline-flex items-center gap-1 text-xs text-[var(--sw-accent-text)] hover:underline"
                  >
                    <ExternalLink className="h-3 w-3" />
                    <span>Test #channel=Cartoon Network</span>
                  </button>
                </div>

                <div className="p-3 rounded-lg bg-black/40 border border-[var(--sw-border)] space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-400">URL Query Tune Command</div>
                  <div className="font-mono-tabular text-xs text-slate-200 truncate">{queryExampleUrl}</div>
                  <button
                    type="button"
                    data-dpad="true"
                    onClick={() => {
                      onExecuteVoiceCommand('Tune to channel 206');
                    }}
                    className="inline-flex items-center gap-1 text-xs text-[var(--sw-accent-text)] hover:underline"
                  >
                    <ExternalLink className="h-3 w-3" />
                    <span>Test ?tune=206</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
