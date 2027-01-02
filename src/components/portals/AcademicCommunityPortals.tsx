import React, { useEffect, useState } from 'react';
import { apiClient, downloadPdfFromApi } from '../../services/api/apiClient.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useTenant } from '../../context/TenantContext.tsx';
import {
  Printer,
  CheckCircle2,
  BookOpen,
  ClipboardCheck,
  Award,
  FileCheck,
  Calendar,
  DollarSign,
  Receipt,
  MessageSquare,
  Users,
  Send,
  Download,
  Eye,
} from 'lucide-react';
import { ParentSelfServicePortal } from './ParentSelfServicePortal.tsx';
import { OfficialReceiptModal, OfficialReportCardModal } from '../common/OfficialPrintModals.tsx';
import { VirtualClassroomHub } from '../virtual-classroom/VirtualClassroomHub.tsx';
import { PastQuestionsPanel, type PastQuestionItem } from '../modules/PastQuestionsPanel.tsx';
import { AiAssistantPanel } from '../modules/AiAssistantPanel.tsx';
import { WeeklyTimetableGrid } from '../modules/TimetableWorkspace.tsx';
import { ProgressionSheetsPanel } from '../academics/ProgressionSheetsPanel.tsx';

// ============================================================================
// 4.8 STAFF & TEACHER WORKSPACE PORTAL
// ============================================================================
export const StaffTeacherPortal: React.FC<{ mode: 'teacher' | 'staff'; onNavigate: (tab: string) => void }> = ({ mode }) => {
  const { currentUser, hasPerm } = useAuth();
  const { currentSchool, currentConfig, formatSchoolMoney } = useTenant();

  const [tab, setTab] = useState<'classes' | 'virtual_classroom' | 'ai_prep' | 'past_questions' | 'progression' | 'attendance' | 'marks' | 'lessons' | 'assignments' | 'leave' | 'directory'>(
    mode === 'teacher' ? 'classes' : 'leave'
  );
  const [academic, setAcademic] = useState<any>({ classSections: [], subjects: [] });
  const [timetables, setTimetables] = useState<any[]>([]);
  const [resolvedTeacherStaffId, setResolvedTeacherStaffId] = useState<string | null>(null);
  const [ttScope, setTtScope] = useState<'mine' | 'all'>('mine');
  const [ttBusy, setTtBusy] = useState(false);
  const [students, setStudents] = useState<any[]>([]);
  const [attendance, setAttendance] = useState<any[]>([]);
  const [results, setResults] = useState<any[]>([]);
  const [lessonPlans, setLessonPlans] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [leaves, setLeaves] = useState<any[]>([]);
  const [staffList, setStaffList] = useState<any[]>([]);
  const [canSeeSalary, setCanSeeSalary] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [teacherAllocations, setTeacherAllocations] = useState<any[]>([]);
  const [attForm, setAttForm] = useState({ studentId: '', classSectionId: '', attendanceDate: new Date().toISOString().slice(0, 10), status: 'present', remarks: '' });
  const [markForm, setMarkForm] = useState({
    studentId: '',
    subjectId: '',
    classSectionId: '',
    allocationId: '',
    assessmentMode: 'ca_exam',
    maxScore: '100',
    caScore: '32',
    examScore: '52',
    theoryScore: '75',
    practicalScore: '82',
    workshopScore: '80',
    coefficient: '4',
    manualGradeOverride: '',
    overrideReason: '',
    teacherRemarks: '',
  });
  const [lpForm, setLpForm] = useState({ classSectionId: '', subjectId: '', title: '', weekLabel: 'Week 6', objectives: '', contentSummary: '' });
  const [asgForm, setAsgForm] = useState({ title: '', subjectId: '', classSectionId: '', dueDate: new Date().toISOString().slice(0, 10), maxScore: '100', description: '' });
  const [leaveForm, setLeaveForm] = useState({ leaveType: 'annual', startDate: new Date().toISOString().slice(0, 10), endDate: new Date().toISOString().slice(0, 10), reason: '' });

  const load = async () => {
    try {
      const [acadRes, ttRes, stuRes, lvRes, stfRes, scopeRes] = await Promise.all([
        apiClient.get('/academic/overview'),
        apiClient.get('/timetables'),
        apiClient.get('/students').catch(() => ({ students: [] })),
        apiClient.get('/hr/leaves').catch(() => ({ leaves: [] })),
        apiClient.get('/staff').catch(() => ({ staff: [], canSeeSalary: false })),
        apiClient.get('/academic-engine/teacher-scope').catch(() => ({ allocations: [] })),
      ]);
      setAcademic(acadRes);
      setTeacherAllocations(scopeRes.allocations || []);
      setTimetables(ttRes.timetables || []);
      setResolvedTeacherStaffId(ttRes.resolvedTeacherStaffId || null);
      setStudents(stuRes.students || []);
      setLeaves(lvRes.leaves || []);
      setStaffList(stfRes.staff || []);
      setCanSeeSalary(Boolean(stfRes.canSeeSalary));

      if (currentConfig.modules.attendance !== false) {
        const attRes = await apiClient.get('/attendance/students').catch(() => ({ attendance: [] }));
        setAttendance(attRes.attendance || []);
      }
      if (currentConfig.modules.results !== false) {
        const resRes = await apiClient.get('/results').catch(() => ({ results: [] }));
        setResults(resRes.results || []);
      }
      if (currentConfig.modules.assignments !== false) {
        const asgRes = await apiClient.get('/assignments').catch(() => ({ assignments: [] }));
        setAssignments(asgRes.assignments || []);
      }
      const lpRes = await apiClient.get('/lesson-plans').catch(() => ({ lessonPlans: [] }));
      setLessonPlans(lpRes.lessonPlans || []);

      const firstStu = stuRes.students?.[0];
      const firstSec = acadRes.classSections?.[0];
      const firstSub = acadRes.subjects?.[0];
      if (firstStu && !attForm.studentId) {
        setAttForm((p) => ({ ...p, studentId: firstStu.id, classSectionId: firstStu.currentSectionId || firstSec?.id || '' }));
        setMarkForm((p) => ({ ...p, studentId: firstStu.id, classSectionId: firstStu.currentSectionId || firstSec?.id || '', subjectId: firstSub?.id || '' }));
      }
      if (firstSec && !lpForm.classSectionId) {
        setLpForm((p) => ({ ...p, classSectionId: firstSec.id, subjectId: firstSub?.id || '' }));
        setAsgForm((p) => ({ ...p, classSectionId: firstSec.id, subjectId: firstSub?.id || '' }));
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleMarkAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiClient.post('/attendance/students', attForm);
    setStatusMsg('Student attendance saved.');
    await load();
  };

  const handleSaveMarks = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload: any = {
      studentId: markForm.studentId,
      subjectId: markForm.subjectId,
      classSectionId: markForm.classSectionId,
      allocationId: markForm.allocationId || null,
      maxScore: Number(markForm.maxScore || 100),
      coefficient: Number(markForm.coefficient),
      manualGradeOverride: markForm.manualGradeOverride || undefined,
      overrideReason: markForm.overrideReason || undefined,
      teacherRemarks: markForm.teacherRemarks,
      status: 'submitted',
    };
    if (markForm.assessmentMode === 'technical_weighted') {
      payload.theoryScore = Number(markForm.theoryScore);
      payload.practicalScore = Number(markForm.practicalScore);
      payload.workshopScore = Number(markForm.workshopScore);
    } else {
      payload.caScore = Number(markForm.caScore);
      payload.examScore = Number(markForm.examScore);
    }
    const res = await apiClient.post('/results', payload);
    setStatusMsg(`Submitted marks (${res.totalScore}/${res.maxScore || payload.maxScore}, Coeff ${res.coefficient}, Grade ${res.gradeLetter}) for approval.`);
    await load();
  };

  const handleSubmitLessonPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiClient.post('/lesson-plans', lpForm);
    setStatusMsg('Lesson plan submitted for academic review.');
    setLpForm((p) => ({ ...p, title: '', objectives: '', contentSummary: '' }));
    await load();
  };

  const handlePublishAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiClient.post('/assignments', asgForm);
    setStatusMsg('Assignment published to student & parent portals.');
    setAsgForm((p) => ({ ...p, title: '', description: '' }));
    await load();
  };

  const handleRequestLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiClient.post('/hr/leaves', leaveForm);
    setStatusMsg('Leave request submitted to administration.');
    setLeaveForm((p) => ({ ...p, reason: '' }));
    await load();
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="text-xs text-slate-500 font-medium">
            {mode === 'teacher' ? 'Faculty & Teacher Workspace' : 'Staff Self-Service Portal'} · {currentSchool.name} · {currentUser.displayName}
          </div>
          <h1 className="text-2xl font-bold text-slate-900">
            {mode === 'teacher' ? 'Teaching, Assessments & Classroom Delivery' : 'Staff Operations, Leave & Directory'}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {(mode === 'teacher'
            ? (['classes', 'virtual_classroom', 'ai_prep', 'past_questions', 'progression', 'attendance', 'marks', 'lessons', 'assignments', 'leave', 'directory'] as const)
            : (['leave', 'directory', 'classes'] as const)
          ).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border capitalize cursor-pointer ${
                tab === t ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {t === 'marks'
                ? 'Marks & Grades'
                : t === 'lessons'
                ? 'Lesson Plans'
                : t === 'virtual_classroom'
                ? 'Virtual Classroom'
                : t === 'ai_prep'
                ? 'AI Lesson Prep'
                : t === 'past_questions'
                ? 'Past Questions'
                : t === 'progression'
                ? 'Progression Sheets'
                : t}
            </button>
          ))}
        </div>
      </div>

      {statusMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center justify-between">
          <span>{statusMsg}</span>
          <button type="button" onClick={() => setStatusMsg(null)} className="font-bold">✕</button>
        </div>
      )}

      {tab === 'virtual_classroom' && (
        <VirtualClassroomHub mode="teacher" />
      )}

      {tab === 'ai_prep' && (
        <AiAssistantPanel mode="teacher" />
      )}

      {tab === 'past_questions' && (
        <PastQuestionsPanel mode="manage" />
      )}

      {tab === 'progression' && (
        <ProgressionSheetsPanel mode="teacher" />
      )}

      {tab === 'classes' && (() => {
        const myTimetable = resolvedTeacherStaffId
          ? timetables.filter((t) => t.teacher_staff_id === resolvedTeacherStaffId)
          : timetables;
        const shownTimetable = ttScope === 'mine' && resolvedTeacherStaffId ? myTimetable : timetables;
        const handleTeacherTimetablePdf = async (inline: boolean) => {
          setTtBusy(true);
          try {
            const qs = new URLSearchParams();
            if (ttScope === 'mine' && resolvedTeacherStaffId) {
              qs.set('mode', 'teacher');
              qs.set('teacherStaffId', resolvedTeacherStaffId);
            } else {
              qs.set('mode', resolvedTeacherStaffId ? 'teacher' : 'master');
            }
            await downloadPdfFromApi(
              `/timetables/export.pdf?${qs.toString()}`,
              ttScope === 'mine' ? 'My-Teaching-Timetable.pdf' : 'School-Timetable.pdf',
              { inline, requiresAuth: true }
            );
          } catch (err: any) {
            setStatusMsg(err?.message || 'Unable to download timetable PDF.');
          } finally {
            setTtBusy(false);
          }
        };
        return (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Weekly Teaching Timetable</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Scheduled by the Vice Principal · Download a printable A4 landscape PDF anytime.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {resolvedTeacherStaffId && (
                  <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setTtScope('mine')}
                      className={`px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                        ttScope === 'mine' ? 'bg-slate-900 text-white' : 'bg-white text-slate-700'
                      }`}
                    >
                      My Schedule ({myTimetable.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setTtScope('all')}
                      className={`px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                        ttScope === 'all' ? 'bg-slate-900 text-white' : 'bg-white text-slate-700'
                      }`}
                    >
                      All Classes ({timetables.length})
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  disabled={ttBusy}
                  onClick={() => handleTeacherTimetablePdf(true)}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Preview PDF
                </button>
                <button
                  type="button"
                  disabled={ttBusy}
                  onClick={() => handleTeacherTimetablePdf(false)}
                  className="px-3.5 py-1.5 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Download className="w-3.5 h-3.5" />
                  {ttBusy ? 'Preparing PDF...' : 'Download Timetable (PDF)'}
                </button>
              </div>
            </div>
            <WeeklyTimetableGrid
              entries={shownTimetable}
              mode={ttScope === 'mine' && resolvedTeacherStaffId ? 'teacher' : 'master'}
            />
          </div>
        );
      })()}

      {tab === 'attendance' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Recent Student Attendance Roll Calls</h2>
            <div className="divide-y divide-slate-100">
              {attendance.map((a) => (
                <div key={a.id} className="py-2.5 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-slate-900">{a.student_name} · <span className="font-mono text-slate-500">{a.admission_number}</span></div>
                    <div className="text-[11px] text-slate-500 tabular-nums">{a.attendance_date} {a.remarks ? `· ${a.remarks}` : ''}</div>
                  </div>
                  <span className={`text-[11px] font-semibold capitalize ${a.status === 'present' ? 'text-emerald-700' : a.status === 'absent' ? 'text-rose-700' : 'text-amber-700'}`}>
                    {a.status}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <form onSubmit={handleMarkAttendance} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Mark Student Attendance</h3>
            <select
              value={attForm.studentId}
              onChange={(e) => {
                const st = students.find((s) => s.id === e.target.value);
                setAttForm({ ...attForm, studentId: e.target.value, classSectionId: st?.currentSectionId || attForm.classSectionId });
              }}
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            >
              {students.map((s) => <option key={s.id} value={s.id}>{s.firstName} {s.lastName} ({s.admissionNumber})</option>)}
            </select>
            <input type="date" value={attForm.attendanceDate} onChange={(e) => setAttForm({ ...attForm, attendanceDate: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <select value={attForm.status} onChange={(e) => setAttForm({ ...attForm, status: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
              <option value="present">Present</option>
              <option value="late">Late</option>
              <option value="absent">Absent</option>
              <option value="excused">Excused</option>
            </select>
            <input type="text" placeholder="Remarks (optional)" value={attForm.remarks} onChange={(e) => setAttForm({ ...attForm, remarks: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">Save Attendance</button>
          </form>
        </div>
      )}

      {tab === 'marks' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200"><h2 className="text-sm font-bold text-slate-900">Recorded Assessments & Exams</h2></div>
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-3">Student</th>
                  <th className="py-2.5 px-3">Subject</th>
                  <th className="py-2.5 px-3 text-right">CA (40)</th>
                  <th className="py-2.5 px-3 text-right">Exam (60)</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 px-3">Grade</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {results.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 px-3 font-semibold text-slate-900">{r.student_name}</td>
                    <td className="py-2.5 px-3 text-slate-700">{r.subject_name}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{r.ca_score}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{r.exam_score}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-bold">{r.total_score}/{r.max_score || 100}</td>
                    <td className="py-2.5 px-3 font-bold text-blue-700">{r.grade_letter}</td>
                    <td className="py-2.5 px-3 capitalize text-slate-600">{r.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {hasPerm('results', 'create') && (
            <form onSubmit={handleSaveMarks} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Enter / Update Student Marks</h3>
              <select
                value={markForm.studentId}
                onChange={(e) => {
                  const st = students.find((s) => s.id === e.target.value);
                  setMarkForm({ ...markForm, studentId: e.target.value, classSectionId: st?.currentSectionId || markForm.classSectionId });
                }}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              >
                {students.map((s) => <option key={s.id} value={s.id}>{s.firstName} {s.lastName} ({s.classLevelName || 'Class'})</option>)}
              </select>
              <select
                value={markForm.subjectId}
                onChange={(e) => {
                  const st = students.find((s) => s.id === markForm.studentId);
                  const alloc = teacherAllocations.find(
                    (a) => a.subject_id === e.target.value && (!st?.currentClassLevelId || a.class_level_id === st.currentClassLevelId)
                  );
                  setMarkForm({
                    ...markForm,
                    subjectId: e.target.value,
                    allocationId: alloc?.id || '',
                    coefficient: String(alloc?.coefficient || markForm.coefficient),
                    assessmentMode: alloc?.assessment_method === 'technical_weighted' ? 'technical_weighted' : markForm.assessmentMode,
                  });
                }}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              >
                {(academic.subjects || []).map((sub: any) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name} {sub.code ? `(${sub.code})` : ''}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Mode</label>
                  <select
                    value={markForm.assessmentMode}
                    onChange={(e) => setMarkForm({ ...markForm, assessmentMode: e.target.value })}
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                  >
                    <option value="ca_exam">General (CA+Exam)</option>
                    <option value="technical_weighted">Tech (Th/Pr/Ws)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Max Scale</label>
                  <select
                    value={markForm.maxScore}
                    onChange={(e) => setMarkForm({ ...markForm, maxScore: e.target.value })}
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums"
                  >
                    <option value="20">/20 (CM)</option>
                    <option value="100">/100 (%)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Coeff</label>
                  <input type="number" step="0.5" value={markForm.coefficient} onChange={(e) => setMarkForm({ ...markForm, coefficient: e.target.value })} className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
                </div>
              </div>
              {markForm.assessmentMode === 'technical_weighted' ? (
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-700 mb-1">Theory</label>
                    <input type="number" min="0" max={markForm.maxScore} step="0.25" value={markForm.theoryScore} onChange={(e) => setMarkForm({ ...markForm, theoryScore: e.target.value })} className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-700 mb-1">Practical</label>
                    <input type="number" min="0" max={markForm.maxScore} step="0.25" value={markForm.practicalScore} onChange={(e) => setMarkForm({ ...markForm, practicalScore: e.target.value })} className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-700 mb-1">Workshop</label>
                    <input type="number" min="0" max={markForm.maxScore} step="0.25" value={markForm.workshopScore} onChange={(e) => setMarkForm({ ...markForm, workshopScore: e.target.value })} className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">CA Score</label>
                    <input type="number" min="0" max={markForm.maxScore} step="0.25" value={markForm.caScore} onChange={(e) => setMarkForm({ ...markForm, caScore: e.target.value })} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Exam Score</label>
                    <input type="number" min="0" max={markForm.maxScore} step="0.25" value={markForm.examScore} onChange={(e) => setMarkForm({ ...markForm, examScore: e.target.value })} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
                  </div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <input type="text" placeholder="Grade override (opt.)" value={markForm.manualGradeOverride} onChange={(e) => setMarkForm({ ...markForm, manualGradeOverride: e.target.value })} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" />
                <input type="text" placeholder="Override reason" value={markForm.overrideReason} onChange={(e) => setMarkForm({ ...markForm, overrideReason: e.target.value })} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" />
              </div>
              <input type="text" placeholder="Teacher remarks" value={markForm.teacherRemarks} onChange={(e) => setMarkForm({ ...markForm, teacherRemarks: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
              <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">Submit Marks</button>
            </form>
          )}
        </div>
      )}

      {tab === 'lessons' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-4 divide-y divide-slate-100">
            {lessonPlans.map((lp) => (
              <div key={lp.id} className="py-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">{lp.title} · {lp.subject_name} ({lp.section_name})</span>
                  <span className="text-[11px] font-semibold capitalize text-blue-700">{lp.status}</span>
                </div>
                <div className="text-xs text-slate-600 mt-1">{lp.objectives}</div>
                <div className="text-[11px] text-slate-400 mt-0.5">{lp.week_label} · {lp.teacher_name}</div>
              </div>
            ))}
          </div>
          <form onSubmit={handleSubmitLessonPlan} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Submit Lesson Plan</h3>
            <select value={lpForm.classSectionId} onChange={(e) => setLpForm({ ...lpForm, classSectionId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
              {(academic.classSections || []).map((cs: any) => <option key={cs.id} value={cs.id}>{cs.name}</option>)}
            </select>
            <select value={lpForm.subjectId} onChange={(e) => setLpForm({ ...lpForm, subjectId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
              {(academic.subjects || []).map((sub: any) => <option key={sub.id} value={sub.id}>{sub.name}</option>)}
            </select>
            <input type="text" required placeholder="Lesson title *" value={lpForm.title} onChange={(e) => setLpForm({ ...lpForm, title: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <input type="text" placeholder="Week label" value={lpForm.weekLabel} onChange={(e) => setLpForm({ ...lpForm, weekLabel: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <textarea required rows={3} placeholder="Learning objectives *" value={lpForm.objectives} onChange={(e) => setLpForm({ ...lpForm, objectives: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">Submit Plan</button>
          </form>
        </div>
      )}

      {tab === 'assignments' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-4 divide-y divide-slate-100">
            {assignments.map((a) => (
              <div key={a.id} className="py-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">{a.title} · {a.subject_name} ({a.section_name})</span>
                  <span className="text-[11px] tabular-nums text-slate-500">Due {a.due_date} · {a.max_score} pts</span>
                </div>
                <p className="text-xs text-slate-600 mt-1">{a.description}</p>
              </div>
            ))}
          </div>
          <form onSubmit={handlePublishAssignment} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Publish Assignment</h3>
            <input type="text" required placeholder="Assignment title *" value={asgForm.title} onChange={(e) => setAsgForm({ ...asgForm, title: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <select value={asgForm.classSectionId} onChange={(e) => setAsgForm({ ...asgForm, classSectionId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
              {(academic.classSections || []).map((cs: any) => <option key={cs.id} value={cs.id}>{cs.name}</option>)}
            </select>
            <select value={asgForm.subjectId} onChange={(e) => setAsgForm({ ...asgForm, subjectId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
              {(academic.subjects || []).map((sub: any) => <option key={sub.id} value={sub.id}>{sub.name}</option>)}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input type="date" value={asgForm.dueDate} onChange={(e) => setAsgForm({ ...asgForm, dueDate: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" />
              <input type="number" placeholder="Max pts" value={asgForm.maxScore} onChange={(e) => setAsgForm({ ...asgForm, maxScore: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
            </div>
            <textarea rows={2} placeholder="Instructions" value={asgForm.description} onChange={(e) => setAsgForm({ ...asgForm, description: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">Publish Assignment</button>
          </form>
        </div>
      )}

      {tab === 'leave' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-4 divide-y divide-slate-100">
            <h2 className="text-sm font-bold text-slate-900 pb-2">My Leave Requests</h2>
            {leaves.map((l) => (
              <div key={l.id} className="py-3 flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-slate-900 capitalize">{l.leave_type} Leave · {l.start_date} to {l.end_date}</div>
                  <div className="text-[11px] text-slate-500">{l.reason}</div>
                </div>
                <span className={`text-[11px] font-semibold capitalize ${l.status === 'approved' ? 'text-emerald-700' : l.status === 'rejected' ? 'text-rose-700' : 'text-amber-700'}`}>
                  {l.status}
                </span>
              </div>
            ))}
          </div>
          <form onSubmit={handleRequestLeave} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Apply for Leave</h3>
            <select value={leaveForm.leaveType} onChange={(e) => setLeaveForm({ ...leaveForm, leaveType: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
              <option value="annual">Annual Leave</option>
              <option value="sick">Medical / Sick Leave</option>
              <option value="conference">Academic Conference</option>
              <option value="emergency">Personal / Emergency</option>
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input type="date" value={leaveForm.startDate} onChange={(e) => setLeaveForm({ ...leaveForm, startDate: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" />
              <input type="date" value={leaveForm.endDate} onChange={(e) => setLeaveForm({ ...leaveForm, endDate: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" />
            </div>
            <textarea required rows={3} placeholder="Reason & handover coverage *" value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">Submit Leave Request</button>
          </form>
        </div>
      )}

      {tab === 'directory' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">School Staff Directory</h2>
            {!canSeeSalary && <span className="text-[11px] text-slate-500">Salary figures restricted to HR / Bursary</span>}
          </div>
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-3">Code</th>
                <th className="py-2.5 px-3">Name</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Department</th>
                <th className="py-2.5 px-3">Duty Post</th>
                {canSeeSalary && <th className="py-2.5 px-3 text-right">Salary</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {staffList.map((s) => (
                <tr key={s.id}>
                  <td className="py-2.5 px-3 font-mono text-slate-500">{s.employeeCode}</td>
                  <td className="py-2.5 px-3 font-semibold text-slate-900">{s.fullName}<div className="text-[11px] text-slate-400">{s.email}</div></td>
                  <td className="py-2.5 px-3 capitalize text-slate-700">{s.category}</td>
                  <td className="py-2.5 px-3 text-slate-600">{s.department}</td>
                  <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">{s.dutyPostCode}</td>
                  {canSeeSalary && <td className="py-2.5 px-3 text-right tabular-nums">{s.salaryAmount ? formatSchoolMoney(s.salaryAmount) : '—'}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 4.10 & 4.11 STUDENT PORTAL & MULTI-CHILD PARENT PORTAL
// ============================================================================
export const StudentParentPortal: React.FC<{ mode: 'student' | 'parent' }> = ({ mode }) => {
  if (mode === 'parent') {
    return <ParentSelfServicePortal />;
  }

  const { currentUser } = useAuth();
  const { currentSchool, currentConfig, governancePolicy, formatSchoolMoney } = useTenant();

  const [tab, setTab] = useState<'overview' | 'timetable' | 'virtual_classroom' | 'past_questions' | 'ai_study' | 'results' | 'attendance' | 'finance' | 'assignments' | 'comms'>('overview');
  const [stuTtBusy, setStuTtBusy] = useState(false);
  const [aiPastQuestion, setAiPastQuestion] = useState<PastQuestionItem | null>(null);
  const [students, setStudents] = useState<any[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [results, setResults] = useState<any[]>([]);
  const [reportCards, setReportCards] = useState<any[]>([]);
  const [selectedReportCard, setSelectedReportCard] = useState<any | null>(null);
  const [attendance, setAttendance] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [timetables, setTimetables] = useState<any[]>([]);
  const [comms, setComms] = useState<any>({ announcements: [], messages: [], meetings: [] });
  const [receiptModal, setReceiptModal] = useState<any | null>(null);
  const [studentScope, setStudentScope] = useState<any | null>(null);
  const [msgForm, setMsgForm] = useState({ recipientRoleOrId: 'teacher', subject: '', body: '' });
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const load = async () => {
    try {
      const [stuRes, ttRes, cmRes, scopeRes] = await Promise.all([
        apiClient.get('/students'),
        apiClient.get('/timetables'),
        apiClient.get('/comms/overview'),
        apiClient.get('/academic-engine/student-scope').catch(() => null),
      ]);
      const list = stuRes.students || [];
      setStudents(list);
      if (list.length && !selectedStudentId) {
        setSelectedStudentId(list[0].id);
      }
      setTimetables(ttRes.timetables || []);
      setComms(cmRes);
      if (scopeRes) setStudentScope(scopeRes);

      if (currentConfig.modules.results !== false) {
        const [resRes, rcRes] = await Promise.all([
          apiClient.get('/results').catch(() => ({ results: [] })),
          apiClient.get('/report-cards').catch(() => ({ reportCards: [] })),
        ]);
        setResults(resRes.results || []);
        setReportCards(rcRes.reportCards || []);
      }
      if (currentConfig.modules.attendance !== false) {
        const attRes = await apiClient.get('/attendance/students').catch(() => ({ attendance: [] }));
        setAttendance(attRes.attendance || []);
      }
      if (currentConfig.modules.finance !== false) {
        const [invRes, payRes] = await Promise.all([
          apiClient.get('/finance/invoices').catch(() => ({ invoices: [] })),
          apiClient.get('/finance/payments').catch(() => ({ payments: [] })),
        ]);
        setInvoices(invRes.invoices || []);
        setPayments(payRes.payments || []);
      }
      if (currentConfig.modules.assignments !== false) {
        const asgRes = await apiClient.get('/assignments').catch(() => ({ assignments: [] }));
        setAssignments(asgRes.assignments || []);
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const activeStudent = students.find((s) => s.id === selectedStudentId) || students[0];
  const stuResults = activeStudent ? results.filter((r) => r.student_id === activeStudent.id) : [];
  const stuAttendance = activeStudent ? attendance.filter((a) => a.student_id === activeStudent.id) : [];
  const stuInvoices = activeStudent ? invoices.filter((i) => i.student_id === activeStudent.id) : [];
  const stuPayments = activeStudent ? payments.filter((p) => p.student_id === activeStudent.id) : [];
  const stuTimetable = activeStudent ? timetables.filter((t) => t.class_section_id === activeStudent.currentSectionId) : [];
  const stuAssignments = activeStudent ? assignments.filter((a) => a.class_section_id === activeStudent.currentSectionId) : [];

  const totalCoeff = stuResults.reduce((s, r) => s + Number(r.coefficient || 1), 0);
  const weightedSum = stuResults.reduce((s, r) => s + Number(r.total_score || 0) * Number(r.coefficient || 1), 0);
  const averagePct = totalCoeff > 0 ? (weightedSum / totalCoeff).toFixed(1) : '0.0';
  const totalOutstanding = stuInvoices.reduce((s, i) => s + Number(i.balance_amount || 0), 0);

  const handleDownloadStudentTimetable = async (inline: boolean) => {
    setStuTtBusy(true);
    try {
      const qs = new URLSearchParams({ mode: 'class' });
      if (activeStudent?.id) qs.set('studentId', activeStudent.id);
      if (activeStudent?.currentSectionId) qs.set('classSectionId', activeStudent.currentSectionId);
      await downloadPdfFromApi(
        `/timetables/export.pdf?${qs.toString()}`,
        activeStudent ? `Timetable-${activeStudent.firstName}-${activeStudent.lastName}.pdf` : 'Class-Timetable.pdf',
        { inline, requiresAuth: true }
      );
    } catch (err: any) {
      setStatusMsg(err?.message || 'Unable to download class timetable PDF.');
    } finally {
      setStuTtBusy(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiClient.post('/comms/messages', {
      ...msgForm,
      subject: `[${activeStudent ? `${activeStudent.firstName} ${activeStudent.lastName}` : currentUser.displayName}] ${msgForm.subject}`,
    });
    setStatusMsg('Message sent to school staff.');
    setMsgForm({ recipientRoleOrId: 'teacher', subject: '', body: '' });
    await load();
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="text-xs text-slate-500 font-medium">
            {mode === 'parent' ? 'Parent & Guardian Family Portal' : 'Student Self-Service Portal'} · {currentSchool.name} · {currentUser.displayName}
          </div>
          <h1 className="text-2xl font-bold text-slate-900">
            {activeStudent ? `${activeStudent.firstName} ${activeStudent.lastName} (${activeStudent.admissionNumber})` : 'Academic Overview'}
          </h1>
          {studentScope?.student && (
            <div className="text-xs text-slate-600 mt-0.5">
              {[
                studentScope.student.education_system_name,
                studentScope.student.programme_name,
                studentScope.student.trade_code
                  ? `${studentScope.student.trade_code} — ${studentScope.student.trade_name}`
                  : studentScope.student.academic_section_name,
                studentScope.student.class_level_name,
                studentScope.student.section_name,
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}
        </div>

        {/* Multi-child switcher for Parents */}
        <div className="flex flex-wrap items-center gap-2">
          {mode === 'parent' && students.length > 1 && (
            <select
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="px-3 py-1.5 text-xs font-bold border border-blue-300 bg-blue-50 text-blue-900 rounded-lg"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  Child: {s.firstName} {s.lastName} ({s.admissionNumber})
                </option>
              ))}
            </select>
          )}
          {(['overview', 'timetable', 'virtual_classroom', 'past_questions', 'ai_study', 'results', 'attendance', 'finance', 'assignments', 'comms'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border capitalize cursor-pointer ${
                tab === t ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {t === 'comms'
                ? 'Messages'
                : t === 'finance'
                ? 'Fees & Receipts'
                : t === 'timetable'
                ? 'Timetable'
                : t === 'virtual_classroom'
                ? 'Classroom & Study Rooms'
                : t === 'past_questions'
                ? 'Past Questions'
                : t === 'ai_study'
                ? 'AI Study Tutor'
                : t}
            </button>
          ))}
        </div>
      </div>

      {statusMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center justify-between">
          <span>{statusMsg}</span>
          <button type="button" onClick={() => setStatusMsg(null)} className="font-bold">✕</button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Published Term Average</div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{averagePct}%</div>
          <div className="text-[11px] text-slate-500 mt-1">{stuResults.length} published subjects</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Attendance Logs</div>
          <div className="text-2xl font-bold text-emerald-700 tabular-nums mt-1">
            {stuAttendance.filter((a) => a.status === 'present').length}/{stuAttendance.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Days marked present</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Outstanding Tuition</div>
          <div className={`text-2xl font-bold tabular-nums mt-1 ${totalOutstanding > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
            {formatSchoolMoney(totalOutstanding, stuInvoices[0]?.currency)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">{stuPayments.length} receipts on record</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Active Assignments</div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{stuAssignments.length}</div>
          <div className="text-[11px] text-slate-500 mt-1">Due this term</div>
        </div>
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">Class Timetable</h2>
              <button
                type="button"
                disabled={stuTtBusy}
                onClick={() => handleDownloadStudentTimetable(false)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer disabled:opacity-60"
              >
                <Download className="w-3 h-3" />
                {stuTtBusy ? 'Preparing...' : 'Download PDF'}
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {stuTimetable.map((t) => (
                <div key={t.id} className="py-2 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-semibold text-slate-900">{t.day_of_week} · {t.subject_name}</span>
                    <div className="text-[11px] text-slate-500">{t.teacher_name} · {t.room_number}</div>
                  </div>
                  <span className="tabular-nums text-slate-600">{t.start_time}–{t.end_time}</span>
                </div>
              ))}
              {stuTimetable.length === 0 && <div className="py-4 text-xs text-slate-500">No timetable entries scheduled yet.</div>}
            </div>
            {(studentScope?.allocations || []).length > 0 && (
              <div className="pt-3 border-t border-slate-100">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Authorized Subjects &amp; Class Coefficients ({studentScope.allocations.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {studentScope.allocations.map((a: any) => (
                    <span
                      key={a.id}
                      className="px-2 py-1 rounded border border-slate-200 bg-slate-50 text-[11px] text-slate-800 font-medium"
                    >
                      {a.subject_name}{a.subject_code ? ` (${a.subject_code})` : ''} · Coeff {a.coefficient}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">School Announcements</h2>
            <div className="divide-y divide-slate-100">
              {(comms.announcements || []).map((a: any) => (
                <div key={a.id} className="py-2.5">
                  <div className="text-xs font-bold text-slate-900">{a.title}</div>
                  <p className="text-xs text-slate-600 mt-0.5">{a.content}</p>
                  <div className="text-[11px] text-slate-400 mt-0.5">Published by {a.published_by} · {a.created_at.slice(0, 10)}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'timetable' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Official Class Weekly Timetable</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeStudent ? `${activeStudent.firstName} ${activeStudent.lastName}` : 'Your class'} · Download a print-ready A4 landscape PDF anytime.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={stuTtBusy}
                onClick={() => handleDownloadStudentTimetable(true)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Eye className="w-3.5 h-3.5" />
                Preview PDF
              </button>
              <button
                type="button"
                disabled={stuTtBusy}
                onClick={() => handleDownloadStudentTimetable(false)}
                className="px-3.5 py-1.5 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5" />
                {stuTtBusy ? 'Preparing PDF...' : 'Download Timetable (PDF)'}
              </button>
            </div>
          </div>
          <WeeklyTimetableGrid entries={stuTimetable} mode="class" />
        </div>
      )}

      {tab === 'results' && (
        <div className="space-y-4">
          {reportCards.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <h2 className="text-sm font-bold text-slate-900">Approved Official Multi-Page Report Cards</h2>
              <div className="grid sm:grid-cols-2 gap-3">
                {reportCards.map((rc: any) => (
                  <div key={rc.id} className="rounded-lg border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        {rc.period_name || rc.period_id} ({rc.academic_year_name || rc.academic_year_id})
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {rc.verification_code} · Avg {Number(rc.weighted_average || 0).toFixed(2)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedReportCard(rc)}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        Preview &amp; Export (PDF / Word)
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Published Academic Results</h2>
              {reportCards[0] && (
                <button
                  type="button"
                  onClick={() => setSelectedReportCard(reportCards[0])}
                  className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>View Official A4 Report Card</span>
                </button>
              )}
            </div>
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-3">Subject</th>
                <th className="py-2.5 px-3 text-right">CA (40)</th>
                <th className="py-2.5 px-3 text-right">Exam (60)</th>
                <th className="py-2.5 px-3 text-right">Total</th>
                <th className="py-2.5 px-3">Grade</th>
                <th className="py-2.5 px-3">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stuResults.map((r) => (
                <tr key={r.id}>
                  <td className="py-2.5 px-3 font-semibold text-slate-900">{r.subject_name} ({r.subject_code})</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{r.ca_score}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{r.exam_score}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums font-bold">{r.total_score}%</td>
                  <td className="py-2.5 px-3 font-bold text-blue-700">{r.grade_letter}</td>
                  <td className="py-2.5 px-3 text-slate-600">{r.teacher_remarks}</td>
                </tr>
              ))}
              {stuResults.length === 0 && (
                <tr><td colSpan={6} className="py-6 text-center text-slate-500">No published results available yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        </div>
      )}

      {tab === 'attendance' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 divide-y divide-slate-100">
          {stuAttendance.map((a) => (
            <div key={a.id} className="py-2.5 flex items-center justify-between text-xs">
              <div>
                <span className="font-semibold text-slate-900 tabular-nums">{a.attendance_date}</span>
                {a.remarks && <span className="text-slate-500 ml-2">· {a.remarks}</span>}
              </div>
              <span className={`font-semibold capitalize ${a.status === 'present' ? 'text-emerald-700' : 'text-amber-700'}`}>{a.status}</span>
            </div>
          ))}
          {stuAttendance.length === 0 && <div className="py-6 text-center text-xs text-slate-500">No attendance records logged.</div>}
        </div>
      )}

      {tab === 'finance' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Fee Statements & Invoices</h2>
            <div className="divide-y divide-slate-100">
              {stuInvoices.map((inv) => (
                <div key={inv.id} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold text-slate-900">{inv.invoice_number} · {inv.description}</div>
                    <div className="text-[11px] text-slate-500 tabular-nums">Due {inv.due_date} · Paid {formatSchoolMoney(inv.paid_amount, inv.currency)}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold tabular-nums">{formatSchoolMoney(inv.balance_amount, inv.currency)} due</div>
                    <div className="text-[11px] capitalize text-slate-500">{inv.status.replace('_', ' ')}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Official Payment Receipts</h2>
            <div className="divide-y divide-slate-100">
              {stuPayments.map((p) => (
                <div key={p.id} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-mono font-bold text-slate-900">{p.receipt_number}</div>
                    <div className="text-[11px] text-slate-500 capitalize">{p.payment_method.replace('_', ' ')} · {p.created_at.slice(0, 10)}</div>
                  </div>
                  <div className="flex items-center space-x-2">
                    <span className="font-bold text-emerald-700 tabular-nums">{formatSchoolMoney(Math.abs(Number(p.amount)), p.currency)}</span>
                    <button type="button" onClick={() => setReceiptModal(p)} className="px-2 py-1 border border-slate-200 rounded text-[11px] font-semibold">
                      Print
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'assignments' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 divide-y divide-slate-100">
          {stuAssignments.map((a) => (
            <div key={a.id} className="py-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-900">{a.title} · {a.subject_name}</span>
                <span className="tabular-nums text-slate-500">Due {a.due_date} · Max {a.max_score} pts</span>
              </div>
              <p className="text-xs text-slate-600 mt-1">{a.description}</p>
            </div>
          ))}
          {stuAssignments.length === 0 && <div className="py-6 text-center text-xs text-slate-500">No assignments posted.</div>}
        </div>
      )}

      {tab === 'comms' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleSendMessage} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Contact Teachers & Administration</h2>
            <select value={msgForm.recipientRoleOrId} onChange={(e) => setMsgForm({ ...msgForm, recipientRoleOrId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
              <option value="teacher">Class Teacher / Faculty</option>
              <option value="bursar">Bursar / Fee Office</option>
              <option value="school_secretary">School Secretary / Registrar</option>
              <option value="principal">Principal's Office</option>
            </select>
            <input type="text" required placeholder="Subject / Meeting request *" value={msgForm.subject} onChange={(e) => setMsgForm({ ...msgForm, subject: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <textarea required rows={3} placeholder="Message details *" value={msgForm.body} onChange={(e) => setMsgForm({ ...msgForm, body: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <button type="submit" className="px-4 py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">Send Message</button>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Recent Messages</h2>
            <div className="divide-y divide-slate-100">
              {(comms.messages || []).slice(0, 6).map((m: any) => (
                <div key={m.id} className="py-2">
                  <div className="text-xs font-bold text-slate-900">{m.subject}</div>
                  <div className="text-[11px] text-slate-500">{m.sender_name} · {m.created_at.slice(0, 10)}</div>
                  <p className="text-xs text-slate-600 mt-0.5">{m.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'virtual_classroom' && (
        <VirtualClassroomHub mode="student" />
      )}

      {tab === 'past_questions' && (
        <PastQuestionsPanel
          mode="student"
          onStudyWithAi={(item) => {
            setAiPastQuestion(item);
            setTab('ai_study');
          }}
        />
      )}

      {tab === 'ai_study' && (
        <AiAssistantPanel
          mode="student"
          defaultClassName={studentScope?.student?.class_level_name || ''}
          linkedPastQuestion={aiPastQuestion}
          onClearPastQuestion={() => setAiPastQuestion(null)}
        />
      )}

      {/* Official Multi-Page A4 Report Card Modal */}
      {selectedReportCard && (
        <OfficialReportCardModal
          reportCard={selectedReportCard}
          schoolName={currentSchool.name}
          schoolMotto={currentSchool.motto}
          schoolAddress={currentSchool.address}
          schoolContact={[currentSchool.phone, currentSchool.email].filter(Boolean).join(' · ')}
          ministryLabels={governancePolicy?.ministryLabels}
          onClose={() => setSelectedReportCard(null)}
        />
      )}

      {/* Receipt Print Modal (with immutable Bursar digital signature snapshot) */}
      {receiptModal && (
        <OfficialReceiptModal
          payment={receiptModal}
          schoolName={currentSchool.name}
          schoolMotto={currentSchool.motto}
          onClose={() => setReceiptModal(null)}
          onPrintedCountUpdated={() => load()}
        />
      )}
    </div>
  );
};
