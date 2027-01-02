import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Printer,
  Save,
  Sparkles,
} from 'lucide-react';
import { apiClient } from '../../services/api/apiClient.ts';
import { downloadApiBlob, fetchApiBlob, printHtmlInHiddenIframe } from '../../utils/documentExport.ts';

type MinesecSubsystem =
  | 'anglophone_general'
  | 'francophone_general'
  | 'anglophone_technical'
  | 'francophone_technical';

type MinesecTermScope = 'full_year' | 'term_1' | 'term_2' | 'term_3';

interface SubsystemInfo {
  id: MinesecSubsystem;
  labelEn: string;
  labelFr: string;
  defaultLanguage: 'en' | 'fr';
  classes: string[];
}

interface CalendarSummary {
  academicYear: string;
  subsystemLabel: string;
  term1Range: string;
  term2Range: string;
  term3Range: string;
  totalWeeks: number;
  teachingWeeks: number;
  evaluationWeeks: number;
  holidayWeeks: number;
}

interface ProgressionRow {
  sequenceIndex: number;
  weekNumber: number;
  term: 1 | 2 | 3;
  termLabel: string;
  sequence: 1 | 2 | 3 | 4 | 5 | 6;
  sequenceLabel: string;
  startDate: string;
  endDate: string;
  weekType: 'teaching' | 'evaluation' | 'holiday' | 'official_exam' | 'orientation';
  weekLabel: string;
  module: string;
  topic: string;
  objectives: string;
  activities: string;
  resources: string;
  hoursAllocated: number;
  assessment: string;
  status: string;
  observations: string;
}

interface ProgressionSheet {
  title: string;
  academicYear: string;
  subsystem: MinesecSubsystem;
  subsystemLabel: string;
  language: 'en' | 'fr';
  termScope: MinesecTermScope;
  classLevel: string;
  subjectName: string;
  department: string;
  teacherName: string;
  schoolName: string;
  schoolMotto?: string;
  weeklyPeriods: number;
  periodMinutes: number;
  term1Range: string;
  term2Range: string;
  term3Range: string;
  generalObjective: string;
  rows: ProgressionRow[];
  generatedAt: string;
  model: string;
}

interface MinesecProgressionPanelProps {
  defaultClassName?: string;
  defaultSubjectName?: string;
}

const DEFAULT_SUBSYSTEMS: SubsystemInfo[] = [
  {
    id: 'anglophone_general',
    labelEn: 'Anglophone General Secondary (MINESEC)',
    labelFr: 'Enseignement Secondaire Général Anglophone (MINESEC)',
    defaultLanguage: 'en',
    classes: ['Form 1', 'Form 2', 'Form 3', 'Form 4', 'Form 5 (GCE O/L)', 'Lower Sixth', 'Upper Sixth (GCE A/L)'],
  },
  {
    id: 'francophone_general',
    labelEn: 'Francophone General Secondary (MINESEC)',
    labelFr: 'Enseignement Secondaire Général Francophone (MINESEC)',
    defaultLanguage: 'fr',
    classes: ['6ème', '5ème', '4ème', '3ème (BEPC)', '2nde', '1ère (Probatoire)', 'Terminale (Baccalauréat)'],
  },
  {
    id: 'anglophone_technical',
    labelEn: 'Anglophone Technical & Vocational (MINESEC)',
    labelFr: 'Enseignement Technique Anglophone (MINESEC)',
    defaultLanguage: 'en',
    classes: ['Form 1 Tech', 'Form 2 Tech', 'Form 3 Tech', 'Form 4 Tech (CAP/ITV)', 'Form 5 Tech (GCE O/L Tech)', 'Lower Sixth Tech', 'Upper Sixth Tech (GCE A/L Tech)'],
  },
  {
    id: 'francophone_technical',
    labelEn: 'Francophone Technical & Vocational (MINESEC)',
    labelFr: 'Enseignement Technique Francophone (MINESEC)',
    defaultLanguage: 'fr',
    classes: ['1ère Année (CAP)', '2ème Année (CAP)', '3ème Année (CAP)', '4ème Année (CAP)', '2nde Technique', '1ère Technique (Probatoire)', 'Terminale Technique (BT/Bac Tech)'],
  },
];

