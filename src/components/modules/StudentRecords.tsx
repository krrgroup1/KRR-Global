import React, { useEffect, useState } from 'react';
import { useTenant } from '../../context/TenantContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiClient } from '../../services/api/apiClient.ts';
import { InterrelatedClassPicker } from '../common/InterrelatedClassPicker.tsx';
import {
  GraduationCap,
  Search,
  Phone,
  Mail,
  Plus,
  BookOpen,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

type LevelFilter = 'all' | 'nursery' | 'primary' | 'secondary';

const LEVEL_BADGE: Record<string, string> = {
  nursery: 'bg-amber-50 text-amber-800 border-amber-200',
  primary: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  secondary: 'bg-blue-50 text-blue-800 border-blue-200',
};

export const StudentRecords: React.FC = () => {
  const { currentSchool } = useTenant();
  const { hasPerm } = useAuth();

  const [students, setStudents] = useState<any[]>([]);
  const [hierarchy, setHierarchy] = useState<any>(null);
  const [registrations, setRegistrations] = useState<any[]>([]);
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('all');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [showEnrollForm, setShowEnrollForm] = useState(false);
  const [showRegForm, setShowRegForm] = useState(false);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const [enrollForm, setEnrollForm] = useState({
    firstName: '',
    lastName: '',
    gender: 'female',
    dateOfBirth: '2011-05-12',
    educationLevelCode: 'secondary' as 'nursery' | 'primary' | 'secondary',
    educationSystemId: '',
    educationTypeId: '',
    programmeId: '',
    sectionId: '',
    subsectionId: '',
    tradeId: '',
    currentClassLevelId: '',
    currentSectionId: '',
    guardianName: '',
    guardianPhone: '',
    guardianEmail: '',
  });

  const loadData = async () => {
    try {
      const [stuRes, hRes] = await Promise.all([
        apiClient.get('/students'),
        apiClient.get('/academic-engine/hierarchy').catch(() => null),
      ]);
      const list = stuRes.students || [];
      setStudents(list);
      setHierarchy(hRes);
      if (list.length && !selectedStudentId) {
        setSelectedStudentId(list[0].id);
      }
      if (hRes && !enrollForm.programmeId) {
        const firstProg = hRes.programmes?.[0];
        const firstLvl = hRes.classLevels?.[0];
        const firstCs = hRes.classSections?.[0];
        const rawLevel = String(firstLvl?.education_level_code || 'secondary').toLowerCase();
        const inferredLevel: 'nursery' | 'primary' | 'secondary' =
          rawLevel === 'nursery' || rawLevel === 'primary' ? rawLevel : 'secondary';
        setEnrollForm((f) => ({
          ...f,
          educationLevelCode: f.educationLevelCode || inferredLevel,
          educationSystemId: firstProg?.education_system_id || hRes.systems?.[0]?.id || '',
          educationTypeId: firstProg?.education_type_id || hRes.educationTypes?.[0]?.id || '',
          programmeId: firstProg?.id || '',
          currentClassLevelId: firstLvl?.id || '',
          currentSectionId: firstCs?.id || '',
        }));
      }
    } catch (err: any) {
      setStudents([]);
      setError(err?.message || 'Unable to load students from the live database.');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const getStudentLevel = (stu: any): 'nursery' | 'primary' | 'secondary' => {
    const raw = String(stu?.educationLevelCode || stu?.education_level_code || 'secondary').toLowerCase();
    if (raw === 'nursery' || raw === 'primary') return raw;
    return 'secondary';
  };

  const levelFilteredList =
    levelFilter === 'all' ? students : students.filter((s) => getStudentLevel(s) === levelFilter);

  const filteredStudents = levelFilteredList.filter(
    (s) =>
      `${s.firstName} ${s.lastName}`.toLowerCase().includes(searchTerm.toLowerCase()) ||
      String(s.admissionNumber || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  const selectedStudent = filteredStudents.find((s) => s.id === selectedStudentId) || filteredStudents[0] || null;

  useEffect(() => {
    if (!selectedStudent?.id) {
      setRegistrations([]);
      return;
    }
    apiClient
      .get(`/academic-engine/student-registrations?studentId=${encodeURIComponent(selectedStudent.id)}`)
      .then((res) => setRegistrations(res.registrations || []))
      .catch(() => setRegistrations([]));
  }, [selectedStudent?.id]);

  const getSectionName = (stu: any) => {
    if (stu.classSectionName) return stu.classSectionName;
    return (hierarchy?.classSections || []).find((s: any) => s.id === stu.currentSectionId)?.name || 'Class Section';
  };

  const handleEnrollStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const res = await apiClient.post('/students', enrollForm);
      setNotice(`Enrolled student (${res.admissionNumber}). Assign their authorized subjects next.`);
      setShowEnrollForm(false);
      setEnrollForm((f) => ({ ...f, firstName: '', lastName: '', guardianName: '', guardianPhone: '', guardianEmail: '' }));
      await loadData();
      if (res.id) setSelectedStudentId(res.id);
    } catch (err: any) {
      setError(err.message || 'Unable to register student.');
    }
  };

  const handleRegisterSubjects = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudent || selectedSubjectIds.length === 0) return;
    setError('');
    setNotice('');
    try {
      const res = await apiClient.post('/academic-engine/student-registrations', {
        studentId: selectedStudent.id,
        academicYearId: selectedStudent.currentAcademicYearId || 'ay_2025',
        classLevelId: selectedStudent.currentClassLevelId,
        classSectionId: selectedStudent.currentSectionId,
        subjectIds: selectedSubjectIds,
      });
      setNotice(`Registered ${res.registeredCount} authorized subjects for ${selectedStudent.firstName} ${selectedStudent.lastName}.`);
      setShowRegForm(false);
      setSelectedSubjectIds([]);
      const regRes = await apiClient.get(`/academic-engine/student-registrations?studentId=${encodeURIComponent(selectedStudent.id)}`);
      setRegistrations(regRes.registrations || []);
    } catch (err: any) {
      setError(err.message || 'Subject registration failed.');
    }
  };

  const programmes = hierarchy?.programmes || [];
  const sections = hierarchy?.sections || [];
  const subsections = hierarchy?.subsections || [];
  const trades = hierarchy?.trades || [];
  const classLevels = hierarchy?.classLevels || [];
  const classSections = hierarchy?.classSections || [];
  const subjects = hierarchy?.subjects || [];

  const eligibleSubjects = selectedStudent
    ? subjects.filter(
        (sub: any) =>
          !selectedStudent.educationSystemId ||
          !sub.education_system_id ||
          sub.education_system_id === selectedStudent.educationSystemId
      )
    : subjects;

  return (
    <div className="space-y-6 p-6 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="inline-flex items-center space-x-2 text-xs font-bold uppercase tracking-wider text-blue-600 mb-1">
            <GraduationCap className="w-4 h-4" />
            <span>Operational Module · Core Entity</span>
          </div>
          <h2 className="text-xl font-bold text-slate-900">Student Master Directory</h2>
          <p className="text-xs text-slate-500">
            Bilingual academic placement, technical trade assignment, and explicit subject registration for {currentSchool.name}.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="text-xs bg-slate-100 text-slate-700 px-3 py-1.5 rounded-lg border border-slate-200 font-semibold tabular-nums">
            {students.length} Students
          </div>
          {hasPerm('students', 'create') && (
            <button
              type="button"
              onClick={() => setShowEnrollForm(!showEnrollForm)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Enroll Student</span>
            </button>
          )}
        </div>
      </div>

      {/* Education Level Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        {([
          ['all', `All Levels (${students.length})`],
          ['nursery', `Nursery (${students.filter((s) => getStudentLevel(s) === 'nursery').length})`],
          ['primary', `Primary (${students.filter((s) => getStudentLevel(s) === 'primary').length})`],
          ['secondary', `Secondary (${students.filter((s) => getStudentLevel(s) === 'secondary').length})`],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setLevelFilter(key)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              levelFilter === key
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {label}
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

      {showEnrollForm && (
        <form onSubmit={handleEnrollStudent} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Register Student into Academic System &amp; Programme</h3>
          <div className="grid sm:grid-cols-4 gap-3">
            <input required placeholder="First Name *" value={enrollForm.firstName} onChange={(e) => setEnrollForm({ ...enrollForm, firstName: e.target.value })} className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <input required placeholder="Last Name *" value={enrollForm.lastName} onChange={(e) => setEnrollForm({ ...enrollForm, lastName: e.target.value })} className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <select value={enrollForm.gender} onChange={(e) => setEnrollForm({ ...enrollForm, gender: e.target.value })} className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
              <option value="female">Female</option>
              <option value="male">Male</option>
            </select>
            <input type="date" value={enrollForm.dateOfBirth} onChange={(e) => setEnrollForm({ ...enrollForm, dateOfBirth: e.target.value })} className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <select
              value={enrollForm.programmeId}
              onChange={(e) => {
                const pr = programmes.find((p: any) => p.id === e.target.value);
                setEnrollForm({
                  ...enrollForm,
                  programmeId: e.target.value,
                  educationSystemId: pr?.education_system_id || enrollForm.educationSystemId,
                  educationTypeId: pr?.education_type_id || enrollForm.educationTypeId,
                });
              }}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            >
              <option value="">Select Programme...</option>
              {programmes.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <select value={enrollForm.sectionId} onChange={(e) => setEnrollForm({ ...enrollForm, sectionId: e.target.value })} className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
              <option value="">Section / Série (General)</option>
              {sections.filter((s: any) => !enrollForm.programmeId || s.programme_id === enrollForm.programmeId).map((s: any) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <select value={enrollForm.tradeId} onChange={(e) => setEnrollForm({ ...enrollForm, tradeId: e.target.value })} className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
              <option value="">Technical Trade (If Technical)</option>
              {trades.map((t: any) => <option key={t.id} value={t.id}>{t.code} — {t.name}</option>)}
            </select>
          </div>
          <div className="grid sm:grid-cols-2 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Education Level</label>
              <select
                value={enrollForm.educationLevelCode}
                onChange={(e) => setEnrollForm({ ...enrollForm, educationLevelCode: e.target.value as 'nursery' | 'primary' | 'secondary' })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="nursery">Nursery</option>
                <option value="primary">Primary</option>
                <option value="secondary">Secondary</option>
              </select>
            </div>
            <InterrelatedClassPicker
              classLevels={classLevels}
              sections={classSections}
              selectedLevel={enrollForm.educationLevelCode}
              selectedClassId={enrollForm.currentClassLevelId}
              selectedSectionId={enrollForm.currentSectionId}
              allowAllClassesOption={false}
              label="Assigned Class & Stream (All Levels)"
              placeholder="Pick any Nursery, Primary, or Secondary class..."
              onSelect={(sel) =>
                setEnrollForm((f) => ({
                  ...f,
                  educationLevelCode: sel.educationLevelCode,
                  currentClassLevelId: sel.classLevelId,
                  currentSectionId: sel.classSectionId || f.currentSectionId,
                }))
              }
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <input placeholder="Guardian Full Name" value={enrollForm.guardianName} onChange={(e) => setEnrollForm({ ...enrollForm, guardianName: e.target.value })} className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <input placeholder="Guardian Phone" value={enrollForm.guardianPhone} onChange={(e) => setEnrollForm({ ...enrollForm, guardianPhone: e.target.value })} className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowEnrollForm(false)} className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs">Cancel</button>
            <button type="submit" className="px-4 py-1.5 bg-slate-900 text-white rounded-lg text-xs font-semibold">Complete Enrollment</button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-3">
          <div className="flex items-center space-x-2 border border-slate-200 rounded-lg px-2.5 py-1.5 bg-slate-50">
            <Search className="w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search by name or admission #..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full text-xs bg-transparent focus:outline-hidden"
            />
          </div>

          <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
            {filteredStudents.map((s) => {
              const isSelected = s.id === selectedStudent?.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedStudentId(s.id)}
                  className={`w-full p-3 rounded-lg border text-left transition-all flex items-center space-x-3 ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50/60 ring-1 ring-blue-500/20'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <img
                    src={s.photoUrl || 'https://images.unsplash.com/photo-1544717305-2782549b5136?auto=format&fit=crop&w=120&q=80'}
                    alt={`${s.firstName} ${s.lastName}`}
                    className="w-10 h-10 rounded-full object-cover border border-slate-200"
                  />
                  <div className="truncate flex-1">
                    <div className="font-bold text-xs text-slate-900 truncate flex items-center gap-1.5">
                      <span className="truncate">{s.firstName} {s.lastName}</span>
                      <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase shrink-0 ${LEVEL_BADGE[getStudentLevel(s)]}`}>
                        {getStudentLevel(s)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono truncate">
                      {s.admissionNumber} · {s.classLevelName || getSectionName(s)}
                    </div>
                  </div>
                  <span className="text-[10px] uppercase font-bold text-emerald-700">{s.status}</span>
                </button>
              );
            })}
            {filteredStudents.length === 0 && (
              <div className="p-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg">
                No students found in this education level yet.
              </div>
            )}
          </div>
        </div>

        {selectedStudent ? (
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div className="flex items-center space-x-4">
                <img
                  src={selectedStudent.photoUrl || 'https://images.unsplash.com/photo-1544717305-2782549b5136?auto=format&fit=crop&w=120&q=80'}
                  alt={`${selectedStudent.firstName} ${selectedStudent.lastName}`}
                  className="w-16 h-16 rounded-xl object-cover border-2 border-slate-200 shadow-xs"
                />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-bold text-slate-900">
                      {selectedStudent.firstName} {selectedStudent.middleName} {selectedStudent.lastName}
                    </h3>
                    <span className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${LEVEL_BADGE[getStudentLevel(selectedStudent)]}`}>
                      {getStudentLevel(selectedStudent)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 font-mono">
                    Admission #: <span className="font-bold text-slate-800">{selectedStudent.admissionNumber}</span> · Enrolled: {selectedStudent.enrollmentDate}
                  </p>
                </div>
              </div>
              {hasPerm('students', 'edit') && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedSubjectIds(registrations.map((r) => r.subject_id));
                    setShowRegForm(!showRegForm);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold hover:bg-slate-50"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Manage Registered Subjects ({registrations.length})</span>
                </button>
              )}
            </div>

            {/* Academic System & Programme Placement */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                <span className="text-[10px] text-slate-400 block font-semibold">Education System</span>
                <span className="text-xs font-bold text-slate-800">{selectedStudent.educationSystemName || 'Standard Curriculum'}</span>
              </div>
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                <span className="text-[10px] text-slate-400 block font-semibold">Programme / Track</span>
                <span className="text-xs font-bold text-slate-800">{selectedStudent.programmeName || 'General Education'}</span>
              </div>
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                <span className="text-[10px] text-slate-400 block font-semibold">Section / Technical Trade</span>
                <span className="text-xs font-bold text-slate-800">
                  {selectedStudent.tradeCode
                    ? `${selectedStudent.tradeCode} — ${selectedStudent.tradeName}`
                    : selectedStudent.academicSectionName || getSectionName(selectedStudent)}
                </span>
              </div>
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                <span className="text-[10px] text-slate-400 block font-semibold">Class &amp; Stream</span>
                <span className="text-xs font-bold text-slate-800">
                  {selectedStudent.classLevelName || ''} {getSectionName(selectedStudent)}
                </span>
              </div>
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                <span className="text-[10px] text-slate-400 block font-semibold">Gender / DOB</span>
                <span className="text-xs font-bold text-slate-800 capitalize">
                  {selectedStudent.gender} · {selectedStudent.dateOfBirth}
                </span>
              </div>
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                <span className="text-[10px] text-slate-400 block font-semibold">Medical Notes</span>
                <span className="text-xs font-bold text-slate-800">{selectedStudent.medicalNotes || 'Cleared'}</span>
              </div>
            </div>

            {showRegForm && (
              <form onSubmit={handleRegisterSubjects} className="border border-slate-200 rounded-xl p-4 bg-slate-50 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-900">
                    Authorized Subject Registration ({selectedStudent.educationSystemName || 'Active System'})
                  </h4>
                  <span className="text-[11px] text-slate-500">Cross-system mixing blocked automatically</span>
                </div>
                <div className="grid sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto">
                  {eligibleSubjects.map((sub: any) => {
                    const checked = selectedSubjectIds.includes(sub.id);
                    return (
                      <label key={sub.id} className="flex items-center gap-2 bg-white border border-slate-200 rounded px-2.5 py-1.5 text-xs">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) setSelectedSubjectIds([...selectedSubjectIds, sub.id]);
                            else setSelectedSubjectIds(selectedSubjectIds.filter((id) => id !== sub.id));
                          }}
                        />
                        <span className="truncate font-medium text-slate-800">{sub.name}</span>
                        <span className="text-[10px] font-mono text-slate-400 ml-auto">{sub.code || sub.language}</span>
                      </label>
                    );
                  })}
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setShowRegForm(false)} className="px-3 py-1 border border-slate-300 bg-white rounded text-xs">Cancel</button>
                  <button type="submit" className="px-3 py-1 bg-slate-900 text-white rounded text-xs font-semibold">Save Subject Registration</button>
                </div>
              </form>
            )}

            {registrations.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Authorized Registered Subjects ({registrations.length})
                </h4>
                <div className="grid sm:grid-cols-2 gap-2">
                  {registrations.map((reg: any) => (
                    <div key={reg.id} className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800">{reg.subject_name}</span>
                      <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                        {reg.coefficient ? `Coeff ${reg.coefficient}` : reg.registration_type}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Guardians & Emergency Contacts */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Guardians &amp; Emergency Contacts
              </h4>
              <div className="space-y-2">
                {(selectedStudent.guardians || []).map((g: any, idx: number) => (
                  <div
                    key={idx}
                    className="p-3.5 bg-slate-50 rounded-lg border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center space-x-2">
                        <span className="font-bold text-xs text-slate-900">{g.fullName || g.full_name}</span>
                        <span className="text-[10px] font-semibold bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded border border-blue-200 capitalize">
                          {g.relationship}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center space-x-3 mt-1">
                        <span className="flex items-center space-x-1">
                          <Phone className="w-3 h-3 text-slate-400" />
                          <span>{g.phone}</span>
                        </span>
                        <span className="flex items-center space-x-1">
                          <Mail className="w-3 h-3 text-slate-400" />
                          <span>{g.email}</span>
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-8 text-center text-slate-400">
            Select a student to view full details.
          </div>
        )}
      </div>
    </div>
  );
};
