import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  Copy,
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  MessageSquarePlus,
  Paperclip,
  Printer,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiClient, getApiAuthToken, getApiBaseUrl } from '../../services/api/apiClient.ts';
import { SafeMarkdown } from '../common/SafeMarkdown.tsx';
import { MinesecProgressionPanel } from './MinesecProgressionPanel.tsx';
import { downloadApiBlob, fetchApiBlob, printHtmlInHiddenIframe } from '../../utils/documentExport.ts';
import type { PastQuestionItem } from './PastQuestionsPanel.tsx';

type AiExportFmt = 'pdf' | 'pdf_handout' | 'pdf_landscape' | 'docx' | 'html' | 'csv' | 'md' | 'txt';

const AI_EXPORT_OPTIONS: Array<{ fmt: AiExportFmt; label: string; group: string }> = [
  { fmt: 'pdf', label: 'PDF Document (A4 Portrait)', group: 'PDF' },
  { fmt: 'pdf_handout', label: 'PDF Compact Handout', group: 'PDF' },
  { fmt: 'pdf_landscape', label: 'PDF Wide / Tables (Landscape)', group: 'PDF' },
  { fmt: 'docx', label: 'Microsoft Word (.docx)', group: 'Office' },
  { fmt: 'html', label: 'Standalone Web / Print (.html)', group: 'Other' },
  { fmt: 'csv', label: 'Spreadsheet Tables (.csv)', group: 'Other' },
  { fmt: 'md', label: 'Markdown Source (.md)', group: 'Other' },
  { fmt: 'txt', label: 'Plain Text (.txt)', group: 'Other' },
];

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
  streaming?: boolean;
}

interface StarterPrompt {
  label: string;
  toolMode: string;
  text: string;
}

interface PendingAttachment {
  localId: string;
  serverId?: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  status: 'uploading' | 'ready' | 'ocr_required' | 'unsupported' | 'corrupted' | 'password_protected' | 'failed';
  note?: string;
  cloudStored?: boolean;
  storageNotice?: string;
  requiresInlineBinary?: boolean;
  base64Content?: string;
}

const ACCEPTED_AI_EXTENSIONS =
  '.pdf,.doc,.docx,.txt,.csv,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png,.webp';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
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

const STUDENT_STARTERS: StarterPrompt[] = [
  {
    label: 'Explain quadratic equations simply',
    toolMode: 'tutor',
    text: 'Explain how to solve quadratic equations step by step with one easy example and one exam-style example.',
  },
  {
    label: '5-question Biology practice quiz',
    toolMode: 'quiz',
    text: 'Create a 5-question practice quiz on photosynthesis and plant nutrition with an answer key at the end.',
  },
  {
    label: '8 revision flashcards on electricity',
    toolMode: 'flashcards',
    text: 'Generate 8 concise flashcards covering Ohm’s Law, current, voltage, resistance, and electrical power.',
  },
  {
    label: 'Build a 7-day exam revision plan',
    toolMode: 'study_plan',
    text: 'Build a realistic 7-day revision timetable for Mathematics, Physics, Chemistry, English, and French (2 hours per day).',
  },
];

const TEACHER_STARTERS: StarterPrompt[] = [
  {
    label: '45-min Lesson Plan: Fractions',
    toolMode: 'lesson_plan',
    text: 'Prepare a complete 45-minute lesson plan on adding and subtracting fractions with unlike denominators, including timing, examples, and homework.',
  },
  {
    label: '20-mark Quiz + Marking Guide',
    toolMode: 'quiz_exam',
    text: 'Draft a 20-mark class quiz (Section A MCQ + Section B structured problems) on Newton’s Laws of Motion with a complete marking guide.',
  },
  {
    label: '10-week Scheme of Work',
    toolMode: 'scheme_of_work',
    text: 'Create a 10-week Term 1 Scheme of Work for English Language covering grammar, comprehension, composition, and oral communication.',
  },
  {
    label: 'Tiered Worksheet: Photosynthesis',
    toolMode: 'differentiation',
    text: 'Provide differentiated classroom tasks on photosynthesis for Foundation, Core, and Extension learner groups.',
  },
];