const EXPORT_BUTTONS: Array<{
  format: 'pdf_landscape' | 'pdf_portrait' | 'pdf_checklist' | 'docx' | 'docx_portrait' | 'csv' | 'html';
  label: string;
  short: string;
  style: string;
}> = [
  { format: 'pdf_landscape', label: 'PDF Register (Landscape)', short: 'PDF Landscape', style: 'bg-indigo-700 hover:bg-indigo-800 text-white' },
  { format: 'pdf_portrait', label: 'PDF Standard (Portrait)', short: 'PDF Portrait', style: 'bg-slate-800 hover:bg-slate-900 text-white' },
  { format: 'pdf_checklist', label: 'PDF Tracking Checklist', short: 'PDF Checklist', style: 'bg-blue-700 hover:bg-blue-800 text-white' },
  { format: 'docx', label: 'Word Editable (Landscape)', short: 'Word Landscape', style: 'bg-sky-700 hover:bg-sky-800 text-white' },
  { format: 'docx_portrait', label: 'Word Editable (Portrait)', short: 'Word Portrait', style: 'bg-sky-600 hover:bg-sky-700 text-white' },
  { format: 'csv', label: 'Excel Spreadsheet (.csv)', short: 'Excel CSV', style: 'bg-emerald-700 hover:bg-emerald-800 text-white' },
  { format: 'html', label: 'Standalone Web / Print (.html)', short: 'HTML', style: 'border border-slate-300 bg-white hover:bg-slate-50 text-slate-800' },
];

