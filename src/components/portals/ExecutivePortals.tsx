import React, { useEffect, useState } from 'react';
import { apiClient } from '../../services/api/apiClient.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useTenant } from '../../context/TenantContext.tsx';
import {
  CheckCircle2,
  XCircle,
  Users,
  GraduationCap,
  Calendar,
  FileText,
  Send,
  AlertTriangle,
  ClipboardCheck,
  Award,
} from 'lucide-react';
import { ReportCardExportPanel } from '../reportcards/ReportCardExportPanel.tsx';
import { PastQuestionsPanel } from '../modules/PastQuestionsPanel.tsx';
import { TimetableWorkspace } from '../modules/TimetableWorkspace.tsx';
import { ProgressionSheetsPanel } from '../academics/ProgressionSheetsPanel.tsx';
import { CertificatesAndHonoursPanel } from '../academics/CertificatesAndHonoursPanel.tsx';
import { UserProvisioningCenter } from '../superadmin/UserProvisioningCenter.tsx';

// ============================================================================
// PRINCIPAL EXECUTIVE PORTAL
// ============================================================================
export const PrincipalPortal: React.FC<{ onNavigate: (tab: string) => void }> = ({ onNavigate }) => {
  const { currentUser } = useAuth();
  const { currentSchool, formatSchoolMoney } = useTenant();
  const [metrics, setMetrics] = useState<any>(null);
  const [approvals, setApprovals] = useState<any[]>([]);
  const [results, setResults] = useState<any[]>([]);
  const [comms, setComms] = useState<any>({ announcements: [], meetings: [], tasks: [] });
  const [discipline, setDiscipline] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'overview' | 'approvals' | 'academics' | 'users' | 'meetings' | 'announcements'>('overview');
  const [announcementForm, setAnnouncementForm] = useState({ title: '', content: '', audience: 'all' });
  const [meetingForm, setMeetingForm] = useState({ title: '', meetingDate: new Date().toISOString().slice(0, 10), location: 'Boardroom A', agenda: '' });
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = async () => {
    setErrorMsg(null);
    try {
      const [m, apr, res, cm, disc] = await Promise.all([
        apiClient.get('/analytics/executive'),
        apiClient.get('/approvals'),
        apiClient.get('/results').catch(() => ({ results: [] })),
        apiClient.get('/comms/overview'),
        apiClient.get('/discipline').catch(() => ({ cases: [] })),
      ]);
      setMetrics(m);
      setApprovals(apr.approvals || []);
      setResults(res.results || []);
      setComms(cm);
      setDiscipline(disc.cases || []);
    } catch (e: any) {
      setErrorMsg(e?.message || 'Unable to load executive oversight data.');
    }
  };

  useEffect(() => {
    load();
  }, [currentSchool.id]);

  const handleDecision = async (id: string, status: 'approved' | 'rejected') => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await apiClient.patch(`/approvals/${id}`, { status, decisionNotes: `Decided by ${currentUser.displayName}` });
      setStatusMsg(`Approval item ${status}.`);
      await load();
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to update approval decision.');
    }
  };

  const handlePublishResult = async (resId: string) => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await apiClient.patch(`/results/${resId}/approve`, { status: 'published' });
      setStatusMsg('Result approved and published to student & parent portals.');
      await load();
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to publish result.');
    }
  };

  const handlePostAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await apiClient.post('/comms/announcements', announcementForm);
      setAnnouncementForm({ title: '', content: '', audience: 'all' });
      setStatusMsg('Official announcement published.');
      await load();
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to publish announcement.');
    }
  };

  const handleScheduleMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await apiClient.post('/comms/meetings', meetingForm);
      setMeetingForm({ title: '', meetingDate: new Date().toISOString().slice(0, 10), location: 'Boardroom A', agenda: '' });
      setStatusMsg('Management meeting scheduled.');
      await load();
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to schedule management meeting.');
    }
  };

  const pendingApprovals = approvals.filter((a) => a.status === 'pending');

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="text-xs text-slate-500 font-medium">
            Principal Executive Portal · {currentSchool.name} · {currentUser.displayName}
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Executive School Oversight</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {(['overview', 'approvals', 'academics', 'users', 'meetings', 'announcements'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setActiveTab(t)}
              className={`min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg border capitalize cursor-pointer ${
                activeTab === t ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {t === 'approvals' ? `Approvals (${pendingApprovals.length})` : t === 'users' ? 'Users & Logins' : t}
            </button>
          ))}
          <button
            type="button"
            onClick={() => onNavigate('super_report_cards')}
            className="min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800 cursor-pointer"
          >
            Report Card Studio
          </button>
        </div>
      </div>

      {statusMsg && <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">{statusMsg}</div>}
      {errorMsg && <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">{errorMsg}</div>}

      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Enrolled Students</div>
              <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{metrics?.studentsCount ?? 0}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Academic Average</div>
              <div className="text-2xl font-bold text-blue-700 mt-1 tabular-nums">{metrics?.averageAcademicScore ?? 0}%</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Fee Collection</div>
              <div className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">{formatSchoolMoney(metrics?.collectedTotal ?? 0)}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Open Discipline Cases</div>
              <div className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">{metrics?.openDiscipline ?? 0}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Pending Executive Authorizations</h3>
                <button type="button" onClick={() => setActiveTab('approvals')} className="text-xs text-blue-600 font-semibold">
                  View all →
                </button>
              </div>
              {pendingApprovals.length === 0 ? (
                <p className="text-xs text-slate-500">All pending executive approvals have been processed.</p>
              ) : (
                pendingApprovals.map((a) => (
                  <div key={a.id} className="p-3 border border-slate-200 rounded-lg flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-slate-900">{a.title}</div>
                      <div className="text-[11px] text-slate-500">{a.description} · Requested by {a.requested_by}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button type="button" onClick={() => handleDecision(a.id, 'approved')} className="px-2.5 py-1 bg-emerald-600 text-white text-xs font-semibold rounded">
                        Approve
                      </button>
                      <button type="button" onClick={() => handleDecision(a.id, 'rejected')} className="px-2.5 py-1 bg-red-600 text-white text-xs font-semibold rounded">
                        Reject
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Disciplinary & Policy Oversight</h3>
              {discipline.slice(0, 4).map((d) => (
                <div key={d.id} className="p-3 border border-slate-200 rounded-lg text-xs">
                  <div className="flex items-center justify-between font-semibold text-slate-900">
                    <span>{d.student_name} · {d.case_number}</span>
                    <span className="text-amber-700 capitalize">{d.status}</span>
                  </div>
                  <div className="text-slate-600 mt-0.5">{d.category}: {d.description}</div>
                </div>
              ))}
              <div className="flex flex-wrap gap-3 pt-2">
                <button type="button" onClick={() => onNavigate('super_report_cards')} className="text-xs font-semibold text-blue-600 hover:underline">
                  Report Cards & Digital Signatures →
                </button>
                <button type="button" onClick={() => onNavigate('ops_staff_hr')} className="text-xs font-semibold text-blue-600 hover:underline">
                  Staff Directory →
                </button>
                <button type="button" onClick={() => onNavigate('ops_documents')} className="text-xs font-semibold text-blue-600 hover:underline">
                  Official Documents →
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'approvals' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="py-2.5 px-4">Type</th>
                <th className="py-2.5 px-4">Request</th>
                <th className="py-2.5 px-4">Requested By</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Decision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {approvals.map((a) => (
                <tr key={a.id}>
                  <td className="py-2.5 px-4 font-mono text-slate-600">{a.approval_type}</td>
                  <td className="py-2.5 px-4">
                    <div className="font-semibold text-slate-900">{a.title}</div>
                    <div className="text-slate-500">{a.description}</div>
                  </td>
                  <td className="py-2.5 px-4">{a.requested_by}</td>
                  <td className="py-2.5 px-4 font-semibold capitalize">{a.status}</td>
                  <td className="py-2.5 px-4 text-right space-x-2">
                    {a.status === 'pending' ? (
                      <>
                        <button type="button" onClick={() => handleDecision(a.id, 'approved')} className="text-emerald-700 font-semibold hover:underline">Approve</button>
                        <button type="button" onClick={() => handleDecision(a.id, 'rejected')} className="text-red-600 font-semibold hover:underline">Reject</button>
                      </>
                    ) : (
                      <span className="text-slate-400">By {a.decision_by}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'academics' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 font-bold text-xs text-slate-900">
            Examination Results Verification & Publication Sign-off
          </div>
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="py-2.5 px-4">Student</th>
                <th className="py-2.5 px-4">Subject</th>
                <th className="py-2.5 px-4 text-right">Score</th>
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
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">{r.total_score}%</td>
                  <td className="py-2.5 px-4 font-bold">{r.grade_letter}</td>
                  <td className="py-2.5 px-4 capitalize font-semibold">{r.status}</td>
                  <td className="py-2.5 px-4 text-right">
                    {r.status !== 'published' ? (
                      <button type="button" onClick={() => handlePublishResult(r.id)} className="text-blue-600 font-semibold hover:underline">
                        Approve & Publish
                      </button>
                    ) : (
                      <span className="text-emerald-700 font-semibold">Published</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'meetings' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleScheduleMeeting} className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Schedule Management Meeting</h3>
            <input type="text" required placeholder="Meeting Title" value={meetingForm.title} onChange={(e) => setMeetingForm({ ...meetingForm, title: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
            <div className="grid grid-cols-2 gap-2">
              <input type="date" required value={meetingForm.meetingDate} onChange={(e) => setMeetingForm({ ...meetingForm, meetingDate: e.target.value })} className="px-3 py-2 text-xs border border-slate-300 rounded-lg" />
              <input type="text" required placeholder="Location" value={meetingForm.location} onChange={(e) => setMeetingForm({ ...meetingForm, location: e.target.value })} className="px-3 py-2 text-xs border border-slate-300 rounded-lg" />
            </div>
            <textarea rows={3} placeholder="Agenda points..." value={meetingForm.agenda} onChange={(e) => setMeetingForm({ ...meetingForm, agenda: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
            <button type="submit" className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg">Schedule Meeting</button>
          </form>
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Upcoming Management Meetings</h3>
            {(comms.meetings || []).map((m: any) => (
              <div key={m.id} className="p-3 border border-slate-200 rounded-lg text-xs">
                <div className="font-bold text-slate-900">{m.title}</div>
                <div className="text-slate-500 mt-0.5 font-mono tabular-nums">{m.meeting_date} · {m.start_time} · {m.location}</div>
                <div className="text-slate-600 mt-1">{m.agenda}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'announcements' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handlePostAnnouncement} className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Broadcast School Announcement</h3>
            <input type="text" required placeholder="Announcement Headline" value={announcementForm.title} onChange={(e) => setAnnouncementForm({ ...announcementForm, title: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
            <select value={announcementForm.audience} onChange={(e) => setAnnouncementForm({ ...announcementForm, audience: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg">
              <option value="all">All School Users</option>
              <option value="staff">Staff & Faculty Only</option>
              <option value="parents">Parents & Students</option>
            </select>
            <textarea rows={4} required placeholder="Official directive or bulletin..." value={announcementForm.content} onChange={(e) => setAnnouncementForm({ ...announcementForm, content: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
            <button type="submit" className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5">
              <Send className="w-3.5 h-3.5" />
              Publish Announcement
            </button>
          </form>
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Recent Announcements</h3>
            {(comms.announcements || []).map((a: any) => (
              <div key={a.id} className="p-3 border border-slate-200 rounded-lg text-xs">
                <div className="font-bold text-slate-900">{a.title}</div>
                <div className="text-slate-600 mt-1">{a.content}</div>
                <div className="text-[11px] text-slate-400 mt-1">Audience: {a.audience} · By {a.published_by}</div>
              </div>
            ))}
          </div>
        </div>
      )}
      {activeTab === 'users' && (
        <UserProvisioningCenter portalLabel={`Principal · ${currentSchool.name} · User Provisioning`} />
      )}
    </div>
  );
};

// ============================================================================
// VICE PRINCIPAL DAILY OPERATIONS PORTAL
// ============================================================================
export const VicePrincipalPortal: React.FC<{ onNavigate: (tab: string) => void }> = ({ onNavigate }) => {
  const { currentUser } = useAuth();
  const { currentSchool } = useTenant();
  const [lessonPlans, setLessonPlans] = useState<any[]>([]);
  const [staffAttendance, setStaffAttendance] = useState<any[]>([]);
  const [studentAttendance, setStudentAttendance] = useState<any[]>([]);
  const [leaves, setLeaves] = useState<any[]>([]);
  const [staffList, setStaffList] = useState<any[]>([]);
  const [vpTab, setVpTab] = useState<'operations' | 'timetable' | 'progression' | 'certificates' | 'users' | 'past_questions'>('operations');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = async () => {
    setErrorMsg(null);
    try {
      const [lp, sa, sta, lv, stf] = await Promise.all([
        apiClient.get('/lesson-plans'),
        apiClient.get('/staff/attendance'),
        apiClient.get('/attendance/students'),
        apiClient.get('/hr/leaves'),
        apiClient.get('/staff'),
      ]);
      setLessonPlans(lp.lessonPlans || []);
      setStaffAttendance(sa.records || []);
      setStudentAttendance(sta.attendance || []);
      setLeaves(lv.leaves || []);
      setStaffList(stf.staff || []);
    } catch (e: any) {
      setErrorMsg(e?.message || 'Unable to load daily operations data.');
    }
  };

  useEffect(() => {
    load();
  }, [currentSchool.id]);

  const handleReviewLesson = async (id: string, status: 'approved' | 'rejected') => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await apiClient.patch(`/lesson-plans/${id}`, { status });
      setStatusMsg(`Lesson plan ${status}.`);
      await load();
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to update lesson plan status.');
    }
  };

  const handleAssignSubstitute = async (leaveId: string, substituteStaffId: string) => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await apiClient.patch(`/hr/leaves/${leaveId}`, { status: 'approved', substituteStaffId, reviewNotes: 'Substitute coordinated by Vice Principal' });
      setStatusMsg('Substitute teacher assigned and leave coordinated.');
      await load();
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to assign substitute teacher.');
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="text-xs text-slate-500 font-medium">Vice Principal Portal · {currentSchool.name} · {currentUser.displayName}</div>
          <h1 className="text-2xl font-bold text-slate-900">Daily Operations & Academic Supervision</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setVpTab('operations')}
            className={`min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
              vpTab === 'operations' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            Daily Operations
          </button>
          <button
            type="button"
            onClick={() => setVpTab('timetable')}
            className={`min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
              vpTab === 'timetable' ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            Timetable Builder
          </button>
          <button
            type="button"
            onClick={() => setVpTab('users')}
            className={`min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
              vpTab === 'users' ? 'bg-indigo-700 text-white border-indigo-700' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            Users &amp; Logins
          </button>
          <button
            type="button"
            onClick={() => setVpTab('past_questions')}
            className={`min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
              vpTab === 'past_questions' ? 'bg-blue-700 text-white border-blue-700' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            Past Questions Bank
          </button>
          <button
            type="button"
            onClick={() => setVpTab('progression')}
            className={`min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
              vpTab === 'progression' ? 'bg-violet-700 text-white border-violet-700' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            Progression Sheets
          </button>
          <button
            type="button"
            onClick={() => setVpTab('certificates')}
            className={`min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
              vpTab === 'certificates' ? 'bg-amber-600 text-white border-amber-600' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            Certificates &amp; Honours
          </button>
          <button type="button" onClick={() => onNavigate('super_report_cards')} className="min-h-[40px] px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer">
            Report Card Studio
          </button>
          <button type="button" onClick={() => onNavigate('ops_examinations')} className="min-h-[40px] px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer">
            Exam Coordination
          </button>
        </div>
      </div>

      {statusMsg && <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">{statusMsg}</div>}
      {errorMsg && <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">{errorMsg}</div>}

      {vpTab === 'timetable' ? (
        <TimetableWorkspace compact />
      ) : vpTab === 'progression' ? (
        <ProgressionSheetsPanel mode="manager" />
      ) : vpTab === 'certificates' ? (
        <CertificatesAndHonoursPanel mode="staff" />
      ) : vpTab === 'users' ? (
        <UserProvisioningCenter portalLabel={`Vice Principal · ${currentSchool.name} · User Provisioning`} />
      ) : vpTab === 'past_questions' ? (
        <PastQuestionsPanel mode="manage" />
      ) : (
        <>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Staff Checked In Today</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{staffAttendance.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Student Roll Records</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{studentAttendance.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Lesson Plans Pending</div>
          <div className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">
            {lessonPlans.filter((l) => l.status === 'submitted').length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Substitute Requests</div>
          <div className="text-2xl font-bold text-blue-700 mt-1 tabular-nums">
            {leaves.filter((l) => l.status === 'pending').length}
          </div>
        </div>
      </div>

      {/* Lesson Delivery Monitoring */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 font-bold text-xs text-slate-900">
          Lesson Plan & Curriculum Delivery Monitoring
        </div>
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
            <tr>
              <th className="py-2.5 px-4">Teacher</th>
              <th className="py-2.5 px-4">Class / Subject</th>
              <th className="py-2.5 px-4">Topic & Objectives</th>
              <th className="py-2.5 px-4">Status</th>
              <th className="py-2.5 px-4 text-right">Review</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {lessonPlans.map((lp) => (
              <tr key={lp.id}>
                <td className="py-2.5 px-4 font-semibold text-slate-900">{lp.teacher_name}</td>
                <td className="py-2.5 px-4">{lp.section_name} · {lp.subject_name}</td>
                <td className="py-2.5 px-4">
                  <div className="font-semibold">{lp.title} ({lp.week_label})</div>
                  <div className="text-slate-500">{lp.objectives}</div>
                </td>
                <td className="py-2.5 px-4 capitalize font-semibold">{lp.status}</td>
                <td className="py-2.5 px-4 text-right space-x-2">
                  {lp.status === 'submitted' ? (
                    <>
                      <button type="button" onClick={() => handleReviewLesson(lp.id, 'approved')} className="text-emerald-700 font-semibold hover:underline">Approve</button>
                      <button type="button" onClick={() => handleReviewLesson(lp.id, 'rejected')} className="text-red-600 font-semibold hover:underline">Return</button>
                    </>
                  ) : (
                    <span className="text-slate-400">Reviewed</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Substitute Teacher Coordination */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <h3 className="text-sm font-bold text-slate-900">Teacher Absence & Substitute Coordination</h3>
        {leaves.map((lv) => (
          <div key={lv.id} className="p-3 border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div>
              <div className="font-bold text-slate-900">{lv.staff_name} · {lv.leave_type}</div>
              <div className="text-slate-500 font-mono tabular-nums">{lv.start_date} to {lv.end_date} · {lv.reason}</div>
            </div>
            <div className="flex items-center gap-2">
              {lv.status === 'pending' ? (
                <select
                  defaultValue={lv.substitute_staff_id || ''}
                  onChange={(e) => {
                    if (e.target.value) handleAssignSubstitute(lv.id, e.target.value);
                  }}
                  className="px-2.5 py-1.5 border border-slate-300 rounded text-xs"
                >
                  <option value="">Assign Substitute & Approve...</option>
                  {staffList.filter((s) => s.category === 'teaching').map((s) => (
                    <option key={s.id} value={s.id}>{s.fullName}</option>
                  ))}
                </select>
              ) : (
                <span className="text-emerald-700 font-semibold capitalize">{lv.status}</span>
              )}
            </div>
          </div>
        ))}
      </div>
      {/* Report Card Export Center (Configured by Super Admin) */}
      <ReportCardExportPanel
        title="Vice Principal Report Card Export & Verification"
        subtitle="Preview and download official A4 bilingual PDF and editable Word (.docx) report cards."
      />
        </>
      )}
    </div>
  );
};

// ============================================================================
// ADMINISTRATION & MANAGEMENT PORTAL (+ AUTOMATIC DUTY-POST FALLBACK)
// ============================================================================
export const AdministrationPortal: React.FC<{ onNavigate: (tab: string) => void }> = ({ onNavigate }) => {
  const { currentUser, portalResolution } = useAuth();
  const { currentSchool } = useTenant();
  const [comms, setComms] = useState<any>({ announcements: [], meetings: [], tasks: [], notifications: [] });
  const [approvals, setApprovals] = useState<any[]>([]);
  const [msgForm, setMsgForm] = useState({ recipientRoleOrId: 'principal', subject: '', body: '' });
  const [sentNotice, setSentNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = async () => {
    setErrorMsg(null);
    try {
      const [c, a] = await Promise.all([apiClient.get('/comms/overview'), apiClient.get('/approvals')]);
      setComms(c);
      setApprovals(a.approvals || []);
    } catch (e: any) {
      setErrorMsg(e?.message || 'Unable to load departmental workspace data.');
    }
  };

  useEffect(() => {
    load();
  }, [currentSchool.id]);

  const handleSendCorrespondence = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSentNotice(null);
    try {
      await apiClient.post('/comms/messages', msgForm);
      setMsgForm({ recipientRoleOrId: 'principal', subject: '', body: '' });
      setSentNotice('Internal correspondence dispatched.');
      await load();
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to send internal memo.');
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {portalResolution?.isFallback && (
        <div className="p-4 bg-amber-50 border border-amber-300 rounded-lg flex items-start gap-3 text-xs text-amber-950">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">Authorized Duty-Post Fallback Workspace Active</div>
            <p className="mt-0.5">{portalResolution.notice}</p>
          </div>
        </div>
      )}

      {errorMsg && <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">{errorMsg}</div>}

      <div className="pb-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs text-slate-500 font-medium">
            Administration Portal · {currentSchool.name} · Duty Post: {portalResolution?.dutyPostName || currentUser.dutyPostCode}
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Departmental & Administrative Workspace</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => onNavigate('ops_staff_hr')} className="min-h-[40px] px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer">
            Staff Directory
          </button>
          <button type="button" onClick={() => onNavigate('mod_students')} className="min-h-[40px] px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer">
            Student Directory
          </button>
          <button type="button" onClick={() => onNavigate('ops_documents')} className="min-h-[40px] px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer">
            Official Documents
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Assigned Tasks & Meetings</h3>
          {(comms.tasks || []).map((t: any) => (
            <div key={t.id} className="p-2.5 border border-slate-200 rounded text-xs">
              <div className="font-semibold text-slate-900">{t.title}</div>
              <div className="text-slate-500 font-mono tabular-nums mt-0.5">Due: {t.due_date} · Priority: {t.priority}</div>
            </div>
          ))}
          {(comms.meetings || []).map((m: any) => (
            <div key={m.id} className="p-2.5 bg-slate-50 border border-slate-200 rounded text-xs">
              <div className="font-semibold text-slate-900">{m.title}</div>
              <div className="text-slate-500 font-mono tabular-nums">{m.meeting_date} · {m.location}</div>
            </div>
          ))}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Internal Correspondence</h3>
          {sentNotice && <div className="p-2 bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 rounded">{sentNotice}</div>}
          <form onSubmit={handleSendCorrespondence} className="space-y-2">
            <select value={msgForm.recipientRoleOrId} onChange={(e) => setMsgForm({ ...msgForm, recipientRoleOrId: e.target.value })} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded">
              <option value="principal">Principal</option>
              <option value="vice_principal">Vice Principal</option>
              <option value="bursar">Bursar</option>
              <option value="school_secretary">School Secretary</option>
              <option value="super_admin">Super Administrator</option>
            </select>
            <input type="text" required placeholder="Subject" value={msgForm.subject} onChange={(e) => setMsgForm({ ...msgForm, subject: e.target.value })} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded" />
            <textarea rows={2} required placeholder="Memo content..." value={msgForm.body} onChange={(e) => setMsgForm({ ...msgForm, body: e.target.value })} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded" />
            <button type="submit" className="px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded">Send Memo</button>
          </form>
          <div className="space-y-2 pt-2 border-t border-slate-100">
            {(comms.messages || []).slice(0, 4).map((m: any) => (
              <div key={m.id} className="text-xs border-b border-slate-100 pb-2">
                <div className="font-semibold text-slate-900">{m.subject}</div>
                <div className="text-slate-600">{m.body}</div>
                <div className="text-[10px] text-slate-400">From: {m.sender_name}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Administrative Announcements & Approvals</h3>
          {(comms.announcements || []).slice(0, 3).map((a: any) => (
            <div key={a.id} className="p-2.5 border border-slate-200 rounded text-xs">
              <div className="font-semibold text-slate-900">{a.title}</div>
              <div className="text-slate-600 mt-0.5">{a.content}</div>
            </div>
          ))}
          <div className="pt-2 border-t border-slate-100 text-xs text-slate-500">
            Active Approvals Tracked: <span className="font-bold text-slate-900 tabular-nums">{approvals.length}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
