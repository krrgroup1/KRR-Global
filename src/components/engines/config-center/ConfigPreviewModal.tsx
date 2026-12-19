import React from 'react';
import { CompleteSchoolConfiguration } from '../../../types/configComprehensive.ts';
import { X, Building2, Award, DollarSign, Smartphone, ExternalLink } from 'lucide-react';

interface ConfigPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: CompleteSchoolConfiguration;
}

export const ConfigPreviewModal: React.FC<ConfigPreviewModalProps> = ({ isOpen, onClose, config }) => {
  const [previewTab, setPreviewTab] = React.useState<'portal' | 'report' | 'invoice' | 'pwa'>('portal');

  if (!isOpen) return null;

  const { profile, branding, grading, fees, pwa } = config;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center space-x-3">
            <div
              className="w-9 h-9 rounded-lg flex items-center justify-center text-white font-bold shadow-xs"
              style={{ backgroundColor: branding.primaryColor }}
            >
              {profile.shortName ? profile.shortName.charAt(0) : 'S'}
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center space-x-2">
                <span>Live Configuration Simulator</span>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">
                  v{config.version} ({config.status.toUpperCase()})
                </span>
              </h3>
              <p className="text-xs text-slate-500">Real-time projection of active theme, branding, and academic rules</p>
            </div>
          </div>
          <button
            onClick={onClose}
            type="button"
            className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Simulator Tabs */}
        <div className="flex border-b border-slate-200 px-6 bg-slate-100/60 text-xs font-semibold">
          <button
            onClick={() => setPreviewTab('portal')}
            className={`py-3 px-4 flex items-center space-x-2 border-b-2 transition-all ${
              previewTab === 'portal'
                ? 'border-blue-600 text-blue-700 font-bold bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>Student & Parent Portal</span>
          </button>
          <button
            onClick={() => setPreviewTab('report')}
            className={`py-3 px-4 flex items-center space-x-2 border-b-2 transition-all ${
              previewTab === 'report'
                ? 'border-blue-600 text-blue-700 font-bold bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Award className="w-4 h-4" />
            <span>Official Report Card</span>
          </button>
          <button
            onClick={() => setPreviewTab('invoice')}
            className={`py-3 px-4 flex items-center space-x-2 border-b-2 transition-all ${
              previewTab === 'invoice'
                ? 'border-blue-600 text-blue-700 font-bold bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <DollarSign className="w-4 h-4" />
            <span>Tuition Fee Invoice</span>
          </button>
          <button
            onClick={() => setPreviewTab('pwa')}
            className={`py-3 px-4 flex items-center space-x-2 border-b-2 transition-all ${
              previewTab === 'pwa'
                ? 'border-blue-600 text-blue-700 font-bold bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Smartphone className="w-4 h-4" />
            <span>Mobile PWA Frame</span>
          </button>
        </div>

        {/* View Content */}
        <div className="flex-1 p-6 overflow-y-auto bg-slate-50">
          {previewTab === 'portal' && (
            <div className="space-y-4 max-w-2xl mx-auto">
              <div
                className="p-6 rounded-xl text-white shadow-sm flex items-center justify-between"
                style={{ backgroundColor: branding.primaryColor }}
              >
                <div>
                  <div className="text-xs font-semibold tracking-wider opacity-80 uppercase">{profile.tenantCode}</div>
                  <h2 className="text-xl font-extrabold mt-1">{profile.name}</h2>
                  <p className="text-xs opacity-90 italic mt-0.5">{profile.motto}</p>
                </div>
                <div
                  className="px-3 py-1.5 rounded-lg text-xs font-bold shadow-xs"
                  style={{ backgroundColor: branding.accentColor, color: '#0f172a' }}
                >
                  Active Session
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-xs">
                  <div className="text-xs text-slate-500 font-medium">Curriculum Framework</div>
                  <div className="text-sm font-bold text-slate-800 mt-1 uppercase">
                    {config.academic_structure.curriculumType.replace('_', ' ')}
                  </div>
                  <div className="text-xs text-slate-400 mt-1">
                    {config.academic_structure.levels.length} Active Class Levels
                  </div>
                </div>
                <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-xs">
                  <div className="text-xs text-slate-500 font-medium">Grading System</div>
                  <div className="text-sm font-bold text-slate-800 mt-1">
                    {grading.gradingScales.find((s) => s.id === grading.activeGradingScaleId)?.name || 'Default Scale'}
                  </div>
                  <div className="text-xs text-slate-400 mt-1">
                    Pass Cutoff: {grading.failingGradeThreshold}%
                  </div>
                </div>
              </div>

              <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-xs">
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">Campus Contact & Address</h4>
                <div className="text-xs text-slate-600 space-y-1">
                  <div>{profile.address.street}, {profile.address.city}, {profile.address.stateProvince} {profile.address.postalCode}</div>
                  <div>Email: <span className="font-semibold text-slate-800">{profile.email}</span> • Phone: <span className="font-semibold text-slate-800">{profile.phone}</span></div>
                  {profile.website && (
                    <div className="text-blue-600 flex items-center space-x-1 pt-1">
                      <ExternalLink className="w-3 h-3" />
                      <span>{profile.website}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {previewTab === 'report' && (
            <div className="bg-white p-8 rounded-xl border border-slate-300 shadow-sm max-w-2xl mx-auto space-y-6">
              <div className="text-center border-b pb-4 border-slate-200">
                <h2 className="text-lg font-black text-slate-900 tracking-wide uppercase" style={{ color: branding.primaryColor }}>
                  {profile.name}
                </h2>
                <p className="text-xs text-slate-500 italic mt-0.5">"{profile.motto}"</p>
                <div className="text-[11px] text-slate-400 mt-1 font-mono">
                  ACADEMIC PERFORMANCE TRANSCRIPT & TERM REPORT
                </div>
              </div>

              <div className="grid grid-cols-2 text-xs gap-2 bg-slate-50 p-3 rounded-lg border border-slate-200">
                <div><span className="text-slate-500">Student:</span> <span className="font-bold text-slate-800">Alexander Hayes</span></div>
                <div><span className="text-slate-500">Roll/ID:</span> <span className="font-bold text-slate-800">STU-2025-084</span></div>
                <div><span className="text-slate-500">Class:</span> <span className="font-bold text-slate-800">Grade 10 - Alpha</span></div>
                <div><span className="text-slate-500">Academic Year:</span> <span className="font-bold text-slate-800">2025-2026 (Term 1)</span></div>
              </div>

              <table className="w-full text-left text-xs border border-slate-200">
                <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                  <tr>
                    <th className="p-2">Subject</th>
                    <th className="p-2 text-center">Score</th>
                    <th className="p-2 text-center">Grade</th>
                    <th className="p-2 text-center">GPA</th>
                    <th className="p-2">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-slate-700">
                  <tr>
                    <td className="p-2 font-medium">Mathematics</td>
                    <td className="p-2 text-center">94%</td>
                    <td className="p-2 text-center font-bold text-emerald-600">A</td>
                    <td className="p-2 text-center">4.0</td>
                    <td className="p-2">Outstanding comprehension</td>
                  </tr>
                  <tr>
                    <td className="p-2 font-medium">English Literature</td>
                    <td className="p-2 text-center">88%</td>
                    <td className="p-2 text-center font-bold text-blue-600">B+</td>
                    <td className="p-2 text-center">3.3</td>
                    <td className="p-2">Strong essay structure</td>
                  </tr>
                  <tr>
                    <td className="p-2 font-medium">Physics</td>
                    <td className="p-2 text-center">91%</td>
                    <td className="p-2 text-center font-bold text-emerald-600">A-</td>
                    <td className="p-2 text-center">3.7</td>
                    <td className="p-2">Excellent lab practicals</td>
                  </tr>
                </tbody>
              </table>

              <div className="flex justify-between items-center text-xs pt-4 border-t border-slate-200 text-slate-600">
                <div>
                  <div className="font-bold text-slate-800">Term GPA: 3.67 / 4.00</div>
                  <div className="text-[11px] text-slate-500">Ranking: Ranked 3rd out of 32 Students</div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-slate-400">Authenticated By:</div>
                  <div className="font-semibold text-slate-800">{config.reports.signatureTitle}</div>
                </div>
              </div>
            </div>
          )}

          {previewTab === 'invoice' && (
            <div className="bg-white p-8 rounded-xl border border-slate-300 shadow-sm max-w-2xl mx-auto space-y-6">
              <div className="flex justify-between items-start border-b pb-4 border-slate-200">
                <div>
                  <h3 className="font-black text-slate-900 text-base" style={{ color: branding.primaryColor }}>
                    {profile.name}
                  </h3>
                  <div className="text-xs text-slate-500">Official Student Billing Statement</div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-mono font-bold text-slate-800">{config.payments.receiptPrefix}-2025-001</div>
                  <div className="text-[11px] text-slate-400">Due: 14 Days from Issue</div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-700 uppercase tracking-wider">Fee Breakdown</div>
                {fees.feeCategories.slice(0, 3).map((item) => (
                  <div key={item.id} className="flex justify-between text-xs py-1.5 border-b border-slate-100">
                    <span className="text-slate-700">{item.name}</span>
                    <span className="font-bold text-slate-900">
                      {fees.currencySymbol} {item.defaultAmount.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex justify-between items-center pt-2 font-bold text-sm text-slate-900 border-t border-slate-200">
                <span>Total Payable ({fees.currency}):</span>
                <span className="text-base" style={{ color: branding.primaryColor }}>
                  {fees.currencySymbol}{' '}
                  {fees.feeCategories
                    .slice(0, 3)
                    .reduce((s, i) => s + i.defaultAmount, 0)
                    .toLocaleString()}
                </span>
              </div>
            </div>
          )}

          {previewTab === 'pwa' && (
            <div className="max-w-xs mx-auto bg-slate-900 p-4 rounded-3xl shadow-xl border-4 border-slate-700 text-white space-y-4">
              <div className="flex justify-between items-center text-[10px] text-slate-400 px-1">
                <span>9:41 AM</span>
                <span className="font-mono">5G • 100%</span>
              </div>
              <div className="p-4 rounded-2xl text-center space-y-2" style={{ backgroundColor: pwa.themeColor }}>
                <div className="w-12 h-12 rounded-xl bg-white/20 mx-auto flex items-center justify-center font-black text-lg">
                  {pwa.shortName.charAt(0)}
                </div>
                <div className="font-bold text-sm">{pwa.appName}</div>
                <div className="text-[10px] opacity-80">{profile.motto}</div>
              </div>
              <div className="p-3 bg-slate-800 rounded-xl text-xs space-y-1">
                <div className="font-semibold text-slate-200">Offline PWA Cache Enabled</div>
                <div className="text-[11px] text-slate-400">Installed as standalone web app with automatic sync</div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end px-6 py-3 border-t border-slate-200 bg-slate-50">
          <button
            onClick={onClose}
            type="button"
            className="px-4 py-2 text-xs font-semibold bg-slate-800 hover:bg-slate-900 text-white rounded-lg transition-colors"
          >
            Close Simulator
          </button>
        </div>
      </div>
    </div>
  );
};
