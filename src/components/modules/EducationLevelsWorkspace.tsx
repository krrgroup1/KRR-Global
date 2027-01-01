import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiClient } from '../../services/api/apiClient.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { InterrelatedClassPicker } from '../common/InterrelatedClassPicker.tsx';
import { ReportCardDocument } from '../reportcards/ReportCardDocument.tsx';
import { getReportCardDesignPreset } from '../reportcards/reportCardThemeResolver.ts';
import {
  AlertCircle,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  DollarSign,
  FileText,
  GraduationCap,
  HeartPulse,
  LogIn,
  LogOut,
  Plus,
  Printer,
  RefreshCw,
  Save,
  ShieldCheck,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';

export type WorkspaceMode = 'nursery' | 'primary' | 'secondary' | 'fees' | 'parent';

interface EducationLevelsWorkspaceProps {
  initialMode?: WorkspaceMode;
  onNavigate?: (tab: string) => void;
}

const ASSESSMENT_TYPES = [
  { value: 'exercise', label: 'Class Exercise' },
  { value: 'assignment', label: 'Assignment / Homework' },
  { value: 'ca', label: 'Continuous Assessment (CA)' },
  { value: 'test', label: 'Quiz / Test' },
  { value: 'midterm', label: 'Midterm Exam' },
  { value: 'term_exam', label: 'Term Examination' },
  { value: 'final_exam', label: 'Final / Promotional Exam' },
];

export const EducationLevelsWorkspace: React.FC<EducationLevelsWorkspaceProps> = ({
  initialMode = 'nursery',
  onNavigate,
}) => {
  const { currentUser, activeRole } = useAuth();
  const [mode, setMode] = useState<WorkspaceMode>(initialMode);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [enabledLevels, setEnabledLevels] = useState<any[]>([]);
  const [academicYears, setAcademicYears] = useState<any[]>([]);
  const [academicPeriods, setAcademicPeriods] = useState<any[]>([]);
  const [yearId, setYearId] = useState('');
  const [periodId, setPeriodId] = useState('');

  // Shared classes/students/fees/promotions
  const [nurseryClasses, setNurseryClasses] = useState<any[]>([]);
  const [primaryClasses, setPrimaryClasses] = useState<any[]>([]);
  const [allClasses, setAllClasses] = useState<any[]>([]);
  const [nurseryStudents, setNurseryStudents] = useState<any[]>([]);
  const [primaryStudents, setPrimaryStudents] = useState<any[]>([]);
  const [canViewMedical, setCanViewMedical] = useState(false);
  const [learningAreas, setLearningAreas] = useState<any[]>([]);
  const [scales, setScales] = useState<any[]>([]);
  const [primarySubjects, setPrimarySubjects] = useState<any[]>([]);
  const [fees, setFees] = useState<any[]>([]);
  const [promotions, setPromotions] = useState<any[]>([]);

  // Sub-tabs
  const [nurserySub, setNurserySub] = useState<'roster' | 'attendance' | 'checkins' | 'assessments' | 'reports' | 'promotions'>('roster');
  const [primarySub, setPrimarySub] = useState<'roster' | 'subjects' | 'attendance' | 'assessments' | 'results' | 'reports' | 'promotions'>('roster');

  // Registration forms
  const [nurseryReg, setNurseryReg] = useState({
    firstName: '',
    lastName: '',
    gender: 'Female',
    dateOfBirth: '',
    nationality: 'Cameroonian',
    previousSchool: '',
    classLevelId: '',
    address: '',
    allergies: '',
    medicalNotes: '',
    emergencyContact: '',
    guardianName: '',
    guardianRelationship: 'Parent',
    guardianPhone: '',
    guardianEmail: '',
    pickupName: '',
    pickupRelationship: 'Authorized Family Member',
    pickupPhone: '',
    pickupIdNumber: '',
  });
  const [primaryReg, setPrimaryReg] = useState({
    firstName: '',
    lastName: '',
    gender: 'Male',
    dateOfBirth: '',
    nationality: 'Cameroonian',
    previousSchool: '',
    previousAcademicRecords: '',
    classLevelId: '',
    address: '',
    allergies: '',
    medicalNotes: '',
    emergencyContact: '',
    guardianName: '',
    guardianRelationship: 'Parent',
    guardianPhone: '',
    guardianEmail: '',
  });
  const [bulkCsv, setBulkCsv] = useState('');
  const [showBulkImport, setShowBulkImport] = useState(false);

  // Attendance state
  const [attDate, setAttDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [attStatusMap, setAttStatusMap] = useState<Record<string, 'present' | 'absent' | 'late' | 'excused'>>({});

  // Nursery check-in/out state
  const [checkins, setCheckins] = useState<any[]>([]);
  const [checkinStudentId, setCheckinStudentId] = useState('');
  const [droppedOffBy, setDroppedOffBy] = useState('');
  const [checkoutDrafts, setCheckoutDrafts] = useState<Record<string, { name: string; rel: string; verified: boolean }>>({});

  // Nursery qualitative assessment & report card state
  const [selectedNurseryStudentId, setSelectedNurseryStudentId] = useState('');
  const [nurseryRatings, setNurseryRatings] = useState<Record<string, { scaleCode: string; comment: string }>>({});
  const [nurseryReports, setNurseryReports] = useState<any[]>([]);
  const [nurseryReportComment, setNurseryReportComment] = useState('');
  const [nurseryHeadComment, setNurseryHeadComment] = useState('');
  const [reportLang, setReportLang] = useState<'en' | 'fr' | 'bilingual'>('bilingual');
  const [printableReport, setPrintableReport] = useState<{ kind: 'nursery' | 'primary'; data: any; studentName: string } | null>(null);

  // Primary subjects, assessments, results & report cards
  const [newSubject, setNewSubject] = useState({ name: '', nameFr: '', code: '', subjectGroup: 'Core', defaultCoefficient: 1 });
  const [selectedPrimaryClassId, setSelectedPrimaryClassId] = useState('');
  const [primaryAssessForm, setPrimaryAssessForm] = useState({
    studentId: '',
    subjectId: '',
    assessmentType: 'ca',
    title: '',
    score: 0,
    maxScore: 20,
    teacherRemarks: '',
  });
  const [primaryAssessments, setPrimaryAssessments] = useState<any[]>([]);
  const [primaryResults, setPrimaryResults] = useState<any[]>([]);
  const [primaryReports, setPrimaryReports] = useState<any[]>([]);
  const [primaryReportDraft, setPrimaryReportDraft] = useState({
    studentId: '',
    conduct: 'Good',
    teacherComment: '',
    headTeacherComment: '',
    promotionDecision: 'pending',
  });

  // Promotion request draft
  const [promoDraft, setPromoDraft] = useState({
    studentId: '',
    toClassLevelId: '',
    decision: 'promoted',
    averageScore: '',
    attendanceRate: '',
    reason: '',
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
  });

  // Unified Parent children
  const [parentChildren, setParentChildren] = useState<any[]>([]);

  const showNotice = useCallback((type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
  }, []);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const isLeadershipOrCoordinator = useMemo(() => {
    const r = activeRole || currentUser?.role || '';
    return ['super_admin', 'school_admin', 'school_proprietor', 'principal', 'vice_principal', 'head_teacher'].includes(r) || r.includes('coordinator');
  }, [activeRole, currentUser?.role]);

  const loadWorkspaceBase = useCallback(async () => {
    setLoading(true);
    try {
      const levelsRes = await apiClient.get('/education/my-levels');
      const enabled = Array.isArray(levelsRes?.enabledLevels) ? levelsRes.enabledLevels : [];
      const yrs = Array.isArray(levelsRes?.academicYears) ? levelsRes.academicYears : [];
      const pds = Array.isArray(levelsRes?.academicPeriods) ? levelsRes.academicPeriods : [];
      setEnabledLevels(enabled);
      setAcademicYears(yrs);
      setAcademicPeriods(pds);
      if (!yearId && yrs.length > 0) setYearId(yrs[0].id);
      if (!periodId && pds.length > 0) setPeriodId(pds[0].id);
      const allClsRes = await apiClient.get('/education/classes').catch(() => null);
      if (Array.isArray(allClsRes?.classes)) {
        setAllClasses(allClsRes.classes);
      }
    } catch (err: any) {
      showNotice('err', err?.message || 'Unable to load authorized education levels from server.');
    } finally {
      setLoading(false);
    }
  }, [yearId, periodId, showNotice]);

  useEffect(() => {
    void loadWorkspaceBase();
  }, []);

  const loadNurseryData = useCallback(async () => {
    try {
      const [clsRes, stuRes, areaRes, sclRes, chkRes, repRes, proRes] = await Promise.all([
        apiClient.get('/education/classes?level=nursery'),
        apiClient.get('/education/students?level=nursery'),
        apiClient.get('/education/nursery/learning-areas'),
        apiClient.get('/education/nursery/scales'),
        apiClient.get(`/education/checkins?date=${encodeURIComponent(attDate)}`),
        apiClient.get('/education/nursery/report-cards'),
        apiClient.get('/education/promotions?level=nursery'),
      ]);
      const clsList = clsRes?.classes || [];
      setNurseryClasses(clsList);
      setNurseryStudents(stuRes?.students || []);
      setCanViewMedical(Boolean(stuRes?.canViewMedical));
      setLearningAreas(areaRes?.learningAreas || []);
      setScales(sclRes?.scales || []);
      setCheckins(chkRes?.checkins || []);
      setNurseryReports(repRes?.reportCards || []);
      setPromotions(proRes?.promotions || []);
      if (!nurseryReg.classLevelId && clsList.length > 0) {
        setNurseryReg((p) => ({ ...p, classLevelId: clsList[0].id }));
      }
      if (!selectedNurseryStudentId && (stuRes?.students || []).length > 0) {
        setSelectedNurseryStudentId(stuRes.students[0].id);
      }
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to load Nursery module data.');
    }
  }, [attDate, nurseryReg.classLevelId, selectedNurseryStudentId, showNotice]);

  const loadPrimaryData = useCallback(async () => {
    try {
      const [clsRes, stuRes, subRes, assRes, repRes, proRes] = await Promise.all([
        apiClient.get('/education/classes?level=primary'),
        apiClient.get('/education/students?level=primary'),
        apiClient.get('/education/subjects?level=primary'),
        apiClient.get('/education/primary/assessments'),
        apiClient.get('/education/primary/report-cards'),
        apiClient.get('/education/promotions?level=primary'),
      ]);
      const clsList = clsRes?.classes || [];
      setPrimaryClasses(clsList);
      setPrimaryStudents(stuRes?.students || []);
      setCanViewMedical(Boolean(stuRes?.canViewMedical));
      setPrimarySubjects(subRes?.subjects || []);
      setPrimaryAssessments(assRes?.assessments || []);
      setPrimaryReports(repRes?.reportCards || []);
      setPromotions(proRes?.promotions || []);
      if (!primaryReg.classLevelId && clsList.length > 0) {
        setPrimaryReg((p) => ({ ...p, classLevelId: clsList[0].id }));
      }
      if (!selectedPrimaryClassId && clsList.length > 0) {
        setSelectedPrimaryClassId(clsList[0].id);
      }
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to load Primary module data.');
    }
  }, [primaryReg.classLevelId, selectedPrimaryClassId, showNotice]);

  const loadFeesData = useCallback(async () => {
    try {
      const [feeRes, nurCls, priCls] = await Promise.all([
        apiClient.get('/education/fees'),
        apiClient.get('/education/classes?level=nursery').catch(() => ({ classes: [] })),
        apiClient.get('/education/classes?level=primary').catch(() => ({ classes: [] })),
      ]);
      setFees(feeRes?.feeStructures || []);
      setNurseryClasses(nurCls?.classes || []);
      setPrimaryClasses(priCls?.classes || []);
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to load fee structures.');
    }
  }, [showNotice]);

  const loadParentData = useCallback(async () => {
    try {
      const res = await apiClient.get('/education/parent/children');
      setParentChildren(res?.children || []);
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to load unified parent children profiles.');
    }
  }, [showNotice]);

  useEffect(() => {
    if (mode === 'nursery') void loadNurseryData();
    else if (mode === 'primary') void loadPrimaryData();
    else if (mode === 'fees') void loadFeesData();
    else if (mode === 'parent') void loadParentData();
  }, [mode]);

  const handleLoadPrimaryResults = async () => {
    if (!selectedPrimaryClassId || !yearId || !periodId) {
      return showNotice('err', 'Select a Primary class, academic year, and term period.');
    }
    setLoading(true);
    try {
      const res = await apiClient.get(
        `/education/primary/results-summary?classLevelId=${encodeURIComponent(selectedPrimaryClassId)}&academicYearId=${encodeURIComponent(yearId)}&periodId=${encodeURIComponent(periodId)}`
      );
      setPrimaryResults(res?.summaries || []);
      showNotice('ok', `Computed weighted results for ${res?.classSize ?? 0} students.`);
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to compute results summary.');
    } finally {
      setLoading(false);
    }
  };

  // Register Nursery student
  const handleRegisterNursery = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const authorizedPickups =
        nurseryReg.pickupName.trim() && nurseryReg.pickupPhone.trim()
          ? [
              {
                fullName: nurseryReg.pickupName.trim(),
                relationship: nurseryReg.pickupRelationship,
                phone: nurseryReg.pickupPhone.trim(),
                idNumber: nurseryReg.pickupIdNumber.trim(),
              },
            ]
          : [];
      const res = await apiClient.post('/education/students', {
        ...nurseryReg,
        educationLevelCode: 'nursery',
        academicYearId: yearId || undefined,
        authorizedPickups,
      });
      showNotice('ok', `Registered Nursery learner (${res?.admissionNumber}).`);
      setNurseryReg((p) => ({
        ...p,
        firstName: '',
        lastName: '',
        dateOfBirth: '',
        allergies: '',
        medicalNotes: '',
        guardianName: '',
        guardianPhone: '',
        pickupName: '',
        pickupPhone: '',
        pickupIdNumber: '',
      }));
      await loadNurseryData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to register nursery learner.');
    } finally {
      setSaving(false);
    }
  };

  // Register Primary student
  const handleRegisterPrimary = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiClient.post('/education/students', {
        ...primaryReg,
        educationLevelCode: 'primary',
        academicYearId: yearId || undefined,
      });
      showNotice('ok', `Registered Primary pupil (${res?.admissionNumber}).`);
      setPrimaryReg((p) => ({
        ...p,
        firstName: '',
        lastName: '',
        dateOfBirth: '',
        previousSchool: '',
        previousAcademicRecords: '',
        allergies: '',
        medicalNotes: '',
        guardianName: '',
        guardianPhone: '',
      }));
      await loadPrimaryData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to register primary pupil.');
    } finally {
      setSaving(false);
    }
  };

  // Bulk import Primary CSV
  const handleBulkImportPrimary = async () => {
    const lines = bulkCsv
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.length) return showNotice('err', 'Paste at least one CSV line.');
    const students = lines.map((line) => {
      const [firstName, lastName, dateOfBirth, gender, classLevelId] = line.split(',').map((s) => s.trim());
      return {
        firstName,
        lastName,
        dateOfBirth,
        gender: gender || 'Unspecified',
        classLevelId: classLevelId || primaryReg.classLevelId,
      };
    });
    setSaving(true);
    try {
      const res = await apiClient.post('/education/students/bulk-import', {
        educationLevelCode: 'primary',
        academicYearId: yearId || undefined,
        students,
      });
      showNotice('ok', `Imported ${res?.imported ?? 0} pupils (${res?.failed ?? 0} failed).`);
      if (res?.imported > 0) setBulkCsv('');
      await loadPrimaryData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Bulk import failed.');
    } finally {
      setSaving(false);
    }
  };

  // Record attendance
  const handleSaveAttendance = async (students: any[]) => {
    const entries = students.map((s) => ({
      studentId: s.id,
      classSectionId: s.current_section_id || '',
      status: attStatusMap[s.id] || 'present',
    }));
    if (!entries.length) return showNotice('err', 'No learners available in roster.');
    setSaving(true);
    try {
      const res = await apiClient.post('/education/attendance', {
        attendanceDate: attDate,
        entries,
      });
      showNotice('ok', `Saved attendance for ${res?.recorded ?? 0} learners (${attDate}).`);
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to save attendance.');
    } finally {
      setSaving(false);
    }
  };

  // Nursery check-in & check-out
  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkinStudentId) return showNotice('err', 'Select a learner to check in.');
    setSaving(true);
    try {
      const res = await apiClient.post('/education/checkins/in', {
        studentId: checkinStudentId,
        droppedOffBy,
        educationLevelCode: 'nursery',
      });
      setDroppedOffBy('');
      showNotice('ok', `Check-in recorded at ${res?.checkInTime}.`);
      await loadNurseryData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to record check-in.');
    } finally {
      setSaving(false);
    }
  };

  const handleCheckOut = async (checkinId: string) => {
    const d = checkoutDrafts[checkinId];
    if (!d?.name?.trim()) return showNotice('err', 'Enter the name of the authorized person collecting the child.');
    setSaving(true);
    try {
      const res = await apiClient.post('/education/checkins/out', {
        checkinId,
        collectedByName: d.name.trim(),
        collectedByRelationship: d.rel || 'Parent',
        idVerified: Boolean(d.verified),
      });
      showNotice('ok', `Safe collection logged at ${res?.checkOutTime}.`);
      await loadNurseryData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to record check-out.');
    } finally {
      setSaving(false);
    }
  };

  // Nursery qualitative assessments
  const handleSaveNurseryAssessments = async () => {
    if (!selectedNurseryStudentId || !yearId || !periodId) {
      return showNotice('err', 'Select student, academic year, and term period.');
    }
    const entries = (Object.entries(nurseryRatings) as Array<[string, { scaleCode: string; comment: string }]>)
      .filter(([, val]) => Boolean(val?.scaleCode))
      .map(([learningAreaId, val]) => {
        const sc = scales.find((x) => x.code === val.scaleCode);
        return {
          learningAreaId,
          scaleCode: val.scaleCode,
          scaleLabel: sc?.label || val.scaleCode,
          teacherComment: val.comment || '',
        };
      });
    if (!entries.length) return showNotice('err', 'Select at least one qualitative indicator before saving.');
    setSaving(true);
    try {
      const stu = nurseryStudents.find((s) => s.id === selectedNurseryStudentId);
      const res = await apiClient.post('/education/nursery/assessments', {
        studentId: selectedNurseryStudentId,
        classLevelId: stu?.current_class_level_id || '',
        classSectionId: stu?.current_section_id || '',
        academicYearId: yearId,
        periodId,
        entries,
      });
      showNotice('ok', `Saved ${res?.saved ?? 0} qualitative learning area observations.`);
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to save nursery assessments.');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateNurseryReport = async () => {
    if (!selectedNurseryStudentId || !yearId || !periodId) {
      return showNotice('err', 'Select a learner, academic year, and period.');
    }
    setSaving(true);
    try {
      const res = await apiClient.post('/education/nursery/report-cards/generate', {
        studentId: selectedNurseryStudentId,
        academicYearId: yearId,
        periodId,
        languageMode: reportLang,
        teacherComment: nurseryReportComment,
        headTeacherComment: nurseryHeadComment,
      });
      const stu = nurseryStudents.find((s) => s.id === selectedNurseryStudentId);
      showNotice('ok', `Issued Nursery Report Card ${res?.reportNumber} (Code: ${res?.verificationCode}).`);
      setPrintableReport({
        kind: 'nursery',
        data: { ...res, language_mode: reportLang, teacher_comment: nurseryReportComment, head_teacher_comment: nurseryHeadComment },
        studentName: stu ? `${stu.first_name} ${stu.last_name}` : selectedNurseryStudentId,
      });
      await loadNurseryData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to generate Nursery report card.');
    } finally {
      setSaving(false);
    }
  };

  // Primary subjects, assessments & report cards
  const handleAddPrimarySubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubject.name.trim()) return;
    setSaving(true);
    try {
      await apiClient.post('/education/subjects', { ...newSubject, educationLevelCode: 'primary', language: 'bilingual' });
      setNewSubject({ name: '', nameFr: '', code: '', subjectGroup: 'Core', defaultCoefficient: 1 });
      showNotice('ok', 'Primary subject added.');
      await loadPrimaryData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to add subject.');
    } finally {
      setSaving(false);
    }
  };

  const handleRecordPrimaryAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!primaryAssessForm.studentId || !primaryAssessForm.subjectId || !yearId || !periodId) {
      return showNotice('err', 'Student, subject, academic year, and period are required.');
    }
    setSaving(true);
    try {
      const stu = primaryStudents.find((s) => s.id === primaryAssessForm.studentId);
      await apiClient.post('/education/primary/assessments', {
        ...primaryAssessForm,
        classLevelId: stu?.current_class_level_id || selectedPrimaryClassId,
        classSectionId: stu?.current_section_id || '',
        academicYearId: yearId,
        periodId,
      });
      setPrimaryAssessForm((p) => ({ ...p, title: '', score: 0, teacherRemarks: '' }));
      showNotice('ok', 'Primary assessment score recorded.');
      await loadPrimaryData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to record assessment.');
    } finally {
      setSaving(false);
    }
  };

  const handleGeneratePrimaryReport = async () => {
    if (!primaryReportDraft.studentId || !selectedPrimaryClassId || !yearId || !periodId) {
      return showNotice('err', 'Select class, pupil, academic year, and period.');
    }
    setSaving(true);
    try {
      const res = await apiClient.post('/education/primary/report-cards/generate', {
        ...primaryReportDraft,
        classLevelId: selectedPrimaryClassId,
        academicYearId: yearId,
        periodId,
        languageMode: reportLang,
      });
      const stu = primaryStudents.find((s) => s.id === primaryReportDraft.studentId);
      showNotice('ok', `Issued Primary Report Card ${res?.reportNumber} (Avg: ${res?.averageScore}/20).`);
      setPrintableReport({
        kind: 'primary',
        data: { ...res, language_mode: reportLang, ...primaryReportDraft },
        studentName: stu ? `${stu.first_name} ${stu.last_name}` : primaryReportDraft.studentId,
      });
      await loadPrimaryData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to generate Primary report card.');
    } finally {
      setSaving(false);
    }
  };

  // Promotion requests & approvals
  const handleRequestPromotion = async (e: React.FormEvent, level: 'nursery' | 'primary') => {
    e.preventDefault();
    if (!promoDraft.studentId) return showNotice('err', 'Select a student.');
    setSaving(true);
    try {
      const res = await apiClient.post('/education/promotions/request', promoDraft);
      showNotice('ok', `Promotion request submitted (${res?.evaluation?.recommendedDecision || 'pending review'}).`);
      setPromoDraft({ studentId: '', toClassLevelId: '', decision: 'promoted', averageScore: '', attendanceRate: '', reason: '' });
      if (level === 'nursery') await loadNurseryData();
      else await loadPrimaryData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to submit promotion request.');
    } finally {
      setSaving(false);
    }
  };

  const handleDecidePromotion = async (id: string, status: 'approved' | 'rejected', level: 'nursery' | 'primary') => {
    setSaving(true);
    try {
      await apiClient.post(`/education/promotions/${encodeURIComponent(id)}/decide`, { status });
      showNotice('ok', `Promotion ${status}.`);
      if (level === 'nursery') await loadNurseryData();
      else await loadPrimaryData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to finalize promotion.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateFee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feeDraft.name.trim() || !feeDraft.classLevelId) return showNotice('err', 'Name and class are required.');
    setSaving(true);
    try {
      await apiClient.post('/education/fees', feeDraft);
      setFeeDraft((p) => ({ ...p, name: '', tuitionAmount: 0, mealsFee: 0, materialsFee: 0 }));
      showNotice('ok', 'Fee structure published.');
      await loadFeesData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to publish fee structure.');
    } finally {
      setSaving(false);
    }
  };

  const allSections = useMemo(
    () => allClasses.flatMap((c: any) => (Array.isArray(c.streams) ? c.streams : [])),
    [allClasses]
  );
  const combinedClasses = useMemo(() => {
    if (allClasses.length > 0) return allClasses;
    return [...nurseryClasses, ...primaryClasses];
  }, [allClasses, nurseryClasses, primaryClasses]);
  const levelClassesForFee = combinedClasses.filter((c: any) => (c.education_level_code || 'secondary') === feeDraft.educationLevelCode);

  // Full multi-page ReportCardDocument overlay (exact same infrastructure as Secondary, with distinct Nursery & Primary designs)
  if (printableReport) {
    const r = printableReport.data;
    const isNursery = printableReport.kind === 'nursery';
    const preset = getReportCardDesignPreset(isNursery ? 'nursery' : 'primary');
    const langMode = r.language_mode || r.languageMode || 'bilingual';
    const normalizedResults = isNursery
      ? (r.items || []).map((it: any) => ({
          subjectCode: it.area_code || 'DEV',
          subjectName: it.area_name || it.learning_area_id,
          subjectNameFr: it.area_name_fr || '',
          coefficient: 1,
          isQualitative: true,
          scaleCode: it.scale_code || 'DV',
          scaleLabel: it.scale_label || it.scale_code || 'Developing',
          gradeLetter: it.scale_code || 'DV',
          competencyRemark: it.scale_label || it.scale_code || 'Developing',
          remarks: it.teacher_comment || it.observation || '',
        }))
      : (r.subjects || []).map((s: any) => ({
          subjectCode: 'PRI',
          subjectName: s.subjectName,
          subjectNameFr: s.subjectNameFr || '',
          coefficient: Number(s.coeff || 1),
          caScore: s.caAverage,
          examScore: s.examAverage,
          totalScore: s.totalOutOf20,
          normalizedMark: s.totalOutOf20,
          maxScore: 20,
          percentage: Math.round((Number(s.totalOutOf20 || 0) / 20) * 1000) / 10,
          gradeLetter: s.grade,
          competencyRemark: s.remark,
          remarks: s.remark,
        }));

    const normalizedReportCard = {
      id: r.issuedReportCardId || r.id,
      verificationCode: r.verificationCode || r.verification_code || r.reportNumber || r.report_number,
      studentName: printableReport.studentName,
      admissionNumber: r.admissionNumber || r.admission_number || r.reportNumber || r.report_number || '',
      classLevelName: r.classLevelName || r.class_level_name || (isNursery ? 'Nursery' : 'Primary'),
      sectionName: r.sectionName || r.section_name || '',
      academicYearName: r.academicYearName || r.academic_year_id || '',
      periodName: r.periodName || r.period_id || '',
      language: langMode,
      weightedAverage: Number(r.averageScore ?? r.average_score ?? 0),
      classPositionLabel: isNursery ? 'Qualitative' : (r.classPositionLabel || 'Verified'),
      promotionDecision: r.promotionDecision || r.promotion_decision || (isNursery ? 'Progressing Well' : 'Pending'),
      classTeacherComment: r.teacher_comment || r.teacherComment || '',
      principalRemark: r.head_teacher_comment || r.headTeacherComment || '',
      conductRemark: r.conduct || (isNursery ? 'Positive early childhood growth' : 'Good'),
      attendanceSnapshot: r.attendanceSummary || { present: 0, absent: 0, late: 0 },
      workflowStatus: r.status || 'issued',
      version: 1,
      templateSnapshot: {
        designVariant: preset.variant,
        educationLevelCode: isNursery ? 'nursery' : 'primary',
        primaryColor: preset.primaryColor,
        accentColor: preset.accentColor,
        badgeEn: preset.badgeEn,
        badgeFr: preset.badgeFr,
        showLogo: true,
        showMotto: true,
        showQrCode: true,
        showConduct: true,
        showClassPosition: !isNursery,
        maxMarkScale: 20,
        includedPages: ['front_cover', 'academic_evaluation', 'grading_reference', 'conduct_and_signatures', 'back_cover'],
        pageOrder: ['front_cover', 'academic_evaluation', 'grading_reference', 'conduct_and_signatures', 'back_cover'],
      },
      resultsSnapshot: normalizedResults,
      gradingScaleSnapshot: { maxMark: 20, name: isNursery ? 'Nursery Qualitative Scale' : 'Primary /20 Grading Scale' },
    };

    const issuedId = r.issuedReportCardId || (String(r.id || '').startsWith('irc_') ? r.id : null);

    return (
      <div className="p-4 sm:p-6 max-w-5xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4 print:hidden">
          <button
            type="button"
            onClick={() => setPrintableReport(null)}
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            ← Back to Workspace
          </button>
          <div className="flex flex-wrap items-center gap-2">
            {issuedId && (
              <>
                <a
                  href={`/api/report-cards/${encodeURIComponent(issuedId)}/export/pdf`}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <FileText className="w-4 h-4" /> Official PDF
                </a>
                <a
                  href={`/api/report-cards/${encodeURIComponent(issuedId)}/export/docx`}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <FileText className="w-4 h-4" /> Word (.docx)
                </a>
              </>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
            >
              <Printer className="w-4 h-4" /> Print / Save as PDF (A4)
            </button>
          </div>
        </div>

        <ReportCardDocument
          reportCard={normalizedReportCard}
          language={langMode === 'fr' || langMode === 'en' ? langMode : 'bilingual'}
        />
      </div>
    );
  }

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              {mode === 'nursery'
                ? 'Nursery Education Management'
                : mode === 'primary'
                  ? 'Primary Education Management'
                  : mode === 'secondary'
                    ? 'Secondary Education (MINESEC Preserved)'
                    : mode === 'fees'
                      ? 'Multi-Level Fee Structures'
                      : 'Unified Parent Portal (All Levels)'}
            </h1>
            <p className="text-xs text-slate-600 mt-0.5">
              {enabledLevels.length > 0
                ? `Enabled levels for this school: ${enabledLevels.map((l) => l.name).join(' · ')}`
                : 'Live multi-level workspace strictly enforced by school assignment and role scopes.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {academicYears.length > 0 && (
            <select className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white" value={yearId} onChange={(e) => setYearId(e.target.value)}>
              {academicYears.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name}
                </option>
              ))}
            </select>
          )}
          {academicPeriods.length > 0 && (
            <select className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white" value={periodId} onChange={(e) => setPeriodId(e.target.value)}>
              {academicPeriods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => {
              void loadWorkspaceBase();
              if (mode === 'nursery') void loadNurseryData();
              else if (mode === 'primary') void loadPrimaryData();
              else if (mode === 'fees') void loadFeesData();
              else if (mode === 'parent') void loadParentData();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-semibold text-slate-700"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="bg-white border border-slate-200 rounded-xl p-1.5 flex flex-wrap gap-1 shadow-sm">
        {(
          [
            { id: 'nursery', label: 'Nursery' },
            { id: 'primary', label: 'Primary' },
            { id: 'secondary', label: 'Secondary (MINESEC)' },
            { id: 'fees', label: 'Level Fees' },
            { id: 'parent', label: 'Unified Parent View' },
          ] as Array<{ id: WorkspaceMode; label: string }>
        ).map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMode(m.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              mode === m.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {notice && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs flex items-center justify-between gap-2 ${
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

      {/* ==================== NURSERY MODE ==================== */}
      {mode === 'nursery' && (
        <div className="space-y-5">
          {onNavigate && (
            <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-amber-900">Full Secondary-Parity Tools (Nursery Enabled):</span>
              <div className="flex flex-wrap gap-1.5">
                {([
                  ['mod_students', 'Student Directory'],
                  ['mod_marks_entry', 'Enter All Marks (/100)'],
                  ['mod_results', 'Live Results & GPA'],
                  ['super_report_cards', 'Report Card Studio'],
                  ['mod_virtual_classroom', 'Virtual Classroom'],
                  ['ops_examinations', 'Examinations'],
                  ['ops_timetable', 'Timetable'],
                ] as const).map(([target, label]) => (
                  <button
                    key={target}
                    type="button"
                    onClick={() => onNavigate(target)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 font-semibold"
                  >
                    {label} <ArrowRight className="w-3 h-3" />
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['roster', 'Roster & Registration', Users],
                ['attendance', 'Daily Attendance', ClipboardCheck],
                ['checkins', 'Safe Check-In / Out', ShieldCheck],
                ['assessments', 'Qualitative Assessments', BookOpen],
                ['reports', 'Nursery Report Cards', Award],
                ['promotions', 'Promotions Queue', UserCheck],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setNurserySub(id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                  nurserySub === id
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {label}
              </button>
            ))}
          </div>

          {nurserySub === 'roster' && (
            <div className="space-y-5">
              <form onSubmit={handleRegisterNursery} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900">Register Nursery Learner</h2>
                  <span className="text-[11px] text-slate-500 flex items-center gap-1">
                    <HeartPulse className="w-3.5 h-3.5 text-rose-500" />
                    Medical/Allergy fields are restricted on backend to authorized staff &amp; parents.
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                  <input required className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="First Name *" value={nurseryReg.firstName} onChange={(e) => setNurseryReg((p) => ({ ...p, firstName: e.target.value }))} />
                  <input required className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Last Name *" value={nurseryReg.lastName} onChange={(e) => setNurseryReg((p) => ({ ...p, lastName: e.target.value }))} />
                  <input required type="date" className="px-3 py-2 border border-slate-300 rounded-lg" value={nurseryReg.dateOfBirth} onChange={(e) => setNurseryReg((p) => ({ ...p, dateOfBirth: e.target.value }))} />
                  <select className="px-3 py-2 border border-slate-300 rounded-lg bg-white" value={nurseryReg.gender} onChange={(e) => setNurseryReg((p) => ({ ...p, gender: e.target.value }))}>
                    <option>Female</option>
                    <option>Male</option>
                  </select>
                  <select required className="px-3 py-2 border border-slate-300 rounded-lg bg-white" value={nurseryReg.classLevelId} onChange={(e) => setNurseryReg((p) => ({ ...p, classLevelId: e.target.value }))}>
                    <option value="">Select Nursery Class *</option>
                    {nurseryClasses.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                  <input className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Nationality" value={nurseryReg.nationality} onChange={(e) => setNurseryReg((p) => ({ ...p, nationality: e.target.value }))} />
                  <input className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Allergies (restricted)" value={nurseryReg.allergies} onChange={(e) => setNurseryReg((p) => ({ ...p, allergies: e.target.value }))} />
                  <input className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Medical Notes (restricted)" value={nurseryReg.medicalNotes} onChange={(e) => setNurseryReg((p) => ({ ...p, medicalNotes: e.target.value }))} />
                  <input className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Parent / Guardian Name" value={nurseryReg.guardianName} onChange={(e) => setNurseryReg((p) => ({ ...p, guardianName: e.target.value }))} />
                  <input className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Parent Phone" value={nurseryReg.guardianPhone} onChange={(e) => setNurseryReg((p) => ({ ...p, guardianPhone: e.target.value }))} />
                  <input className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Authorized Pickup Name" value={nurseryReg.pickupName} onChange={(e) => setNurseryReg((p) => ({ ...p, pickupName: e.target.value }))} />
                  <input className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Authorized Pickup Phone" value={nurseryReg.pickupPhone} onChange={(e) => setNurseryReg((p) => ({ ...p, pickupPhone: e.target.value }))} />
                </div>
                <div className="flex justify-end">
                  <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold">
                    <Plus className="w-3.5 h-3.5" /> Enroll Nursery Learner
                  </button>
                </div>
              </form>

              <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Admission #</th>
                      <th className="px-4 py-3">Learner</th>
                      <th className="px-4 py-3">Class</th>
                      <th className="px-4 py-3">Allergies / Medical ({canViewMedical ? 'Visible' : 'Masked'})</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {nurseryStudents.length === 0 && (
                      <tr><td colSpan={4} className="px-4 py-8 text-center text-slate-500">No nursery learners enrolled yet.</td></tr>
                    )}
                    {nurseryStudents.map((s) => (
                      <tr key={s.id}>
                        <td className="px-4 py-3 font-mono text-slate-700">{s.admission_number}</td>
                        <td className="px-4 py-3 font-semibold text-slate-900">{s.first_name} {s.last_name}</td>
                        <td className="px-4 py-3 text-slate-600">{s.class_level_name || s.current_class_level_id}</td>
                        <td className="px-4 py-3 text-slate-600">{s.allergies || s.medical_notes || 'None recorded'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {nurserySub === 'attendance' && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-bold text-slate-900">Nursery Daily Attendance</h2>
                <div className="flex items-center gap-2 text-xs">
                  <input type="date" className="px-3 py-1.5 border border-slate-300 rounded-lg" value={attDate} onChange={(e) => setAttDate(e.target.value)} />
                  <button type="button" disabled={saving} onClick={() => void handleSaveAttendance(nurseryStudents)} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white rounded-lg font-semibold">
                    <Save className="w-3.5 h-3.5" /> Save Register
                  </button>
                </div>
              </div>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {nurseryStudents.length === 0 && <p className="p-6 text-center text-xs text-slate-500">Enroll nursery learners first.</p>}
                {nurseryStudents.map((s) => (
                  <div key={s.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900">{s.first_name} {s.last_name} <span className="font-mono text-slate-400">{s.admission_number}</span></span>
                    <select
                      className="px-2.5 py-1 border border-slate-300 rounded bg-white"
                      value={attStatusMap[s.id] || 'present'}
                      onChange={(e) => setAttStatusMap((p) => ({ ...p, [s.id]: e.target.value as any }))}
                    >
                      <option value="present">Present</option>
                      <option value="absent">Absent</option>
                      <option value="late">Late</option>
                      <option value="excused">Excused</option>
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}

          {nurserySub === 'checkins' && (
            <div className="space-y-4">
              <form onSubmit={handleCheckIn} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-wrap items-end gap-3 text-xs">
                <div className="flex-1 min-w-48">
                  <label className="block font-semibold text-slate-700 mb-1">Child</label>
                  <select className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" value={checkinStudentId} onChange={(e) => setCheckinStudentId(e.target.value)}>
                    <option value="">Select Nursery Learner...</option>
                    {nurseryStudents.map((s) => (
                      <option key={s.id} value={s.id}>{s.first_name} {s.last_name}</option>
                    ))}
                  </select>
                </div>
                <div className="flex-1 min-w-48">
                  <label className="block font-semibold text-slate-700 mb-1">Dropped Off By</label>
                  <input className="w-full px-3 py-2 border border-slate-300 rounded-lg" placeholder="Parent / Guardian Name" value={droppedOffBy} onChange={(e) => setDroppedOffBy(e.target.value)} />
                </div>
                <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white rounded-lg font-semibold">
                  <LogIn className="w-3.5 h-3.5" /> Record Drop-Off
                </button>
              </form>

              <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Child</th>
                      <th className="px-4 py-3">Check-In</th>
                      <th className="px-4 py-3">Check-Out / Safe Collection</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {checkins.length === 0 && (
                      <tr><td colSpan={3} className="px-4 py-8 text-center text-slate-500">No check-ins recorded for {attDate}.</td></tr>
                    )}
                    {checkins.map((c) => {
                      const d = checkoutDrafts[c.id] || { name: '', rel: 'Parent', verified: false };
                      return (
                        <tr key={c.id}>
                          <td className="px-4 py-3 font-semibold text-slate-900">{c.first_name} {c.last_name}</td>
                          <td className="px-4 py-3 text-slate-600">{c.check_in_time} · {c.dropped_off_by || 'Recorded'}</td>
                          <td className="px-4 py-3">
                            {c.check_out_time ? (
                              <span className="text-emerald-700 font-semibold">
                                Out {c.check_out_time} · {c.collected_by_name} ({c.id_verified ? 'ID Verified' : 'Unverified'})
                              </span>
                            ) : (
                              <div className="flex flex-wrap items-center gap-2">
                                <input className="px-2 py-1 border border-slate-300 rounded text-xs" placeholder="Collected by name" value={d.name} onChange={(e) => setCheckoutDrafts((p) => ({ ...p, [c.id]: { ...d, name: e.target.value } }))} />
                                <label className="inline-flex items-center gap-1 text-[11px]">
                                  <input type="checkbox" checked={d.verified} onChange={(e) => setCheckoutDrafts((p) => ({ ...p, [c.id]: { ...d, verified: e.target.checked } }))} /> ID Verified
                                </label>
                                <button type="button" onClick={() => void handleCheckOut(c.id)} className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 text-white rounded text-[11px] font-semibold">
                                  <LogOut className="w-3 h-3" /> Check Out
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {nurserySub === 'assessments' && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Qualitative Developmental Assessment</h2>
                  <p className="text-xs text-slate-500">Nursery uses qualitative indicators only — never numeric exam marks.</p>
                </div>
                <select className="px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs" value={selectedNurseryStudentId} onChange={(e) => setSelectedNurseryStudentId(e.target.value)}>
                  <option value="">Select Nursery Learner...</option>
                  {nurseryStudents.map((s) => (
                    <option key={s.id} value={s.id}>{s.first_name} {s.last_name}</option>
                  ))}
                </select>
              </div>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {learningAreas.map((area) => {
                  const cur = nurseryRatings[area.id] || { scaleCode: '', comment: '' };
                  return (
                    <div key={area.id} className="p-3 grid grid-cols-1 md:grid-cols-3 gap-2 items-center text-xs">
                      <div>
                        <p className="font-semibold text-slate-900">{area.name}</p>
                        <p className="text-[11px] text-slate-500">{area.name_fr}</p>
                      </div>
                      <select
                        className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        value={cur.scaleCode}
                        onChange={(e) => setNurseryRatings((p) => ({ ...p, [area.id]: { ...cur, scaleCode: e.target.value } }))}
                      >
                        <option value="">Select Qualitative Indicator...</option>
                        {scales.map((sc) => (
                          <option key={sc.code} value={sc.code}>
                            {sc.label} {sc.label_fr ? `/ ${sc.label_fr}` : ''}
                          </option>
                        ))}
                      </select>
                      <input
                        className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
                        placeholder="Observation comment (optional)"
                        value={cur.comment}
                        onChange={(e) => setNurseryRatings((p) => ({ ...p, [area.id]: { ...cur, comment: e.target.value } }))}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="flex justify-end">
                <button type="button" disabled={saving} onClick={() => void handleSaveNurseryAssessments()} className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white rounded-lg text-xs font-semibold">
                  <Save className="w-3.5 h-3.5" /> Save Developmental Observations
                </button>
              </div>
            </div>
          )}

          {nurserySub === 'reports' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3 text-xs">
                <h2 className="text-sm font-bold text-slate-900">Generate Printable Nursery Report Card (A4)</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <select className="px-3 py-2 border border-slate-300 rounded-lg bg-white" value={selectedNurseryStudentId} onChange={(e) => setSelectedNurseryStudentId(e.target.value)}>
                    <option value="">Select Nursery Learner...</option>
                    {nurseryStudents.map((s) => (
                      <option key={s.id} value={s.id}>{s.first_name} {s.last_name}</option>
                    ))}
                  </select>
                  <select className="px-3 py-2 border border-slate-300 rounded-lg bg-white" value={reportLang} onChange={(e) => setReportLang(e.target.value as any)}>
                    <option value="bilingual">Bilingual (EN &amp; FR)</option>
                    <option value="en">English Only</option>
                    <option value="fr">French Only</option>
                  </select>
                  <textarea rows={2} className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Teacher Comment" value={nurseryReportComment} onChange={(e) => setNurseryReportComment(e.target.value)} />
                  <textarea rows={2} className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Head Teacher Comment" value={nurseryHeadComment} onChange={(e) => setNurseryHeadComment(e.target.value)} />
                </div>
                <div className="flex justify-end">
                  <button type="button" disabled={saving} onClick={() => void handleGenerateNurseryReport()} className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white rounded-lg font-semibold">
                    <FileText className="w-3.5 h-3.5" /> Generate &amp; Preview A4 Report
                  </button>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Report #</th>
                      <th className="px-4 py-3">Verification Code</th>
                      <th className="px-4 py-3">Language</th>
                      <th className="px-4 py-3 text-right">Preview</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {nurseryReports.map((rep) => (
                      <tr key={rep.id}>
                        <td className="px-4 py-3 font-mono font-semibold">{rep.report_number}</td>
                        <td className="px-4 py-3 font-mono text-slate-600">{rep.verification_code}</td>
                        <td className="px-4 py-3 uppercase">{rep.language_mode}</td>
                        <td className="px-4 py-3 text-right">
                          <button type="button" onClick={() => setPrintableReport({ kind: 'nursery', data: rep, studentName: rep.student_id })} className="text-blue-600 font-semibold hover:underline">
                            Open A4 Print View
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {nurserySub === 'promotions' && (
            <PromotionPanel
              level="nursery"
              students={nurseryStudents}
              classes={combinedClasses}
              sections={allSections}
              promotions={promotions}
              promoDraft={promoDraft}
              setPromoDraft={setPromoDraft}
              onRequest={(e) => void handleRequestPromotion(e, 'nursery')}
              onDecide={(id, st) => void handleDecidePromotion(id, st, 'nursery')}
              canApprove={isLeadershipOrCoordinator}
              saving={saving}
            />
          )}
        </div>
      )}

      {/* ==================== PRIMARY MODE ==================== */}
      {mode === 'primary' && (
        <div className="space-y-5">
          {onNavigate && (
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-emerald-900">Full Secondary-Parity Tools (Primary Enabled):</span>
              <div className="flex flex-wrap gap-1.5">
                {([
                  ['mod_students', 'Student Directory'],
                  ['mod_marks_entry', 'Enter All Marks (/100)'],
                  ['mod_results', 'Live Results & GPA'],
                  ['super_report_cards', 'Report Card Studio'],
                  ['mod_virtual_classroom', 'Virtual Classroom'],
                  ['ops_examinations', 'Examinations'],
                  ['ops_timetable', 'Timetable'],
                ] as const).map(([target, label]) => (
                  <button
                    key={target}
                    type="button"
                    onClick={() => onNavigate(target)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-900 hover:bg-emerald-100 font-semibold"
                  >
                    {label} <ArrowRight className="w-3 h-3" />
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['roster', 'Roster & Bulk Import', Users],
                ['subjects', 'Subjects (14 Default)', BookOpen],
                ['attendance', 'Attendance', ClipboardCheck],
                ['assessments', 'Assessments & Exams', FileText],
                ['results', 'Weighted Results', Award],
                ['reports', 'Primary Report Cards', Printer],
                ['promotions', 'Promotions Queue', UserCheck],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setPrimarySub(id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                  primarySub === id
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {label}
              </button>
            ))}
          </div>

          {primarySub === 'roster' && (
            <div className="space-y-5">
              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900">Register Primary Pupil</h2>
                  <button type="button" onClick={() => setShowBulkImport(!showBulkImport)} className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600">
                    <Upload className="w-3.5 h-3.5" /> {showBulkImport ? 'Hide Bulk CSV Import' : 'Bulk CSV Import'}
                  </button>
                </div>

                {showBulkImport && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2 text-xs">
                    <p className="font-semibold text-slate-700">Paste CSV lines: <code>firstName,lastName,dateOfBirth(YYYY-MM-DD),gender,classLevelId</code></p>
                    <textarea rows={4} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-[11px] bg-white" placeholder="Amina,Bello,2017-05-12,Female," value={bulkCsv} onChange={(e) => setBulkCsv(e.target.value)} />
                    <button type="button" disabled={saving} onClick={() => void handleBulkImportPrimary()} className="px-3 py-1.5 bg-slate-900 text-white rounded-lg font-semibold">
                      Import Pupils
                    </button>
                  </div>
                )}

                <form onSubmit={handleRegisterPrimary} className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                  <input required className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="First Name *" value={primaryReg.firstName} onChange={(e) => setPrimaryReg((p) => ({ ...p, firstName: e.target.value }))} />
                  <input required className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Last Name *" value={primaryReg.lastName} onChange={(e) => setPrimaryReg((p) => ({ ...p, lastName: e.target.value }))} />
                  <input required type="date" className="px-3 py-2 border border-slate-300 rounded-lg" value={primaryReg.dateOfBirth} onChange={(e) => setPrimaryReg((p) => ({ ...p, dateOfBirth: e.target.value }))} />
                  <select className="px-3 py-2 border border-slate-300 rounded-lg bg-white" value={primaryReg.gender} onChange={(e) => setPrimaryReg((p) => ({ ...p, gender: e.target.value }))}>
                    <option>Male</option>
                    <option>Female</option>
                  </select>
                  <select required className="px-3 py-2 border border-slate-300 rounded-lg bg-white" value={primaryReg.classLevelId} onChange={(e) => setPrimaryReg((p) => ({ ...p, classLevelId: e.target.value }))}>
                    <option value="">Select Primary Class *</option>
                    {primaryClasses.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                  <input className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Previous School" value={primaryReg.previousSchool} onChange={(e) => setPrimaryReg((p) => ({ ...p, previousSchool: e.target.value }))} />
                  <input className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Guardian Name" value={primaryReg.guardianName} onChange={(e) => setPrimaryReg((p) => ({ ...p, guardianName: e.target.value }))} />
                  <input className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Guardian Phone" value={primaryReg.guardianPhone} onChange={(e) => setPrimaryReg((p) => ({ ...p, guardianPhone: e.target.value }))} />
                  <div className="md:col-span-4 flex justify-end">
                    <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">
                      <Plus className="w-3.5 h-3.5" /> Enroll Primary Pupil
                    </button>
                  </div>
                </form>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Admission #</th>
                      <th className="px-4 py-3">Pupil</th>
                      <th className="px-4 py-3">Class</th>
                      <th className="px-4 py-3">Previous School</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {primaryStudents.length === 0 && (
                      <tr><td colSpan={4} className="px-4 py-8 text-center text-slate-500">No primary pupils enrolled yet.</td></tr>
                    )}
                    {primaryStudents.map((s) => (
                      <tr key={s.id}>
                        <td className="px-4 py-3 font-mono">{s.admission_number}</td>
                        <td className="px-4 py-3 font-semibold text-slate-900">{s.first_name} {s.last_name}</td>
                        <td className="px-4 py-3 text-slate-600">{s.class_level_name || s.current_class_level_id}</td>
                        <td className="px-4 py-3 text-slate-500">{s.previous_school || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {primarySub === 'subjects' && (
            <div className="space-y-4">
              <form onSubmit={handleAddPrimarySubject} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm grid grid-cols-1 md:grid-cols-5 gap-2 text-xs">
                <input required className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Subject Name (EN)" value={newSubject.name} onChange={(e) => setNewSubject((p) => ({ ...p, name: e.target.value }))} />
                <input className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Nom (FR)" value={newSubject.nameFr} onChange={(e) => setNewSubject((p) => ({ ...p, nameFr: e.target.value }))} />
                <input className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Group (Core/Optional)" value={newSubject.subjectGroup} onChange={(e) => setNewSubject((p) => ({ ...p, subjectGroup: e.target.value }))} />
                <input type="number" className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Coeff" value={newSubject.defaultCoefficient} onChange={(e) => setNewSubject((p) => ({ ...p, defaultCoefficient: Number(e.target.value) }))} />
                <button type="submit" disabled={saving} className="px-3 py-2 bg-blue-600 text-white rounded-lg font-semibold">Add Subject</button>
              </form>
              <div className="bg-white border border-slate-200 rounded-xl shadow-sm divide-y divide-slate-100">
                {primarySubjects.map((sub) => (
                  <div key={sub.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-semibold text-slate-900">{sub.name}</span>
                      {sub.name_fr && <span className="text-slate-500 ml-2">({sub.name_fr})</span>}
                    </div>
                    <span className="font-mono text-slate-500">Coeff {sub.default_coefficient ?? 1}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {primarySub === 'attendance' && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-bold text-slate-900">Primary Daily Attendance</h2>
                <div className="flex items-center gap-2 text-xs">
                  <input type="date" className="px-3 py-1.5 border border-slate-300 rounded-lg" value={attDate} onChange={(e) => setAttDate(e.target.value)} />
                  <button type="button" disabled={saving} onClick={() => void handleSaveAttendance(primaryStudents)} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white rounded-lg font-semibold">
                    <Save className="w-3.5 h-3.5" /> Save Register
                  </button>
                </div>
              </div>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {primaryStudents.map((s) => (
                  <div key={s.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900">{s.first_name} {s.last_name}</span>
                    <select className="px-2.5 py-1 border border-slate-300 rounded bg-white" value={attStatusMap[s.id] || 'present'} onChange={(e) => setAttStatusMap((p) => ({ ...p, [s.id]: e.target.value as any }))}>
                      <option value="present">Present</option>
                      <option value="absent">Absent</option>
                      <option value="late">Late</option>
                      <option value="excused">Excused</option>
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}

          {primarySub === 'assessments' && (
            <div className="space-y-4">
              <form onSubmit={handleRecordPrimaryAssessment} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                <select required className="px-3 py-2 border border-slate-300 rounded-lg bg-white" value={primaryAssessForm.studentId} onChange={(e) => setPrimaryAssessForm((p) => ({ ...p, studentId: e.target.value }))}>
                  <option value="">Select Pupil *</option>
                  {primaryStudents.map((s) => <option key={s.id} value={s.id}>{s.first_name} {s.last_name}</option>)}
                </select>
                <select required className="px-3 py-2 border border-slate-300 rounded-lg bg-white" value={primaryAssessForm.subjectId} onChange={(e) => setPrimaryAssessForm((p) => ({ ...p, subjectId: e.target.value }))}>
                  <option value="">Select Subject *</option>
                  {primarySubjects.map((sub) => <option key={sub.id} value={sub.id}>{sub.name}</option>)}
                </select>
                <select className="px-3 py-2 border border-slate-300 rounded-lg bg-white" value={primaryAssessForm.assessmentType} onChange={(e) => setPrimaryAssessForm((p) => ({ ...p, assessmentType: e.target.value }))}>
                  {ASSESSMENT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
                <input required className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Title (e.g. Term 1 CA #1)" value={primaryAssessForm.title} onChange={(e) => setPrimaryAssessForm((p) => ({ ...p, title: e.target.value }))} />
                <input type="number" step="0.25" className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Score" value={primaryAssessForm.score} onChange={(e) => setPrimaryAssessForm((p) => ({ ...p, score: Number(e.target.value) }))} />
                <input type="number" className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Max Score" value={primaryAssessForm.maxScore} onChange={(e) => setPrimaryAssessForm((p) => ({ ...p, maxScore: Number(e.target.value) }))} />
                <input className="px-3 py-2 border border-slate-300 rounded-lg md:col-span-2" placeholder="Teacher Remarks" value={primaryAssessForm.teacherRemarks} onChange={(e) => setPrimaryAssessForm((p) => ({ ...p, teacherRemarks: e.target.value }))} />
                <div className="md:col-span-4 flex justify-end">
                  <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">
                    <Save className="w-3.5 h-3.5" /> Save Assessment Score
                  </button>
                </div>
              </form>

              <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Pupil</th>
                      <th className="px-4 py-3">Subject</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Title</th>
                      <th className="px-4 py-3 text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {primaryAssessments.slice(0, 40).map((a) => (
                      <tr key={a.id}>
                        <td className="px-4 py-2.5 font-semibold">{a.first_name} {a.last_name}</td>
                        <td className="px-4 py-2.5">{a.subject_name}</td>
                        <td className="px-4 py-2.5 uppercase text-[10px] font-bold text-slate-500">{a.assessment_type}</td>
                        <td className="px-4 py-2.5">{a.title}</td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold">{a.score}/{a.max_score}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {primarySub === 'results' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-wrap items-center gap-3 text-xs">
                <select className="px-3 py-2 border border-slate-300 rounded-lg bg-white" value={selectedPrimaryClassId} onChange={(e) => setSelectedPrimaryClassId(e.target.value)}>
                  <option value="">Select Primary Class...</option>
                  {primaryClasses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <button type="button" onClick={() => void handleLoadPrimaryResults()} className="px-4 py-2 bg-slate-900 text-white rounded-lg font-semibold">
                  Compute Weighted Results &amp; Positions
                </button>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Pos</th>
                      <th className="px-4 py-3">Pupil</th>
                      <th className="px-4 py-3 text-right">Average /20</th>
                      <th className="px-4 py-3">Grade</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {primaryResults.length === 0 && (
                      <tr><td colSpan={4} className="px-4 py-8 text-center text-slate-500">Click Compute to view live weighted results.</td></tr>
                    )}
                    {primaryResults.map((r) => (
                      <tr key={r.studentId}>
                        <td className="px-4 py-3 font-mono font-bold">#{r.position}</td>
                        <td className="px-4 py-3 font-semibold">{r.studentName}</td>
                        <td className="px-4 py-3 text-right font-mono font-bold">{r.averageOutOf20}</td>
                        <td className="px-4 py-3">{r.grade} — {r.remark}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {primarySub === 'reports' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <select className="px-3 py-2 border border-slate-300 rounded-lg bg-white" value={selectedPrimaryClassId} onChange={(e) => setSelectedPrimaryClassId(e.target.value)}>
                  <option value="">Class *</option>
                  {primaryClasses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <select className="px-3 py-2 border border-slate-300 rounded-lg bg-white" value={primaryReportDraft.studentId} onChange={(e) => setPrimaryReportDraft((p) => ({ ...p, studentId: e.target.value }))}>
                  <option value="">Pupil *</option>
                  {primaryStudents.map((s) => <option key={s.id} value={s.id}>{s.first_name} {s.last_name}</option>)}
                </select>
                <select className="px-3 py-2 border border-slate-300 rounded-lg bg-white" value={reportLang} onChange={(e) => setReportLang(e.target.value as any)}>
                  <option value="bilingual">Bilingual (EN &amp; FR)</option>
                  <option value="en">English Only</option>
                  <option value="fr">French Only</option>
                </select>
                <input className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Conduct (e.g. Very Good)" value={primaryReportDraft.conduct} onChange={(e) => setPrimaryReportDraft((p) => ({ ...p, conduct: e.target.value }))} />
                <select className="px-3 py-2 border border-slate-300 rounded-lg bg-white" value={primaryReportDraft.promotionDecision} onChange={(e) => setPrimaryReportDraft((p) => ({ ...p, promotionDecision: e.target.value }))}>
                  <option value="pending">Promotion Pending</option>
                  <option value="promoted">Promoted</option>
                  <option value="repeated">Repeated</option>
                </select>
                <button type="button" disabled={saving} onClick={() => void handleGeneratePrimaryReport()} className="px-4 py-2 bg-slate-900 text-white rounded-lg font-semibold">
                  Generate &amp; Preview A4 Report
                </button>
                <textarea rows={2} className="px-3 py-2 border border-slate-300 rounded-lg md:col-span-3" placeholder="Teacher & Head Teacher Comments" value={primaryReportDraft.teacherComment} onChange={(e) => setPrimaryReportDraft((p) => ({ ...p, teacherComment: e.target.value }))} />
              </div>

              <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Report #</th>
                      <th className="px-4 py-3">Verify Code</th>
                      <th className="px-4 py-3 text-right">Average</th>
                      <th className="px-4 py-3 text-right">Preview</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {primaryReports.map((rep) => (
                      <tr key={rep.id}>
                        <td className="px-4 py-3 font-mono font-semibold">{rep.report_number}</td>
                        <td className="px-4 py-3 font-mono text-slate-600">{rep.verification_code}</td>
                        <td className="px-4 py-3 text-right font-mono">{rep.average_score}/20</td>
                        <td className="px-4 py-3 text-right">
                          <button type="button" onClick={() => setPrintableReport({ kind: 'primary', data: rep, studentName: rep.student_id })} className="text-blue-600 font-semibold hover:underline">
                            Open A4 Print View
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {primarySub === 'promotions' && (
            <PromotionPanel
              level="primary"
              students={primaryStudents}
              classes={combinedClasses}
              sections={allSections}
              promotions={promotions}
              promoDraft={promoDraft}
              setPromoDraft={setPromoDraft}
              onRequest={(e) => void handleRequestPromotion(e, 'primary')}
              onDecide={(id, st) => void handleDecidePromotion(id, st, 'primary')}
              canApprove={isLeadershipOrCoordinator}
              saving={saving}
            />
          )}
        </div>
      )}

      {/* ==================== SECONDARY PRESERVATION BRIDGE ==================== */}
      {mode === 'secondary' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
          <h2 className="text-base font-bold text-slate-900">Existing Secondary Education Modules Preserved</h2>
          <p className="text-xs text-slate-600 max-w-2xl">
            All existing Secondary records, MINESEC sequences, bilingual systems, technical trades, signatures, transcripts, and payment histories remain fully intact on their dedicated modules.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {[
              { id: 'mod_results', title: 'Grades & Transcripts', desc: 'Secondary marks, rankings, and approved transcripts.' },
              { id: 'super_cameroon_academic', title: 'Bilingual Systems & Trades', desc: 'Anglophone/Francophone cycles, technical trades & subjects.' },
              { id: 'super_report_cards', title: 'Report Cards & Signatures', desc: 'Official MINESEC templates, QR seals & batch exports.' },
            ].map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => onNavigate?.(card.id)}
                className="text-left p-4 rounded-xl border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 transition-colors space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-900">{card.title}</span>
                  <ArrowRight className="w-4 h-4 text-blue-600" />
                </div>
                <p className="text-xs text-slate-600">{card.desc}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ==================== MULTI-LEVEL FEES ==================== */}
      {mode === 'fees' && (
        <div className="space-y-5">
          <form onSubmit={handleCreateFee} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm grid grid-cols-2 md:grid-cols-5 gap-2.5 text-xs">
            <div className="col-span-2">
              <InterrelatedClassPicker
                classLevels={combinedClasses}
                sections={allSections}
                selectedLevel={feeDraft.educationLevelCode}
                selectedClassId={feeDraft.classLevelId}
                allowAllClassesOption={false}
                label=""
                placeholder="Select Class (Nursery, Primary or Secondary) *"
                onSelect={(sel) => setFeeDraft((p) => ({ ...p, educationLevelCode: sel.educationLevelCode, classLevelId: sel.classLevelId }))}
              />
            </div>
            <input required className="px-2.5 py-2 border border-slate-300 rounded-lg md:col-span-2" placeholder="Schedule Name *" value={feeDraft.name} onChange={(e) => setFeeDraft((p) => ({ ...p, name: e.target.value }))} />
            <input type="number" className="px-2.5 py-2 border border-slate-300 rounded-lg" placeholder="Tuition (XAF)" value={feeDraft.tuitionAmount} onChange={(e) => setFeeDraft((p) => ({ ...p, tuitionAmount: Number(e.target.value) }))} />
            <input type="number" className="px-2.5 py-2 border border-slate-300 rounded-lg" placeholder="Registration" value={feeDraft.registrationFee} onChange={(e) => setFeeDraft((p) => ({ ...p, registrationFee: Number(e.target.value) }))} />
            <input type="number" className="px-2.5 py-2 border border-slate-300 rounded-lg" placeholder="Meals" value={feeDraft.mealsFee} onChange={(e) => setFeeDraft((p) => ({ ...p, mealsFee: Number(e.target.value) }))} />
            <input type="number" className="px-2.5 py-2 border border-slate-300 rounded-lg" placeholder="Materials" value={feeDraft.materialsFee} onChange={(e) => setFeeDraft((p) => ({ ...p, materialsFee: Number(e.target.value) }))} />
            <input type="number" className="px-2.5 py-2 border border-slate-300 rounded-lg" placeholder="Transport" value={feeDraft.transportFee} onChange={(e) => setFeeDraft((p) => ({ ...p, transportFee: Number(e.target.value) }))} />
            <button type="submit" disabled={saving} className="inline-flex items-center justify-center gap-1 px-3 py-2 bg-emerald-600 text-white rounded-lg font-semibold">
              <DollarSign className="w-3.5 h-3.5" /> Publish
            </button>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-[10px] uppercase text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Level</th>
                  <th className="px-4 py-3">Schedule</th>
                  <th className="px-4 py-3 text-right">Tuition</th>
                  <th className="px-4 py-3 text-right">Meals</th>
                  <th className="px-4 py-3 text-right">Materials</th>
                  <th className="px-4 py-3 text-right">Transport</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {fees.map((f) => (
                  <tr key={f.id}>
                    <td className="px-4 py-3 uppercase text-[10px] font-bold text-slate-600">{f.education_level_code || 'secondary'}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{f.name}</td>
                    <td className="px-4 py-3 text-right font-mono">{Number(f.tuition_amount || 0).toLocaleString()} {f.currency || 'XAF'}</td>
                    <td className="px-4 py-3 text-right font-mono">{Number(f.meals_fee || 0).toLocaleString()}</td>
                    <td className="px-4 py-3 text-right font-mono">{Number(f.materials_fee || 0).toLocaleString()}</td>
                    <td className="px-4 py-3 text-right font-mono">{Number(f.transport_fee || 0).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== UNIFIED PARENT VIEW ==================== */}
      {mode === 'parent' && (
        <div className="space-y-4">
          {parentChildren.length === 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
              No linked children found across Nursery, Primary, or Secondary for this account yet.
            </div>
          )}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {parentChildren.map((child) => (
              <div key={child.id} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
                <div className="flex items-start justify-between">
                  <div>
                    <span className="inline-block text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                      {child.educationLevelCode}
                    </span>
                    <h3 className="text-base font-bold text-slate-900 mt-1">{child.fullName}</h3>
                    <p className="text-xs text-slate-500">
                      {child.classLevelName} {child.sectionName ? `· ${child.sectionName}` : ''} · <span className="font-mono">{child.admissionNumber}</span>
                    </p>
                  </div>
                  <div className="text-right text-xs">
                    <span className="text-slate-500 block">Attendance</span>
                    <strong className="text-slate-900">
                      {child.attendanceSummary?.ratePct !== null && child.attendanceSummary?.ratePct !== undefined
                        ? `${child.attendanceSummary.ratePct}%`
                        : 'No logs'}
                    </strong>
                  </div>
                </div>

                {child.allergies && (
                  <p className="text-xs bg-rose-50 border border-rose-200 text-rose-800 rounded-lg px-3 py-1.5">
                    <strong>Allergies on File:</strong> {child.allergies}
                  </p>
                )}

                <div className="text-xs space-y-1.5">
                  <p className="font-bold text-slate-800">Report Cards ({child.reportCards?.length || 0})</p>
                  {(child.reportCards || []).slice(0, 3).map((rep: any) => (
                    <div key={rep.id} className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
                      <span className="font-mono">{rep.report_number}</span>
                      <span className="text-slate-600">
                        {rep.type === 'primary' ? `${rep.average_score}/20` : rep.type === 'nursery' ? 'Qualitative' : rep.status}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-100">
                  <div>
                    <span className="text-slate-500 block">Invoices</span>
                    <strong>{child.invoices?.length || 0} on file</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Receipts</span>
                    <strong>{child.receipts?.length || 0} issued</strong>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

interface PromotionPanelProps {
  level: 'nursery' | 'primary';
  students: any[];
  classes: any[];
  sections?: any[];
  promotions: any[];
  promoDraft: any;
  setPromoDraft: React.Dispatch<React.SetStateAction<any>>;
  onRequest: (e: React.FormEvent) => void;
  onDecide: (id: string, status: 'approved' | 'rejected') => void;
  canApprove: boolean;
  saving: boolean;
}

const PromotionPanel: React.FC<PromotionPanelProps> = ({
  level,
  students,
  classes,
  sections = [],
  promotions,
  promoDraft,
  setPromoDraft,
  onRequest,
  onDecide,
  canApprove,
  saving,
}) => (
  <div className="space-y-4">
    <form onSubmit={onRequest} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
      <select required className="px-3 py-2 border border-slate-300 rounded-lg bg-white" value={promoDraft.studentId} onChange={(e) => setPromoDraft((p: any) => ({ ...p, studentId: e.target.value }))}>
        <option value="">Select Student *</option>
        {students.map((s) => <option key={s.id} value={s.id}>{s.first_name} {s.last_name}</option>)}
      </select>
      <InterrelatedClassPicker
        classLevels={classes}
        sections={sections}
        selectedLevel={level}
        selectedClassId={promoDraft.toClassLevelId}
        allowAllClassesOption={false}
        label=""
        placeholder="Target Class (incl. Primary / Secondary)..."
        onSelect={(sel) => setPromoDraft((p: any) => ({ ...p, toClassLevelId: sel.classLevelId }))}
      />
      <select className="px-3 py-2 border border-slate-300 rounded-lg bg-white" value={promoDraft.decision} onChange={(e) => setPromoDraft((p: any) => ({ ...p, decision: e.target.value }))}>
        <option value="promoted">Promote</option>
        <option value="repeated">Repeat</option>
        <option value="transferred_class">Transfer Class</option>
        <option value="graduated">Graduate</option>
      </select>
      {level === 'primary' && (
        <>
          <input type="number" step="0.1" className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Average (/20)" value={promoDraft.averageScore} onChange={(e) => setPromoDraft((p: any) => ({ ...p, averageScore: e.target.value }))} />
          <input type="number" className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Attendance %" value={promoDraft.attendanceRate} onChange={(e) => setPromoDraft((p: any) => ({ ...p, attendanceRate: e.target.value }))} />
        </>
      )}
      <input className="px-3 py-2 border border-slate-300 rounded-lg" placeholder="Teacher Assessment / Reason" value={promoDraft.reason} onChange={(e) => setPromoDraft((p: any) => ({ ...p, reason: e.target.value }))} />
      <div className="md:col-span-3 flex justify-end">
        <button type="submit" disabled={saving} className="px-4 py-2 bg-slate-900 text-white rounded-lg font-semibold">
          Submit for Head Teacher Approval
        </button>
      </div>
    </form>

    <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
      <table className="w-full text-xs text-left">
        <thead className="bg-slate-50 text-[10px] uppercase text-slate-600 border-b border-slate-200">
          <tr>
            <th className="px-4 py-3">Student</th>
            <th className="px-4 py-3">Decision</th>
            <th className="px-4 py-3">Reason</th>
            <th className="px-4 py-3">Status</th>
            {canApprove && <th className="px-4 py-3 text-right">Approval</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {promotions.length === 0 && (
            <tr><td colSpan={canApprove ? 5 : 4} className="px-4 py-8 text-center text-slate-500">No promotion requests logged yet.</td></tr>
          )}
          {promotions.map((pr) => (
            <tr key={pr.id}>
              <td className="px-4 py-3 font-semibold">{pr.first_name} {pr.last_name}</td>
              <td className="px-4 py-3 uppercase text-[10px] font-bold">{pr.decision}</td>
              <td className="px-4 py-3 text-slate-600">{pr.reason}</td>
              <td className="px-4 py-3 uppercase text-[10px] font-bold">{pr.status}</td>
              {canApprove && (
                <td className="px-4 py-3 text-right space-x-2">
                  {pr.status === 'pending' && (
                    <>
                      <button type="button" onClick={() => onDecide(pr.id, 'approved')} className="text-emerald-700 font-semibold hover:underline">Approve</button>
                      <button type="button" onClick={() => onDecide(pr.id, 'rejected')} className="text-rose-600 font-semibold hover:underline">Reject</button>
                    </>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
);
