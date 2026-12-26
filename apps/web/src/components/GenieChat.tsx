"use client";

import { useEffect, useRef, useState } from "react";
import {
  Bot,
  ChevronDown,
  ChevronRight,
  Loader2,
  Mic,
  MicOff,
  Send,
  ShieldAlert,
  Sparkles,
  Volume2,
  VolumeX,
  Wrench,
} from "lucide-react";
import { streamChat } from "@/lib/api";

export interface ToolTraceItem {
  id: string;
  tool_name: string;
  args: Record<string, unknown>;
  result?: unknown;
  guardrail_blocked?: boolean;
}

export interface ChatTimelineMessage {
  id: string;
  role: "user" | "assistant" | "status_event";
  content: string;
  traces?: ToolTraceItem[];
}

const SUGGESTION_CHIPS = [
  "Spicy veg dinner under ₹300 in 30 mins",
  "Bhai, light jain lunch suggest karo",
  "Make it two",
  "Preview my order",
];

interface GenieChatProps {
  token: string | null;
  messages: ChatTimelineMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatTimelineMessage[]>>;
  onOpenAuth: () => void;
  onSyncCartAndOrder: () => void;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function GenieChat({
  token,
  messages,
  setMessages,
  onOpenAuth,
  onSyncCartAndOrder,
}: GenieChatProps) {
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [listening, setListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    setSpeechSupported(Boolean(win.SpeechRecognition || win.webkitSpeechRecognition));
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

  const speakText = (text: string) => {
    if (!ttsEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.05;
    window.speechSynthesis.speak(utterance);
  };

  const toggleVoiceInput = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) return;

    const rec = new SpeechRec();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? "";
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

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || streaming) return;
    if (!token) {
      onOpenAuth();
      return;
    }

    setError(null);
    setInput("");

    const userMsg: ChatTimelineMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: trimmed,
    };
    const assistantMsgId = crypto.randomUUID();
    const assistantPlaceholder: ChatTimelineMessage = {
      id: assistantMsgId,
      role: "assistant",
      content: "",
      traces: [],
    };

    const historyForApi = [...messages, userMsg]
      .filter((m): m is ChatTimelineMessage & { role: "user" | "assistant" } =>
        m.role === "user" || m.role === "assistant"
      )
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
    setStreaming(true);

    let fullAssistantText = "";

