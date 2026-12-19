import React, { useState } from 'react';
import { useEngine } from '../../context/EngineContext.tsx';
import { useTenant } from '../../context/TenantContext.tsx';
import { ConfigEngine } from '../../engine/config/ConfigEngine.ts';
import { Award, BookOpen, Calculator, Check, AlertCircle, FileText, CheckCircle2 } from 'lucide-react';
import { StudentSubjectResult, Subject } from '../../types/index.ts';
import { ModuleDisabledState } from '../common/ModuleDisabledState.tsx';

export const AcademicResults: React.FC = () => {
  const { currentSchool, currentConfig } = useTenant();
  const { students, subjects, getStudentResults, academicYears, academicTerms } = useEngine();

  if (currentConfig.modules.results === false) {
    return <ModuleDisabledState moduleId="results" />;
  }

  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    students[0]?.id || ''
  );
  const [selectedYearId, setSelectedYearId] = useState<string>('ay_2025');

  const selectedStudent =
    students.find((s) => s.id === selectedStudentId) || students[0];

  const results = selectedStudent ? getStudentResults(selectedStudent.id) : [];
  const subjectsMap: Map<string, Subject> = new Map(subjects.map((s) => [s.id, s]));

  const activeScale =
    currentConfig.academicRules.gradingScales.find(
      (s) => s.id === currentConfig.academicRules.activeGradingScaleId
    ) || currentConfig.academicRules.gradingScales[0];

  // Compute live term aggregates
  let totalWeightedScore = 0;
  let totalCoefficients = 0;

  results.forEach((r) => {
    const historicalCoeff = ConfigEngine.getHistoricalCoefficient(
      currentConfig,
      r.subjectId,
      r.academicYearId,
      r.appliedCoefficient
    );
    totalWeightedScore += r.totalScorePercentage * historicalCoeff;
    totalCoefficients += historicalCoeff;
  });

  const termAverage =
    totalCoefficients > 0 ? (totalWeightedScore / totalCoefficients).toFixed(1) : '0.0';
  const termGrade = ConfigEngine.calculateGrade(activeScale, Number(termAverage));

  return (
    <div className="space-y-6 p-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="inline-flex items-center space-x-2 text-xs font-bold uppercase tracking-wider text-blue-600 mb-1">
            <Award className="w-4 h-4" />
            <span>Academic Performance Module</span>
          </div>
          <h2 className="text-xl font-bold text-slate-900">Student Grades & Historical Transcripts</h2>
          <p className="text-xs text-slate-500">
            Continuous assessment, examination weighting, and dynamic historical coefficient resolution for {currentSchool.name}.
          </p>
        </div>

        {/* Student & Session Selectors */}
        <div className="flex items-center space-x-3">
          <select
            value={selectedStudentId}
            onChange={(e) => setSelectedStudentId(e.target.value)}
            className="text-xs font-semibold px-3 py-1.5 border border-slate-300 rounded-lg bg-white focus:outline-hidden"
          >
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.firstName} {s.lastName} ({s.admissionNumber})
              </option>
            ))}
          </select>

          <select
            value={selectedYearId}
            onChange={(e) => setSelectedYearId(e.target.value)}
            className="text-xs font-semibold px-3 py-1.5 border border-slate-300 rounded-lg bg-white focus:outline-hidden"
          >
            {academicYears.map((y) => (
              <option key={y.id} value={y.id}>
                {y.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Aggregate Performance Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <span className="text-[10px] uppercase font-bold text-slate-400 block">
            Weighted Term Average
          </span>
          <div className="text-2xl font-black text-slate-900 mt-1">{termAverage}%</div>
          <span className="text-[10px] text-slate-500">Resolved from historical coefficients</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <span className="text-[10px] uppercase font-bold text-slate-400 block">
            Overall Letter Grade
          </span>
          <div className="text-2xl font-black mt-1" style={{ color: termGrade.color || '#2563eb' }}>
            {termGrade.letter}
          </div>
          <span className="text-[10px] text-slate-500">{termGrade.remarks}</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <span className="text-[10px] uppercase font-bold text-slate-400 block">
            GPA (Active Scale: {activeScale.name})
          </span>
          <div className="text-2xl font-black text-slate-900 mt-1">
            {termGrade.gpaPoint.toFixed(2)}
          </div>
          <span className="text-[10px] text-slate-500">Max Scale 4.0</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <span className="text-[10px] uppercase font-bold text-slate-400 block">
            Enrolled Subjects
          </span>
          <div className="text-2xl font-black text-slate-900 mt-1">{results.length}</div>
          <span className="text-[10px] text-emerald-600 font-semibold flex items-center space-x-1">
            <CheckCircle2 className="w-3 h-3" />
            <span>All Graded</span>
          </span>
        </div>
      </div>

      {/* Subject Results Breakdown Table */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
            Subject Assessment & Examination Scores Breakdown
          </h3>
          <span className="text-xs text-slate-500">
            Assessment (30%) + Midterm (20%) + Final Exam (50%)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-700 border-b border-slate-200 font-bold">
              <tr>
                <th className="py-3 px-4">Subject Code & Name</th>
                <th className="py-3 px-4">Continuous Assessment (30)</th>
                <th className="py-3 px-4">Final Exam (70)</th>
                <th className="py-3 px-4">Final Total (100)</th>
                <th className="py-3 px-4">Historical Coeff</th>
                <th className="py-3 px-4">Weighted Points</th>
                <th className="py-3 px-4">Grade</th>
                <th className="py-3 px-4">Teacher Remark</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {results.map((r) => {
                const sub = subjectsMap.get(r.subjectId);
                const historicalCoeff = ConfigEngine.getHistoricalCoefficient(
                  currentConfig,
                  r.subjectId,
                  r.academicYearId,
                  r.appliedCoefficient
                );
                const gradeInfo = ConfigEngine.calculateGrade(activeScale, r.totalScorePercentage);
                const weightedPoints = (r.totalScorePercentage * historicalCoeff).toFixed(1);
                const caEntry = r.assessmentScores?.find((a) => a.assessmentWeightId !== 'exam') || r.assessmentScores?.[0];
                const examEntry = r.assessmentScores?.find((a) => a.assessmentWeightId === 'exam') || r.assessmentScores?.[r.assessmentScores.length - 1];

                return (
                  <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{sub?.name || r.subjectId}</div>
                      <div className="text-[10px] font-mono text-slate-400">{sub?.code}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700">
                      {caEntry ? `${caEntry.score} / ${caEntry.maxScore}` : '—'}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700">
                      {examEntry ? `${examEntry.score} / ${examEntry.maxScore}` : '—'}
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-slate-900">
                      {r.totalScorePercentage}%
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-blue-700">
                      {historicalCoeff}
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold text-slate-800">
                      {weightedPoints}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className="font-bold px-2 py-0.5 rounded text-[11px]"
                        style={{
                          backgroundColor: 'rgba(37, 99, 235, 0.08)',
                          color: gradeInfo.color || '#2563eb',
                        }}
                      >
                        {gradeInfo.letter} ({gradeInfo.gpaPoint.toFixed(1)})
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-600 italic">
                      "{r.teacherRemarks || 'Satisfactory academic performance.'}"
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