// Rich Markdown rendering is delegated to SafeMarkdown (react-markdown + remark-gfm, HTML disabled)

export const AiAssistantPanel: React.FC<AiAssistantPanelProps> = ({
  mode,
  defaultClassName = '',
  defaultSubjectName = '',
  linkedPastQuestion = null,
  onClearPastQuestion,
}) => {
  const modeOptions = mode === 'student' ? STUDENT_MODES : TEACHER_MODES;
  const starterPrompts = mode === 'student' ? STUDENT_STARTERS : TEACHER_STARTERS;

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
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [historyNotice, setHistoryNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [responseLength, setResponseLength] = useState<'concise' | 'standard' | 'detailed'>('standard');
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [teacherTab, setTeacherTab] = useState<'chat' | 'minesec_progression'>('chat');
  const [openExportMenu, setOpenExportMenu] = useState<string | null>(null);
  const [exportingKey, setExportingKey] = useState<string | null>(null);

  const subjectEditedRef = useRef(false);
  const classEditedRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const uploadControllersRef = useRef<Map<string, AbortController>>(new Map());
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  // Keep context fields synchronized if parent portal loads class/subject asynchronously
  useEffect(() => {
    if (!subjectEditedRef.current && defaultSubjectName) {
      setSubjectName(defaultSubjectName);
    }
  }, [defaultSubjectName]);

  useEffect(() => {
    if (!classEditedRef.current && defaultClassName) {
      setClassLevelName(defaultClassName);
    }
  }, [defaultClassName]);

  // Cancel any in-flight stream on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom < 180 || behavior === 'auto') {
      el.scrollTo({ top: el.scrollHeight, behavior });
    }
  }, []);

  const loadSessions = useCallback(async () => {
    const [statusResult, sessResult] = await Promise.allSettled([
      apiClient.get('/ai/status'),
      apiClient.get(`/ai/sessions?portalMode=${mode}`),
    ]);

    if (statusResult.status === 'fulfilled' && typeof statusResult.value?.configured === 'boolean') {
      setAiConfigured(statusResult.value.configured);
    }
    if (sessResult.status === 'fulfilled') {
      setSessions(sessResult.value?.sessions || []);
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
      if (linkedPastQuestion.subjectName) {
        subjectEditedRef.current = true;
        setSubjectName(linkedPastQuestion.subjectName);
      }
      if (linkedPastQuestion.classLevelName) {
        classEditedRef.current = true;
        setClassLevelName(linkedPastQuestion.classLevelName);
      }
      setPrompt(
        `Help me study for "${linkedPastQuestion.title}" (${linkedPastQuestion.examType} ${linkedPastQuestion.examYear}). Give me a key topic revision checklist, common exam mistakes to avoid, and 3 practice questions to test myself.`
      );
    }
  }, [linkedPastQuestion, mode]);

  useEffect(() => {
    scrollToBottom('smooth');
  }, [messages, sending, scrollToBottom]);

  const handleOpenSession = async (id: string) => {
    abortControllerRef.current?.abort();
    setSending(false);
    setLoadingSession(true);
    setErrorMsg(null);
    setLastFailedPrompt(null);
    setHistoryNotice(null);
    try {
      const res = await apiClient.get(`/ai/sessions/${encodeURIComponent(id)}`);
      setActiveSessionId(id);
      setMessages(res.messages || []);
      if (res.session?.toolMode) setToolMode(res.session.toolMode);
      if (res.session?.subjectName) setSubjectName(res.session.subjectName);
      if (res.session?.classLevelName) setClassLevelName(res.session.classLevelName);
      requestAnimationFrame(() => scrollToBottom('auto'));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load conversation.');
    } finally {
      setLoadingSession(false);
    }
  };

  const handleNewChat = () => {
    abortControllerRef.current?.abort();
    setSending(false);
    setActiveSessionId('');
    setMessages([]);
    setErrorMsg(null);
    setLastFailedPrompt(null);
    setHistoryNotice(null);
    if (onClearPastQuestion) onClearPastQuestion();
  };

  const handleStopStreaming = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setSending(false);
    setMessages((prev) =>
      prev
        .map((m) => (m.streaming ? { ...m, streaming: false } : m))
        .filter((m) => !(m.role === 'assistant' && !m.content.trim()))
    );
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

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).slice(0, Math.max(0, 5 - attachments.length));
    if (files.length === 0) {
      if (attachments.length >= 5) setErrorMsg('You can attach up to 5 files per message.');
      return;
    }
    setErrorMsg(null);

    for (const file of files) {
      if (file.size > 10 * 1024 * 1024) {
        setErrorMsg(`"${file.name}" exceeds the 10 MB upload limit.`);
        continue;
      }

      const localId = `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const controller = new AbortController();
      uploadControllersRef.current.set(localId, controller);

      setAttachments((prev) => [
        ...prev,
        {
          localId,
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          fileSize: file.size,
          status: 'uploading',
          note: 'Validating & extracting text...',
        },
      ]);

      try {
        const base64Content = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Could not read file.'));
          reader.readAsDataURL(file);
        });

        const token = getApiAuthToken();
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (token) headers.Authorization = `Bearer ${token}`;

        const resp = await fetch(`${getApiBaseUrl()}/ai/attachments`, {
          method: 'POST',
          headers,
          signal: controller.signal,
          body: JSON.stringify({
            portalMode: mode,
            sessionId: activeSessionId || undefined,
            fileName: file.name,
            mimeType: file.type || '',
            base64Content,
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(data?.error || 'Upload failed.');
        }

        const att = data.attachment;
        const attIsPdf = String(att.mimeType || file.type || '').toLowerCase().includes('pdf');
        const needsInlineFallback =
          Boolean(att.requiresInlineBinary) ||
          !att.id ||
          (!att.cloudStored &&
            attIsPdf &&
            att.extractionStatus !== 'password_protected' &&
            att.extractionStatus !== 'ready');
        setAttachments((prev) =>
          prev.map((item) =>
            item.localId === localId
              ? {
                  ...item,
                  serverId: att.id || undefined,
                  fileName: att.fileName,
                  mimeType: att.mimeType,
                  fileSize: att.fileSize,
                  status: att.extractionStatus || 'ready',
                  note: att.extractionNote,
                  cloudStored: Boolean(att.cloudStored),
                  storageNotice: att.storageNotice || '',
                  requiresInlineBinary: needsInlineFallback,
                  base64Content: needsInlineFallback ? base64Content : undefined,
                }
              : item
          )
        );
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          setAttachments((prev) => prev.filter((item) => item.localId !== localId));
        } else {
          setAttachments((prev) =>
            prev.map((item) =>
              item.localId === localId
                ? { ...item, status: 'failed', note: err?.message || 'Upload failed.' }
                : item
            )
          );
        }
      } finally {
        uploadControllersRef.current.delete(localId);
      }
    }
  };

  const handleRemoveAttachment = async (att: PendingAttachment) => {
    const activeCtrl = uploadControllersRef.current.get(att.localId);
    if (activeCtrl) {
      activeCtrl.abort();
      uploadControllersRef.current.delete(att.localId);
    }
    setAttachments((prev) => prev.filter((item) => item.localId !== att.localId));
    if (att.serverId) {
      await apiClient.delete(`/ai/attachments/${encodeURIComponent(att.serverId)}`).catch(() => {});
    }
  };

  const sendMessage = useCallback(
    async (rawText: string, overrideToolMode?: string) => {
      const clean = rawText.trim();
      const readyAttachments = attachments.filter((a) => a.status !== 'uploading' && a.status !== 'failed');
      if ((!clean && readyAttachments.length === 0) || sending) return;
      if (attachments.some((a) => a.status === 'uploading')) {
        setErrorMsg('Please wait for file uploads to finish before sending.');
        return;
      }
      const effectivePrompt =
        clean || `Please analyze and summarize the attached file(s): ${readyAttachments.map((a) => a.fileName).join(', ')}.`;

      const effectiveToolMode = overrideToolMode || toolMode;
      if (overrideToolMode && overrideToolMode !== toolMode) {
        setToolMode(overrideToolMode);
      }

      setErrorMsg(null);
      setLastFailedPrompt(null);
      setHistoryNotice(null);
      setSending(true);

      const userTmpId = `tmp-u-${Date.now()}`;
      const botTmpId = `tmp-a-${Date.now()}`;
      const nowIso = new Date().toISOString();

      const optimisticUser: ChatMessageItem = {
        id: userTmpId,
        role: 'user',
        content:
          readyAttachments.length > 0
            ? `${effectivePrompt}\n\n[Attached: ${readyAttachments.map((a) => a.fileName).join(', ')}]`
            : effectivePrompt,
        created_at: nowIso,
      };
      const optimisticBot: ChatMessageItem = {
        id: botTmpId,
        role: 'assistant',
        content: '',
        created_at: nowIso,
        streaming: true,
      };

      setMessages((prev) => [...prev, optimisticUser, optimisticBot]);
      setPrompt('');
      const attachmentIds = readyAttachments.map((a) => a.serverId).filter(Boolean) as string[];
      const inlineAttachments = readyAttachments
        .filter((a) => a.base64Content && (a.requiresInlineBinary || !a.serverId))
        .map((a) => ({
          fileName: a.fileName,
          mimeType: a.mimeType,
          base64Content: a.base64Content,
        }));
      setAttachments([]);
      requestAnimationFrame(() => scrollToBottom('auto'));

      const controller = new AbortController();
      abortControllerRef.current = controller;

      let receivedAnyDelta = false;
      let streamedText = '';

      try {
        const endpoint = mode === 'student' ? '/ai/student-study' : '/ai/teacher-prep';
        const payload =
          mode === 'student'
            ? {
                sessionId: activeSessionId || undefined,
                toolMode: effectiveToolMode,
                language,
                responseLength,
                subjectName: subjectName.trim() || undefined,
                classLevelName: classLevelName.trim() || undefined,
                pastQuestionId: linkedPastQuestion?.id || undefined,
                attachmentIds,
                inlineAttachments,
                message: effectivePrompt,
                stream: true,
              }
            : {
                sessionId: activeSessionId || undefined,
                toolMode: effectiveToolMode,
                language,
                responseLength,
                subjectName: subjectName.trim() || undefined,
                classLevelName: classLevelName.trim() || undefined,
                educationLevel,
                duration,
                attachmentIds,
                inlineAttachments,
                message: effectivePrompt,
                stream: true,
              };

        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream, application/json',
        };
        const token = getApiAuthToken();
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }

        const res = await fetch(`${getApiBaseUrl()}${endpoint}`, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        const contentType = (res.headers.get('content-type') || '').toLowerCase();

        // Standard JSON error or non-stream fallback
        if (!res.ok) {
          let errText = 'Unable to get an AI response right now.';
          if (contentType.includes('application/json')) {
            const errJson = await res.json().catch(() => null);
            errText = errJson?.error || errText;
          } else {
            const raw = await res.text().catch(() => '');
            if (raw.trim()) errText = raw.trim().slice(0, 260);
          }
          throw new Error(errText);
        }

        if (contentType.includes('application/json')) {
          const data = await res.json();
          setActiveSessionId(data.sessionId || activeSessionId);
          setAiConfigured(true);
          if (data.historySaved === false) {
            setHistoryNotice('Reply generated. Chat history could not be saved to the database right now.');
          }
          setMessages((prev) => [
            ...prev.filter((m) => m.id !== userTmpId && m.id !== botTmpId),
            data.userMessage || optimisticUser,
            data.assistantMessage || {
              id: botTmpId,
              role: 'assistant',
              content: data.reply || '',
              model: data.model,
              latency_ms: data.latencyMs,
              created_at: new Date().toISOString(),
            },
          ]);
          void loadSessions();
          return;
        }

        if (!res.body) {
          throw new Error('Streaming is not supported by this browser. Please try again.');
        }

        // Parse Server-Sent Events stream incrementally
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let completedPayload: any = null;

        const processLine = (line: string) => {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) return;
          const jsonStr = trimmed.slice(5).trim();
          if (!jsonStr || jsonStr === '[DONE]') return;

          let evt: any;
          try {
            evt = JSON.parse(jsonStr);
          } catch {
            return;
          }

          if (evt.type === 'delta' && typeof evt.text === 'string' && evt.text.length > 0) {
            receivedAnyDelta = true;
            streamedText += evt.text;
            setMessages((prev) =>
              prev.map((m) => (m.id === botTmpId ? { ...m, content: streamedText } : m))
            );
          } else if (evt.type === 'done') {
            completedPayload = evt;
          } else if (evt.type === 'error') {
            throw new Error(evt.error || 'Unable to reach the AI service right now.');
          }
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() || '';
          for (const line of lines) {
            processLine(line);
          }
        }
        if (buffer.trim()) {
          processLine(buffer);
        }

        if (completedPayload) {
          setActiveSessionId(completedPayload.sessionId || activeSessionId);
          setAiConfigured(true);
          if (completedPayload.historySaved === false) {
            setHistoryNotice('Reply generated. Chat history could not be saved to the database right now.');
          }
          setMessages((prev) => [
            ...prev.filter((m) => m.id !== userTmpId && m.id !== botTmpId),
            completedPayload.userMessage || optimisticUser,
            completedPayload.assistantMessage || {
              id: botTmpId,
              role: 'assistant',
              content: completedPayload.reply || streamedText,
              model: completedPayload.model,
              latency_ms: completedPayload.latencyMs,
              created_at: new Date().toISOString(),
            },
          ]);
          void loadSessions();
        } else if (receivedAnyDelta && streamedText.trim()) {
          // Stream ended right after delivering complete text
          setMessages((prev) =>
            prev.map((m) => (m.id === botTmpId ? { ...m, content: streamedText, streaming: false } : m))
          );
        } else {
          throw new Error('The AI service returned an empty response. Please try again.');
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          setMessages((prev) =>
            prev
              .map((m) => (m.id === botTmpId ? { ...m, streaming: false } : m))
              .filter((m) => !(m.id === botTmpId && !m.content.trim()))
          );
          return;
        }

        const friendlyMsg = err?.message || 'Unable to get an AI response right now.';
        setErrorMsg(friendlyMsg);
        setLastFailedPrompt(clean);

        if (receivedAnyDelta && streamedText.trim()) {
          setMessages((prev) =>
            prev.map((m) => (m.id === botTmpId ? { ...m, content: streamedText, streaming: false } : m))
          );
        } else {
          setMessages((prev) => prev.filter((m) => m.id !== userTmpId && m.id !== botTmpId));
          setPrompt(clean);
        }
      } finally {
        abortControllerRef.current = null;
        setSending(false);
      }
    },
    [
      activeSessionId,
      attachments,
      classLevelName,
      duration,
      educationLevel,
      language,
      linkedPastQuestion?.id,
      loadSessions,
      mode,
      responseLength,
      scrollToBottom,
      sending,
      subjectName,
      toolMode,
    ]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendMessage(prompt);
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

  const buildThreadMarkdown = (): string => {
    return messages
      .filter((m) => m.content.trim())
      .map((m) => {
        const header = m.role === 'user' ? '### Prompt' : '### AI Response';
        return `${header}\n\n${m.content}`;
      })
      .join('\n\n---\n\n');
  };

  const getExportTitle = (singleMsg?: ChatMessageItem): string => {
    const active = sessions.find((s) => s.id === activeSessionId);
    const base =
      active?.title ||
      [subjectName, classLevelName, mode === 'teacher' ? 'Lesson Material' : 'Study Notes']
        .filter(Boolean)
        .join(' — ');
    if (singleMsg) {
      const firstHeading = singleMsg.content.match(/^#{1,3}\s+(.+)$/m)?.[1]?.trim();
      return (firstHeading || base || 'AI Response').slice(0, 140);
    }
    return (base || (mode === 'teacher' ? 'AI Lesson Preparation' : 'AI Study Guide')).slice(0, 140);
  };

  const handleExportContent = async (
    targetKey: string,
    format: AiExportFmt,
    singleMsg?: ChatMessageItem
  ) => {
    const content = singleMsg ? singleMsg.content : buildThreadMarkdown();
    if (!content.trim()) return;
    setOpenExportMenu(null);
    setExportingKey(targetKey);
    setErrorMsg(null);
    try {
      const title = getExportTitle(singleMsg);
      const ext = format.startsWith('pdf') ? 'pdf' : format;
      await downloadApiBlob('/ai/export', {
        method: 'POST',
        body: {
          title,
          content,
          format,
          mode,
          subjectName,
          classLevelName,
          language,
        },
        fallbackFilename: `ai-export.${ext}`,
      });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to export document right now.');
    } finally {
      setExportingKey(null);
    }
  };

  const handlePrintContent = async (targetKey: string, singleMsg?: ChatMessageItem) => {
    const content = singleMsg ? singleMsg.content : buildThreadMarkdown();
    if (!content.trim()) return;
    setOpenExportMenu(null);
    setExportingKey(targetKey);
    setErrorMsg(null);
    try {
      const { blob } = await fetchApiBlob('/ai/export', {
        method: 'POST',
        body: {
          title: getExportTitle(singleMsg),
          content,
          format: 'html',
          mode,
          subjectName,
          classLevelName,
          language,
        },
        fallbackFilename: 'print.html',
      });
      const html = await blob.text();
      printHtmlInHiddenIframe(html);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to prepare printable view.');
    } finally {
      setExportingKey(null);
    }
  };

  const renderExportDropdown = (menuKey: string, singleMsg?: ChatMessageItem, compact = false) => {
    const isOpen = openExportMenu === menuKey;
    const isBusy = exportingKey === menuKey;
    const disabled = isBusy || (!singleMsg && !messages.some((m) => m.content.trim()));
    return (
      <div className="relative">
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpenExportMenu(isOpen ? null : menuKey)}
          className={
            compact
              ? 'inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-slate-100 text-slate-600 font-semibold cursor-pointer disabled:opacity-40'
              : 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-40'
          }
        >
          {isBusy ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <Download className="w-3 h-3" />
          )}
          <span>{compact ? 'Export' : 'Export / Print'}</span>
          <ChevronDown className="w-3 h-3" />
        </button>

        {isOpen && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setOpenExportMenu(null)} />
            <div className="absolute right-0 mt-1.5 z-40 w-60 rounded-xl border border-slate-200 bg-white shadow-xl py-1.5 text-left">
              <button
                type="button"
                onClick={() => void handlePrintContent(menuKey, singleMsg)}
                className="w-full px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-indigo-50 flex items-center gap-2 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-indigo-700" />
                <span>Print Now (Clean Layout)</span>
              </button>
              <div className="my-1 border-t border-slate-100" />
              {AI_EXPORT_OPTIONS.map((opt) => (
                <button
                  key={opt.fmt}
                  type="button"
                  onClick={() => void handleExportContent(menuKey, opt.fmt, singleMsg)}
                  className="w-full px-3 py-1.5 text-[11px] text-slate-700 hover:bg-slate-50 hover:text-indigo-800 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span>{opt.label}</span>
                  <span className="text-[9px] uppercase font-bold text-slate-400">{opt.group}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    );
  };

  const currentModeObj = modeOptions.find((m) => m.id === toolMode) || modeOptions[0];

  if (mode === 'teacher' && teacherTab === 'minesec_progression') {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden min-h-[640px]">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 bg-white border border-slate-200 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setTeacherTab('chat')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI Lesson Chat</span>
            </button>
            <button
              type="button"
              onClick={() => setTeacherTab('minesec_progression')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-700 text-white cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>MINESEC Progression Sheets</span>
            </button>
          </div>
          <span className="text-[11px] font-medium text-slate-500">
            Official 3-Term · 6-Sequence Cameroon MINESEC Calendar
          </span>
        </div>
        <MinesecProgressionPanel
          defaultClassName={classLevelName || defaultClassName}
          defaultSubjectName={subjectName || defaultSubjectName}
        />
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[640px]">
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

        <div className="p-2 space-y-1 overflow-y-auto max-h-[240px] lg:max-h-[540px] flex-1">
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
          {mode === 'teacher' && (
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setTeacherTab('chat')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-700 text-white cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>AI Lesson Chat</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTeacherTab('minesec_progression')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-slate-700 hover:bg-white cursor-pointer"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span>MINESEC Progression Sheets</span>
                </button>
              </div>
              <span className="text-[11px] text-slate-500">
                Export any reply to PDF, Word (.docx), HTML, CSV, MD, or TXT
              </span>
            </div>
          )}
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
            {renderExportDropdown('header-thread', undefined, false)}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <input
              type="text"
              value={subjectName}
              onChange={(e) => {
                subjectEditedRef.current = true;
                setSubjectName(e.target.value);
              }}
              placeholder="Subject (e.g. Physics)"
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              value={classLevelName}
              onChange={(e) => {
                classEditedRef.current = true;
                setClassLevelName(e.target.value);
              }}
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
                  title="Response language"
                >
                  <option value="en">EN</option>
                  <option value="fr">FR</option>
                  <option value="bilingual">EN/FR</option>
                </select>
                <select
                  value={responseLength}
                  onChange={(e) => setResponseLength(e.target.value as any)}
                  className="px-2 py-1.5 border border-slate-300 rounded-lg bg-white"
                  title="Response length"
                >
                  <option value="concise">Short</option>
                  <option value="standard">Balanced</option>
                  <option value="detailed">Detailed</option>
                </select>
              </div>
            ) : (
              <div className="flex items-center justify-end gap-2">
                <select
                  value={responseLength}
                  onChange={(e) => setResponseLength(e.target.value as any)}
                  className="px-2 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
                  title="Response length"
                >
                  <option value="concise">Short Answer</option>
                  <option value="standard">Balanced</option>
                  <option value="detailed">Detailed Guide</option>
                </select>
              </div>
            )}
          </div>

          {aiConfigured === false && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                The AI service is not configured on this server yet. Please contact your Platform Super Administrator to activate it.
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
        <div
          ref={scrollContainerRef}
          className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/40 min-h-[340px] max-h-[58vh]"
        >
          {loadingSession ? (
            <div className="py-12 text-center text-xs text-slate-500">Loading conversation...</div>
          ) : messages.length === 0 ? (
            <div className="py-8 px-4 text-center space-y-4 max-w-2xl mx-auto">
              <Sparkles className="w-9 h-9 text-indigo-600 mx-auto" />
              <div className="space-y-1.5">
                <h3 className="text-base font-bold text-slate-900">
                  {mode === 'student'
                    ? 'Ask anything about your studies & exams'
                    : 'Prepare lessons, exams, and notes in seconds'}
                </h3>
                <p className="text-xs text-slate-600">
                  {mode === 'student'
                    ? 'Pick a quick starter below or type your own question to get clear, step-by-step answers.'
                    : 'Pick a quick starter below or describe your lesson, class, and topic to generate ready-to-teach material.'}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left pt-2">
                {starterPrompts.map((starter) => (
                  <button
                    key={starter.label}
                    type="button"
                    disabled={sending}
                    onClick={() => void sendMessage(starter.text, starter.toolMode)}
                    className="p-3 rounded-xl bg-white border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <div className="text-xs font-semibold text-slate-900">{starter.label}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{starter.text}</div>
                  </button>
                ))}
              </div>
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
                  ) : m.streaming && !m.content ? (
                    <div className="inline-flex items-center gap-2 text-xs text-slate-600">
                      <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                      <span>Preparing your answer...</span>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <SafeMarkdown content={m.content} />
                      {m.streaming ? (
                        <div className="inline-flex items-center gap-1.5 text-[10px] text-indigo-600 font-semibold pt-1">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Writing...</span>
                        </div>
                      ) : (
                        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
                          <span>
                            {m.model || 'AI'}
                            {m.latency_ms ? ` · ${(m.latency_ms / 1000).toFixed(1)}s` : ''}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleCopy(m)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-slate-100 text-slate-600 font-semibold cursor-pointer"
                            >
                              {copiedId === m.id ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                              <span>{copiedId === m.id ? 'Copied' : 'Copy'}</span>
                            </button>
                            {renderExportDropdown(`msg-${m.id}`, m, true)}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {historyNotice && (
          <div className="mx-4 mt-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-center justify-between gap-2">
            <span>{historyNotice}</span>
            <button type="button" onClick={() => setHistoryNotice(null)} className="font-bold cursor-pointer">✕</button>
          </div>
        )}

        {errorMsg && (
          <div className="mx-4 mt-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex flex-wrap items-center justify-between gap-2">
            <span>{errorMsg}</span>
            <div className="flex items-center gap-2 shrink-0">
              {lastFailedPrompt && !sending && (
                <button
                  type="button"
                  onClick={() => void sendMessage(lastFailedPrompt)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> Retry
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setLastFailedPrompt(null);
                }}
                className="font-bold cursor-pointer px-1"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {/* Drag-and-Drop Attachment Tray + Prompt Input */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            if (e.dataTransfer.files?.length) {
              void handleUploadFiles(e.dataTransfer.files);
            }
          }}
          className={`p-4 border-t border-slate-200 transition-colors space-y-2.5 ${
            dragOver ? 'bg-indigo-50 ring-2 ring-inset ring-indigo-400' : 'bg-white'
          }`}
        >
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {attachments.map((att) => (
                <div
                  key={att.localId}
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-[11px] max-w-full ${
                    att.status === 'failed' || att.status === 'corrupted' || att.status === 'password_protected'
                      ? 'bg-rose-50 border-rose-200 text-rose-800'
                      : att.status === 'ocr_required'
                      ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                      : att.status === 'unsupported'
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : 'bg-slate-50 border-slate-200 text-slate-800'
                  }`}
                >
                  {att.status === 'uploading' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600 shrink-0" />
                  ) : att.mimeType.startsWith('image/') ? (
                    <ImageIcon className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  ) : (
                    <FileText className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold truncate max-w-[200px]">
                      {att.fileName}{' '}
                      <span className="font-normal text-slate-500">({formatBytes(att.fileSize)})</span>
                    </div>
                    <div className="text-[10px] opacity-80 truncate max-w-[260px]">
                      {att.status === 'uploading'
                        ? 'Processing...'
                        : att.status === 'ocr_required'
                        ? 'Ready — AI will read PDF directly'
                        : att.note || (att.cloudStored ? 'Saved privately' : 'Ready for analysis')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRemoveAttachment(att)}
                    className="p-0.5 rounded hover:bg-black/5 cursor-pointer shrink-0"
                    title="Remove file"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {attachments.some((a) => a.storageNotice) && (
            <p className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
              {attachments.find((a) => a.storageNotice)?.storageNotice}
            </p>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={ACCEPTED_AI_EXTENSIONS}
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  void handleUploadFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={attachments.length >= 5 || sending}
              title="Attach PDF, Word, Excel, PowerPoint, TXT, CSV, or image (max 10 MB)"
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50 shrink-0"
            >
              <Paperclip className="w-4 h-4" />
              <span className="sm:hidden">Attach File</span>
            </button>
            <textarea
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage(prompt);
                }
              }}
              placeholder={
                dragOver
                  ? 'Drop your PDF, Office doc, or image here...'
                  : `${currentModeObj.hint} (or attach files)`
              }
              className="flex-1 border border-slate-300 rounded-xl px-3 py-2 text-xs resize-none focus:outline-none focus:border-indigo-500"
            />
            {sending ? (
              <button
                type="button"
                onClick={handleStopStreaming}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer shrink-0"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={
                  (!prompt.trim() && !attachments.some((a) => a.status !== 'uploading' && a.status !== 'failed')) ||
                  attachments.some((a) => a.status === 'uploading')
                }
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50 shrink-0"
              >
                <Send className="w-4 h-4" />
                <span>Send</span>
              </button>
            )}
          </form>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
            <span className="inline-flex items-center gap-1">
              <Upload className="w-3 h-3" />
              Drag &amp; drop or attach PDF, DOC, DOCX, TXT, CSV, XLSX, PPT, PPTX, JPG, PNG, WEBP (max 10 MB each).
            </span>
            <span>Enter to send · Shift+Enter for new line</span>
          </div>
        </div>
      </div>
    </div>
  );
};
