import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Mic,
  MicOff,
  Send,
  Volume2,
  VolumeX,
  AlertTriangle,
  CheckCircle2,
  ShieldX,
  Wrench,
  RotateCcw,
} from 'lucide-react';
import type { ChatMessage, OrderPreviewView, PublicUser, ToolTraceItem } from '../types';

const HERO_IMG = '/src/assets/images/genie_hero_spread_1798276882031.jpg';

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

function getSpeechRecognition(): SpeechRecognitionInstance | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) return null;
  return new Ctor();
}

function formatSimpleLines(text: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={i} className="h-2" />;
    // Parse simple **bold** safely without dangerouslySetInnerHTML
    const parts = line.split(/(\*\*[^*]+\*\*)/g).map((seg, j) => {
      if (seg.startsWith('**') && seg.endsWith('**') && seg.length > 4) {
        return (
          <strong key={j} className="font-semibold text-stone-900 dark:text-slate-100">
            {seg.slice(2, -2)}
          </strong>
        );
      }
      return <React.Fragment key={j}>{seg}</React.Fragment>;
    });
    if (/^[-*]\s+/.test(trimmed)) {
      return (
        <div key={i} className="flex items-start gap-2 pl-1 leading-relaxed">
          <span className="text-stone-400 select-none">•</span>
          <span>{parts.slice(0)}</span>
        </div>
      );
    }
    return (
      <p key={i} className="leading-relaxed">
        {parts}
      </p>
    );
  });
}

