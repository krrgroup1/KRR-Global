import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  Plus,
  Trash2,
  Pencil,
  Download,
  Eye,
  X,
  List,
  LayoutGrid,
  Clock,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { apiClient, downloadPdfFromApi } from '../../services/api/apiClient.ts';
import { useAuth } from '../../context/AuthContext.tsx';

export interface TimetableRow {
  id: string;
  class_section_id: string;
  day_of_week: string;
  period_number: number;
  start_time: string;
  end_time: string;
  subject_id: string;
  teacher_staff_id: string;
  room_number: string;
  academic_year_id?: string;
  academic_year_name?: string;
  subject_name?: string;
  subject_code?: string;
  section_name?: string;
  class_level_id?: string;
  class_level_name?: string;
  education_level_code?: string;
  teacher_name?: string;
  employee_code?: string;
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

const DEFAULT_TIMES: Record<number, [string, string]> = {
  1: ['07:30', '08:25'],
  2: ['08:25', '09:20'],
  3: ['09:20', '10:15'],
  4: ['10:35', '11:30'],
  5: ['11:30', '12:25'],
  6: ['12:25', '13:20'],
  7: ['14:00', '14:55'],
  8: ['14:55', '15:50'],
};

interface TimetableGridProps {
  entries: TimetableRow[];
  mode: 'class' | 'teacher' | 'master';
  canEdit?: boolean;
  onEdit?: (slot: TimetableRow) => void;
  onDelete?: (slot: TimetableRow) => void;
}

export const WeeklyTimetableGrid: React.FC<TimetableGridProps> = ({
  entries,
  mode,
  canEdit = false,
  onEdit,
  onDelete,
}) => {
  const hasSaturday = entries.some((e) => e.day_of_week === 'Saturday');
  const days = hasSaturday ? DAYS : DAYS.slice(0, 5);

  const periods = useMemo(() => {
    const nums = Array.from<number>(new Set(entries.map((e) => Number(e.period_number)).filter((n) => n > 0))).sort((a, b) => a - b);
    return nums;
  }, [entries]);

  const timeByPeriod = useMemo(() => {
    const map = new Map<number, string>();
    for (const p of periods) {
      const first = entries.find((e) => Number(e.period_number) === p);
      if (first) map.set(p, `${first.start_time}–${first.end_time}`);
    }
    return map;
  }, [entries, periods]);

  if (entries.length === 0) {
    return (
      <div className="py-12 px-6 text-center bg-slate-50 border border-dashed border-slate-300 rounded-xl">
        <CalendarDays className="w-8 h-8 text-slate-400 mx-auto mb-2" />
        <p className="text-sm font-semibold text-slate-700">No timetable periods scheduled yet</p>
        <p className="text-xs text-slate-500 mt-1">
          Once periods are scheduled for this {mode === 'teacher' ? 'teacher' : 'class'}, they will appear in this weekly grid and PDF export.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white">
      <table className="w-full min-w-[680px] border-collapse text-xs">
        <thead>
          <tr className="bg-slate-900 text-white">
            <th className="py-2.5 px-3 text-left font-bold border-r border-slate-700 w-24">Day</th>
            {periods.map((p) => (
              <th key={p} className="py-2 px-2 text-center font-bold border-r border-slate-700 last:border-r-0">
                <div>P{p}</div>
                <div className="text-[10px] font-normal text-sky-200 tabular-nums">{timeByPeriod.get(p)}</div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {days.map((day, dIdx) => (
            <tr key={day} className={dIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}>
              <td className="py-3 px-3 font-bold text-slate-900 border-t border-r border-slate-200 align-top whitespace-nowrap">
                {day}
              </td>
              {periods.map((p) => {
                const slots = entries.filter((e) => e.day_of_week === day && Number(e.period_number) === p);
                return (
                  <td key={p} className="p-1.5 border-t border-r border-slate-200 last:border-r-0 align-top min-w-[130px]">
                    {slots.length === 0 ? (
                      <div className="h-14 flex items-center justify-center text-slate-300">—</div>
                    ) : (
                      <div className="space-y-1.5">
                        {slots.map((slot) => (
                          <div
                            key={slot.id}
                            className={`rounded-lg p-2 border-l-4 ${
                              mode === 'teacher'
                                ? 'bg-emerald-50 border-emerald-600'
                                : 'bg-blue-50 border-blue-600'
                            }`}
                          >
                            <div className="font-bold text-slate-900 leading-tight">
                              {slot.subject_name || slot.subject_code}
                            </div>
                            <div
                              className={`text-[10px] font-semibold mt-0.5 ${
                                mode === 'teacher' ? 'text-emerald-800' : 'text-blue-800'
                              }`}
                            >
                              {mode === 'teacher'
                                ? [slot.class_level_name, slot.section_name].filter(Boolean).join(' · ')
                                : slot.teacher_name || 'Staff TBA'}
                            </div>
                            {mode === 'master' && slot.section_name && (
                              <div className="text-[10px] text-slate-600 font-medium">
                                {[slot.class_level_name, slot.section_name].filter(Boolean).join(' · ')}
                              </div>
                            )}
                            <div className="flex items-center justify-between gap-1 mt-1 text-[10px] text-slate-500">
                              <span className="tabular-nums truncate">
                                {slot.room_number ? `Rm ${slot.room_number}` : `${slot.start_time}–${slot.end_time}`}
                              </span>
                              {canEdit && (onEdit || onDelete) && (
                                <span className="inline-flex items-center gap-1 shrink-0">
                                  {onEdit && (
                                    <button
                                      type="button"
                                      onClick={() => onEdit(slot)}
                                      className="p-0.5 text-slate-600 hover:text-blue-700 cursor-pointer"
                                      title="Edit slot"
                                    >
                                      <Pencil className="w-3 h-3" />
                                    </button>
                                  )}
                                  {onDelete && (
                                    <button
                                      type="button"
                                      onClick={() => onDelete(slot)}
                                      className="p-0.5 text-slate-500 hover:text-rose-700 cursor-pointer"
                                      title="Remove slot"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  )}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

interface TimetableWorkspaceProps {
  compact?: boolean;
}

export const TimetableWorkspace: React.FC<TimetableWorkspaceProps> = ({ compact = false }) => {
  const { currentUser, hasPerm } = useAuth();
  const canManage =
    hasPerm('timetable', 'create') ||
    hasPerm('timetable', 'edit') ||
    ['super_admin', 'principal', 'vice_principal', 'academic_coordinator', 'school_admin'].includes(currentUser.role) ||
    ['vice_principal', 'academic_coordinator', 'principal'].includes(currentUser.dutyPostCode || '');

  const [timetables, setTimetables] = useState<TimetableRow[]>([]);
  const [classLevels, setClassLevels] = useState<any[]>([]);
  const [classSections, setClassSections] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [viewMode, setViewMode] = useState<'class' | 'teacher' | 'master'>('class');
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    classSectionId: '',
    dayOfWeek: 'Monday',
    periodNumber: '1',
    startTime: '07:30',
    endTime: '08:25',
    subjectId: '',
    teacherStaffId: '',
    roomNumber: '',
  });

  const [status, setStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busyPdf, setBusyPdf] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [ttRes, acadRes, stfRes] = await Promise.all([
        apiClient.get('/timetables'),
        apiClient.get('/academic/overview'),
        apiClient.get('/staff').catch(() => ({ staff: [] })),
      ]);
      const sections = acadRes.classSections || [];
      const levels = acadRes.classLevels || [];
      const subs = acadRes.subjects || [];
      const staffList = stfRes.staff || [];

      setTimetables(ttRes.timetables || []);
      setClassLevels(levels);
      setClassSections(sections);
      setSubjects(subs);
      setStaff(staffList);

      setSelectedClassId((prev) => prev || sections[0]?.id || '');
      setSelectedTeacherId((prev) => prev || staffList[0]?.id || '');
      setForm((prev) => ({
        ...prev,
        classSectionId: prev.classSectionId || sections[0]?.id || '',
        subjectId: prev.subjectId || subs[0]?.id || '',
        teacherStaffId: prev.teacherStaffId || staffList[0]?.id || '',
      }));
    } catch (err: any) {
      setStatus({ type: 'err', text: err?.message || 'Unable to load timetable data.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const levelMap = useMemo(() => {
    const m = new Map<string, any>();
    for (const lv of classLevels) m.set(lv.id, lv);
    return m;
  }, [classLevels]);

  const enrichedSections = useMemo(() => {
    return classSections
      .map((cs) => {
        const lv = levelMap.get(cs.class_level_id);
        return {
          ...cs,
          classLevelName: lv?.name || '',
          educationLevelCode: String(lv?.education_level_code || 'secondary').toLowerCase(),
        };
      })
      .filter((cs) => levelFilter === 'all' || cs.educationLevelCode === levelFilter);
  }, [classSections, levelMap, levelFilter]);

  const filteredEntries = useMemo(() => {
    return timetables.filter((t) => {
      if (levelFilter !== 'all' && String(t.education_level_code || 'secondary').toLowerCase() !== levelFilter) {
        return false;
      }
      if (viewMode === 'class' && selectedClassId) {
        return t.class_section_id === selectedClassId;
      }
      if (viewMode === 'teacher' && selectedTeacherId) {
        return t.teacher_staff_id === selectedTeacherId;
      }
      return true;
    });
  }, [timetables, viewMode, selectedClassId, selectedTeacherId, levelFilter]);

  const handleSaveSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    const payload = {
      classSectionId: form.classSectionId,
      dayOfWeek: form.dayOfWeek,
      periodNumber: Number(form.periodNumber),
      startTime: form.startTime,
      endTime: form.endTime,
      subjectId: form.subjectId,
      teacherStaffId: form.teacherStaffId,
      roomNumber: form.roomNumber.trim(),
    };
    try {
      if (editingId) {
        await apiClient.patch(`/timetables/${editingId}`, payload);
        setStatus({ type: 'ok', text: 'Timetable period updated with zero clashes.' });
        setEditingId(null);
      } else {
        await apiClient.post('/timetables', payload);
        setStatus({ type: 'ok', text: 'Period scheduled and saved to the live database.' });
      }
      await load();
    } catch (err: any) {
      setStatus({ type: 'err', text: err?.message || 'Unable to save timetable slot.' });
    }
  };

  const handleStartEdit = (slot: TimetableRow) => {
    setEditingId(slot.id);
    setForm({
      classSectionId: slot.class_section_id,
      dayOfWeek: slot.day_of_week,
      periodNumber: String(slot.period_number),
      startTime: slot.start_time || '07:30',
      endTime: slot.end_time || '08:25',
      subjectId: slot.subject_id,
      teacherStaffId: slot.teacher_staff_id,
      roomNumber: slot.room_number || '',
    });
    setStatus(null);
  };

  const handleDeleteSlot = async (slot: TimetableRow) => {
    setStatus(null);
    try {
      await apiClient.delete(`/timetables/${slot.id}`);
      setStatus({ type: 'ok', text: `Removed ${slot.subject_name || 'period'} (${slot.day_of_week} P${slot.period_number}).` });
      if (editingId === slot.id) setEditingId(null);
      await load();
    } catch (err: any) {
      setStatus({ type: 'err', text: err?.message || 'Unable to remove slot.' });
    }
  };

  const handleExportPdf = async (inline = false) => {
    setStatus(null);
    setBusyPdf(true);
    try {
      const qs = new URLSearchParams();
      qs.set('mode', viewMode);
      if (viewMode === 'class' && selectedClassId) qs.set('classSectionId', selectedClassId);
      if (viewMode === 'teacher' && selectedTeacherId) qs.set('teacherStaffId', selectedTeacherId);
      if (viewMode === 'master' && levelFilter !== 'all') qs.set('educationLevelCode', levelFilter);

      const fallbackName =
        viewMode === 'class'
          ? 'Class-Timetable.pdf'
          : viewMode === 'teacher'
          ? 'Teacher-Timetable.pdf'
          : 'Master-Timetable.pdf';

      await downloadPdfFromApi(`/timetables/export.pdf?${qs.toString()}`, fallbackName, {
        inline,
        requiresAuth: true,
      });
    } catch (err: any) {
      setStatus({ type: 'err', text: err?.message || 'Unable to export timetable PDF.' });
    } finally {
      setBusyPdf(false);
    }
  };

  return (
    <div className={compact ? 'space-y-4' : 'space-y-5'}>
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-blue-700" />
              Teaching Timetable Builder &amp; PDF Exports
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Real clash-checked schedules (teacher, class &amp; room) published immediately to Teacher and Student portals.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyPdf}
              onClick={() => handleExportPdf(true)}
              className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Eye className="w-3.5 h-3.5" />
              Preview PDF
            </button>
            <button
              type="button"
              disabled={busyPdf}
              onClick={() => handleExportPdf(false)}
              className="min-h-[38px] px-3.5 py-1.5 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              {busyPdf
                ? 'Generating PDF...'
                : viewMode === 'class'
                ? 'Download Class PDF'
                : viewMode === 'teacher'
                ? 'Download Teacher PDF'
                : 'Download Master PDF'}
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
          {(['class', 'teacher', 'master'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setViewMode(m)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                viewMode === m ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {m === 'class' ? 'Class / Student View' : m === 'teacher' ? 'Teacher View' : 'Master School View'}
            </button>
          ))}

          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">All Levels</option>
            <option value="nursery">Nursery</option>
            <option value="primary">Primary</option>
            <option value="secondary">Secondary</option>
          </select>

          {viewMode === 'class' && (
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white max-w-[260px]"
            >
              {enrichedSections.length === 0 && <option value="">No classes yet</option>}
              {enrichedSections.map((cs) => (
                <option key={cs.id} value={cs.id}>
                  {[cs.educationLevelCode.toUpperCase(), cs.classLevelName, cs.name].filter(Boolean).join(' · ')}
                </option>
              ))}
            </select>
          )}

          {viewMode === 'teacher' && (
            <select
              value={selectedTeacherId}
              onChange={(e) => setSelectedTeacherId(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white max-w-[260px]"
            >
              {staff.length === 0 && <option value="">No staff yet</option>}
              {staff.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.fullName || st.full_name} {st.department ? `(${st.department})` : ''}
                </option>
              ))}
            </select>
          )}

          <div className="ml-auto inline-flex rounded-lg border border-slate-200 overflow-hidden">
            <button
              type="button"
              onClick={() => setLayout('grid')}
              className={`px-2.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                layout === 'grid' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Grid
            </button>
            <button
              type="button"
              onClick={() => setLayout('list')}
              className={`px-2.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                layout === 'list' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              List
            </button>
          </div>
        </div>
      </div>

      {status && (
        <div
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg border text-xs font-medium ${
            status.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {status.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{status.text}</span>
        </div>
      )}

      <div className={`grid grid-cols-1 ${canManage ? 'xl:grid-cols-12' : ''} gap-5`}>
        {/* Timetable Display */}
        <div className={canManage ? 'xl:col-span-8 space-y-3' : 'space-y-3'}>
          {loading ? (
            <div className="p-10 text-center text-xs text-slate-500 bg-white border border-slate-200 rounded-xl">
              Loading live timetable...
            </div>
          ) : layout === 'grid' ? (
            <WeeklyTimetableGrid
              entries={filteredEntries}
              mode={viewMode}
              canEdit={canManage}
              onEdit={handleStartEdit}
              onDelete={handleDeleteSlot}
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3">Day &amp; Period</th>
                      <th className="py-2.5 px-3">Class</th>
                      <th className="py-2.5 px-3">Subject</th>
                      <th className="py-2.5 px-3">Teacher</th>
                      <th className="py-2.5 px-3">Room</th>
                      {canManage && <th className="py-2.5 px-3 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredEntries.map((t) => (
                      <tr key={t.id}>
                        <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                          {t.day_of_week} P{t.period_number}
                          <div className="text-[10px] font-normal text-slate-500 tabular-nums">
                            {t.start_time}–{t.end_time}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">{[t.class_level_name, t.section_name].filter(Boolean).join(' · ')}</td>
                        <td className="py-2.5 px-3 font-semibold">{t.subject_name}</td>
                        <td className="py-2.5 px-3">{t.teacher_name}</td>
                        <td className="py-2.5 px-3">{t.room_number || '—'}</td>
                        {canManage && (
                          <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-2">
                            <button type="button" onClick={() => handleStartEdit(t)} className="text-blue-700 hover:underline font-semibold cursor-pointer">
                              Edit
                            </button>
                            <button type="button" onClick={() => handleDeleteSlot(t)} className="text-rose-700 hover:underline font-semibold cursor-pointer">
                              Delete
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                    {filteredEntries.length === 0 && (
                      <tr>
                        <td colSpan={canManage ? 6 : 5} className="py-8 text-center text-slate-500">
                          No timetable slots match the current filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Create / Edit Slot Panel */}
        {canManage && (
          <form onSubmit={handleSaveSlot} className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-4 space-y-3 h-fit">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                {editingId ? <Pencil className="w-4 h-4 text-amber-600" /> : <Plus className="w-4 h-4 text-blue-700" />}
                {editingId ? 'Edit Scheduled Period' : 'Schedule Teaching Period'}
              </h3>
              {editingId && (
                <button
                  type="button"
                  onClick={() => setEditingId(null)}
                  className="text-xs text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Cancel
                </button>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Class Section (All Levels)</label>
              <select
                required
                value={form.classSectionId}
                onChange={(e) => {
                  setForm({ ...form, classSectionId: e.target.value });
                  if (viewMode === 'class') setSelectedClassId(e.target.value);
                }}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {classSections.length === 0 && <option value="">Create a class section first</option>}
                {classSections.map((cs) => {
                  const lv = levelMap.get(cs.class_level_id);
                  return (
                    <option key={cs.id} value={cs.id}>
                      {[String(lv?.education_level_code || 'secondary').toUpperCase(), lv?.name, cs.name].filter(Boolean).join(' · ')}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Day</label>
                <select
                  value={form.dayOfWeek}
                  onChange={(e) => setForm({ ...form, dayOfWeek: e.target.value })}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {DAYS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Period #</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  required
                  value={form.periodNumber}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    const preset = DEFAULT_TIMES[num];
                    setForm({
                      ...form,
                      periodNumber: e.target.value,
                      startTime: preset ? preset[0] : form.startTime,
                      endTime: preset ? preset[1] : form.endTime,
                    });
                  }}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1 flex items-center gap-1">
                  <Clock className="w-3 h-3" /> Start Time
                </label>
                <input
                  type="time"
                  required
                  value={form.startTime}
                  onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">End Time</label>
                <input
                  type="time"
                  required
                  value={form.endTime}
                  onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Subject</label>
              <select
                required
                value={form.subjectId}
                onChange={(e) => setForm({ ...form, subjectId: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {subjects.length === 0 && <option value="">Add subjects first</option>}
                {subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name} {sub.code ? `(${sub.code})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Assigned Teacher</label>
              <select
                required
                value={form.teacherStaffId}
                onChange={(e) => {
                  setForm({ ...form, teacherStaffId: e.target.value });
                  if (viewMode === 'teacher') setSelectedTeacherId(e.target.value);
                }}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {staff.length === 0 && <option value="">Add staff first</option>}
                {staff.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.fullName || st.full_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Room / Lab (Optional)</label>
              <input
                type="text"
                placeholder="e.g. Room 102, Physics Lab"
                value={form.roomNumber}
                onChange={(e) => setForm({ ...form, roomNumber: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>

            <button
              type="submit"
              disabled={!form.classSectionId || !form.subjectId || !form.teacherStaffId}
              className="w-full min-h-[42px] py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {editingId ? 'Save Changes (Clash Check)' : 'Save Teaching Period (Clash Check)'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
