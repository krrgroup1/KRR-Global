import React, { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../../services/api/apiClient.ts';
import {
  AlertCircle,
  BookOpen,
  Building2,
  CheckCircle2,
  DollarSign,
  FolderTree,
  GraduationCap,
  KeyRound,
  Layers,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';

type AdminTab = 'levels' | 'schools' | 'classes' | 'curriculum' | 'policies' | 'scopes';

interface EducationLevel {
  id: string;
  code: string;
  name: string;
  nameFr: string;
  description: string;
  assessmentMode: 'qualitative' | 'continuous_and_exam' | 'secondary_minesec';
  defaultNamingConvention: string;
  ageRangeMin: number;
  ageRangeMax: number;
  admissionRequirements: string[];
  gradingPolicy: Record<string, any>;
  attendancePolicy: Record<string, any>;
  timetablePolicy: Record<string, any>;
  promotionPolicy: Record<string, any>;
  reportCardPolicy: Record<string, any>;
  languagePolicy: Record<string, any>;
  isActive: boolean;
  isSystem: boolean;
  sortOrder: number;
  updatedAt?: string;
}

interface SchoolLevelRow {
  id: string;
  schoolId: string;
  code: string;
  name: string;
  nameFr: string;
  assessmentMode: string;
  isEnabled: boolean;
  schoolEnabled: boolean;
  globalActive: boolean;
  namingConvention: string;
  reportLanguageMode: 'en' | 'fr' | 'bilingual';
  gradingConfig: Record<string, any>;
  promotionConfig: Record<string, any>;
  admissionRequirements: string[];
  attendanceConfig: Record<string, any>;
  timetableConfig: Record<string, any>;
  feePolicy: Record<string, any>;
  studentPortalEnabled: boolean;
  parentPortalEnabled: boolean;
}

interface SchoolAssignment {
  schoolId: string;
  schoolName: string;
  tenantCode: string;
  status: string;
  levels: SchoolLevelRow[];
}

const ROLE_OPTIONS = [
  'super_admin',
  'school_proprietor',
  'school_admin',
  'principal',
  'vice_principal',
  'head_teacher',
  'nursery_coordinator',
  'primary_coordinator',
  'nursery_teacher',
  'primary_teacher',
  'secondary_teacher',
  'class_teacher',
  'subject_teacher',
  'teacher',
  'hod',
  'exam_officer',
  'academic_coordinator',
  'bursar',
  'school_secretary',
  'student_welfare_officer',
  'school_nurse',
  'guardian',
  'student',
];

const DEFAULT_WEIGHTS = {
  exercise: 10,
  assignment: 10,
  ca: 20,
  test: 10,
  midterm: 15,
  term_exam: 35,
  final_exam: 0,
};

const LEVEL_BADGE_COLORS: Record<string, string> = {
  nursery: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  primary: 'bg-blue-50 text-blue-700 border-blue-200',
  secondary: 'bg-indigo-50 text-indigo-700 border-indigo-200',
};

export const EducationLevelsAdminCenter: React.FC = () => {
  const [tab, setTab] = useState<AdminTab>('levels');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmRestore, setConfirmRestore] = useState(false);

  const [levels, setLevels] = useState<EducationLevel[]>([]);
  const [schools, setSchools] = useState<SchoolAssignment[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [learningAreas, setLearningAreas] = useState<any[]>([]);
  const [scales, setScales] = useState<any[]>([]);
  const [fees, setFees] = useState<any[]>([]);
  const [scopes, setScopes] = useState<any[]>([]);

  // New / Edit level form
  const [newLevel, setNewLevel] = useState({
    code: '',
    name: '',
    nameFr: '',
    description: '',
    assessmentMode: 'continuous_and_exam' as EducationLevel['assessmentMode'],
    defaultNamingConvention: '',
    ageRangeMin: 3,
    ageRangeMax: 11,
    sortOrder: 4,
  });
  const [editingLevelCode, setEditingLevelCode] = useState<string | null>(null);
  const [editLevelDraft, setEditLevelDraft] = useState<Partial<EducationLevel>>({});

  // School assignment editor state
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>('');
  const [selectedSchoolLevelCode, setSelectedSchoolLevelCode] = useState<string>('primary');
  const [policyDraft, setPolicyDraft] = useState({
    namingConvention: '',
    reportLanguageMode: 'bilingual' as 'en' | 'fr' | 'bilingual',
    studentPortalEnabled: true,
    parentPortalEnabled: true,
    minAverageOutOf20: 10,
    minAttendancePct: 75,
    requireNumericAverage: true,
    requireTeacherAssessment: true,
    admissionReqsText: '',
    weights: { ...DEFAULT_WEIGHTS },
    bandsJson: '',
    attendanceStartTime: '07:30',
    lateAfterMinutes: 15,
    periodsPerDay: 8,
    periodDurationMinutes: 45,
  });

  // Class & stream creation
  const [classDraft, setClassDraft] = useState({
    educationLevelCode: 'nursery',
    name: '',
    code: '',
    numericLevel: 1,
    ageMin: 3,
    ageMax: 4,
    streamNames: 'A, B',
  });
  const [streamInputs, setStreamInputs] = useState<Record<string, string>>({});

  // Curriculum drafts
  const [subjectDraft, setSubjectDraft] = useState({
    educationLevelCode: 'primary',
    name: '',
    nameFr: '',
    code: '',
    subjectGroup: 'Core',
    defaultCoefficient: 1,
    passMarkPercentage: 50,
    language: 'bilingual',
  });
  const [areaDraft, setAreaDraft] = useState({
    code: '',
    name: '',
    nameFr: '',
    category: 'development',
    description: '',
    sortOrder: 13,
  });
  const [scaleDraft, setScaleDraft] = useState({
    code: '',
    label: '',
    labelFr: '',
    description: '',
    colorHex: '#2563eb',
    rankOrder: 3,
  });

  // Fee structure draft
  const [feeDraft, setFeeDraft] = useState({
    educationLevelCode: 'nursery',
    name: '',
    classLevelId: '',
    registrationFee: 0,
    tuitionAmount: 0,
    examFee: 0,
    developmentFee: 0,
    transportFee: 0,
    mealsFee: 0,
    materialsFee: 0,
    otherFees: 0,
    currency: 'XAF',
  });

  // Role scope draft
  const [scopeDraft, setScopeDraft] = useState({
    schoolId: '',
    roleCode: 'nursery_teacher',
    userId: '',
    educationLevelCode: 'nursery',
    allowedClassIdsText: '',
    allowedDepartmentIdsText: '',
    canViewMedical: false,
  });

  const showNotice = useCallback((type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
  }, []);

  const loadCoreData = useCallback(async () => {
    setLoading(true);
    try {
      const [lvlRes, schRes, clsRes, subRes, areaRes, sclRes, feeRes, scpRes] = await Promise.all([
        apiClient.get('/admin/education/levels'),
        apiClient.get('/admin/education/schools'),
        apiClient.get('/education/classes').catch(() => ({ classes: [] })),
        apiClient.get('/education/subjects').catch(() => ({ subjects: [] })),
        apiClient.get('/education/nursery/learning-areas').catch(() => ({ learningAreas: [] })),
        apiClient.get('/education/nursery/scales').catch(() => ({ scales: [] })),
        apiClient.get('/education/fees').catch(() => ({ feeStructures: [] })),
        apiClient.get('/admin/education/role-scopes').catch(() => ({ scopes: [] })),
      ]);

      const fetchedLevels = Array.isArray(lvlRes?.levels) ? lvlRes.levels : [];
      const fetchedSchools = Array.isArray(schRes?.schools) ? schRes.schools : [];
      setLevels(fetchedLevels);
      setSchools(fetchedSchools);
      setClasses(Array.isArray(clsRes?.classes) ? clsRes.classes : []);
      setSubjects(Array.isArray(subRes?.subjects) ? subRes.subjects : []);
      setLearningAreas(Array.isArray(areaRes?.learningAreas) ? areaRes.learningAreas : []);
      setScales(Array.isArray(sclRes?.scales) ? sclRes.scales : []);
      setFees(Array.isArray(feeRes?.feeStructures) ? feeRes.feeStructures : []);
      setScopes(Array.isArray(scpRes?.scopes) ? scpRes.scopes : []);

      if (!selectedSchoolId && fetchedSchools.length > 0) {
        setSelectedSchoolId(fetchedSchools[0].schoolId);
      }
      if (!scopeDraft.schoolId && fetchedSchools.length > 0) {
        setScopeDraft((prev) => ({ ...prev, schoolId: fetchedSchools[0].schoolId }));
      }
    } catch (err: any) {
      showNotice('err', err?.message || 'Unable to load education level configuration from the live database.');
    } finally {
      setLoading(false);
    }
  }, [selectedSchoolId, scopeDraft.schoolId, showNotice]);

  useEffect(() => {
    void loadCoreData();
  }, []);

  // Hydrate policy draft when school or level changes
  useEffect(() => {
    const school = schools.find((s) => s.schoolId === selectedSchoolId);
    const assigned = school?.levels?.find((l) => l.code === selectedSchoolLevelCode);
    const fallbackGlobal = levels.find((l) => l.code === selectedSchoolLevelCode);
    if (!assigned && !fallbackGlobal) return;

    const gc = assigned?.gradingConfig || fallbackGlobal?.gradingPolicy || {};
    const pc = assigned?.promotionConfig || fallbackGlobal?.promotionPolicy || {};
    const ac = assigned?.attendanceConfig || fallbackGlobal?.attendancePolicy || {};
    const tc = assigned?.timetableConfig || fallbackGlobal?.timetablePolicy || {};
    const reqs = assigned?.admissionRequirements?.length
      ? assigned.admissionRequirements
      : fallbackGlobal?.admissionRequirements || [];

    setPolicyDraft({
      namingConvention: assigned?.namingConvention || fallbackGlobal?.defaultNamingConvention || '',
      reportLanguageMode: assigned?.reportLanguageMode || 'bilingual',
      studentPortalEnabled: assigned ? assigned.studentPortalEnabled : true,
      parentPortalEnabled: assigned ? assigned.parentPortalEnabled : true,
      minAverageOutOf20: Number(pc.minAverageOutOf20 ?? 10),
      minAttendancePct: Number(pc.minAttendancePct ?? 75),
      requireNumericAverage: selectedSchoolLevelCode !== 'nursery' && pc.requireNumericAverage !== false,
      requireTeacherAssessment: pc.requireTeacherAssessment !== false,
      admissionReqsText: reqs.join('\n'),
      weights: {
        exercise: Number(gc.weights?.exercise ?? DEFAULT_WEIGHTS.exercise),
        assignment: Number(gc.weights?.assignment ?? DEFAULT_WEIGHTS.assignment),
        ca: Number(gc.weights?.ca ?? DEFAULT_WEIGHTS.ca),
        test: Number(gc.weights?.test ?? DEFAULT_WEIGHTS.test),
        midterm: Number(gc.weights?.midterm ?? DEFAULT_WEIGHTS.midterm),
        term_exam: Number(gc.weights?.term_exam ?? DEFAULT_WEIGHTS.term_exam),
        final_exam: Number(gc.weights?.final_exam ?? DEFAULT_WEIGHTS.final_exam),
      },
      bandsJson: JSON.stringify(gc.bands || [], null, 2),
      attendanceStartTime: String(ac.startTime || '07:30'),
      lateAfterMinutes: Number(ac.lateAfterMinutes ?? 15),
      periodsPerDay: Number(tc.periodsPerDay ?? 8),
      periodDurationMinutes: Number(tc.periodDurationMinutes ?? 45),
    });
  }, [selectedSchoolId, selectedSchoolLevelCode, schools, levels]);

  const handleCreateLevel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLevel.code.trim() || !newLevel.name.trim()) {
      showNotice('err', 'Education level code and name are required.');
      return;
    }
    setSaving(true);
    try {
      await apiClient.post('/admin/education/levels', newLevel);
      setNewLevel({
        code: '',
        name: '',
        nameFr: '',
        description: '',
        assessmentMode: 'continuous_and_exam',
        defaultNamingConvention: '',
        ageRangeMin: 3,
        ageRangeMax: 11,
        sortOrder: levels.length + 1,
      });
      showNotice('ok', 'Education level created and persisted.');
      await loadCoreData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to create education level.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleGlobalLevel = async (lvl: EducationLevel) => {
    setSaving(true);
    try {
      await apiClient.put(`/admin/education/levels/${lvl.code}`, { isActive: !lvl.isActive });
      showNotice('ok', `${lvl.name} ${lvl.isActive ? 'deactivated' : 'activated'} globally.`);
      await loadCoreData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to update level status.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEditedLevel = async () => {
    if (!editingLevelCode) return;
    setSaving(true);
    try {
      await apiClient.put(`/admin/education/levels/${editingLevelCode}`, editLevelDraft);
      setEditingLevelCode(null);
      setEditLevelDraft({});
      showNotice('ok', `Updated education level '${editingLevelCode}'.`);
      await loadCoreData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to save level changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreDefaults = async () => {
    setSaving(true);
    try {
      const res = await apiClient.post('/admin/education/restore-defaults', {});
      setConfirmRestore(false);
      showNotice('ok', res?.message || 'Approved defaults restored.');
      await loadCoreData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to restore approved defaults.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleSchoolLevel = async (schoolId: string, levelCode: string, nextEnabled: boolean) => {
    setSaving(true);
    try {
      await apiClient.put(`/admin/education/schools/${encodeURIComponent(schoolId)}/${encodeURIComponent(levelCode)}`, {
        isEnabled: nextEnabled,
      });
      showNotice('ok', `${levelCode.toUpperCase()} ${nextEnabled ? 'enabled' : 'disabled'} for school.`);
      await loadCoreData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to update school level assignment.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSchoolPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSchoolId || !selectedSchoolLevelCode) return;
    let parsedBands: any[] = [];
    if (policyDraft.bandsJson.trim()) {
      try {
        const val = JSON.parse(policyDraft.bandsJson);
        if (!Array.isArray(val)) throw new Error('Grading bands must be a JSON array.');
        parsedBands = val;
      } catch (err: any) {
        showNotice('err', `Invalid grading bands JSON: ${err?.message}`);
        return;
      }
    }

    setSaving(true);
    try {
      await apiClient.put(
        `/admin/education/schools/${encodeURIComponent(selectedSchoolId)}/${encodeURIComponent(selectedSchoolLevelCode)}`,
        {
          namingConvention: policyDraft.namingConvention,
          reportLanguageMode: policyDraft.reportLanguageMode,
          studentPortalEnabled: policyDraft.studentPortalEnabled,
          parentPortalEnabled: policyDraft.parentPortalEnabled,
          admissionRequirements: policyDraft.admissionReqsText
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
          gradingConfig: {
            weights: policyDraft.weights,
            ...(parsedBands.length ? { bands: parsedBands } : {}),
          },
          promotionConfig: {
            minAverageOutOf20: Number(policyDraft.minAverageOutOf20),
            minAttendancePct: Number(policyDraft.minAttendancePct),
            requireNumericAverage: policyDraft.requireNumericAverage,
            requireTeacherAssessment: policyDraft.requireTeacherAssessment,
          },
          attendanceConfig: {
            startTime: policyDraft.attendanceStartTime,
            lateAfterMinutes: Number(policyDraft.lateAfterMinutes),
          },
          timetableConfig: {
            periodsPerDay: Number(policyDraft.periodsPerDay),
            periodDurationMinutes: Number(policyDraft.periodDurationMinutes),
          },
        }
      );
      showNotice('ok', `Policies saved for ${selectedSchoolLevelCode.toUpperCase()} (${selectedSchoolId}).`);
      await loadCoreData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to save school policy configuration.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!classDraft.name.trim()) return showNotice('err', 'Class name is required.');
    setSaving(true);
    try {
      await apiClient.post('/education/classes', {
        ...classDraft,
        streamNames: classDraft.streamNames
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      setClassDraft((prev) => ({ ...prev, name: '', code: '' }));
      showNotice('ok', 'Class and streams created.');
      await loadCoreData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to create class.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddStream = async (classId: string) => {
    const streamName = (streamInputs[classId] || '').trim();
    if (!streamName) return;
    setSaving(true);
    try {
      await apiClient.post(`/education/classes/${encodeURIComponent(classId)}/streams`, { streamName });
      setStreamInputs((prev) => ({ ...prev, [classId]: '' }));
      showNotice('ok', `Stream '${streamName}' added.`);
      await loadCoreData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to add stream.');
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveClass = async (classId: string) => {
    setSaving(true);
    try {
      await apiClient.patch(`/education/classes/${encodeURIComponent(classId)}`, { isArchived: true, status: 'archived' });
      showNotice('ok', 'Class archived without deleting historical records.');
      await loadCoreData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to archive class.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjectDraft.name.trim()) return showNotice('err', 'Subject name is required.');
    setSaving(true);
    try {
      await apiClient.post('/education/subjects', subjectDraft);
      setSubjectDraft((prev) => ({ ...prev, name: '', nameFr: '', code: '' }));
      showNotice('ok', 'Subject saved.');
      await loadCoreData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to create subject.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveLearningArea = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!areaDraft.name.trim()) return showNotice('err', 'Learning area name is required.');
    setSaving(true);
    try {
      await apiClient.post('/education/nursery/learning-areas', areaDraft);
      setAreaDraft({ code: '', name: '', nameFr: '', category: 'development', description: '', sortOrder: learningAreas.length + 1 });
      showNotice('ok', 'Nursery learning area saved.');
      await loadCoreData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to save learning area.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLearningArea = async (id: string) => {
    setSaving(true);
    try {
      await apiClient.delete(`/education/nursery/learning-areas/${encodeURIComponent(id)}`);
      showNotice('ok', 'Custom learning area deactivated.');
      await loadCoreData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to remove learning area.');
    }
  };

  const handleSaveScale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scaleDraft.label.trim()) return showNotice('err', 'Scale label is required.');
    setSaving(true);
    try {
      await apiClient.post('/education/nursery/scales', scaleDraft);
      setScaleDraft({ code: '', label: '', labelFr: '', description: '', colorHex: '#2563eb', rankOrder: 3 });
      showNotice('ok', 'Nursery qualitative indicator saved.');
      await loadCoreData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to save assessment indicator.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateFee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feeDraft.name.trim() || !feeDraft.classLevelId) {
      return showNotice('err', 'Fee schedule name and class level are required.');
    }
    setSaving(true);
    try {
      await apiClient.post('/education/fees', feeDraft);
      setFeeDraft((prev) => ({ ...prev, name: '', tuitionAmount: 0, mealsFee: 0, materialsFee: 0 }));
      showNotice('ok', 'Multi-level fee structure published.');
      await loadCoreData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to create fee structure.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateScope = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scopeDraft.schoolId || !scopeDraft.roleCode || !scopeDraft.educationLevelCode) {
      return showNotice('err', 'School, role, and education level are required.');
    }
    setSaving(true);
    try {
      await apiClient.post('/admin/education/role-scopes', {
        schoolId: scopeDraft.schoolId,
        roleCode: scopeDraft.roleCode,
        userId: scopeDraft.userId.trim(),
        educationLevelCode: scopeDraft.educationLevelCode,
        allowedClassIds: scopeDraft.allowedClassIdsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        allowedDepartmentIds: scopeDraft.allowedDepartmentIdsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        canViewMedical: scopeDraft.canViewMedical,
      });
      setScopeDraft((prev) => ({ ...prev, userId: '', allowedClassIdsText: '', allowedDepartmentIdsText: '' }));
      showNotice('ok', 'Education level role scope saved.');
      await loadCoreData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to create role scope.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteScope = async (id: string) => {
    setSaving(true);
    try {
      await apiClient.delete(`/admin/education/role-scopes/${encodeURIComponent(id)}`);
      showNotice('ok', 'Role scope removed.');
      await loadCoreData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to delete role scope.');
    } finally {
      setSaving(false);
    }
  };

  const tabs: Array<{ id: AdminTab; label: string; icon: any }> = [
    { id: 'levels', label: 'Education Levels Registry', icon: Layers },
    { id: 'schools', label: 'School Assignments', icon: Building2 },
    { id: 'classes', label: 'Classes & Streams', icon: FolderTree },
    { id: 'curriculum', label: 'Subjects & Learning Areas', icon: BookOpen },
    { id: 'policies', label: 'Policies & Fees', icon: SlidersHorizontal },
    { id: 'scopes', label: 'Role & Level Scopes', icon: KeyRound },
  ];

  const classesForFeeLevel = classes.filter((c) => c.education_level_code === feeDraft.educationLevelCode);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Education Levels &amp; Academic Configuration</h1>
            <p className="text-xs text-slate-600 mt-0.5">
              Configure Nursery, Primary, and Secondary modules, per-school assignments, bilingual learning areas, weighted grading, promotion policies, fees, and medical privacy scopes.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setConfirmRestore(true)}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restore Approved Defaults
          </button>
          <button
            type="button"
            onClick={() => void loadCoreData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {confirmRestore && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-amber-950">
            <strong>Confirm Restore:</strong> This safely re-seeds missing global education levels, 12 bilingual Nursery learning areas, 5 qualitative scales, and role templates without overwriting existing school data.
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmRestore(false)}
              className="px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-xs font-semibold text-amber-900"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleRestoreDefaults()}
              disabled={saving}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-xs font-semibold text-white"
            >
              Confirm Restore Defaults
            </button>
          </div>
        </div>
      )}

      {notice && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs flex items-start justify-between gap-3 ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {notice.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            <span>{notice.text}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="text-xs font-semibold underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-1.5 flex flex-wrap gap-1 shadow-sm">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: EDUCATION LEVELS REGISTRY */}
      {tab === 'levels' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {levels.length === 0 && !loading && (
              <div className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
                No education levels returned from the database yet. Ensure PostgreSQL is connected and click Restore Approved Defaults.
              </div>
            )}
            {levels.map((lvl) => {
              const isEditing = editingLevelCode === lvl.code;
              const badgeCls = LEVEL_BADGE_COLORS[lvl.code] || 'bg-slate-100 text-slate-700 border-slate-200';
              return (
                <div key={lvl.id} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className={`inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${badgeCls}`}>
                        {lvl.code}
                      </span>
                      <h3 className="text-sm font-bold text-slate-900 mt-1.5">{lvl.name}</h3>
                      <p className="text-[11px] text-slate-500">{lvl.nameFr || '—'}</p>
                    </div>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleToggleGlobalLevel(lvl)}
                      className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border ${
                        lvl.isActive
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : 'bg-slate-100 border-slate-300 text-slate-600'
                      }`}
                    >
                      {lvl.isActive ? 'Active' : 'Inactive'}
                    </button>
                  </div>

                  {!isEditing ? (
                    <>
                      <p className="text-xs text-slate-600 leading-relaxed">{lvl.description || 'No description configured.'}</p>
                      <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-50 border border-slate-100 rounded-lg p-2.5">
                        <div>
                          <span className="text-slate-500 block">Assessment Mode</span>
                          <span className="font-semibold text-slate-800">{lvl.assessmentMode.replace(/_/g, ' ')}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Age Range</span>
                          <span className="font-semibold text-slate-800">
                            {lvl.ageRangeMin}–{lvl.ageRangeMax} yrs
                          </span>
                        </div>
                        <div className="col-span-2">
                          <span className="text-slate-500 block">Naming Convention</span>
                          <span className="font-semibold text-slate-800">{lvl.defaultNamingConvention || 'Default'}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingLevelCode(lvl.code);
                          setEditLevelDraft({
                            name: lvl.name,
                            nameFr: lvl.nameFr,
                            description: lvl.description,
                            defaultNamingConvention: lvl.defaultNamingConvention,
                            ageRangeMin: lvl.ageRangeMin,
                            ageRangeMax: lvl.ageRangeMax,
                            sortOrder: lvl.sortOrder,
                            assessmentMode: lvl.assessmentMode,
                          });
                        }}
                        className="mt-auto text-xs font-semibold text-blue-600 hover:text-blue-700 text-left"
                      >
                        Edit Metadata &amp; Defaults
                      </button>
                    </>
                  ) : (
                    <div className="space-y-2 text-xs">
                      <input
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                        placeholder="English Name"
                        value={editLevelDraft.name || ''}
                        onChange={(e) => setEditLevelDraft((p) => ({ ...p, name: e.target.value }))}
                      />
                      <input
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                        placeholder="French Name"
                        value={editLevelDraft.nameFr || ''}
                        onChange={(e) => setEditLevelDraft((p) => ({ ...p, nameFr: e.target.value }))}
                      />
                      <input
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                        placeholder="Naming Convention (e.g. Class 1-6)"
                        value={editLevelDraft.defaultNamingConvention || ''}
                        onChange={(e) => setEditLevelDraft((p) => ({ ...p, defaultNamingConvention: e.target.value }))}
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="number"
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                          value={editLevelDraft.ageRangeMin ?? 3}
                          onChange={(e) => setEditLevelDraft((p) => ({ ...p, ageRangeMin: Number(e.target.value) }))}
                        />
                        <input
                          type="number"
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                          value={editLevelDraft.ageRangeMax ?? 18}
                          onChange={(e) => setEditLevelDraft((p) => ({ ...p, ageRangeMax: Number(e.target.value) }))}
                        />
                      </div>
                      <select
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        value={editLevelDraft.assessmentMode || 'continuous_and_exam'}
                        onChange={(e) => setEditLevelDraft((p) => ({ ...p, assessmentMode: e.target.value as any }))}
                      >
                        <option value="qualitative">Qualitative Developmental Indicators</option>
                        <option value="continuous_and_exam">Continuous Assessment + Exams</option>
                        <option value="secondary_minesec">Secondary MINESEC Engine</option>
                      </select>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => void handleSaveEditedLevel()}
                          disabled={saving}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-600 text-white rounded-lg font-semibold"
                        >
                          <Save className="w-3.5 h-3.5" /> Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingLevelCode(null)}
                          className="px-3 py-1.5 border border-slate-300 rounded-lg font-semibold text-slate-600"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <form onSubmit={handleCreateLevel} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Plus className="w-4 h-4 text-blue-600" /> Register Additional Education Level
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Level Code</label>
                <input
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  placeholder="e.g. vocational"
                  value={newLevel.code}
                  onChange={(e) => setNewLevel((p) => ({ ...p, code: e.target.value }))}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Name (English)</label>
                <input
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  placeholder="e.g. Vocational & Technical"
                  value={newLevel.name}
                  onChange={(e) => setNewLevel((p) => ({ ...p, name: e.target.value }))}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Name (French)</label>
                <input
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  placeholder="e.g. Formation Professionnelle"
                  value={newLevel.nameFr}
                  onChange={(e) => setNewLevel((p) => ({ ...p, nameFr: e.target.value }))}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Assessment Mode</label>
                <select
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  value={newLevel.assessmentMode}
                  onChange={(e) => setNewLevel((p) => ({ ...p, assessmentMode: e.target.value as any }))}
                >
                  <option value="qualitative">Qualitative (No Numeric Marks)</option>
                  <option value="continuous_and_exam">Continuous Assessment + Exams</option>
                  <option value="secondary_minesec">Secondary MINESEC</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Naming Convention</label>
                <input
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  placeholder="e.g. Year 1 – Year 3"
                  value={newLevel.defaultNamingConvention}
                  onChange={(e) => setNewLevel((p) => ({ ...p, defaultNamingConvention: e.target.value }))}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Age Min</label>
                  <input
                    type="number"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    value={newLevel.ageRangeMin}
                    onChange={(e) => setNewLevel((p) => ({ ...p, ageRangeMin: Number(e.target.value) }))}
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Age Max</label>
                  <input
                    type="number"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    value={newLevel.ageRangeMax}
                    onChange={(e) => setNewLevel((p) => ({ ...p, ageRangeMax: Number(e.target.value) }))}
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white disabled:opacity-60"
              >
                <Plus className="w-3.5 h-3.5" /> Create Education Level
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 2: SCHOOL ASSIGNMENTS */}
      {tab === 'schools' && (
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Per-School Education Level Matrix</h2>
              <p className="text-xs text-slate-500">Enable any combination: Nursery only, Primary only, Secondary only, or all three.</p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 uppercase text-[10px] tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">School / Tenant</th>
                  {levels.map((lvl) => (
                    <th key={lvl.code} className="px-4 py-3 text-center">
                      {lvl.name}
                    </th>
                  ))}
                  <th className="px-4 py-3 text-right">Configure Policies</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {schools.length === 0 && (
                  <tr>
                    <td colSpan={levels.length + 2} className="px-4 py-8 text-center text-slate-500">
                      No school tenants loaded from the database.
                    </td>
                  </tr>
                )}
                {schools.map((sch) => (
                  <tr key={sch.schoolId} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-900">{sch.schoolName}</p>
                      <p className="text-[11px] font-mono text-slate-500">{sch.tenantCode || sch.schoolId}</p>
                    </td>
                    {levels.map((lvl) => {
                      const assigned = sch.levels.find((l) => l.code === lvl.code);
                      const isOn = Boolean(assigned?.schoolEnabled);
                      return (
                        <td key={lvl.code} className="px-4 py-3 text-center">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleToggleSchoolLevel(sch.schoolId, lvl.code, !isOn)}
                            className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                              isOn
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                                : 'bg-white border-slate-300 text-slate-500 hover:bg-slate-100'
                            }`}
                          >
                            {isOn ? 'Enabled' : 'Disabled'}
                          </button>
                        </td>
                      );
                    })}
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSchoolId(sch.schoolId);
                          setTab('policies');
                        }}
                        className="text-xs font-semibold text-blue-600 hover:underline"
                      >
                        Edit Policies
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: CLASSES & STREAMS */}
      {tab === 'classes' && (
        <div className="space-y-6">
          <form onSubmit={handleCreateClass} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
            <h2 className="text-sm font-bold text-slate-900">Create Class &amp; Streams</h2>
            <div className="grid grid-cols-1 md:grid-cols-6 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Level</label>
                <select
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                  value={classDraft.educationLevelCode}
                  onChange={(e) => setClassDraft((p) => ({ ...p, educationLevelCode: e.target.value }))}
                >
                  {levels.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Class Name</label>
                <input
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  placeholder="e.g. Nursery 1, Class 4, Primary 3"
                  value={classDraft.name}
                  onChange={(e) => setClassDraft((p) => ({ ...p, name: e.target.value }))}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Code</label>
                <input
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  placeholder="NUR-1"
                  value={classDraft.code}
                  onChange={(e) => setClassDraft((p) => ({ ...p, code: e.target.value }))}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Order</label>
                <input
                  type="number"
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  value={classDraft.numericLevel}
                  onChange={(e) => setClassDraft((p) => ({ ...p, numericLevel: Number(e.target.value) }))}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Streams (CSV)</label>
                <input
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  placeholder="A, B"
                  value={classDraft.streamNames}
                  onChange={(e) => setClassDraft((p) => ({ ...p, streamNames: e.target.value }))}
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white"
              >
                <Plus className="w-3.5 h-3.5" /> Add Class
              </button>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 uppercase text-[10px] tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Level</th>
                    <th className="px-4 py-3">Class</th>
                    <th className="px-4 py-3">Streams</th>
                    <th className="px-4 py-3">Add Stream</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {classes.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                        No classes loaded for the active school.
                      </td>
                    </tr>
                  )}
                  {classes.map((cls) => (
                    <tr key={cls.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <span className={`inline-block text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${LEVEL_BADGE_COLORS[cls.education_level_code] || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
                          {cls.education_level_code || 'secondary'}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {cls.name} <span className="text-[11px] font-mono text-slate-400">({cls.code})</span>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {(cls.streams || []).map((s: any) => s.stream_name || s.name).join(', ') || 'None'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <input
                            className="w-24 px-2 py-1 border border-slate-300 rounded text-xs"
                            placeholder="e.g. C"
                            value={streamInputs[cls.id] || ''}
                            onChange={(e) => setStreamInputs((p) => ({ ...p, [cls.id]: e.target.value }))}
                          />
                          <button
                            type="button"
                            onClick={() => void handleAddStream(cls.id)}
                            className="px-2 py-1 bg-slate-800 text-white rounded text-[11px] font-semibold"
                          >
                            Add
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => void handleArchiveClass(cls.id)}
                          className="text-xs font-semibold text-rose-600 hover:underline"
                        >
                          Archive
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: SUBJECTS, NURSERY LEARNING AREAS & SCALES */}
      {tab === 'curriculum' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {/* Nursery Learning Areas */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Nursery Learning Areas (Qualitative)</h2>
                <p className="text-xs text-slate-500">12 bilingual default areas plus custom school areas. Never forces numeric marks.</p>
              </div>
              <form onSubmit={handleSaveLearningArea} className="grid grid-cols-2 gap-2 text-xs">
                <input
                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  placeholder="Name (EN)"
                  value={areaDraft.name}
                  onChange={(e) => setAreaDraft((p) => ({ ...p, name: e.target.value }))}
                />
                <input
                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  placeholder="Name (FR)"
                  value={areaDraft.nameFr}
                  onChange={(e) => setAreaDraft((p) => ({ ...p, nameFr: e.target.value }))}
                />
                <input
                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  placeholder="Code (auto if blank)"
                  value={areaDraft.code}
                  onChange={(e) => setAreaDraft((p) => ({ ...p, code: e.target.value }))}
                />
                <button type="submit" disabled={saving} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold">
                  Save Learning Area
                </button>
              </form>
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {learningAreas.map((a) => (
                  <div key={a.id} className="px-3 py-2 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">{a.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {a.name_fr} · <span className="font-mono">{a.code}</span>
                      </p>
                    </div>
                    {a.school_id !== 'global' ? (
                      <button
                        type="button"
                        onClick={() => void handleDeleteLearningArea(a.id)}
                        className="text-rose-600 hover:text-rose-700"
                        title="Deactivate custom area"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <span className="text-[10px] font-semibold text-slate-400 uppercase">Default</span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Nursery Assessment Scales */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Nursery Qualitative Indicators</h2>
                <p className="text-xs text-slate-500">Editable labels used on nursery observation sheets &amp; report cards.</p>
              </div>
              <form onSubmit={handleSaveScale} className="grid grid-cols-2 gap-2 text-xs">
                <input
                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  placeholder="Label (EN)"
                  value={scaleDraft.label}
                  onChange={(e) => setScaleDraft((p) => ({ ...p, label: e.target.value }))}
                />
                <input
                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  placeholder="Label (FR)"
                  value={scaleDraft.labelFr}
                  onChange={(e) => setScaleDraft((p) => ({ ...p, labelFr: e.target.value }))}
                />
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    className="w-20 px-2.5 py-1.5 border border-slate-300 rounded-lg"
                    placeholder="Rank"
                    value={scaleDraft.rankOrder}
                    onChange={(e) => setScaleDraft((p) => ({ ...p, rankOrder: Number(e.target.value) }))}
                  />
                  <input
                    className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                    value={scaleDraft.colorHex}
                    onChange={(e) => setScaleDraft((p) => ({ ...p, colorHex: e.target.value }))}
                  />
                </div>
                <button type="submit" disabled={saving} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold">
                  Save Indicator
                </button>
              </form>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {scales.map((s) => (
                  <div key={s.id} className="px-3 py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">{s.label}</p>
                      <p className="text-[11px] text-slate-500">{s.label_fr}</p>
                    </div>
                    <span className="text-[11px] font-mono text-slate-500">Rank {s.rank_order}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Primary & Secondary Subjects */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
            <h2 className="text-sm font-bold text-slate-900">Primary &amp; Secondary Subjects Catalog</h2>
            <form onSubmit={handleCreateSubject} className="grid grid-cols-1 md:grid-cols-6 gap-2 text-xs">
              <select
                className="px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                value={subjectDraft.educationLevelCode}
                onChange={(e) => setSubjectDraft((p) => ({ ...p, educationLevelCode: e.target.value }))}
              >
                <option value="primary">Primary</option>
                <option value="secondary">Secondary</option>
              </select>
              <input
                className="px-2.5 py-2 border border-slate-300 rounded-lg"
                placeholder="Subject Name (EN)"
                value={subjectDraft.name}
                onChange={(e) => setSubjectDraft((p) => ({ ...p, name: e.target.value }))}
              />
              <input
                className="px-2.5 py-2 border border-slate-300 rounded-lg"
                placeholder="Nom (FR)"
                value={subjectDraft.nameFr}
                onChange={(e) => setSubjectDraft((p) => ({ ...p, nameFr: e.target.value }))}
              />
              <input
                className="px-2.5 py-2 border border-slate-300 rounded-lg"
                placeholder="Group (Core/Optional)"
                value={subjectDraft.subjectGroup}
                onChange={(e) => setSubjectDraft((p) => ({ ...p, subjectGroup: e.target.value }))}
              />
              <input
                type="number"
                className="px-2.5 py-2 border border-slate-300 rounded-lg"
                placeholder="Coeff"
                value={subjectDraft.defaultCoefficient}
                onChange={(e) => setSubjectDraft((p) => ({ ...p, defaultCoefficient: Number(e.target.value) }))}
              />
              <button type="submit" disabled={saving} className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold">
                Add Subject
              </button>
            </form>
            <div className="max-h-80 overflow-y-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2">Level</th>
                    <th className="px-3 py-2">Subject (EN)</th>
                    <th className="px-3 py-2">Nom (FR)</th>
                    <th className="px-3 py-2">Group</th>
                    <th className="px-3 py-2 text-right">Coeff</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {subjects.map((sub) => (
                    <tr key={sub.id}>
                      <td className="px-3 py-2 uppercase font-bold text-[10px] text-slate-600">{sub.education_level_code || 'secondary'}</td>
                      <td className="px-3 py-2 font-semibold text-slate-900">{sub.name}</td>
                      <td className="px-3 py-2 text-slate-600">{sub.name_fr || '—'}</td>
                      <td className="px-3 py-2 text-slate-500">{sub.subject_group || sub.category || 'Core'}</td>
                      <td className="px-3 py-2 text-right font-mono">{sub.default_coefficient ?? 1}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: POLICIES & MULTI-LEVEL FEES */}
      {tab === 'policies' && (
        <div className="space-y-6">
          <form onSubmit={handleSaveSchoolPolicy} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Per-School Grading, Promotion &amp; Attendance Policies</h2>
                <p className="text-xs text-slate-500">Select a school and education level to customize report language, weights, thresholds, and portal visibility.</p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <select
                  className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  value={selectedSchoolId}
                  onChange={(e) => setSelectedSchoolId(e.target.value)}
                >
                  {schools.map((s) => (
                    <option key={s.schoolId} value={s.schoolId}>
                      {s.schoolName}
                    </option>
                  ))}
                </select>
                <select
                  className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  value={selectedSchoolLevelCode}
                  onChange={(e) => setSelectedSchoolLevelCode(e.target.value)}
                >
                  {levels.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Naming Convention</label>
                <input
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  placeholder="e.g. Class 1-6 / Primary 1-6"
                  value={policyDraft.namingConvention}
                  onChange={(e) => setPolicyDraft((p) => ({ ...p, namingConvention: e.target.value }))}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Report Language Mode</label>
                <select
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  value={policyDraft.reportLanguageMode}
                  onChange={(e) => setPolicyDraft((p) => ({ ...p, reportLanguageMode: e.target.value as any }))}
                >
                  <option value="bilingual">Bilingual (EN &amp; FR)</option>
                  <option value="en">English Only</option>
                  <option value="fr">French Only</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Promotion Min Avg (/20)</label>
                <input
                  type="number"
                  step="0.5"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  value={policyDraft.minAverageOutOf20}
                  onChange={(e) => setPolicyDraft((p) => ({ ...p, minAverageOutOf20: Number(e.target.value) }))}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Min Attendance (%)</label>
                <input
                  type="number"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  value={policyDraft.minAttendancePct}
                  onChange={(e) => setPolicyDraft((p) => ({ ...p, minAttendancePct: Number(e.target.value) }))}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Attendance Start Time</label>
                <input
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  value={policyDraft.attendanceStartTime}
                  onChange={(e) => setPolicyDraft((p) => ({ ...p, attendanceStartTime: e.target.value }))}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Late After (mins)</label>
                <input
                  type="number"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  value={policyDraft.lateAfterMinutes}
                  onChange={(e) => setPolicyDraft((p) => ({ ...p, lateAfterMinutes: Number(e.target.value) }))}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Periods / Day</label>
                <input
                  type="number"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  value={policyDraft.periodsPerDay}
                  onChange={(e) => setPolicyDraft((p) => ({ ...p, periodsPerDay: Number(e.target.value) }))}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Period Duration (mins)</label>
                <input
                  type="number"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  value={policyDraft.periodDurationMinutes}
                  onChange={(e) => setPolicyDraft((p) => ({ ...p, periodDurationMinutes: Number(e.target.value) }))}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-5 text-xs">
              <label className="inline-flex items-center gap-2 font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={policyDraft.parentPortalEnabled}
                  onChange={(e) => setPolicyDraft((p) => ({ ...p, parentPortalEnabled: e.target.checked }))}
                />
                Enable Parent Portal Access
              </label>
              <label className="inline-flex items-center gap-2 font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={policyDraft.studentPortalEnabled}
                  onChange={(e) => setPolicyDraft((p) => ({ ...p, studentPortalEnabled: e.target.checked }))}
                />
                Enable Student Portal Access
              </label>
              <label className="inline-flex items-center gap-2 font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={policyDraft.requireNumericAverage}
                  onChange={(e) => setPolicyDraft((p) => ({ ...p, requireNumericAverage: e.target.checked }))}
                />
                Require Numeric Average for Promotion (Keep unchecked for Nursery)
              </label>
            </div>

            {selectedSchoolLevelCode !== 'nursery' && (
              <div className="space-y-2 border-t border-slate-100 pt-4">
                <h3 className="text-xs font-bold text-slate-800">Primary Assessment Weights (%)</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2 text-xs">
                  {Object.entries(policyDraft.weights).map(([k, v]) => (
                    <div key={k}>
                      <label className="block text-[10px] uppercase font-bold text-slate-500 mb-1">{k.replace(/_/g, ' ')}</label>
                      <input
                        type="number"
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                        value={v}
                        onChange={(e) =>
                          setPolicyDraft((p) => ({
                            ...p,
                            weights: { ...p.weights, [k]: Number(e.target.value) },
                          }))
                        }
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Admission Requirements (one per line)</label>
                <textarea
                  rows={4}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  value={policyDraft.admissionReqsText}
                  onChange={(e) => setPolicyDraft((p) => ({ ...p, admissionReqsText: e.target.value }))}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Grading Bands JSON (optional)</label>
                <textarea
                  rows={4}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-[11px]"
                  value={policyDraft.bandsJson}
                  onChange={(e) => setPolicyDraft((p) => ({ ...p, bandsJson: e.target.value }))}
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white"
              >
                <Save className="w-3.5 h-3.5" /> Save School Level Policy
              </button>
            </div>
          </form>

          {/* Multi-level Fee Structures */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-emerald-600" /> Multi-Level Fee Structures (incl. Meals &amp; Materials)
            </h2>
            <form onSubmit={handleCreateFee} className="grid grid-cols-2 md:grid-cols-5 gap-2.5 text-xs">
              <select
                className="px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                value={feeDraft.educationLevelCode}
                onChange={(e) => setFeeDraft((p) => ({ ...p, educationLevelCode: e.target.value, classLevelId: '' }))}
              >
                <option value="nursery">Nursery</option>
                <option value="primary">Primary</option>
                <option value="secondary">Secondary</option>
              </select>
              <select
                className="px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                value={feeDraft.classLevelId}
                onChange={(e) => setFeeDraft((p) => ({ ...p, classLevelId: e.target.value }))}
              >
                <option value="">Select Class...</option>
                {classesForFeeLevel.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <input
                className="px-2.5 py-2 border border-slate-300 rounded-lg md:col-span-2"
                placeholder="Fee Schedule Name (e.g. Nursery 1 Annual Fees)"
                value={feeDraft.name}
                onChange={(e) => setFeeDraft((p) => ({ ...p, name: e.target.value }))}
              />
              <input
                type="number"
                className="px-2.5 py-2 border border-slate-300 rounded-lg"
                placeholder="Tuition (XAF)"
                value={feeDraft.tuitionAmount}
                onChange={(e) => setFeeDraft((p) => ({ ...p, tuitionAmount: Number(e.target.value) }))}
              />
              <input
                type="number"
                className="px-2.5 py-2 border border-slate-300 rounded-lg"
                placeholder="Admission / Reg."
                value={feeDraft.registrationFee}
                onChange={(e) => setFeeDraft((p) => ({ ...p, registrationFee: Number(e.target.value) }))}
              />
              <input
                type="number"
                className="px-2.5 py-2 border border-slate-300 rounded-lg"
                placeholder="Meals Fee"
                value={feeDraft.mealsFee}
                onChange={(e) => setFeeDraft((p) => ({ ...p, mealsFee: Number(e.target.value) }))}
              />
              <input
                type="number"
                className="px-2.5 py-2 border border-slate-300 rounded-lg"
                placeholder="Materials Fee"
                value={feeDraft.materialsFee}
                onChange={(e) => setFeeDraft((p) => ({ ...p, materialsFee: Number(e.target.value) }))}
              />
              <input
                type="number"
                className="px-2.5 py-2 border border-slate-300 rounded-lg"
                placeholder="Transport Fee"
                value={feeDraft.transportFee}
                onChange={(e) => setFeeDraft((p) => ({ ...p, transportFee: Number(e.target.value) }))}
              />
              <button type="submit" disabled={saving} className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold">
                Publish Fee Plan
              </button>
            </form>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2">Level</th>
                    <th className="px-3 py-2">Name</th>
                    <th className="px-3 py-2">Class</th>
                    <th className="px-3 py-2 text-right">Tuition</th>
                    <th className="px-3 py-2 text-right">Meals</th>
                    <th className="px-3 py-2 text-right">Materials</th>
                    <th className="px-3 py-2 text-right">Reg.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {fees.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-3 py-6 text-center text-slate-500">
                        No fee structures found.
                      </td>
                    </tr>
                  )}
                  {fees.map((f) => (
                    <tr key={f.id}>
                      <td className="px-3 py-2 uppercase font-bold text-[10px] text-slate-600">{f.education_level_code || 'secondary'}</td>
                      <td className="px-3 py-2 font-semibold text-slate-900">{f.name}</td>
                      <td className="px-3 py-2 text-slate-600">{f.class_level_name || f.class_level_id}</td>
                      <td className="px-3 py-2 text-right font-mono">{Number(f.tuition_amount || 0).toLocaleString()} {f.currency || 'XAF'}</td>
                      <td className="px-3 py-2 text-right font-mono">{Number(f.meals_fee || 0).toLocaleString()}</td>
                      <td className="px-3 py-2 text-right font-mono">{Number(f.materials_fee || 0).toLocaleString()}</td>
                      <td className="px-3 py-2 text-right font-mono">{Number(f.registration_fee || 0).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: ROLE & LEVEL SCOPES */}
      {tab === 'scopes' && (
        <div className="space-y-6">
          <form onSubmit={handleCreateScope} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-600" /> Assign Education Level &amp; Medical Privacy Scopes
              </h2>
              <p className="text-xs text-slate-500">Restrict roles or specific users to Nursery, Primary, Secondary, specific class IDs, and explicitly control allergy/medical record visibility.</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">School</label>
                <select
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  value={scopeDraft.schoolId}
                  onChange={(e) => setScopeDraft((p) => ({ ...p, schoolId: e.target.value }))}
                >
                  {schools.map((s) => (
                    <option key={s.schoolId} value={s.schoolId}>
                      {s.schoolName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Role Code</label>
                <select
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  value={scopeDraft.roleCode}
                  onChange={(e) => setScopeDraft((p) => ({ ...p, roleCode: e.target.value }))}
                >
                  {ROLE_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Allowed Level</label>
                <select
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  value={scopeDraft.educationLevelCode}
                  onChange={(e) => setScopeDraft((p) => ({ ...p, educationLevelCode: e.target.value }))}
                >
                  <option value="*">All Enabled Levels (*)</option>
                  {levels.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.name} ({l.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Specific User ID (optional)</label>
                <input
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  placeholder="Leave blank to apply to entire role"
                  value={scopeDraft.userId}
                  onChange={(e) => setScopeDraft((p) => ({ ...p, userId: e.target.value }))}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Allowed Class IDs (CSV, optional)</label>
                <input
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  placeholder="cl_nur_1, cl_nur_2"
                  value={scopeDraft.allowedClassIdsText}
                  onChange={(e) => setScopeDraft((p) => ({ ...p, allowedClassIdsText: e.target.value }))}
                />
              </div>
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={scopeDraft.canViewMedical}
                    onChange={(e) => setScopeDraft((p) => ({ ...p, canViewMedical: e.target.checked }))}
                  />
                  Allow Medical &amp; Allergy Viewing
                </label>
              </div>
            </div>
            <div className="flex justify-end">
              <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold">
                <Save className="w-3.5 h-3.5" /> Save Scope Rule
              </button>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">School</th>
                    <th className="px-4 py-3">Role / User</th>
                    <th className="px-4 py-3">Level Scope</th>
                    <th className="px-4 py-3">Classes</th>
                    <th className="px-4 py-3">Medical Access</th>
                    <th className="px-4 py-3 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {scopes.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        No explicit override scopes configured. Built-in defaults keep Nursery, Primary, and Secondary teachers isolated to their level.
                      </td>
                    </tr>
                  )}
                  {scopes.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-mono text-slate-600">{s.schoolId}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{s.roleCode}</p>
                        {s.userId && <p className="text-[11px] font-mono text-slate-500">{s.userId}</p>}
                      </td>
                      <td className="px-4 py-3 uppercase font-bold text-[10px] text-blue-700">{s.educationLevelCode}</td>
                      <td className="px-4 py-3 text-slate-600">{s.allowedClassIds?.join(', ') || 'All classes'}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                            s.canViewMedical
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                              : 'bg-slate-100 border-slate-200 text-slate-500'
                          }`}
                        >
                          {s.canViewMedical ? 'Allowed' : 'Masked'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => void handleDeleteScope(s.id)}
                          className="text-rose-600 hover:text-rose-700"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
