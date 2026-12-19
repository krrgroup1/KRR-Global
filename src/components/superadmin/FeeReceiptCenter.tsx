import React, { useEffect, useRef, useState } from 'react';
import {
  DollarSign,
  Receipt,
  PenTool,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import { apiClient } from '../../services/api/apiClient.ts';
import { useTenant } from '../../context/TenantContext.tsx';

type FeeTab = 'categories' | 'structures' | 'receipts';

export const FeeReceiptCenter: React.FC = () => {
  const { currentSchool } = useTenant();
  const [tab, setTab] = useState<FeeTab>('structures');
  const [hierarchy, setHierarchy] = useState<any>(null);
  const [categories, setCategories] = useState<any[]>([]);
  const [structures, setStructures] = useState<any[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [bursarSigs, setBursarSigs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const [catForm, setCatForm] = useState({ code: '', name: '', categoryType: 'tuition', description: '' });
  const [fsForm, setFsForm] = useState({
    name: '',
    academicYearId: 'ay_2025',
    educationSystemId: '',
    programmeId: '',
    tradeId: '',
    classLevelId: '',
    feeCategoryId: '',
    currency: 'XAF',
    registrationFee: '15000',
    reRegistrationFee: '10000',
    tuitionAmount: '125000',
    labFee: '0',
    examFee: '15000',
    practicalFee: '0',
    workshopFee: '0',
    developmentFee: '10000',
    libraryFee: '5000',
    transportFee: '0',
    installmentsAllowed: '3',
    gracePeriodDays: '10',
    lateFeeAmount: '5000',
    studentCategory: 'all',
    status: 'published',
  });

  const [tplForm, setTplForm] = useState({
    name: 'Standard Bilingual Receipt',
    language: 'en',
    receiptTitle: 'OFFICIAL SCHOOL FEE PAYMENT RECEIPT',
    numberPrefix: 'RCP',
    pageSize: 'A4',
    primaryColor: '#1e3a8a',
    accentColor: '#0f172a',
    headerText: 'Approved School Treasury & Bursary Receipt',
    footerText: 'Official computer-generated receipt. Verify authenticity via QR code.',
    showLogo: true,
    showMotto: true,
    showContacts: true,
    showQrCode: true,
    showSignature: true,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasInk, setHasInk] = useState(false);
  const [sigForm, setSigForm] = useState({
    signatoryName: '',
    officialTitle: 'School Bursar & Chief Finance Officer',
    uploadedDataUrl: '',
  });

  const load = async () => {
    setLoading(true);
    try {
      const [h, catRes, fsRes, tplRes, sigRes] = await Promise.all([
        apiClient.get('/academic-engine/hierarchy'),
        apiClient.get('/finance/fee-categories'),
        apiClient.get('/finance/fee-structures'),
        apiClient.get('/finance/receipt-templates'),
        apiClient.get('/report-cards/signatories').catch(() => ({ signatories: [] })),
      ]);
      setHierarchy(h);
      setCategories(catRes.feeCategories || []);
      setStructures(fsRes.feeStructures || []);
      setTemplates(tplRes.templates || []);
      setBursarSigs((sigRes.signatories || []).filter((s: any) => s.role_slot === 'bursar'));

      if ((h.classLevels || []).length && !fsForm.classLevelId) {
        setFsForm((f) => ({
          ...f,
          classLevelId: h.classLevels[0].id,
          educationSystemId: h.systems?.[0]?.id || '',
          programmeId: h.programmes?.[0]?.id || '',
          feeCategoryId: catRes.feeCategories?.[0]?.id || '',
        }));
      }
    } catch (err: any) {
      setError(err.message || 'Unable to load Fee & Receipt Center.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const flash = (msg: string) => {
    setNotice(msg);
    setError('');
    setTimeout(() => setNotice(''), 5000);
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiClient.post('/finance/fee-categories', catForm);
      setCatForm({ code: '', name: '', categoryType: 'tuition', description: '' });
      flash('Fee category created.');
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateStructure = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiClient.post('/finance/fee-structures', {
        ...fsForm,
        registrationFee: Number(fsForm.registrationFee) || 0,
        reRegistrationFee: Number(fsForm.reRegistrationFee) || 0,
        tuitionAmount: Number(fsForm.tuitionAmount) || 0,
        labFee: Number(fsForm.labFee) || 0,
        examFee: Number(fsForm.examFee) || 0,
        practicalFee: Number(fsForm.practicalFee) || 0,
        workshopFee: Number(fsForm.workshopFee) || 0,
        developmentFee: Number(fsForm.developmentFee) || 0,
        libraryFee: Number(fsForm.libraryFee) || 0,
        transportFee: Number(fsForm.transportFee) || 0,
        installmentsAllowed: Number(fsForm.installmentsAllowed) || 3,
        gracePeriodDays: Number(fsForm.gracePeriodDays) || 7,
        lateFeeAmount: Number(fsForm.lateFeeAmount) || 0,
      });
      setFsForm((f) => ({ ...f, name: '' }));
      flash('Fee structure created.');
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleStatusChange = async (fs: any, nextStatus: string) => {
    try {
      await apiClient.patch(`/finance/fee-structures/${fs.id}`, { status: nextStatus });
      flash(`Fee structure '${fs.name}' updated to ${nextStatus}.`);
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await apiClient.post('/finance/receipt-templates', { ...tplForm, activate: true });
      flash(`Receipt template v${res.version} (${tplForm.language.toUpperCase()}) saved & activated. Existing issued receipts remain unchanged.`);
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
    setIsDrawing(true);
    setHasInk(true);
  };

  const drawMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const rect = canvasRef.current.getBoundingClientRect();
    ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx.stroke();
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasInk(false);
    setSigForm((s) => ({ ...s, uploadedDataUrl: '' }));
  };

  const handleSaveBursarSig = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const signatureDataUrl =
      sigForm.uploadedDataUrl || (hasInk && canvasRef.current ? canvasRef.current.toDataURL('image/png') : '');
    if (!signatureDataUrl) {
      return setError('Draw the Bursar signature on the pad or upload a transparent PNG/SVG signature.');
    }
    try {
      await apiClient.post('/finance/bursar-signatory', {
        signatoryName: sigForm.signatoryName,
        officialTitle: sigForm.officialTitle,
        signatureDataUrl,
      });
      clearCanvas();
      setSigForm((s) => ({ ...s, signatoryName: '', uploadedDataUrl: '' }));
      flash('Active Bursar receipt signature updated. Previously approved receipts retain their original snapshots.');
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const systems = hierarchy?.systems || [];
  const programmes = hierarchy?.programmes || [];
  const trades = hierarchy?.trades || [];
  const classLevels = hierarchy?.classLevels || [];

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="text-xs font-medium text-slate-500">
            School Treasury, Class/Trade Fees &amp; Bilingual Receipt Engine · {currentSchool.name}
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight mt-0.5">
            Fee Structures &amp; Official Receipt Configuration
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['structures', `Fee Structures (${structures.length})`, DollarSign],
              ['categories', `Fee Categories (${categories.length})`, Plus],
              ['receipts', 'Receipt Templates & Bursar Signature', Receipt],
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

      {loading && !hierarchy ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
          Loading fee &amp; receipt engine...
        </div>
      ) : (
        <>
          {tab === 'categories' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200">
                  <h2 className="text-sm font-bold text-slate-900">Configured Fee Categories</h2>
                </div>
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3">Code</th>
                      <th className="py-2.5 px-3">Category Name</th>
                      <th className="py-2.5 px-3">Type</th>
                      <th className="py-2.5 px-3">Description</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {categories.map((c: any) => (
                      <tr key={c.id}>
                        <td className="py-2.5 px-3 font-mono font-semibold text-slate-800">{c.code}</td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900">{c.name}</td>
                        <td className="py-2.5 px-3 capitalize text-slate-600">{c.category_type}</td>
                        <td className="py-2.5 px-3 text-slate-500">{c.description}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <form onSubmit={handleCreateCategory} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 h-fit">
                <h3 className="text-sm font-bold text-slate-900">Add Fee Category</h3>
                <input required placeholder="Code (e.g. PRACTICAL) *" value={catForm.code} onChange={(e) => setCatForm({ ...catForm, code: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg font-mono" />
                <input required placeholder="Category Name *" value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
                <select value={catForm.categoryType} onChange={(e) => setCatForm({ ...catForm, categoryType: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
                  <option value="tuition">Tuition</option>
                  <option value="admission">Admission / Registration</option>
                  <option value="practical">Technical / Workshop / Lab</option>
                  <option value="examination">Examination Levy</option>
                  <option value="other">Other Institutional Fee</option>
                </select>
                <input placeholder="Description" value={catForm.description} onChange={(e) => setCatForm({ ...catForm, description: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
                <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg">Save Fee Category</button>
              </form>
            </div>
          )}

          {tab === 'structures' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900">Class, Programme &amp; Trade Fee Schedules</h2>
                  <span className="text-[11px] text-slate-500">Published schedules appear in Parent &amp; Bursar portals</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-2.5 px-3">Schedule &amp; Scope</th>
                        <th className="py-2.5 px-3 text-right">Reg.</th>
                        <th className="py-2.5 px-3 text-right">Tuition</th>
                        <th className="py-2.5 px-3 text-right">Prac/Lab/Exam</th>
                        <th className="py-2.5 px-3 text-right">Total</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {structures.map((fs: any) => {
                        const extras =
                          Number(fs.lab_fee || 0) +
                          Number(fs.exam_fee || 0) +
                          Number(fs.practical_fee || 0) +
                          Number(fs.workshop_fee || 0) +
                          Number(fs.development_fee || 0) +
                          Number(fs.library_fee || 0) +
                          Number(fs.transport_fee || 0) +
                          Number(fs.other_fees || 0);
                        const total = Number(fs.registration_fee || 0) + Number(fs.tuition_amount || 0) + extras;
                        return (
                          <tr key={fs.id}>
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-slate-900">{fs.name}</div>
                              <div className="text-[11px] text-slate-500">
                                {fs.class_level_name} {fs.trade_code ? `· Trade ${fs.trade_code}` : ''} {fs.programme_name ? `· ${fs.programme_name}` : ''}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums">{Number(fs.registration_fee || 0).toLocaleString()}</td>
                            <td className="py-2.5 px-3 text-right tabular-nums">{Number(fs.tuition_amount || 0).toLocaleString()}</td>
                            <td className="py-2.5 px-3 text-right tabular-nums">{extras.toLocaleString()}</td>
                            <td className="py-2.5 px-3 text-right font-bold tabular-nums text-slate-900">
                              {fs.currency || 'XAF'} {total.toLocaleString()}
                            </td>
                            <td className="py-2.5 px-3 capitalize font-semibold text-slate-700">{fs.status || 'published'}</td>
                            <td className="py-2.5 px-3 text-right">
                              {fs.status !== 'published' ? (
                                <button
                                  type="button"
                                  onClick={() => handleStatusChange(fs, 'published')}
                                  className="px-2 py-1 bg-slate-900 text-white rounded text-[11px] font-semibold"
                                >
                                  Publish
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleStatusChange(fs, 'archived')}
                                  className="px-2 py-1 border border-slate-200 rounded text-[11px] font-semibold"
                                >
                                  Archive
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <form onSubmit={handleCreateStructure} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5 h-fit">
                <h3 className="text-sm font-bold text-slate-900">Create Class / Trade Fee Structure</h3>
                <input required placeholder="Schedule Name (e.g. Form 1 Anglophone General) *" value={fsForm.name} onChange={(e) => setFsForm({ ...fsForm, name: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
                <div className="grid grid-cols-2 gap-2">
                  <select value={fsForm.educationSystemId} onChange={(e) => setFsForm({ ...fsForm, educationSystemId: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg">
                    <option value="">Any System</option>
                    {systems.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                  <select value={fsForm.programmeId} onChange={(e) => setFsForm({ ...fsForm, programmeId: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg">
                    <option value="">Any Programme</option>
                    {programmes.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <select required value={fsForm.classLevelId} onChange={(e) => setFsForm({ ...fsForm, classLevelId: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg">
                    {classLevels.map((cl: any) => <option key={cl.id} value={cl.id}>{cl.name}</option>)}
                  </select>
                  <select value={fsForm.tradeId} onChange={(e) => setFsForm({ ...fsForm, tradeId: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg">
                    <option value="">General (No Trade)</option>
                    {trades.map((t: any) => <option key={t.id} value={t.id}>{t.code} — {t.name}</option>)}
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[10px] text-slate-500">Registration</label>
                    <input type="number" value={fsForm.registrationFee} onChange={(e) => setFsForm({ ...fsForm, registrationFee: e.target.value })} className="w-full px-2 py-1 text-xs border border-slate-300 rounded tabular-nums" />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500">Tuition *</label>
                    <input type="number" required value={fsForm.tuitionAmount} onChange={(e) => setFsForm({ ...fsForm, tuitionAmount: e.target.value })} className="w-full px-2 py-1 text-xs border border-slate-300 rounded tabular-nums" />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500">Exam Fee</label>
                    <input type="number" value={fsForm.examFee} onChange={(e) => setFsForm({ ...fsForm, examFee: e.target.value })} className="w-full px-2 py-1 text-xs border border-slate-300 rounded tabular-nums" />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[10px] text-slate-500">Lab Fee</label>
                    <input type="number" value={fsForm.labFee} onChange={(e) => setFsForm({ ...fsForm, labFee: e.target.value })} className="w-full px-2 py-1 text-xs border border-slate-300 rounded tabular-nums" />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500">Practical</label>
                    <input type="number" value={fsForm.practicalFee} onChange={(e) => setFsForm({ ...fsForm, practicalFee: e.target.value })} className="w-full px-2 py-1 text-xs border border-slate-300 rounded tabular-nums" />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500">Workshop</label>
                    <input type="number" value={fsForm.workshopFee} onChange={(e) => setFsForm({ ...fsForm, workshopFee: e.target.value })} className="w-full px-2 py-1 text-xs border border-slate-300 rounded tabular-nums" />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[10px] text-slate-500">Currency</label>
                    <select value={fsForm.currency} onChange={(e) => setFsForm({ ...fsForm, currency: e.target.value })} className="w-full px-2 py-1 text-xs border border-slate-300 rounded">
                      <option value="XAF">XAF (FCFA)</option>
                      <option value="USD">USD ($)</option>
                      <option value="EUR">EUR (€)</option>
                      <option value="GBP">GBP (£)</option>
                      <option value="CAD">CAD ($)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500">Installments</label>
                    <input type="number" value={fsForm.installmentsAllowed} onChange={(e) => setFsForm({ ...fsForm, installmentsAllowed: e.target.value })} className="w-full px-2 py-1 text-xs border border-slate-300 rounded tabular-nums" />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500">Status</label>
                    <select value={fsForm.status} onChange={(e) => setFsForm({ ...fsForm, status: e.target.value })} className="w-full px-2 py-1 text-xs border border-slate-300 rounded">
                      <option value="published">Publish Now</option>
                      <option value="draft">Save Draft</option>
                    </select>
                  </div>
                </div>
                <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg">
                  Save Fee Structure
                </button>
              </form>
            </div>
          )}

          {tab === 'receipts' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Receipt Template Designer */}
              <div className="space-y-5">
                <form onSubmit={handleCreateTemplate} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">Bilingual Receipt Template Designer</h3>
                  <div className="grid grid-cols-3 gap-2">
                    <input required placeholder="Template Name *" value={tplForm.name} onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })} className="col-span-2 px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
                    <select value={tplForm.language} onChange={(e) => setTplForm({
                      ...tplForm,
                      language: e.target.value,
                      receiptTitle: e.target.value === 'fr' ? 'REÇU OFFICIEL DE PAIEMENT DES FRAIS SCOLAIRES' : 'OFFICIAL SCHOOL FEE PAYMENT RECEIPT',
                      numberPrefix: e.target.value === 'fr' ? 'REC' : 'RCP',
                    })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg">
                      <option value="en">English (EN)</option>
                      <option value="fr">Français (FR)</option>
                    </select>
                  </div>
                  <input required placeholder="Receipt Banner Title *" value={tplForm.receiptTitle} onChange={(e) => setTplForm({ ...tplForm, receiptTitle: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
                  <div className="grid grid-cols-3 gap-2">
                    <input placeholder="Prefix (RCP/REC)" value={tplForm.numberPrefix} onChange={(e) => setTplForm({ ...tplForm, numberPrefix: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono" />
                    <input type="color" value={tplForm.primaryColor} onChange={(e) => setTplForm({ ...tplForm, primaryColor: e.target.value })} className="h-8 w-full rounded border border-slate-300 p-0.5" />
                    <input type="color" value={tplForm.accentColor} onChange={(e) => setTplForm({ ...tplForm, accentColor: e.target.value })} className="h-8 w-full rounded border border-slate-300 p-0.5" />
                  </div>
                  <input placeholder="Footer Note" value={tplForm.footerText} onChange={(e) => setTplForm({ ...tplForm, footerText: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
                  <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg">
                    Save &amp; Activate Receipt Template
                  </button>
                </form>

                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Versioned Receipt Templates</h4>
                  {templates.map((t: any) => (
                    <div key={t.id} className="border border-slate-200 rounded-lg p-3 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-bold text-slate-900">
                          {t.name} <span className="font-mono text-slate-500">({String(t.language).toUpperCase()} v{t.version})</span>
                        </div>
                        <div className="text-[11px] text-slate-500">{t.receipt_title}</div>
                      </div>
                      {t.is_active ? (
                        <span className="text-[11px] font-bold text-emerald-700">Active</span>
                      ) : (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiClient.patch(`/finance/receipt-templates/${t.id}/activate`, {});
                            await load();
                          }}
                          className="px-2.5 py-1 border border-slate-300 rounded text-[11px] font-semibold"
                        >
                          Activate
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Bursar Digital Signature Authority */}
              <div className="space-y-5">
                <form onSubmit={handleSaveBursarSig} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <PenTool className="w-4 h-4 text-slate-700" />
                    Bursar Official Receipt Signature Authority
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Updating the Bursar signature applies only to newly approved payments. All historical receipts preserve the exact signature snapshot recorded at approval.
                  </p>
                  <input required placeholder="Bursar Full Name (e.g. Samuel Ndikum) *" value={sigForm.signatoryName} onChange={(e) => setSigForm({ ...sigForm, signatoryName: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
                  <input required placeholder="Official Designation *" value={sigForm.officialTitle} onChange={(e) => setSigForm({ ...sigForm, officialTitle: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-semibold text-slate-700">Draw Bursar Signature</span>
                      <button type="button" onClick={clearCanvas} className="text-[11px] text-slate-500 hover:text-rose-700 flex items-center gap-1">
                        <Trash2 className="w-3 h-3" /> Clear
                      </button>
                    </div>
                    <canvas
                      ref={canvasRef}
                      width={420}
                      height={110}
                      onPointerDown={startDraw}
                      onPointerMove={drawMove}
                      onPointerUp={() => setIsDrawing(false)}
                      onPointerLeave={() => setIsDrawing(false)}
                      className="w-full rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 cursor-crosshair touch-none"
                    />
                  </div>
                  <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Update Active Bursar Signature
                  </button>
                </form>

                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Bursar Signature History</h4>
                  {bursarSigs.map((s: any) => (
                    <div key={s.id} className="border border-slate-200 rounded-lg p-3 flex items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-3">
                        <img src={s.signature_data_url} alt={s.signatory_name} className="h-10 w-24 object-contain border border-slate-200 rounded bg-slate-50 p-1" />
                        <div>
                          <div className="font-bold text-slate-900">{s.signatory_name}</div>
                          <div className="text-[11px] text-slate-500">{s.official_title}</div>
                        </div>
                      </div>
                      <span className={`text-[11px] font-bold ${s.is_authorized ? 'text-emerald-700' : 'text-slate-400'}`}>
                        {s.is_authorized ? 'Active' : 'Archived'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
