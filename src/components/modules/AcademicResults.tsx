import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTenant } from '../../context/TenantContext.tsx';
import { ConfigEngine } from '../../engine/config/ConfigEngine.ts';
import { apiClient } from '../../services/api/apiClient.ts';
import { Award, AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import { ModuleDisabledState } from '../common/ModuleDisabledState.tsx';

type LevelFilter = 'all' | 'nursery' | 'primary' | 'secondary';

const LEVEL_BADGE: Record<string, string> = {
  nursery: 'bg-amber-50 text-amber-800 border-amber-200',
  primary: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  secondary: 'bg-blue-50 text-blue-800 border-blue-200',
};

export const AcademicResults: React.FC = () => {
  const { currentSchool, currentConfig } = useTenant();

  const [levelFilter, setLevelFilter] = useState<LevelFilter>('all');
  const [students, setStudents] = useState<any[]>([]);
  const [academicYears, setAcademicYears] = useState<any[]>([]);
  const [periods, setPeriods] = useState<any[]>([]);
  const [results, setResults] = useState<any[]>([]);

  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [selectedYearId, setSelectedYearId] = useState<string>('');
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [loadingResults, setLoadingResults] = useState(false);
  const [error, setError] = useState('');

  const loadBase = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [stuRes, acadRes] = await Promise.all([
        apiClient.get('/students'),
        apiClient.get('/academic/overview').catch(() => ({ academicYears: [], periods: [] })),
      ]);
      const stuList = Array.isArray(stuRes?.students) ? stuRes.students : [];
      const yrs = Array.isArray(acadRes?.academicYears || acadRes?.years)
        ? (acadRes.academicYears || acadRes.years)
        : [];
      const pds = Array.isArray(acadRes?.periods) ? acadRes.periods : [];
      setStudents(stuList);
      setAcademicYears(yrs);
      setPeriods(pds);
      setSelectedYearId((prev) => prev || yrs[0]?.id || '');
      setSelectedStudentId((prev) => (stuList.some((s: any) => s.id === prev) ? prev : stuList[0]?.id || ''));
    } catch (err: any) {
      setError(err?.message || 'Unable to load students and academic sessions from the database.');
      setStudents([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (currentConfig.modules.results !== false) {
      void loadBase();
    }
  }, [currentConfig.modules.results, loadBase]);

  const filteredStudents = useMemo(() => {
    if (levelFilter === 'all') return students;
    return students.filter((s) => String(s.educationLevelCode || 'secondary').toLowerCase() === levelFilter);
  }, [students, levelFilter]);

  useEffect(() => {
    if (!filteredStudents.length) {
      setSelectedStudentId('');
      setResults([]);
      return;
    }
    if (!filteredStudents.some((s) => s.id === selectedStudentId)) {
      setSelectedStudentId(filteredStudents[0].id);
    }
  }, [filteredStudents, selectedStudentId]);

  const loadStudentResults = useCallback(async () => {
    if (!selectedStudentId) {
      setResults([]);
      return;
    }
    setLoadingResults(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      qs.set('studentId', selectedStudentId);
      if (selectedYearId) qs.set('academicYearId', selectedYearId);
      if (selectedPeriodId) qs.set('periodId', selectedPeriodId);
      const res = await apiClient.get(`/results?${qs.toString()}`);
      setResults(Array.isArray(res?.results) ? res.results : []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load student results from the database.');
      setResults([]);
    } finally {
      setLoadingResults(false);
    }
  }, [selectedStudentId, selectedYearId, selectedPeriodId]);

  useEffect(() => {
    void loadStudentResults();
  }, [loadStudentResults]);

  if (currentConfig.modules.results === false) {
    return <ModuleDisabledState moduleId="results" />;
  }

  const selectedStudent = filteredStudents.find((s) => s.id === selectedStudentId) || null;
  const studentLevel = String(selectedStudent?.educationLevelCode || 'secondary').toLowerCase();
  const activeScale =
    currentConfig.academicRules.gradingScales.find(
      (s) => s.id === currentConfig.academicRules.activeGradingScaleId
    ) || currentConfig.academicRules.gradingScales[0];

  const availablePeriods = selectedYearId
    ? periods.filter((p) => !p.academic_year_id || p.academic_year_id === selectedYearId)
    : periods;

  let totalWeightedScore = 0;
  let totalCoefficients = 0;

  results.forEach((r) => {
    const coeff = Number(r.coefficient || 1);
    const maxScore = Number(r.max_score || 100);
    const rawTotal = Number(r.total_score ?? 0);
    const pct = maxScore > 0 ? (rawTotal / maxScore) * 100 : 0;
    totalWeightedScore += pct * coeff;
    totalCoefficients += coeff;
  });

  const termAverage = totalCoefficients > 0 ? totalWeightedScore / totalCoefficients : 0;
  const termGrade = activeScale ? ConfigEngine.calculateGrade(activeScale, termAverage) : { letter: '—', gpaPoint: 0, remarks: 'No active scale', color: '#334155' };

  return (
    <div className="space-y-6 p-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col gap-4 pb-4 border-b border-slate-200">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center space-x-2 text-xs font-bold uppercase tracking-wider text-blue-600 mb-1">
              <Award className="w-4 h-4" />
              <span>Unified Academic Performance · All Levels</span>
            </div>
            <h2 className="text-xl font-bold text-slate-900">Student Grades &amp; Historical Transcripts</h2>
            <p className="text-xs text-slate-500">
              Live database results across Nursery, Primary, and Secondary for {currentSchool.name}.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void loadBase();
              void loadStudentResults();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading || loadingResults ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {/* Education Level Filter + Selectors */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {([
              ['all', `All Levels (${students.length})`],
              ['nursery', `Nursery (${students.filter((s) => String(s.educationLevelCode || 'secondary').toLowerCase() === 'nursery').length})`],
              ['primary', `Primary (${students.filter((s) => String(s.educationLevelCode || 'secondary').toLowerCase() === 'primary').length})`],
              ['secondary', `Secondary (${students.filter((s) => String(s.educationLevelCode || 'secondary').toLowerCase() === 'secondary').length})`],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setLevelFilter(key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  levelFilter === key
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              disabled={filteredStudents.length === 0}
              className="text-xs font-semibold px-3 py-1.5 border border-slate-300 rounded-lg bg-white focus:outline-hidden min-w-52"
            >
              {filteredStudents.length === 0 ? (
                <option value="">No students in this level</option>
              ) : (
                filteredStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.firstName} {s.lastName} ({s.admissionNumber}) [{String(s.educationLevelCode || 'secondary').toUpperCase()}]
                  </option>
                ))
              )}
            </select>

            <select
              value={selectedYearId}
              onChange={(e) => {
                setSelectedYearId(e.target.value);
                setSelectedPeriodId('');
              }}
              className="text-xs font-semibold px-3 py-1.5 border border-slate-300 rounded-lg bg-white focus:outline-hidden"
            >
              <option value="">All Academic Years</option>
              {academicYears.map((y) => (
                <option key={y.id} value={y.id}>{y.name}</option>
              ))}
            </select>

            <select
              value={selectedPeriodId}
              onChange={(e) => setSelectedPeriodId(e.target.value)}
              className="text-xs font-semibold px-3 py-1.5 border border-slate-300 rounded-lg bg-white focus:outline-hidden"
            >
              <option value="">All Terms / Sequences</option>
              {availablePeriods.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {selectedStudent && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5">
          <span className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${LEVEL_BADGE[studentLevel] || LEVEL_BADGE.secondary}`}>
            {studentLevel}
          </span>
          <span className="font-bold text-slate-900">{selectedStudent.firstName} {selectedStudent.lastName}</span>
          <span className="font-mono text-slate-500">· {selectedStudent.admissionNumber}</span>
          {selectedStudent.classLevelName && <span>· {selectedStudent.classLevelName}</span>}
        </div>
      )}

      {/* Aggregate Performance Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <span className="text-[10px] uppercase font-bold text-slate-400 block">
            Weighted Term Average
          </span>
          <div className="text-2xl font-black text-slate-900 mt-1">
            {results.length > 0 ? `${termAverage.toFixed(1)}%` : '—'}
          </div>
          <span className="text-[10px] text-slate-500">
            {results.length > 0 ? `Out of 20: ${(termAverage / 5).toFixed(2)}/20` : 'No scores recorded yet'}
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <span className="text-[10px] uppercase font-bold text-slate-400 block">
            Overall Letter Grade
          </span>
          <div className="text-2xl font-black mt-1" style={{ color: results.length > 0 ? (termGrade.color || '#2563eb') : '#94a3b8' }}>
            {results.length > 0 ? termGrade.letter : '—'}
          </div>
          <span className="text-[10px] text-slate-500">
            {results.length > 0 ? termGrade.remarks : 'Awaiting marks entry'}
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <span className="text-[10px] uppercase font-bold text-slate-400 block">
            GPA ({activeScale?.name || '4.0 Scale'})
          </span>
          <div className="text-2xl font-black text-slate-900 mt-1">
            {results.length > 0 ? termGrade.gpaPoint.toFixed(2) : '—'}
          </div>
          <span className="text-[10px] text-slate-500">Max Scale 4.0</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <span className="text-[10px] uppercase font-bold text-slate-400 block">
            Graded Subjects
          </span>
          <div className="text-2xl font-black text-slate-900 mt-1">{results.length}</div>
          <span className={`text-[10px] font-semibold flex items-center space-x-1 ${results.length > 0 ? 'text-emerald-600' : 'text-slate-400'}`}>
            <CheckCircle2 className="w-3 h-3" />
            <span>{results.length > 0 ? `Total Coeff: ${totalCoefficients}` : 'None yet'}</span>
          </span>
        </div>
      </div>

      {/* Subject Results Breakdown Table */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
            Subject Assessment &amp; Examination Scores Breakdown
          </h3>
          <span className="text-xs text-slate-500">
            Live CA + Exam (/100) records across Nursery, Primary &amp; Secondary
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-700 border-b border-slate-200 font-bold">
              <tr>
                <th className="py-3 px-4">Subject / Learning Area</th>
                <th className="py-3 px-4">Term / Session</th>
                <th className="py-3 px-4 text-center">CA</th>
                <th className="py-3 px-4 text-center">Exam</th>
                <th className="py-3 px-4 text-center">Total</th>
                <th className="py-3 px-4 text-center">Coeff</th>
                <th className="py-3 px-4 text-center">Weighted Pts</th>
                <th className="py-3 px-4 text-center">Grade</th>
                <th className="py-3 px-4">Competency / Remark</th>
                <th className="py-3 px-4 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(loading || loadingResults) ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-slate-500">
                    Loading real academic records...
                  </td>
                </tr>
              ) : results.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-slate-500">
                    {selectedStudent
                      ? 'No marks have been entered for this student in the selected period yet. Enter marks via Enter All Marks (or the Teacher Portal).'
                      : 'Enroll students first to view live grades and transcripts.'}
                  </td>
                </tr>
              ) : (
                results.map((r) => {
                  const coeff = Number(r.coefficient || 1);
                  const maxScore = Number(r.max_score || 100);
                  const total = Number(r.total_score ?? 0);
                  const weightedPoints = (total * coeff).toFixed(1);
                  const statusColor =
                    r.status === 'published'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : r.status === 'submitted'
                        ? 'bg-blue-50 text-blue-700 border-blue-200'
                        : 'bg-amber-50 text-amber-700 border-amber-200';
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{r.subject_name || r.subject_id}</div>
                        {r.subject_code && <div className="text-[10px] font-mono text-slate-400">{r.subject_code}</div>}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        <div>{r.period_name || r.period_id || '—'}</div>
                        <div className="text-[10px] text-slate-400">{r.academic_year_name || r.academic_year_id || ''}</div>
                      </td>
                      <td className="py-3 px-4 text-center font-mono text-slate-700">
                        {r.ca_score !== null && r.ca_score !== undefined ? Number(r.ca_score).toFixed(1) : '—'}
                      </td>
                      <td className="py-3 px-4 text-center font-mono text-slate-700">
                        {r.exam_score !== null && r.exam_score !== undefined ? Number(r.exam_score).toFixed(1) : '—'}
                      </td>
                      <td className="py-3 px-4 text-center font-mono font-bold text-slate-900">
                        {total.toFixed(1)} / {maxScore}
                      </td>
                      <td className="py-3 px-4 text-center font-mono font-bold text-blue-700">
                        {coeff}
                      </td>
                      <td className="py-3 px-4 text-center font-mono font-semibold text-slate-800">
                        {weightedPoints}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="font-bold px-2 py-0.5 rounded text-[11px] bg-blue-50 text-blue-700 border border-blue-200">
                          {r.grade_letter || '—'}{r.gpa_point !== null && r.gpa_point !== undefined ? ` (${Number(r.gpa_point).toFixed(1)})` : ''}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {r.competency_remark || r.teacher_remarks || '—'}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${statusColor}`}>
                          {r.status || 'draft'}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
