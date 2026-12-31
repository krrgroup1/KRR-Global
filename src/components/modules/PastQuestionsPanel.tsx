import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Download,
  FileText,
  Filter,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiClient, getApiAuthToken, getApiBaseUrl } from '../../services/api/apiClient.ts';
import { InterrelatedClassPicker } from '../common/InterrelatedClassPicker.tsx';

export interface PastQuestionItem {
  id: string;
  schoolId: string;
  title: string;
  description: string;
  subjectId: string;
  subjectName: string;
  classLevelId: string;
  classLevelName: string;
  educationLevelCode: string;
  examYear: number;
  examType: string;
  termLabel: string;
  fileId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  uploadedByUserId: string;
  uploadedByName: string;
  uploadedByRole: string;
  downloadCount: number;
  createdAt: string;
}

interface PastQuestionsPanelProps {
  mode: 'manage' | 'student';
  onStudyWithAi?: (item: PastQuestionItem) => void;
}

const EXAM_TYPES = [
  'GCE O-Level',
  'GCE A-Level',
  'FSLC (First School Leaving)',
  'BEPC',
  'Probatoire',
  'Baccalauréat',
  'CAP / Technical Exam',
  'Mock Exam',
  'Term Exam',
  'Sequence Test',
  'Revision Pack',
];

const TERMS = ['', 'Term 1', 'Term 2', 'Term 3', 'June Session', 'August Session', 'Mock Session'];

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXT_LABEL = 'PDF, DOC, DOCX, JPG, PNG, WEBP, or TXT (max 10 MB)';

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

