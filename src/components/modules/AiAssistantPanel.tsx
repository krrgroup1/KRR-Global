import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  Copy,
  Loader2,
  MessageSquarePlus,
  Printer,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { apiClient } from '../../services/api/apiClient.ts';
import type { PastQuestionItem } from './PastQuestionsPanel.tsx';

interface AiAssistantPanelProps {
  mode: 'student' | 'teacher';
  defaultClassName?: string;
  defaultSubjectName?: string;
  linkedPastQuestion?: PastQuestionItem | null;
  onClearPastQuestion?: () => void;
}

interface ChatSessionItem {
  id: string;
  portalMode: string;
  toolMode: string;
  title: string;
  subjectName: string;
  classLevelName: string;
  pastQuestionId: string;
  updatedAt: string;
}

interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  model?: string;
  latency_ms?: number;
  created_at: string;
}

const STUDENT_MODES = [
  { id: 'tutor', label: 'Explain Topic', hint: 'Ask any concept you want explained step by step...' },
  { id: 'solve_past_question', label: 'Step-by-Step Solver', hint: 'Paste a past exam question or problem to walk through...' },
  { id: 'quiz', label: 'Practice Quiz', hint: 'Enter a topic and class level to generate 5 practice questions...' },
  { id: 'flashcards', label: 'Flashcards', hint: 'Enter a chapter or subject to generate 8 study flashcards...' },
  { id: 'summarize', label: 'Summarize Notes', hint: 'Paste your notes or name a topic to summarize...' },
  { id: 'study_plan', label: 'Study Plan', hint: 'Tell me your exam dates and subjects to build a revision plan...' },
];

const TEACHER_MODES = [
  { id: 'lesson_plan', label: 'Lesson Plan', hint: 'Describe the topic, objectives, and class level for a full lesson plan...' },
  { id: 'scheme_of_work', label: 'Scheme of Work', hint: 'List the term, subject, and units to draft a structured scheme of work...' },
  { id: 'quiz_exam', label: 'Exam / Quiz Builder', hint: 'Specify topic, marks, duration, and sections for a test paper...' },
  { id: 'marking_scheme', label: 'Marking Scheme', hint: 'Paste exam questions to generate a fair marking guide and rubric...' },
  { id: 'worksheet', label: 'Worksheet', hint: 'Describe the skill to practice for a printable student worksheet...' },
  { id: 'explanation_notes', label: 'Class Notes', hint: 'Enter the topic to write clear chalkboard / student handout notes...' },
  { id: 'differentiation', label: 'Differentiated Tasks', hint: 'Enter your objective for Foundation, Core, and Extension tasks...' },
];