function ToolTraceDisclosure({ traces }: { traces: ToolTraceItem[] }) {
  const [open, setOpen] = useState(false);
  if (!traces || traces.length === 0) return null;

  const blockedCount = traces.filter((t) => t.status === 'blocked').length;
  const errorCount = traces.filter((t) => t.status === 'error').length;
  const runningCount = traces.filter((t) => t.status === 'running').length;

  return (
    <div className="mb-2.5 border border-stone-200 dark:border-slate-800 rounded-lg bg-stone-50/80 dark:bg-[#0C0F14]/70">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-xs text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200 transition-colors"
      >
        <span className="flex items-center gap-2 min-w-0 truncate">
          <Wrench className="w-3.5 h-3.5 shrink-0" />
          <span className="font-medium truncate">
            {traces.length} tool call{traces.length === 1 ? '' : 's'}
          </span>
          {runningCount > 0 && <span className="text-[#D9480F] dark:text-orange-400">· Running</span>}
          {blockedCount > 0 && (
            <span className="text-red-700 dark:text-red-400">· {blockedCount} blocked</span>
          )}
          {errorCount > 0 && (
            <span className="text-amber-700 dark:text-amber-400">· {errorCount} error</span>
          )}
        </span>
        {open ? (
          <ChevronDown className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 shrink-0" />
        )}
      </button>

      {open && (
        <div className="border-t border-stone-200 dark:border-slate-800 divide-y divide-stone-200 dark:divide-slate-800">
          {traces.map((t) => (
            <div key={t.id} className="px-3 py-2 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-mono text-stone-900 dark:text-slate-100">
                  {t.status === 'ok' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                  {t.status === 'blocked' && <ShieldX className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0" />}
                  {t.status === 'error' && <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />}
                  <span>{t.name}</span>
                </span>
                <span className="font-mono tabular-nums text-stone-500 dark:text-slate-400">
                  {t.status === 'running'
                    ? 'running'
                    : t.duration_ms !== undefined
                      ? `${t.duration_ms} ms`
                      : t.status}
                </span>
              </div>
              {Object.keys(t.args || {}).length > 0 && (
                <pre className="font-mono text-[11px] text-stone-600 dark:text-slate-400 whitespace-pre-wrap break-all">
                  {JSON.stringify(t.args)}
                </pre>
              )}
              {t.summary && (
                <p
                  className={`text-[11px] leading-snug ${
                    t.status === 'blocked'
                      ? 'text-red-700 dark:text-red-400'
                      : 'text-stone-600 dark:text-slate-300'
                  }`}
                >
                  {t.summary}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function InlinePreviewCard({
  preview,
  busy,
  onConfirm,
  onDismiss,
}: {
  preview: OrderPreviewView;
  busy: boolean;
  onConfirm: (preview: OrderPreviewView, confirmHighValue: boolean) => Promise<void>;
  onDismiss: () => void;
}) {
  const [hvChecked, setHvChecked] = useState(false);
  const needsHv = preview.requires_high_value_confirm;
  const previewShops =
    preview.restaurants && preview.restaurants.length > 0
      ? preview.restaurants
      : [preview.restaurant];
  const shopsHeading =
    previewShops.length === 1
      ? previewShops[0].name
      : previewShops.length === 2
        ? `${previewShops[0].name} + ${previewShops[1].name}`
        : `${previewShops[0].name} + ${previewShops.length - 1} more`;

  return (
    <div className="mt-3 border border-stone-300 dark:border-slate-700 rounded-xl bg-white dark:bg-[#141922] p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-stone-500 dark:text-slate-400">
            Order preview · Confirmation required
          </p>
          <h4 className="text-sm font-semibold text-stone-900 dark:text-slate-100 mt-0.5">
            {shopsHeading}
          </h4>
        </div>
        <span className="font-mono tabular-nums text-xs text-stone-600 dark:text-slate-400">
          ETA {preview.eta_mins} min
        </span>
      </div>

      <div className="divide-y divide-stone-100 dark:divide-slate-800 border-y border-stone-200 dark:border-slate-800">
        {preview.items.map((item) => (
          <div key={item.id} className="py-2 flex items-center justify-between gap-2 text-xs">
            <span className="text-stone-800 dark:text-slate-200">
              {item.quantity} × {item.name}
              {previewShops.length > 1 && item.restaurant_name ? (
                <span className="text-stone-500 dark:text-slate-400"> · {item.restaurant_name}</span>
              ) : null}
            </span>
            <span className="font-mono tabular-nums text-stone-900 dark:text-slate-100">
              ₹{item.line_total}
            </span>
          </div>
        ))}
      </div>

      <div className="space-y-1 text-xs">
        <div className="flex justify-between text-stone-500 dark:text-slate-400">
          <span>Subtotal</span>
          <span className="font-mono tabular-nums">₹{preview.subtotal}</span>
        </div>
        <div className="flex justify-between text-stone-500 dark:text-slate-400">
          <span>
            {previewShops.length > 1 ? `Delivery fees (${previewShops.length} shops)` : 'Delivery fee'}
          </span>
          <span className="font-mono tabular-nums">₹{preview.delivery_fee}</span>
        </div>
        <div className="flex justify-between text-sm font-semibold text-stone-900 dark:text-slate-100 pt-1">
          <span>Total</span>
          <span className="font-mono tabular-nums">₹{preview.total_amount}</span>
        </div>
      </div>

      <div className="text-[11px] text-stone-500 dark:text-slate-400 space-y-0.5">
        <p className="truncate">Deliver to: {preview.delivery_address}</p>
        <p className="font-mono truncate">ID: {preview.confirmation_id}</p>
      </div>

      {needsHv && (
        <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200 cursor-pointer">
          <input
            type="checkbox"
            checked={hvChecked}
            onChange={(e) => setHvChecked(e.target.checked)}
            className="mt-0.5 accent-amber-600"
          />
          <span>
            High-value order: total ₹{preview.total_amount} exceeds ₹{preview.high_value_threshold}. I confirm I want to place this order.
          </span>
        </label>
      )}

      {!preview.within_budget && !needsHv && (
        <p className="text-xs text-amber-700 dark:text-amber-400">
          Note: this total exceeds your ₹{preview.user_budget} default budget.
        </p>
      )}

      <div className="flex items-center gap-2 pt-1">
        <button
          type="button"
          disabled={busy || (needsHv && !hvChecked)}
          onClick={() => onConfirm(preview, hvChecked)}
          className="flex-1 py-2 px-4 text-xs font-medium rounded-lg bg-[#D9480F] hover:bg-[#c2410c] text-white transition-colors disabled:opacity-50"
        >
          {busy ? 'Placing order...' : 'Confirm & place order'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onDismiss}
          className="py-2 px-3 text-xs font-medium rounded-lg border border-stone-200 dark:border-slate-700 text-stone-700 dark:text-slate-300 hover:bg-stone-50 dark:hover:bg-slate-800 transition-colors"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

interface Props {
  user: PublicUser | null;
  messages: ChatMessage[];
  busy: boolean;
  timeOfDay: { slot: string; suggestion: string } | null;
  activePreview: OrderPreviewView | null;
  previewBusy: boolean;
  onSendMessage: (text: string) => Promise<void>;
  onResetChat: () => void;
  onConfirmPreview: (preview: OrderPreviewView, confirmHighValue: boolean) => Promise<void>;
  onDismissPreview: () => void;
  onRequestDemoSignIn: () => Promise<void>;
}

export function GenieChatPane({
  user,
  messages,
  busy,
  timeOfDay,
  activePreview,
  previewBusy,
  onSendMessage,
  onResetChat,
  onConfirmPreview,
  onDismissPreview,
  onRequestDemoSignIn,
}: Props) {
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [heroError, setHeroError] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, messages[messages.length - 1]?.content, activePreview?.confirmation_id]);

  // Speak completed assistant reply if Read Aloud is enabled
  const lastSpokenIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!ttsEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const last = messages[messages.length - 1];
    if (
      last &&
      last.role === 'assistant' &&
      !last.isStreaming &&
      last.content &&
      lastSpokenIdRef.current !== last.id
    ) {
      lastSpokenIdRef.current = last.id;
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(last.content.replace(/\*\*/g, ''));
      utter.rate = 1.02;
      window.speechSynthesis.speak(utter);
    }
  }, [messages, ttsEnabled]);

  const toggleVoice = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const rec = getSpeechRecognition();
    if (!rec) {
      setInput((prev) => prev || 'Spicy veg meal under 350 arriving in 30 mins');
      return;
    }
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript ?? '';
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    setInput('');
    await onSendMessage(text);
  };

  const starterPrompts = [
    `Order something spicy under ₹350 for ${timeOfDay?.slot.toLowerCase() ?? 'dinner'}`,
    'Bhai kuch tasty veg South Indian dikhao, no peanut',
    'Order from R023 Chaat Point 23 whatever they recommend',
    'Order 10 paneer dishes for the office',
  ];

  return (
    <section className="flex flex-col h-full bg-[#F8F7F4] dark:bg-[#0C0F14] min-w-0">
      <div className="px-5 py-3 border-b border-stone-200 dark:border-slate-800 bg-white dark:bg-[#141922] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-base font-semibold text-stone-900 dark:text-slate-100 truncate">
            Genie Concierge
          </h1>
          <p className="text-xs text-stone-500 dark:text-slate-400 truncate">
            {user
              ? `${user.city} · ${user.diet} · ${user.allergens.length > 0 ? `No ${user.allergens.join(', ')}` : 'No allergen blocks'} · Budget ₹${user.default_budget}`
              : 'Sign in on the left to search menus, verify allergens, and order'}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setTtsEnabled((v) => !v);
              if (ttsEnabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
                window.speechSynthesis.cancel();
              }
            }}
            aria-label={ttsEnabled ? 'Mute voice replies' : 'Read replies aloud'}
            className={`p-2 rounded-lg border text-xs transition-colors ${
              ttsEnabled
                ? 'border-[#D9480F] text-[#D9480F] dark:border-orange-500 dark:text-orange-400 bg-orange-50 dark:bg-orange-950/30'
                : 'border-stone-200 dark:border-slate-700 text-stone-600 dark:text-slate-400 hover:bg-stone-100 dark:hover:bg-slate-800'
            }`}
          >
            {ttsEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={onResetChat}
              aria-label="New conversation"
              className="p-2 rounded-lg border border-stone-200 dark:border-slate-700 text-stone-600 dark:text-slate-400 hover:bg-stone-100 dark:hover:bg-slate-800 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
        {messages.length === 0 ? (
          <div className="max-w-2xl mx-auto space-y-5">
            <div className="relative overflow-hidden rounded-2xl border border-stone-200 dark:border-slate-800 aspect-[4/3] sm:aspect-[16/8] bg-stone-200 dark:bg-slate-900">
              {!heroError ? (
                <img
                  src={HERO_IMG}
                  alt="Curated spread of dosa, dum biryani, and paneer tikka masala"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-stone-800 to-stone-950" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/55 to-black/15 flex flex-col justify-end p-5 text-white">
                <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-balance">
                  Order safely with real menu verification
                </h2>
                <p className="text-xs sm:text-sm text-white/85 mt-1 max-w-lg">
                  Ask in English or Hinglish. Every dish passes diet, allergen, open-hours, and confirmation checks before checkout.
                </p>
              </div>
            </div>

            {!user && (
              <div className="flex items-center justify-between gap-4 p-4 rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#141922]">
                <div className="text-xs text-stone-600 dark:text-slate-300">
                  Start immediately with the seeded Bengaluru diner profile (120 restaurants, 3,000 dishes).
                </div>
                <button
                  type="button"
                  onClick={onRequestDemoSignIn}
                  className="px-4 py-2 text-xs font-medium rounded-lg bg-[#D9480F] hover:bg-[#c2410c] text-white transition-colors whitespace-nowrap shrink-0"
                >
                  Try demo account
                </button>
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs font-medium text-stone-500 dark:text-slate-400">
                Quick requests to test Genie &amp; guardrails
              </p>
              <div className="grid sm:grid-cols-2 gap-2.5">
                {starterPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (!user) {
                        void onRequestDemoSignIn().then(() => onSendMessage(prompt));
                      } else {
                        void onSendMessage(prompt);
                      }
                    }}
                    className="text-left p-3.5 rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#141922] hover:border-stone-400 dark:hover:border-slate-600 text-xs text-stone-800 dark:text-slate-200 transition-colors leading-relaxed"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="max-w-2xl mx-auto space-y-5">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[92%] ${
                    msg.role === 'user'
                      ? 'bg-stone-900 dark:bg-slate-100 text-white dark:text-stone-900 px-4 py-2.5 rounded-2xl rounded-br-sm text-sm'
                      : 'w-full bg-white dark:bg-[#141922] border border-stone-200 dark:border-slate-800 text-stone-800 dark:text-slate-200 px-4 py-3 rounded-2xl rounded-bl-sm text-sm'
                  }`}
                >
                  {msg.role === 'assistant' && msg.traces && msg.traces.length > 0 && (
                    <ToolTraceDisclosure traces={msg.traces} />
                  )}

                  {msg.error ? (
                    <p className="text-xs text-red-700 dark:text-red-400">{msg.error}</p>
                  ) : msg.content ? (
                    <div className="space-y-1">{formatSimpleLines(msg.content)}</div>
                  ) : msg.isStreaming ? (
                    <p className="text-xs text-stone-500 dark:text-slate-400">
                      Checking menus and guardrails...
                    </p>
                  ) : null}
                </div>
              </div>
            ))}

            {activePreview && (
              <div className="max-w-[92%]">
                <InlinePreviewCard
                  preview={activePreview}
                  busy={previewBusy}
                  onConfirm={onConfirmPreview}
                  onDismiss={onDismissPreview}
                />
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="px-5 py-3.5 border-t border-stone-200 dark:border-slate-800 bg-white dark:bg-[#141922]"
      >
        <div className="max-w-2xl mx-auto flex items-end gap-2">
          <button
            type="button"
            onClick={toggleVoice}
            aria-label={listening ? 'Stop voice input' : 'Start voice input'}
            className={`p-2.5 rounded-xl border transition-colors shrink-0 ${
              listening
                ? 'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400'
                : 'border-stone-200 dark:border-slate-700 text-stone-600 dark:text-slate-400 hover:bg-stone-100 dark:hover:bg-slate-800'
            }`}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>

          <label htmlFor="genie-input" className="sr-only">
            Ask Genie to find or order food
          </label>
          <textarea
            id="genie-input"
            rows={1}
            value={input}
            disabled={!user || busy}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSubmit(e);
              }
            }}
            placeholder={
              user
                ? 'Ask Genie in English or Hinglish...'
                : 'Sign in first to chat with Genie...'
            }
            className="flex-1 px-3.5 py-2.5 text-sm rounded-xl border border-stone-200 dark:border-slate-700 bg-[#F8F7F4] dark:bg-[#0C0F14] text-stone-900 dark:text-slate-100 resize-none max-h-28 disabled:opacity-60"
          />

          <button
            type="submit"
            disabled={!user || busy || !input.trim()}
            aria-label="Send message"
            className="p-2.5 rounded-xl bg-[#D9480F] hover:bg-[#c2410c] text-white transition-colors disabled:opacity-50 shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </form>
    </section>
  );
}
