import React, { useEffect, useState } from 'react';
import { apiClient } from '../../services/api/apiClient.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useTenant } from '../../context/TenantContext.tsx';
import {
  Award,
  BookOpen,
  Bus,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  FlaskConical,
  HeartPulse,
  Home,
  Laptop,
  MessageSquare,
  Package,
  Send,
  ShieldAlert,
  Sliders,
  Trophy,
  Users,
  Utensils,
} from 'lucide-react';
import { ReportCardExportPanel } from '../reportcards/ReportCardExportPanel.tsx';
import { OperationsModulesSuite } from '../modules/OperationsModulesSuite.tsx';

type NavigateFn = (tab: string) => void;

// ============================================================================
// HEAD OF DEPARTMENT (HOD) PORTAL
// ============================================================================
export const HodPortal: React.FC<{ onNavigate: NavigateFn }> = ({ onNavigate }) => {
  const { currentUser } = useAuth();
  const { currentSchool } = useTenant();
  const [tab, setTab] = useState<'lessons' | 'results' | 'exports' | 'faculty'>('lessons');
  const [lessonPlans, setLessonPlans] = useState<any[]>([]);
  const [results, setResults] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = async () => {
    setErrorMsg(null);
    try {
      const [lpRes, resRes, stfRes] = await Promise.all([
        apiClient.get('/lesson-plans').catch(() => ({ lessonPlans: [] })),
        apiClient.get('/results').catch(() => ({ results: [] })),
        apiClient.get('/staff').catch(() => ({ staff: [] })),
      ]);
      setLessonPlans(lpRes.lessonPlans || []);
      setResults(resRes.results || []);
      setStaff(stfRes.staff || []);
    } catch (e: any) {
      setErrorMsg(e?.message || 'Unable to load departmental records.');
    }
  };

  useEffect(() => {
    load();
  }, [currentSchool.id]);

  const handleReviewPlan = async (id: string, status: 'approved' | 'rejected') => {
    setErrorMsg(null);
    setMsg(null);
    try {
      await apiClient.patch(`/lesson-plans/${id}`, { status });
      setMsg(`Lesson plan ${status}.`);
      await load();
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to update lesson plan status.');
    }
  };

  const handleVerifyResult = async (id: string) => {
    setErrorMsg(null);
    setMsg(null);
    try {
      await apiClient.patch(`/results/${id}/approve`, { status: 'verified' });
      setMsg('Assessment mark verified for departmental submission.');
      await load();
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to verify assessment mark.');
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="text-xs text-slate-500 font-medium">Head of Department Portal · {currentSchool.name} · {currentUser.displayName}</div>
          <h1 className="text-2xl font-bold text-slate-900">Departmental Supervision &amp; Academic Quality</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {([
            ['lessons', `Lesson Plans (${lessonPlans.length})`],
            ['results', `Mark Verification (${results.length})`],
            ['exports', 'Report Card Exports'],
            ['faculty', 'Faculty Roster'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                tab === key ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={load}
            className="min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Refresh
          </button>
        </div>
      </div>

      {msg && <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">{msg}</div>}
      {errorMsg && <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">{errorMsg}</div>}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Lesson Plans</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{lessonPlans.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Pending Review</div>
          <div className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">{lessonPlans.filter((l) => l.status === 'submitted').length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Mark Entries</div>
          <div className="text-2xl font-bold text-blue-700 mt-1 tabular-nums">{results.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Teaching Staff</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">{staff.filter((s) => s.category === 'teaching').length}</div>
        </div>
      </div>

      {tab === 'lessons' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Departmental Lesson Plan Approvals</h2>
            <button type="button" onClick={() => onNavigate('ops_timetable')} className="text-xs font-semibold text-blue-700 hover:underline">
              View Master Timetable →
            </button>
          </div>
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="py-2.5 px-4">Teacher</th>
                <th className="py-2.5 px-4">Class / Subject</th>
                <th className="py-2.5 px-4">Topic</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lessonPlans.map((lp) => (
                <tr key={lp.id}>
                  <td className="py-2.5 px-4 font-semibold text-slate-900">{lp.teacher_name}</td>
                  <td className="py-2.5 px-4">{lp.section_name} · {lp.subject_name}</td>
                  <td className="py-2.5 px-4">
                    <div className="font-semibold text-slate-800">{lp.title}</div>
                    <div className="text-slate-500">{lp.week_label} · {lp.objectives}</div>
                  </td>
                  <td className="py-2.5 px-4 capitalize font-semibold">{lp.status}</td>
                  <td className="py-2.5 px-4 text-right space-x-2">
                    {lp.status === 'submitted' ? (
                      <>
                        <button type="button" onClick={() => handleReviewPlan(lp.id, 'approved')} className="text-emerald-700 font-semibold hover:underline">Approve</button>
                        <button type="button" onClick={() => handleReviewPlan(lp.id, 'rejected')} className="text-rose-600 font-semibold hover:underline">Return</button>
                      </>
                    ) : (
                      <span className="text-slate-400">Reviewed</span>
                    )}
                  </td>
                </tr>
              ))}
              {lessonPlans.length === 0 && (
                <tr><td colSpan={5} className="p-6 text-center text-slate-500">No lesson plans submitted yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'results' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 font-bold text-sm text-slate-900">Department Assessment &amp; Mark Verification</div>
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="py-2.5 px-4">Student</th>
                <th className="py-2.5 px-4">Subject</th>
                <th className="py-2.5 px-4 text-right">Total</th>
                <th className="py-2.5 px-4">Grade</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {results.map((r) => (
                <tr key={r.id}>
                  <td className="py-2.5 px-4 font-semibold text-slate-900">{r.student_name}</td>
                  <td className="py-2.5 px-4">{r.subject_name}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold">{r.total_score}/{r.max_score || 100}</td>
                  <td className="py-2.5 px-4 font-bold text-blue-700">{r.grade_letter}</td>
                  <td className="py-2.5 px-4 capitalize">{r.status}</td>
                  <td className="py-2.5 px-4 text-right">
                    {r.status === 'submitted' ? (
                      <button type="button" onClick={() => handleVerifyResult(r.id)} className="text-blue-700 font-semibold hover:underline">Verify</button>
                    ) : (
                      <span className="text-slate-400 capitalize">{r.status}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'exports' && (
        <ReportCardExportPanel
          title="Head of Department Report Card Exports"
          subtitle="Preview and download A4 bilingual PDF and Word report cards as permitted by Super Admin RBAC."
        />
      )}

      {tab === 'faculty' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 font-bold text-sm text-slate-900">Faculty &amp; Teaching Staff</div>
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="py-2.5 px-4">Code</th>
                <th className="py-2.5 px-4">Name</th>
                <th className="py-2.5 px-4">Department</th>
                <th className="py-2.5 px-4">Duty Post</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {staff.map((s) => (
                <tr key={s.id}>
                  <td className="py-2.5 px-4 font-mono text-slate-500">{s.employeeCode}</td>
                  <td className="py-2.5 px-4 font-semibold text-slate-900">{s.fullName}<div className="text-[11px] text-slate-400">{s.email}</div></td>
                  <td className="py-2.5 px-4">{s.department}</td>
                  <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600">{s.dutyPostCode}</td>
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
// EXAMINATION OFFICER PORTAL
// ============================================================================
export const ExamOfficerPortal: React.FC<{ onNavigate: NavigateFn }> = ({ onNavigate }) => {
  const { currentUser } = useAuth();
  const { currentSchool } = useTenant();
  const [tab, setTab] = useState<'exports' | 'marks' | 'exams'>('exports');
  const [results, setResults] = useState<any[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = async () => {
    setErrorMsg(null);
    try {
      const resRes = await apiClient.get('/results');
      setResults(resRes.results || []);
    } catch (e: any) {
      setErrorMsg(e?.message || 'Unable to load submitted examination mark sheets.');
    }
  };

  useEffect(() => {
    load();
  }, [currentSchool.id]);

  const handleVerify = async (id: string) => {
    setErrorMsg(null);
    setMsg(null);
    try {
      await apiClient.patch(`/results/${id}/approve`, { status: 'verified' });
      setMsg('Result verified and ready for report card generation.');
      await load();
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to verify result.');
    }
  };

  const handleReturnMark = async (id: string) => {
    setErrorMsg(null);
    setMsg(null);
    try {
      await apiClient.patch(`/results/${id}/approve`, { status: 'draft' });
      setMsg('Result returned to teacher as draft for correction.');
      await load();
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to return result for correction.');
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="text-xs text-slate-500 font-medium">Examination Officer Portal · {currentSchool.name} · {currentUser.displayName}</div>
          <h1 className="text-2xl font-bold text-slate-900">Exams, Mark Verification &amp; Report Card Broadsheets</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setTab('exports')} className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${tab === 'exports' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'}`}>
            Report Card Exports
          </button>
          <button type="button" onClick={() => setTab('marks')} className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${tab === 'marks' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'}`}>
            Mark Sheets ({results.length})
          </button>
          <button type="button" onClick={() => setTab('exams')} className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${tab === 'exams' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'}`}>
            Exam Schedules &amp; Halls
          </button>
          <button type="button" onClick={load} className="min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer">
            Refresh
          </button>
          <button type="button" onClick={() => onNavigate('super_report_cards')} className="min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800 cursor-pointer">
            Open Report Card Studio
          </button>
        </div>
      </div>

      {msg && <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">{msg}</div>}
      {errorMsg && <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">{errorMsg}</div>}

      {tab === 'exports' && (
        <ReportCardExportPanel
          title="Examination Office Report Card Export Center"
          subtitle="Generate, verify, and download official A4 PDF and Word (.docx) terminal report cards."
        />
      )}

      {tab === 'marks' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 font-bold text-sm text-slate-900 flex items-center gap-2">
            <Award className="w-4 h-4 text-blue-700" />
            Submitted Examination &amp; CA Marks
          </div>
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="py-2.5 px-4">Student</th>
                <th className="py-2.5 px-4">Subject</th>
                <th className="py-2.5 px-4 text-right">CA</th>
                <th className="py-2.5 px-4 text-right">Exam</th>
                <th className="py-2.5 px-4 text-right">Total</th>
                <th className="py-2.5 px-4">Grade</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {results.map((r) => (
                <tr key={r.id}>
                  <td className="py-2.5 px-4 font-semibold text-slate-900">{r.student_name}</td>
                  <td className="py-2.5 px-4">{r.subject_name}</td>
                  <td className="py-2.5 px-4 text-right tabular-nums">{r.ca_score}</td>
                  <td className="py-2.5 px-4 text-right tabular-nums">{r.exam_score}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold">{r.total_score}/{r.max_score || 100}</td>
                  <td className="py-2.5 px-4 font-bold text-blue-700">{r.grade_letter}</td>
                  <td className="py-2.5 px-4 capitalize">{r.status}</td>
                  <td className="py-2.5 px-4 text-right space-x-2">
                    {r.status === 'submitted' ? (
                      <>
                        <button type="button" onClick={() => handleVerify(r.id)} className="text-emerald-700 font-semibold hover:underline cursor-pointer">Mark Verified</button>
                        <button type="button" onClick={() => handleReturnMark(r.id)} className="text-rose-600 font-semibold hover:underline cursor-pointer">Return for Correction</button>
                      </>
                    ) : (
                      <span className="text-slate-400 capitalize">{r.status}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'exams' && <OperationsModulesSuite viewKey="ops_examinations" />}
    </div>
  );
};

// ============================================================================
// ACADEMIC COORDINATOR PORTAL
// ============================================================================
export const AcademicCoordinatorPortal: React.FC<{ onNavigate: NavigateFn }> = ({ onNavigate }) => {
  const { currentUser } = useAuth();
  const { currentSchool } = useTenant();
  const [tab, setTab] = useState<'timetable' | 'lessons' | 'attendance' | 'exports'>('timetable');
  const [lessonPlans, setLessonPlans] = useState<any[]>([]);
  const [attendance, setAttendance] = useState<any[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = async () => {
    setErrorMsg(null);
    try {
      const [lp, att] = await Promise.all([
        apiClient.get('/lesson-plans').catch(() => ({ lessonPlans: [] })),
        apiClient.get('/attendance/students').catch(() => ({ attendance: [] })),
      ]);
      setLessonPlans(lp.lessonPlans || []);
      setAttendance(att.attendance || []);
    } catch (e: any) {
      setErrorMsg(e?.message || 'Unable to load academic coordination data.');
    }
  };

  useEffect(() => {
    load();
  }, [currentSchool.id]);

  const handleReviewLesson = async (id: string, status: 'approved' | 'rejected') => {
    setErrorMsg(null);
    setMsg(null);
    try {
      await apiClient.patch(`/lesson-plans/${id}`, { status });
      setMsg(`Lesson plan ${status === 'approved' ? 'approved' : 'returned for revision'}.`);
      await load();
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to update lesson plan status.');
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="text-xs text-slate-500 font-medium">Academic Coordinator Portal · {currentSchool.name} · {currentUser.displayName}</div>
          <h1 className="text-2xl font-bold text-slate-900">Timetables, Syllabus Tracking &amp; Academic Coordination</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {([
            ['timetable', 'Timetables & Rooms'],
            ['lessons', `Syllabus Coverage (${lessonPlans.length})`],
            ['attendance', `Attendance (${attendance.length})`],
            ['exports', 'Report Card Exports'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                tab === key ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={load}
            className="min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Refresh
          </button>
        </div>
      </div>

      {msg && <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">{msg}</div>}
      {errorMsg && <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">{errorMsg}</div>}

      {tab === 'timetable' && <OperationsModulesSuite viewKey="ops_timetable" />}

      {tab === 'lessons' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 divide-y divide-slate-100">
          <div className="pb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Curriculum &amp; Weekly Lesson Plan Submissions</h2>
            <button type="button" onClick={() => onNavigate('super_cameroon_academic')} className="text-xs font-semibold text-blue-700 hover:underline">
              Academic Systems &amp; Programmes →
            </button>
          </div>
          {lessonPlans.map((lp) => (
            <div key={lp.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div>
                <div className="font-bold text-slate-900">{lp.title} · {lp.subject_name} ({lp.section_name})</div>
                <div className="text-slate-500">{lp.teacher_name} · {lp.week_label} · {lp.objectives}</div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="font-semibold capitalize text-blue-700">{lp.status}</span>
                {lp.status === 'submitted' && (
                  <>
                    <button type="button" onClick={() => handleReviewLesson(lp.id, 'approved')} className="text-emerald-700 font-semibold hover:underline cursor-pointer">
                      Approve
                    </button>
                    <button type="button" onClick={() => handleReviewLesson(lp.id, 'rejected')} className="text-rose-600 font-semibold hover:underline cursor-pointer">
                      Return
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'attendance' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 font-bold text-sm text-slate-900">Student Attendance Tracking</div>
          <div className="divide-y divide-slate-100">
            {attendance.slice(0, 40).map((a) => (
              <div key={a.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                <div>
                  <span className="font-semibold text-slate-900">{a.student_name}</span> · <span className="font-mono text-slate-500">{a.attendance_date}</span>
                  {a.remarks && <span className="text-slate-500"> · {a.remarks}</span>}
                </div>
                <span className={`font-semibold capitalize ${a.status === 'present' ? 'text-emerald-700' : a.status === 'absent' ? 'text-rose-700' : 'text-amber-700'}`}>
                  {a.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'exports' && (
        <ReportCardExportPanel
          title="Academic Coordinator Report Card Exports"
          subtitle="Download and inspect terminal report cards across classes as allowed by Super Admin policy."
        />
      )}
    </div>
  );
};

// ============================================================================
// STUDENT WELFARE, GUIDANCE COUNSELOR & SCHOOL CLINIC (SHARED REAL WORKSPACE)
// ============================================================================
export const StudentSupportDutyPortal: React.FC<{
  mode: 'welfare' | 'counselor' | 'clinic';
  onNavigate: NavigateFn;
}> = ({ mode }) => {
  const { currentUser } = useAuth();
  const { currentSchool } = useTenant();
  const [students, setStudents] = useState<any[]>([]);
  const [cases, setCases] = useState<any[]>([]);
  const [attendance, setAttendance] = useState<any[]>([]);
  const [meetings, setMeetings] = useState<any[]>([]);
  const [messages, setMessages] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [msgForm, setMsgForm] = useState({ recipientRoleOrId: 'principal', subject: '', body: '' });
  const [meetingForm, setMeetingForm] = useState({ title: '', meetingDate: new Date().toISOString().slice(0, 10), location: mode === 'clinic' ? 'Campus Clinic' : 'Counseling Office', agenda: '' });
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const meta = {
    welfare: {
      title: 'Student Welfare & Safeguarding Portal',
      subtitle: 'Monitor student wellbeing, attendance concerns, conduct referrals, and parent follow-ups.',
      icon: ShieldAlert,
    },
    counselor: {
      title: 'Guidance & Counseling Portal',
      subtitle: 'Support student academic progression, career orientation, counseling appointments, and family advisories.',
      icon: Users,
    },
    clinic: {
      title: 'School Health & Clinic Officer Portal',
      subtitle: 'Quickly verify student guardian emergency contacts, medical absences, and health advisories.',
      icon: HeartPulse,
    },
  }[mode];

  const Icon = meta.icon;

  const load = async () => {
    setErrorMsg(null);
    try {
      const [stuRes, discRes, attRes, cmRes] = await Promise.all([
        apiClient.get('/students').catch(() => ({ students: [] })),
        apiClient.get('/discipline').catch(() => ({ cases: [] })),
        apiClient.get('/attendance/students').catch(() => ({ attendance: [] })),
        apiClient.get('/comms/overview').catch(() => ({ meetings: [], messages: [] })),
      ]);
      setStudents(stuRes.students || []);
      setCases(discRes.cases || []);
      setAttendance(attRes.attendance || []);
      setMeetings(cmRes.meetings || []);
      setMessages(cmRes.messages || []);
    } catch (e: any) {
      setErrorMsg(e?.message || 'Unable to load student support records.');
    }
  };

  useEffect(() => {
    load();
  }, [currentSchool.id]);

  const handleSendMsg = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNotice(null);
    try {
      await apiClient.post('/comms/messages', msgForm);
      setMsgForm({ recipientRoleOrId: 'principal', subject: '', body: '' });
      setNotice('Advisory memo dispatched securely.');
      await load();
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to dispatch advisory memo.');
    }
  };

  const handleScheduleMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNotice(null);
    try {
      await apiClient.post('/comms/meetings', meetingForm);
      setMeetingForm({ ...meetingForm, title: '', agenda: '' });
      setNotice('Support appointment scheduled.');
      await load();
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to schedule support appointment.');
    }
  };

  const filteredStudents = students.filter((s) =>
    `${s.firstName} ${s.lastName} ${s.admissionNumber}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="pb-4 border-b border-slate-200 flex items-start justify-between gap-4">
        <div>
          <div className="text-xs text-slate-500 font-medium">{currentSchool.name} · {currentUser.displayName}</div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2 mt-0.5">
            <Icon className="w-6 h-6 text-blue-700" />
            <span>{meta.title}</span>
          </h1>
          <p className="text-xs text-slate-600 mt-1">{meta.subtitle}</p>
        </div>
      </div>

      {notice && <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">{notice}</div>}
      {errorMsg && <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">{errorMsg}</div>}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Students Accessible</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{students.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Absences Logged</div>
          <div className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">{attendance.filter((a) => a.status === 'absent').length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Conduct Referrals</div>
          <div className="text-2xl font-bold text-rose-700 mt-1 tabular-nums">{cases.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Scheduled Meetings</div>
          <div className="text-2xl font-bold text-blue-700 mt-1 tabular-nums">{meetings.length}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-slate-900">Student &amp; Guardian Emergency Directory</h2>
            <input
              type="text"
              placeholder="Search student..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg w-52"
            />
          </div>
          <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
            {filteredStudents.map((s) => (
              <div key={s.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
                <div>
                  <div className="font-semibold text-slate-900">{s.firstName} {s.lastName} · <span className="font-mono text-slate-500">{s.admissionNumber}</span></div>
                  <div className="text-[11px] text-slate-500">
                    Guardians: {s.guardians?.map((g: any) => `${g.full_name} (${g.phone})`).join(', ') || s.emergencyContact || 'On file in registry'}
                  </div>
                </div>
                <span className="text-[11px] font-medium text-emerald-700 capitalize">{s.status}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-5">
          <form onSubmit={handleScheduleMeeting} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
            <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5 text-blue-700" /> Schedule Appointment</h3>
            <input type="text" required placeholder="Session title" value={meetingForm.title} onChange={(e) => setMeetingForm({ ...meetingForm, title: e.target.value })} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded" />
            <div className="grid grid-cols-2 gap-2">
              <input type="date" required value={meetingForm.meetingDate} onChange={(e) => setMeetingForm({ ...meetingForm, meetingDate: e.target.value })} className="px-2 py-1.5 text-xs border border-slate-300 rounded" />
              <input type="text" required value={meetingForm.location} onChange={(e) => setMeetingForm({ ...meetingForm, location: e.target.value })} className="px-2 py-1.5 text-xs border border-slate-300 rounded" />
            </div>
            <textarea rows={2} placeholder="Session notes / agenda" value={meetingForm.agenda} onChange={(e) => setMeetingForm({ ...meetingForm, agenda: e.target.value })} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded" />
            <button type="submit" className="w-full py-1.5 bg-slate-900 text-white text-xs font-semibold rounded">Save Appointment</button>
          </form>

          <form onSubmit={handleSendMsg} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
            <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5"><MessageSquare className="w-3.5 h-3.5 text-blue-700" /> Dispatch Internal Advisory</h3>
            <select value={msgForm.recipientRoleOrId} onChange={(e) => setMsgForm({ ...msgForm, recipientRoleOrId: e.target.value })} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded">
              <option value="principal">Principal</option>
              <option value="vice_principal">Vice Principal</option>
              <option value="discipline_master">Discipline Master</option>
              <option value="school_secretary">School Secretary</option>
              <option value="guardian">Parents / Guardians</option>
            </select>
            <input type="text" required placeholder="Subject" value={msgForm.subject} onChange={(e) => setMsgForm({ ...msgForm, subject: e.target.value })} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded" />
            <textarea rows={2} required placeholder="Confidential note or follow-up..." value={msgForm.body} onChange={(e) => setMsgForm({ ...msgForm, body: e.target.value })} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded" />
            <button type="submit" className="w-full py-1.5 bg-blue-700 text-white text-xs font-semibold rounded inline-flex items-center justify-center gap-1">
              <Send className="w-3 h-3" /> Send Memo
            </button>
          </form>
        </div>
      </div>

      {messages.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Recent Advisories &amp; Case Notes</h3>
          <div className="divide-y divide-slate-100">
            {messages.slice(0, 5).map((m) => (
              <div key={m.id} className="py-2 text-xs">
                <div className="font-semibold text-slate-900">{m.subject}</div>
                <div className="text-slate-600">{m.body}</div>
                <div className="text-[10px] text-slate-400">From {m.sender_name} · {String(m.created_at || '').slice(0, 10)}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// LIBRARIAN & STOREKEEPER PORTALS (BACKED BY LIVE OPERATIONS MODULES)
// ============================================================================
export const LibrarianPortal: React.FC = () => {
  const { currentUser } = useAuth();
  const { currentSchool } = useTenant();
  return (
    <div className="space-y-4">
      <div className="px-6 pt-6 max-w-7xl mx-auto">
        <div className="text-xs text-slate-500 font-medium">Library &amp; Learning Resources Portal · {currentSchool.name} · {currentUser.displayName}</div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2 mt-0.5">
          <BookOpen className="w-6 h-6 text-blue-700" />
          <span>Catalog, Borrowing &amp; Resource Circulation</span>
        </h1>
      </div>
      <OperationsModulesSuite viewKey="ops_library" />
    </div>
  );
};

export const StorekeeperPortal: React.FC = () => {
  const { currentUser } = useAuth();
  const { currentSchool } = useTenant();
  return (
    <div className="space-y-4">
      <div className="px-6 pt-6 max-w-7xl mx-auto">
        <div className="text-xs text-slate-500 font-medium">Stores, Assets &amp; Lab Inventory Portal · {currentSchool.name} · {currentUser.displayName}</div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2 mt-0.5">
          <Package className="w-6 h-6 text-blue-700" />
          <span>Inventory Control, Stock Tracking &amp; Campus Supplies</span>
        </h1>
      </div>
      <OperationsModulesSuite viewKey="ops_inventory" />
    </div>
  );
};

// ============================================================================
// ADDITIONAL CAMPUS CUSTOM DUTY-POST PORTALS (ALL BACKED BY LIVE API MODULES)
// ============================================================================
export const CampusOperationsDutyPortal: React.FC<{
  mode:
    | 'lab_technician'
    | 'boarding_master'
    | 'sports_master'
    | 'transport_officer'
    | 'cafeteria_manager'
    | 'ict_admin';
  onNavigate: NavigateFn;
}> = ({ mode, onNavigate }) => {
  const { currentUser, hasPerm } = useAuth();
  const { currentSchool } = useTenant();
  const [studentsCount, setStudentsCount] = useState(0);
  const [attendanceCount, setAttendanceCount] = useState(0);
  const [messages, setMessages] = useState<any[]>([]);
  const [memo, setMemo] = useState({ recipientRoleOrId: 'principal', subject: '', body: '' });
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showExports, setShowExports] = useState(false);

  const canExportReports = hasPerm('results', 'export') || hasPerm('results', 'approve');

  const cfg = {
    lab_technician: {
      title: 'Science & Technical Lab Technician Portal',
      subtitle: 'Manage laboratory reagents, apparatus inventory, workshop safety logs, and practical prep requests.',
      icon: FlaskConical,
      moduleView: 'ops_inventory' as const,
      moduleLabel: 'Lab Equipment & Consumables Register',
      quickLinks: [
        { tab: 'ops_timetable', label: 'Lab Practical Schedule' },
        { tab: 'ops_comms', label: 'Send Lab Safety Notice' },
      ],
    },
    boarding_master: {
      title: 'Boarding & Hostel Master Portal',
      subtitle: 'Oversee dormitory roll calls, evening study attendance, student welfare alerts, and guardian updates.',
      icon: Home,
      moduleView: 'ops_attendance' as const,
      moduleLabel: 'Boarding Roll Call & Daily Attendance',
      quickLinks: [
        { tab: 'mod_students', label: 'Boarder Student Directory' },
        { tab: 'ops_comms', label: 'Parent / House Notices' },
      ],
    },
    sports_master: {
      title: 'Sports & Co-Curricular Coordinator Portal',
      subtitle: 'Coordinate athletic fixtures, house schedules, sports kit inventory, and co-curricular announcements.',
      icon: Trophy,
      moduleView: 'ops_timetable' as const,
      moduleLabel: 'Fixtures, Training & Campus Schedule',
      quickLinks: [
        { tab: 'ops_inventory', label: 'Sports Kit & Equipment' },
        { tab: 'ops_comms', label: 'Event Broadcasts' },
      ],
    },
    transport_officer: {
      title: 'Transport & Fleet Coordinator Portal',
      subtitle: 'Manage school bus routes, vehicle records, driver assignments, and late-route parent communications.',
      icon: Bus,
      moduleView: 'ops_transport' as const,
      moduleLabel: 'Live Fleet, Routes & Drivers',
      quickLinks: [
        { tab: 'ops_attendance', label: 'Daily Pickup Attendance' },
        { tab: 'ops_comms', label: 'Route Alerts to Parents' },
      ],
    },
    cafeteria_manager: {
      title: 'Cafeteria & Refectory Manager Portal',
      subtitle: 'Track kitchen dry-goods stock, daily meal headcounts, hygiene checklists, and restock requisitions.',
      icon: Utensils,
      moduleView: 'ops_inventory' as const,
      moduleLabel: 'Pantry & Refectory Supplies Stock',
      quickLinks: [
        { tab: 'ops_attendance', label: 'Daily Student Headcount' },
        { tab: 'ops_comms', label: 'Menu & Supply Advisories' },
      ],
    },
    ict_admin: {
      title: 'Campus ICT & Systems Officer Portal',
      subtitle: 'Coordinate computer-lab schedules, digital asset inventory, staff notices, and authorized academic exports.',
      icon: Laptop,
      moduleView: 'ops_timetable' as const,
      moduleLabel: 'Computer Lab & Campus Timetables',
      quickLinks: [
        { tab: 'ops_inventory', label: 'IT Hardware & Devices' },
        { tab: 'ops_documents', label: 'Document Archive' },
      ],
    },
  }[mode];

  const Icon = cfg.icon;

  const loadSummary = async () => {
    setErrorMsg(null);
    try {
      const [stu, att, cm] = await Promise.all([
        apiClient.get('/students').catch(() => ({ students: [] })),
        apiClient.get('/attendance/students').catch(() => ({ attendance: [] })),
        apiClient.get('/comms/overview').catch(() => ({ messages: [] })),
      ]);
      setStudentsCount((stu.students || []).length);
      setAttendanceCount((att.attendance || []).length);
      setMessages(cm.messages || []);
    } catch (e: any) {
      setErrorMsg(e?.message || 'Unable to load duty portal summary.');
    }
  };

  useEffect(() => {
    loadSummary();
  }, [currentSchool.id, mode]);

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNotice(null);
    try {
      await apiClient.post('/comms/messages', memo);
      setMemo({ recipientRoleOrId: 'principal', subject: '', body: '' });
      setNotice('Department advisory sent successfully.');
      await loadSummary();
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to dispatch department advisory.');
    }
  };

  return (
    <div className="space-y-6 pb-8">
      <div className="px-6 pt-6 max-w-7xl mx-auto space-y-5">
        <div className="pb-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <div className="text-xs text-slate-500 font-medium">
              {currentSchool.name} · {currentUser.displayName}
            </div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2 mt-0.5">
              <Icon className="w-6 h-6 text-blue-700" />
              <span>{cfg.title}</span>
            </h1>
            <p className="text-xs text-slate-600 mt-1">{cfg.subtitle}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {cfg.quickLinks.map((ql) => (
              <button
                key={ql.tab}
                type="button"
                onClick={() => onNavigate(ql.tab)}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {ql.label}
              </button>
            ))}
            {canExportReports && (
              <button
                type="button"
                onClick={() => setShowExports((v) => !v)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                  showExports
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100'
                }`}
              >
                <Award className="inline w-3.5 h-3.5 mr-1" />
                {showExports ? 'Hide Report Exports' : 'Report Card Exports'}
              </button>
            )}
          </div>
        </div>

        {notice && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
            {notice}
          </div>
        )}
        {errorMsg && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Enrolled Students</div>
            <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{studentsCount}</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Attendance Logs</div>
            <div className="text-2xl font-bold text-blue-700 mt-1 tabular-nums">{attendanceCount}</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Recent Advisories</div>
            <div className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">{messages.length}</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Duty Workspace</div>
            <div className="text-sm font-bold text-slate-900 mt-2 truncate">{cfg.moduleLabel}</div>
          </div>
        </div>

        {showExports && canExportReports && (
          <ReportCardExportPanel
            title={`${cfg.title} — Report Card Exports`}
            subtitle="Report card export access is enabled for your role by Super Admin configuration."
          />
        )}

        <form onSubmit={handleDispatch} className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Send To</label>
            <select
              value={memo.recipientRoleOrId}
              onChange={(e) => setMemo({ ...memo, recipientRoleOrId: e.target.value })}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
            >
              <option value="principal">Principal</option>
              <option value="vice_principal">Vice Principal</option>
              <option value="bursar">Bursar</option>
              <option value="school_secretary">School Secretary</option>
              <option value="storekeeper">Storekeeper</option>
              <option value="guardian">Parents / Guardians</option>
            </select>
          </div>
          <div className="md:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Subject</label>
            <input
              type="text"
              required
              placeholder="Requisition, safety note, or alert"
              value={memo.subject}
              onChange={(e) => setMemo({ ...memo, subject: e.target.value })}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
            />
          </div>
          <div className="md:col-span-5">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Message</label>
            <input
              type="text"
              required
              placeholder="Brief operational update or request..."
              value={memo.body}
              onChange={(e) => setMemo({ ...memo, body: e.target.value })}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              className="w-full py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Send className="w-3 h-3" /> Send Memo
            </button>
          </div>
        </form>
      </div>

      <OperationsModulesSuite viewKey={cfg.moduleView} />
    </div>
  );
};

// ============================================================================
// DYNAMIC CUSTOM DUTY-POST PORTAL (FOR ANY FUTURE SUPER ADMIN-CREATED ROLE)
// ============================================================================
export const CustomDutyPortal: React.FC<{ onNavigate: NavigateFn }> = ({ onNavigate }) => {
  const { currentUser, portalResolution, hasPerm } = useAuth();
  const { currentSchool } = useTenant();

  const modules = [
    { key: 'students', tab: 'mod_students', label: 'Student Registry' },
    { key: 'attendance', tab: 'ops_attendance', label: 'Attendance Logs' },
    { key: 'timetable', tab: 'ops_timetable', label: 'Timetables & Rooms' },
    { key: 'examinations', tab: 'ops_examinations', label: 'Examinations' },
    { key: 'library', tab: 'ops_library', label: 'Library Catalog' },
    { key: 'inventory', tab: 'ops_inventory', label: 'Inventory & Supplies' },
    { key: 'transport', tab: 'ops_transport', label: 'Transport & Fleet' },
    { key: 'documents', tab: 'ops_documents', label: 'Documents & Certificates' },
    { key: 'communication', tab: 'ops_comms', label: 'Messages & Broadcasts' },
    { key: 'finance', tab: 'mod_finance', label: 'Fee Billing & Invoices' },
  ].filter((m) => hasPerm(m.key, 'view'));

  const canExportReports = hasPerm('results', 'export') || hasPerm('results', 'approve');

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="pb-4 border-b border-slate-200">
        <div className="text-xs text-slate-500 font-medium">
          {currentSchool.name} · {currentUser.displayName}
        </div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2 mt-0.5">
          <Sliders className="w-6 h-6 text-blue-700" />
          <span>{portalResolution?.dutyPostName || 'Custom Duty Post Portal'}</span>
        </h1>
        <p className="text-xs text-slate-600 mt-1">
          This workspace adapts automatically to the permissions assigned to your duty post by the Super Administrator.
        </p>
      </div>

      {modules.length > 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {modules.map((m) => (
            <button
              key={m.tab}
              type="button"
              onClick={() => onNavigate(m.tab)}
              className="p-4 bg-white border border-slate-200 hover:border-blue-400 rounded-xl text-left transition-colors cursor-pointer"
            >
              <div className="text-sm font-bold text-slate-900">{m.label}</div>
              <div className="text-[11px] text-blue-700 font-medium mt-1">Open module →</div>
            </button>
          ))}
        </div>
      ) : (
        <div className="p-6 bg-white border border-slate-200 rounded-xl text-sm text-slate-600">
          Your custom duty post is active, and no modules are assigned yet. Ask your Super Administrator to grant module permissions in Roles &amp; Duty Posts (RBAC).
        </div>
      )}

      {canExportReports && (
        <ReportCardExportPanel
          title="Authorized Report Card Exports"
          subtitle="Report card export permission is active for your custom duty post."
        />
      )}
    </div>
  );
};

// Icon export anchor to avoid unused import complaints
export { ClipboardCheck };