// Safe React JSX renderer for AI markdown-lite responses (never uses dangerouslySetInnerHTML)
function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={idx} className="font-semibold text-slate-900">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={idx} className="px-1 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[11px] text-slate-800">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function SafeAiText({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (line.trim().startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      blocks.push(
        <pre key={`code-${i}`} className="bg-slate-900 text-slate-100 text-[11px] font-mono rounded-xl p-3 overflow-x-auto my-2">
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      i++;
      continue;
    }

    if (/^#{1,3}\s+/.test(line)) {
      const level = line.match(/^(#{1,3})/)?.[1].length || 2;
      const text = line.replace(/^#{1,3}\s+/, '');
      blocks.push(
        <div
          key={`h-${i}`}
          className={`font-bold text-slate-900 mt-3 mb-1 ${level === 1 ? 'text-sm' : 'text-xs'}`}
        >
          {renderInline(text)}
        </div>
      );
      i++;
      continue;
    }

    if (/^\s*[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*•]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="list-disc pl-5 space-y-1 my-1.5">
          {items.map((it, idx) => (
            <li key={idx} className="text-xs leading-relaxed text-slate-700">{renderInline(it)}</li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ''));
        i++;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="list-decimal pl-5 space-y-1 my-1.5">
          {items.map((it, idx) => (
            <li key={idx} className="text-xs leading-relaxed text-slate-700">{renderInline(it)}</li>
          ))}
        </ol>
      );
      continue;
    }

    if (!line.trim()) {
      blocks.push(<div key={`sp-${i}`} className="h-1.5" />);
      i++;
      continue;
    }

    blocks.push(
      <p key={`p-${i}`} className="text-xs leading-relaxed text-slate-700">
        {renderInline(line)}
      </p>
    );
    i++;
  }

  return <div className="space-y-0.5">{blocks}</div>;
}

export const AiAssistantPanel: React.FC<AiAssistantPanelProps> = ({
  mode,
  defaultClassName = '',
  defaultSubjectName = '',
  linkedPastQuestion = null,
  onClearPastQuestion,
}) => {
  const modeOptions = mode === 'student' ? STUDENT_MODES : TEACHER_MODES;
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [sessions, setSessions] = useState<ChatSessionItem[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>('');
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [toolMode, setToolMode] = useState<string>(modeOptions[0].id);
  const [language, setLanguage] = useState<'en' | 'fr' | 'bilingual'>('en');
  const [subjectName, setSubjectName] = useState(defaultSubjectName);
  const [classLevelName, setClassLevelName] = useState(defaultClassName);
  const [educationLevel, setEducationLevel] = useState('Secondary');
  const [duration, setDuration] = useState('45 minutes');
  const [prompt, setPrompt] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingSession, setLoadingSession] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const loadSessions = useCallback(async () => {
    try {
      const [statusRes, sessRes] = await Promise.all([
        apiClient.get('/ai/status').catch(() => ({ configured: false })),
        apiClient.get(`/ai/sessions?portalMode=${mode}`).catch(() => ({ sessions: [] })),
      ]);
      setAiConfigured(Boolean(statusRes?.configured));
      setSessions(sessRes?.sessions || []);
    } catch {
      setSessions([]);
    }
  }, [mode]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  // Pre-fill context when student clicks "Study with AI" on a past question
  useEffect(() => {
    if (linkedPastQuestion && mode === 'student') {
      setActiveSessionId('');
      setMessages([]);
      setToolMode('solve_past_question');
      if (linkedPastQuestion.subjectName) setSubjectName(linkedPastQuestion.subjectName);
      if (linkedPastQuestion.classLevelName) setClassLevelName(linkedPastQuestion.classLevelName);
      setPrompt(
        `Help me study for "${linkedPastQuestion.title}" (${linkedPastQuestion.examType} ${linkedPastQuestion.examYear}). Give me a key topic revision checklist, common exam mistakes to avoid, and 3 practice questions to test myself.`
      );
    }
  }, [linkedPastQuestion, mode]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const handleOpenSession = async (id: string) => {
    setLoadingSession(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.get(`/ai/sessions/${encodeURIComponent(id)}`);
      setActiveSessionId(id);
      setMessages(res.messages || []);
      if (res.session?.toolMode) setToolMode(res.session.toolMode);
      if (res.session?.subjectName) setSubjectName(res.session.subjectName);
      if (res.session?.classLevelName) setClassLevelName(res.session.classLevelName);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load conversation.');
    } finally {
      setLoadingSession(false);
    }
  };

  const handleNewChat = () => {
    setActiveSessionId('');
    setMessages([]);
    setErrorMsg(null);
    if (onClearPastQuestion) onClearPastQuestion();
  };

  const handleDeleteSession = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await apiClient.delete(`/ai/sessions/${encodeURIComponent(id)}`);
      setSessions((prev) => prev.filter((s) => s.id !== id));
      if (activeSessionId === id) {
        setActiveSessionId('');
        setMessages([]);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not delete conversation.');
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = prompt.trim();
    if (!clean || sending) return;

    setErrorMsg(null);
    setSending(true);
    const optimisticUser: ChatMessageItem = {
      id: `tmp-${Date.now()}`,
      role: 'user',
      content: clean,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);
    setPrompt('');

    try {
      const endpoint = mode === 'student' ? '/ai/student-study' : '/ai/teacher-prep';
      const payload =
        mode === 'student'
          ? {
              sessionId: activeSessionId || undefined,
              toolMode,
              language,
              subjectName: subjectName.trim() || undefined,
              classLevelName: classLevelName.trim() || undefined,
              pastQuestionId: linkedPastQuestion?.id || undefined,
              message: clean,
            }
          : {
              sessionId: activeSessionId || undefined,
              toolMode,
              language,
              subjectName: subjectName.trim() || undefined,
              classLevelName: classLevelName.trim() || undefined,
              educationLevel,
              duration,
              message: clean,
            };

      const res = await apiClient.post(endpoint, payload);
      setActiveSessionId(res.sessionId);
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimisticUser.id),
        res.userMessage,
        res.assistantMessage,
      ]);
      void loadSessions();
    } catch (err: any) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
      setPrompt(clean);
      setErrorMsg(err?.message || 'Unable to get an AI response right now.');
    } finally {
      setSending(false);
    }
  };

  const handleCopy = async (msg: ChatMessageItem) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      window.setTimeout(() => setCopiedId((cur) => (cur === msg.id ? null : cur)), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const currentModeObj = modeOptions.find((m) => m.id === toolMode) || modeOptions[0];

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[620px]">
      {/* History Sidebar */}
      <aside className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50 flex flex-col">
        <div className="p-4 border-b border-slate-200 space-y-2.5">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-700" />
            <h2 className="text-sm font-bold text-slate-900">
              {mode === 'student' ? 'AI Study Tutor' : 'AI Lesson Prep'}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleNewChat}
            className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            <span>{mode === 'student' ? 'New Study Session' : 'New Lesson Prep'}</span>
          </button>
        </div>

        <div className="p-2 space-y-1 overflow-y-auto max-h-[260px] lg:max-h-[520px] flex-1">
          <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Saved History ({sessions.length})
          </div>
          {sessions.length === 0 ? (
            <p className="px-2 py-4 text-xs text-slate-500">
              Your conversations will be saved here automatically.
            </p>
          ) : (
            sessions.map((s) => (
              <div
                key={s.id}
                onClick={() => handleOpenSession(s.id)}
                className={`group flex items-start justify-between gap-2 p-2.5 rounded-xl cursor-pointer transition-colors ${
                  activeSessionId === s.id
                    ? 'bg-indigo-100/80 text-indigo-950 border border-indigo-200'
                    : 'hover:bg-white text-slate-700 border border-transparent'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{s.title}</div>
                  <div className="text-[10px] text-slate-500 truncate mt-0.5">
                    {s.subjectName || s.toolMode.replace(/_/g, ' ')} · {String(s.updatedAt || '').slice(0, 10)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => handleDeleteSession(s.id, e)}
                  className="p-1 text-slate-400 hover:text-rose-600 opacity-70 group-hover:opacity-100 cursor-pointer"
                  title="Delete conversation"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </aside>

      {/* Main Chat Studio */}
      <div className="lg:col-span-9 flex flex-col">
        {/* Top Controls Bar */}
        <div className="p-4 border-b border-slate-200 space-y-3 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {modeOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setToolMode(opt.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                    toolMode === opt.id
                      ? 'bg-indigo-700 text-white border-indigo-700'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <input
              type="text"
              value={subjectName}
              onChange={(e) => setSubjectName(e.target.value)}
              placeholder="Subject (e.g. Physics)"
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              value={classLevelName}
              onChange={(e) => setClassLevelName(e.target.value)}
              placeholder="Class (e.g. Form 5 / Primary 6)"
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
            />
            {mode === 'teacher' ? (
              <select
                value={educationLevel}
                onChange={(e) => setEducationLevel(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="Nursery">Nursery</option>
                <option value="Primary">Primary</option>
                <option value="Secondary">Secondary (General)</option>
                <option value="Secondary Technical">Secondary (Technical)</option>
              </select>
            ) : (
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as any)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="en">English</option>
                <option value="fr">Français</option>
                <option value="bilingual">Bilingual EN / FR</option>
              </select>
            )}
            {mode === 'teacher' ? (
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  placeholder="45 min"
                  className="w-full min-w-0 px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as any)}
                  className="px-2 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="en">EN</option>
                  <option value="fr">FR</option>
                  <option value="bilingual">EN/FR</option>
                </select>
              </div>
            ) : (
              <div className="text-[11px] text-slate-500 flex items-center justify-end px-1">
                {aiConfigured === false ? 'Setup required' : aiConfigured ? 'Live AI ready' : 'Checking AI...'}
              </div>
            )}
          </div>

          {aiConfigured === false && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                The AI service requires <code className="font-mono font-semibold">GEMINI_API_KEY</code> to be set in the server environment or Super Admin AI settings before live answers can be generated.
              </span>
            </div>
          )}

          {linkedPastQuestion && mode === 'student' && (
            <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-between gap-2 text-xs text-indigo-900">
              <div className="flex items-center gap-2 min-w-0">
                <BookOpen className="w-4 h-4 shrink-0" />
                <span className="truncate font-semibold">
                  Linked Past Paper: {linkedPastQuestion.title} ({linkedPastQuestion.examType} {linkedPastQuestion.examYear})
                </span>
              </div>
              {onClearPastQuestion && (
                <button type="button" onClick={onClearPastQuestion} className="p-1 hover:bg-indigo-100 rounded cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Messages Thread */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/40 max-h-[430px]">
          {loadingSession ? (
            <div className="py-12 text-center text-xs text-slate-500">Loading conversation...</div>
          ) : messages.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-3 max-w-lg mx-auto">
              <Sparkles className="w-9 h-9 text-indigo-600 mx-auto" />
              <h3 className="text-base font-bold text-slate-900">
                {mode === 'student'
                  ? 'Ask anything about your studies & exams'
                  : 'Prepare lessons, exams, and notes in seconds'}
              </h3>
              <p className="text-xs text-slate-600">
                {mode === 'student'
                  ? 'Select a mode above—explain a difficult concept, solve a past exam question step by step, create practice quizzes, or build flashcards.'
                  : 'Select a teaching tool above—generate structured lesson plans, schemes of work, exam papers, marking schemes, or differentiated worksheets.'}
              </p>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-4 py-3 border ${
                    m.role === 'user'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-800 border-slate-200 shadow-sm'
                  }`}
                >
                  {m.role === 'user' ? (
                    <p className="text-xs whitespace-pre-wrap leading-relaxed">{m.content}</p>
                  ) : (
                    <div className="space-y-2">
                      <SafeAiText content={m.content} />
                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[10px] text-slate-400">
                        <span>{m.model || 'AI'}</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(m)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-slate-100 text-slate-600 font-semibold cursor-pointer"
                        >
                          {copiedId === m.id ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedId === m.id ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
          {sending && (
            <div className="flex justify-start">
              <div className="rounded-2xl px-4 py-3 bg-white border border-slate-200 text-xs text-slate-600 inline-flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                <span>Thinking...</span>
              </div>
            </div>
          )}
          <div ref={scrollEndRef} />
        </div>

        {errorMsg && (
          <div className="mx-4 mt-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-center justify-between gap-2">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg(null)} className="font-bold cursor-pointer">✕</button>
          </div>
        )}

        {/* Prompt Input */}
        <form onSubmit={handleSend} className="p-4 border-t border-slate-200 bg-white flex flex-col sm:flex-row gap-2">
          <textarea
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSend(e);
              }
            }}
            placeholder={currentModeObj.hint}
            className="flex-1 border border-slate-300 rounded-xl px-3 py-2 text-xs resize-none focus:outline-none focus:border-indigo-500"
          />
          <button
            type="submit"
            disabled={sending || !prompt.trim()}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50 shrink-0"
          >
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span>Send</span>
          </button>
        </form>
      </div>
    </div>
  );
};
