import React, { useState } from 'react';
import { Bot, Loader2, Send, Sparkles, Wrench, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { api } from '../services/api';
import type { ChatMessage } from '../types/geospatial';
import { StatusBadge } from './StatusBadge';

interface AIAssistantDrawerProps {
  open: boolean;
  onClose: () => void;
  center: { lat: number; lon: number };
  cityName: string;
  onMapActions: (actions: Array<Record<string, unknown>>) => void;
}

const SUGGESTIONS = [
  'Find the nearest hospital',
  'Show restaurants within 5 km',
  'Find the fastest route to Delhi Airport',
  'Show areas with heavy traffic',
  'Find schools around Galgotias University',
  'Compare Galgotias University and Sharda University',
];

function renderInlineMarkdown(text: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((line, lineIdx) => {
    const isHeading = line.startsWith('### ');
    const cleanLine = isHeading ? line.slice(4) : line;
    const parts = cleanLine.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
    const rendered = parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={idx} className="font-semibold text-white">{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code key={idx} className="rounded bg-slate-800 px-1 py-0.5 font-mono text-[10px] text-cyan-300">
            {part.slice(1, -1)}
          </code>
        );
      }
      if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
        return <em key={idx} className="italic text-slate-400">{part.slice(1, -1)}</em>;
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });

    return (
      <div key={lineIdx} className={isHeading ? 'font-semibold text-cyan-300 mb-1' : ''}>
        {rendered}
      </div>
    );
  });
}

export const AIAssistantDrawer: React.FC<AIAssistantDrawerProps> = ({
  open,
  onClose,
  center,
  cityName,
  onMapActions,
}) => {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'AI Virtual Twin Copilot online. Ask me to locate places, find nearby emergency/civic facilities, plan OSRM routes, inspect weather/AQI, or check traffic corridors.',
      toolCalls: ['geospatial_ready'],
      dataStatus: 'live',
      timestamp: new Date().toLocaleTimeString(),
    },
  ]);

  const sendQuery = async (text: string) => {
    const clean = text.trim();
    if (!clean || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: clean,
      timestamp: new Date().toLocaleTimeString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const res = await api.aiChat(clean, {
        lat: center.lat,
        lon: center.lon,
        cityName,
      });

      if (res.mapActions?.length) {
        onMapActions(res.mapActions);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          toolCalls: res.toolCalls,
          dataStatus: res.dataStatus,
          timestamp: new Date().toLocaleTimeString(),
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: `Backend geospatial query failed: ${(err as Error).message}`,
          dataStatus: 'unavailable',
          timestamp: new Date().toLocaleTimeString(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 18, scale: 0.98 }}
          transition={{ duration: 0.2 }}
          className="fixed bottom-12 right-4 z-40 w-[390px] max-w-[94vw] h-[540px] max-h-[75vh] hud-panel rounded-2xl flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-cyan-500/15 flex items-center justify-between bg-slate-950/60">
            <div className="flex items-center gap-2">
              <div className="h-7 w-7 rounded-lg bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center">
                <Bot className="h-4 w-4 text-cyan-300" />
              </div>
              <div>
                <div className="text-xs font-semibold text-white">Geospatial AI Assistant</div>
                <div className="text-[10px] font-mono text-slate-400">
                  Tool-grounded · {cityName}
                </div>
              </div>
            </div>
            <button onClick={onClose} className="text-slate-400 hover:text-white p-1">
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[90%] rounded-xl px-3 py-2.5 leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-cyan-500/20 border border-cyan-400/35 text-cyan-50'
                      : 'bg-slate-900/90 border border-slate-800 text-slate-200'
                  }`}
                >
                  {renderInlineMarkdown(m.content)}
                  {m.role === 'assistant' && (m.toolCalls?.length || m.dataStatus) && (
                    <div className="mt-2 pt-2 border-t border-slate-800/80 flex flex-wrap items-center gap-1.5">
                      {m.dataStatus && <StatusBadge status={m.dataStatus} />}
                      {m.toolCalls?.map((t) => (
                        <span
                          key={t}
                          className="inline-flex items-center gap-1 rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-[9px] text-slate-300"
                        >
                          <Wrench className="h-2.5 w-2.5 text-cyan-400" />
                          {t}()
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <span className="mt-1 font-mono text-[9px] text-slate-500">{m.timestamp}</span>
              </div>
            ))}
            {loading && (
              <div className="flex items-center gap-2 text-cyan-300 font-mono text-[11px]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Querying backend geospatial tools...
              </div>
            )}
          </div>

          {/* Quick Prompt Chips */}
          <div className="px-3 py-2 border-t border-slate-800/70 flex gap-1.5 overflow-x-auto">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                onClick={() => sendQuery(s)}
                className="shrink-0 flex items-center gap-1 rounded-full border border-slate-700/80 bg-slate-900/70 px-2.5 py-1 text-[10px] text-slate-300 hover:border-cyan-400/50 hover:text-cyan-200 transition"
              >
                <Sparkles className="h-2.5 w-2.5 text-cyan-400" />
                {s}
              </button>
            ))}
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendQuery(input);
            }}
            className="p-3 border-t border-slate-800 bg-slate-950/70 flex items-center gap-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about routes, hospitals, weather, traffic..."
              className="flex-1 rounded-xl border border-slate-700/80 bg-slate-900/80 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="rounded-xl bg-cyan-500/25 border border-cyan-400/50 p-2 text-cyan-200 hover:bg-cyan-500/35 disabled:opacity-40 transition"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