export const PastQuestionsPanel: React.FC<PastQuestionsPanelProps> = ({ mode, onStudyWithAi }) => {
  const [items, setItems] = useState<PastQuestionItem[]>([]);
  const [classLevels, setClassLevels] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [years, setYears] = useState<number[]>([]);
  const [canUpload, setCanUpload] = useState(false);
  const [studentClassLevelId, setStudentClassLevelId] = useState('');
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [filterClassId, setFilterClassId] = useState('');
  const [filterSubjectId, setFilterSubjectId] = useState('');
  const [filterYear, setFilterYear] = useState('');
  const [filterType, setFilterType] = useState('');
  const [myClassOnly, setMyClassOnly] = useState(false);

  // Upload form
  const [showUpload, setShowUpload] = useState(mode === 'manage');
  const [uploading, setUploading] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [levelCode, setLevelCode] = useState<'nursery' | 'primary' | 'secondary'>('secondary');
  const [classLevelId, setClassLevelId] = useState('');
  const [classLevelName, setClassLevelName] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [examYear, setExamYear] = useState(String(new Date().getFullYear()));
  const [examType, setExamType] = useState('Mock Exam');
  const [termLabel, setTermLabel] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Inline delete confirm
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const loadMetaAndItems = useCallback(async () => {
    setLoading(true);
    try {
      const [metaRes, listRes] = await Promise.all([
        apiClient.get('/past-questions/meta'),
        apiClient.get('/past-questions'),
      ]);
      setClassLevels(metaRes.classLevels || []);
      setSubjects(metaRes.subjects || []);
      setYears(metaRes.years || []);
      setCanUpload(Boolean(metaRes.canUpload));
      setStudentClassLevelId(metaRes.studentClassLevelId || '');
      setItems(listRes.items || []);
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Unable to load past questions.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMetaAndItems();
  }, [loadMetaAndItems]);

  const filteredSubjectsForForm = useMemo(
    () => subjects.filter((s) => !s.education_level_code || s.education_level_code === levelCode),
    [subjects, levelCode]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (myClassOnly && studentClassLevelId && it.classLevelId !== studentClassLevelId) return false;
      if (filterClassId && it.classLevelId !== filterClassId) return false;
      if (filterSubjectId && it.subjectId !== filterSubjectId) return false;
      if (filterYear && String(it.examYear) !== filterYear) return false;
      if (filterType && it.examType !== filterType) return false;
      if (q) {
        const hay = `${it.title} ${it.description} ${it.subjectName} ${it.classLevelName} ${it.examType} ${it.examYear} ${it.termLabel} ${it.fileName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, search, filterClassId, filterSubjectId, filterYear, filterType, myClassOnly, studentClassLevelId]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    if (!title.trim()) {
      setBanner({ type: 'err', text: 'Please enter a title for the past question paper.' });
      return;
    }
    if (!selectedFile) {
      setBanner({ type: 'err', text: 'Please choose a file to upload.' });
      return;
    }
    if (selectedFile.size > MAX_FILE_BYTES) {
      setBanner({ type: 'err', text: 'File is larger than 10 MB. Please upload a smaller file.' });
      return;
    }

    setUploading(true);
    try {
      const base64Content = await readFileAsBase64(selectedFile);
      const selectedSubjectObj = subjects.find((s) => s.id === subjectId);
      const res = await apiClient.post('/past-questions', {
        title: title.trim(),
        description: description.trim(),
        educationLevelCode: levelCode,
        classLevelId: classLevelId || undefined,
        classLevelName: classLevelName || undefined,
        subjectId: subjectId || undefined,
        subjectName: selectedSubjectObj?.name || undefined,
        examYear: Number(examYear) || new Date().getFullYear(),
        examType,
        termLabel,
        fileName: selectedFile.name,
        mimeType: selectedFile.type || 'application/pdf',
        base64Content,
      });

      if (res?.item) {
        setItems((prev) => [res.item, ...prev]);
        setBanner({ type: 'ok', text: `Uploaded "${res.item.title}" successfully. Students can now download and study it.` });
      }
      setTitle('');
      setDescription('');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Upload failed. Please check cloud storage settings.' });
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (item: PastQuestionItem) => {
    setDownloadingId(item.id);
    setBanner(null);
    try {
      const token = getApiAuthToken();
      const resp = await fetch(`${getApiBaseUrl()}/past-questions/${encodeURIComponent(item.id)}/download`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!resp.ok) {
        const body = await resp.json().catch(() => ({}));
        throw new Error(body?.error || 'Could not download this file.');
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = item.fileName || `${item.title}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setItems((prev) =>
        prev.map((row) => (row.id === item.id ? { ...row, downloadCount: row.downloadCount + 1 } : row))
      );
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Unable to download past question.' });
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBanner(null);
    try {
      await apiClient.delete(`/past-questions/${encodeURIComponent(id)}`);
      setItems((prev) => prev.filter((row) => row.id !== id));
      setConfirmDeleteId(null);
      setBanner({ type: 'ok', text: 'Past question removed from the library.' });
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Unable to remove past question.' });
    }
  };

  const allowManage = mode === 'manage' && canUpload;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-blue-700" />
            <h2 className="text-lg font-bold text-slate-900">
              {mode === 'manage' ? 'Examination Past Questions Bank' : 'Past Examination Questions Library'}
            </h2>
          </div>
          <p className="text-xs text-slate-600">
            {mode === 'manage'
              ? 'Upload official past papers, mock exams, and revision packs for examination classes to download and study.'
              : 'Browse, download, and practice real past examination papers uploaded by your Vice Principal and teachers.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode === 'student' && studentClassLevelId && (
            <button
              type="button"
              onClick={() => setMyClassOnly((v) => !v)}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold border cursor-pointer ${
                myClassOnly
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {myClassOnly ? 'Showing My Class' : 'Filter: My Class Only'}
            </button>
          )}
          {allowManage && (
            <button
              type="button"
              onClick={() => setShowUpload((v) => !v)}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer"
            >
              {showUpload ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              <span>{showUpload ? 'Hide Upload Form' : 'Upload Past Question'}</span>
            </button>
          )}
        </div>
      </div>

      {banner && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-medium border flex items-center justify-between gap-3 ${
            banner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="font-bold cursor-pointer">✕</button>
        </div>
      )}

      {/* Upload Form (VP / Leadership / Teachers) */}
      {allowManage && showUpload && (
        <form onSubmit={handleUpload} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Upload className="w-4 h-4 text-blue-700" />
            <span>Upload Official Past Question Paper</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <label className="md:col-span-2 font-semibold text-slate-700">
              Paper Title *
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. GCE O-Level Mathematics Paper 2 — Mock 2025"
                className="w-full mt-1 border border-slate-300 rounded-xl px-3 py-2 text-sm font-normal"
              />
            </label>

            <div className="md:col-span-2">
              <InterrelatedClassPicker
                classLevels={classLevels}
                selectedLevel={levelCode}
                selectedClassId={classLevelId}
                allowAllClassesOption={true}
                label="Target Examination Class & Level"
                onSelect={(sel) => {
                  setLevelCode(sel.educationLevelCode);
                  setClassLevelId(sel.classLevelId);
                  setClassLevelName(sel.classLevelName);
                  if (sel.educationLevelCode !== levelCode) setSubjectId('');
                }}
              />
            </div>

            <label className="font-semibold text-slate-700">
              Subject
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="w-full mt-1 border border-slate-300 rounded-xl px-3 py-2 bg-white text-xs font-normal"
              >
                <option value="">General / All Subjects</option>
                {filteredSubjectsForForm.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}{s.code ? ` (${s.code})` : ''}
                  </option>
                ))}
              </select>
            </label>

            <label className="font-semibold text-slate-700">
              Examination Type
              <select
                value={examType}
                onChange={(e) => setExamType(e.target.value)}
                className="w-full mt-1 border border-slate-300 rounded-xl px-3 py-2 bg-white text-xs font-normal"
              >
                {EXAM_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </label>

            <label className="font-semibold text-slate-700">
              Examination Year
              <input
                type="number"
                min={1990}
                max={new Date().getFullYear() + 1}
                value={examYear}
                onChange={(e) => setExamYear(e.target.value)}
                className="w-full mt-1 border border-slate-300 rounded-xl px-3 py-2 text-xs font-normal"
              />
            </label>

            <label className="font-semibold text-slate-700">
              Term / Session
              <select
                value={termLabel}
                onChange={(e) => setTermLabel(e.target.value)}
                className="w-full mt-1 border border-slate-300 rounded-xl px-3 py-2 bg-white text-xs font-normal"
              >
                {TERMS.map((t) => (
                  <option key={t || 'none'} value={t}>{t || 'Unspecified'}</option>
                ))}
              </select>
            </label>

            <label className="md:col-span-2 font-semibold text-slate-700">
              Study Instructions / Notes (optional)
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Time allowed: 2 hours 30 minutes. Answer all questions in Section A and any 4 in Section B."
                className="w-full mt-1 border border-slate-300 rounded-xl px-3 py-2 text-xs font-normal"
              />
            </label>

            <div className="md:col-span-2">
              <div className="font-semibold text-slate-700 mb-1">Question Paper File *</div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-xl border border-dashed border-slate-300 bg-slate-50">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp,.txt"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  className="text-xs text-slate-700 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-slate-900 file:text-white file:text-xs file:font-semibold file:cursor-pointer"
                />
                <span className="text-[11px] text-slate-500">{ALLOWED_EXT_LABEL}</span>
              </div>
              {selectedFile && (
                <div className="mt-1.5 text-[11px] text-emerald-700 font-medium">
                  Selected: {selectedFile.name} ({formatFileSize(selectedFile.size)})
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={uploading}
              className="min-h-[40px] inline-flex items-center gap-2 px-5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              <span>{uploading ? 'Uploading to Cloud Storage...' : 'Publish Past Question'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Search & Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, subject, exam type, or year..."
            className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-xl text-xs"
          />
        </div>
        <select
          value={filterClassId}
          onChange={(e) => setFilterClassId(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white"
        >
          <option value="">All Classes</option>
          {classLevels.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <select
          value={filterSubjectId}
          onChange={(e) => setFilterSubjectId(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white"
        >
          <option value="">All Subjects</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white"
        >
          <option value="">All Exam Types</option>
          {EXAM_TYPES.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
        <select
          value={filterYear}
          onChange={(e) => setFilterYear(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white"
        >
          <option value="">All Years</option>
          {years.map((y) => (
            <option key={y} value={String(y)}>{y}</option>
          ))}
        </select>
        {(search || filterClassId || filterSubjectId || filterType || filterYear || myClassOnly) && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setFilterClassId('');
              setFilterSubjectId('');
              setFilterType('');
              setFilterYear('');
              setMyClassOnly(false);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            <Filter className="w-3.5 h-3.5" /> Reset
          </button>
        )}
      </div>

      {/* Results List */}
      {loading ? (
        <div className="py-12 text-center text-xs text-slate-500">Loading past examination papers...</div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 py-12 text-center space-y-2">
          <FileText className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">No past question papers found yet</p>
          <p className="text-xs text-slate-500">
            {allowManage
              ? 'Use the upload form above to publish official past examination papers for your students.'
              : 'Once your Vice Principal or teacher uploads past papers, they will appear here for download and AI study.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredItems.map((it) => (
            <div
              key={it.id}
              className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col gap-3 hover:border-blue-300 transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide">
                    <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">
                      {it.examType}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 tabular-nums">
                      {it.examYear}
                    </span>
                    {it.termLabel && (
                      <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                        {it.termLabel}
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">{it.title}</h3>
                  <p className="text-xs text-slate-600">
                    {it.subjectName || 'General'} · {it.classLevelName || 'All Exam Classes'}
                  </p>
                </div>
                <FileText className="w-5 h-5 text-slate-400 shrink-0" />
              </div>

              {it.description && (
                <p className="text-xs text-slate-600 bg-slate-50 border border-slate-100 rounded-xl p-2.5">
                  {it.description}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                <span>
                  {formatFileSize(it.fileSize)} · {it.downloadCount} downloads · by {it.uploadedByName || 'Academic Office'}
                </span>
                <span>{String(it.createdAt || '').slice(0, 10)}</span>
              </div>

              <div className="flex flex-wrap items-center gap-2 mt-auto">
                <button
                  type="button"
                  disabled={downloadingId === it.id}
                  onClick={() => handleDownload(it)}
                  className="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {downloadingId === it.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>Download</span>
                </button>

                {onStudyWithAi && (
                  <button
                    type="button"
                    onClick={() => onStudyWithAi(it)}
                    className="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-bold cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Study with AI</span>
                  </button>
                )}

                {allowManage && (
                  confirmDeleteId === it.id ? (
                    <div className="inline-flex items-center gap-1.5 ml-auto">
                      <button
                        type="button"
                        onClick={() => handleDelete(it.id)}
                        className="min-h-[34px] px-2.5 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                      >
                        Confirm Remove
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[34px] px-2.5 rounded-lg border border-slate-300 text-xs font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(it.id)}
                      className="min-h-[36px] inline-flex items-center gap-1 px-3 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold ml-auto cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  )
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