    try {
      await streamChat({
        token,
        messages: historyForApi,
        onEvent: (evt) => {
          if (evt.type === "text_delta" && evt.delta) {
            fullAssistantText += evt.delta;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, content: m.content + evt.delta }
                  : m
              )
            );
          } else if (evt.type === "tool_call" && evt.tool_name) {
            const traceId = crypto.randomUUID();
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      traces: [
                        ...(m.traces ?? []),
                        {
                          id: traceId,
                          tool_name: evt.tool_name!,
                          args: evt.args ?? {},
                        },
                      ],
                    }
                  : m
              )
            );
          } else if (evt.type === "tool_result" && evt.tool_name) {
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== assistantMsgId) return m;
                const traces = [...(m.traces ?? [])];
                const idx = [...traces]
                  .reverse()
                  .findIndex(
                    (t) =>
                      t.tool_name === evt.tool_name && t.result === undefined
                  );
                if (idx !== -1) {
                  const realIdx = traces.length - 1 - idx;
                  traces[realIdx] = {
                    ...traces[realIdx],
                    result: evt.result,
                    guardrail_blocked: evt.guardrail_blocked,
                  };
                } else {
                  traces.push({
                    id: crypto.randomUUID(),
                    tool_name: evt.tool_name!,
                    args: evt.args ?? {},
                    result: evt.result,
                    guardrail_blocked: evt.guardrail_blocked,
                  });
                }
                return { ...m, traces };
              })
            );

            if (
              evt.tool_name === "add_to_cart" ||
              evt.tool_name === "place_order" ||
              evt.tool_name === "cancel_order"
            ) {
              onSyncCartAndOrder();
            }
          } else if (evt.type === "error") {
            setError(evt.message ?? "Agent error");
          }
        },
      });

      if (fullAssistantText) {
        speakText(fullAssistantText);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to stream chat");
    } finally {
      setStreaming(false);
    }
  };

  return (
    <section className="flex h-[calc(100vh-8.5rem)] min-h-[520px] flex-col rounded-2xl border border-neutral-200 bg-white shadow-xs">
      <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-600 text-white">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-neutral-900">
              Genie Assistant
            </h2>
            <p className="text-[11px] text-neutral-500">
              MCP-powered · Guardrails active · Hinglish & English
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setTtsEnabled((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
            ttsEnabled
              ? "border-orange-200 bg-orange-50 text-orange-700"
              : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50"
          }`}
          title="Toggle voice output (TTS)"
        >
          {ttsEnabled ? (
            <Volume2 className="h-3.5 w-3.5" />
          ) : (
            <VolumeX className="h-3.5 w-3.5" />
          )}
          <span className="hidden sm:inline">Voice Out</span>
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-50 text-orange-600">
              <Bot className="h-6 w-6" />
            </div>
            <h3 className="mt-3 text-base font-semibold text-neutral-900">
              What are you craving today?
            </h3>
            <p className="mt-1 max-w-sm text-xs text-neutral-500">
              Ask in English or Hinglish. Genie checks your diet, allergens,
              budget, and restaurant availability before adding anything.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {SUGGESTION_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => sendMessage(chip)}
                  className="rounded-full border border-neutral-200 bg-neutral-50 px-3 py-1.5 text-xs font-medium text-neutral-700 transition hover:border-orange-300 hover:bg-orange-50 hover:text-orange-700"
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            if (msg.role === "status_event") {
              return (
                <div key={msg.id} className="flex justify-center">
                  <span className="rounded-full border border-orange-200 bg-orange-50 px-3 py-1 text-[11px] font-medium text-orange-800">
                    {msg.content}
                  </span>
                </div>
              );
            }

            const isUser = msg.role === "user";
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  isUser ? "items-end" : "items-start"
                }`}
              >
                {!isUser && msg.traces && msg.traces.length > 0 && (
                  <div className="mb-1.5 flex max-w-[90%] flex-wrap gap-1.5">
                    {msg.traces.map((trace) => {
                      const expanded = Boolean(expandedTraces[trace.id]);
                      return (
                        <div key={trace.id} className="w-full">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedTraces((prev) => ({
                                ...prev,
                                [trace.id]: !prev[trace.id],
                              }))
                            }
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                              trace.guardrail_blocked
                                ? "border-red-200 bg-red-50 text-red-700"
                                : "border-neutral-200 bg-neutral-50 text-neutral-700 hover:bg-neutral-100"
                            }`}
                          >
                            {trace.guardrail_blocked ? (
                              <ShieldAlert className="h-3 w-3 text-red-600" />
                            ) : (
                              <Wrench className="h-3 w-3 text-orange-600" />
                            )}
                            <span className="font-mono">{trace.tool_name}</span>
                            {trace.guardrail_blocked && (
                              <span className="rounded-sm bg-red-100 px-1 text-[10px] font-semibold">
                                Guardrail Blocked
                              </span>
                            )}
                            {expanded ? (
                              <ChevronDown className="h-3 w-3" />
                            ) : (
                              <ChevronRight className="h-3 w-3" />
                            )}
                          </button>

                          {expanded && (
                            <div className="mt-1 rounded-xl border border-neutral-200 bg-neutral-900 p-2.5 font-mono text-[11px] text-neutral-100">
                              <div className="text-neutral-400">
                                Args: {JSON.stringify(trace.args)}
                              </div>
                              {trace.result !== undefined && (
                                <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap text-emerald-300">
                                  {JSON.stringify(trace.result, null, 2)}
                                </pre>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div
                  className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                    isUser
                      ? "bg-orange-600 text-white"
                      : "border border-neutral-200 bg-neutral-50 text-neutral-900"
                  }`}
                >
                  {msg.content ||
                    (streaming && !isUser ? (
                      <span className="inline-flex items-center gap-1.5 text-xs text-neutral-500">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Thinking...
                      </span>
                    ) : null)}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {error && (
        <div className="mx-4 mb-2 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="border-t border-neutral-100 p-3">
        {messages.length > 0 && (
          <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1">
            {SUGGESTION_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={streaming}
                onClick={() => sendMessage(chip)}
                className="shrink-0 rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-[11px] font-medium text-neutral-600 hover:border-orange-300 hover:text-orange-700 disabled:opacity-50"
              >
                {chip}
              </button>
            ))}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="flex items-center gap-2"
        >
          {speechSupported && (
            <button
              type="button"
              onClick={toggleVoiceInput}
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
                listening
                  ? "border-red-300 bg-red-50 text-red-600"
                  : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50"
              }`}
              title="Voice input (STT)"
            >
              {listening ? (
                <MicOff className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
            </button>
          )}

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              token
                ? "Ask Genie to find food, edit cart, or place an order..."
                : "Sign in to start ordering with Genie..."
            }
            className="h-10 flex-1 rounded-xl border border-neutral-200 px-3.5 text-sm outline-none focus:border-orange-500"
          />

          <button
            type="submit"
            disabled={streaming || !input.trim()}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-orange-600 px-4 text-sm font-semibold text-white transition hover:bg-orange-700 disabled:opacity-50"
          >
            {streaming ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>
    </section>
  );
}
