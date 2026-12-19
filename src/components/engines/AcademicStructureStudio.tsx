import React, { useState, useEffect } from 'react';
import {
  Layers,
  Calendar,
  Clock,
  BookOpen,
  Building2,
  GitBranch,
  GraduationCap,
  Plus,
  Edit2,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  ArrowUp,
  ArrowDown,
  Sparkles,
  Download,
  Upload,
  Search,
  Filter,
  Check,
  X,
  ChevronRight,
  Info,
  Users,
  Settings2,
  Sliders,
  ShieldCheck,
  RefreshCw,
  FolderTree,
  ListTree,
} from 'lucide-react';
import {
  EducationLevel,
  Department,
  Stream,
  ClassLevel,
  ClassSection,
  Subject,
  AcademicYear,
  AcademicTerm,
  SchoolProfile,
  UserProfile,
} from '../../types/index.ts';
import { AcademicStructureEngine, AcademicStructureHealthReport } from '../../engine/academic/AcademicStructureEngine.ts';
import { CURRICULUM_PRESETS, CurriculumPreset } from '../../engine/academic/academicPresets.ts';

interface AcademicStructureStudioProps {
  school: SchoolProfile;
  currentUser?: UserProfile;
}

type TabType =
  | 'overview'
  | 'levels'
  | 'departments'
  | 'classes'
  | 'subjects'
  | 'years_periods'
  | 'presets'
  | 'health';

