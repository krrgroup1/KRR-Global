import React, { useEffect, useMemo, useState } from 'react';
import {
  Layers,
  BookOpen,
  Wrench,
  GitBranch,
  Award,
  Archive,
  Plus,
  Lock,
  Copy,
  CheckCircle2,
  AlertTriangle,
  Link2,
} from 'lucide-react';
import { apiClient } from '../../services/api/apiClient.ts';

type SubTab = 'systems' | 'sections' | 'trades' | 'classes' | 'subjects' | 'allocations';

export const CameroonAcademicCenter: React.FC = () => {
  const [tab, setTab] = useState<SubTab>('systems');
  const [hierarchy, setHierarchy] = useState<any>(null);
  const [staffList, setStaffList] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Filters
  const [selectedYearId, setSelectedYearId] = useState('ay_2025');
  const [filterSystemId, setFilterSystemId] = useState('');
  const [filterProgrammeId, setFilterProgrammeId] = useState('');
  const [filterClassLevelId, setFilterClassLevelId] = useState('');

  // Forms
  const [sysForm, setSysForm] = useState({ code: '', name: '', language: 'en', reportLanguage: 'en', promotionPassAverage: '50', description: '' });
  const [progForm, setProgForm] = useState({ educationSystemId: '', educationTypeId: '', code: '', name: '', language: 'en', reportFormat: 'anglophone_general', promotionPassAverage: '50' });
  const [secForm, setSecForm] = useState({ programmeId: '', code: '', name: '', description: '' });
  const [subSecForm, setSubSecForm] = useState({ sectionId: '', code: '', name: '', description: '' });
  const [tradeForm, setTradeForm] = useState({
    programmeId: '',
    code: '',
    name: '',
    language: 'en',
    description: '',
    facilitiesRequired: '',
    equipmentRequired: '',
    theory: '35',
    practical: '45',
    workshop: '10',
    ca: '10',
  });
  const [lvlForm, setLvlForm] = useState({ programmeId: '', sectionId: '', tradeId: '', code: '', name: '', numericLevel: '1' });
  const [csForm, setCsForm] = useState({ classLevelId: '', name: '', streamName: 'General', roomNumber: '', capacity: '40', maxEnrollment: '45', classTeacherId: '' });
  const [subForm, setSubForm] = useState({
    code: '',
    name: '',
    department: 'General',
    category: 'core',
    educationSystemId: '',
    language: 'en',
    theoryPracticalType: 'theory',
    defaultCoefficient: '2',
    weeklyHours: '',
    totalHours: '',
    courseDuration: '',
    isCompulsory: true,
  });
  const [eqForm, setEqForm] = useState({ subjectId: '', equivalentSubjectId: '', mappingNotes: '' });
  const [allocForm, setAllocForm] = useState({
    programmeId: '',
    classLevelId: '',
    classSectionId: '',
    sectionId: '',
    subsectionId: '',
    tradeId: '',
    subjectId: '',
    coefficient: '4',
    weeklyHours: '',
    totalHours: '',
    courseDuration: '',
    assessmentMethod: 'ca_exam',
    caWeight: '30',
    examWeight: '70',
    theoryWeight: '35',
    practicalWeight: '45',
    workshopWeight: '20',
    projectWeight: '0',
    oralWeight: '0',
    isCompulsory: true,
  });

  // Year creation & copy preview
  const [yearForm, setYearForm] = useState({ name: '', startDate: '', endDate: '', status: 'upcoming' });
  const [copySourceId, setCopySourceId] = useState('ay_2025');
  const [copyTargetId, setCopyTargetId] = useState('');
  const [copyPreview, setCopyPreview] = useState<any>(null);

  const load = async (yrId = selectedYearId) => {
    setLoading(true);
    try {
      const [h, stf] = await Promise.all([
        apiClient.get(`/academic-engine/hierarchy${yrId ? `?academicYearId=${encodeURIComponent(yrId)}` : ''}`),
        apiClient.get('/staff').catch(() => ({ staff: [] })),
      ]);
      setHierarchy(h);
      setStaffList(stf.staff || []);

      const progs = h.programmes || [];
      const syss = h.systems || [];
      const secs = h.sections || [];
      const lvls = h.classLevels || [];
      const subs = h.subjects || [];
      const yrs = h.years || [];

      if (syss.length && !progForm.educationSystemId) {
        setProgForm((p) => ({
          ...p,
          educationSystemId: syss[0].id,
          educationTypeId: (h.educationTypes || [])[0]?.id || '',
        }));
      }
      if (progs.length && !secForm.programmeId) {
        setSecForm((p) => ({ ...p, programmeId: progs[0].id }));
        const techProg = progs.find((pr: any) => pr.report_format?.includes('technical')) || progs[0];
        setTradeForm((p) => ({ ...p, programmeId: techProg.id }));
        setLvlForm((p) => ({ ...p, programmeId: progs[0].id }));
        setAllocForm((p) => ({ ...p, programmeId: progs[0].id }));
      }
      if (secs.length && !subSecForm.sectionId) {
        setSubSecForm((p) => ({ ...p, sectionId: secs[0].id }));
      }
      if (lvls.length && !csForm.classLevelId) {
        setCsForm((p) => ({ ...p, classLevelId: lvls[0].id }));
        setAllocForm((p) => ({ ...p, classLevelId: lvls[0].id }));
      }
      if (subs.length && !allocForm.subjectId) {
        setAllocForm((p) => ({ ...p, subjectId: subs[0].id }));
      }
      if (yrs.length > 1 && !copyTargetId) {
        const other = yrs.find((y: any) => !y.is_closed && y.id !== copySourceId) || yrs[0];
        setCopyTargetId(other?.id || '');
      }
    } catch (err: any) {
      setError(err.message || 'Unable to load Cameroon Academic Engine.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(selectedYearId);
  }, [selectedYearId]);

  const flash = (msg: string) => {
    setNotice(msg);
    setError('');
    setTimeout(() => setNotice(''), 5000);
  };

  const systems = hierarchy?.systems || [];
  const educationTypes = hierarchy?.educationTypes || [];
  const programmes = hierarchy?.programmes || [];
  const sections = hierarchy?.sections || [];
  const subsections = hierarchy?.subsections || [];
  const trades = hierarchy?.trades || [];
  const years = hierarchy?.years || [];
  const classLevels = hierarchy?.classLevels || [];
  const classSections = hierarchy?.classSections || [];
  const subjects = hierarchy?.subjects || [];
  const equivalencies = hierarchy?.equivalencies || [];
  const allocations = hierarchy?.allocations || [];

  const activeYearObj = years.find((y: any) => y.id === selectedYearId);
  const isSelectedYearClosed = Boolean(activeYearObj?.is_closed);

  const filteredSections = useMemo(
    () => sections.filter((s: any) => !filterProgrammeId || s.programme_id === filterProgrammeId),
    [sections, filterProgrammeId]
  );

  const filteredTrades = useMemo(
    () => trades.filter((t: any) => !filterProgrammeId || t.programme_id === filterProgrammeId),
    [trades, filterProgrammeId]
  );

  const filteredLevels = useMemo(
    () => classLevels.filter((cl: any) => !filterProgrammeId || cl.programme_id === filterProgrammeId),
    [classLevels, filterProgrammeId]
  );

  const filteredSubjects = useMemo(
    () => subjects.filter((s: any) => !filterSystemId || s.education_system_id === filterSystemId),
    [subjects, filterSystemId]
  );

  const filteredAllocations = useMemo(
    () =>
      allocations.filter(
        (a: any) =>
          (!filterProgrammeId || a.programme_id === filterProgrammeId) &&
          (!filterClassLevelId || a.class_level_id === filterClassLevelId)
      ),
    [allocations, filterProgrammeId, filterClassLevelId]
  );

  const handleCreateSystem = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiClient.post('/academic-engine/systems', {
        ...sysForm,
        promotionPassAverage: Number(sysForm.promotionPassAverage) || 50,
      });
      setSysForm({ code: '', name: '', language: 'en', reportLanguage: 'en', promotionPassAverage: '50', description: '' });
      flash('Education system added.');
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateProgramme = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiClient.post('/academic-engine/programmes', {
        ...progForm,
        promotionPassAverage: Number(progForm.promotionPassAverage) || 50,
      });
      setProgForm((p) => ({ ...p, code: '', name: '' }));
      flash('Academic programme created.');
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateSection = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const prog = programmes.find((p: any) => p.id === secForm.programmeId);
    if (!prog) return setError('Select a valid programme.');
    try {
      await apiClient.post('/academic-engine/sections', {
        ...secForm,
        educationSystemId: prog.education_system_id,
        educationTypeId: prog.education_type_id,
      });
      setSecForm((p) => ({ ...p, code: '', name: '', description: '' }));
      flash('Section created.');
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateSubsection = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiClient.post('/academic-engine/subsections', subSecForm);
      setSubSecForm((p) => ({ ...p, code: '', name: '', description: '' }));
      flash('Subsection / specialization added.');
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleToggleSectionActive = async (sec: any) => {
    try {
      await apiClient.patch(`/academic-engine/sections/${sec.id}`, { isActive: !sec.is_active });
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateTrade = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const prog = programmes.find((p: any) => p.id === tradeForm.programmeId);
    if (!prog) return setError('Select a technical programme.');
    try {
      await apiClient.post('/academic-engine/trades', {
        programmeId: prog.id,
        educationSystemId: prog.education_system_id,
        educationTypeId: prog.education_type_id,
        code: tradeForm.code,
        name: tradeForm.name,
        language: tradeForm.language,
        description: tradeForm.description,
        facilitiesRequired: tradeForm.facilitiesRequired,
        equipmentRequired: tradeForm.equipmentRequired,
        assessmentWeights: {
          theory: Number(tradeForm.theory) || 0,
          practical: Number(tradeForm.practical) || 0,
          workshop: Number(tradeForm.workshop) || 0,
          ca: Number(tradeForm.ca) || 0,
        },
      });
      setTradeForm((p) => ({ ...p, code: '', name: '', description: '', facilitiesRequired: '', equipmentRequired: '' }));
      flash('Technical trade registered.');
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleToggleTradeStatus = async (trade: any) => {
    try {
      await apiClient.patch(`/academic-engine/trades/${trade.id}`, {
        status: trade.status === 'active' ? 'archived' : 'active',
      });
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateLevel = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const prog = programmes.find((p: any) => p.id === lvlForm.programmeId);
    try {
      await apiClient.post('/academic-engine/class-levels', {
        ...lvlForm,
        educationSystemId: prog?.education_system_id || null,
        educationTypeId: prog?.education_type_id || null,
        sectionId: lvlForm.sectionId || null,
        tradeId: lvlForm.tradeId || null,
        numericLevel: Number(lvlForm.numericLevel) || 1,
      });
      setLvlForm((p) => ({ ...p, code: '', name: '' }));
      flash('Class level created.');
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateClassSection = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const lvl = classLevels.find((l: any) => l.id === csForm.classLevelId);
    try {
      await apiClient.post('/academic-engine/class-sections', {
        ...csForm,
        academicYearId: selectedYearId,
        educationSystemId: lvl?.education_system_id || null,
        educationTypeId: lvl?.education_type_id || null,
        programmeId: lvl?.programme_id || null,
        sectionId: lvl?.section_id || null,
        tradeId: lvl?.trade_id || null,
      });
      setCsForm((p) => ({ ...p, name: '', roomNumber: '' }));
      flash('Class stream / room created.');
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiClient.post('/academic-engine/subjects', {
        ...subForm,
        defaultCoefficient: Number(subForm.defaultCoefficient) || 2,
        weeklyHours: subForm.weeklyHours === '' ? null : Number(subForm.weeklyHours),
        totalHours: subForm.totalHours === '' ? null : Number(subForm.totalHours),
      });
      setSubForm((p) => ({
        ...p,
        code: '',
        name: '',
        weeklyHours: '',
        totalHours: '',
        courseDuration: '',
      }));
      flash('Subject saved (optional code and durations supported).');
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateEquivalency = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiClient.post('/academic-engine/equivalencies', eqForm);
      setEqForm({ subjectId: '', equivalentSubjectId: '', mappingNotes: '' });
      flash('Cross-system equivalency linked without merging independent subject records.');
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const prog = programmes.find((p: any) => p.id === allocForm.programmeId);
    if (!prog) return setError('Select a programme.');
    try {
      await apiClient.post('/academic-engine/allocations', {
        academicYearId: selectedYearId,
        educationSystemId: prog.education_system_id,
        educationTypeId: prog.education_type_id,
        programmeId: prog.id,
        classLevelId: allocForm.classLevelId,
        classSectionId: allocForm.classSectionId || null,
        sectionId: allocForm.sectionId || null,
        subsectionId: allocForm.subsectionId || null,
        tradeId: allocForm.tradeId || null,
        subjectId: allocForm.subjectId,
        coefficient: Number(allocForm.coefficient),
        weeklyHours: allocForm.weeklyHours === '' ? null : Number(allocForm.weeklyHours),
        totalHours: allocForm.totalHours === '' ? null : Number(allocForm.totalHours),
        courseDuration: allocForm.courseDuration,
        assessmentMethod: allocForm.assessmentMethod,
        caWeight: Number(allocForm.caWeight) || 0,
        examWeight: Number(allocForm.examWeight) || 0,
        theoryWeight: Number(allocForm.theoryWeight) || 0,
        practicalWeight: Number(allocForm.practicalWeight) || 0,
        workshopWeight: Number(allocForm.workshopWeight) || 0,
        projectWeight: Number(allocForm.projectWeight) || 0,
        oralWeight: Number(allocForm.oralWeight) || 0,
        isCompulsory: allocForm.isCompulsory,
      });
      flash('Class-specific subject allocation saved.');
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateYear = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiClient.post('/academic-engine/years', yearForm);
      setYearForm({ name: '', startDate: '', endDate: '', status: 'upcoming' });
      flash('New academic year created.');
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCloseYear = async (yearId: string) => {
    setError('');
    try {
      await apiClient.post(`/academic-engine/years/${yearId}/close`, {});
      flash('Academic year closed and historically frozen. All records remain preserved.');
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handlePreviewCopy = async () => {
    setError('');
    try {
      const res = await apiClient.post('/academic-engine/years/copy-structure', {
        sourceYearId: copySourceId,
        targetYearId: copyTargetId,
        previewOnly: true,
      });
      setCopyPreview(res);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleConfirmCopy = async () => {
    setError('');
    try {
      const res = await apiClient.post('/academic-engine/years/copy-structure', {
        sourceYearId: copySourceId,
        targetYearId: copyTargetId,
        confirmed: true,
      });
      setCopyPreview(null);
      flash(`Copied ${res.copiedCount} allocations to target year without modifying historical records.`);
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const tradeWeightSum =
    (Number(tradeForm.theory) || 0) +
    (Number(tradeForm.practical) || 0) +
    (Number(tradeForm.workshop) || 0) +
    (Number(tradeForm.ca) || 0);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header & Year Scope */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="text-xs font-medium text-slate-500">
            Centralized Bilingual Curriculum Engine · Anglophone &amp; Francophone · General &amp; Technical
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight mt-0.5">
            Cameroon Academic Systems &amp; Trades Studio
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedYearId}
            onChange={(e) => setSelectedYearId(e.target.value)}
            className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
          >
            {years.map((y: any) => (
              <option key={y.id} value={y.id}>
                {y.name} {y.is_closed ? '(Closed & Preserved)' : y.is_current ? '(Active)' : ''}
              </option>
            ))}
          </select>
          <select
            value={filterProgrammeId}
            onChange={(e) => setFilterProgrammeId(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Programmes ({programmes.length})</option>
            {programmes.map((p: any) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Navigation Sub-tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['systems', 'Systems & Programmes', Layers],
            ['sections', 'General Sections & Series', GitBranch],
            ['trades', `Technical Trades (${trades.length})`, Wrench],
            ['classes', `Classes & Levels (${classLevels.length})`, Award],
            ['subjects', `Subjects (${subjects.length})`, BookOpen],
            ['allocations', `Allocations & Years (${allocations.length})`, Copy],
          ] as const
        ).map(([k, label, Icon]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border ${
              tab === k
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {notice && (
        <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {isSelectedYearClosed && (
        <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-900 flex items-center gap-2">
          <Lock className="w-4 h-4 text-amber-700 shrink-0" />
          <span>
            Academic year <strong>{activeYearObj?.name}</strong> is closed and archived. Historical class coefficients, allocations, and transcripts are locked against edits.
          </span>
        </div>
      )}

      {loading && !hierarchy ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
          Loading academic structure engine...
        </div>
      ) : (
        <>
          {/* TAB 1: SYSTEMS & PROGRAMMES */}
          {tab === 'systems' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-6">
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <h2 className="text-sm font-bold text-slate-900">Configured Education Systems</h2>
                  <div className="grid sm:grid-cols-2 gap-3">
                    {systems.map((s: any) => (
                      <div key={s.id} className="border border-slate-200 rounded-lg p-3.5 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-900">{s.name}</span>
                          <span className="text-[11px] font-mono text-slate-500">{s.code} · {String(s.language).toUpperCase()}</span>
                        </div>
                        <p className="text-[11px] text-slate-600">{s.description}</p>
                        <div className="text-[11px] text-slate-500 tabular-nums pt-1">
                          Report Lang: <strong>{String(s.report_language).toUpperCase()}</strong> · Pass Threshold: <strong>{s.promotion_pass_average}%</strong>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200">
                    <h2 className="text-sm font-bold text-slate-900">Academic Programmes (General &amp; Technical)</h2>
                  </div>
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-2.5 px-3">Code</th>
                        <th className="py-2.5 px-3">Programme Name</th>
                        <th className="py-2.5 px-3">Lang</th>
                        <th className="py-2.5 px-3">Report Format</th>
                        <th className="py-2.5 px-3 text-right">Pass Avg</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {programmes.map((p: any) => (
                        <tr key={p.id}>
                          <td className="py-2.5 px-3 font-mono font-semibold text-slate-800">{p.code}</td>
                          <td className="py-2.5 px-3 font-semibold text-slate-900">{p.name}</td>
                          <td className="py-2.5 px-3 uppercase text-slate-600">{p.language}</td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">{p.report_format}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums">{p.promotion_pass_average}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-5">
                <form onSubmit={handleCreateProgramme} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">Add Academic Programme</h3>
                  <select
                    value={progForm.educationSystemId}
                    onChange={(e) => setProgForm({ ...progForm, educationSystemId: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  >
                    {systems.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                  <select
                    value={progForm.educationTypeId}
                    onChange={(e) => setProgForm({ ...progForm, educationTypeId: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  >
                    {educationTypes.map((et: any) => <option key={et.id} value={et.id}>{et.name} ({et.code})</option>)}
                  </select>
                  <div className="grid grid-cols-3 gap-2">
                    <input required placeholder="Code *" value={progForm.code} onChange={(e) => setProgForm({ ...progForm, code: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono" />
                    <input required placeholder="Programme Name *" value={progForm.name} onChange={(e) => setProgForm({ ...progForm, name: e.target.value })} className="col-span-2 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select value={progForm.language} onChange={(e) => setProgForm({ ...progForm, language: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg">
                      <option value="en">English</option>
                      <option value="fr">Français</option>
                    </select>
                    <input type="number" placeholder="Pass %" value={progForm.promotionPassAverage} onChange={(e) => setProgForm({ ...progForm, promotionPassAverage: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
                  </div>
                  <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg">Create Programme</button>
                </form>

                <form onSubmit={handleCreateSystem} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">Add Custom Education System</h3>
                  <div className="grid grid-cols-3 gap-2">
                    <input required placeholder="Code *" value={sysForm.code} onChange={(e) => setSysForm({ ...sysForm, code: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono" />
                    <input required placeholder="System Name *" value={sysForm.name} onChange={(e) => setSysForm({ ...sysForm, name: e.target.value })} className="col-span-2 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select value={sysForm.language} onChange={(e) => setSysForm({ ...sysForm, language: e.target.value, reportLanguage: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg">
                      <option value="en">English (EN)</option>
                      <option value="fr">French (FR)</option>
                    </select>
                    <input type="number" placeholder="Pass %" value={sysForm.promotionPassAverage} onChange={(e) => setSysForm({ ...sysForm, promotionPassAverage: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
                  </div>
                  <button type="submit" className="w-full py-2 border border-slate-300 text-slate-800 hover:bg-slate-50 text-xs font-semibold rounded-lg">Save Education System</button>
                </form>
              </div>
            </div>
          )}

          {/* TAB 2: GENERAL SECTIONS & SERIES */}
          {tab === 'sections' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <h2 className="text-sm font-bold text-slate-900">
                  General Sections, Series &amp; Specializations ({filteredSections.length})
                </h2>
                <div className="space-y-3">
                  {filteredSections.map((sec: any) => {
                    const kids = subsections.filter((sub: any) => sub.section_id === sec.id);
                    const prog = programmes.find((p: any) => p.id === sec.programme_id);
                    return (
                      <div key={sec.id} className="border border-slate-200 rounded-lg p-4 space-y-2">
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="text-sm font-bold text-slate-900">
                              {sec.name} <span className="font-mono text-xs text-slate-500">({sec.code})</span>
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Programme: {prog?.name || sec.programme_id} {sec.description ? `· ${sec.description}` : ''}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleToggleSectionActive(sec)}
                            className="px-2.5 py-1 text-[11px] font-semibold border border-slate-200 rounded hover:bg-slate-50"
                          >
                            {sec.is_active ? 'Archive' : 'Restore'}
                          </button>
                        </div>
                        {kids.length > 0 && (
                          <div className="pt-2 border-t border-slate-100 grid sm:grid-cols-2 gap-2">
                            {kids.map((k: any) => (
                              <div key={k.id} className="bg-slate-50 border border-slate-200 rounded px-3 py-2 text-xs">
                                <span className="font-semibold text-slate-800">{k.name}</span>{' '}
                                <span className="font-mono text-[10px] text-slate-500">({k.code})</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-5">
                <form onSubmit={handleCreateSection} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">Add Section / Série</h3>
                  <select value={secForm.programmeId} onChange={(e) => setSecForm({ ...secForm, programmeId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
                    {programmes.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                  <div className="grid grid-cols-3 gap-2">
                    <input placeholder="Code" value={secForm.code} onChange={(e) => setSecForm({ ...secForm, code: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono" />
                    <input required placeholder="Section Name *" value={secForm.name} onChange={(e) => setSecForm({ ...secForm, name: e.target.value })} className="col-span-2 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" />
                  </div>
                  <input placeholder="Description" value={secForm.description} onChange={(e) => setSecForm({ ...secForm, description: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
                  <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg">Create Section / Série</button>
                </form>

                <form onSubmit={handleCreateSubsection} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">Add Subsection / Track</h3>
                  <select value={subSecForm.sectionId} onChange={(e) => setSubSecForm({ ...subSecForm, sectionId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
                    {sections.map((s: any) => <option key={s.id} value={s.id}>{s.name} ({s.code})</option>)}
                  </select>
                  <div className="grid grid-cols-3 gap-2">
                    <input placeholder="Code" value={subSecForm.code} onChange={(e) => setSubSecForm({ ...subSecForm, code: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono" />
                    <input required placeholder="Subsection Name *" value={subSecForm.name} onChange={(e) => setSubSecForm({ ...subSecForm, name: e.target.value })} className="col-span-2 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" />
                  </div>
                  <button type="submit" className="w-full py-2 border border-slate-300 text-slate-800 hover:bg-slate-50 text-xs font-semibold rounded-lg">Create Subsection</button>
                </form>
              </div>
            </div>
          )}

          {/* TAB 3: TECHNICAL TRADES */}
          {tab === 'trades' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900">Technical &amp; Vocational Trades ({filteredTrades.length})</h2>
                  <span className="text-[11px] text-slate-500">BC · MM · HE · EPS · BT · C · P &amp; Francophone</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-2.5 px-3">Code</th>
                        <th className="py-2.5 px-3">Trade Name</th>
                        <th className="py-2.5 px-3">Lang</th>
                        <th className="py-2.5 px-3">Assessment Weights</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredTrades.map((t: any) => {
                        const w = t.assessmentWeights || {};
                        return (
                          <tr key={t.id}>
                            <td className="py-2.5 px-3 font-mono font-bold text-slate-900">{t.code}</td>
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-slate-900">{t.name}</div>
                              {t.facilities_required && (
                                <div className="text-[11px] text-slate-500">Facilities: {t.facilities_required}</div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 uppercase text-slate-600">{t.language}</td>
                            <td className="py-2.5 px-3 font-mono text-[11px] tabular-nums text-slate-700">
                              Th {w.theory || 0}% · Pr {w.practical || 0}% · Ws {w.workshop || 0}% · CA {w.ca || 0}%
                            </td>
                            <td className="py-2.5 px-3 capitalize">{t.status}</td>
                            <td className="py-2.5 px-3 text-right">
                              <button
                                type="button"
                                onClick={() => handleToggleTradeStatus(t)}
                                className="px-2 py-1 border border-slate-200 rounded text-[11px] font-semibold hover:bg-slate-50"
                              >
                                {t.status === 'active' ? 'Archive' : 'Restore'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <form onSubmit={handleCreateTrade} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 h-fit">
                <h3 className="text-sm font-bold text-slate-900">Create Custom Technical Trade</h3>
                <select value={tradeForm.programmeId} onChange={(e) => setTradeForm({ ...tradeForm, programmeId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
                  {programmes.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <div className="grid grid-cols-3 gap-2">
                  <input required placeholder="Code *" value={tradeForm.code} onChange={(e) => setTradeForm({ ...tradeForm, code: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono" />
                  <input required placeholder="Trade Name *" value={tradeForm.name} onChange={(e) => setTradeForm({ ...tradeForm, name: e.target.value })} className="col-span-2 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" />
                </div>
                <select value={tradeForm.language} onChange={(e) => setTradeForm({ ...tradeForm, language: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
                  <option value="en">Anglophone Technical (EN)</option>
                  <option value="fr">Francophone Technique (FR)</option>
                </select>
                <input placeholder="Workshop / Facilities required" value={tradeForm.facilitiesRequired} onChange={(e) => setTradeForm({ ...tradeForm, facilitiesRequired: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
                <input placeholder="Equipment required" value={tradeForm.equipmentRequired} onChange={(e) => setTradeForm({ ...tradeForm, equipmentRequired: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
                <div>
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 mb-1">
                    <span>Assessment Weights (Must = 100%)</span>
                    <span className={Math.abs(tradeWeightSum - 100) < 0.01 ? 'text-emerald-700' : 'text-rose-700'}>
                      Sum: {tradeWeightSum}%
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    <div>
                      <span className="text-[10px] text-slate-500">Theory</span>
                      <input type="number" value={tradeForm.theory} onChange={(e) => setTradeForm({ ...tradeForm, theory: e.target.value })} className="w-full px-2 py-1 text-xs border border-slate-300 rounded tabular-nums" />
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500">Practical</span>
                      <input type="number" value={tradeForm.practical} onChange={(e) => setTradeForm({ ...tradeForm, practical: e.target.value })} className="w-full px-2 py-1 text-xs border border-slate-300 rounded tabular-nums" />
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500">Workshop</span>
                      <input type="number" value={tradeForm.workshop} onChange={(e) => setTradeForm({ ...tradeForm, workshop: e.target.value })} className="w-full px-2 py-1 text-xs border border-slate-300 rounded tabular-nums" />
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500">CA</span>
                      <input type="number" value={tradeForm.ca} onChange={(e) => setTradeForm({ ...tradeForm, ca: e.target.value })} className="w-full px-2 py-1 text-xs border border-slate-300 rounded tabular-nums" />
                    </div>
                  </div>
                </div>
                <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg">
                  Save Technical Trade
                </button>
              </form>
            </div>
          )}

          {/* TAB 4: CLASSES & LEVELS */}
          {tab === 'classes' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-6">
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200">
                    <h2 className="text-sm font-bold text-slate-900">Academic Class Levels ({filteredLevels.length})</h2>
                  </div>
                  <div className="max-h-80 overflow-y-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="py-2 px-3">Code</th>
                          <th className="py-2 px-3">Level Name</th>
                          <th className="py-2 px-3">Programme</th>
                          <th className="py-2 px-3 text-right">Order</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredLevels.map((cl: any) => {
                          const pr = programmes.find((p: any) => p.id === cl.programme_id);
                          return (
                            <tr key={cl.id}>
                              <td className="py-2 px-3 font-mono font-semibold text-slate-800">{cl.code}</td>
                              <td className="py-2 px-3 font-semibold text-slate-900">{cl.name}</td>
                              <td className="py-2 px-3 text-slate-600">{pr?.name || 'General'}</td>
                              <td className="py-2 px-3 text-right tabular-nums text-slate-500">{cl.numeric_level}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200">
                    <h2 className="text-sm font-bold text-slate-900">Active Class Streams, Rooms &amp; Class Teachers ({classSections.length})</h2>
                  </div>
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-2 px-3">Class Name</th>
                        <th className="py-2 px-3">Stream</th>
                        <th className="py-2 px-3">Room</th>
                        <th className="py-2 px-3">Class Teacher</th>
                        <th className="py-2 px-3 text-right">Capacity</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {classSections.map((cs: any) => (
                        <tr key={cs.id}>
                          <td className="py-2 px-3 font-semibold text-slate-900">{cs.name}</td>
                          <td className="py-2 px-3 text-slate-600">{cs.stream_name}</td>
                          <td className="py-2 px-3 text-slate-600">{cs.room_number || '—'}</td>
                          <td className="py-2 px-3 text-slate-700">{cs.class_teacher_name || 'Unassigned'}</td>
                          <td className="py-2 px-3 text-right tabular-nums">{cs.capacity}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-5">
                <form onSubmit={handleCreateLevel} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">Create Class Level</h3>
                  <select value={lvlForm.programmeId} onChange={(e) => setLvlForm({ ...lvlForm, programmeId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
                    {programmes.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                  <div className="grid grid-cols-3 gap-2">
                    <input required placeholder="Code *" value={lvlForm.code} onChange={(e) => setLvlForm({ ...lvlForm, code: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono" />
                    <input required placeholder="Name (e.g. Form 1) *" value={lvlForm.name} onChange={(e) => setLvlForm({ ...lvlForm, name: e.target.value })} className="col-span-2 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" />
                  </div>
                  <input type="number" placeholder="Sequence Order (1-15)" value={lvlForm.numericLevel} onChange={(e) => setLvlForm({ ...lvlForm, numericLevel: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
                  <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg">Create Class Level</button>
                </form>

                <form onSubmit={handleCreateClassSection} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">Create Class Stream / Room</h3>
                  <select value={csForm.classLevelId} onChange={(e) => setCsForm({ ...csForm, classLevelId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
                    {classLevels.map((cl: any) => <option key={cl.id} value={cl.id}>{cl.name} ({cl.code})</option>)}
                  </select>
                  <input required placeholder="Stream Class Name (e.g. Form 1 North) *" value={csForm.name} onChange={(e) => setCsForm({ ...csForm, name: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
                  <div className="grid grid-cols-2 gap-2">
                    <input placeholder="Room (e.g. B-101)" value={csForm.roomNumber} onChange={(e) => setCsForm({ ...csForm, roomNumber: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" />
                    <input type="number" placeholder="Capacity" value={csForm.capacity} onChange={(e) => setCsForm({ ...csForm, capacity: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
                  </div>
                  <select value={csForm.classTeacherId} onChange={(e) => setCsForm({ ...csForm, classTeacherId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
                    <option value="">Assign Class Teacher (Optional)</option>
                    {staffList.map((s: any) => <option key={s.id} value={s.id}>{s.fullName}</option>)}
                  </select>
                  <button type="submit" className="w-full py-2 border border-slate-300 text-slate-800 hover:bg-slate-50 text-xs font-semibold rounded-lg">Add Class Stream</button>
                </form>
              </div>
            </div>
          )}

          {/* TAB 5: SUBJECTS & CROSS-SYSTEM EQUIVALENCIES */}
          {tab === 'subjects' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-6">
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-slate-900">Bilingual Subject Registry ({filteredSubjects.length})</h2>
                    <select value={filterSystemId} onChange={(e) => setFilterSystemId(e.target.value)} className="px-2.5 py-1 text-xs border border-slate-300 rounded-lg">
                      <option value="">All Systems (EN &amp; FR)</option>
                      {systems.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                  <div className="max-h-96 overflow-y-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="py-2 px-3">Optional Code</th>
                          <th className="py-2 px-3">Subject Name</th>
                          <th className="py-2 px-3">Lang / Type</th>
                          <th className="py-2 px-3">Hours / Duration</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredSubjects.map((sub: any) => (
                          <tr key={sub.id}>
                            <td className="py-2 px-3 font-mono text-slate-600">{sub.code || <span className="text-slate-400 italic">None</span>}</td>
                            <td className="py-2 px-3 font-semibold text-slate-900">{sub.name}</td>
                            <td className="py-2 px-3 uppercase text-slate-600">{sub.language} · {sub.theory_practical_type}</td>
                            <td className="py-2 px-3 tabular-nums text-slate-500">
                              {sub.weekly_hours ? `${sub.weekly_hours}h/wk` : '—'}
                              {sub.total_hours ? ` · ${sub.total_hours}h` : ''}
                              {sub.course_duration ? ` · ${sub.course_duration}` : ''}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <Link2 className="w-4 h-4 text-slate-600" />
                    Cross-System Equivalency Links ({equivalencies.length})
                  </h3>
                  <div className="divide-y divide-slate-100 text-xs">
                    {equivalencies.map((eq: any) => (
                      <div key={eq.id} className="py-2 flex items-center justify-between">
                        <div>
                          <strong>{eq.subject_name}</strong> ({eq.subject_language}) ↔ <strong>{eq.equivalent_subject_name}</strong> ({eq.equivalent_language})
                        </div>
                        <span className="text-slate-500">{eq.mapping_notes}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-5">
                <form onSubmit={handleCreateSubject} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">Create Subject</h3>
                  <p className="text-[11px] text-slate-500">Subject code, weekly hours, total hours, and duration are optional.</p>
                  <input required placeholder="Subject Name *" value={subForm.name} onChange={(e) => setSubForm({ ...subForm, name: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
                  <div className="grid grid-cols-2 gap-2">
                    <input placeholder="Code (Optional)" value={subForm.code} onChange={(e) => setSubForm({ ...subForm, code: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono" />
                    <select value={subForm.language} onChange={(e) => setSubForm({ ...subForm, language: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg">
                      <option value="en">English</option>
                      <option value="fr">Français</option>
                    </select>
                  </div>
                  <select value={subForm.educationSystemId} onChange={(e) => setSubForm({ ...subForm, educationSystemId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
                    <option value="">Any System</option>
                    {systems.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <select value={subForm.theoryPracticalType} onChange={(e) => setSubForm({ ...subForm, theoryPracticalType: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg">
                      <option value="theory">Theory</option>
                      <option value="practical">Practical</option>
                      <option value="mixed">Theory + Practical</option>
                      <option value="workshop">Workshop</option>
                    </select>
                    <input type="number" step="0.5" placeholder="Default Coeff" value={subForm.defaultCoefficient} onChange={(e) => setSubForm({ ...subForm, defaultCoefficient: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <input type="number" step="0.5" placeholder="Hrs/Wk (Opt)" value={subForm.weeklyHours} onChange={(e) => setSubForm({ ...subForm, weeklyHours: e.target.value })} className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
                    <input type="number" placeholder="Total Hrs (Opt)" value={subForm.totalHours} onChange={(e) => setSubForm({ ...subForm, totalHours: e.target.value })} className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
                    <input placeholder="Duration (Opt)" value={subForm.courseDuration} onChange={(e) => setSubForm({ ...subForm, courseDuration: e.target.value })} className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg" />
                  </div>
                  <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg">Save Subject</button>
                </form>

                <form onSubmit={handleCreateEquivalency} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">Map Cross-System Equivalency</h3>
                  <select required value={eqForm.subjectId} onChange={(e) => setEqForm({ ...eqForm, subjectId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
                    <option value="">Select Subject A...</option>
                    {subjects.map((s: any) => <option key={s.id} value={s.id}>{s.name} ({s.language})</option>)}
                  </select>
                  <select required value={eqForm.equivalentSubjectId} onChange={(e) => setEqForm({ ...eqForm, equivalentSubjectId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
                    <option value="">Select Equivalent Subject B...</option>
                    {subjects.map((s: any) => <option key={s.id} value={s.id}>{s.name} ({s.language})</option>)}
                  </select>
                  <input placeholder="Notes (e.g. GCE / Probatoire parity)" value={eqForm.mappingNotes} onChange={(e) => setEqForm({ ...eqForm, mappingNotes: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
                  <button type="submit" className="w-full py-2 border border-slate-300 text-slate-800 hover:bg-slate-50 text-xs font-semibold rounded-lg">Link Equivalency</button>
                </form>
              </div>
            </div>
          )}

          {/* TAB 6: CLASS-SPECIFIC SUBJECT ALLOCATIONS, COEFFICIENTS & ACADEMIC YEAR CLOSURE */}
          {tab === 'allocations' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-slate-900">
                      Class-Specific Subject Allocations &amp; Coefficients ({filteredAllocations.length})
                    </h2>
                    <select value={filterClassLevelId} onChange={(e) => setFilterClassLevelId(e.target.value)} className="px-2.5 py-1 text-xs border border-slate-300 rounded-lg">
                      <option value="">All Classes</option>
                      {classLevels.map((cl: any) => <option key={cl.id} value={cl.id}>{cl.name}</option>)}
                    </select>
                  </div>
                  <div className="overflow-x-auto max-h-[440px] overflow-y-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="py-2 px-3">Class / Trade</th>
                          <th className="py-2 px-3">Subject</th>
                          <th className="py-2 px-3 text-right">Coeff</th>
                          <th className="py-2 px-3">Assessment Method &amp; Weights</th>
                          <th className="py-2 px-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredAllocations.map((a: any) => (
                          <tr key={a.id}>
                            <td className="py-2 px-3">
                              <div className="font-semibold text-slate-900">{a.class_level_name}</div>
                              <div className="text-[11px] text-slate-500">
                                {a.trade_code ? `Trade ${a.trade_code}` : a.section_name || 'General'}
                              </div>
                            </td>
                            <td className="py-2 px-3 font-semibold text-slate-900">
                              {a.subject_name} {a.subject_code ? <span className="font-mono text-slate-400">({a.subject_code})</span> : ''}
                            </td>
                            <td className="py-2 px-3 text-right font-bold tabular-nums">{a.coefficient}</td>
                            <td className="py-2 px-3 text-[11px] font-mono text-slate-600">
                              {a.assessment_method === 'ca_exam'
                                ? `CA ${a.ca_weight}% + Exam ${a.exam_weight}%`
                                : `Th ${a.theory_weight}% · Pr ${a.practical_weight}% · Ws ${a.workshop_weight}%`}
                            </td>
                            <td className="py-2 px-3 text-right">
                              {!isSelectedYearClosed && a.status === 'active' ? (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await apiClient.delete(`/academic-engine/allocations/${a.id}`);
                                    await load();
                                  }}
                                  className="px-2 py-1 text-[11px] border border-slate-200 rounded hover:bg-slate-50"
                                >
                                  Archive
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-400">{a.status}</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <form onSubmit={handleCreateAllocation} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 h-fit">
                  <h3 className="text-sm font-bold text-slate-900">Allocate Subject to Class</h3>
                  <select value={allocForm.programmeId} onChange={(e) => setAllocForm({ ...allocForm, programmeId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
                    {programmes.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                  <select value={allocForm.classLevelId} onChange={(e) => setAllocForm({ ...allocForm, classLevelId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
                    {classLevels.map((cl: any) => <option key={cl.id} value={cl.id}>{cl.name} ({cl.code})</option>)}
                  </select>
                  <select value={allocForm.tradeId} onChange={(e) => setAllocForm({ ...allocForm, tradeId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
                    <option value="">No Technical Trade (General)</option>
                    {trades.map((t: any) => <option key={t.id} value={t.id}>{t.code} — {t.name}</option>)}
                  </select>
                  <select value={allocForm.subjectId} onChange={(e) => setAllocForm({ ...allocForm, subjectId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
                    {subjects.map((s: any) => <option key={s.id} value={s.id}>{s.name} ({s.language})</option>)}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] font-semibold text-slate-600">Class Coefficient *</label>
                      <input type="number" step="0.5" min="0.5" required value={allocForm.coefficient} onChange={(e) => setAllocForm({ ...allocForm, coefficient: e.target.value })} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold text-slate-600">Assessment Method</label>
                      <select value={allocForm.assessmentMethod} onChange={(e) => setAllocForm({ ...allocForm, assessmentMethod: e.target.value })} className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg">
                        <option value="ca_exam">CA + Exam (100%)</option>
                        <option value="technical_weighted">Theory / Practical / Workshop</option>
                      </select>
                    </div>
                  </div>
                  {allocForm.assessmentMethod === 'ca_exam' ? (
                    <div className="grid grid-cols-2 gap-2">
                      <input type="number" placeholder="CA %" value={allocForm.caWeight} onChange={(e) => setAllocForm({ ...allocForm, caWeight: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
                      <input type="number" placeholder="Exam %" value={allocForm.examWeight} onChange={(e) => setAllocForm({ ...allocForm, examWeight: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-1.5">
                      <input type="number" placeholder="Theory %" value={allocForm.theoryWeight} onChange={(e) => setAllocForm({ ...allocForm, theoryWeight: e.target.value })} className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
                      <input type="number" placeholder="Pract %" value={allocForm.practicalWeight} onChange={(e) => setAllocForm({ ...allocForm, practicalWeight: e.target.value })} className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
                      <input type="number" placeholder="Worksh %" value={allocForm.workshopWeight} onChange={(e) => setAllocForm({ ...allocForm, workshopWeight: e.target.value })} className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={isSelectedYearClosed}
                    className="w-full py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5 inline mr-1" />
                    Save Class Allocation
                  </button>
                </form>
              </div>

              {/* Historical Year Integrity & Structure Copy Panel */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Archive className="w-4 h-4 text-slate-600" />
                    Historical Academic Year Preservation
                  </h3>
                  <div className="divide-y divide-slate-100 text-xs">
                    {years.map((y: any) => (
                      <div key={y.id} className="py-2.5 flex items-center justify-between">
                        <div>
                          <span className="font-bold text-slate-900">{y.name}</span>{' '}
                          <span className="text-slate-500">({y.start_date} → {y.end_date})</span>
                        </div>
                        {y.is_closed ? (
                          <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                            Closed &amp; Frozen
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleCloseYear(y.id)}
                            className="px-2.5 py-1 border border-slate-300 rounded text-[11px] font-semibold hover:bg-slate-50"
                          >
                            Close &amp; Archive Year
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  <form onSubmit={handleCreateYear} className="pt-3 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <input
                      required
                      placeholder="Year (e.g. 2026-2027)"
                      value={yearForm.name}
                      onChange={(e) => setYearForm({ ...yearForm, name: e.target.value })}
                      className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                    <input
                      required
                      type="date"
                      value={yearForm.startDate}
                      onChange={(e) => setYearForm({ ...yearForm, startDate: e.target.value })}
                      className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                    <input
                      required
                      type="date"
                      value={yearForm.endDate}
                      onChange={(e) => setYearForm({ ...yearForm, endDate: e.target.value })}
                      className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                    <button type="submit" className="px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg">
                      Add Academic Year
                    </button>
                  </form>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Copy className="w-4 h-4 text-slate-600" />
                    Copy Structure to Next Academic Year
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Duplicates class subject allocations into an open year without altering historical years.
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <select value={copySourceId} onChange={(e) => setCopySourceId(e.target.value)} className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
                      {years.map((y: any) => <option key={y.id} value={y.id}>From: {y.name}</option>)}
                    </select>
                    <select value={copyTargetId} onChange={(e) => setCopyTargetId(e.target.value)} className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
                      {years.map((y: any) => <option key={y.id} value={y.id}>To: {y.name}</option>)}
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={handlePreviewCopy} className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold hover:bg-slate-50">
                      Preview Copy
                    </button>
                    {copyPreview && (
                      <button type="button" onClick={handleConfirmCopy} className="px-3 py-1.5 bg-slate-900 text-white rounded-lg text-xs font-semibold">
                        Confirm Copy ({copyPreview.allocationsToCopy} allocations)
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
