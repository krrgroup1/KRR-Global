import React, { useEffect, useState } from 'react';
import { apiClient } from '../../services/api/apiClient.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useTenant } from '../../context/TenantContext.tsx';
import { Download, RefreshCw, Plus, Archive, CheckCircle2, Lock } from 'lucide-react';

export const OperationsModulesSuite: React.FC<{ viewKey: string }> = ({ viewKey }) => {
  const { currentSchool, currentConfig, formatSchoolMoney } = useTenant();
  const { hasPerm } = useAuth();

  const [data, setData] = useState<any>({});
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [payPeriod, setPayPeriod] = useState('2026-12');

  const [staffForm, setStaffForm] = useState({ fullName: '', email: '', phone: '', category: 'teaching', dutyPostCode: 'teacher', department: 'Sciences', salaryAmount: '4500' });
  const [ttForm, setTtForm] = useState({ classSectionId: '', dayOfWeek: 'Monday', periodNumber: '3', startTime: '10:30', endTime: '11:30', subjectId: '', teacherStaffId: '', roomNumber: 'Room 104' });
  const [examForm, setExamForm] = useState({ name: '', subjectId: '', classLevelId: '', examDate: new Date().toISOString().slice(0, 10), startTime: '09:00', hallName: 'Main Exam Hall', invigilatorName: 'Dr. Leonard Euler' });
  const [bookForm, setBookForm] = useState({ isbn: '', title: '', author: '', category: 'Reference', totalCopies: '5', shelfLocation: 'A-12' });
  const [loanForm, setLoanForm] = useState({ bookId: '', borrowerName: '', dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10) });
  const [itemForm, setItemForm] = useState({ name: '', category: 'Laboratory', quantity: '15', reorderThreshold: '5', unitCost: '85', location: 'Science Store' });
  const [prForm, setPrForm] = useState({ itemName: '', quantity: '10', estimatedCost: '450', department: 'Sciences' });
  const [routeForm, setRouteForm] = useState({ routeCode: '', routeName: '', vehicleNumber: '', driverName: '', driverPhone: '', capacity: '35' });
  const [annForm, setAnnForm] = useState({ title: '', content: '', audience: 'all', priority: 'normal' });

  const load = async () => {
    try {
      if (viewKey === 'ops_staff_hr' || viewKey === 'ops_payroll' || viewKey === 'mod_payroll') {
        const [stf, lv] = await Promise.all([apiClient.get('/staff'), apiClient.get('/hr/leaves').catch(() => ({ leaves: [] }))]);
        let payroll: any[] = [];
        if (currentConfig.modules.payroll !== false && hasPerm('payroll', 'view')) {
          const pr = await apiClient.get('/payroll').catch(() => ({ records: [] }));
          payroll = pr.records || [];
        }
        setData({ staff: stf.staff || [], canSeeSalary: stf.canSeeSalary, leaves: lv.leaves || [], payroll });
      } else if (viewKey === 'ops_timetable') {
        const [tt, acad, stf] = await Promise.all([apiClient.get('/timetables'), apiClient.get('/academic/overview'), apiClient.get('/staff')]);
        setData({ timetables: tt.timetables || [], academic: acad, staff: stf.staff || [] });
        if (acad.classSections?.[0] && !ttForm.classSectionId) {
          setTtForm((p) => ({
            ...p,
            classSectionId: acad.classSections[0].id,
            subjectId: acad.subjects?.[0]?.id || '',
            teacherStaffId: stf.staff?.find((s: any) => s.category === 'teaching')?.id || stf.staff?.[0]?.id || '',
          }));
        }
      } else if (viewKey === 'ops_attendance' || viewKey === 'mod_attendance') {
        if (currentConfig.modules.attendance === false) return setData({ disabled: 'attendance' });
        const [stuAtt, stfAtt] = await Promise.all([apiClient.get('/attendance/students'), apiClient.get('/staff/attendance')]);
        setData({ studentAttendance: stuAtt.attendance || [], staffAttendance: stfAtt.records || [] });
      } else if (viewKey === 'ops_examinations' || viewKey === 'mod_examinations') {
        if (currentConfig.modules.examinations === false) return setData({ disabled: 'examinations' });
        const [ex, acad] = await Promise.all([apiClient.get('/examinations'), apiClient.get('/academic/overview')]);
        setData({ examinations: ex.examinations || [], academic: acad });
        if (acad.subjects?.[0] && !examForm.subjectId) {
          setExamForm((p) => ({ ...p, subjectId: acad.subjects[0].id, classLevelId: acad.classLevels?.[0]?.id || '' }));
        }
      } else if (viewKey === 'ops_library' || viewKey === 'mod_library') {
        if (currentConfig.modules.library === false) return setData({ disabled: 'library' });
        const lib = await apiClient.get('/library');
        setData(lib);
        if (lib.books?.[0] && !loanForm.bookId) {
          setLoanForm((p) => ({ ...p, bookId: lib.books[0].id }));
        }
      } else if (viewKey === 'ops_inventory' || viewKey === 'mod_inventory') {
        if (currentConfig.modules.inventory === false) return setData({ disabled: 'inventory' });
        const inv = await apiClient.get('/inventory');
        setData(inv);
      } else if (viewKey === 'ops_transport' || viewKey === 'mod_transport') {
        if (currentConfig.modules.transport === false) return setData({ disabled: 'transport' });
        const tr = await apiClient.get('/transport');
        setData(tr);
      } else if (viewKey === 'ops_documents') {
        const docs = await apiClient.get('/documents');
        setData(docs);
      } else if (viewKey === 'ops_comms' || viewKey === 'mod_communication') {
        if (currentConfig.modules.communication === false) return setData({ disabled: 'communication' });
        const cm = await apiClient.get('/comms/overview');
        setData(cm);
      } else if (viewKey === 'ops_audit_db') {
        const logs = await apiClient.get('/audit-logs');
        setData(logs);
      } else if (viewKey === 'ops_system_health') {
        const health = await apiClient.get('/system/health');
        setData(health);
      }
    } catch (err: any) {
      setStatusMsg(err.message || 'Access error.');
    }
  };

  useEffect(() => {
    load();
  }, [viewKey]);

  if (data.disabled) {
    return (
      <div className="p-8 max-w-3xl mx-auto">
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
          <Lock className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="text-lg font-bold text-slate-900 capitalize">{data.disabled} Module Disabled</h2>
          <p className="text-xs text-slate-500">This optional module is disabled in Module Manager. No underlying records were deleted.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {statusMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center justify-between">
          <span>{statusMsg}</span>
          <button type="button" onClick={() => setStatusMsg(null)} className="font-bold">✕</button>
        </div>
      )}

      {/* STAFF HR & PAYROLL */}
      {(viewKey === 'ops_staff_hr' || viewKey === 'ops_payroll' || viewKey === 'mod_payroll') && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <div className="text-xs text-slate-500 font-medium">{currentSchool.name} · Human Resources</div>
              <h1 className="text-2xl font-bold text-slate-900">Centralized Staff Directory, Leave & Payroll</h1>
            </div>
            {hasPerm('payroll', 'create') && currentConfig.modules.payroll !== false && (
              <div className="flex items-center space-x-2">
                <input type="text" value={payPeriod} onChange={(e) => setPayPeriod(e.target.value)} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg w-28 font-mono" />
                <button
                  type="button"
                  onClick={async () => {
                    const res = await apiClient.post('/payroll/run', { payPeriod });
                    setStatusMsg(`Disbursed payroll for ${res.createdCount} staff (${payPeriod}).`);
                    await load();
                  }}
                  className="px-3 py-1.5 bg-slate-900 text-white text-xs font-bold rounded-lg"
                >
                  Run Payroll Batch
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">Staff Profiles ({(data.staff || []).length})</h2>
                <span className="text-[11px] text-slate-500">Historical records archived, never deleted</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3">Employee</th>
                      <th className="py-2.5 px-3">Category</th>
                      <th className="py-2.5 px-3">Duty Post</th>
                      <th className="py-2.5 px-3">Status</th>
                      {data.canSeeSalary && <th className="py-2.5 px-3 text-right">Salary</th>}
                      <th className="py-2.5 px-3 text-right">Archive</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data.staff || []).map((s: any) => (
                      <tr key={s.id} className={s.isArchived ? 'opacity-50' : ''}>
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-slate-900">{s.fullName}</div>
                          <div className="text-[11px] text-slate-500 font-mono">{s.employeeCode} · {s.department}</div>
                        </td>
                        <td className="py-2.5 px-3 capitalize">{s.category}</td>
                        <td className="py-2.5 px-3 font-mono text-[11px]">{s.dutyPostCode}</td>
                        <td className="py-2.5 px-3 capitalize">{s.isArchived ? 'Archived' : s.status}</td>
                        {data.canSeeSalary && <td className="py-2.5 px-3 text-right tabular-nums">{formatSchoolMoney(s.salaryAmount || 0, s.salaryCurrency)}</td>}
                        <td className="py-2.5 px-3 text-right">
                          {hasPerm('staff', 'edit') && (
                            <button
                              type="button"
                              onClick={async () => {
                                await apiClient.patch(`/staff/${s.id}`, { isArchived: !s.isArchived, status: !s.isArchived ? 'archived' : 'active' });
                                setStatusMsg(`Staff profile ${!s.isArchived ? 'archived' : 'restored'}.`);
                                await load();
                              }}
                              className="px-2 py-1 border border-slate-200 rounded text-[11px] font-semibold"
                            >
                              {s.isArchived ? 'Restore' : 'Archive'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {hasPerm('staff', 'create') && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await apiClient.post('/staff', staffForm);
                  setStatusMsg(`Added staff ${res.fullName} (${res.employeeCode}).`);
                  setStaffForm((p) => ({ ...p, fullName: '', email: '', phone: '' }));
                  await load();
                }}
                className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
              >
                <h3 className="text-sm font-bold text-slate-900">Register New Staff Member</h3>
                <input type="text" required placeholder="Full name *" value={staffForm.fullName} onChange={(e) => setStaffForm({ ...staffForm, fullName: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
                <input type="email" required placeholder="Work email *" value={staffForm.email} onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
                <select value={staffForm.category} onChange={(e) => setStaffForm({ ...staffForm, category: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
                  <option value="teaching">Teaching Staff</option>
                  <option value="administrative">Administrative Staff</option>
                  <option value="finance">Finance & Bursary</option>
                  <option value="technical">IT & Lab Support</option>
                  <option value="security">Campus Security</option>
                  <option value="maintenance">Facilities & Maintenance</option>
                  <option value="support">Student Support & Welfare</option>
                </select>
                <input type="text" required placeholder="Duty post code (e.g. teacher)" value={staffForm.dutyPostCode} onChange={(e) => setStaffForm({ ...staffForm, dutyPostCode: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
                <input type="text" placeholder="Department" value={staffForm.department} onChange={(e) => setStaffForm({ ...staffForm, department: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
                <input type="number" placeholder="Base monthly salary" value={staffForm.salaryAmount} onChange={(e) => setStaffForm({ ...staffForm, salaryAmount: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
                <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">Create Staff Record</button>
              </form>
            )}
          </div>

          {(data.payroll || []).length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200"><h2 className="text-sm font-bold text-slate-900">Payroll Disbursement History</h2></div>
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2 px-3">Period</th>
                    <th className="py-2 px-3">Staff</th>
                    <th className="py-2 px-3 text-right">Gross</th>
                    <th className="py-2 px-3 text-right">Deductions</th>
                    <th className="py-2 px-3 text-right">Net Paid</th>
                    <th className="py-2 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.payroll.map((p: any) => (
                    <tr key={p.id}>
                      <td className="py-2 px-3 font-mono">{p.pay_period}</td>
                      <td className="py-2 px-3 font-semibold">{p.staff_name}</td>
                      <td className="py-2 px-3 text-right tabular-nums">{formatSchoolMoney(p.gross_amount, p.currency)}</td>
                      <td className="py-2 px-3 text-right tabular-nums text-slate-500">{formatSchoolMoney(p.deductions_amount, p.currency)}</td>
                      <td className="py-2 px-3 text-right tabular-nums font-bold text-emerald-700">{formatSchoolMoney(p.net_amount, p.currency)}</td>
                      <td className="py-2 px-3 capitalize">{p.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TIMETABLE */}
      {viewKey === 'ops_timetable' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200"><h2 className="text-sm font-bold text-slate-900">Master School Timetable</h2></div>
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-3">Day & Period</th>
                  <th className="py-2.5 px-3">Class</th>
                  <th className="py-2.5 px-3">Subject</th>
                  <th className="py-2.5 px-3">Teacher</th>
                  <th className="py-2.5 px-3">Room</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data.timetables || []).map((t: any) => (
                  <tr key={t.id}>
                    <td className="py-2.5 px-3 font-semibold">{t.day_of_week} P{t.period_number} ({t.start_time})</td>
                    <td className="py-2.5 px-3">{t.section_name}</td>
                    <td className="py-2.5 px-3 font-semibold">{t.subject_name}</td>
                    <td className="py-2.5 px-3">{t.teacher_name}</td>
                    <td className="py-2.5 px-3">{t.room_number}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiClient.post('/timetables', ttForm);
                setStatusMsg('Timetable slot scheduled without conflicts.');
                await load();
              } catch (err: any) {
                setStatusMsg(err.message);
              }
            }}
            className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
          >
            <h3 className="text-sm font-bold text-slate-900">Schedule Period (Clash Check Active)</h3>
            <select value={ttForm.classSectionId} onChange={(e) => setTtForm({ ...ttForm, classSectionId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
              {(data.academic?.classSections || []).map((cs: any) => <option key={cs.id} value={cs.id}>{cs.name}</option>)}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <select value={ttForm.dayOfWeek} onChange={(e) => setTtForm({ ...ttForm, dayOfWeek: e.target.value })} className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg">
                {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'].map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
              <input type="number" min="1" max="8" value={ttForm.periodNumber} onChange={(e) => setTtForm({ ...ttForm, periodNumber: e.target.value })} className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
            </div>
            <select value={ttForm.subjectId} onChange={(e) => setTtForm({ ...ttForm, subjectId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
              {(data.academic?.subjects || []).map((sub: any) => <option key={sub.id} value={sub.id}>{sub.name}</option>)}
            </select>
            <select value={ttForm.teacherStaffId} onChange={(e) => setTtForm({ ...ttForm, teacherStaffId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
              {(data.staff || []).map((st: any) => <option key={st.id} value={st.id}>{st.fullName}</option>)}
            </select>
            <input type="text" placeholder="Room" value={ttForm.roomNumber} onChange={(e) => setTtForm({ ...ttForm, roomNumber: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">Save Slot</button>
          </form>
        </div>
      )}

      {/* ATTENDANCE OVERVIEW */}
      {(viewKey === 'ops_attendance' || viewKey === 'mod_attendance') && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <h2 className="text-sm font-bold text-slate-900">Student Attendance Logs</h2>
            <div className="divide-y divide-slate-100">
              {(data.studentAttendance || []).map((a: any) => (
                <div key={a.id} className="py-2 flex items-center justify-between text-xs">
                  <span><strong>{a.student_name}</strong> · <span className="tabular-nums text-slate-500">{a.attendance_date}</span></span>
                  <span className="capitalize font-semibold">{a.status}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <h2 className="text-sm font-bold text-slate-900">Staff Attendance Logs</h2>
            <div className="divide-y divide-slate-100">
              {(data.staffAttendance || []).map((a: any) => (
                <div key={a.id} className="py-2 flex items-center justify-between text-xs">
                  <span><strong>{a.full_name}</strong> · <span className="tabular-nums text-slate-500">{a.attendance_date} ({a.check_in_time})</span></span>
                  <span className="capitalize font-semibold">{a.status}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* EXAMINATIONS */}
      {(viewKey === 'ops_examinations' || viewKey === 'mod_examinations') && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-4 divide-y divide-slate-100">
            <h2 className="text-sm font-bold text-slate-900 pb-2">Examination Schedule & Invigilation</h2>
            {(data.examinations || []).map((e: any) => (
              <div key={e.id} className="py-3 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-slate-900">{e.name} · {e.subject_name} ({e.class_level_name})</div>
                  <div className="text-[11px] text-slate-500">{e.hall_name} · Invigilator: {e.invigilator_name}</div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="font-semibold">{e.exam_date}</div>
                  <div className="text-[11px] text-slate-500">{e.start_time}</div>
                </div>
              </div>
            ))}
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiClient.post('/examinations', examForm);
              setStatusMsg('Examination session scheduled.');
              setExamForm((p) => ({ ...p, name: '' }));
              await load();
            }}
            className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
          >
            <h3 className="text-sm font-bold text-slate-900">Schedule Examination</h3>
            <input type="text" required placeholder="Exam title *" value={examForm.name} onChange={(e) => setExamForm({ ...examForm, name: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <select value={examForm.subjectId} onChange={(e) => setExamForm({ ...examForm, subjectId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
              {(data.academic?.subjects || []).map((sub: any) => <option key={sub.id} value={sub.id}>{sub.name}</option>)}
            </select>
            <select value={examForm.classLevelId} onChange={(e) => setExamForm({ ...examForm, classLevelId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
              {(data.academic?.classLevels || []).map((cl: any) => <option key={cl.id} value={cl.id}>{cl.name}</option>)}
            </select>
            <input type="date" value={examForm.examDate} onChange={(e) => setExamForm({ ...examForm, examDate: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <input type="text" required placeholder="Exam hall" value={examForm.hallName} onChange={(e) => setExamForm({ ...examForm, hallName: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">Add Exam Session</button>
          </form>
        </div>
      )}

      {/* LIBRARY */}
      {(viewKey === 'ops_library' || viewKey === 'mod_library') && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <h2 className="text-sm font-bold text-slate-900 mb-3">Library Catalog ({(data.books || []).length} Titles)</h2>
              <div className="divide-y divide-slate-100">
                {(data.books || []).map((b: any) => (
                  <div key={b.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-bold text-slate-900">{b.title} · <span className="text-slate-500 font-normal">{b.author}</span></div>
                      <div className="text-[11px] text-slate-500">ISBN {b.isbn} · Shelf {b.shelf_location}</div>
                    </div>
                    <span className="tabular-nums font-semibold">{b.available_copies}/{b.total_copies} avail</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <h2 className="text-sm font-bold text-slate-900 mb-3">Circulation Loans</h2>
              <div className="divide-y divide-slate-100">
                {(data.loans || []).map((l: any) => (
                  <div key={l.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-bold text-slate-900">{l.book_title} → {l.borrower_name}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums">Due {l.due_date} · Status: {l.status}</div>
                    </div>
                    {l.status === 'active' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiClient.patch(`/library/loans/${l.id}/return`);
                          setStatusMsg('Book returned to catalog.');
                          await load();
                        }}
                        className="px-2.5 py-1 bg-slate-900 text-white rounded text-[11px] font-semibold"
                      >
                        Mark Returned
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiClient.post('/library/loans', loanForm);
                setStatusMsg('Book checked out.');
                setLoanForm((p) => ({ ...p, borrowerName: '' }));
                await load();
              }}
              className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5"
            >
              <h3 className="text-sm font-bold text-slate-900">Checkout Book</h3>
              <select value={loanForm.bookId} onChange={(e) => setLoanForm({ ...loanForm, bookId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
                {(data.books || []).map((b: any) => <option key={b.id} value={b.id}>{b.title} ({b.available_copies} avail)</option>)}
              </select>
              <input type="text" required placeholder="Borrower name *" value={loanForm.borrowerName} onChange={(e) => setLoanForm({ ...loanForm, borrowerName: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
              <input type="date" value={loanForm.dueDate} onChange={(e) => setLoanForm({ ...loanForm, dueDate: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
              <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">Issue Loan</button>
            </form>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiClient.post('/library/books', bookForm);
                setStatusMsg('Book added to catalog.');
                setBookForm((p) => ({ ...p, title: '', author: '', isbn: '' }));
                await load();
              }}
              className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5"
            >
              <h3 className="text-sm font-bold text-slate-900">Add Catalog Title</h3>
              <input type="text" required placeholder="Title *" value={bookForm.title} onChange={(e) => setBookForm({ ...bookForm, title: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
              <input type="text" required placeholder="Author *" value={bookForm.author} onChange={(e) => setBookForm({ ...bookForm, author: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
              <input type="text" placeholder="ISBN" value={bookForm.isbn} onChange={(e) => setBookForm({ ...bookForm, isbn: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
              <button type="submit" className="w-full py-2 bg-blue-600 text-white text-xs font-bold rounded-lg">Catalog Book</button>
            </form>
          </div>
        </div>
      )}

      {/* INVENTORY & PROCUREMENT */}
      {(viewKey === 'ops_inventory' || viewKey === 'mod_inventory') && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <h2 className="text-sm font-bold text-slate-900 mb-3">School Assets & Stock Inventory</h2>
              <div className="divide-y divide-slate-100">
                {(data.items || []).map((i: any) => (
                  <div key={i.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-bold text-slate-900">{i.item_code} · {i.name}</div>
                      <div className="text-[11px] text-slate-500">{i.category} · {i.location}</div>
                    </div>
                    <div className="text-right tabular-nums">
                      <span className={i.quantity <= i.reorder_threshold ? 'text-rose-700 font-bold' : 'font-semibold text-slate-900'}>
                        {i.quantity} units
                      </span>
                      <div className="text-[11px] text-slate-400">Unit ${i.unit_cost}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <h2 className="text-sm font-bold text-slate-900 mb-3">Purchase Requests</h2>
              <div className="divide-y divide-slate-100">
                {(data.purchaseRequests || []).map((pr: any) => (
                  <div key={pr.id} className="py-2 flex items-center justify-between text-xs">
                    <span><strong>{pr.item_name}</strong> (x{pr.quantity}) · Est ${pr.estimated_cost} · {pr.requested_by}</span>
                    <span className="capitalize font-semibold">{pr.status}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiClient.post('/inventory/purchase-requests', prForm);
                setStatusMsg('Purchase request submitted & routed for Principal approval.');
                setPrForm((p) => ({ ...p, itemName: '' }));
                await load();
              }}
              className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5"
            >
              <h3 className="text-sm font-bold text-slate-900">Submit Purchase Request</h3>
              <input type="text" required placeholder="Item description *" value={prForm.itemName} onChange={(e) => setPrForm({ ...prForm, itemName: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
              <div className="grid grid-cols-2 gap-2">
                <input type="number" required placeholder="Qty" value={prForm.quantity} onChange={(e) => setPrForm({ ...prForm, quantity: e.target.value })} className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
                <input type="number" required placeholder="Est $" value={prForm.estimatedCost} onChange={(e) => setPrForm({ ...prForm, estimatedCost: e.target.value })} className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
              </div>
              <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">Submit Request</button>
            </form>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiClient.post('/inventory/items', itemForm);
                setStatusMsg('Inventory asset recorded.');
                setItemForm((p) => ({ ...p, name: '' }));
                await load();
              }}
              className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5"
            >
              <h3 className="text-sm font-bold text-slate-900">Add Inventory Stock</h3>
              <input type="text" required placeholder="Asset name *" value={itemForm.name} onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
              <input type="text" required placeholder="Location *" value={itemForm.location} onChange={(e) => setItemForm({ ...itemForm, location: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
              <button type="submit" className="w-full py-2 bg-blue-600 text-white text-xs font-bold rounded-lg">Add Asset</button>
            </form>
          </div>
        </div>
      )}

      {/* TRANSPORT */}
      {(viewKey === 'ops_transport' || viewKey === 'mod_transport') && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-4 divide-y divide-slate-100">
            <h2 className="text-sm font-bold text-slate-900 pb-2">Campus Bus Routes & Fleet</h2>
            {(data.routes || []).map((r: any) => (
              <div key={r.id} className="py-3 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-slate-900">{r.route_code} · {r.route_name}</div>
                  <div className="text-[11px] text-slate-500">Vehicle {r.vehicle_number} · Driver: {r.driver_name} ({r.driver_phone})</div>
                </div>
                <span className="tabular-nums font-semibold">{r.assigned_students}/{r.capacity} riders</span>
              </div>
            ))}
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiClient.post('/transport', routeForm);
              setStatusMsg('Bus route added.');
              setRouteForm({ routeCode: '', routeName: '', vehicleNumber: '', driverName: '', driverPhone: '', capacity: '35' });
              await load();
            }}
            className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5"
          >
            <h3 className="text-sm font-bold text-slate-900">Create Fleet Route</h3>
            <input type="text" required placeholder="Route code (e.g. RT-C3) *" value={routeForm.routeCode} onChange={(e) => setRouteForm({ ...routeForm, routeCode: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <input type="text" required placeholder="Route name *" value={routeForm.routeName} onChange={(e) => setRouteForm({ ...routeForm, routeName: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <input type="text" required placeholder="Vehicle plate *" value={routeForm.vehicleNumber} onChange={(e) => setRouteForm({ ...routeForm, vehicleNumber: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <input type="text" required placeholder="Driver name *" value={routeForm.driverName} onChange={(e) => setRouteForm({ ...routeForm, driverName: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">Save Route</button>
          </form>
        </div>
      )}

      {/* DOCUMENTS & CERTIFICATES */}
      {viewKey === 'ops_documents' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-4 divide-y divide-slate-100">
            <h2 className="text-sm font-bold text-slate-900 pb-2">Document Vault</h2>
            {(data.documents || []).map((d: any) => (
              <div key={d.id} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-slate-900">{d.registry_number} · {d.title}</div>
                  <div className="text-[11px] text-slate-500 capitalize">{d.category} · {d.file_name}</div>
                </div>
                <span className="capitalize text-emerald-700 font-semibold">{d.approval_status}</span>
              </div>
            ))}
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 divide-y divide-slate-100">
            <h2 className="text-sm font-bold text-slate-900 pb-2">Issued Certificates</h2>
            {(data.certificates || []).map((c: any) => (
              <div key={c.id} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-slate-900">{c.certificate_number} · {c.student_name}</div>
                  <div className="text-[11px] text-slate-500">{c.certificate_type} · {c.issue_date}</div>
                </div>
                <span className="capitalize font-semibold">{c.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* COMMUNICATIONS */}
      {(viewKey === 'ops_comms' || viewKey === 'mod_communication') && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-4 divide-y divide-slate-100">
            <h2 className="text-sm font-bold text-slate-900 pb-2">Institutional Announcements & Circulars</h2>
            {(data.announcements || []).map((a: any) => (
              <div key={a.id} className="py-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-900">{a.title}</span>
                  <span className="text-[11px] text-slate-500 capitalize">Audience: {a.audience}</span>
                </div>
                <p className="text-xs text-slate-600 mt-1">{a.content}</p>
                <div className="text-[11px] text-slate-400 mt-0.5">Published by {a.published_by} · {a.created_at.slice(0, 10)}</div>
              </div>
            ))}
          </div>
          {hasPerm('communication', 'create') && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiClient.post('/comms/announcements', annForm);
                setStatusMsg('Announcement broadcast.');
                setAnnForm({ title: '', content: '', audience: 'all', priority: 'normal' });
                await load();
              }}
              className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
            >
              <h3 className="text-sm font-bold text-slate-900">Broadcast Notice</h3>
              <input type="text" required placeholder="Title *" value={annForm.title} onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
              <select value={annForm.audience} onChange={(e) => setAnnForm({ ...annForm, audience: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
                <option value="all">Whole School</option>
                <option value="staff">Staff & Teachers</option>
                <option value="parents">Parents & Students</option>
              </select>
              <textarea required rows={3} placeholder="Message *" value={annForm.content} onChange={(e) => setAnnForm({ ...annForm, content: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
              <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">Publish Notice</button>
            </form>
          )}
        </div>
      )}

      {/* IMMUTABLE DATABASE AUDIT LOG */}
      {viewKey === 'ops_audit_db' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Immutable Database Audit Trail</h2>
              <p className="text-[11px] text-slate-500">Append-only tamper-resistant event log across logins, RBAC, provisioning, finance, and academic grades.</p>
            </div>
            <button type="button" onClick={load} className="inline-flex items-center space-x-1 px-2.5 py-1 border border-slate-200 rounded text-xs font-semibold">
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2 px-3">Timestamp</th>
                  <th className="py-2 px-3">Action</th>
                  <th className="py-2 px-3">Actor</th>
                  <th className="py-2 px-3">Entity</th>
                  <th className="py-2 px-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data.logs || []).map((l: any) => (
                  <tr key={l.id}>
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-500 tabular-nums">{l.timestamp.slice(0, 19).replace('T', ' ')}</td>
                    <td className="py-2 px-3 font-mono font-semibold text-slate-900">{l.action}</td>
                    <td className="py-2 px-3">{l.actor_name} <span className="text-[11px] text-slate-400">({l.actor_role})</span></td>
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-600">{l.entity_type}:{l.entity_id}</td>
                    <td className="py-2 px-3 text-slate-700">{l.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SYSTEM HEALTH & BACKUP */}
      {viewKey === 'ops_system_health' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-200">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Deployment, Database Health & Backup Recovery</h1>
              <p className="text-xs text-slate-500">{data.databaseEngine} · Integrity: {data.integrity} · Node {data.nodeVersion}</p>
            </div>
            <button
              type="button"
              onClick={async () => {
                const snapshot = await apiClient.get('/system/backup');
                const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `backup_${currentSchool.tenantCode}_${new Date().toISOString().slice(0, 10)}.json`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
                setStatusMsg('Full database JSON backup snapshot exported.');
              }}
              className="inline-flex items-center space-x-1.5 px-3 py-2 bg-slate-900 text-white text-xs font-bold rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Full JSON Backup</span>
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {Object.entries(data.tableCounts || {}).map(([table, count]) => (
              <div key={table} className="bg-white border border-slate-200 rounded-xl p-3">
                <div className="text-[11px] text-slate-500 font-mono">{table}</div>
                <div className="text-xl font-bold text-slate-900 tabular-nums mt-1">{String(count)}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