export const AcademicStructureStudio: React.FC<AcademicStructureStudioProps> = ({
  school,
  currentUser,
}) => {
  const engine = AcademicStructureEngine.getInstance();
  const [activeTab, setActiveTab] = useState<TabType>('overview');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Core Data States
  const [educationLevels, setEducationLevels] = useState<EducationLevel[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [streams, setStreams] = useState<Stream[]>([]);
  const [classLevels, setClassLevels] = useState<ClassLevel[]>([]);
  const [classSections, setClassSections] = useState<ClassSection[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [academicTerms, setAcademicTerms] = useState<AcademicTerm[]>([]);
  const [healthReport, setHealthReport] = useState<AcademicStructureHealthReport | null>(null);

  // Search & Filter
  const [searchQuery, setSearchQuery] = useState('');
  const [subjectDeptFilter, setSubjectDeptFilter] = useState('ALL');
  const [classLevelFilter, setClassLevelFilter] = useState('ALL');

  // Modal States
  const [editingLevel, setEditingLevel] = useState<Partial<EducationLevel> | null>(null);
  const [editingDepartment, setEditingDepartment] = useState<Partial<Department> | null>(null);
  const [editingStream, setEditingStream] = useState<Partial<Stream> | null>(null);
  const [editingClassLevel, setEditingClassLevel] = useState<Partial<ClassLevel> | null>(null);
  const [editingSection, setEditingSection] = useState<Partial<ClassSection> | null>(null);
  const [editingSubject, setEditingSubject] = useState<Partial<Subject> | null>(null);
  const [editingYear, setEditingYear] = useState<Partial<AcademicYear> | null>(null);
  const [editingTerm, setEditingTerm] = useState<Partial<AcademicTerm> | null>(null);
  const [presetModal, setPresetModal] = useState<CurriculumPreset | null>(null);

  const loadData = () => {
    setEducationLevels(engine.getEducationLevels(school.id));
    setDepartments(engine.getDepartments(school.id));
    setStreams(engine.getStreams(school.id));
    setClassLevels(engine.getClassLevels(school.id));
    setClassSections(engine.getClassSections(school.id));
    setSubjects(engine.getSubjects(school.id));
    setAcademicYears(engine.getAcademicYears(school.id));
    setAcademicTerms(engine.getAcademicTerms(school.id));
    setHealthReport(engine.validateAcademicStructure(school.id));
  };

  useEffect(() => {
    loadData();
  }, [school.id]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // --- Handlers for Education Levels ---
  const handleSaveLevel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLevel?.name || !editingLevel?.code) return;

    if (editingLevel.id) {
      engine.updateEducationLevel(school.id, editingLevel.id, editingLevel, currentUser);
      showToast(`Updated education level "${editingLevel.name}"`);
    } else {
      engine.createEducationLevel(
        school.id,
        {
          name: editingLevel.name!,
          code: editingLevel.code!.toUpperCase(),
          sequenceOrder: educationLevels.length + 1,
          minAge: editingLevel.minAge || 5,
          maxAge: editingLevel.maxAge || 18,
          description: editingLevel.description || '',
          status: 'active',
        },
        currentUser
      );
      showToast(`Created education level "${editingLevel.name}"`);
    }
    setEditingLevel(null);
    loadData();
  };

  const handleDeleteLevel = (levelId: string, name: string) => {
    if (confirm(`Are you sure you want to delete education level "${name}"?`)) {
      engine.deleteEducationLevel(school.id, levelId, currentUser);
      showToast(`Deleted education level "${name}"`);
      loadData();
    }
  };

  const handleMoveLevel = (index: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= educationLevels.length) return;
    const reordered = [...educationLevels];
    const temp = reordered[index];
    reordered[index] = reordered[targetIdx];
    reordered[targetIdx] = temp;
    engine.reorderEducationLevels(school.id, reordered.map((l) => l.id), currentUser);
    loadData();
  };

  // --- Handlers for Departments ---
  const handleSaveDepartment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDepartment?.name || !editingDepartment?.code) return;

    if (editingDepartment.id) {
      engine.updateDepartment(school.id, editingDepartment.id, editingDepartment, currentUser);
      showToast(`Updated department "${editingDepartment.name}"`);
    } else {
      engine.createDepartment(
        school.id,
        {
          name: editingDepartment.name!,
          code: editingDepartment.code!.toUpperCase(),
          headOfDepartmentName: editingDepartment.headOfDepartmentName || '',
          color: editingDepartment.color || '#2563eb',
          description: editingDepartment.description || '',
          status: 'active',
        },
        currentUser
      );
      showToast(`Created department "${editingDepartment.name}"`);
    }
    setEditingDepartment(null);
    loadData();
  };

  const handleDeleteDepartment = (deptId: string, name: string) => {
    if (confirm(`Are you sure you want to delete department "${name}"?`)) {
      engine.deleteDepartment(school.id, deptId, currentUser);
      showToast(`Deleted department "${name}"`);
      loadData();
    }
  };

  // --- Handlers for Streams ---
  const handleSaveStream = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStream?.name || !editingStream?.code) return;

    if (editingStream.id) {
      engine.updateStream(school.id, editingStream.id, editingStream, currentUser);
      showToast(`Updated stream "${editingStream.name}"`);
    } else {
      engine.createStream(
        school.id,
        {
          name: editingStream.name!,
          code: editingStream.code!.toUpperCase(),
          description: editingStream.description || '',
          status: 'active',
        },
        currentUser
      );
      showToast(`Created stream "${editingStream.name}"`);
    }
    setEditingStream(null);
    loadData();
  };

  const handleDeleteStream = (streamId: string, name: string) => {
    if (confirm(`Are you sure you want to delete stream "${name}"?`)) {
      engine.deleteStream(school.id, streamId, currentUser);
      showToast(`Deleted stream "${name}"`);
      loadData();
    }
  };

  // --- Handlers for Class Levels ---
  const handleSaveClassLevel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClassLevel?.name) return;

    if (editingClassLevel.id) {
      engine.updateClassLevel(school.id, editingClassLevel.id, editingClassLevel, currentUser);
      showToast(`Updated class level "${editingClassLevel.name}"`);
    } else {
      engine.createClassLevel(
        school.id,
        {
          name: editingClassLevel.name!,
          code: editingClassLevel.code || editingClassLevel.name.substring(0, 4).toUpperCase(),
          numericLevel: editingClassLevel.numericLevel || classLevels.length + 1,
          sequenceOrder: classLevels.length + 1,
          educationLevelId: editingClassLevel.educationLevelId,
          status: 'active',
        },
        currentUser
      );
      showToast(`Created class level "${editingClassLevel.name}"`);
    }
    setEditingClassLevel(null);
    loadData();
  };

  const handleDeleteClassLevel = (classId: string, name: string) => {
    if (confirm(`Are you sure you want to delete class level "${name}"?`)) {
      engine.deleteClassLevel(school.id, classId, currentUser);
      showToast(`Deleted class level "${name}"`);
      loadData();
    }
  };

  const handleMoveClassLevel = (index: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= classLevels.length) return;
    const reordered = [...classLevels];
    const temp = reordered[index];
    reordered[index] = reordered[targetIdx];
    reordered[targetIdx] = temp;
    engine.reorderClassLevels(school.id, reordered.map((c) => c.id), currentUser);
    loadData();
  };

  // --- Handlers for Class Sections ---
  const handleSaveSection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSection?.name || !editingSection?.classLevelId) return;

    const stream = streams.find((s) => s.id === editingSection.streamId);

    if (editingSection.id) {
      engine.updateClassSection(
        school.id,
        editingSection.id,
        {
          ...editingSection,
          streamName: stream?.name,
        },
        currentUser
      );
      showToast(`Updated section "${editingSection.name}"`);
    } else {
      engine.createClassSection(
        school.id,
        {
          name: editingSection.name!,
          classLevelId: editingSection.classLevelId!,
          streamId: editingSection.streamId,
          streamName: stream?.name,
          roomNumber: editingSection.roomNumber || '',
          capacity: editingSection.capacity || 35,
          enrolledCount: 0,
          classTeacherName: editingSection.classTeacherName || '',
          status: 'active',
        },
        currentUser
      );
      showToast(`Created section "${editingSection.name}"`);
    }
    setEditingSection(null);
    loadData();
  };

  const handleDeleteSection = (sectionId: string, name: string) => {
    if (confirm(`Are you sure you want to delete section "${name}"?`)) {
      engine.deleteClassSection(school.id, sectionId, currentUser);
      showToast(`Deleted section "${name}"`);
      loadData();
    }
  };

  // --- Handlers for Subjects ---
  const handleSaveSubject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSubject?.name || !editingSubject?.code) return;

    const dept = departments.find((d) => d.id === editingSubject.departmentId);

    if (editingSubject.id) {
      engine.updateSubject(
        school.id,
        editingSubject.id,
        {
          ...editingSubject,
          department: dept ? dept.name : editingSubject.department,
        },
        currentUser
      );
      showToast(`Updated subject "${editingSubject.name}"`);
    } else {
      engine.createSubject(
        school.id,
        {
          code: editingSubject.code!.toUpperCase(),
          name: editingSubject.name!,
          department: dept ? dept.name : 'General',
          departmentId: editingSubject.departmentId,
          category: editingSubject.category || 'core',
          isCore: editingSubject.isCompulsory ?? true,
          isCompulsory: editingSubject.isCompulsory ?? true,
          defaultCoefficient: editingSubject.defaultCoefficient || 3,
          theoryCredits: editingSubject.theoryCredits ?? 3,
          practicalCredits: editingSubject.practicalCredits ?? 0,
          modality: editingSubject.modality || 'theory_only',
          passMarkPercentage: editingSubject.passMarkPercentage || 50,
          status: 'active',
        },
        currentUser
      );
      showToast(`Created subject "${editingSubject.name}"`);
    }
    setEditingSubject(null);
    loadData();
  };

  const handleDeleteSubject = (subjectId: string, name: string) => {
    if (confirm(`Are you sure you want to delete subject "${name}"?`)) {
      engine.deleteSubject(school.id, subjectId, currentUser);
      showToast(`Deleted subject "${name}"`);
      loadData();
    }
  };

  // --- Handlers for Academic Years ---
  const handleSaveYear = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingYear?.name || !editingYear?.startDate || !editingYear?.endDate) return;

    if (editingYear.id) {
      engine.updateAcademicYear(school.id, editingYear.id, editingYear, currentUser);
      showToast(`Updated academic year "${editingYear.name}"`);
    } else {
      engine.createAcademicYear(
        school.id,
        {
          name: editingYear.name!,
          startDate: editingYear.startDate!,
          endDate: editingYear.endDate!,
          isCurrent: editingYear.isCurrent || false,
          isArchived: false,
          status: editingYear.isCurrent ? 'current' : 'upcoming',
          workingDaysPerWeek: editingYear.workingDaysPerWeek || 5,
        },
        currentUser
      );
      showToast(`Created academic year "${editingYear.name}"`);
    }
    setEditingYear(null);
    loadData();
  };

  const handleSetActiveYear = (yearId: string, name: string) => {
    engine.setActiveAcademicYear(school.id, yearId, currentUser);
    showToast(`Set "${name}" as the active academic year`);
    loadData();
  };

  const handleDeleteYear = (yearId: string, name: string) => {
    if (confirm(`Are you sure you want to delete academic year "${name}"?`)) {
      engine.deleteAcademicYear(school.id, yearId, currentUser);
      showToast(`Deleted academic year "${name}"`);
      loadData();
    }
  };

  // --- Handlers for Academic Terms/Periods ---
  const handleSaveTerm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTerm?.name || !editingTerm?.startDate || !editingTerm?.endDate) return;

    const currentYear = academicYears.find((y) => y.isCurrent) || academicYears[0];

    if (editingTerm.id) {
      engine.updateAcademicTerm(school.id, editingTerm.id, editingTerm, currentUser);
      showToast(`Updated academic period "${editingTerm.name}"`);
    } else {
      engine.createAcademicTerm(
        school.id,
        {
          academicYearId: editingTerm.academicYearId || (currentYear ? currentYear.id : 'ay_default'),
          name: editingTerm.name!,
          periodType: editingTerm.periodType || 'term',
          sequenceOrder: academicTerms.length + 1,
          startDate: editingTerm.startDate!,
          endDate: editingTerm.endDate!,
          isCurrent: editingTerm.isCurrent || false,
          status: editingTerm.isCurrent ? 'current' : 'upcoming',
          weightPercentage: editingTerm.weightPercentage || 33.33,
        },
        currentUser
      );
      showToast(`Created academic period "${editingTerm.name}"`);
    }
    setEditingTerm(null);
    loadData();
  };

  const handleSetActiveTerm = (termId: string, name: string) => {
    engine.setActiveAcademicTerm(school.id, termId, currentUser);
    showToast(`Set "${name}" as the active academic period`);
    loadData();
  };

  const handleDeleteTerm = (termId: string, name: string) => {
    if (confirm(`Are you sure you want to delete period "${name}"?`)) {
      engine.deleteAcademicTerm(school.id, termId, currentUser);
      showToast(`Deleted period "${name}"`);
      loadData();
    }
  };

  // --- Preset Application ---
  const handleApplyPreset = (preset: CurriculumPreset) => {
    try {
      engine.applyCurriculumPreset(school.id, preset.id, {}, currentUser);
      showToast(`Applied preset "${preset.name}" successfully!`);
      setPresetModal(null);
      loadData();
    } catch (err: any) {
      alert(`Error applying preset: ${err.message}`);
    }
  };

  // --- Filtered Data ---
  const filteredSubjects = subjects.filter((s) => {
    const matchesSearch =
      s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.code.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesDept = subjectDeptFilter === 'ALL' || s.departmentId === subjectDeptFilter || s.department === subjectDeptFilter;
    return matchesSearch && matchesDept;
  });

  const filteredClassLevels = classLevels.filter((c) => {
    return classLevelFilter === 'ALL' || c.educationLevelId === classLevelFilter;
  });

  return (
    <div id="academic-structure-studio" className="flex flex-col h-full bg-slate-50">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-lg shadow-xl flex items-center gap-3 border border-slate-700 animate-fade-in">
          <CheckCircle2 className="w-5 h-5 text-emerald-400" />
          <span className="text-sm font-medium">{toastMessage}</span>
          <button onClick={() => setToastMessage(null)} className="text-slate-400 hover:text-white ml-2">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header Banner */}
      <div className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-2 bg-indigo-50 text-indigo-700 rounded-lg">
                <Layers className="w-5 h-5" />
              </span>
              <div>
                <h1 className="text-xl font-bold text-slate-900">Academic Structure Engine</h1>
                <p className="text-xs text-slate-500">
                  Configure Education Levels, Departments, Classes, Streams, Subjects, Coefficients, and Academic Periods for {school.name}
                </p>
              </div>
            </div>
          </div>

          {/* Quick Actions & Health Badge */}
          <div className="flex items-center gap-2">
            {healthReport && (
              <div
                className={`px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 border ${
                  healthReport.isHealthy
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-700 border-amber-200'
                }`}
              >
                {healthReport.isHealthy ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                )}
                <span>
                  {healthReport.isHealthy
                    ? 'Structure Verified'
                    : `${healthReport.issues.length} Configuration Issue(s)`}
                </span>
              </div>
            )}

            <button
              onClick={() => setActiveTab('presets')}
              className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-medium hover:bg-indigo-700 flex items-center gap-1.5 shadow-sm transition"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Curriculum Presets</span>
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-1 mt-4 overflow-x-auto border-b border-slate-200 -mb-4 pb-0 text-sm scrollbar-none">
          <button
            onClick={() => setActiveTab('overview')}
            className={`px-4 py-2.5 font-medium flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
              activeTab === 'overview'
                ? 'border-indigo-600 text-indigo-600 bg-indigo-50/50'
                : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <FolderTree className="w-4 h-4" />
            <span>Overview & Hierarchy</span>
          </button>

          <button
            onClick={() => setActiveTab('levels')}
            className={`px-4 py-2.5 font-medium flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
              activeTab === 'levels'
                ? 'border-indigo-600 text-indigo-600 bg-indigo-50/50'
                : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <GraduationCap className="w-4 h-4" />
            <span>Education Levels ({educationLevels.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('departments')}
            className={`px-4 py-2.5 font-medium flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
              activeTab === 'departments'
                ? 'border-indigo-600 text-indigo-600 bg-indigo-50/50'
                : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>Departments ({departments.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('classes')}
            className={`px-4 py-2.5 font-medium flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
              activeTab === 'classes'
                ? 'border-indigo-600 text-indigo-600 bg-indigo-50/50'
                : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Classes & Streams ({classLevels.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('subjects')}
            className={`px-4 py-2.5 font-medium flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
              activeTab === 'subjects'
                ? 'border-indigo-600 text-indigo-600 bg-indigo-50/50'
                : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>Subjects & Coefficients ({subjects.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('years_periods')}
            className={`px-4 py-2.5 font-medium flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
              activeTab === 'years_periods'
                ? 'border-indigo-600 text-indigo-600 bg-indigo-50/50'
                : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Calendar className="w-4 h-4" />
            <span>Years & Periods</span>
          </button>

          <button
            onClick={() => setActiveTab('presets')}
            className={`px-4 py-2.5 font-medium flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
              activeTab === 'presets'
                ? 'border-indigo-600 text-indigo-600 bg-indigo-50/50'
                : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>Curriculum Presets</span>
          </button>

          <button
            onClick={() => setActiveTab('health')}
            className={`px-4 py-2.5 font-medium flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
              activeTab === 'health'
                ? 'border-indigo-600 text-indigo-600 bg-indigo-50/50'
                : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Health & Diagnostics</span>
          </button>
        </div>
      </div>

      {/* Main Tab Content */}
      <div className="flex-1 overflow-y-auto p-6">
        {/* TAB 1: OVERVIEW & HIERARCHY TREE */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* Quick Metrics Bar */}
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Education Levels</div>
                <div className="text-2xl font-bold text-slate-900 mt-1">{educationLevels.length}</div>
                <div className="text-xs text-slate-400 mt-0.5">Divisions / Tiers</div>
              </div>

              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Departments</div>
                <div className="text-2xl font-bold text-slate-900 mt-1">{departments.length}</div>
                <div className="text-xs text-slate-400 mt-0.5">Academic Faculties</div>
              </div>

              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Class Levels</div>
                <div className="text-2xl font-bold text-indigo-600 mt-1">{classLevels.length}</div>
                <div className="text-xs text-slate-400 mt-0.5">Grades / Forms</div>
              </div>

              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Class Sections</div>
                <div className="text-2xl font-bold text-slate-900 mt-1">{classSections.length}</div>
                <div className="text-xs text-slate-400 mt-0.5">Active Classrooms</div>
              </div>

              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Subjects Catalog</div>
                <div className="text-2xl font-bold text-emerald-600 mt-1">{subjects.length}</div>
                <div className="text-xs text-slate-400 mt-0.5">Theory & Practical</div>
              </div>

              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Avg Coefficient</div>
                <div className="text-2xl font-bold text-amber-600 mt-1">
                  {healthReport?.averageCoefficient || '3.5'}
                </div>
                <div className="text-xs text-slate-400 mt-0.5">Weighted Multiplier</div>
              </div>
            </div>

            {/* Active Academic Session Summary */}
            <div className="bg-gradient-to-r from-indigo-900 to-slate-900 text-white p-5 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="p-3 bg-white/10 rounded-xl backdrop-blur-sm border border-white/10">
                  <Calendar className="w-6 h-6 text-indigo-300" />
                </div>
                <div>
                  <div className="text-xs text-indigo-200 font-medium tracking-wide uppercase">
                    Active Academic Session
                  </div>
                  <div className="text-lg font-bold text-white flex items-center gap-2">
                    <span>
                      {academicYears.find((y) => y.isCurrent)?.name || 'No Active Academic Year Configured'}
                    </span>
                    <span className="px-2 py-0.5 bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs rounded-full">
                      Live
                    </span>
                  </div>
                  <div className="text-xs text-slate-300 mt-0.5 flex items-center gap-3">
                    <span>
                      Current Period:{' '}
                      <strong className="text-white">
                        {academicTerms.find((t) => t.isCurrent)?.name || 'None'}
                      </strong>
                    </span>
                    <span>•</span>
                    <span>
                      Type:{' '}
                      <strong className="text-white capitalize">
                        {academicTerms.find((t) => t.isCurrent)?.periodType || 'Standard Term'}
                      </strong>
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setActiveTab('years_periods')}
                  className="px-3 py-2 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs font-medium border border-white/20 transition flex items-center gap-1.5"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Manage Sessions & Periods</span>
                </button>
              </div>
            </div>

            {/* Visual Interactive Hierarchy Tree */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Academic Hierarchy Map</h2>
                  <p className="text-xs text-slate-500">
                    Visual relationship between Education Levels, Classes, Sections, and Department Subjects
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400">Total Classes: {classLevels.length}</span>
                </div>
              </div>

              <div className="mt-6 space-y-6">
                {educationLevels.map((lvl) => {
                  const linkedClasses = classLevels.filter(
                    (c) => c.educationLevelId === lvl.id || (!c.educationLevelId && lvl.id === educationLevels[0]?.id)
                  );

                  return (
                    <div
                      key={lvl.id}
                      className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 hover:bg-slate-50 transition"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold text-xs">
                            {lvl.code}
                          </div>
                          <div>
                            <h3 className="text-sm font-bold text-slate-900">{lvl.name}</h3>
                            <p className="text-xs text-slate-500">
                              Age: {lvl.minAge} - {lvl.maxAge} yrs • {lvl.description || 'Standard Division'}
                            </p>
                          </div>
                        </div>
                        <span className="text-xs font-medium text-slate-500 bg-white px-2.5 py-1 rounded-full border border-slate-200">
                          {linkedClasses.length} Class Level(s)
                        </span>
                      </div>

                      {/* Nested Classes Grid */}
                      <div className="mt-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pl-4 border-l-2 border-indigo-200">
                        {linkedClasses.map((cls) => {
                          const sections = classSections.filter((s) => s.classLevelId === cls.id);

                          return (
                            <div
                              key={cls.id}
                              className="bg-white p-3.5 rounded-lg border border-slate-200 shadow-xs hover:border-indigo-300 transition"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-semibold text-xs text-slate-900">{cls.name}</span>
                                <span className="text-[10px] font-mono bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                                  Lvl {cls.numericLevel}
                                </span>
                              </div>

                              {/* Sections underneath */}
                              <div className="mt-2 space-y-1">
                                {sections.length > 0 ? (
                                  sections.map((sec) => (
                                    <div
                                      key={sec.id}
                                      className="text-xs flex items-center justify-between text-slate-600 bg-slate-50 px-2 py-1 rounded"
                                    >
                                      <span>{sec.name}</span>
                                      <span className="text-[10px] text-slate-400">
                                        Cap: {sec.capacity} {sec.roomNumber && `• ${sec.roomNumber}`}
                                      </span>
                                    </div>
                                  ))
                                ) : (
                                  <div className="text-[11px] text-amber-600 italic">No sections created yet</div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

                {educationLevels.length === 0 && (
                  <div className="text-center py-12 bg-white rounded-xl border border-dashed border-slate-300">
                    <Layers className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-700">No Academic Hierarchy Configured</p>
                    <p className="text-xs text-slate-400 max-w-md mx-auto mt-1">
                      Get started quickly by selecting a curriculum preset or configuring your education levels manually.
                    </p>
                    <button
                      onClick={() => setActiveTab('presets')}
                      className="mt-4 px-4 py-2 bg-indigo-600 text-white rounded-lg text-xs font-medium hover:bg-indigo-700 transition"
                    >
                      Choose Curriculum Preset
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: EDUCATION LEVELS */}
        {activeTab === 'levels' && (
          <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Education Levels</h2>
                <p className="text-xs text-slate-500">
                  Define educational tiers (e.g. Primary, Secondary, High School, Sixth Form)
                </p>
              </div>
              <button
                onClick={() => setEditingLevel({ sequenceOrder: educationLevels.length + 1, minAge: 5, maxAge: 18 })}
                className="px-3.5 py-2 bg-indigo-600 text-white rounded-lg text-xs font-medium hover:bg-indigo-700 flex items-center gap-1.5 shadow-sm transition"
              >
                <Plus className="w-4 h-4" />
                <span>Add Education Level</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {educationLevels.map((lvl, index) => (
                <div
                  key={lvl.id}
                  className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm hover:shadow transition flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-bold bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded">
                        {lvl.code}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          disabled={index === 0}
                          onClick={() => handleMoveLevel(index, 'up')}
                          className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                          title="Move up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          disabled={index === educationLevels.length - 1}
                          onClick={() => handleMoveLevel(index, 'down')}
                          className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                          title="Move down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <h3 className="text-base font-bold text-slate-900 mt-2">{lvl.name}</h3>
                    <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                      {lvl.description || 'No description provided'}
                    </p>

                    <div className="mt-4 flex items-center gap-2 text-xs text-slate-600">
                      <span className="bg-slate-100 px-2 py-0.5 rounded">
                        Age Range: {lvl.minAge} - {lvl.maxAge} yrs
                      </span>
                      <span className="bg-slate-100 px-2 py-0.5 rounded">Order: #{lvl.sequenceOrder}</span>
                    </div>
                  </div>

                  <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                    <button
                      onClick={() => setEditingLevel(lvl)}
                      className="px-2.5 py-1 text-xs text-slate-600 hover:text-indigo-600 hover:bg-slate-100 rounded transition flex items-center gap-1"
                    >
                      <Edit2 className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                    <button
                      onClick={() => handleDeleteLevel(lvl.id, lvl.name)}
                      className="px-2.5 py-1 text-xs text-rose-600 hover:bg-rose-50 rounded transition flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: DEPARTMENTS */}
        {activeTab === 'departments' && (
          <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Academic Departments</h2>
                <p className="text-xs text-slate-500">
                  Organize subjects, teachers, and curriculum heads by department (e.g. Mathematics, Sciences, Humanities)
                </p>
              </div>
              <button
                onClick={() => setEditingDepartment({ color: '#2563eb' })}
                className="px-3.5 py-2 bg-indigo-600 text-white rounded-lg text-xs font-medium hover:bg-indigo-700 flex items-center gap-1.5 shadow-sm transition"
              >
                <Plus className="w-4 h-4" />
                <span>Add Department</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {departments.map((dept) => {
                const deptSubjects = subjects.filter(
                  (s) => s.departmentId === dept.id || s.department === dept.name
                );

                return (
                  <div
                    key={dept.id}
                    className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm hover:shadow transition flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-3 h-3 rounded-full"
                            style={{ backgroundColor: dept.color || '#2563eb' }}
                          />
                          <span className="text-xs font-mono font-bold text-slate-700">{dept.code}</span>
                        </div>
                        <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                          {deptSubjects.length} Subject(s)
                        </span>
                      </div>

                      <h3 className="text-base font-bold text-slate-900 mt-2">{dept.name}</h3>
                      <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                        {dept.description || 'Department curriculum and faculty group'}
                      </p>

                      {dept.headOfDepartmentName && (
                        <div className="mt-3 text-xs text-slate-600">
                          <span className="text-slate-400">Head of Dept:</span>{' '}
                          <strong className="text-slate-800">{dept.headOfDepartmentName}</strong>
                        </div>
                      )}
                    </div>

                    <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                      <button
                        onClick={() => setEditingDepartment(dept)}
                        className="px-2.5 py-1 text-xs text-slate-600 hover:text-indigo-600 hover:bg-slate-100 rounded transition flex items-center gap-1"
                      >
                        <Edit2 className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        onClick={() => handleDeleteDepartment(dept.id, dept.name)}
                        className="px-2.5 py-1 text-xs text-rose-600 hover:bg-rose-50 rounded transition flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 4: CLASSES & STREAMS */}
        {activeTab === 'classes' && (
          <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Class Levels, Streams & Sections</h2>
                <p className="text-xs text-slate-500">
                  Configure arbitrary class structures (Primary 1..6, Form 1..5, Lower/Upper Sixth, Grade 1..12) and their streams
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setEditingStream({})}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium flex items-center gap-1.5 transition"
                >
                  <GitBranch className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Add Stream / Track</span>
                </button>

                <button
                  onClick={() => setEditingSection({ capacity: 30 })}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium flex items-center gap-1.5 transition"
                >
                  <Users className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Add Class Section</span>
                </button>

                <button
                  onClick={() => setEditingClassLevel({ numericLevel: classLevels.length + 1 })}
                  className="px-3.5 py-2 bg-indigo-600 text-white rounded-lg text-xs font-medium hover:bg-indigo-700 flex items-center gap-1.5 shadow-sm transition"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Class Level</span>
                </button>
              </div>
            </div>

            {/* Filter Bar */}
            <div className="flex items-center gap-3 bg-white p-3 rounded-xl border border-slate-200">
              <span className="text-xs text-slate-500 font-medium">Filter by Education Level:</span>
              <select
                value={classLevelFilter}
                onChange={(e) => setClassLevelFilter(e.target.value)}
                className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700 focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
              >
                <option value="ALL">All Education Levels</option>
                {educationLevels.map((lvl) => (
                  <option key={lvl.id} value={lvl.id}>
                    {lvl.name} ({lvl.code})
                  </option>
                ))}
              </select>
            </div>

            {/* Class Levels Table */}
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 text-xs font-semibold uppercase tracking-wider border-b border-slate-200">
                    <th className="py-3 px-4 w-12">Seq</th>
                    <th className="py-3 px-4">Class Level Name</th>
                    <th className="py-3 px-4">Education Tier</th>
                    <th className="py-3 px-4">Sections / Classrooms</th>
                    <th className="py-3 px-4">Numeric Order</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredClassLevels.map((cls, index) => {
                    const linkedLevel = educationLevels.find((l) => l.id === cls.educationLevelId);
                    const sections = classSections.filter((s) => s.classLevelId === cls.id);

                    return (
                      <tr key={cls.id} className="hover:bg-slate-50/70 transition">
                        <td className="py-3.5 px-4 font-mono font-medium text-slate-400">
                          <div className="flex items-center gap-1">
                            <span>#{cls.numericLevel}</span>
                            <div className="flex flex-col">
                              <button
                                disabled={index === 0}
                                onClick={() => handleMoveClassLevel(index, 'up')}
                                className="text-slate-400 hover:text-indigo-600 disabled:opacity-20"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                disabled={index === filteredClassLevels.length - 1}
                                onClick={() => handleMoveClassLevel(index, 'down')}
                                className="text-slate-400 hover:text-indigo-600 disabled:opacity-20"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-bold text-slate-900">
                          <div>{cls.name}</div>
                          {cls.code && <span className="text-[10px] text-slate-400 font-mono">{cls.code}</span>}
                        </td>
                        <td className="py-3.5 px-4 text-slate-600">
                          {linkedLevel ? (
                            <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded text-xs">
                              {linkedLevel.name}
                            </span>
                          ) : (
                            <span className="text-slate-400 italic">General</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex flex-wrap gap-1.5">
                            {sections.map((sec) => (
                              <span
                                key={sec.id}
                                className="inline-flex items-center gap-1 bg-indigo-50 text-indigo-700 border border-indigo-100 px-2 py-0.5 rounded text-[11px]"
                              >
                                <span>{sec.name}</span>
                                {sec.roomNumber && <span className="text-slate-400">({sec.roomNumber})</span>}
                                <button
                                  onClick={() => setEditingSection(sec)}
                                  className="text-indigo-400 hover:text-indigo-700 ml-0.5"
                                  title="Edit section"
                                >
                                  <Edit2 className="w-2.5 h-2.5" />
                                </button>
                              </span>
                            ))}
                            <button
                              onClick={() => setEditingSection({ classLevelId: cls.id, capacity: 30 })}
                              className="inline-flex items-center gap-0.5 bg-slate-100 hover:bg-indigo-100 text-slate-600 hover:text-indigo-700 px-2 py-0.5 rounded text-[11px] transition"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Section</span>
                            </button>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-slate-600">Level {cls.numericLevel}</td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() => setEditingClassLevel(cls)}
                              className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-slate-100 rounded transition"
                              title="Edit Class"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteClassLevel(cls.id, cls.name)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition"
                              title="Delete Class"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Streams Section */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Academic Streams & Specialization Tracks</h3>
                  <p className="text-xs text-slate-500">
                    E.g. Science Track, Arts Track, Commercial, AP Honors, STEM Scholar, Vocational
                  </p>
                </div>
                <button
                  onClick={() => setEditingStream({})}
                  className="px-2.5 py-1.5 bg-indigo-50 text-indigo-700 rounded-lg text-xs font-medium hover:bg-indigo-100 transition flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Track</span>
                </button>
              </div>

              <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3">
                {streams.map((str) => (
                  <div key={str.id} className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-slate-900">{str.name}</span>
                      <span className="font-mono text-[10px] bg-white px-1.5 py-0.5 rounded border border-slate-200">
                        {str.code}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{str.description || 'Specialized pathway'}</p>
                    <div className="mt-2 flex justify-end gap-1">
                      <button
                        onClick={() => setEditingStream(str)}
                        className="text-[11px] text-slate-500 hover:text-indigo-600"
                      >
                        Edit
                      </button>
                      <span className="text-slate-300">•</span>
                      <button
                        onClick={() => handleDeleteStream(str.id, str.name)}
                        className="text-[11px] text-rose-500 hover:text-rose-700"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: SUBJECTS & COEFFICIENTS */}
        {activeTab === 'subjects' && (
          <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Subjects & Coefficient Multipliers</h2>
                <p className="text-xs text-slate-500">
                  Configure subject codes, categories, theory/practical credits, and grade weighting coefficients
                </p>
              </div>
              <button
                onClick={() => setEditingSubject({ defaultCoefficient: 3, modality: 'theory_only', isCompulsory: true })}
                className="px-3.5 py-2 bg-indigo-600 text-white rounded-lg text-xs font-medium hover:bg-indigo-700 flex items-center gap-1.5 shadow-sm transition"
              >
                <Plus className="w-4 h-4" />
                <span>Add Subject</span>
              </button>
            </div>

            {/* Filter & Search Bar */}
            <div className="flex flex-col md:flex-row items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200">
              <div className="flex items-center gap-2 w-full md:w-72">
                <Search className="w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search subject code or name..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="text-xs w-full bg-transparent focus:outline-hidden text-slate-800"
                />
              </div>

              <div className="flex items-center gap-3 w-full md:w-auto justify-end">
                <span className="text-xs text-slate-500 font-medium">Department:</span>
                <select
                  value={subjectDeptFilter}
                  onChange={(e) => setSubjectDeptFilter(e.target.value)}
                  className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700 focus:outline-hidden"
                >
                  <option value="ALL">All Departments</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Subjects Table */}
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 text-xs font-semibold uppercase tracking-wider border-b border-slate-200">
                    <th className="py-3 px-4">Subject Code</th>
                    <th className="py-3 px-4">Subject Name</th>
                    <th className="py-3 px-4">Department</th>
                    <th className="py-3 px-4 text-center">Coefficient (Weight)</th>
                    <th className="py-3 px-4">Modality & Credits</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredSubjects.map((sub) => {
                    return (
                      <tr key={sub.id} className="hover:bg-slate-50/70 transition">
                        <td className="py-3.5 px-4 font-mono font-bold text-indigo-600">{sub.code}</td>
                        <td className="py-3.5 px-4 font-semibold text-slate-900">{sub.name}</td>
                        <td className="py-3.5 px-4 text-slate-600">
                          <span className="px-2 py-0.5 bg-slate-100 rounded text-xs">
                            {sub.department || 'General'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span className="px-2.5 py-1 bg-amber-50 text-amber-800 border border-amber-200 rounded-full font-bold font-mono">
                            × {sub.defaultCoefficient}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-slate-600">
                          <div className="flex items-center gap-1.5">
                            <span className="capitalize">{sub.modality?.replace(/_/g, ' ') || 'Theory Only'}</span>
                            <span className="text-slate-400">
                              ({sub.theoryCredits || 0}T / {sub.practicalCredits || 0}P)
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          {sub.isCompulsory ? (
                            <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded text-[11px] font-medium">
                              Compulsory
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-[11px]">
                              Elective / Optional
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() => setEditingSubject(sub)}
                              className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-slate-100 rounded transition"
                              title="Edit Subject"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteSubject(sub.id, sub.name)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition"
                              title="Delete Subject"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 6: ACADEMIC YEARS & PERIODS */}
        {activeTab === 'years_periods' && (
          <div className="space-y-6">
            {/* Academic Years Management */}
            <div>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Academic Years & Calendar Sessions</h2>
                  <p className="text-xs text-slate-500">
                    Define active academic sessions, start/end dates, working days, and historical archives
                  </p>
                </div>
                <button
                  onClick={() =>
                    setEditingYear({
                      startDate: `${new Date().getFullYear()}-09-01`,
                      endDate: `${new Date().getFullYear() + 1}-06-30`,
                      workingDaysPerWeek: 5,
                    })
                  }
                  className="px-3.5 py-2 bg-indigo-600 text-white rounded-lg text-xs font-medium hover:bg-indigo-700 flex items-center gap-1.5 shadow-sm transition"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create Academic Year</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {academicYears.map((ay) => (
                  <div
                    key={ay.id}
                    className={`bg-white rounded-xl border p-5 shadow-sm flex flex-col justify-between transition ${
                      ay.isCurrent
                        ? 'border-indigo-500 ring-2 ring-indigo-500/20'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-base font-bold text-slate-900">{ay.name}</span>
                        {ay.isCurrent ? (
                          <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold rounded-full flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            Active Year
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 bg-slate-100 text-slate-600 text-xs rounded-full capitalize">
                            {ay.status || 'Inactive'}
                          </span>
                        )}
                      </div>

                      <div className="mt-3 space-y-1.5 text-xs text-slate-600">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">Duration:</span>
                          <span className="font-medium text-slate-800">
                            {ay.startDate} → {ay.endDate}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">Working Days:</span>
                          <span className="font-medium text-slate-800">
                            {ay.workingDaysPerWeek || 5} days/week
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between">
                      {!ay.isCurrent ? (
                        <button
                          onClick={() => handleSetActiveYear(ay.id, ay.name)}
                          className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                        >
                          Set as Current Year
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">Current Session</span>
                      )}

                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => setEditingYear(ay)}
                          className="p-1.5 text-slate-400 hover:text-indigo-600 rounded transition"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        {!ay.isCurrent && (
                          <button
                            onClick={() => handleDeleteYear(ay.id, ay.name)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Academic Periods (Terms / Semesters / Trimesters / Quarters) */}
            <div className="mt-8 pt-6 border-t border-slate-200">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Academic Periods & Evaluation Divisions</h2>
                  <p className="text-xs text-slate-500">
                    Not hardcoded to Terms: Supports Semesters, Trimesters, Quarters, or Custom evaluation cycles
                  </p>
                </div>
                <button
                  onClick={() =>
                    setEditingTerm({
                      periodType: 'term',
                      sequenceOrder: academicTerms.length + 1,
                      weightPercentage: 33.33,
                    })
                  }
                  className="px-3.5 py-2 bg-indigo-600 text-white rounded-lg text-xs font-medium hover:bg-indigo-700 flex items-center gap-1.5 shadow-sm transition"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Academic Period</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {academicTerms.map((term, index) => (
                  <div
                    key={term.id}
                    className={`bg-white rounded-xl border p-5 shadow-sm flex flex-col justify-between transition ${
                      term.isCurrent
                        ? 'border-indigo-500 ring-2 ring-indigo-500/20'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-mono font-bold uppercase bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded">
                          {term.periodType || 'Term'} #{term.sequenceOrder}
                        </span>
                        {term.isCurrent ? (
                          <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold rounded-full flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            Current Period
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400 capitalize">{term.status || 'Upcoming'}</span>
                        )}
                      </div>

                      <h3 className="text-base font-bold text-slate-900 mt-2">{term.name}</h3>

                      <div className="mt-3 space-y-1 text-xs text-slate-600">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">Timeline:</span>
                          <span className="font-medium text-slate-800">
                            {term.startDate} → {term.endDate}
                          </span>
                        </div>
                        {term.weightPercentage !== undefined && (
                          <div className="flex items-center justify-between">
                            <span className="text-slate-400">Evaluation Weight:</span>
                            <span className="font-bold text-indigo-600">{term.weightPercentage}%</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between">
                      {!term.isCurrent ? (
                        <button
                          onClick={() => handleSetActiveTerm(term.id, term.name)}
                          className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                        >
                          Set as Current Period
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">Current Evaluation</span>
                      )}

                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => setEditingTerm(term)}
                          className="p-1.5 text-slate-400 hover:text-indigo-600 rounded transition"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteTerm(term.id, term.name)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 7: CURRICULUM PRESETS */}
        {activeTab === 'presets' && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Global Curriculum Presets & Blueprints</h2>
              <p className="text-xs text-slate-500">
                Bootstrap or switch your school structure in one click with preconfigured levels, departments, streams, classes, subjects, and period models
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {CURRICULUM_PRESETS.map((preset) => (
                <div
                  key={preset.id}
                  className="bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-md hover:border-indigo-300 transition p-6 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold bg-indigo-50 text-indigo-700 px-2.5 py-1 rounded-full border border-indigo-100">
                        {preset.badge || preset.region}
                      </span>
                      <span className="text-xs font-mono font-semibold bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
                        {preset.region}
                      </span>
                    </div>

                    <h3 className="text-base font-bold text-slate-900 mt-3">{preset.name}</h3>
                    <p className="text-xs text-slate-500 mt-1">{preset.description}</p>

                    {/* Structure Details Chips */}
                    <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                      <div className="bg-slate-50 p-2 rounded-lg border border-slate-100">
                        <span className="text-slate-400 block text-[10px]">Levels / Classes:</span>
                        <strong className="text-slate-800 font-semibold">
                          {preset.educationLevels.length} Levels ({preset.classLevels.length} Classes)
                        </strong>
                      </div>
                      <div className="bg-slate-50 p-2 rounded-lg border border-slate-100">
                        <span className="text-slate-400 block text-[10px]">Subjects Catalog:</span>
                        <strong className="text-slate-800 font-semibold">{preset.subjects.length} Subjects</strong>
                      </div>
                      <div className="bg-slate-50 p-2 rounded-lg border border-slate-100">
                        <span className="text-slate-400 block text-[10px]">Departments:</span>
                        <strong className="text-slate-800 font-semibold">{preset.departments.length} Depts</strong>
                      </div>
                      <div className="bg-slate-50 p-2 rounded-lg border border-slate-100">
                        <span className="text-slate-400 block text-[10px]">Evaluation Cycle:</span>
                        <strong className="text-slate-800 font-semibold capitalize">
                          {preset.periods.length} {preset.periods[0]?.periodType || 'Period'}(s)
                        </strong>
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between">
                    <button
                      onClick={() => setPresetModal(preset)}
                      className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold shadow-sm transition flex items-center justify-center gap-1.5"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Preview & Apply Preset</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 8: HEALTH & DIAGNOSTICS */}
        {activeTab === 'health' && healthReport && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
              <div className="flex items-center gap-3">
                <div
                  className={`p-3 rounded-xl ${
                    healthReport.isHealthy ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                  }`}
                >
                  {healthReport.isHealthy ? (
                    <CheckCircle2 className="w-6 h-6" />
                  ) : (
                    <AlertTriangle className="w-6 h-6" />
                  )}
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Academic Structure Health Status</h2>
                  <p className="text-xs text-slate-500">
                    Continuous validation engine verifying tenant integrity, active session linkages, and coefficient consistency
                  </p>
                </div>
              </div>

              {/* Status Banner */}
              <div
                className={`mt-6 p-4 rounded-xl border ${
                  healthReport.isHealthy
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                <div className="font-semibold text-sm">
                  {healthReport.isHealthy
                    ? 'All Structure Health Checks Passed'
                    : 'Configuration Warnings Detected'}
                </div>
                <div className="text-xs mt-1">
                  {healthReport.isHealthy
                    ? 'The academic hierarchy is properly linked and ready for student enrollment, examination grading, and term report generation.'
                    : 'Review the issues and warnings below to ensure proper grading and report card generation.'}
                </div>
              </div>

              {/* Issues & Warnings List */}
              {(healthReport.issues.length > 0 || healthReport.warnings.length > 0) && (
                <div className="mt-6 space-y-3">
                  {healthReport.issues.map((issue, idx) => (
                    <div
                      key={`issue_${idx}`}
                      className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg text-xs flex items-start gap-2"
                    >
                      <X className="w-4 h-4 text-rose-600 mt-0.5 shrink-0" />
                      <span>{issue}</span>
                    </div>
                  ))}

                  {healthReport.warnings.map((warn, idx) => (
                    <div
                      key={`warn_${idx}`}
                      className="p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg text-xs flex items-start gap-2"
                    >
                      <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                      <span>{warn}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Summary Stats Table */}
              <div className="mt-6 pt-6 border-t border-slate-200 grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                <div>
                  <span className="text-slate-400 block">Active Year</span>
                  <strong className="text-slate-800 text-sm">
                    {healthReport.activeAcademicYear?.name || 'None'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 block">Active Period</span>
                  <strong className="text-slate-800 text-sm">
                    {healthReport.activeAcademicPeriod?.name || 'None'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 block">Total Subjects</span>
                  <strong className="text-slate-800 text-sm">{healthReport.totalSubjects}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block">Total Coefficient Sum</span>
                  <strong className="text-slate-800 text-sm">{healthReport.totalCoefficientSum}</strong>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* --- MODALS --- */}

      {/* 1. Edit Education Level Modal */}
      {editingLevel && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-scale-in">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {editingLevel.id ? 'Edit Education Level' : 'Create Education Level'}
              </h3>
              <button onClick={() => setEditingLevel(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveLevel} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Division / Level Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Upper High School Division"
                  value={editingLevel.name || ''}
                  onChange={(e) => setEditingLevel({ ...editingLevel, name: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Code *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. HIGH"
                    value={editingLevel.code || ''}
                    onChange={(e) => setEditingLevel({ ...editingLevel, code: e.target.value.toUpperCase() })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 font-mono focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Sequence Order</label>
                  <input
                    type="number"
                    value={editingLevel.sequenceOrder || 1}
                    onChange={(e) =>
                      setEditingLevel({ ...editingLevel, sequenceOrder: parseInt(e.target.value) || 1 })
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Min Age (Years)</label>
                  <input
                    type="number"
                    value={editingLevel.minAge || 5}
                    onChange={(e) =>
                      setEditingLevel({ ...editingLevel, minAge: parseInt(e.target.value) || 5 })
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Max Age (Years)</label>
                  <input
                    type="number"
                    value={editingLevel.maxAge || 18}
                    onChange={(e) =>
                      setEditingLevel({ ...editingLevel, maxAge: parseInt(e.target.value) || 18 })
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Description</label>
                <textarea
                  rows={2}
                  placeholder="Optional description of this academic division..."
                  value={editingLevel.description || ''}
                  onChange={(e) => setEditingLevel({ ...editingLevel, description: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingLevel(null)}
                  className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 text-white rounded-lg font-semibold hover:bg-indigo-700 shadow-sm"
                >
                  Save Level
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2. Edit Department Modal */}
      {editingDepartment && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-scale-in">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {editingDepartment.id ? 'Edit Department' : 'Create Department'}
              </h3>
              <button onClick={() => setEditingDepartment(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDepartment} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Department Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Natural & Physical Sciences"
                  value={editingDepartment.name || ''}
                  onChange={(e) => setEditingDepartment({ ...editingDepartment, name: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Code *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. SCI"
                    value={editingDepartment.code || ''}
                    onChange={(e) =>
                      setEditingDepartment({ ...editingDepartment, code: e.target.value.toUpperCase() })
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 font-mono focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Accent Color</label>
                  <input
                    type="color"
                    value={editingDepartment.color || '#2563eb'}
                    onChange={(e) => setEditingDepartment({ ...editingDepartment, color: e.target.value })}
                    className="w-full h-9 bg-slate-50 border border-slate-200 rounded-lg px-1 py-1 cursor-pointer"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Head of Department (Faculty Lead)</label>
                <input
                  type="text"
                  placeholder="e.g. Prof. Rosalind Franklin"
                  value={editingDepartment.headOfDepartmentName || ''}
                  onChange={(e) =>
                    setEditingDepartment({ ...editingDepartment, headOfDepartmentName: e.target.value })
                  }
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Description</label>
                <textarea
                  rows={2}
                  placeholder="Subjects and scope under this department..."
                  value={editingDepartment.description || ''}
                  onChange={(e) => setEditingDepartment({ ...editingDepartment, description: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingDepartment(null)}
                  className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 text-white rounded-lg font-semibold hover:bg-indigo-700 shadow-sm"
                >
                  Save Department
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3. Edit Class Level Modal */}
      {editingClassLevel && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-scale-in">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {editingClassLevel.id ? 'Edit Class Level' : 'Create Class Level'}
              </h3>
              <button onClick={() => setEditingClassLevel(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveClassLevel} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Class Level Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Form 1, Grade 10, Primary 4, Lower Sixth"
                  value={editingClassLevel.name || ''}
                  onChange={(e) => setEditingClassLevel({ ...editingClassLevel, name: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Code / Short Label</label>
                  <input
                    type="text"
                    placeholder="e.g. F1, G10, L6"
                    value={editingClassLevel.code || ''}
                    onChange={(e) =>
                      setEditingClassLevel({ ...editingClassLevel, code: e.target.value.toUpperCase() })
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 font-mono focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Numeric Level</label>
                  <input
                    type="number"
                    value={editingClassLevel.numericLevel || 1}
                    onChange={(e) =>
                      setEditingClassLevel({
                        ...editingClassLevel,
                        numericLevel: parseInt(e.target.value) || 1,
                      })
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Education Level Tier</label>
                <select
                  value={editingClassLevel.educationLevelId || ''}
                  onChange={(e) =>
                    setEditingClassLevel({ ...editingClassLevel, educationLevelId: e.target.value })
                  }
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                >
                  <option value="">-- Select Parent Level --</option>
                  {educationLevels.map((lvl) => (
                    <option key={lvl.id} value={lvl.id}>
                      {lvl.name} ({lvl.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingClassLevel(null)}
                  className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 text-white rounded-lg font-semibold hover:bg-indigo-700 shadow-sm"
                >
                  Save Class Level
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 4. Edit Class Section Modal */}
      {editingSection && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-scale-in">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {editingSection.id ? 'Edit Class Section' : 'Create Class Section / Room'}
              </h3>
              <button onClick={() => setEditingSection(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSection} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Parent Class Level *</label>
                <select
                  required
                  value={editingSection.classLevelId || ''}
                  onChange={(e) => setEditingSection({ ...editingSection, classLevelId: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                >
                  <option value="">-- Choose Class --</option>
                  {classLevels.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Section Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Form 1A, 10-A (Honors), Grade 3-Blue"
                  value={editingSection.name || ''}
                  onChange={(e) => setEditingSection({ ...editingSection, name: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Stream / Pathway</label>
                  <select
                    value={editingSection.streamId || ''}
                    onChange={(e) => setEditingSection({ ...editingSection, streamId: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                  >
                    <option value="">General Stream</option>
                    {streams.map((str) => (
                      <option key={str.id} value={str.id}>
                        {str.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Student Capacity</label>
                  <input
                    type="number"
                    value={editingSection.capacity || 30}
                    onChange={(e) =>
                      setEditingSection({ ...editingSection, capacity: parseInt(e.target.value) || 30 })
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Room / Building</label>
                  <input
                    type="text"
                    placeholder="e.g. Room 204, Science Wing"
                    value={editingSection.roomNumber || ''}
                    onChange={(e) => setEditingSection({ ...editingSection, roomNumber: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Class Teacher</label>
                  <input
                    type="text"
                    placeholder="e.g. Dr. Euler"
                    value={editingSection.classTeacherName || ''}
                    onChange={(e) =>
                      setEditingSection({ ...editingSection, classTeacherName: e.target.value })
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingSection(null)}
                  className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 text-white rounded-lg font-semibold hover:bg-indigo-700 shadow-sm"
                >
                  Save Section
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 5. Edit Subject Modal */}
      {editingSubject && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 animate-scale-in">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {editingSubject.id ? 'Edit Subject' : 'Add Subject to Catalog'}
              </h3>
              <button onClick={() => setEditingSubject(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSubject} className="mt-4 space-y-4 text-xs">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Subject Code *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. MTH-201"
                    value={editingSubject.code || ''}
                    onChange={(e) =>
                      setEditingSubject({ ...editingSubject, code: e.target.value.toUpperCase() })
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 font-mono focus:outline-hidden"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Subject Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Advanced AP Calculus"
                    value={editingSubject.name || ''}
                    onChange={(e) => setEditingSubject({ ...editingSubject, name: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Department</label>
                  <select
                    value={editingSubject.departmentId || ''}
                    onChange={(e) =>
                      setEditingSubject({ ...editingSubject, departmentId: e.target.value })
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                  >
                    <option value="">General</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Coefficient Multiplier *
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    required
                    value={editingSubject.defaultCoefficient || 3}
                    onChange={(e) =>
                      setEditingSubject({
                        ...editingSubject,
                        defaultCoefficient: parseFloat(e.target.value) || 1,
                      })
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 font-mono focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Modality</label>
                  <select
                    value={editingSubject.modality || 'theory_only'}
                    onChange={(e) =>
                      setEditingSubject({
                        ...editingSubject,
                        modality: e.target.value as any,
                      })
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                  >
                    <option value="theory_only">Theory Only</option>
                    <option value="practical_only">Practical Only</option>
                    <option value="theory_and_practical">Theory & Practical</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Theory Credits</label>
                  <input
                    type="number"
                    value={editingSubject.theoryCredits ?? 3}
                    onChange={(e) =>
                      setEditingSubject({
                        ...editingSubject,
                        theoryCredits: parseInt(e.target.value) || 0,
                      })
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Practical Credits</label>
                  <input
                    type="number"
                    value={editingSubject.practicalCredits ?? 0}
                    onChange={(e) =>
                      setEditingSubject({
                        ...editingSubject,
                        practicalCredits: parseInt(e.target.value) || 0,
                      })
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={editingSubject.category || 'core'}
                    onChange={(e) =>
                      setEditingSubject({
                        ...editingSubject,
                        category: e.target.value as any,
                      })
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                  >
                    <option value="core">Core Subject</option>
                    <option value="elective">Elective Subject</option>
                    <option value="vocational">Vocational</option>
                    <option value="remedial">Remedial / Support</option>
                  </select>
                </div>

                <div className="flex items-center gap-2 pt-6">
                  <input
                    type="checkbox"
                    id="isCompulsory"
                    checked={editingSubject.isCompulsory ?? true}
                    onChange={(e) =>
                      setEditingSubject({
                        ...editingSubject,
                        isCompulsory: e.target.checked,
                        isCore: e.target.checked,
                      })
                    }
                    className="w-4 h-4 text-indigo-600 rounded"
                  />
                  <label htmlFor="isCompulsory" className="font-semibold text-slate-700 cursor-pointer">
                    Compulsory for all students
                  </label>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingSubject(null)}
                  className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 text-white rounded-lg font-semibold hover:bg-indigo-700 shadow-sm"
                >
                  Save Subject
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 6. Edit Academic Year Modal */}
      {editingYear && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-scale-in">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {editingYear.id ? 'Edit Academic Year' : 'Create Academic Year Session'}
              </h3>
              <button onClick={() => setEditingYear(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveYear} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Academic Year Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. 2025-2026, 2025/2026 Academic Session"
                  value={editingYear.name || ''}
                  onChange={(e) => setEditingYear({ ...editingYear, name: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Start Date *</label>
                  <input
                    type="date"
                    required
                    value={editingYear.startDate || ''}
                    onChange={(e) => setEditingYear({ ...editingYear, startDate: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">End Date *</label>
                  <input
                    type="date"
                    required
                    value={editingYear.endDate || ''}
                    onChange={(e) => setEditingYear({ ...editingYear, endDate: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="isCurrentYear"
                  checked={editingYear.isCurrent || false}
                  onChange={(e) => setEditingYear({ ...editingYear, isCurrent: e.target.checked })}
                  className="w-4 h-4 text-indigo-600 rounded"
                />
                <label htmlFor="isCurrentYear" className="font-semibold text-slate-700 cursor-pointer">
                  Set as Current Active Academic Year
                </label>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingYear(null)}
                  className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 text-white rounded-lg font-semibold hover:bg-indigo-700 shadow-sm"
                >
                  Save Academic Year
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 7. Edit Academic Term / Period Modal */}
      {editingTerm && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-scale-in">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {editingTerm.id ? 'Edit Academic Period' : 'Create Academic Period'}
              </h3>
              <button onClick={() => setEditingTerm(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTerm} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Period Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. First Semester, Term 1, Autumn Trimester"
                  value={editingTerm.name || ''}
                  onChange={(e) => setEditingTerm({ ...editingTerm, name: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Period Type</label>
                  <select
                    value={editingTerm.periodType || 'term'}
                    onChange={(e) => setEditingTerm({ ...editingTerm, periodType: e.target.value as any })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                  >
                    <option value="term">Standard Term</option>
                    <option value="semester">Semester (2 per year)</option>
                    <option value="trimester">Trimester (3 per year)</option>
                    <option value="quarter">Quarter (4 per year)</option>
                    <option value="custom">Custom Period</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Sequence Order</label>
                  <input
                    type="number"
                    value={editingTerm.sequenceOrder || 1}
                    onChange={(e) =>
                      setEditingTerm({ ...editingTerm, sequenceOrder: parseInt(e.target.value) || 1 })
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Start Date *</label>
                  <input
                    type="date"
                    required
                    value={editingTerm.startDate || ''}
                    onChange={(e) => setEditingTerm({ ...editingTerm, startDate: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">End Date *</label>
                  <input
                    type="date"
                    required
                    value={editingTerm.endDate || ''}
                    onChange={(e) => setEditingTerm({ ...editingTerm, endDate: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Evaluation Weight (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={editingTerm.weightPercentage || 33.33}
                    onChange={(e) =>
                      setEditingTerm({
                        ...editingTerm,
                        weightPercentage: parseFloat(e.target.value) || 33.33,
                      })
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-hidden"
                  />
                </div>

                <div className="flex items-center gap-2 pt-6">
                  <input
                    type="checkbox"
                    id="isCurrentTerm"
                    checked={editingTerm.isCurrent || false}
                    onChange={(e) => setEditingTerm({ ...editingTerm, isCurrent: e.target.checked })}
                    className="w-4 h-4 text-indigo-600 rounded"
                  />
                  <label htmlFor="isCurrentTerm" className="font-semibold text-slate-700 cursor-pointer">
                    Current Period
                  </label>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingTerm(null)}
                  className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 text-white rounded-lg font-semibold hover:bg-indigo-700 shadow-sm"
                >
                  Save Period
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 8. Preset Application Confirmation Modal */}
      {presetModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 animate-scale-in">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="text-2xl">{presetModal.icon}</span>
                <div>
                  <h3 className="text-base font-bold text-slate-900">{presetModal.name}</h3>
                  <span className="text-xs text-slate-500">{presetModal.region}</span>
                </div>
              </div>
              <button onClick={() => setPresetModal(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <p className="text-slate-600">{presetModal.description}</p>

              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
                <div className="font-semibold text-slate-900">What will be configured:</div>
                <ul className="space-y-1 text-slate-600 list-disc list-inside">
                  <li>
                    <strong>{presetModal.educationLevels.length} Education Levels:</strong>{' '}
                    {presetModal.educationLevels.map((l) => l.name).join(', ')}
                  </li>
                  <li>
                    <strong>{presetModal.classLevels.length} Classes:</strong>{' '}
                    {presetModal.classLevels.map((c) => c.name).join(', ')}
                  </li>
                  <li>
                    <strong>{presetModal.departments.length} Departments:</strong>{' '}
                    {presetModal.departments.map((d) => d.name).join(', ')}
                  </li>
                  <li>
                    <strong>{presetModal.subjects.length} Catalog Subjects:</strong> with calibrated regional coefficients
                  </li>
                  <li>
                    <strong>Academic Cycle:</strong>{' '}
                    {presetModal.academicPeriods.map((p) => p.name).join(', ')}
                  </li>
                </ul>
              </div>

              <div className="p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                <span>
                  Applying this preset will overwrite the current academic structure for this school tenant. Existing student records are preserved.
                </span>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPresetModal(null)}
                className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleApplyPreset(presetModal)}
                className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-xs font-semibold hover:bg-indigo-700 shadow-sm"
              >
                Confirm & Apply Structure
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