export const MinesecProgressionPanel: React.FC<MinesecProgressionPanelProps> = ({
  defaultClassName = '',
  defaultSubjectName = '',
}) => {
  const [subsystems, setSubsystems] = useState<SubsystemInfo[]>(DEFAULT_SUBSYSTEMS);
  const [subsystem, setSubsystem] = useState<MinesecSubsystem>('anglophone_general');
  const [language, setLanguage] = useState<'en' | 'fr'>('en');
  const [academicYear, setAcademicYear] = useState('2026/2027');
  const [term1StartDate, setTerm1StartDate] = useState('');
  const [termScope, setTermScope] = useState<MinesecTermScope>('full_year');
  const [classLevel, setClassLevel] = useState(defaultClassName || 'Form 5 (GCE O/L)');
  const [subjectName, setSubjectName] = useState(defaultSubjectName || '');
  const [department, setDepartment] = useState('');
  const [weeklyPeriods, setWeeklyPeriods] = useState(4);
  const [periodMinutes, setPeriodMinutes] = useState(50);
  const [syllabusFocus, setSyllabusFocus] = useState('');
  const [extraNotes, setExtraNotes] = useState('');

  const [calendarPreview, setCalendarPreview] = useState<CalendarSummary | null>(null);
  const [loadingCal, setLoadingCal] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [sheet, setSheet] = useState<ProgressionSheet | null>(null);

  const activeSub = useMemo(
    () => subsystems.find((s) => s.id === subsystem) || subsystems[0],
    [subsystems, subsystem]
  );

  useEffect(() => {
    let alive = true;
    const qs = new URLSearchParams({
      academicYear,
      language,
      termScope,
      ...(term1StartDate ? { term1StartDate } : {}),
    });
    setLoadingCal(true);
    apiClient
      .get(`/ai/minesec-calendar?${qs.toString()}`)
      .then((res: any) => {
        if (!alive) return;
        if (Array.isArray(res?.subsystems) && res.subsystems.length > 0) {
          setSubsystems(res.subsystems);
        }
        if (res?.calendar) {
          setCalendarPreview(res.calendar);
        }
      })
      .catch(() => {
        // Silent — form stays usable
      })
      .finally(() => {
        if (alive) setLoadingCal(false);
      });
    return () => {
      alive = false;
    };
  }, [academicYear, language, termScope, term1StartDate]);

  const handleSubsystemChange = (next: MinesecSubsystem) => {
    setSubsystem(next);
    const info = subsystems.find((s) => s.id === next);
    if (info) {
      setLanguage(info.defaultLanguage);
      if (!defaultClassName || !info.classes.includes(classLevel)) {
        setClassLevel(info.classes[0] || '');
      }
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!subjectName.trim() || !classLevel.trim()) {
      setErrorMsg('Please enter both the subject name and the class / form.');
      return;
    }

    setGenerating(true);
    try {
      const res = await apiClient.post('/ai/minesec-progression/generate', {
        academicYear,
        subsystem,
        language,
        termScope,
        term1StartDate: term1StartDate || undefined,
        classLevel: classLevel.trim(),
        subjectName: subjectName.trim(),
        department: department.trim(),
        weeklyPeriods,
        periodMinutes,
        syllabusFocus: syllabusFocus.trim(),
        extraNotes: extraNotes.trim(),
      });
      if (!res?.sheet) {
        throw new Error('The server did not return a progression sheet.');
      }
      setSheet(res.sheet);
      setSuccessMsg(
        `Generated MINESEC progression sheet with ${res.sheet.rows?.length || 0} scheduled weeks.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to generate MINESEC progression sheet right now.');
    } finally {
      setGenerating(false);
    }
  };

  const handleExport = async (
    format: 'pdf_landscape' | 'pdf_portrait' | 'pdf_checklist' | 'docx' | 'docx_portrait' | 'csv' | 'html'
  ) => {
    if (!sheet) return;
    setErrorMsg(null);
    setExportingFormat(format);
    try {
      const ext = format.startsWith('pdf') ? 'pdf' : format.startsWith('docx') ? 'docx' : format;
      await downloadApiBlob('/ai/minesec-progression/export', {
        method: 'POST',
        body: { sheet, format },
        fallbackFilename: `MINESEC-${sheet.subjectName}-${sheet.classLevel}-${format}.${ext}`,
      });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to export the progression sheet.');
    } finally {
      setExportingFormat(null);
    }
  };

  const handlePrint = async () => {
    if (!sheet) return;
    setErrorMsg(null);
    setPrinting(true);
    try {
      const { blob } = await fetchApiBlob('/ai/minesec-progression/export', {
        method: 'POST',
        body: { sheet, format: 'html' },
        fallbackFilename: 'progression.html',
      });
      const html = await blob.text();
      printHtmlInHiddenIframe(html);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to prepare the printable view.');
    } finally {
      setPrinting(false);
    }
  };

  const handleSaveToSchool = async () => {
    if (!sheet) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setSaving(true);
    try {
      const res = await apiClient.post('/ai/minesec-progression/save', { sheet });
      setSuccessMsg(
        `Saved "${res?.title || sheet.title}" as a draft in the school's Progression Sheets register.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to save progression sheet.');
    } finally {
      setSaving(false);
    }
  };

  const updateRowField = (idx: number, field: keyof ProgressionRow, value: string | number) => {
    setSheet((prev) => {
      if (!prev) return prev;
      const nextRows = prev.rows.map((r, i) => (i === idx ? { ...r, [field]: value } : r));
      return { ...prev, rows: nextRows };
    });
  };

  return (
    <div className="p-4 sm:p-5 space-y-5 bg-slate-50/40">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Calendar className="w-4.5 h-4.5 text-indigo-700" />
            <span>MINESEC Progression Sheet Generator (CBA / APC)</span>
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            Automatically aligned with Cameroon&apos;s official MINESEC 3-term, 6-sequence school calendar, breaks, and national observances.
          </p>
        </div>
        {calendarPreview && (
          <div className="text-[11px] bg-white border border-slate-200 rounded-xl px-3 py-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-700">
            <span className="font-semibold text-indigo-800">{calendarPreview.academicYear}</span>
            <span>Teaching: <strong>{calendarPreview.teachingWeeks}</strong> wks</span>
            <span>Eval: <strong>{calendarPreview.evaluationWeeks}</strong> wks</span>
            <span>Breaks: <strong>{calendarPreview.holidayWeeks}</strong> wks</span>
            {loadingCal && <Loader2 className="w-3 h-3 animate-spin text-slate-400" />}
          </div>
        )}
      </div>

      {/* Form */}
      <form onSubmit={handleGenerate} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="lg:col-span-2">
            <label className="block font-semibold text-slate-700 mb-1">MINESEC Subsystem</label>
            <select
              value={subsystem}
              onChange={(e) => handleSubsystemChange(e.target.value as MinesecSubsystem)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              {subsystems.map((s) => (
                <option key={s.id} value={s.id}>
                  {language === 'fr' ? s.labelFr : s.labelEn}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Class / Form</label>
            <input
              list="minesec-class-list"
              value={classLevel}
              onChange={(e) => setClassLevel(e.target.value)}
              placeholder="e.g. Form 5 (GCE O/L)"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              required
            />
            <datalist id="minesec-class-list">
              {(activeSub?.classes || []).map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Language</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as 'en' | 'fr')}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="en">English (Anglophone Format)</option>
              <option value="fr">Français (Format Francophone)</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Subject *</label>
            <input
              type="text"
              value={subjectName}
              onChange={(e) => setSubjectName(e.target.value)}
              placeholder="e.g. Mathematics / Physique"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              required
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Department</label>
            <input
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="e.g. Sciences / Building Const."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Academic Year</label>
            <input
              type="text"
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              placeholder="2026/2027"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Scope</label>
            <select
              value={termScope}
              onChange={(e) => setTermScope(e.target.value as MinesecTermScope)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="full_year">Full Academic Year (Terms 1–3)</option>
              <option value="term_1">Term 1 (Sequences 1 &amp; 2)</option>
              <option value="term_2">Term 2 (Sequences 3 &amp; 4)</option>
              <option value="term_3">Term 3 (Sequences 5 &amp; 6)</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Periods / Week</label>
            <input
              type="number"
              min={1}
              max={20}
              value={weeklyPeriods}
              onChange={(e) => setWeeklyPeriods(Number(e.target.value || 4))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Minutes / Period</label>
            <input
              type="number"
              min={25}
              max={180}
              value={periodMinutes}
              onChange={(e) => setPeriodMinutes(Number(e.target.value || 50))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-700 mb-1">
              Optional Term 1 Opening Monday (leave blank for default first Monday of Sept)
            </label>
            <input
              type="date"
              value={term1StartDate}
              onChange={(e) => setTerm1StartDate(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-4">
            <label className="block font-semibold text-slate-700 mb-1">
              Optional Syllabus Modules / Focus Areas (or leave blank for standard MINESEC syllabus)
            </label>
            <textarea
              rows={2}
              value={syllabusFocus}
              onChange={(e) => setSyllabusFocus(e.target.value)}
              placeholder="e.g. Module 1: Algebra & Functions; Module 2: Trigonometry; Module 3: Matrices; Include practical labs..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg resize-none"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-4">
            <label className="block font-semibold text-slate-700 mb-1">Additional Teacher / HOD Notes</label>
            <input
              type="text"
              value={extraNotes}
              onChange={(e) => setExtraNotes(e.target.value)}
              placeholder="e.g. Prepare learners for Mock GCE / Probatoire practicals in Term 2..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        {calendarPreview && (
          <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 px-3.5 py-2.5 text-[11px] text-indigo-950 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div><span className="font-bold">Term 1:</span> {calendarPreview.term1Range}</div>
            <div><span className="font-bold">Term 2:</span> {calendarPreview.term2Range}</div>
            <div><span className="font-bold">Term 3:</span> {calendarPreview.term3Range}</div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <p className="text-[11px] text-slate-500">
            After generation you can edit any row directly before downloading PDF, Word, Excel CSV, HTML, or saving to the school register.
          </p>
          <button
            type="submit"
            disabled={generating}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
          >
            {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>{generating ? 'Generating MINESEC Progression...' : 'Generate MINESEC Progression Sheet'}</span>
          </button>
        </div>
      </form>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {sheet && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden space-y-0">
          {/* Export & Print Toolbar */}
          <div className="p-4 border-b border-slate-200 bg-slate-50 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-slate-900">{sheet.title}</h4>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  {sheet.subsystemLabel} · {sheet.academicYear} · {sheet.weeklyPeriods} × {sheet.periodMinutes} min/week · {sheet.rows.length} rows
                </p>
                {sheet.generalObjective && (
                  <p className="text-[11px] text-indigo-900 mt-1 max-w-4xl">
                    <strong>General Objective:</strong> {sheet.generalObjective}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={handleSaveToSchool}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>Save to School Register</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mr-1">
                Download / Print:
              </span>
              {EXPORT_BUTTONS.map((btn) => (
                <button
                  key={btn.format}
                  type="button"
                  disabled={exportingFormat !== null}
                  onClick={() => void handleExport(btn.format)}
                  title={btn.label}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-60 ${btn.style}`}
                >
                  {exportingFormat === btn.format ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : btn.format === 'csv' ? (
                    <FileSpreadsheet className="w-3 h-3" />
                  ) : btn.format.startsWith('docx') ? (
                    <FileText className="w-3 h-3" />
                  ) : (
                    <Download className="w-3 h-3" />
                  )}
                  <span>{btn.short}</span>
                </button>
              ))}
              <button
                type="button"
                disabled={printing}
                onClick={() => void handlePrint()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-60"
              >
                {printing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Printer className="w-3 h-3" />}
                <span>Print Now</span>
              </button>
            </div>
          </div>

          {/* Editable Weekly Table */}
          <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
            <table className="w-full text-[11px] text-left border-collapse min-w-[1040px]">
              <thead className="bg-slate-900 text-white sticky top-0 z-10">
                <tr>
                  <th className="py-2 px-2.5 w-20">Term / Seq</th>
                  <th className="py-2 px-2.5 w-24">Dates</th>
                  <th className="py-2 px-2.5 w-20">Week</th>
                  <th className="py-2 px-2.5 w-36">Module / Unit</th>
                  <th className="py-2 px-2.5 w-44">Topic / Lesson</th>
                  <th className="py-2 px-2.5 w-44">Objectives (CBA)</th>
                  <th className="py-2 px-2.5 w-40">Activities &amp; Resources</th>
                  <th className="py-2 px-2.5 w-14 text-center">Hrs</th>
                  <th className="py-2 px-2.5 w-36">Assessment / Obs.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {sheet.rows.map((row, idx) => {
                  const isHoliday = row.weekType === 'holiday';
                  const isEval = row.weekType === 'evaluation' || row.weekType === 'official_exam';
                  const rowBg = isHoliday
                    ? 'bg-amber-50/90'
                    : isEval
                      ? 'bg-blue-50/75'
                      : 'bg-white hover:bg-slate-50/60';
                  return (
                    <tr key={`${row.sequenceIndex}-${idx}`} className={rowBg}>
                      <td className="py-2 px-2.5 align-top">
                        <div className="font-bold text-slate-900">T{row.term} · S{row.sequence}</div>
                        <div className="text-[10px] text-slate-500">{row.termLabel}</div>
                      </td>
                      <td className="py-2 px-2.5 align-top font-mono text-[10px] text-slate-700 whitespace-nowrap">
                        <div>{row.startDate}</div>
                        <div className="text-slate-400">to {row.endDate}</div>
                      </td>
                      <td className="py-2 px-2.5 align-top">
                        <span
                          className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            isHoliday
                              ? 'bg-amber-200 text-amber-900'
                              : isEval
                                ? 'bg-blue-200 text-blue-900'
                                : 'bg-slate-100 text-slate-800'
                          }`}
                        >
                          {row.weekLabel}
                        </span>
                      </td>
                      <td className="py-1.5 px-2 align-top">
                        <textarea
                          rows={2}
                          value={row.module}
                          onChange={(e) => updateRowField(idx, 'module', e.target.value)}
                          className="w-full bg-transparent border border-transparent hover:border-slate-300 focus:border-indigo-400 focus:bg-white rounded p-1 resize-none"
                        />
                      </td>
                      <td className="py-1.5 px-2 align-top">
                        <textarea
                          rows={2}
                          value={row.topic}
                          onChange={(e) => updateRowField(idx, 'topic', e.target.value)}
                          className="w-full bg-transparent border border-transparent hover:border-slate-300 focus:border-indigo-400 focus:bg-white rounded p-1 resize-none font-medium text-slate-900"
                        />
                      </td>
                      <td className="py-1.5 px-2 align-top">
                        <textarea
                          rows={2}
                          value={row.objectives}
                          onChange={(e) => updateRowField(idx, 'objectives', e.target.value)}
                          className="w-full bg-transparent border border-transparent hover:border-slate-300 focus:border-indigo-400 focus:bg-white rounded p-1 resize-none"
                        />
                      </td>
                      <td className="py-1.5 px-2 align-top space-y-1">
                        <textarea
                          rows={2}
                          value={row.activities}
                          onChange={(e) => updateRowField(idx, 'activities', e.target.value)}
                          className="w-full bg-transparent border border-transparent hover:border-slate-300 focus:border-indigo-400 focus:bg-white rounded p-1 resize-none"
                          placeholder="Activities"
                        />
                        <input
                          type="text"
                          value={row.resources}
                          onChange={(e) => updateRowField(idx, 'resources', e.target.value)}
                          className="w-full text-[10px] text-slate-500 bg-transparent border border-transparent hover:border-slate-300 focus:border-indigo-400 focus:bg-white rounded px-1 py-0.5"
                          placeholder="Resources"
                        />
                      </td>
                      <td className="py-1.5 px-1.5 align-top text-center">
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          value={row.hoursAllocated}
                          onChange={(e) => updateRowField(idx, 'hoursAllocated', Number(e.target.value || 0))}
                          className="w-12 text-center bg-transparent border border-transparent hover:border-slate-300 focus:border-indigo-400 focus:bg-white rounded py-1 tabular-nums font-semibold"
                        />
                      </td>
                      <td className="py-1.5 px-2 align-top space-y-1">
                        <input
                          type="text"
                          value={row.assessment}
                          onChange={(e) => updateRowField(idx, 'assessment', e.target.value)}
                          className="w-full bg-transparent border border-transparent hover:border-slate-300 focus:border-indigo-400 focus:bg-white rounded px-1 py-0.5 font-medium"
                          placeholder="Assessment"
                        />
                        <input
                          type="text"
                          value={row.observations}
                          onChange={(e) => updateRowField(idx, 'observations', e.target.value)}
                          className="w-full text-[10px] text-slate-600 bg-transparent border border-transparent hover:border-slate-300 focus:border-indigo-400 focus:bg-white rounded px-1 py-0.5"
                          placeholder="Observations / Observances"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
