import React, { useState } from 'react';
import { useTenant } from '../../context/TenantContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { ModuleId } from '../../types/config.ts';
import { MODULE_REGISTRY } from '../../engine/module/moduleRegistry.ts';
import { ModuleDisabledState } from '../common/ModuleDisabledState.tsx';
import {
  Layers,
  Search,
  Filter,
  Plus,
  Download,
  CheckCircle2,
  Clock,
  AlertCircle,
  FileText,
  Settings,
  Sparkles,
  Calendar,
  Building,
  Users,
  ShieldCheck,
  Check,
} from 'lucide-react';

interface GenericModuleViewProps {
  moduleId: ModuleId;
  onNavigate?: (tabId: string) => void;
}

export const GenericModuleView: React.FC<GenericModuleViewProps> = ({ moduleId, onNavigate }) => {
  const { currentConfig, completeConfig, formatSchoolMoney } = useTenant();
  const { activeRole } = useAuth();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedTab, setSelectedTab] = useState<'records' | 'reports' | 'settings'>('records');

  const meta = MODULE_REGISTRY[moduleId];
  const isEnabled = meta?.isCore ? true : (currentConfig.modules?.[moduleId] ?? false);

  if (!isEnabled) {
    return <ModuleDisabledState moduleId={moduleId} onNavigate={onNavigate} />;
  }

  const customLabel = completeConfig?.modules?.customModuleLabels?.[moduleId] || meta?.name || moduleId;

  // Sample records for each module type
  const getMockData = (modId: ModuleId) => {
    switch (modId) {
      case 'admissions':
        return [
          { id: 'ADM-2026-001', name: 'Sophia Chen', grade: 'Grade 9', status: 'Under Review', date: '2026-08-15', score: '94%' },
          { id: 'ADM-2026-002', name: 'Liam O’Connor', grade: 'Grade 10', status: 'Accepted', date: '2026-08-18', score: '88%' },
          { id: 'ADM-2026-003', name: 'Amara Diallo', grade: 'Grade 9', status: 'Entrance Exam Pending', date: '2026-08-20', score: '--' },
          { id: 'ADM-2026-004', name: 'Marcus Vance', grade: 'Grade 11', status: 'Accepted', date: '2026-08-22', score: '91%' },
        ];
      case 'attendance':
        return [
          { id: 'ATT-0829-01', name: 'Grade 10 - Section A', teacher: 'Dr. Evelyn Reed', present: '32 / 34', rate: '94.1%', status: 'Submitted' },
          { id: 'ATT-0829-02', name: 'Grade 10 - Section B', teacher: 'Prof. Marcus Brody', present: '30 / 30', rate: '100%', status: 'Submitted' },
          { id: 'ATT-0829-03', name: 'Grade 11 - Science', teacher: 'Sarah Jenkins', present: '27 / 28', rate: '96.4%', status: 'Submitted' },
          { id: 'ATT-0829-04', name: 'Grade 12 - Senior Hall', teacher: 'Arthur Pendelton', present: '25 / 29', rate: '86.2%', status: 'Flagged (3 Excused)' },
        ];
      case 'examinations':
        return [
          { id: 'EX-2026-T1', subject: 'Advanced Calculus', hall: 'Main Auditorium Hall A', date: 'Oct 14, 2026', time: '09:00 - 12:00', invigilator: 'Dr. Evelyn Reed' },
          { id: 'EX-2026-T2', subject: 'Physics & Thermodynamics', hall: 'Science Complex Hall 2', date: 'Oct 16, 2026', time: '09:00 - 11:30', invigilator: 'Prof. Marcus Brody' },
          { id: 'EX-2026-T3', subject: 'World History & Civics', hall: 'Humanities Wing 101', date: 'Oct 19, 2026', time: '13:00 - 15:00', invigilator: 'Sarah Jenkins' },
        ];
      case 'library':
        return [
          { id: 'LIB-8492', title: 'Principles of Modern Physics (Vol 3)', author: 'Halliday & Resnick', borrower: 'Alexander Wright (STU-001)', dueDate: 'Sep 04, 2026', status: 'Active Loan' },
          { id: 'LIB-1940', title: 'The Oxford World History Handbook', author: 'Jerry H. Bentley', borrower: 'Maya Lin (STU-004)', dueDate: 'Aug 25, 2026', status: 'Overdue (3 Days)' },
          { id: 'LIB-3021', title: 'Introduction to Organic Chemistry', author: 'William H. Brown', borrower: 'Faculty Reference Desk', dueDate: 'Sep 15, 2026', status: 'Active Loan' },
        ];
      case 'transport':
        return [
          { id: 'BUS-01', route: 'North Heights & Maple Avenue', driver: 'Robert Martinez', vehicle: 'Mercedes Sprinter #14', riders: 26, status: 'On Schedule' },
          { id: 'BUS-02', route: 'Downtown & Waterfront Loop', driver: 'Hassan Al-Mansoor', vehicle: 'Bluebird Coach #09', riders: 38, status: 'On Schedule' },
          { id: 'BUS-03', route: 'Eastern Suburbs Express', driver: 'Elena Rostova', vehicle: 'Ford Transit #22', riders: 19, status: 'Maintenance Service' },
        ];
      case 'hostel':
        return [
          { id: 'DORM-A-101', block: 'St. Andrews Hall (Boys)', room: 'Room 101 (Quad)', capacity: '4 / 4 Beds', warden: 'Capt. Thomas Drake', status: 'Full' },
          { id: 'DORM-A-102', block: 'St. Andrews Hall (Boys)', room: 'Room 102 (Quad)', capacity: '3 / 4 Beds', warden: 'Capt. Thomas Drake', status: '1 Bed Vacant' },
          { id: 'DORM-B-201', block: 'Victoria Wing (Girls)', room: 'Room 201 (Double)', capacity: '2 / 2 Beds', warden: 'Dame Eleanor Vance', status: 'Full' },
        ];
      case 'inventory':
        return [
          { id: 'INV-401', item: 'Dell OptiPlex 7090 Desktop', category: 'IT Hardware', qty: '45 Units', location: 'Computer Lab 3', reorder: 'OK' },
          { id: 'INV-402', item: 'Compound Optical Microscopes (1000x)', category: 'Science Labs', qty: '8 Units', location: 'Biology Lab A', reorder: 'Low Stock (<10)' },
          { id: 'INV-403', item: 'Whiteboard Marker Boxes (Dry Erase)', category: 'Classroom Supplies', qty: '120 Packs', location: 'Central Supply Depot', reorder: 'OK' },
        ];
      case 'discipline':
        return [
          { id: 'INC-2026-08', student: 'Leo Sterling (STU-089)', infraction: 'Late arrival to morning homeroom assembly', sanction: '1 Merit Demerit & Verbal Warning', date: '2026-08-28', status: 'Resolved' },
          { id: 'INC-2026-09', student: 'Tariq Al-Fassi (STU-102)', infraction: 'Outstanding leadership in Science Fair cleanup', sanction: '+5 Institutional Merit Commendation', date: '2026-08-26', status: 'Awarded' },
        ];
      case 'assignments':
        return [
          { id: 'HW-MAT-101', title: 'Polynomial Functions Problem Set 4', subject: 'Algebra II', class: 'Grade 10-A', due: 'Sep 02, 2026', submitted: '29 / 32 Submissions' },
          { id: 'HW-ENG-204', title: 'Comparative Essay: Post-War Literature', subject: 'AP English Literature', class: 'Grade 12-Honors', due: 'Sep 05, 2026', submitted: '18 / 24 Submissions' },
        ];
      case 'communication':
        return [
          { id: 'MSG-902', title: 'Term 1 Parent-Teacher Conference Schedule', channel: 'SMS + Email Broadcast', recipients: 'All Active Guardians (480 Recipients)', sentDate: 'Aug 28, 2026', deliverability: '99.4%' },
          { id: 'MSG-903', title: 'Annual Inter-House Sports Gala Announcement', channel: 'School Portal Bulletin', recipients: 'All Students & Staff', sentDate: 'Aug 24, 2026', deliverability: '100%' },
        ];
      case 'payroll':
        return [
          { id: 'PAY-2026-08', cycle: 'August 2026 Payroll Cycle', headcount: '48 Staff & Faculty', gross: formatSchoolMoney(148200), tax: formatSchoolMoney(24190), net: formatSchoolMoney(124010), status: 'Disbursed' },
          { id: 'PAY-2026-07', cycle: 'July 2026 Payroll Cycle', headcount: '48 Staff & Faculty', gross: formatSchoolMoney(148200), tax: formatSchoolMoney(24190), net: formatSchoolMoney(124010), status: 'Reconciled & Audited' },
        ];
      default:
        return [];
    }
  };

  const records = getMockData(moduleId);

  return (
    <div className="space-y-6 p-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="inline-flex items-center space-x-2 text-xs font-bold uppercase tracking-wider text-blue-600 mb-1">
            <Layers className="w-4 h-4" />
            <span>Active Tenant Module</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900">{customLabel}</h1>
          <p className="text-xs text-slate-500">{meta?.description}</p>
        </div>

        <div className="flex items-center space-x-2">
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('engine_config_modules')}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg shadow-xs transition-all"
            >
              <Settings className="w-3.5 h-3.5 text-slate-500" />
              <span>Module Manager</span>
            </button>
          )}

          <button
            type="button"
            className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs transition-all cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Entry</span>
          </button>
        </div>
      </div>

      {/* Sub Tabs */}
      <div className="flex items-center space-x-3 border-b border-slate-200 pb-2 text-xs font-semibold text-slate-600">
        <button
          type="button"
          onClick={() => setSelectedTab('records')}
          className={`pb-2 border-b-2 transition-all ${
            selectedTab === 'records' ? 'border-blue-600 text-blue-600 font-bold' : 'border-transparent'
          }`}
        >
          Master Records ({records.length})
        </button>
        <button
          type="button"
          onClick={() => setSelectedTab('reports')}
          className={`pb-2 border-b-2 transition-all ${
            selectedTab === 'reports' ? 'border-blue-600 text-blue-600 font-bold' : 'border-transparent'
          }`}
        >
          Official Reports ({meta?.associatedReports.length || 0})
        </button>
      </div>

      {/* Search & Actions Bar */}
      {selectedTab === 'records' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-slate-200">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder={`Search ${customLabel.toLowerCase()}...`}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-slate-50 focus:bg-white focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>

            <div className="flex items-center space-x-2">
              <button
                type="button"
                className="inline-flex items-center space-x-1 text-xs px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Manifest</span>
              </button>
            </div>
          </div>

          {/* Records Table */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 uppercase tracking-wider text-[10px]">
                <tr>
                  {records.length > 0 &&
                    Object.keys(records[0]).map((key) => (
                      <th key={key} className="px-4 py-3 capitalize">
                        {key}
                      </th>
                    ))}
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {records.map((row: any, idx: number) => (
                  <tr key={idx} className="hover:bg-slate-50/80 transition-colors">
                    {Object.entries(row).map(([k, val]: [string, any], cIdx: number) => (
                      <td key={cIdx} className="px-4 py-3 font-medium text-slate-800">
                        {String(val)}
                      </td>
                    ))}
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        className="text-xs font-semibold text-blue-600 hover:text-blue-800 px-2 py-1 rounded hover:bg-blue-50"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Reports View */}
      {selectedTab === 'reports' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {meta?.associatedReports.map((report) => (
            <div
              key={report.id}
              className="p-4 bg-white rounded-xl border border-slate-200 space-y-3 flex flex-col justify-between"
            >
              <div className="space-y-1">
                <div className="flex items-center space-x-2">
                  <FileText className="w-4 h-4 text-blue-600" />
                  <h4 className="text-xs font-bold text-slate-900">{report.name}</h4>
                </div>
                <p className="text-[11px] text-slate-500">Official format: {report.format}</p>
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                <span className="text-[10px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded font-bold border border-emerald-200">
                  Ready to Dispatch
                </span>
                <button
                  type="button"
                  className="text-xs font-bold text-blue-600 hover:text-blue-800 bg-blue-50 px-3 py-1.5 rounded-lg border border-blue-200"
                >
                  Generate {report.format.split('/')[0]}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
