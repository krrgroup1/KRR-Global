import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiClient } from '../../services/api/apiClient.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import {
  AlertCircle,
  ArrowRightLeft,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileText,
  GraduationCap,
  Layers,
  Plus,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Table2,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';

export type TeacherCenterTab =
  | 'directory'
  | 'assign_students'
  | 'curriculum'
  | 'marks_entry'
  | 'marks_review'
  | 'report_cards'
  | 'my_students';

interface TeacherManagementCenterProps {
  initialTab?: TeacherCenterTab;
  onNavigate?: (tab: string) => void;
}

const LEVEL_BADGE: Record<string, string> = {
  nursery: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  primary: 'bg-blue-50 text-blue-700 border-blue-200',
  secondary: 'bg-indigo-50 text-indigo-700 border-indigo-200',
};

export const TeacherManagementCenter: React.FC<TeacherManagementCenterProps> = ({
  initialTab = 'directory',
  onNavigate,
}) => {
  const { currentUser, activeRole } = useAuth();
  const [tab, setTab] = useState<TeacherCenterTab>(initialTab);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Overview state
  const [quota, setQuota] = useState<any>({ planName: 'Starter Campus', currentStaff: 0, maxStaff: 35 });
  const [teachers, setTeachers] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [sections, setSections] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [learningAreas, setLearningAreas] = useState<any[]>([]);
  const [scales, setScales] = useState<any[]>([]);
  const [academicYears, setAcademicYears] = useState<any[]>([]);
  const [academicPeriods, setAcademicPeriods] = useState<any[]>([]);

  // Provision teacher form
  const [showProvision, setShowProvision] = useState(false);
  const [provisionForm, setProvisionForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    educationLevelCode: 'secondary',
    roleCode: 'secondary_teacher',
    department: 'General',
    qualification: '',
    contractType: 'full_time',
    allowAllLevels: false,
  });
  const [provisionedCreds, setProvisionedCreds] = useState<{
    employeeCode: string;
    email: string;
    fullName: string;
    temporaryPassword: string;
  } | null>(null);

  // Allocation drawer state
  const [allocTeacherId, setAllocTeacherId] = useState<string>('');
  const [allocForm, setAllocForm] = useState({
    educationLevelCode: 'secondary',
    academicYearId: '',
    periodId: 'ALL',
    classLevelId: '',
    classSectionId: '',
    subjectId: '',
    learningAreaId: '',
    weeklyHours: 4,
    isClassTeacher: false,
  });

  // Student-to-teacher assignment state
  const [assignFilter, setAssignFilter] = useState({
    level: '',
    classLevelId: '',
    staffId: '',
    subjectId: '',
    learningAreaId: '',
    periodId: 'ALL',
    assignmentRole: 'subject_teacher',
  });
  const [assignments, setAssignments] = useState<any[]>([]);
  const [registeredStudents, setRegisteredStudents] = useState<any[]>([]);
  const [unassignedStudents, setUnassignedStudents] = useState<any[]>([]);
  const [assignSummary, setAssignSummary] = useState({ totalRegistered: 0, assignedCount: 0, unassignedCount: 0 });
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [selectedAssignmentIds, setSelectedAssignmentIds] = useState<string[]>([]);
  const [transferToStaffId, setTransferToStaffId] = useState<string>('');

  // Curriculum management state
  const [currLevel, setCurrLevel] = useState<'nursery' | 'primary' | 'secondary'>('primary');
  const [subjectForm, setSubjectForm] = useState({
    id: '',
    educationLevelCode: 'primary',
    name: '',
    nameFr: '',
    code: '',
    subjectGroup: 'Core',
    defaultCoefficient: 1,
    passMarkPercentage: 50,
    weeklyHours: 2,
    language: 'bilingual',
    isCompulsory: true,
    isExamSubject: true,
    description: '',
  });
  const [areaForm, setAreaForm] = useState({
    id: '',
    code: '',
    name: '',
    nameFr: '',
    category: 'literacy',
    weeklyHours: 2,
    targetAgeGroup: '3-6 yrs',
    description: '',
    sortOrder: 1,
    isCompulsory: true,
  });
  const [scaleForm, setScaleForm] = useState({
    id: '',
    code: '',
    label: '',
    labelFr: '',
    description: '',
    colorHex: '#059669',
    rankOrder: 5,
  });

  // Marks review & report cards state
  const [reviewItems, setReviewItems] = useState<any[]>([]);
  const [reviewerNotesMap, setReviewerNotesMap] = useState<Record<string, string>>({});
  const [reportCards, setReportCards] = useState<any[]>([]);
  const [reportLevelFilter, setReportLevelFilter] = useState<string>('');

  // Teacher's own assigned students view
  const [myStudents, setMyStudents] = useState<any[]>([]);
  const [myCanViewMedical, setMyCanViewMedical] = useState(false);

  // Multi-subject marks matrix state
  const [sheetFilter, setSheetFilter] = useState({
    level: 'secondary',
    classLevelId: '',
    academicYearId: '',
    periodId: '',
  });
  const [sheetLoading, setSheetLoading] = useState(false);
  const [sheetStudents, setSheetStudents] = useState<any[]>([]);
  const [sheetColumns, setSheetColumns] = useState<any[]>([]);
  const [sheetScales, setSheetScales] = useState<any[]>([]);
  const [sheetDraft, setSheetDraft] = useState<Record<string, any>>({});
  const [sheetDirtyKeys, setSheetDirtyKeys] = useState<Record<string, boolean>>({});
  const [sheetSubmission, setSheetSubmission] = useState<any>(null);
  const [sheetNotes, setSheetNotes] = useState('');
  const [showMissingDetails, setShowMissingDetails] = useState(false);
  const [generatingSubId, setGeneratingSubId] = useState<string | null>(null);

  const showNotice = useCallback((type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
  }, []);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const role = activeRole || currentUser?.role || '';
  const isManager = useMemo(() => {
    return [
      'super_admin',
      'school_admin',
      'school_proprietor',
      'principal',
      'vice_principal',
      'head_teacher',
      'academic_coordinator',
      'nursery_coordinator',
      'primary_coordinator',
      'exam_officer',
      'hod',
      'school_secretary',
    ].includes(role);
  }, [role]);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, scl] = await Promise.all([
        apiClient.get('/teachers/overview'),
        apiClient.get('/education/nursery/scales').catch(() => ({ scales: [] })),
      ]);
      setQuota(ov?.quota || { planName: 'Starter Campus', currentStaff: 0, maxStaff: 35 });
      setTeachers(Array.isArray(ov?.teachers) ? ov.teachers : []);
      setClasses(Array.isArray(ov?.classes) ? ov.classes : []);
      setSections(Array.isArray(ov?.sections) ? ov.sections : []);
      setSubjects(Array.isArray(ov?.subjects) ? ov.subjects : []);
      setLearningAreas(Array.isArray(ov?.learningAreas) ? ov.learningAreas : []);
      setAcademicYears(Array.isArray(ov?.academicYears) ? ov.academicYears : []);
      setAcademicPeriods(Array.isArray(ov?.academicPeriods) ? ov.academicPeriods : []);
      setScales(Array.isArray(scl?.scales) ? scl.scales : []);

      if (!allocForm.academicYearId && ov?.academicYears?.length > 0) {
        setAllocForm((p) => ({ ...p, academicYearId: ov.academicYears[0].id }));
      }
      if (!sheetFilter.academicYearId && ov?.academicYears?.length > 0) {
        const firstYearId = ov.academicYears[0].id;
        const firstPeriod = (ov?.academicPeriods || []).find((ap: any) => ap.academic_year_id === firstYearId) || (ov?.academicPeriods || [])[0];
        setSheetFilter((p) => ({
          ...p,
          academicYearId: p.academicYearId || firstYearId,
          periodId: p.periodId || firstPeriod?.id || '',
        }));
      }
      if (!assignFilter.staffId && ov?.teachers?.length > 0) {
        setAssignFilter((p) => ({ ...p, staffId: ov.teachers[0].staffId }));
      }
    } catch (err: any) {
      showNotice('err', err?.message || 'Unable to load teacher directory from the live database.');
    } finally {
      setLoading(false);
    }
  }, [allocForm.academicYearId, assignFilter.staffId, showNotice]);

  const loadStudentAssignments = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (assignFilter.level) params.set('level', assignFilter.level);
      if (assignFilter.classLevelId) params.set('classLevelId', assignFilter.classLevelId);
      const res = await apiClient.get(`/teachers/student-assignments?${params.toString()}`);
      setAssignments(Array.isArray(res?.assignments) ? res.assignments : []);
      setRegisteredStudents(Array.isArray(res?.students) ? res.students : []);
      setUnassignedStudents(Array.isArray(res?.unassignedStudents) ? res.unassignedStudents : []);
      setAssignSummary(res?.summary || { totalRegistered: 0, assignedCount: 0, unassignedCount: 0 });
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to load student-teacher assignments.');
    }
  }, [assignFilter.level, assignFilter.classLevelId, showNotice]);

  const loadMarksReview = useCallback(async () => {
    try {
      const res = await apiClient.get('/teachers/marks-review');
      setReviewItems(Array.isArray(res?.items) ? res.items : []);
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to load marks review progress.');
    }
  }, [showNotice]);

  const loadReportCards = useCallback(async () => {
    try {
      const res = await apiClient.get('/teachers/report-cards');
      setReportCards(Array.isArray(res?.reportCards) ? res.reportCards : []);
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to load digital report cards.');
    }
  }, [showNotice]);

  const loadMyStudents = useCallback(async () => {
    try {
      const res = await apiClient.get('/teachers/my-students');
      setMyStudents(Array.isArray(res?.students) ? res.students : []);
      setMyCanViewMedical(Boolean(res?.canViewMedical));
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to load your assigned students.');
    }
  }, [showNotice]);

  const loadMarksSheet = useCallback(async (override?: Partial<typeof sheetFilter>) => {
    const f = { ...sheetFilter, ...(override || {}) };
    if (!f.classLevelId || !f.academicYearId || !f.periodId) return;
    setSheetLoading(true);
    try {
      const params = new URLSearchParams({
        level: f.level,
        classLevelId: f.classLevelId,
        academicYearId: f.academicYearId,
        periodId: f.periodId,
      });
      const res = await apiClient.get(`/teachers/marks-sheet?${params.toString()}`);
      setSheetStudents(Array.isArray(res?.students) ? res.students : []);
      setSheetColumns(Array.isArray(res?.columns) ? res.columns : []);
      setSheetScales(Array.isArray(res?.scales) ? res.scales : []);
      setSheetDraft(res?.cells && typeof res.cells === 'object' ? res.cells : {});
      setSheetDirtyKeys({});
      setSheetSubmission(res?.submission || null);
      if (res?.submission?.teacherNotes) setSheetNotes(res.submission.teacherNotes);
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to load multi-subject marks matrix.');
    } finally {
      setSheetLoading(false);
    }
  }, [sheetFilter, showNotice]);

  useEffect(() => {
    void loadOverview();
  }, []);

  useEffect(() => {
    if (tab === 'assign_students') void loadStudentAssignments();
    else if (tab === 'marks_review') void loadMarksReview();
    else if (tab === 'report_cards') void loadReportCards();
    else if (tab === 'my_students') void loadMyStudents();
    else if (tab === 'marks_entry' && sheetFilter.classLevelId && sheetFilter.academicYearId && sheetFilter.periodId) {
      void loadMarksSheet();
    }
  }, [tab, assignFilter.level, assignFilter.classLevelId, sheetFilter.level, sheetFilter.classLevelId, sheetFilter.academicYearId, sheetFilter.periodId]);

  const copyText = (value: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(value);
      showNotice('ok', 'Copied to clipboard.');
    }
  };

  // Provision teacher
  const handleProvisionTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiClient.post('/teachers/provision', provisionForm);
      setProvisionedCreds({
        employeeCode: res.employeeCode,
        email: res.email,
        fullName: res.fullName,
        temporaryPassword: res.temporaryPassword,
      });
      setProvisionForm({
        fullName: '',
        email: '',
        phone: '',
        educationLevelCode: 'secondary',
        roleCode: 'secondary_teacher',
        department: 'General',
        qualification: '',
        contractType: 'full_time',
        allowAllLevels: false,
      });
      showNotice('ok', `Teacher ${res.fullName} (${res.employeeCode}) provisioned successfully.`);
      await loadOverview();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to provision teacher.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleTeacherStatus = async (staffId: string, nextStatus: 'active' | 'suspended') => {
    setSaving(true);
    try {
      await apiClient.patch(`/teachers/${encodeURIComponent(staffId)}/status`, { status: nextStatus });
      showNotice('ok', `Teacher status updated to ${nextStatus}.`);
      await loadOverview();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to update teacher status.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocTeacherId || !allocForm.classLevelId) {
      return showNotice('err', 'Select a teacher and class level.');
    }
    setSaving(true);
    try {
      await apiClient.post('/teachers/allocations', {
        staffId: allocTeacherId,
        ...allocForm,
        academicYearId: allocForm.academicYearId || academicYears[0]?.id || 'ay_default',
      });
      setAllocTeacherId('');
      showNotice('ok', 'Class & subject allocation saved.');
      await loadOverview();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to allocate class/subject.');
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveAllocation = async (id: string) => {
    setSaving(true);
    try {
      await apiClient.delete(`/teachers/allocations/${encodeURIComponent(id)}`);
      showNotice('ok', 'Allocation removed.');
      await loadOverview();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to remove allocation.');
    } finally {
      setSaving(false);
    }
  };

  // Student-to-teacher actions
  const handleAssignSelectedStudents = async () => {
    if (!assignFilter.staffId || selectedStudentIds.length === 0) {
      return showNotice('err', 'Select a teacher and check at least one student.');
    }
    setSaving(true);
    try {
      const res = await apiClient.post('/teachers/student-assignments/assign', {
        staffId: assignFilter.staffId,
        studentIds: selectedStudentIds,
        educationLevelCode: assignFilter.level || undefined,
        classLevelId: assignFilter.classLevelId || undefined,
        subjectId: assignFilter.subjectId || '',
        learningAreaId: assignFilter.learningAreaId || '',
        periodId: assignFilter.periodId || 'ALL',
        assignmentRole: assignFilter.assignmentRole,
      });
      setSelectedStudentIds([]);
      showNotice('ok', `Assigned ${res?.assigned ?? 0} registered student(s) to ${res?.teacherName}.`);
      await Promise.all([loadStudentAssignments(), loadOverview()]);
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to assign students.');
    } finally {
      setSaving(false);
    }
  };

  const handleAutoSyncClass = async () => {
    if (!assignFilter.staffId || !assignFilter.classLevelId) {
      return showNotice('err', 'Select both a target Class and a Teacher to auto-sync the full class roster.');
    }
    setSaving(true);
    try {
      const res = await apiClient.post('/teachers/student-assignments/auto-sync-class', {
        staffId: assignFilter.staffId,
        classLevelId: assignFilter.classLevelId,
        educationLevelCode: assignFilter.level || undefined,
        subjectId: assignFilter.subjectId || '',
        learningAreaId: assignFilter.learningAreaId || '',
        periodId: assignFilter.periodId || 'ALL',
        assignmentRole: assignFilter.assignmentRole,
      });
      showNotice('ok', `Auto-synced ${res?.synced ?? 0} registered student(s) to ${res?.teacherName}.`);
      await Promise.all([loadStudentAssignments(), loadOverview()]);
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to auto-sync class roster.');
    } finally {
      setSaving(false);
    }
  };

  const handleTransferAssignments = async () => {
    if (!transferToStaffId || selectedAssignmentIds.length === 0) {
      return showNotice('err', 'Select assigned rows and a destination teacher.');
    }
    setSaving(true);
    try {
      const res = await apiClient.post('/teachers/student-assignments/transfer', {
        assignmentIds: selectedAssignmentIds,
        toStaffId: transferToStaffId,
      });
      setSelectedAssignmentIds([]);
      showNotice('ok', `Transferred ${res?.transferred ?? 0} assignment(s) to ${res?.toTeacherName}.`);
      await Promise.all([loadStudentAssignments(), loadOverview()]);
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to transfer students.');
    } finally {
      setSaving(false);
    }
  };

  const handleUnassign = async (id: string) => {
    setSaving(true);
    try {
      await apiClient.delete(`/teachers/student-assignments/${encodeURIComponent(id)}`);
      showNotice('ok', 'Student unassigned.');
      await Promise.all([loadStudentAssignments(), loadOverview()]);
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to unassign student.');
    } finally {
      setSaving(false);
    }
  };

  // Curriculum actions
  const handleInstallPresets = async (target: 'nursery' | 'primary' | 'all') => {
    setSaving(true);
    try {
      const res = await apiClient.post('/education/curriculum/seed-presets', { target });
      showNotice('ok', res?.message || 'Recommended subjects & learning areas installed.');
      await loadOverview();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to install recommended presets.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjectForm.name.trim()) return showNotice('err', 'Subject name is required.');
    setSaving(true);
    try {
      if (subjectForm.id) {
        await apiClient.patch(`/education/subjects/${encodeURIComponent(subjectForm.id)}`, subjectForm);
        showNotice('ok', 'Subject updated.');
      } else {
        await apiClient.post('/education/subjects', { ...subjectForm, educationLevelCode: currLevel });
        showNotice('ok', 'Subject created.');
      }
      setSubjectForm({
        id: '',
        educationLevelCode: currLevel,
        name: '',
        nameFr: '',
        code: '',
        subjectGroup: 'Core',
        defaultCoefficient: 1,
        passMarkPercentage: 50,
        weeklyHours: 2,
        language: 'bilingual',
        isCompulsory: true,
        isExamSubject: true,
        description: '',
      });
      await loadOverview();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to save subject.');
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveSubject = async (id: string) => {
    setSaving(true);
    try {
      await apiClient.delete(`/education/subjects/${encodeURIComponent(id)}`);
      showNotice('ok', 'Subject archived.');
      await loadOverview();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to archive subject.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveLearningArea = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!areaForm.name.trim()) return showNotice('err', 'Learning area name is required.');
    setSaving(true);
    try {
      if (areaForm.id && !areaForm.id.startsWith('nla_glb_')) {
        await apiClient.patch(`/education/nursery/learning-areas/${encodeURIComponent(areaForm.id)}`, areaForm);
        showNotice('ok', 'Nursery learning area updated.');
      } else {
        await apiClient.post('/education/nursery/learning-areas', areaForm);
        showNotice('ok', 'Nursery learning area saved for this school.');
      }
      setAreaForm({ id: '', code: '', name: '', nameFr: '', category: 'literacy', weeklyHours: 2, targetAgeGroup: '3-6 yrs', description: '', sortOrder: learningAreas.length + 1, isCompulsory: true });
      await loadOverview();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to save learning area.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveScale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scaleForm.label.trim()) return showNotice('err', 'Indicator label is required.');
    setSaving(true);
    try {
      if (scaleForm.id && !scaleForm.id.startsWith('nas_glb_')) {
        await apiClient.patch(`/education/nursery/scales/${encodeURIComponent(scaleForm.id)}`, scaleForm);
      } else {
        await apiClient.post('/education/nursery/scales', scaleForm);
      }
      setScaleForm({ id: '', code: '', label: '', labelFr: '', description: '', colorHex: '#059669', rankOrder: 3 });
      showNotice('ok', 'Nursery qualitative indicator saved.');
      await loadOverview();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to save indicator.');
    } finally {
      setSaving(false);
    }
  };

  // Marks review actions
  const handleSubmitMarks = async (item: any) => {
    setSaving(true);
    try {
      await apiClient.post('/teachers/marks-review/submit', {
        allocationId: item.allocationId,
        expectedStudents: item.expectedStudents,
        gradedStudents: item.gradedStudents,
        teacherNotes: 'Submitted for leadership review and report card publication.',
      });
      showNotice('ok', `Submitted ${item.subjectName} (${item.classLevelName}) for review.`);
      await loadMarksReview();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to submit marks.');
    } finally {
      setSaving(false);
    }
  };

  const handleDecideMarks = async (submissionId: string, status: 'approved' | 'returned' | 'rejected') => {
    setSaving(true);
    try {
      await apiClient.post(`/teachers/marks-review/${encodeURIComponent(submissionId)}/decide`, {
        status,
        reviewerNotes: reviewerNotesMap[submissionId] || '',
      });
      showNotice('ok', `Submission marked '${status}'.`);
      await loadMarksReview();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to update submission status.');
    } finally {
      setSaving(false);
    }
  };

  const handlePublishReportCard = async (level: string, id: string) => {
    setSaving(true);
    try {
      await apiClient.post(`/teachers/report-cards/${encodeURIComponent(level)}/${encodeURIComponent(id)}/publish`, {});
      showNotice('ok', 'Digital report card published.');
      await loadReportCards();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to publish report card.');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateBatchReports = async (submissionId: string) => {
    setGeneratingSubId(submissionId);
    try {
      const res = await apiClient.post('/teachers/report-cards/generate-batch', { submissionId });
      showNotice('ok', res?.message || `Generated ${res?.generated || 0} official digital report cards.`);
      await Promise.all([loadMarksReview(), loadReportCards()]);
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to generate class report cards.');
    } finally {
      setGeneratingSubId(null);
    }
  };

  const updateSheetCell = (studentId: string, colId: string, patch: Record<string, any>) => {
    const key = `${studentId}::${colId}`;
    setSheetDraft((prev) => ({ ...prev, [key]: { ...(prev[key] || {}), ...patch } }));
    setSheetDirtyKeys((prev) => ({ ...prev, [key]: true }));
  };

  const isSheetCellFilled = (studentId: string, colId: string): boolean => {
    const c = sheetDraft[`${studentId}::${colId}`];
    if (!c) return false;
    if (sheetFilter.level === 'nursery') return Boolean(String(c.scaleCode || '').trim());
    const hasExam = c.examScore !== '' && c.examScore !== null && c.examScore !== undefined && Number.isFinite(Number(c.examScore));
    const hasCa = c.caScore !== '' && c.caScore !== null && c.caScore !== undefined && Number.isFinite(Number(c.caScore));
    const hasTotal = c.totalScore !== '' && c.totalScore !== null && c.totalScore !== undefined && Number.isFinite(Number(c.totalScore));
    return hasExam || hasCa || hasTotal;
  };

  const liveCompleteness = useMemo(() => {
    const totalCells = sheetStudents.length * sheetColumns.length;
    let filledCells = 0;
    const missingByStudent: Array<{ studentId: string; studentName: string; missingColumns: string[] }> = [];
    for (const stu of sheetStudents) {
      const missingCols: string[] = [];
      for (const col of sheetColumns) {
        if (isSheetCellFilled(stu.id, col.id)) filledCells++;
        else missingCols.push(col.name);
      }
      if (missingCols.length > 0) {
        missingByStudent.push({ studentId: stu.id, studentName: stu.fullName, missingColumns: missingCols });
      }
    }
    const missingCount = Math.max(0, totalCells - filledCells);
    return {
      totalCells,
      filledCells,
      missingCount,
      completionPct: totalCells > 0 ? Math.round((filledCells / totalCells) * 100) : 0,
      isComplete: totalCells > 0 && missingCount === 0,
      missingByStudent,
    };
  }, [sheetStudents, sheetColumns, sheetDraft, sheetFilter.level]);

  const dirtyCount = Object.keys(sheetDirtyKeys).length;

  const handleSaveMarksSheet = async () => {
    if (!sheetFilter.classLevelId || !sheetFilter.academicYearId || !sheetFilter.periodId) {
      showNotice('err', 'Select class, academic year, and term/sequence first.');
      return;
    }
    const keysToSave = Object.keys(sheetDirtyKeys);
    if (keysToSave.length === 0) {
      showNotice('ok', 'No unsaved changes to save.');
      return;
    }
    setSaving(true);
    try {
      const entries = keysToSave.map((k) => {
        const [studentId, columnId] = k.split('::');
        const cell = sheetDraft[k] || {};
        const col = sheetColumns.find((c) => c.id === columnId);
        return {
          studentId,
          columnId,
          scaleCode: cell.scaleCode || '',
          caScore: cell.caScore ?? '',
          examScore: cell.examScore ?? '',
          maxScore: col?.maxScore || (sheetFilter.level === 'primary' ? 20 : 100),
          coefficient: col?.coefficient || 1,
          comment: cell.comment || '',
        };
      });
      const res = await apiClient.post('/teachers/marks-sheet/save', {
        level: sheetFilter.level,
        classLevelId: sheetFilter.classLevelId,
        academicYearId: sheetFilter.academicYearId,
        periodId: sheetFilter.periodId,
        entries,
      });
      if (res?.cells) setSheetDraft(res.cells);
      setSheetDirtyKeys({});
      showNotice('ok', `Saved ${res?.savedCount || entries.length} mark entries (${res?.completeness?.filledCells ?? 0}/${res?.completeness?.totalCells ?? 0} complete).`);
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to save marks sheet.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitMarksSheet = async () => {
    if (dirtyCount > 0) {
      showNotice('err', 'Please click Save Draft first so all entered marks are saved to the database before submitting.');
      return;
    }
    if (!liveCompleteness.isComplete) {
      setShowMissingDetails(true);
      showNotice('err', `Cannot submit yet: ${liveCompleteness.missingCount} subject mark(s) are still missing. Fill all subjects for every student first.`);
      return;
    }
    setSaving(true);
    try {
      const res = await apiClient.post('/teachers/marks-sheet/submit', {
        level: sheetFilter.level,
        classLevelId: sheetFilter.classLevelId,
        academicYearId: sheetFilter.academicYearId,
        periodId: sheetFilter.periodId,
        teacherNotes: sheetNotes,
      });
      showNotice('ok', res?.message || 'Complete marks sheet submitted to Vice Principal & School Secretary.');
      await Promise.all([loadMarksSheet(), loadMarksReview()]);
    } catch (err: any) {
      setShowMissingDetails(true);
      showNotice('err', err?.message || 'Failed to submit marks sheet.');
    } finally {
      setSaving(false);
    }
  };

  const filteredClassesForAlloc = classes.filter((c) => (c.education_level_code || 'secondary') === allocForm.educationLevelCode);
  const filteredSubjectsForAlloc = subjects.filter((s) => (s.education_level_code || 'secondary') === allocForm.educationLevelCode);
  const filteredSectionsForAlloc = sections.filter((s) => !allocForm.classLevelId || s.class_level_id === allocForm.classLevelId);
  const filteredSubjectsForCurr = subjects.filter((s) => (s.education_level_code || 'secondary') === currLevel);
  const filteredClassesForAssign = classes.filter((c) => !assignFilter.level || (c.education_level_code || 'secondary') === assignFilter.level);
  const filteredSubjectsForAssign = subjects.filter((s) => !assignFilter.level || (s.education_level_code || 'secondary') === assignFilter.level);
  const filteredClassesForSheet = classes.filter((c) => (c.education_level_code || 'secondary') === sheetFilter.level);
  const filteredPeriodsForSheet = academicPeriods.filter((p) => !sheetFilter.academicYearId || p.academic_year_id === sheetFilter.academicYearId);
  const filteredReports = reportCards.filter((r) => !reportLevelFilter || r.educationLevelCode === reportLevelFilter);

  const quotaPct = Math.min(100, Math.round(((quota.currentStaff || 0) / Math.max(1, quota.maxStaff || 35)) * 100));

  const tabs: Array<{ id: TeacherCenterTab; label: string; icon: any; show: boolean }> = [
    { id: 'directory', label: 'Teachers & Allocations', icon: Users, show: isManager },
    { id: 'assign_students', label: 'Assign Students to Teachers', icon: UserCheck, show: isManager },
    { id: 'curriculum', label: 'Nursery & Primary Subjects', icon: BookOpen, show: isManager },
    { id: 'marks_entry', label: 'Enter All Marks', icon: Table2, show: true },
    { id: 'marks_review', label: 'Marks Progress & Approval', icon: ClipboardCheck, show: true },
    { id: 'report_cards', label: 'Digital Report Cards', icon: Award, show: true },
    { id: 'my_students', label: 'My Assigned Students', icon: GraduationCap, show: true },
  ];

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-blue-700">KRR GLOBAL</p>
            <h1 className="text-lg font-bold text-slate-900">Teacher Management, Marks Review &amp; Report Cards</h1>
            <p className="text-xs text-slate-600 mt-0.5">
              Provision school teachers, assign classes/subjects/terms, link registered students, audit marks submissions, and publish official digital report cards.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isManager && (
            <button
              type="button"
              onClick={() => {
                setTab('directory');
                setShowProvision((p) => !p);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              <UserPlus className="w-3.5 h-3.5" /> Provision New Teacher
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              void loadOverview();
              if (tab === 'assign_students') void loadStudentAssignments();
              else if (tab === 'marks_review') void loadMarksReview();
              else if (tab === 'report_cards') void loadReportCards();
              else if (tab === 'my_students') void loadMyStudents();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {/* Security & Plan Quota Notice */}
      <div className="bg-slate-900 text-slate-100 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 text-xs">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>Teachers belong strictly to this school tenant and cannot self-register. Accounts respect your plan&apos;s staff quota.</span>
        </div>
        <div className="flex items-center gap-3 text-xs min-w-56">
          <span className="text-slate-300 font-semibold whitespace-nowrap">
            {quota.planName}: {quota.currentStaff} / {quota.maxStaff} Staff
          </span>
          <div className="flex-1 h-2 bg-slate-700 rounded-full overflow-hidden">
            <div className={`h-full ${quotaPct >= 90 ? 'bg-rose-500' : 'bg-emerald-400'}`} style={{ width: `${quotaPct}%` }} />
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-1.5 flex flex-wrap gap-1 shadow-sm">
        {tabs.filter((t) => t.show).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {notice && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs flex items-center justify-between gap-3 ${
            notice.type === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span className="flex items-center gap-2">
            {notice.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            {notice.text}
          </span>
          <button type="button" onClick={() => setNotice(null)} className="font-semibold underline">
            Dismiss
          </button>
        </div>
      )}

      {/* ==================== TAB 1: TEACHERS & ALLOCATIONS ==================== */}
      {tab === 'directory' && (
        <div className="space-y-6">
          {provisionedCreds && (
            <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-4 space-y-2 text-xs text-emerald-950">
              <p className="font-bold">Teacher Account Provisioned — Copy Temporary Password Now (Shown Once)</p>
              <div className="flex flex-wrap items-center gap-4 font-mono bg-white border border-emerald-200 rounded-lg p-3">
                <span>ID: <strong>{provisionedCreds.employeeCode}</strong></span>
                <span>Email: <strong>{provisionedCreds.email}</strong></span>
                <span>Temp Password: <strong>{provisionedCreds.temporaryPassword}</strong></span>
                <button type="button" onClick={() => copyText(provisionedCreds.temporaryPassword)} className="inline-flex items-center gap-1 px-2 py-1 bg-emerald-700 text-white rounded font-sans text-[11px] font-semibold">
                  <Copy className="w-3 h-3" /> Copy Password
                </button>
                <button type="button" onClick={() => setProvisionedCreds(null)} className="ml-auto text-emerald-800 underline font-sans font-semibold">
                  Done
                </button>
              </div>
            </div>
          )}

          {showProvision && (
            <form onSubmit={handleProvisionTeacher} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
              <h2 className="text-sm font-bold text-slate-900">Provision New Teacher</h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <input required className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Full Name *" value={provisionForm.fullName} onChange={(e) => setProvisionForm((p) => ({ ...p, fullName: e.target.value }))} />
                <input required type="email" className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Institutional Email *" value={provisionForm.email} onChange={(e) => setProvisionForm((p) => ({ ...p, email: e.target.value }))} />
                <input className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Phone (+237...)" value={provisionForm.phone} onChange={(e) => setProvisionForm((p) => ({ ...p, phone: e.target.value }))} />
                <select
                  className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  value={provisionForm.educationLevelCode}
                  onChange={(e) =>
                    setProvisionForm((p) => ({
                      ...p,
                      educationLevelCode: e.target.value,
                      roleCode:
                        e.target.value === 'nursery'
                          ? 'nursery_teacher'
                          : e.target.value === 'primary'
                            ? 'primary_teacher'
                            : 'secondary_teacher',
                    }))
                  }
                >
                  <option value="nursery">Nursery Education</option>
                  <option value="primary">Primary Education</option>
                  <option value="secondary">Secondary Education</option>
                </select>
                <input className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Department (e.g. Mathématiques / Primary)" value={provisionForm.department} onChange={(e) => setProvisionForm((p) => ({ ...p, department: e.target.value }))} />
                <input className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Qualification (e.g. DIPES II, CAPIEMP)" value={provisionForm.qualification} onChange={(e) => setProvisionForm((p) => ({ ...p, qualification: e.target.value }))} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input type="checkbox" checked={provisionForm.allowAllLevels} onChange={(e) => setProvisionForm((p) => ({ ...p, allowAllLevels: e.target.checked }))} />
                  Allow access across multiple education levels (otherwise locked to selected level)
                </label>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setShowProvision(false)} className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-600">
                    Cancel
                  </button>
                  <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold">
                    <UserPlus className="w-3.5 h-3.5" /> Create Teacher Account
                  </button>
                </div>
              </div>
            </form>
          )}

          {allocTeacherId && (
            <form onSubmit={handleCreateAllocation} className="bg-blue-50/70 border border-blue-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">
                  Allocate Class, Subject / Learning Area &amp; Term — {teachers.find((t) => t.staffId === allocTeacherId)?.fullName}
                </h2>
                <button type="button" onClick={() => setAllocTeacherId('')} className="text-xs font-semibold text-slate-600 underline">
                  Close
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                <select className="px-3 py-2 border border-slate-300 rounded-lg bg-white" value={allocForm.educationLevelCode} onChange={(e) => setAllocForm((p) => ({ ...p, educationLevelCode: e.target.value, classLevelId: '', classSectionId: '', subjectId: '', learningAreaId: '' }))}>
                  <option value="nursery">Nursery</option>
                  <option value="primary">Primary</option>
                  <option value="secondary">Secondary</option>
                </select>
                <select required className="px-3 py-2 border border-slate-300 rounded-lg bg-white" value={allocForm.classLevelId} onChange={(e) => setAllocForm((p) => ({ ...p, classLevelId: e.target.value, classSectionId: '' }))}>
                  <option value="">Select Class *</option>
                  {filteredClassesForAlloc.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <select className="px-3 py-2 border border-slate-300 rounded-lg bg-white" value={allocForm.classSectionId} onChange={(e) => setAllocForm((p) => ({ ...p, classSectionId: e.target.value }))}>
                  <option value="">All Streams / Section</option>
                  {filteredSectionsForAlloc.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                {allocForm.educationLevelCode === 'nursery' ? (
                  <select className="px-3 py-2 border border-slate-300 rounded-lg bg-white" value={allocForm.learningAreaId} onChange={(e) => setAllocForm((p) => ({ ...p, learningAreaId: e.target.value }))}>
                    <option value="">All Nursery Learning Areas</option>
                    {learningAreas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                ) : (
                  <select className="px-3 py-2 border border-slate-300 rounded-lg bg-white" value={allocForm.subjectId} onChange={(e) => setAllocForm((p) => ({ ...p, subjectId: e.target.value }))}>
                    <option value="">All Subjects / Homeroom</option>
                    {filteredSubjectsForAlloc.map((sub) => <option key={sub.id} value={sub.id}>{sub.name}</option>)}
                  </select>
                )}
                <select className="px-3 py-2 border border-slate-300 rounded-lg bg-white" value={allocForm.academicYearId} onChange={(e) => setAllocForm((p) => ({ ...p, academicYearId: e.target.value }))}>
                  {academicYears.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
                </select>
                <select className="px-3 py-2 border border-slate-300 rounded-lg bg-white" value={allocForm.periodId} onChange={(e) => setAllocForm((p) => ({ ...p, periodId: e.target.value }))}>
                  <option value="ALL">ALL Terms / Sequences</option>
                  {academicPeriods.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <input type="number" step="0.5" className="px-3 py-2 border border-slate-300 rounded-lg bg-white" placeholder="Weekly Hours" value={allocForm.weeklyHours} onChange={(e) => setAllocForm((p) => ({ ...p, weeklyHours: Number(e.target.value) }))} />
                <label className="inline-flex items-center gap-2 font-semibold text-slate-800 px-2">
                  <input type="checkbox" checked={allocForm.isClassTeacher} onChange={(e) => setAllocForm((p) => ({ ...p, isClassTeacher: e.target.checked }))} />
                  Designated Class Teacher
                </label>
              </div>
              <div className="flex justify-end">
                <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white rounded-lg text-xs font-semibold">
                  <Save className="w-3.5 h-3.5" /> Save Allocation
                </button>
              </div>
            </form>
          )}

          {/* Teacher Directory & Workloads Table */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">School Teacher Directory &amp; Workloads</h2>
              <span className="text-xs text-slate-500">{teachers.length} teacher(s)</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Teacher ID</th>
                    <th className="px-4 py-3">Teacher</th>
                    <th className="px-4 py-3">Classes &amp; Subjects</th>
                    <th className="px-4 py-3 text-center">Students</th>
                    <th className="px-4 py-3 text-center">Workload</th>
                    <th className="px-4 py-3">Marks Progress</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Admin Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {teachers.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                        No teachers found in this school tenant yet. Click &ldquo;Provision New Teacher&rdquo; to create your first teacher account.
                      </td>
                    </tr>
                  )}
                  {teachers.map((t) => (
                    <tr key={t.staffId} className="hover:bg-slate-50 align-top">
                      <td className="px-4 py-3 font-mono font-bold text-slate-800 whitespace-nowrap">{t.employeeCode}</td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-900">{t.fullName}</p>
                        <p className="text-[11px] text-slate-500">{t.email}</p>
                        <p className="text-[10px] uppercase font-semibold text-blue-700 mt-0.5">{t.dutyPostCode?.replace(/_/g, ' ')}</p>
                      </td>
                      <td className="px-4 py-3 space-y-1.5 min-w-52">
                        {t.allocations.length === 0 && <span className="text-slate-400 italic">No allocations yet</span>}
                        {t.allocations.map((a: any) => (
                          <div key={a.id} className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
                            <div>
                              <span className="font-semibold text-slate-900">
                                {a.subject_name || a.learning_area_name || 'All Subjects'}
                              </span>
                              <span className="block text-[10px] text-slate-500">
                                {a.class_level_name || a.class_level_id} {a.section_name ? `· ${a.section_name}` : ''} ({a.period_name || a.period_id || 'ALL'})
                              </span>
                            </div>
                            <button type="button" onClick={() => void handleArchiveAllocation(a.id)} className="text-slate-400 hover:text-rose-600" title="Remove allocation">
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="font-mono font-bold text-slate-900">{t.assignedStudentsCount}</span>
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <span className="font-mono text-slate-700">{t.weeklyHours} hrs/wk</span>
                      </td>
                      <td className="px-4 py-3 min-w-32">
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span className="font-mono font-semibold">{t.marksProgressPct}%</span>
                          <span className="text-slate-500">{t.approvedSubmissions}/{t.totalSubmissions}</span>
                        </div>
                        <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                          <div className="h-full bg-blue-600" style={{ width: `${t.marksProgressPct}%` }} />
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-block text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${t.status === 'active' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'}`}>
                          {t.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-y-1 whitespace-nowrap">
                        <button type="button" onClick={() => setAllocTeacherId(t.staffId)} className="block ml-auto text-blue-600 font-semibold hover:underline">
                          + Allocate Class/Subject
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAssignFilter((p) => ({ ...p, staffId: t.staffId }));
                            setTab('assign_students');
                          }}
                          className="block ml-auto text-emerald-700 font-semibold hover:underline"
                        >
                          Assign Students
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleTeacherStatus(t.staffId, t.status === 'active' ? 'suspended' : 'active')}
                          className="block ml-auto text-slate-500 font-semibold hover:text-slate-800"
                        >
                          {t.status === 'active' ? 'Suspend' : 'Activate'}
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

      {/* ==================== TAB 2: ASSIGN REGISTERED STUDENTS TO TEACHERS ==================== */}
      {tab === 'assign_students' && (
        <div className="space-y-5">
          {/* Summary Stats */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <p className="text-[11px] font-semibold text-slate-500 uppercase">Registered Students (Filter)</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">{assignSummary.totalRegistered}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <p className="text-[11px] font-semibold text-emerald-600 uppercase">Assigned to Teachers</p>
              <p className="text-2xl font-bold text-emerald-700 mt-1">{assignSummary.assignedCount}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <p className="text-[11px] font-semibold text-amber-600 uppercase">Unassigned Students</p>
              <p className="text-2xl font-bold text-amber-700 mt-1">{assignSummary.unassignedCount}</p>
            </div>
          </div>

          {/* Assignment Controls */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
            <h2 className="text-sm font-bold text-slate-900">Assignment Target &amp; Roster Filters</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
              <select className="px-2.5 py-2 border border-slate-300 rounded-lg bg-white" value={assignFilter.level} onChange={(e) => setAssignFilter((p) => ({ ...p, level: e.target.value, classLevelId: '', subjectId: '', learningAreaId: '' }))}>
                <option value="">All Levels</option>
                <option value="nursery">Nursery</option>
                <option value="primary">Primary</option>
                <option value="secondary">Secondary</option>
              </select>
              <select className="px-2.5 py-2 border border-slate-300 rounded-lg bg-white" value={assignFilter.classLevelId} onChange={(e) => setAssignFilter((p) => ({ ...p, classLevelId: e.target.value }))}>
                <option value="">All Classes</option>
                {filteredClassesForAssign.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select className="px-2.5 py-2 border border-slate-300 rounded-lg bg-white" value={assignFilter.staffId} onChange={(e) => setAssignFilter((p) => ({ ...p, staffId: e.target.value }))}>
                <option value="">Select Teacher *</option>
                {teachers.map((t) => <option key={t.staffId} value={t.staffId}>{t.fullName} ({t.employeeCode})</option>)}
              </select>
              {assignFilter.level === 'nursery' ? (
                <select className="px-2.5 py-2 border border-slate-300 rounded-lg bg-white" value={assignFilter.learningAreaId} onChange={(e) => setAssignFilter((p) => ({ ...p, learningAreaId: e.target.value }))}>
                  <option value="">All Learning Areas</option>
                  {learningAreas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              ) : (
                <select className="px-2.5 py-2 border border-slate-300 rounded-lg bg-white" value={assignFilter.subjectId} onChange={(e) => setAssignFilter((p) => ({ ...p, subjectId: e.target.value }))}>
                  <option value="">All Subjects / Class</option>
                  {filteredSubjectsForAssign.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              )}
              <select className="px-2.5 py-2 border border-slate-300 rounded-lg bg-white" value={assignFilter.assignmentRole} onChange={(e) => setAssignFilter((p) => ({ ...p, assignmentRole: e.target.value }))}>
                <option value="subject_teacher">Subject Teacher</option>
                <option value="class_teacher">Class Teacher / Homeroom</option>
                <option value="advisor">Academic Advisor</option>
              </select>
              <button type="button" disabled={saving || !assignFilter.classLevelId || !assignFilter.staffId} onClick={() => void handleAutoSyncClass()} className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-900 text-white rounded-lg font-semibold disabled:opacity-50">
                <Layers className="w-3.5 h-3.5" /> Auto-Sync Class
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            {/* Unassigned / Selectable Registered Students */}
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
                <div>
                  <h3 className="text-xs font-bold text-slate-900">Registered Students ({unassignedStudents.length} unassigned)</h3>
                  <p className="text-[11px] text-slate-500">Check learners and assign to the selected teacher above.</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedStudentIds(
                        selectedStudentIds.length === registeredStudents.length ? [] : registeredStudents.map((s) => s.id)
                      )
                    }
                    className="text-[11px] font-semibold text-slate-700 underline"
                  >
                    {selectedStudentIds.length === registeredStudents.length && registeredStudents.length > 0 ? 'Clear' : 'Select All'}
                  </button>
                  <button type="button" disabled={saving || selectedStudentIds.length === 0} onClick={() => void handleAssignSelectedStudents()} className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-semibold disabled:opacity-50">
                    Assign Selected ({selectedStudentIds.length})
                  </button>
                </div>
              </div>
              <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
                {registeredStudents.length === 0 && (
                  <p className="p-8 text-center text-xs text-slate-500">No active registered students match this filter.</p>
                )}
                {registeredStudents.map((s) => {
                  const checked = selectedStudentIds.includes(s.id);
                  const isUnassigned = unassignedStudents.some((u) => u.id === s.id);
                  return (
                    <label key={s.id} className="px-4 py-2.5 flex items-center justify-between text-xs hover:bg-slate-50 cursor-pointer">
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedStudentIds((prev) =>
                              prev.includes(s.id) ? prev.filter((id) => id !== s.id) : [...prev, s.id]
                            )
                          }
                        />
                        <div>
                          <p className="font-semibold text-slate-900">{s.first_name} {s.last_name}</p>
                          <p className="text-[11px] text-slate-500 font-mono">{s.admission_number} · {s.class_level_name || s.current_class_level_id}</p>
                        </div>
                      </div>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${isUnassigned ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}>
                        {isUnassigned ? 'Unassigned' : 'Assigned'}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Active Assignments + Transfer */}
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
                <h3 className="text-xs font-bold text-slate-900">Active Student-Teacher Mappings ({assignments.length})</h3>
                <div className="flex items-center gap-1.5 text-xs">
                  <select className="px-2 py-1 border border-slate-300 rounded bg-white text-[11px]" value={transferToStaffId} onChange={(e) => setTransferToStaffId(e.target.value)}>
                    <option value="">Transfer to...</option>
                    {teachers.map((t) => <option key={t.staffId} value={t.staffId}>{t.fullName}</option>)}
                  </select>
                  <button type="button" disabled={saving || !transferToStaffId || selectedAssignmentIds.length === 0} onClick={() => void handleTransferAssignments()} className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 text-white rounded text-[11px] font-semibold disabled:opacity-50">
                    <ArrowRightLeft className="w-3 h-3" /> Transfer ({selectedAssignmentIds.length})
                  </button>
                </div>
              </div>
              <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
                {assignments.length === 0 && (
                  <p className="p-8 text-center text-xs text-slate-500">No students assigned yet for this filter.</p>
                )}
                {assignments.map((a) => (
                  <div key={a.id} className="px-4 py-2.5 flex items-center justify-between text-xs hover:bg-slate-50">
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={selectedAssignmentIds.includes(a.id)}
                        onChange={() =>
                          setSelectedAssignmentIds((prev) =>
                            prev.includes(a.id) ? prev.filter((id) => id !== a.id) : [...prev, a.id]
                          )
                        }
                      />
                      <div>
                        <p className="font-semibold text-slate-900">{a.first_name} {a.last_name} → <span className="text-blue-700">{a.teacher_name}</span></p>
                        <p className="text-[11px] text-slate-500">
                          {a.class_level_name} · {a.subject_name || a.learning_area_name || 'All Subjects'} · {a.assignment_role.replace(/_/g, ' ')}
                        </p>
                      </div>
                    </div>
                    <button type="button" onClick={() => void handleUnassign(a.id)} className="text-rose-600 hover:underline text-[11px] font-semibold">
                      Unassign
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: CONFIGURABLE NURSERY & PRIMARY SUBJECTS ==================== */}
      {tab === 'curriculum' && (
        <div className="space-y-6">
          {/* One-Click Cameroon Presets */}
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-blue-950">
              <strong className="flex items-center gap-1.5"><Sparkles className="w-4 h-4 text-blue-700" /> One-Click Cameroon Curriculum Packs</strong>
              <p className="mt-0.5 text-blue-800">Install 16 bilingual Nursery learning areas + 5 qualitative scales and/or 22 bilingual Primary subjects into this school without overwriting existing items.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={saving} onClick={() => void handleInstallPresets('nursery')} className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-semibold">
                Install Nursery Pack (16)
              </button>
              <button type="button" disabled={saving} onClick={() => void handleInstallPresets('primary')} className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-semibold">
                Install Primary Pack (22)
              </button>
              <button type="button" disabled={saving} onClick={() => void handleInstallPresets('all')} className="px-3 py-1.5 bg-slate-900 text-white rounded-lg text-xs font-semibold">
                Install Both Packs
              </button>
            </div>
          </div>

          <div className="flex gap-2">
            {(['nursery', 'primary', 'secondary'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => {
                  setCurrLevel(lvl);
                  setSubjectForm((p) => ({ ...p, id: '', educationLevelCode: lvl }));
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold uppercase border ${
                  currLevel === lvl ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                {lvl} Curriculum
              </button>
            ))}
          </div>

          {currLevel === 'nursery' ? (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              {/* Nursery Learning Areas */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
                <h3 className="text-sm font-bold text-slate-900">Nursery Learning Areas (Qualitative)</h3>
                <form onSubmit={handleSaveLearningArea} className="grid grid-cols-2 gap-2 text-xs">
                  <input required className="px-2.5 py-1.5 border border-slate-300 rounded-lg" placeholder="Name (EN) *" value={areaForm.name} onChange={(e) => setAreaForm((p) => ({ ...p, name: e.target.value }))} />
                  <input className="px-2.5 py-1.5 border border-slate-300 rounded-lg" placeholder="Nom (FR)" value={areaForm.nameFr} onChange={(e) => setAreaForm((p) => ({ ...p, nameFr: e.target.value }))} />
                  <input className="px-2.5 py-1.5 border border-slate-300 rounded-lg" placeholder="Category (literacy, numeracy, arts...)" value={areaForm.category} onChange={(e) => setAreaForm((p) => ({ ...p, category: e.target.value }))} />
                  <input type="number" className="px-2.5 py-1.5 border border-slate-300 rounded-lg" placeholder="Weekly Hours" value={areaForm.weeklyHours} onChange={(e) => setAreaForm((p) => ({ ...p, weeklyHours: Number(e.target.value) }))} />
                  <input className="col-span-2 px-2.5 py-1.5 border border-slate-300 rounded-lg" placeholder="Developmental description / objectives" value={areaForm.description} onChange={(e) => setAreaForm((p) => ({ ...p, description: e.target.value }))} />
                  <button type="submit" disabled={saving} className="col-span-2 py-2 bg-emerald-600 text-white rounded-lg font-semibold">
                    {areaForm.id ? 'Update Learning Area' : 'Add / Customize Learning Area'}
                  </button>
                </form>
                <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {learningAreas.map((a) => (
                    <div key={a.id} className="px-3 py-2.5 flex items-start justify-between gap-2 text-xs">
                      <div>
                        <p className="font-semibold text-slate-900">{a.name} <span className="text-slate-500 font-normal">· {a.name_fr}</span></p>
                        <p className="text-[11px] text-slate-500">{a.description || a.category} · {a.weekly_hours ?? 2} hrs/wk</p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setAreaForm({
                            id: a.school_id === 'global' ? '' : a.id,
                            code: a.code,
                            name: a.name,
                            nameFr: a.name_fr || '',
                            category: a.category || 'development',
                            weeklyHours: Number(a.weekly_hours ?? 2),
                            targetAgeGroup: a.target_age_group || '3-6 yrs',
                            description: a.description || '',
                            sortOrder: Number(a.sort_order ?? 10),
                            isCompulsory: Number(a.is_compulsory ?? 1) === 1,
                          })
                        }
                        className="text-blue-600 font-semibold shrink-0"
                      >
                        Edit
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Nursery Qualitative Indicators */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
                <h3 className="text-sm font-bold text-slate-900">Qualitative Assessment Indicators</h3>
                <form onSubmit={handleSaveScale} className="grid grid-cols-2 gap-2 text-xs">
                  <input required className="px-2.5 py-1.5 border border-slate-300 rounded-lg" placeholder="Label (EN) *" value={scaleForm.label} onChange={(e) => setScaleForm((p) => ({ ...p, label: e.target.value }))} />
                  <input className="px-2.5 py-1.5 border border-slate-300 rounded-lg" placeholder="Label (FR)" value={scaleForm.labelFr} onChange={(e) => setScaleForm((p) => ({ ...p, labelFr: e.target.value }))} />
                  <input type="number" className="px-2.5 py-1.5 border border-slate-300 rounded-lg" placeholder="Rank (1-5)" value={scaleForm.rankOrder} onChange={(e) => setScaleForm((p) => ({ ...p, rankOrder: Number(e.target.value) }))} />
                  <input className="px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono" placeholder="#059669" value={scaleForm.colorHex} onChange={(e) => setScaleForm((p) => ({ ...p, colorHex: e.target.value }))} />
                  <button type="submit" disabled={saving} className="col-span-2 py-2 bg-blue-600 text-white rounded-lg font-semibold">
                    Save Qualitative Indicator
                  </button>
                </form>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {scales.map((sc) => (
                    <div key={sc.id} className="px-3 py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-semibold text-slate-900">{sc.label} <span className="text-slate-500 font-normal">/ {sc.label_fr}</span></p>
                        <p className="text-[11px] text-slate-500">{sc.description}</p>
                      </div>
                      <button type="button" onClick={() => setScaleForm({ id: sc.school_id === 'global' ? '' : sc.id, code: sc.code, label: sc.label, labelFr: sc.label_fr || '', description: sc.description || '', colorHex: sc.color_hex || '#2563eb', rankOrder: Number(sc.rank_order ?? 3) })} className="text-blue-600 font-semibold">
                        Edit
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <form onSubmit={handleSaveSubject} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3 text-xs">
                <h3 className="text-sm font-bold text-slate-900 uppercase">{currLevel} Subject Configuration</h3>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
                  <input required className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Subject Name (EN) *" value={subjectForm.name} onChange={(e) => setSubjectForm((p) => ({ ...p, name: e.target.value }))} />
                  <input className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Nom (FR)" value={subjectForm.nameFr} onChange={(e) => setSubjectForm((p) => ({ ...p, nameFr: e.target.value }))} />
                  <input className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Code (e.g. PRI-MAT)" value={subjectForm.code} onChange={(e) => setSubjectForm((p) => ({ ...p, code: e.target.value }))} />
                  <input className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Group (Core, Languages, Sciences...)" value={subjectForm.subjectGroup} onChange={(e) => setSubjectForm((p) => ({ ...p, subjectGroup: e.target.value }))} />
                  <input type="number" step="0.5" className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Coefficient" value={subjectForm.defaultCoefficient} onChange={(e) => setSubjectForm((p) => ({ ...p, defaultCoefficient: Number(e.target.value) }))} />
                  <input type="number" className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Pass Mark %" value={subjectForm.passMarkPercentage} onChange={(e) => setSubjectForm((p) => ({ ...p, passMarkPercentage: Number(e.target.value) }))} />
                  <input type="number" className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Weekly Hours" value={subjectForm.weeklyHours} onChange={(e) => setSubjectForm((p) => ({ ...p, weeklyHours: Number(e.target.value) }))} />
                  <select className="px-3 py-2 border border-slate-300 rounded-lg bg-white" value={subjectForm.language} onChange={(e) => setSubjectForm((p) => ({ ...p, language: e.target.value }))}>
                    <option value="bilingual">Bilingual (EN &amp; FR)</option>
                    <option value="en">English</option>
                    <option value="fr">French</option>
                  </select>
                  <input className="md:col-span-4 px-3 py-2 border border-slate-300 rounded-lg" placeholder="Subject description / syllabus notes" value={subjectForm.description} onChange={(e) => setSubjectForm((p) => ({ ...p, description: e.target.value }))} />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex gap-4">
                    <label className="inline-flex items-center gap-1.5 font-medium"><input type="checkbox" checked={subjectForm.isCompulsory} onChange={(e) => setSubjectForm((p) => ({ ...p, isCompulsory: e.target.checked }))} /> Compulsory</label>
                    <label className="inline-flex items-center gap-1.5 font-medium"><input type="checkbox" checked={subjectForm.isExamSubject} onChange={(e) => setSubjectForm((p) => ({ ...p, isExamSubject: e.target.checked }))} /> Exam Subject</label>
                  </div>
                  <div className="flex gap-2">
                    {subjectForm.id && (
                      <button type="button" onClick={() => setSubjectForm((p) => ({ ...p, id: '', name: '', nameFr: '', code: '', description: '' }))} className="px-3 py-1.5 border border-slate-300 rounded-lg font-semibold">
                        Cancel Edit
                      </button>
                    )}
                    <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">
                      <Plus className="w-3.5 h-3.5" /> {subjectForm.id ? 'Update Subject' : 'Add Subject'}
                    </button>
                  </div>
                </div>
              </form>

              <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Code</th>
                      <th className="px-4 py-3">Subject (EN / FR)</th>
                      <th className="px-4 py-3">Group</th>
                      <th className="px-4 py-3 text-center">Coeff</th>
                      <th className="px-4 py-3 text-center">Hrs/Wk</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredSubjectsForCurr.length === 0 && (
                      <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-500">No subjects configured for {currLevel} yet. Click &ldquo;Install Primary Pack (22)&rdquo; above or add manually.</td></tr>
                    )}
                    {filteredSubjectsForCurr.map((sub) => (
                      <tr key={sub.id}>
                        <td className="px-4 py-2.5 font-mono text-slate-600">{sub.code}</td>
                        <td className="px-4 py-2.5">
                          <p className="font-semibold text-slate-900">{sub.name}</p>
                          <p className="text-[11px] text-slate-500">{sub.name_fr || '—'}</p>
                        </td>
                        <td className="px-4 py-2.5 text-slate-600">{sub.subject_group || sub.category}</td>
                        <td className="px-4 py-2.5 text-center font-mono">{sub.default_coefficient ?? 1}</td>
                        <td className="px-4 py-2.5 text-center font-mono">{sub.weekly_hours ?? '—'}</td>
                        <td className="px-4 py-2.5 text-[10px] uppercase font-bold text-slate-600">{sub.is_compulsory ? 'Compulsory' : 'Optional'}</td>
                        <td className="px-4 py-2.5 text-right space-x-2">
                          <button
                            type="button"
                            onClick={() =>
                              setSubjectForm({
                                id: sub.id,
                                educationLevelCode: sub.education_level_code || currLevel,
                                name: sub.name,
                                nameFr: sub.name_fr || '',
                                code: sub.code || '',
                                subjectGroup: sub.subject_group || 'Core',
                                defaultCoefficient: Number(sub.default_coefficient ?? 1),
                                passMarkPercentage: Number(sub.pass_mark_percentage ?? 50),
                                weeklyHours: Number(sub.weekly_hours ?? 2),
                                language: sub.language || 'bilingual',
                                isCompulsory: Number(sub.is_compulsory ?? 1) === 1,
                                isExamSubject: Number(sub.is_exam_subject ?? 1) === 1,
                                description: sub.description || '',
                              })
                            }
                            className="text-blue-600 font-semibold hover:underline"
                          >
                            Edit
                          </button>
                          <button type="button" onClick={() => void handleArchiveSubject(sub.id)} className="text-rose-600 font-semibold hover:underline">
                            Archive
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 3B: MULTI-SUBJECT MARKS MATRIX ==================== */}
      {tab === 'marks_entry' && (
        <div className="space-y-4">
          {/* Selector Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Multi-Subject Marks Entry Matrix</h2>
                <p className="text-xs text-slate-600">
                  Fill <span className="font-semibold text-slate-900">every offered subject</span> for <span className="font-semibold text-slate-900">every student</span> before submitting to the Vice Principal, School Secretary, Principal &amp; Exam Officer for report card generation.
                </p>
              </div>
              {sheetSubmission && (
                <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase border ${
                  sheetSubmission.status === 'approved'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : sheetSubmission.status === 'submitted'
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : 'bg-amber-50 text-amber-700 border-amber-200'
                }`}>
                  Sheet Status: {sheetSubmission.status}
                  {sheetSubmission.reportCardsCount > 0 ? ` · ${sheetSubmission.reportCardsCount} Cards Issued` : ''}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Education Level</label>
                <select
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  value={sheetFilter.level}
                  onChange={(e) => setSheetFilter((p) => ({ ...p, level: e.target.value, classLevelId: '' }))}
                >
                  <option value="nursery">Nursery (Qualitative Indicators)</option>
                  <option value="primary">Primary (Weighted /20)</option>
                  <option value="secondary">Secondary (MINESEC CA + Exam /100)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Class Level</label>
                <select
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  value={sheetFilter.classLevelId}
                  onChange={(e) => setSheetFilter((p) => ({ ...p, classLevelId: e.target.value }))}
                >
                  <option value="">Select class...</option>
                  {filteredClassesForSheet.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Academic Year</label>
                <select
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  value={sheetFilter.academicYearId}
                  onChange={(e) => {
                    const nextYear = e.target.value;
                    const firstP = academicPeriods.find((ap) => ap.academic_year_id === nextYear);
                    setSheetFilter((p) => ({ ...p, academicYearId: nextYear, periodId: firstP?.id || '' }));
                  }}
                >
                  <option value="">Select year...</option>
                  {academicYears.map((y) => (
                    <option key={y.id} value={y.id}>{y.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Term / Sequence</label>
                <select
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  value={sheetFilter.periodId}
                  onChange={(e) => setSheetFilter((p) => ({ ...p, periodId: e.target.value }))}
                >
                  <option value="">Select term...</option>
                  {filteredPeriodsForSheet.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {!sheetFilter.classLevelId || !sheetFilter.academicYearId || !sheetFilter.periodId ? (
            <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center text-xs text-slate-500">
              Select an education level, class, academic year, and term/sequence above to load every student and all offered subjects.
            </div>
          ) : sheetLoading ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
              Loading multi-subject marks matrix...
            </div>
          ) : (
            <>
              {/* Completeness Gate Bar */}
              <div className={`border rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 ${
                liveCompleteness.isComplete ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'
              }`}>
                <div className="space-y-1 flex-1 min-w-60">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className={liveCompleteness.isComplete ? 'text-emerald-800' : 'text-amber-900'}>
                      {liveCompleteness.isComplete
                        ? '100% Complete — Ready to Submit to VP & Secretary'
                        : `Incomplete: ${liveCompleteness.missingCount} subject mark(s) remaining`}
                    </span>
                    <span className="font-mono text-slate-800">
                      {liveCompleteness.filledCells} / {liveCompleteness.totalCells} ({liveCompleteness.completionPct}%)
                    </span>
                  </div>
                  <div className="h-2 bg-white/80 rounded-full overflow-hidden border border-slate-200">
                    <div
                      className={`h-full transition-all ${liveCompleteness.isComplete ? 'bg-emerald-600' : 'bg-amber-500'}`}
                      style={{ width: `${liveCompleteness.completionPct}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-700 pt-0.5">
                    <span>{sheetStudents.length} student(s) × {sheetColumns.length} {sheetFilter.level === 'nursery' ? 'learning area(s)' : 'subject(s)'}</span>
                    {dirtyCount > 0 && <span className="font-semibold text-blue-700">· {dirtyCount} unsaved change(s)</span>}
                    {liveCompleteness.missingCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowMissingDetails((v) => !v)}
                        className="underline font-semibold text-amber-900"
                      >
                        {showMissingDetails ? 'Hide missing list' : 'View missing cells'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={saving || dirtyCount === 0}
                    onClick={() => void handleSaveMarksSheet()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-slate-800"
                  >
                    <Save className="w-3.5 h-3.5" /> Save Draft{dirtyCount > 0 ? ` (${dirtyCount})` : ''}
                  </button>
                  <button
                    type="button"
                    disabled={saving || dirtyCount > 0 || !liveCompleteness.isComplete}
                    onClick={() => void handleSubmitMarksSheet()}
                    title={!liveCompleteness.isComplete ? 'Fill all subjects for every student before submitting' : dirtyCount > 0 ? 'Save Draft first' : 'Submit to VP, Secretary, Principal & Exam Officer'}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-45 text-white text-xs font-semibold"
                  >
                    <Send className="w-3.5 h-3.5" /> Submit All Marks to VP &amp; Secretary
                  </button>
                </div>
              </div>

              {showMissingDetails && liveCompleteness.missingByStudent.length > 0 && (
                <div className="bg-white border border-amber-200 rounded-xl p-4 text-xs space-y-2">
                  <p className="font-bold text-amber-900 flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4" /> Students with missing subject marks:
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-48 overflow-y-auto">
                    {liveCompleteness.missingByStudent.map((m) => (
                      <div key={m.studentId} className="bg-amber-50/70 border border-amber-100 rounded-lg px-3 py-2">
                        <p className="font-semibold text-slate-900">{m.studentName}</p>
                        <p className="text-[11px] text-amber-800">Missing ({m.missingColumns.length}): {m.missingColumns.join(', ')}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Teacher Notes */}
              <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center gap-3 text-xs">
                <label className="font-semibold text-slate-700 whitespace-nowrap">Note for VP / Secretary:</label>
                <input
                  className="flex-1 min-w-56 px-3 py-1.5 border border-slate-300 rounded-lg"
                  placeholder="Optional remark accompanying the complete class marks sheet..."
                  value={sheetNotes}
                  onChange={(e) => setSheetNotes(e.target.value)}
                />
              </div>

              {/* Spreadsheet Grid */}
              <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="sticky left-0 z-10 bg-slate-50 px-4 py-3 border-r border-slate-200 min-w-52">
                        Student / Progress
                      </th>
                      {sheetColumns.map((col) => (
                        <th key={col.id} className="px-3 py-3 border-r border-slate-100 min-w-36 align-bottom">
                          <p className="font-bold text-slate-900 leading-tight">{col.name}</p>
                          <p className="text-[9px] text-slate-500 font-normal mt-0.5">
                            {sheetFilter.level === 'nursery'
                              ? 'Qualitative'
                              : sheetFilter.level === 'primary'
                                ? `CA / Exam (Max 20)`
                                : `CA + Exam (/100) · Coef ${col.coefficient}`}
                          </p>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sheetStudents.length === 0 || sheetColumns.length === 0 ? (
                      <tr>
                        <td colSpan={Math.max(2, sheetColumns.length + 1)} className="px-4 py-8 text-center text-slate-500">
                          {sheetStudents.length === 0
                            ? 'No active students found in this class yet.'
                            : 'No subjects or learning areas configured for this class yet. Configure them in the Nursery & Primary Subjects tab.'}
                        </td>
                      </tr>
                    ) : (
                      sheetStudents.map((stu) => {
                        const rowFilled = sheetColumns.filter((c) => isSheetCellFilled(stu.id, c.id)).length;
                        const rowComplete = rowFilled === sheetColumns.length;
                        return (
                          <tr key={stu.id} className="hover:bg-slate-50/60">
                            <td className="sticky left-0 z-10 bg-white px-4 py-2.5 border-r border-slate-200">
                              <div className="flex items-center justify-between gap-2">
                                <div>
                                  <p className="font-semibold text-slate-900">{stu.fullName}</p>
                                  <p className="text-[10px] font-mono text-slate-500">{stu.admissionNumber}</p>
                                </div>
                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                                  rowComplete ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                                }`}>
                                  {rowFilled}/{sheetColumns.length}
                                </span>
                              </div>
                            </td>
                            {sheetColumns.map((col) => {
                              const key = `${stu.id}::${col.id}`;
                              const cell = sheetDraft[key] || {};
                              const filled = isSheetCellFilled(stu.id, col.id);
                              const dirty = Boolean(sheetDirtyKeys[key]);
                              const cellCls = `px-2 py-2 border-r border-slate-100 align-top ${dirty ? 'bg-blue-50/60' : !filled ? 'bg-amber-50/30' : ''}`;

                              if (sheetFilter.level === 'nursery') {
                                return (
                                  <td key={col.id} className={cellCls}>
                                    <select
                                      className="w-full px-2 py-1 border border-slate-300 rounded text-[11px] bg-white"
                                      value={cell.scaleCode || ''}
                                      onChange={(e) => updateSheetCell(stu.id, col.id, { scaleCode: e.target.value })}
                                    >
                                      <option value="">Select indicator...</option>
                                      {sheetScales.map((sc) => (
                                        <option key={sc.code} value={sc.code}>{sc.label}</option>
                                      ))}
                                    </select>
                                  </td>
                                );
                              }

                              if (sheetFilter.level === 'primary') {
                                return (
                                  <td key={col.id} className={cellCls}>
                                    <div className="flex items-center gap-1">
                                      <input
                                        type="number"
                                        min={0}
                                        max={20}
                                        step="0.5"
                                        placeholder="CA"
                                        className="w-14 px-1.5 py-1 border border-slate-300 rounded text-[11px] text-center"
                                        value={cell.caScore ?? ''}
                                        onChange={(e) => updateSheetCell(stu.id, col.id, { caScore: e.target.value })}
                                      />
                                      <input
                                        type="number"
                                        min={0}
                                        max={20}
                                        step="0.5"
                                        placeholder="Exam"
                                        className="w-14 px-1.5 py-1 border border-slate-300 rounded text-[11px] text-center font-semibold"
                                        value={cell.examScore ?? ''}
                                        onChange={(e) => updateSheetCell(stu.id, col.id, { examScore: e.target.value })}
                                      />
                                    </div>
                                  </td>
                                );
                              }

                              const secTotal =
                                cell.caScore !== '' && cell.caScore !== undefined || cell.examScore !== '' && cell.examScore !== undefined
                                  ? Math.min(100, (Number(cell.caScore) || 0) + (Number(cell.examScore) || 0))
                                  : '';
                              return (
                                <td key={col.id} className={cellCls}>
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="number"
                                      min={0}
                                      max={40}
                                      step="0.5"
                                      placeholder="CA"
                                      className="w-12 px-1 py-1 border border-slate-300 rounded text-[11px] text-center"
                                      value={cell.caScore ?? ''}
                                      onChange={(e) => updateSheetCell(stu.id, col.id, { caScore: e.target.value })}
                                    />
                                    <input
                                      type="number"
                                      min={0}
                                      max={100}
                                      step="0.5"
                                      placeholder="Ex"
                                      className="w-12 px-1 py-1 border border-slate-300 rounded text-[11px] text-center font-semibold"
                                      value={cell.examScore ?? ''}
                                      onChange={(e) => updateSheetCell(stu.id, col.id, { examScore: e.target.value })}
                                    />
                                    <span className="text-[10px] font-mono text-slate-500 w-7 text-right">
                                      {secTotal !== '' ? secTotal : '—'}
                                    </span>
                                  </div>
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* ==================== TAB 4: MARKS PROGRESS & APPROVAL ==================== */}
      {tab === 'marks_review' && (
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-[10px] uppercase text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Teacher</th>
                <th className="px-4 py-3">Level &amp; Class</th>
                <th className="px-4 py-3">Subject / Scope</th>
                <th className="px-4 py-3">Completeness</th>
                <th className="px-4 py-3">Routed To</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reviewItems.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-500">No marks submissions or active teacher allocations to audit yet.</td></tr>
              )}
              {reviewItems.map((it, idx) => (
                <tr key={it.submissionId || it.allocationId || `rev_${idx}`} className="align-top">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">{it.teacherName}</p>
                    <p className="text-[11px] font-mono text-slate-500">{it.teacherCode}</p>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-block text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border mb-1 ${LEVEL_BADGE[it.educationLevelCode] || 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                      {it.educationLevelCode}
                    </span>
                    <p className="font-medium text-slate-800">{it.classLevelName} {it.sectionName ? `· ${it.sectionName}` : ''}</p>
                    <p className="text-[10px] text-slate-500">{it.periodName}</p>
                  </td>
                  <td className="px-4 py-3">{it.subjectName}</td>
                  <td className="px-4 py-3 min-w-36">
                    {it.totalCells > 0 ? (
                      <p className="font-mono text-[11px] mb-1">{it.filledCells} / {it.totalCells} cells ({it.progressPct}%)</p>
                    ) : (
                      <p className="font-mono text-[11px] mb-1">{it.gradedStudents} / {it.expectedStudents} ({it.progressPct}%)</p>
                    )}
                    <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                      <div className={`h-full ${it.progressPct === 100 ? 'bg-emerald-500' : 'bg-amber-500'}`} style={{ width: `${it.progressPct}%` }} />
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1 max-w-44">
                      {(Array.isArray(it.forwardedToRoles) ? it.forwardedToRoles : ['vice_principal', 'school_secretary', 'principal']).slice(0, 4).map((r: string) => (
                        <span key={r} className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[9px] font-semibold uppercase">
                          {r === 'vice_principal' ? 'VP' : r === 'school_secretary' ? 'Secretary' : r === 'exam_officer' ? 'Exam Off.' : r.replace(/_/g, ' ')}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`uppercase text-[10px] font-bold ${
                      it.submissionStatus === 'approved' ? 'text-emerald-700' : it.submissionStatus === 'submitted' ? 'text-blue-700' : 'text-amber-700'
                    }`}>
                      {it.submissionStatus}
                    </span>
                    {it.reportCardsCount > 0 && (
                      <p className="text-[10px] text-emerald-700 font-semibold mt-0.5">{it.reportCardsCount} cards issued</p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right space-y-1.5">
                    {!it.submissionId || it.submissionStatus === 'returned' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSheetFilter({
                            level: it.educationLevelCode || 'secondary',
                            classLevelId: it.classLevelId || '',
                            academicYearId: it.academicYearId || '',
                            periodId: it.periodId && it.periodId !== 'ALL' ? it.periodId : '',
                          });
                          setTab('marks_entry');
                        }}
                        className="px-2.5 py-1 bg-blue-600 text-white rounded text-[11px] font-semibold"
                      >
                        Open Marks Matrix
                      </button>
                    ) : isManager && it.submissionStatus === 'submitted' ? (
                      <div className="space-y-1">
                        <input
                          className="w-40 px-2 py-1 border border-slate-300 rounded text-[11px]"
                          placeholder="Reviewer note"
                          value={reviewerNotesMap[it.submissionId] || ''}
                          onChange={(e) => setReviewerNotesMap((p) => ({ ...p, [it.submissionId]: e.target.value }))}
                        />
                        <div className="flex justify-end gap-1.5">
                          <button type="button" onClick={() => void handleDecideMarks(it.submissionId, 'approved')} className="px-2 py-1 bg-emerald-600 text-white rounded text-[11px] font-semibold">Approve</button>
                          <button type="button" onClick={() => void handleDecideMarks(it.submissionId, 'returned')} className="px-2 py-1 bg-amber-600 text-white rounded text-[11px] font-semibold">Return</button>
                        </div>
                      </div>
                    ) : isManager && it.submissionStatus === 'approved' ? (
                      <div className="flex flex-col items-end gap-1">
                        <button
                          type="button"
                          disabled={generatingSubId === it.submissionId}
                          onClick={() => void handleGenerateBatchReports(it.submissionId)}
                          className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded text-[11px] font-semibold"
                        >
                          {generatingSubId === it.submissionId ? 'Generating...' : 'Generate Report Cards'}
                        </button>
                        <span className="text-[10px] text-slate-500">Approved by {it.reviewedBy || 'Leadership'}</span>
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-500">{it.reviewedBy || '—'}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ==================== TAB 5: DIGITAL REPORT CARDS ==================== */}
      {tab === 'report_cards' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              {['', 'nursery', 'primary', 'secondary'].map((lvl) => (
                <button
                  key={lvl || 'all'}
                  type="button"
                  onClick={() => setReportLevelFilter(lvl)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                    reportLevelFilter === lvl ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  {lvl ? lvl.toUpperCase() : 'ALL LEVELS'}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => onNavigate?.('super_report_cards')} className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:underline">
              <FileText className="w-3.5 h-3.5" /> Open MINESEC Report Card Studio
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-[10px] uppercase text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Level</th>
                  <th className="px-4 py-3">Report #</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Verify Code</th>
                  <th className="px-4 py-3">Score / Mode</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredReports.length === 0 && (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-500">No digital report cards issued yet for this filter.</td></tr>
                )}
                {filteredReports.map((rc) => (
                  <tr key={`${rc.educationLevelCode}_${rc.id}`}>
                    <td className="px-4 py-3 uppercase text-[10px] font-bold">{rc.educationLevelCode}</td>
                    <td className="px-4 py-3 font-mono font-semibold">{rc.report_number}</td>
                    <td className="px-4 py-3">{rc.first_name} {rc.last_name} · <span className="text-slate-500">{rc.class_level_name}</span></td>
                    <td className="px-4 py-3 font-mono text-slate-600">{rc.verification_code}</td>
                    <td className="px-4 py-3">{rc.scoreLabel}</td>
                    <td className="px-4 py-3 uppercase text-[10px] font-bold">{rc.status}</td>
                    <td className="px-4 py-3 text-right">
                      {isManager && rc.status !== 'published' && (
                        <button type="button" onClick={() => void handlePublishReportCard(rc.educationLevelCode, rc.id)} className="px-2.5 py-1 bg-emerald-600 text-white rounded text-[11px] font-semibold">
                          Publish
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== TAB 6: MY ASSIGNED STUDENTS (TEACHER VIEW) ==================== */}
      {tab === 'my_students' && (
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">My Assigned Students</h2>
            <span className="text-[11px] text-slate-500">Medical/Allergy fields: {myCanViewMedical ? 'Visible (authorized)' : 'Masked for privacy'}</span>
          </div>
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-[10px] uppercase text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Admission #</th>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Level &amp; Class</th>
                <th className="px-4 py-3">Subject / Area</th>
                <th className="px-4 py-3">Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {myStudents.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">No students are currently assigned to your teacher profile.</td></tr>
              )}
              {myStudents.map((s) => (
                <tr key={`${s.id}_${s.subject_name || s.learning_area_name || 'all'}`}>
                  <td className="px-4 py-3 font-mono">{s.admission_number}</td>
                  <td className="px-4 py-3 font-semibold text-slate-900">{s.first_name} {s.last_name}</td>
                  <td className="px-4 py-3 uppercase text-[10px] font-bold text-slate-600">{s.assigned_level} · {s.class_level_name}</td>
                  <td className="px-4 py-3">{s.subject_name || s.learning_area_name || 'All Subjects'}</td>
                  <td className="px-4 py-3 text-slate-600">{(s.assignment_role || '').replace(/_/g, ' ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
