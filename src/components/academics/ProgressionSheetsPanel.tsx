import React, { useEffect, useState, useCallback } from 'react';
import { apiClient, downloadPdfFromApi } from '../../services/api/apiClient.ts';
import {
  FileText,
  Upload,
  Plus,
  Download,
  CheckCircle2,
  Clock,
  AlertCircle,
  Send,
  Eye,
  Trash2,
  BarChart3,
} from 'lucide-react';

interface ProgressionSheetsPanelProps {
  mode: 'manager' | 'teacher';
}

export const ProgressionSheetsPanel: React.FC<ProgressionSheetsPanelProps> = ({ mode }) => {
  const [sheets, setSheets] = useState<any[]>([]);
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [monitoring, setMonitoring] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  // Manager create form
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    title: '',
    department: '',
    classLabel: '',
    subjectName: '',
    academicYearLabel: '',
    termLabel: '',
    dueDate: '',
    description: '',
    publishNow: true,
  });
  const [uploadFile, setUploadFile] = useState<{ fileName: string; mimeType: string; base64Content: string } | null>(null);
  const [templateRows, setTemplateRows] = useState([
    { topic: '', expectedContent: '', plannedDate: '', plannedLessons: 2 },
  ]);

  // Teacher submit modal
  const [activeSheet, setActiveSheet] = useState<any | null>(null);
  const [submitForm, setSubmitForm] = useState({
    subjectName: '',
    classLabel: '',
    lessonsCompleted: 0,
    lessonsPending: 0,
    actualDatesNotes: '',
    challenges: '',
    remarks: '',
    teacherSignatureName: '',
  });

  const flash = (type: 'ok' | 'err', msg: string) => {
    setNotice({ type, msg });
    setTimeout(() => setNotice(null), 4500);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (mode === 'manager') {
        const [sRes, mRes] = await Promise.all([
          apiClient.get('/progression-sheets'),
          apiClient.get('/progression-sheets/monitoring').catch(() => null),
        ]);
        setSheets(sRes?.sheets || []);
        setMonitoring(mRes);
        setSubmissions(mRes?.submissions || []);
      } else {
        const res = await apiClient.get('/progression-sheets/mine');
        setSheets(res?.sheets || []);
        setSubmissions(res?.submissions || []);
      }
    } catch (err: any) {
      flash('err', err?.message || 'Failed to load progression sheets.');
    } finally {
      setLoading(false);
    }
  }, [mode]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      setUploadFile({
        fileName: file.name,
        mimeType: file.type || 'application/pdf',
        base64Content: base64,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return flash('err', 'Title is required.');
    try {
      await apiClient.post('/progression-sheets', {
        ...form,
        templateRows: templateRows.filter((r) => r.topic.trim()),
        ...(uploadFile || {}),
      });
      flash('ok', `Progression sheet "${form.title}" created.`);
      setShowCreate(false);
      setForm({
        title: '',
        department: '',
        classLabel: '',
        subjectName: '',
        academicYearLabel: '',
        termLabel: '',
        dueDate: '',
        description: '',
        publishNow: true,
      });
      setUploadFile(null);
      setTemplateRows([{ topic: '', expectedContent: '', plannedDate: '', plannedLessons: 2 }]);
      loadData();
    } catch (err: any) {
      flash('err', err?.message || 'Could not create progression sheet.');
    }
  };

  const togglePublish = async (sheet: any) => {
    const next = sheet.status === 'published' ? 'draft' : 'published';
    try {
      await apiClient.patch(`/progression-sheets/${sheet.id}`, { status: next });
      flash('ok', `Sheet ${next === 'published' ? 'published to teachers' : 'moved to draft'}.`);
      loadData();
    } catch (err: any) {
      flash('err', err?.message || 'Failed to update sheet status.');
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this progression sheet and its submissions?')) return;
    try {
      await apiClient.delete(`/progression-sheets/${id}`);
      flash('ok', 'Progression sheet deleted.');
      loadData();
    } catch (err: any) {
      flash('err', err?.message || 'Failed to delete progression sheet.');
    }
  };

  const handleDownload = async (sheet: any, inline = false) => {
    try {
      await downloadPdfFromApi(
        `/progression-sheets/${sheet.id}/download${inline ? '?inline=1' : ''}`,
        sheet.file_name || `Progression-${sheet.id}.pdf`,
        { inline }
      );
      if (mode === 'teacher') loadData();
    } catch (err: any) {
      flash('err', err?.message || 'Failed to download progression sheet.');
    }
  };

  const handleTeacherSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSheet) return;
    try {
      await apiClient.post(`/progression-sheets/${activeSheet.id}/submit`, {
        ...submitForm,
        subjectId: activeSheet.subject_id || '',
      });
      flash('ok', 'Progression report submitted to Vice Principal.');
      setActiveSheet(null);
      loadData();
    } catch (err: any) {
      flash('err', err?.message || 'Submission failed.');
    }
  };

  const handleReview = async (subId: string, status: 'approved' | 'returned') => {
    const comment = prompt(`Optional review comment (${status}):`) || '';
    try {
      await apiClient.patch(`/progression-sheets/submissions/${subId}/review`, { status, comment });
      flash('ok', `Submission marked ${status}.`);
      loadData();
    } catch (err: any) {
      flash('err', err?.message || 'Review update failed.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            {mode === 'manager' ? 'Teacher Progression Sheets & Monitoring' : 'My Assigned Progression Sheets'}
          </h3>
          <p className="text-xs text-slate-500">
            {mode === 'manager'
              ? 'Create editable templates or upload PDF/Word syllabus sheets, assign to teachers, and monitor submissions.'
              : 'Preview, download, and submit completed syllabus progression reports for each assigned subject.'}
          </p>
        </div>
        {mode === 'manager' && (
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-800"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showCreate ? 'Close Form' : 'New Progression Sheet'}</span>
          </button>
        )}
      </div>

      {notice && (
        <div
          className={`p-3 rounded-xl text-xs font-semibold border flex items-center gap-2 ${
            notice.type === 'ok'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-red-50 text-red-800 border-red-200'
          }`}
        >
          {notice.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          <span>{notice.msg}</span>
        </div>
      )}

      {mode === 'manager' && monitoring && (
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
          {[
            ['Published', monitoring.publishedSheets, 'text-slate-900'],
            ['Downloaded', monitoring.summary?.downloaded || 0, 'text-blue-700'],
            ['Submitted', monitoring.summary?.submitted || 0, 'text-indigo-700'],
            ['Approved', monitoring.summary?.approved || 0, 'text-emerald-700'],
            ['Returned', monitoring.summary?.returned || 0, 'text-amber-700'],
            ['Late', monitoring.summary?.late || 0, 'text-red-700'],
          ].map(([label, val, cls]) => (
            <div key={String(label)} className="bg-white border border-slate-200 rounded-xl p-3">
              <div className="text-[11px] font-medium text-slate-500">{label}</div>
              <div className={`text-xl font-black mt-0.5 ${cls}`}>{val}</div>
            </div>
          ))}
        </div>
      )}

      {mode === 'manager' && showCreate && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xs">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <input
              required
              placeholder="Sheet Title *"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
            <input
              placeholder="Department (e.g. Sciences)"
              value={form.department}
              onChange={(e) => setForm({ ...form, department: e.target.value })}
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
            <input
              placeholder="Subject (e.g. Mathematics)"
              value={form.subjectName}
              onChange={(e) => setForm({ ...form, subjectName: e.target.value })}
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
            <input
              placeholder="Class (e.g. Form 5 A)"
              value={form.classLabel}
              onChange={(e) => setForm({ ...form, classLabel: e.target.value })}
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
            <input
              placeholder="Academic Year / Term"
              value={form.termLabel}
              onChange={(e) => setForm({ ...form, termLabel: e.target.value })}
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
            <input
              type="date"
              value={form.dueDate}
              onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <textarea
            rows={2}
            placeholder="Instructions or notes for assigned teachers..."
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />

          <div className="space-y-2 border-t border-slate-100 pt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">Editable Template Units (or attach PDF/Word below)</span>
              <button
                type="button"
                onClick={() =>
                  setTemplateRows((prev) => [...prev, { topic: '', expectedContent: '', plannedDate: '', plannedLessons: 2 }])
                }
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                + Add Unit Row
              </button>
            </div>
            {templateRows.map((row, idx) => (
              <div key={idx} className="grid grid-cols-1 md:grid-cols-4 gap-2 text-xs">
                <input
                  placeholder="Topic / Syllabus Unit"
                  value={row.topic}
                  onChange={(e) => {
                    const copy = [...templateRows];
                    copy[idx].topic = e.target.value;
                    setTemplateRows(copy);
                  }}
                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
                <input
                  placeholder="Expected Content"
                  value={row.expectedContent}
                  onChange={(e) => {
                    const copy = [...templateRows];
                    copy[idx].expectedContent = e.target.value;
                    setTemplateRows(copy);
                  }}
                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg md:col-span-2"
                />
                <input
                  type="date"
                  value={row.plannedDate}
                  onChange={(e) => {
                    const copy = [...templateRows];
                    copy[idx].plannedDate = e.target.value;
                    setTemplateRows(copy);
                  }}
                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <Upload className="w-4 h-4 text-blue-600" />
              <span>{uploadFile ? `Attached: ${uploadFile.fileName}` : 'Attach PDF / DOCX File (optional)'}</span>
              <input type="file" accept=".pdf,.doc,.docx" onChange={handleFilePick} className="hidden" />
            </label>
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={form.publishNow}
                  onChange={(e) => setForm({ ...form, publishNow: e.target.checked })}
                />
                <span>Publish immediately</span>
              </label>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"
              >
                Save Progression Sheet
              </button>
            </div>
          </div>
        </form>
      )}

      {loading ? (
        <div className="text-xs text-slate-500 p-6 text-center bg-white border border-slate-200 rounded-2xl">
          Loading progression sheets...
        </div>
      ) : sheets.length === 0 ? (
        <div className="text-xs text-slate-500 p-8 text-center bg-white border border-dashed border-slate-300 rounded-2xl">
          <FileText className="w-7 h-7 mx-auto mb-2 text-slate-400" />
          No progression sheets {mode === 'manager' ? 'created yet.' : 'assigned to you yet.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {sheets.map((s) => {
            const mySub = submissions.find((sub) => sub.sheet_id === s.id);
            return (
              <div
                key={s.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">{s.title}</span>
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                        s.status === 'published'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {s.status}
                    </span>
                    {mode === 'teacher' && mySub && (
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                        {mySub.status}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500">
                    {[s.department, s.class_label, s.subject_name, s.term_label].filter(Boolean).join(' · ') || 'All teaching staff'}
                    {s.due_date && (
                      <span className="ml-2 inline-flex items-center gap-1 text-amber-700 font-semibold">
                        <Clock className="w-3 h-3" /> Due {s.due_date}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleDownload(s, true)}
                    className="px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1"
                  >
                    <Eye className="w-3.5 h-3.5" /> Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(s, false)}
                    className="px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" /> Download
                  </button>
                  {mode === 'teacher' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSheet(s);
                        setSubmitForm({
                          subjectName: s.subject_name || '',
                          classLabel: s.class_label || '',
                          lessonsCompleted: mySub?.lessons_completed || 0,
                          lessonsPending: mySub?.lessons_pending || 0,
                          actualDatesNotes: mySub?.actual_dates_notes || '',
                          challenges: mySub?.challenges || '',
                          remarks: mySub?.remarks || '',
                          teacherSignatureName: mySub?.teacher_signature_name || '',
                        });
                      }}
                      className="px-3 py-1.5 text-xs font-bold bg-blue-600 text-white rounded-lg hover:bg-blue-700 inline-flex items-center gap-1"
                    >
                      <Send className="w-3.5 h-3.5" /> {mySub?.status === 'submitted' ? 'Update Submission' : 'Submit Progress'}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => togglePublish(s)}
                        className="px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50"
                      >
                        {s.status === 'published' ? 'Unpublish' : 'Publish'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(s.id)}
                        className="p-1.5 text-red-600 border border-red-200 rounded-lg hover:bg-red-50"
                        title="Delete sheet"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {mode === 'manager' && submissions.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <BarChart3 className="w-4 h-4 text-blue-600" />
            <span>Teacher Submissions Review Queue ({submissions.length})</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3">Teacher</th>
                  <th className="py-2 pr-3">Subject / Class</th>
                  <th className="py-2 pr-3">Lessons</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {submissions.map((sub) => (
                  <tr key={sub.id}>
                    <td className="py-2 pr-3 font-semibold text-slate-800">{sub.teacher_name}</td>
                    <td className="py-2 pr-3 text-slate-600">
                      {[sub.subject_name, sub.class_label].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="py-2 pr-3 font-mono">
                      {sub.lessons_completed} done / {sub.lessons_pending} pending
                    </td>
                    <td className="py-2 pr-3">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 text-slate-700">
                        {sub.status}
                        {sub.is_late ? ' · LATE' : ''}
                      </span>
                    </td>
                    <td className="py-2 flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleReview(sub.id, 'approved')}
                        className="px-2 py-1 text-[11px] font-bold bg-emerald-600 text-white rounded hover:bg-emerald-700"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReview(sub.id, 'returned')}
                        className="px-2 py-1 text-[11px] font-bold bg-amber-500 text-white rounded hover:bg-amber-600"
                      >
                        Return
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeSheet && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleTeacherSubmit}
            className="bg-white rounded-2xl max-w-lg w-full p-5 space-y-3 shadow-2xl border border-slate-200"
          >
            <h4 className="text-sm font-bold text-slate-900">Submit Progress: {activeSheet.title}</h4>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">Lessons Completed</span>
                <input
                  type="number"
                  min={0}
                  value={submitForm.lessonsCompleted}
                  onChange={(e) => setSubmitForm({ ...submitForm, lessonsCompleted: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600">Lessons Pending</span>
                <input
                  type="number"
                  min={0}
                  value={submitForm.lessonsPending}
                  onChange={(e) => setSubmitForm({ ...submitForm, lessonsPending: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </label>
            </div>
            <input
              placeholder="Actual teaching dates / syllabus unit covered"
              value={submitForm.actualDatesNotes}
              onChange={(e) => setSubmitForm({ ...submitForm, actualDatesNotes: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <textarea
              rows={2}
              placeholder="Teaching challenges (if any)"
              value={submitForm.challenges}
              onChange={(e) => setSubmitForm({ ...submitForm, challenges: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <textarea
              rows={2}
              placeholder="Teacher remarks"
              value={submitForm.remarks}
              onChange={(e) => setSubmitForm({ ...submitForm, remarks: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <input
              required
              placeholder="Teacher Full Name (Signature Confirmation)"
              value={submitForm.teacherSignatureName}
              onChange={(e) => setSubmitForm({ ...submitForm, teacherSignatureName: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setActiveSheet(null)}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-100 text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-bold rounded-lg bg-blue-600 text-white hover:bg-blue-700"
              >
                Submit Progression
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
