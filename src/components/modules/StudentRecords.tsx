import React, { useEffect, useState } from 'react';
import { useEngine } from '../../context/EngineContext.tsx';
import { useTenant } from '../../context/TenantContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiClient } from '../../services/api/apiClient.ts';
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

export const StudentRecords: React.FC = () => {
  const { currentSchool } = useTenant();
  const { hasPerm } = useAuth();
  const { students: engineStudents, classSections: engineSections } = useEngine();

  const [students, setStudents] = useState<any[]>([]);
  const [hierarchy, setHierarchy] = useState<any>(null);
  const [registrations, setRegistrations] = useState<any[]>([]);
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
        setEnrollForm((f) => ({
          ...f,
          educationSystemId: firstProg?.education_system_id || hRes.systems?.[0]?.id || '',
          educationTypeId: firstProg?.education_type_id || hRes.educationTypes?.[0]?.id || '',
          programmeId: firstProg?.id || '',
          currentClassLevelId: firstLvl?.id || '',
          currentSectionId: firstCs?.id || '',
        }));
      }
    } catch {
      setStudents(engineStudents);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const activeList = students.length > 0 ? students : engineStudents;
  const selectedStudent = activeList.find((s) => s.id === selectedStudentId) || activeList[0];

  useEffect(() => {
    if (!selectedStudent?.id) return;
    apiClient
      .get(`/academic-engine/student-registrations?studentId=${encodeURIComponent(selectedStudent.id)}`)
      .then((res) => setRegistrations(res.registrations || []))
      .catch(() => setRegistrations([]));
  }, [selectedStudent?.id]);

  const filteredStudents = activeList.filter(
    (s) =>
      `${s.firstName} ${s.lastName}`.toLowerCase().includes(searchTerm.toLowerCase()) ||
      String(s.admissionNumber || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  const getSectionName = (stu: any) => {
    if (stu.classSectionName) return stu.classSectionName;
    return engineSections.find((s) => s.id === stu.currentSectionId)?.name || 'Class Section';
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
  const classSections = hierarchy?.classSections || engineSections;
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
            {activeList.length} Students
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
          <div className="grid sm:grid-cols-4 gap-3">
            <select required value={enrollForm.currentClassLevelId} onChange={(e) => setEnrollForm({ ...enrollForm, currentClassLevelId: e.target.value })} className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
              {classLevels.map((cl: any) => <option key={cl.id} value={cl.id}>{cl.name}</option>)}
            </select>
            <select required value={enrollForm.currentSectionId} onChange={(e) => setEnrollForm({ ...enrollForm, currentSectionId: e.target.value })} className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
              {classSections.map((cs: any) => <option key={cs.id} value={cs.id}>{cs.name}</option>)}
            </select>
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
                    <div className="font-bold text-xs text-slate-900 truncate">
                      {s.firstName} {s.lastName}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono truncate">
                      {s.admissionNumber} · {s.classLevelName || getSectionName(s)}
                    </div>
                  </div>
                  <span className="text-[10px] uppercase font-bold text-emerald-700">{s.status}</span>
                </button>
              );
            })}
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
                  <h3 className="text-lg font-bold text-slate-900">
                    {selectedStudent.firstName} {selectedStudent.middleName} {selectedStudent.lastName}
                  </h3>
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
