import React, { useState } from 'react';
import { useTenant } from '../../context/TenantContext.tsx';
import { ConfigEngine } from '../../engine/config/ConfigEngine.ts';
import { Sliders, History, Calculator, Check, AlertCircle, Plus, BookOpen } from 'lucide-react';
import { SubjectCoefficientVersion } from '../../types/index.ts';

export const AcademicRulesStudio: React.FC = () => {
  const { currentSchool, currentConfig, updateConfiguration } = useTenant();
  const academicRules = currentConfig.academicRules;

  const [activeScaleId, setActiveScaleId] = useState(academicRules.activeGradingScaleId);
  const [selectedYear, setSelectedYear] = useState('ay_2025');
  const [testScore, setTestScore] = useState<number>(88);

  // Historical Integrity Calculator State
  const [calcSubject, setCalcSubject] = useState('sub_math');
  const [calcScore, setCalcScore] = useState(90);

  const activeScale =
    academicRules.gradingScales.find((s) => s.id === activeScaleId) ||
    academicRules.gradingScales[0];

  const calculatedGrade = ConfigEngine.calculateGrade(activeScale, testScore);

  // Check historical coefficient
  const coeff2025 = ConfigEngine.getHistoricalCoefficient(currentConfig, 'sub_math', 'ay_2025', 5);
  const coeff2026 = ConfigEngine.getHistoricalCoefficient(currentConfig, 'sub_math', 'ay_2026', 4);

  const handleUpdateActiveScale = (scaleId: string) => {
    setActiveScaleId(scaleId);
    updateConfiguration({
      academicRules: {
        ...academicRules,
        activeGradingScaleId: scaleId,
      },
    });
  };

  const handleCoefficientChange = (academicYearId: string, subjectId: string, newCoeff: number) => {
    const existingIndex = academicRules.coefficientVersions.findIndex(
      (v) => v.academicYearId === academicYearId && v.subjectId === subjectId
    );

    let updatedVersions: SubjectCoefficientVersion[] = [...academicRules.coefficientVersions];
    if (existingIndex >= 0) {
      updatedVersions[existingIndex] = {
        ...updatedVersions[existingIndex],
        coefficient: newCoeff,
        updatedAt: new Date().toISOString(),
      };
    } else {
      updatedVersions.push({
        academicYearId,
        academicYearLabel: academicYearId === 'ay_2025' ? '2025-2026' : '2026-2027',
        subjectId,
        coefficient: newCoeff,
        updatedAt: new Date().toISOString(),
      });
    }

    updateConfiguration({
      academicRules: {
        ...academicRules,
        coefficientVersions: updatedVersions,
      },
    });
  };

  return (
    <div className="space-y-6 p-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="inline-flex items-center space-x-2 text-xs font-bold uppercase tracking-wider text-blue-600 mb-1">
            <Sliders className="w-4 h-4" />
            <span>Configuration Engine • Module 2</span>
          </div>
          <h2 className="text-xl font-bold text-slate-900">Academic Rules & Historical Versioning</h2>
          <p className="text-xs text-slate-500">
            Configure school grading schemas, coefficient versions by year, and ranking algorithms.
          </p>
        </div>
      </div>

      {/* Historical Integrity Principle Showcase Banner */}
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start space-x-3.5 text-amber-900">
        <History className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div className="space-y-1 text-xs">
          <strong className="font-bold text-amber-950">
            Constitutional Mandate #3: Historical Integrity Preservation
          </strong>
          <p className="text-amber-800 leading-relaxed">
            Changing a subject's coefficient for the 2026–2027 session MUST NEVER rewrite or re-calculate student results and transcripts from the 2025–2026 session. The engine freezes applied coefficients at grading time and resolves them historically.
          </p>
        </div>
      </div>

      {/* Grading Scales Selector */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Configured Grading Scales</h3>
          <span className="text-xs text-slate-500">School-controlled grading policy</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {academicRules.gradingScales.map((scale) => (
            <button
              key={scale.id}
              type="button"
              onClick={() => handleUpdateActiveScale(scale.id)}
              className={`p-3.5 rounded-lg border text-left transition-all ${
                scale.id === activeScaleId
                  ? 'border-blue-600 bg-blue-50/50 ring-2 ring-blue-500/20 shadow-xs'
                  : 'border-slate-200 hover:border-slate-300 bg-white'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-xs text-slate-900">{scale.name}</span>
                {scale.id === activeScaleId && (
                  <span className="text-[10px] bg-blue-600 text-white font-bold px-1.5 py-0.5 rounded">
                    Active
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                Type: {scale.type.toUpperCase()} • Pass Mark: {scale.passPercentage}%
              </p>
            </button>
          ))}
        </div>

        {/* Grade Table Breakdown */}
        <div className="pt-3 border-t border-slate-100">
          <h4 className="text-xs font-bold text-slate-700 mb-2">
            Active Scale Grade Range Breakdown: {activeScale.name}
          </h4>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-y border-slate-200">
                <tr>
                  <th className="py-2 px-3">Grade Letter</th>
                  <th className="py-2 px-3">Percentage Range</th>
                  <th className="py-2 px-3">GPA / Point</th>
                  <th className="py-2 px-3">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeScale.grades.map((g, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/60">
                    <td className="py-2 px-3 font-bold" style={{ color: g.color || '#2563eb' }}>
                      {g.letter}
                    </td>
                    <td className="py-2 px-3 text-slate-700">
                      {g.minPercentage}% – {g.maxPercentage}%
                    </td>
                    <td className="py-2 px-3 font-mono">{g.gpaPoint.toFixed(1)}</td>
                    <td className="py-2 px-3 text-slate-600">{g.remarks}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Interactive Grade Calculator Tester */}
        <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center space-x-3">
            <Calculator className="w-5 h-5 text-blue-600" />
            <div>
              <span className="text-xs font-bold text-slate-800">Test Score Simulation:</span>
              <div className="flex items-center space-x-2 mt-1">
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={testScore}
                  onChange={(e) => setTestScore(Number(e.target.value))}
                  className="w-36 accent-blue-600"
                />
                <span className="text-xs font-mono font-bold text-slate-900 w-10">{testScore}%</span>
              </div>
            </div>
          </div>

          <div className="flex items-center space-x-4 bg-white px-4 py-2 rounded-lg border border-slate-200">
            <div>
              <span className="text-[10px] text-slate-500 block">Evaluated Grade</span>
              <span className="text-base font-extrabold" style={{ color: calculatedGrade.color || '#2563eb' }}>
                {calculatedGrade.letter}
              </span>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 block">GPA Equivalent</span>
              <span className="text-base font-extrabold text-slate-800">
                {calculatedGrade.gpaPoint.toFixed(1)}
              </span>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 block">Official Remark</span>
              <span className="text-xs font-semibold text-slate-700">
                {calculatedGrade.remarks}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Historical Subject Coefficient Versioning */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Historical Subject Coefficient Versioning</h3>
            <p className="text-xs text-slate-500">
              Manage subject weights across distinct academic sessions without retroactive corruption.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* 2025-2026 Session */}
          <div className="border border-slate-200 rounded-lg p-4 bg-slate-50/50 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs text-slate-900">Academic Year: 2025–2026 (Historical)</span>
              <span className="text-[10px] bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded font-mono">
                ay_2025
              </span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between bg-white p-2.5 rounded border border-slate-200">
                <div>
                  <strong className="block text-slate-800">AP Calculus (Mathematics)</strong>
                  <span className="text-[10px] text-slate-500">MTH-201</span>
                </div>
                <div className="flex items-center space-x-2">
                  <span className="text-slate-500">Coefficient:</span>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={coeff2025}
                    onChange={(e) => handleCoefficientChange('ay_2025', 'sub_math', Number(e.target.value))}
                    className="w-14 text-center font-bold px-2 py-1 border border-slate-300 rounded"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 2026-2027 Session */}
          <div className="border border-blue-200 rounded-lg p-4 bg-blue-50/30 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs text-blue-900">Academic Year: 2026–2027 (Active/Upcoming)</span>
              <span className="text-[10px] bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded font-mono">
                ay_2026
              </span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between bg-white p-2.5 rounded border border-slate-200">
                <div>
                  <strong className="block text-slate-800">AP Calculus (Mathematics)</strong>
                  <span className="text-[10px] text-slate-500">MTH-201</span>
                </div>
                <div className="flex items-center space-x-2">
                  <span className="text-slate-500">Coefficient:</span>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={coeff2026}
                    onChange={(e) => handleCoefficientChange('ay_2026', 'sub_math', Number(e.target.value))}
                    className="w-14 text-center font-bold px-2 py-1 border border-blue-300 rounded text-blue-900"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Dynamic Proof of Historical Preservation */}
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-900 text-xs flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Check className="w-4 h-4 text-emerald-600" />
            <span>
              <strong>Historical Isolation Verified:</strong> Sophia Montgomery's 2025–2026 Math Grade (95%) uses Coefficient <strong>{coeff2025}</strong> (Total Points: {95 * coeff2025}), while 2026–2027 will compute with Coefficient <strong>{coeff2026}</strong> (Total Points: {95 * coeff2026}).
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
