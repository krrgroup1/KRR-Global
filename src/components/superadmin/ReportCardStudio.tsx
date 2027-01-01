import React, { useEffect, useRef, useState } from 'react';
import {
  FileText,
  PenTool,
  ShieldCheck,
  Plus,
  CheckCircle2,
  Eye,
  Trash2,
  Award,
  Search,
  Globe,
  Scale,
  MessageSquare,
  Image as ImageIcon,
  History,
  FileEdit,
  X,
  Palette,
} from 'lucide-react';
import { apiClient } from '../../services/api/apiClient';
import { useTenant } from '../../context/TenantContext';
import { OfficialReportCardModal } from '../common/OfficialPrintModals';
import { VisualCoverDesigner } from '../reportcards';
import { ReportCardExportGovernanceCard } from './ReportCardExportGovernanceCard';
import { ReportCardQrScanner } from '../common/ReportCardQrScanner';

type StudioTab = 'workflow' | 'designer' | 'governance' | 'grading' | 'banks' | 'assets' | 'signatures' | 'verify';

const ALL_PAGES = [
  { id: 'front_cover', label: 'Page 1: Front Cover & Student Identity' },
  { id: 'academic_evaluation', label: 'Page 2: Academic Performance & Subjects' },
  { id: 'grading_reference', label: 'Page 3: Grading Key & Performance Grid' },
  { id: 'teacher_comments_bank', label: 'Page 4: Bilingual Teacher Comment Bank' },
  { id: 'conduct_and_signatures', label: 'Page 5: Conduct, Attendance & Signatures' },
  { id: 'back_cover', label: 'Page 6: Back Cover & Campus Showcase' },
];

export const ReportCardStudio: React.FC = () => {
  const { refreshGovernancePolicy } = useTenant();
  const [tab, setTab] = useState<StudioTab>('workflow');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Core data
  const [templates, setTemplates] = useState<any[]>([]);
  const [signatories, setSignatories] = useState<any[]>([]);
  const [reportCards, setReportCards] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [periods, setPeriods] = useState<any[]>([]);
  const [academicYears, setAcademicYears] = useState<any[]>([]);
  const [levelFilter, setLevelFilter] = useState<'all' | 'nursery' | 'primary' | 'secondary'>('all');

  // Governance, translations, grading scales, comment bank, conduct criteria, assets
  const [govConfig, setGovConfig] = useState<any>(null);
  const [currencies, setCurrencies] = useState<any[]>([]);
  const [translationKeys, setTranslationKeys] = useState<any[]>([]);
  const [translationResolved, setTranslationResolved] = useState<{ en: Record<string, string>; fr: Record<string, string> }>({ en: {}, fr: {} });
  const [translationAudit, setTranslationAudit] = useState<any>(null);
  const [translationEdits, setTranslationEdits] = useState<Record<string, { en: string; fr: string }>>({});

  const [scales, setScales] = useState<any[]>([]);
  const [activeScaleId, setActiveScaleId] = useState<string>('');
  const [scaleForm, setScaleForm] = useState<any>(null);
  const [bandValidationErrors, setBandValidationErrors] = useState<string[]>([]);
  const [evalTestMark, setEvalTestMark] = useState('15.5');
  const [evalTestMax, setEvalTestMax] = useState('20');
  const [evalResult, setEvalResult] = useState<any>(null);

  const [commentCategories, setCommentCategories] = useState<any[]>([]);
  const [comments, setComments] = useState<any[]>([]);
  const [newComment, setNewComment] = useState({ categoryId: '', code: '', enText: '', frText: '', severityTag: 'positive', sortOrder: '10' });
  const [conductCriteria, setConductCriteria] = useState<any[]>([]);
  const [newCriterion, setNewCriterion] = useState({ code: '', enLabel: '', frLabel: '', maxRating: '5', weight: '1', sortOrder: '10' });

  const [assets, setAssets] = useState<any[]>([]);
  const [assetForm, setAssetForm] = useState({ assetType: 'campus_photo', label: '', fileName: '', mimeType: '', base64Content: '' });
  const [programmeCards, setProgrammeCards] = useState<any[]>([]);
  const [newProgCard, setNewProgCard] = useState({ code: '', enTitle: '', frTitle: '', enSubtitle: '', frSubtitle: '', enDescription: '', frDescription: '', sortOrder: '10' });

  // Preview, Amend, Versions modals
  const [previewCard, setPreviewCard] = useState<any>(null);
  const [amendCard, setAmendCard] = useState<any>(null);
  const [amendForm, setAmendForm] = useState({ reason: '', promotionDecision: '', classTeacherComment: '', principalRemark: '' });
  const [versionModalData, setVersionModalData] = useState<{ card: any; versions: any[]; archiveSnapshots: any[] } | null>(null);

  // Draft generator form
  const [draftForm, setDraftForm] = useState({
    studentId: '',
    academicYearId: 'ay_2025',
    periodId: 'term_1',
    language: '',
    conductRemark: 'Exemplary discipline and collaborative class conduct.',
    promotionDecision: 'Promoted to Next Standing',
    classTeacherComment: 'Consistent homework rigor and active participation.',
    selectedCommentIds: [] as string[],
    conductRatings: {} as Record<string, number>,
  });

  // Template creator form
  const [tplForm, setTplForm] = useState({
    name: 'Official Bilingual Terminal Report Card',
    primaryColor: '#1e3a8a',
    accentColor: '#0f172a',
    headerText: 'MINISTRY & INSTITUTIONAL ACADEMIC TRANSCRIPT',
    footerText: 'Verify authenticity via QR code or institutional registry.',
    watermarkText: 'OFFICIAL ACADEMIC RECORD',
    languageMode: 'bilingual',
    maxMarkScale: '20',
    roundingPrecision: '2',
    showLogo: true,
    showMotto: true,
    showQrCode: true,
    showConduct: true,
    showClassPosition: true,
    includedPages: ALL_PAGES.map((p) => p.id),
    pageOrder: ALL_PAGES.map((p) => p.id),
    coverSubtitleEn: 'Official Terminal Academic Evaluation & Conduct Record',
    coverSubtitleFr: "Relevé Officiel d'Évaluation Académique et de Conduite",
    backCoverHeadlineEn: 'Excellence in General & Technical Education',
    backCoverHeadlineFr: "L'Excellence dans l'Enseignement Général et Technique",
  });

  // Signature Pad + Form
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasInk, setHasInk] = useState(false);
  const [sigForm, setSigForm] = useState({
    roleSlot: 'principal',
    signatoryName: '',
    officialTitle: '',
    validFrom: new Date().toISOString().slice(0, 10),
    validUntil: '2028-08-31',
    uploadedDataUrl: '',
  });

  // Public verification lookup
  const [verifyCodeInput, setVerifyCodeInput] = useState('');
  const [verifyResult, setVerifyResult] = useState<any>(null);

  const flash = (msg: string) => {
    setNotice(msg);
    setError('');
    setTimeout(() => setNotice(''), 4500);
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const [tplRes, sigRes, rcRes, stuRes, acadRes, govRes, trRes, scRes, cbRes, ccRes, asRes, pcRes] = await Promise.all([
        apiClient.get('/report-cards/templates'),
        apiClient.get('/report-cards/signatories'),
        apiClient.get('/report-cards'),
        apiClient.get('/students').catch(() => ({ students: [] })),
        apiClient.get('/academic/overview').catch(() => ({ periods: [], academicYears: [] })),
        apiClient.get('/report-cards/governance/config').catch(() => null),
        apiClient.get('/report-cards/translations').catch(() => null),
        apiClient.get('/report-cards/grading-scales').catch(() => ({ scales: [] })),
        apiClient.get('/report-cards/comment-bank').catch(() => ({ categories: [], comments: [] })),
        apiClient.get('/report-cards/conduct-criteria').catch(() => ({ criteria: [] })),
        apiClient.get('/report-cards/assets').catch(() => ({ assets: [] })),
        apiClient.get('/report-cards/programme-cards').catch(() => ({ cards: [] })),
      ]);

      setTemplates(tplRes.templates || []);
      setSignatories(sigRes.signatories || []);
      const rcList = rcRes.reportCards || [];
      setReportCards(rcList);
      if (!verifyCodeInput && rcList.length > 0) {
        setVerifyCodeInput(rcList[0].verification_code || '');
      }

      const stuList = stuRes.students || [];
      setStudents(stuList);
      const yrList = acadRes.academicYears || acadRes.years || [];
      setAcademicYears(yrList);
      const perList = acadRes.periods || [];
      setPeriods(perList);

      const critList = ccRes.criteria || [];
      setConductCriteria(critList);

      setDraftForm((f) => {
        const nextRatings = { ...f.conductRatings };
        for (const c of critList) {
          if (nextRatings[c.code] === undefined) nextRatings[c.code] = Math.min(5, Number(c.max_rating || 5));
        }
        return {
          ...f,
          studentId: f.studentId || stuList[0]?.id || '',
          academicYearId: yrList[0]?.id || f.academicYearId,
          periodId: perList[0]?.id || f.periodId,
          conductRatings: nextRatings,
        };
      });

      if (govRes?.school) {
        setGovConfig({
          country: govRes.school.country || 'CM',
          region: govRes.school.region || '',
          division: govRes.school.division || '',
          defaultLanguage: govRes.school.defaultLanguage || 'en',
          allowedLanguages: govRes.school.allowedLanguages || ['en', 'fr'],
          reportCardLanguageMode: govRes.school.reportCardLanguageMode || 'bilingual',
          defaultCurrency: govRes.school.defaultCurrency || 'XAF',
          currencyDisplayFormat: govRes.school.currencyDisplayFormat || 'FCFA',
          allowedCurrencies: govRes.school.allowedCurrencies || ['XAF', 'USD', 'EUR'],
          multiCurrencyEnabled: Boolean(govRes.school.multiCurrencyEnabled),
          decimalPrecision: govRes.school.decimalPrecision ?? 0,
          locale: govRes.school.locale || 'fr-CM',
          ministryLabels: govRes.school.ministryLabels || {},
        });
        setCurrencies(govRes.currencies || []);
      }

      if (trRes) {
        const keys = trRes.keys || [];
        const resolved = trRes.resolved || { en: {}, fr: {} };
        setTranslationKeys(keys);
        setTranslationResolved(resolved);
        setTranslationAudit(trRes.audit || null);
        const editMap: Record<string, { en: string; fr: string }> = {};
        for (const k of keys) {
          editMap[k.key_name] = {
            en: resolved.en?.[k.key_name] ?? k.default_en ?? '',
            fr: resolved.fr?.[k.key_name] ?? k.default_fr ?? '',
          };
        }
        setTranslationEdits(editMap);
      }

      const scaleList = scRes.scales || [];
      setScales(scaleList);
      if (scaleList.length > 0) {
        const chosen = scaleList.find((s: any) => s.id === activeScaleId) || scaleList[0];
        setActiveScaleId(chosen.id);
        setScaleForm(JSON.parse(JSON.stringify(chosen)));
      }

      const catList = cbRes.categories || [];
      setCommentCategories(catList);
      setComments(cbRes.comments || []);
      if (catList.length > 0 && !newComment.categoryId) {
        setNewComment((c) => ({ ...c, categoryId: catList[0].id }));
      }

      setAssets(asRes.assets || []);
      setProgrammeCards(pcRes.cards || []);
    } catch (e: any) {
      setError(e.message || 'Failed to load Report Card Studio');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSaveGovernance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!govConfig) return;
    try {
      await apiClient.put('/report-cards/governance/config', govConfig);
      await refreshGovernancePolicy();
      flash('Saved school regional, ministry header, language, and currency governance defaults.');
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to save governance settings');
    }
  };

  const handleSaveTranslations = async () => {
    try {
      const entries: Array<{ keyName: string; languageCode: 'en' | 'fr'; translatedText: string }> = [];
      for (const k of translationKeys) {
        const edit = translationEdits[k.key_name];
        if (!edit) continue;
        if (edit.en !== translationResolved.en?.[k.key_name]) {
          entries.push({ keyName: k.key_name, languageCode: 'en', translatedText: edit.en });
        }
        if (edit.fr !== translationResolved.fr?.[k.key_name]) {
          entries.push({ keyName: k.key_name, languageCode: 'fr', translatedText: edit.fr });
        }
      }
      if (entries.length === 0) {
        flash('No translation changes to save.');
        return;
      }
      const res = await apiClient.put('/report-cards/translations', { entries });
      setTranslationResolved(res.resolved || translationResolved);
      setTranslationAudit(res.audit || translationAudit);
      flash(`Updated ${entries.length} bilingual translation entries.`);
    } catch (err: any) {
      setError(err.message || 'Failed to save translations');
    }
  };

  const handleSaveScaleBands = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scaleForm) return;
    setBandValidationErrors([]);
    try {
      const res = await apiClient.put(`/report-cards/grading-scales/${scaleForm.id}/bands`, {
        name: scaleForm.name,
        maxMark: Number(scaleForm.maxMark),
        passMark: Number(scaleForm.passMark),
        roundingPrecision: Number(scaleForm.roundingPrecision),
        bands: scaleForm.bands,
        competencyRemarks: scaleForm.competencyRemarks,
        performanceLevels: scaleForm.performanceLevels,
      });
      if (res.scale) {
        setScaleForm(JSON.parse(JSON.stringify(res.scale)));
      }
      flash(`Validated and saved non-overlapping grading bands for '${scaleForm.name}'.`);
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to save grading scale');
      if (err?.message?.includes('boundary validation')) {
        setBandValidationErrors(['Ensure bands cover 0 to Max Mark contiguously without overlapping endpoints (use < Upper Bound on lower bands).']);
      }
    }
  };

  const handleEvaluateTestMark = async () => {
    try {
      const res = await apiClient.post('/report-cards/grading-scales/evaluate', {
        mark: Number(evalTestMark || 0),
        maxMark: Number(evalTestMax || 20),
        scaleId: activeScaleId || undefined,
      });
      setEvalResult(res.evaluation);
    } catch (err: any) {
      setError(err.message || 'Failed to evaluate mark');
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.post('/report-cards/comment-bank', {
        ...newComment,
        sortOrder: Number(newComment.sortOrder || 10),
      });
      flash(`Added bilingual comment code '${newComment.code}'.`);
      setNewComment((c) => ({ ...c, code: '', enText: '', frText: '' }));
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to add teacher comment');
    }
  };

  const handleDeleteComment = async (id: string) => {
    try {
      await apiClient.delete(`/report-cards/comment-bank/${id}`);
      flash('Removed comment from active bank.');
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to delete comment');
    }
  };

  const handleAddCriterion = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.post('/report-cards/conduct-criteria', {
        ...newCriterion,
        maxRating: Number(newCriterion.maxRating || 5),
        weight: Number(newCriterion.weight || 1),
        sortOrder: Number(newCriterion.sortOrder || 10),
      });
      flash(`Added conduct evaluation criterion '${newCriterion.enLabel}'.`);
      setNewCriterion({ code: '', enLabel: '', frLabel: '', maxRating: '5', weight: '1', sortOrder: '10' });
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to add conduct criterion');
    }
  };

  const handleAssetFilePick = (file: File | null) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type)) {
      setError('Institutional assets must be PNG, JPEG, or WEBP images (max 5 MB).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAssetForm((f) => ({
          ...f,
          fileName: file.name,
          mimeType: file.type,
          base64Content: reader.result as string,
          label: f.label || file.name.replace(/\.[^.]+$/, ''),
        }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUploadAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetForm.base64Content) {
      setError('Select an image file to upload.');
      return;
    }
    try {
      await apiClient.post('/report-cards/assets', assetForm);
      flash(`Uploaded ${assetForm.assetType.replace(/_/g, ' ')} asset.`);
      setAssetForm({ assetType: 'campus_photo', label: '', fileName: '', mimeType: '', base64Content: '' });
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to upload asset');
    }
  };

  const handleDeleteAsset = async (id: string) => {
    try {
      await apiClient.delete(`/report-cards/assets/${id}`);
      flash('Archived institutional report card asset.');
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to remove asset');
    }
  };

  const handleAddProgrammeCard = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.post('/report-cards/programme-cards', {
        ...newProgCard,
        sortOrder: Number(newProgCard.sortOrder || 10),
      });
      flash(`Added back-cover showcase card '${newProgCard.enTitle}'.`);
      setNewProgCard({ code: '', enTitle: '', frTitle: '', enSubtitle: '', frSubtitle: '', enDescription: '', frDescription: '', sortOrder: '10' });
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to add programme showcase card');
    }
  };

  const handleDeleteProgrammeCard = async (id: string) => {
    try {
      await apiClient.delete(`/report-cards/programme-cards/${id}`);
      flash('Removed back-cover showcase card.');
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to remove programme card');
    }
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/report-cards/templates', {
        ...tplForm,
        maxMarkScale: Number(tplForm.maxMarkScale || 20),
        roundingPrecision: Number(tplForm.roundingPrecision || 2),
        coverConfig: { subtitleEn: tplForm.coverSubtitleEn, subtitleFr: tplForm.coverSubtitleFr },
        backCoverConfig: { headlineEn: tplForm.backCoverHeadlineEn, headlineFr: tplForm.backCoverHeadlineFr },
        activate: true,
      });
      flash(`Saved & activated template version v${res.version}. Approved report cards keep their original snapshot.`);
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to save template');
    }
  };

  const handleActivateTemplate = async (id: string) => {
    try {
      await apiClient.patch(`/report-cards/templates/${id}/activate`, {});
      flash('Activated selected template version for upcoming drafts.');
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to activate template');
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

  const endDraw = () => setIsDrawing(false);

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasInk(false);
    setSigForm((f) => ({ ...f, uploadedDataUrl: '' }));
  };

  const handleSigFile = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSigForm((f) => ({ ...f, uploadedDataUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveSignatory = async (e: React.FormEvent) => {
    e.preventDefault();
    const signatureDataUrl =
      sigForm.uploadedDataUrl || (hasInk && canvasRef.current ? canvasRef.current.toDataURL('image/png') : '');
    if (!signatureDataUrl) {
      setError('Draw a digital signature on the pad or upload a PNG/SVG signature image.');
      return;
    }
    try {
      await apiClient.post('/report-cards/signatories', {
        roleSlot: sigForm.roleSlot,
        signatoryName: sigForm.signatoryName,
        officialTitle: sigForm.officialTitle,
        validFrom: sigForm.validFrom,
        validUntil: sigForm.validUntil,
        signatureDataUrl,
        isAuthorized: true,
      });
      flash(`Authorized signatory registered for ${sigForm.roleSlot}.`);
      clearCanvas();
      setSigForm((f) => ({ ...f, signatoryName: '', officialTitle: '', uploadedDataUrl: '' }));
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to save signatory');
    }
  };

  const handleToggleSignatory = async (sig: any) => {
    try {
      await apiClient.patch(`/report-cards/signatories/${sig.id}`, { isAuthorized: !sig.is_authorized });
      flash(`Signatory ${sig.signatory_name} ${sig.is_authorized ? 'revoked' : 'authorized'}.`);
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to update signatory status');
    }
  };

  const handleGenerateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftForm.studentId) return;
    try {
      const conductEvaluations = conductCriteria.map((cr) => ({
        code: cr.code,
        enLabel: cr.en_label,
        frLabel: cr.fr_label,
        maxRating: cr.max_rating || 5,
        rating: Number(draftForm.conductRatings[cr.code] ?? 4),
      }));
      const res = await apiClient.post('/report-cards/generate-draft', {
        studentId: draftForm.studentId,
        academicYearId: draftForm.academicYearId,
        periodId: draftForm.periodId,
        language: draftForm.language || undefined,
        conductRemark: draftForm.conductRemark,
        promotionDecision: draftForm.promotionDecision,
        classTeacherComment: draftForm.classTeacherComment,
        selectedCommentIds: draftForm.selectedCommentIds,
        conductEvaluations,
      });
      flash(`Generated report card draft ${res.verificationCode} (Weighted Avg: ${res.weightedAverage}/${res.scaleMax}).`);
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to generate draft');
    }
  };

  const handleWorkflowStep = async (cardId: string, step: string) => {
    try {
      await apiClient.patch(`/report-cards/${cardId}/workflow`, {
        step,
        classPositionLabel: 'Top Standing Verified',
        principalRemark: step === 'approve_principal' ? 'Approved for official institutional release.' : undefined,
      });
      flash(
        step === 'approve_principal'
          ? 'Report card approved, digitally signed, and locked in immutable archive.'
          : `Report card workflow updated (${step.replace(/_/g, ' ')}).`
      );
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Workflow action failed');
    }
  };

  const openAmendModal = (rc: any) => {
    setAmendCard(rc);
    setAmendForm({
      reason: '',
      promotionDecision: rc.promotion_decision || '',
      classTeacherComment: rc.class_teacher_comment || '',
      principalRemark: rc.principal_remark || '',
    });
  };

  const handleConfirmAmend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amendCard) return;
    try {
      const res = await apiClient.post(`/report-cards/${amendCard.id}/amend`, amendForm);
      flash(`Created amended version v${res.version} (${res.verificationCode}). Original v${amendCard.version || 1} remains archived.`);
      setAmendCard(null);
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to create amended version');
    }
  };

  const handleOpenVersions = async (rc: any) => {
    try {
      const res = await apiClient.get(`/report-cards/${rc.id}/versions`);
      setVersionModalData({ card: rc, versions: res.versions || [], archiveSnapshots: res.archiveSnapshots || [] });
    } catch (err: any) {
      setError(err.message || 'Failed to load version history');
    }
  };

  const handleVerifyLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyResult(null);
    try {
      const res = await apiClient.get(`/report-cards/verify/${encodeURIComponent(verifyCodeInput.trim())}`);
      setVerifyResult(res);
    } catch (err: any) {
      setVerifyResult({ valid: false, error: err.message || 'Verification failed' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Award className="h-5 w-5 text-blue-700" />
              Bilingual Report Card Engine, Grading Policy & Issuance Studio
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Multi-page A4 portrait report cards, Anglophone &amp; Francophone grading scales, bilingual comment bank, digital signatures, and immutable versioning.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['workflow', 'Issuance & Versions', FileText],
                ['designer', 'Visual Cover Designer', Palette],
                ['governance', 'Language & Ministry', Globe],
                ['grading', 'Grading Scales', Scale],
                ['banks', 'Comments & Conduct', MessageSquare],
                ['assets', 'Templates & Media', ImageIcon],
                ['signatures', 'Signatures', PenTool],
                ['verify', 'QR Verification', Search],
              ] as const
            ).map(([k, label, Icon]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold border transition ${
                  tab === k
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>
        </div>

        {notice && (
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
            {notice}
          </div>
        )}
        {error && (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-900">
            {error}
          </div>
        )}
      </div>

      {loading && (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading Report Card Engine...
        </div>
      )}

      {/* TAB 1: WORKFLOW, GENERATION, PDF EXPORT & AMENDMENTS */}
      {!loading && tab === 'workflow' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleGenerateDraft} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3.5 h-fit">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Plus className="h-4 w-4 text-blue-700" />
              Generate Multi-Page Report Draft
            </h3>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Student</label>
              <select
                value={draftForm.studentId}
                onChange={(e) => setDraftForm({ ...draftForm, studentId: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
              >
                {students.map((s) => {
                  const lvl = String(s.educationLevelCode || s.education_level_code || 'secondary').toUpperCase();
                  return (
                    <option key={s.id} value={s.id}>
                      {s.first_name || s.firstName} {s.last_name || s.lastName} ({s.admission_number || s.admissionNumber}) [{lvl}]
                    </option>
                  );
                })}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Academic Year</label>
                <select
                  value={draftForm.academicYearId}
                  onChange={(e) => setDraftForm({ ...draftForm, academicYearId: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white"
                >
                  {academicYears.length > 0 ? (
                    academicYears.map((y) => (
                      <option key={y.id} value={y.id}>{y.name}</option>
                    ))
                  ) : (
                    <option value="ay_2025">2025/2026</option>
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Period</label>
                <select
                  value={draftForm.periodId}
                  onChange={(e) => setDraftForm({ ...draftForm, periodId: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white"
                >
                  {periods.length > 0 ? (
                    periods.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))
                  ) : (
                    <option value="term_1">Term 1</option>
                  )}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Document Language</label>
              <select
                value={draftForm.language}
                onChange={(e) => setDraftForm({ ...draftForm, language: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
              >
                <option value="">Follow School / Section Policy</option>
                <option value="bilingual">Bilingual (English + Français)</option>
                <option value="en">English Only</option>
                <option value="fr">Français Uniquement</option>
              </select>
            </div>

            {comments.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Highlight Comment Bank Codes ({draftForm.selectedCommentIds.length} selected)
                </label>
                <div className="max-h-32 overflow-y-auto border border-slate-200 rounded-lg p-2 space-y-1 bg-slate-50">
                  {comments.map((cm) => {
                    const checked = draftForm.selectedCommentIds.includes(cm.id);
                    return (
                      <label key={cm.id} className="flex items-start gap-2 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setDraftForm((f) => ({
                              ...f,
                              selectedCommentIds: e.target.checked
                                ? [...f.selectedCommentIds, cm.id]
                                : f.selectedCommentIds.filter((x) => x !== cm.id),
                            }))
                          }
                        />
                        <span className="font-mono font-bold text-slate-700">{cm.code}</span>
                        <span className="text-slate-600 truncate">{cm.en_text}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {conductCriteria.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Conduct Criteria Ratings</label>
                <div className="grid grid-cols-2 gap-1.5 bg-slate-50 p-2 rounded-lg border border-slate-200">
                  {conductCriteria.map((cr) => (
                    <div key={cr.id} className="flex items-center justify-between gap-1 text-[11px]">
                      <span className="truncate text-slate-700" title={cr.en_label}>{cr.en_label}</span>
                      <input
                        type="number"
                        min={1}
                        max={cr.max_rating || 5}
                        value={draftForm.conductRatings[cr.code] ?? 4}
                        onChange={(e) =>
                          setDraftForm((f) => ({
                            ...f,
                            conductRatings: { ...f.conductRatings, [cr.code]: Number(e.target.value) },
                          }))
                        }
                        className="w-12 px-1.5 py-0.5 text-center border border-slate-300 rounded bg-white tabular-nums"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Council / Promotion Decision</label>
              <input
                value={draftForm.promotionDecision}
                onChange={(e) => setDraftForm({ ...draftForm, promotionDecision: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Class Teacher Observation</label>
              <textarea
                rows={2}
                value={draftForm.classTeacherComment}
                onChange={(e) => setDraftForm({ ...draftForm, classTeacherComment: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-800"
            >
              Generate Snapshot Draft
            </button>
          </form>

          <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-slate-900">Issued, Draft &amp; Amended Report Cards</h3>
              <span className="text-xs text-slate-500 tabular-nums">
                {reportCards.filter((rc) => {
                  const lvl = String(rc.education_level_code || rc.templateSnapshot?.educationLevelCode || 'secondary').toLowerCase();
                  return levelFilter === 'all' || lvl === levelFilter;
                }).length}{' '}
                records
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {([
                ['all', 'All Levels'],
                ['nursery', 'Nursery'],
                ['primary', 'Primary'],
                ['secondary', 'Secondary'],
              ] as const).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setLevelFilter(k)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold border transition ${
                    levelFilter === k
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="space-y-3">
              {reportCards
                .filter((rc) => {
                  const lvl = String(rc.education_level_code || rc.templateSnapshot?.educationLevelCode || 'secondary').toLowerCase();
                  return levelFilter === 'all' || lvl === levelFilter;
                })
                .map((rc) => {
                  const rcLevel = String(rc.education_level_code || rc.templateSnapshot?.educationLevelCode || 'secondary').toLowerCase();
                  const levelCls =
                    rcLevel === 'nursery'
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : rcLevel === 'primary'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-blue-50 text-blue-800 border-blue-200';
                  return (
                <div
                  key={rc.id}
                  className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-4 ${
                    rc.is_superseded ? 'border-slate-200 bg-slate-50/70 opacity-80' : 'border-slate-200 bg-white'
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-slate-900">{rc.student_name}</span>
                      <span className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${levelCls}`}>
                        {rcLevel}
                      </span>
                      <span className="rounded bg-slate-100 border border-slate-200 px-2 py-0.5 text-[10px] font-mono text-slate-700">
                        {rc.verification_code}
                      </span>
                      <span className="rounded bg-blue-50 border border-blue-200 px-2 py-0.5 text-[10px] font-mono font-bold text-blue-800">
                        v{rc.version || 1}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase border ${
                          rc.workflow_status === 'approved'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : rc.workflow_status === 'rejected'
                              ? 'bg-rose-50 text-rose-800 border-rose-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {String(rc.workflow_status).replace(/_/g, ' ')}
                      </span>
                      {rc.is_superseded === 1 && (
                        <span className="rounded bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                          Superseded
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 mt-1 tabular-nums">
                      {rc.class_level_name} · {rc.period_name || rc.period_id} · Avg:{' '}
                      <strong>
                        {Number(rc.weighted_average || 0).toFixed(2)}/{rc.templateSnapshot?.maxMarkScale || 20}
                      </strong>{' '}
                      · Lang: <span className="uppercase">{rc.language || 'bilingual'}</span> ·{' '}
                      {(rc.signaturesApplied || []).length} signatures
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewCard(rc)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Preview, Edit &amp; Export (PDF / Word)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenVersions(rc)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <History className="h-3.5 w-3.5" />
                      History
                    </button>
                    {rc.workflow_status === 'draft' && (
                      <button
                        type="button"
                        onClick={() => handleWorkflowStep(rc.id, 'verify_exam_officer')}
                        className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                      >
                        Exam Officer Verify
                      </button>
                    )}
                    {rc.workflow_status === 'verified_by_exam_officer' && (
                      <button
                        type="button"
                        onClick={() => handleWorkflowStep(rc.id, 'review_vp')}
                        className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                      >
                        VP Review
                      </button>
                    )}
                    {rc.workflow_status !== 'approved' && rc.workflow_status !== 'rejected' && (
                      <button
                        type="button"
                        onClick={() => handleWorkflowStep(rc.id, 'approve_principal')}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Principal Approve
                      </button>
                    )}
                    {rc.workflow_status === 'approved' && !rc.is_superseded && (
                      <button
                        type="button"
                        onClick={() => openAmendModal(rc)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        <FileEdit className="h-3.5 w-3.5" />
                        Amend (v{(rc.version || 1) + 1})
                      </button>
                    )}
                  </div>
                </div>
                  );
                })}
              {reportCards.filter((rc) => {
                const lvl = String(rc.education_level_code || rc.templateSnapshot?.educationLevelCode || 'secondary').toLowerCase();
                return levelFilter === 'all' || lvl === levelFilter;
              }).length === 0 && (
                <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                  No report card drafts found for this education level yet.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 1B: VISUAL COVER & BACK COVER DESIGNER */}
      {!loading && tab === 'designer' && (
        <VisualCoverDesigner
          templates={templates}
          assets={assets}
          programmeCards={programmeCards}
          onRefresh={loadAll}
          onFlash={flash}
          onError={(msg) => setError(msg)}
        />
      )}

      {/* TAB 2: SCHOOL LANGUAGE, MINISTRY HEADER & TRANSLATIONS */}
      {!loading && tab === 'governance' && govConfig && (
        <div className="space-y-6">
        <ReportCardExportGovernanceCard />
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <form onSubmit={handleSaveGovernance} className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-4 h-fit">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Globe className="h-4 w-4 text-blue-700" />
              Ministry Header, Language &amp; Currency Policy
            </h3>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Country ISO</label>
                <input
                  value={govConfig.country}
                  onChange={(e) => setGovConfig({ ...govConfig, country: e.target.value.toUpperCase() })}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Region</label>
                <input
                  value={govConfig.region}
                  onChange={(e) => setGovConfig({ ...govConfig, region: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Division</label>
                <input
                  value={govConfig.division}
                  onChange={(e) => setGovConfig({ ...govConfig, division: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Report Card Language Mode</label>
                <select
                  value={govConfig.reportCardLanguageMode}
                  onChange={(e) => setGovConfig({ ...govConfig, reportCardLanguageMode: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                >
                  <option value="bilingual">Bilingual (EN + FR)</option>
                  <option value="section_based">Follow Section Language</option>
                  <option value="en">English Only</option>
                  <option value="fr">Français Uniquement</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Default UI Language</label>
                <select
                  value={govConfig.defaultLanguage}
                  onChange={(e) => setGovConfig({ ...govConfig, defaultLanguage: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                >
                  <option value="en">English (en)</option>
                  <option value="fr">Français (fr)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Default Currency</label>
                <select
                  value={govConfig.defaultCurrency}
                  onChange={(e) => {
                    const code = e.target.value;
                    const cur = currencies.find((c) => c.code === code);
                    setGovConfig({
                      ...govConfig,
                      defaultCurrency: code,
                      currencyDisplayFormat: cur?.symbol || code,
                      decimalPrecision: cur?.decimal_precision ?? (code === 'XAF' ? 0 : 2),
                    });
                  }}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                >
                  {(currencies.length > 0 ? currencies : [{ code: 'XAF', name: 'CFA Franc' }, { code: 'USD', name: 'US Dollar' }]).map((c) => (
                    <option key={c.code} value={c.code}>{c.code} — {c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Display Format / Label</label>
                <input
                  value={govConfig.currencyDisplayFormat}
                  onChange={(e) => setGovConfig({ ...govConfig, currencyDisplayFormat: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>

            <div className="border-t border-slate-200 pt-3 space-y-2">
              <div className="text-[11px] font-bold uppercase text-slate-500">Configurable Front-Cover Ministry Headers</div>
              {[
                ['republicEn', 'Republic (English)', 'REPUBLIC OF CAMEROON'],
                ['republicFr', 'République (Français)', 'RÉPUBLIQUE DU CAMEROUN'],
                ['ministryEn', 'Ministry (English)', 'MINISTRY OF SECONDARY EDUCATION'],
                ['ministryFr', 'Ministère (Français)', 'MINISTÈRE DES ENSEIGNEMENTS SECONDAIRES'],
                ['delegationEn', 'Regional Delegation (EN)', 'REGIONAL DELEGATION'],
                ['delegationFr', 'Délégation Régionale (FR)', 'DÉLÉGATION RÉGIONALE'],
              ].map(([k, lbl, ph]) => (
                <div key={k}>
                  <label className="block text-[11px] text-slate-600 mb-0.5">{lbl}</label>
                  <input
                    placeholder={ph}
                    value={govConfig.ministryLabels?.[k] || ''}
                    onChange={(e) =>
                      setGovConfig({
                        ...govConfig,
                        ministryLabels: { ...(govConfig.ministryLabels || {}), [k]: e.target.value },
                      })
                    }
                    className="w-full rounded border border-slate-300 px-2.5 py-1 text-xs"
                  />
                </div>
              ))}
            </div>

            <button
              type="submit"
              className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
            >
              Save Governance &amp; Ministry Policy
            </button>
          </form>

          <div className="lg:col-span-3 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Bilingual Report Card Dictionary &amp; Completeness Audit</h3>
                {translationAudit && (
                  <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                    Completeness: <strong className="text-emerald-700">{translationAudit.completenessPercent}%</strong> ({translationAudit.totalKeys} keys · Missing EN: {translationAudit.missingEn?.length || 0} · Missing FR: {translationAudit.missingFr?.length || 0})
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={handleSaveTranslations}
                className="rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-800"
              >
                Save Translation Overrides
              </button>
            </div>
            <div className="max-h-[540px] overflow-y-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                  <tr>
                    <th className="py-2 px-3">Key</th>
                    <th className="py-2 px-3">English Label</th>
                    <th className="py-2 px-3">French Label (Français)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {translationKeys.map((tk) => (
                    <tr key={tk.key_name}>
                      <td className="py-2 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">{tk.key_name}</td>
                      <td className="py-1.5 px-2">
                        <input
                          value={translationEdits[tk.key_name]?.en ?? ''}
                          onChange={(e) =>
                            setTranslationEdits((prev) => ({
                              ...prev,
                              [tk.key_name]: { en: e.target.value, fr: prev[tk.key_name]?.fr ?? '' },
                            }))
                          }
                          className="w-full rounded border border-slate-200 px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          value={translationEdits[tk.key_name]?.fr ?? ''}
                          onChange={(e) =>
                            setTranslationEdits((prev) => ({
                              ...prev,
                              [tk.key_name]: { en: prev[tk.key_name]?.en ?? '', fr: e.target.value },
                            }))
                          }
                          className="w-full rounded border border-slate-200 px-2 py-1 text-xs"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        </div>
      )}

      {/* TAB 3: GRADING SCALES & NON-OVERLAPPING BANDS */}
      {!loading && tab === 'grading' && scaleForm && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-xs font-bold text-slate-700">Active Grading Scale:</label>
              <select
                value={activeScaleId}
                onChange={(e) => {
                  const s = scales.find((x) => x.id === e.target.value);
                  setActiveScaleId(e.target.value);
                  if (s) setScaleForm(JSON.parse(JSON.stringify(s)));
                }}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold bg-white"
              >
                {scales.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} (/{s.maxMark}) {s.isDefault ? '★ Default' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              <span className="text-[11px] font-bold text-slate-700">Live Mark Check:</span>
              <input
                type="number"
                step="0.01"
                value={evalTestMark}
                onChange={(e) => setEvalTestMark(e.target.value)}
                className="w-16 rounded border border-slate-300 px-2 py-1 text-xs tabular-nums bg-white"
              />
              <span className="text-xs text-slate-500">/</span>
              <input
                type="number"
                value={evalTestMax}
                onChange={(e) => setEvalTestMax(e.target.value)}
                className="w-14 rounded border border-slate-300 px-2 py-1 text-xs tabular-nums bg-white"
              />
              <button
                type="button"
                onClick={handleEvaluateTestMark}
                className="rounded bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Evaluate
              </button>
              {evalResult && (
                <span className="text-xs font-semibold text-blue-800 tabular-nums ml-2">
                  → {evalResult.normalizedMark}/{scaleForm.maxMark} ({evalResult.percentage}%) · Grade {evalResult.gradeLetter} · {evalResult.competencyCode} · {evalResult.enRemark}
                </span>
              )}
            </div>
          </div>

          <form onSubmit={handleSaveScaleBands} className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Scale Name</label>
                <input
                  value={scaleForm.name}
                  onChange={(e) => setScaleForm({ ...scaleForm, name: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Maximum Mark (e.g. 20 or 100)</label>
                <input
                  type="number"
                  value={scaleForm.maxMark}
                  onChange={(e) => setScaleForm({ ...scaleForm, maxMark: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Pass Mark</label>
                <input
                  type="number"
                  step="0.5"
                  value={scaleForm.passMark}
                  onChange={(e) => setScaleForm({ ...scaleForm, passMark: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Rounding Decimals</label>
                <input
                  type="number"
                  min={0}
                  max={2}
                  value={scaleForm.roundingPrecision}
                  onChange={(e) => setScaleForm({ ...scaleForm, roundingPrecision: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs tabular-nums"
                />
              </div>
            </div>

            {bandValidationErrors.length > 0 && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
                {bandValidationErrors.map((errText, idx) => (
                  <div key={idx}>{errText}</div>
                ))}
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Unambiguous Non-Overlapping Mark Intervals (0 to {scaleForm.maxMark})
                </h4>
                <button
                  type="button"
                  onClick={() =>
                    setScaleForm({
                      ...scaleForm,
                      bands: [
                        ...(scaleForm.bands || []),
                        { minMark: 0, maxMark: 10, minInclusive: true, maxInclusive: false, gradeLetter: 'C', gpaPoint: 2, enRemark: 'Pass', frRemark: 'Passable', performanceLevel: 'LEVEL II' },
                      ],
                    })
                  }
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  + Add Band
                </button>
              </div>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2 px-2.5">Min</th>
                      <th className="py-2 px-2.5">Min Incl.</th>
                      <th className="py-2 px-2.5">Max</th>
                      <th className="py-2 px-2.5">Max Incl.</th>
                      <th className="py-2 px-2.5">Grade</th>
                      <th className="py-2 px-2.5">English Remark</th>
                      <th className="py-2 px-2.5">French Remark</th>
                      <th className="py-2 px-2.5">Level</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(scaleForm.bands || []).map((b: any, i: number) => (
                      <tr key={i}>
                        <td className="p-1.5">
                          <input
                            type="number"
                            step="0.01"
                            value={b.minMark}
                            onChange={(e) => {
                              const next = [...scaleForm.bands];
                              next[i] = { ...b, minMark: Number(e.target.value) };
                              setScaleForm({ ...scaleForm, bands: next });
                            }}
                            className="w-16 rounded border border-slate-300 px-1.5 py-1 text-xs tabular-nums"
                          />
                        </td>
                        <td className="p-1.5 text-center">
                          <input
                            type="checkbox"
                            checked={Boolean(b.minInclusive)}
                            onChange={(e) => {
                              const next = [...scaleForm.bands];
                              next[i] = { ...b, minInclusive: e.target.checked };
                              setScaleForm({ ...scaleForm, bands: next });
                            }}
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="number"
                            step="0.01"
                            value={b.maxMark}
                            onChange={(e) => {
                              const next = [...scaleForm.bands];
                              next[i] = { ...b, maxMark: Number(e.target.value) };
                              setScaleForm({ ...scaleForm, bands: next });
                            }}
                            className="w-16 rounded border border-slate-300 px-1.5 py-1 text-xs tabular-nums"
                          />
                        </td>
                        <td className="p-1.5 text-center">
                          <input
                            type="checkbox"
                            checked={Boolean(b.maxInclusive)}
                            onChange={(e) => {
                              const next = [...scaleForm.bands];
                              next[i] = { ...b, maxInclusive: e.target.checked };
                              setScaleForm({ ...scaleForm, bands: next });
                            }}
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            value={b.gradeLetter}
                            onChange={(e) => {
                              const next = [...scaleForm.bands];
                              next[i] = { ...b, gradeLetter: e.target.value };
                              setScaleForm({ ...scaleForm, bands: next });
                            }}
                            className="w-14 rounded border border-slate-300 px-1.5 py-1 text-xs font-bold"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            value={b.enRemark}
                            onChange={(e) => {
                              const next = [...scaleForm.bands];
                              next[i] = { ...b, enRemark: e.target.value };
                              setScaleForm({ ...scaleForm, bands: next });
                            }}
                            className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            value={b.frRemark}
                            onChange={(e) => {
                              const next = [...scaleForm.bands];
                              next[i] = { ...b, frRemark: e.target.value };
                              setScaleForm({ ...scaleForm, bands: next });
                            }}
                            className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                          />
                        </td>
                        <td className="p-1.5">
                          <select
                            value={b.performanceLevel || 'LEVEL II'}
                            onChange={(e) => {
                              const next = [...scaleForm.bands];
                              next[i] = { ...b, performanceLevel: e.target.value };
                              setScaleForm({ ...scaleForm, bands: next });
                            }}
                            className="rounded border border-slate-300 px-1.5 py-1 text-xs bg-white"
                          >
                            <option value="LEVEL IV">LEVEL IV</option>
                            <option value="LEVEL III">LEVEL III</option>
                            <option value="LEVEL II">LEVEL II</option>
                            <option value="LEVEL I">LEVEL I</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
            >
              Validate &amp; Save Grading Scale Intervals
            </button>
          </form>
        </div>
      )}

      {/* TAB 4: BILINGUAL TEACHER COMMENT BANK & CONDUCT CRITERIA */}
      {!loading && tab === 'banks' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Bilingual Teacher Comment Bank (4 Reference Tables)</h3>
            <form onSubmit={handleAddComment} className="grid grid-cols-2 gap-2.5 p-3.5 rounded-lg bg-slate-50 border border-slate-200">
              <select
                value={newComment.categoryId}
                onChange={(e) => setNewComment({ ...newComment, categoryId: e.target.value })}
                className="rounded border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
              >
                {commentCategories.map((c) => (
                  <option key={c.id} value={c.id}>{c.en_title}</option>
                ))}
              </select>
              <input
                required
                placeholder="Code (e.g. AC-05)"
                value={newComment.code}
                onChange={(e) => setNewComment({ ...newComment, code: e.target.value })}
                className="rounded border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
              />
              <input
                required
                placeholder="English Observation *"
                value={newComment.enText}
                onChange={(e) => setNewComment({ ...newComment, enText: e.target.value })}
                className="col-span-2 rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
              <input
                required
                placeholder="Observation en Français *"
                value={newComment.frText}
                onChange={(e) => setNewComment({ ...newComment, frText: e.target.value })}
                className="col-span-2 rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
              <button
                type="submit"
                className="col-span-2 rounded-lg bg-blue-700 py-2 text-xs font-bold text-white hover:bg-blue-800"
              >
                Add Comment to Bilingual Bank
              </button>
            </form>

            <div className="space-y-3 max-h-[440px] overflow-y-auto">
              {commentCategories.map((cat) => {
                const catItems = comments.filter((c) => c.category_id === cat.id);
                return (
                  <div key={cat.id} className="border border-slate-200 rounded-lg overflow-hidden">
                    <div className="bg-slate-100 px-3 py-2 text-xs font-bold text-slate-900">
                      {cat.en_title} / {cat.fr_title} ({catItems.length})
                    </div>
                    <div className="divide-y divide-slate-100">
                      {catItems.map((cm) => (
                        <div key={cm.id} className="px-3 py-2 flex items-start justify-between gap-2 text-xs">
                          <div>
                            <span className="font-mono font-bold text-blue-800 mr-2">{cm.code}</span>
                            <span className="text-slate-900">{cm.en_text}</span>
                            <div className="text-[11px] text-slate-500 italic">{cm.fr_text}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteComment(cm.id)}
                            className="text-slate-400 hover:text-rose-600 p-1"
                            title="Remove"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 h-fit">
            <h3 className="text-sm font-bold text-slate-900">Conduct &amp; Behavioural Evaluation Criteria</h3>
            <form onSubmit={handleAddCriterion} className="grid grid-cols-2 gap-2.5 p-3.5 rounded-lg bg-slate-50 border border-slate-200">
              <input
                required
                placeholder="Code (e.g. LEADERSHIP)"
                value={newCriterion.code}
                onChange={(e) => setNewCriterion({ ...newCriterion, code: e.target.value })}
                className="rounded border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
              />
              <input
                type="number"
                min={3}
                max={20}
                placeholder="Max Rating (5)"
                value={newCriterion.maxRating}
                onChange={(e) => setNewCriterion({ ...newCriterion, maxRating: e.target.value })}
                className="rounded border border-slate-300 px-2.5 py-1.5 text-xs tabular-nums"
              />
              <input
                required
                placeholder="English Label *"
                value={newCriterion.enLabel}
                onChange={(e) => setNewCriterion({ ...newCriterion, enLabel: e.target.value })}
                className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
              <input
                required
                placeholder="Libellé Français *"
                value={newCriterion.frLabel}
                onChange={(e) => setNewCriterion({ ...newCriterion, frLabel: e.target.value })}
                className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
              <button
                type="submit"
                className="col-span-2 rounded-lg bg-slate-900 py-2 text-xs font-bold text-white hover:bg-slate-800"
              >
                Add Conduct Criterion
              </button>
            </form>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {conductCriteria.map((cr) => (
                <div key={cr.id} className="px-3.5 py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-mono font-bold text-slate-700 mr-2">{cr.code}</span>
                    <strong className="text-slate-900">{cr.en_label}</strong> ·{' '}
                    <span className="text-slate-600">{cr.fr_label}</span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">Max /{cr.max_rating}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: INSTITUTIONAL ASSETS, BACK-COVER PROGRAMMES & TEMPLATE DESIGNER */}
      {!loading && tab === 'assets' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-6">
            <form onSubmit={handleUploadAsset} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ImageIcon className="h-4 w-4 text-blue-700" />
                Upload Institutional Assets (Crest, Stamp, Campus &amp; Lab Photos)
              </h3>
              <p className="text-[11px] text-slate-500">
                Back-cover campus and laboratory panels appear only when genuine institutional photos are uploaded here.
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <select
                  value={assetForm.assetType}
                  onChange={(e) => setAssetForm({ ...assetForm, assetType: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                >
                  <option value="logo">School Crest / Logo</option>
                  <option value="ministry_emblem">Ministry / National Emblem</option>
                  <option value="school_stamp">Official School Stamp</option>
                  <option value="campus_photo">Campus Building Photo (Back Cover)</option>
                  <option value="lab_photo">Computer / Technical Lab Photo (Back Cover)</option>
                </select>
                <input
                  required
                  placeholder="Asset label *"
                  value={assetForm.label}
                  onChange={(e) => setAssetForm({ ...assetForm, label: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => handleAssetFilePick(e.target.files?.[0] || null)}
                className="block w-full text-xs text-slate-600"
              />
              <button
                type="submit"
                className="w-full rounded-lg bg-blue-700 py-2 text-xs font-bold text-white hover:bg-blue-800"
              >
                Upload &amp; Activate Asset
              </button>

              {assets.length > 0 && (
                <div className="grid grid-cols-2 gap-2.5 pt-2">
                  {assets.map((a) => (
                    <div key={a.id} className="rounded-lg border border-slate-200 p-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <img src={a.asset_url} alt={a.label} className="h-10 w-10 rounded object-cover border border-slate-200 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold text-slate-900 truncate">{a.label}</div>
                          <div className="text-[10px] font-mono text-slate-500 uppercase">{String(a.asset_type).replace(/_/g, ' ')}</div>
                        </div>
                      </div>
                      <button type="button" onClick={() => handleDeleteAsset(a.id)} className="text-slate-400 hover:text-rose-600">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </form>

            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Back-Cover Programme &amp; Trade Showcase Cards</h3>
              <form onSubmit={handleAddProgrammeCard} className="grid grid-cols-2 gap-2 bg-slate-50 border border-slate-200 p-3 rounded-lg">
                <input
                  required
                  placeholder="Code (e.g. GEN-SCI)"
                  value={newProgCard.code}
                  onChange={(e) => setNewProgCard({ ...newProgCard, code: e.target.value })}
                  className="rounded border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                />
                <input
                  type="number"
                  placeholder="Order"
                  value={newProgCard.sortOrder}
                  onChange={(e) => setNewProgCard({ ...newProgCard, sortOrder: e.target.value })}
                  className="rounded border border-slate-300 px-2.5 py-1.5 text-xs tabular-nums"
                />
                <input
                  required
                  placeholder="English Title *"
                  value={newProgCard.enTitle}
                  onChange={(e) => setNewProgCard({ ...newProgCard, enTitle: e.target.value })}
                  className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  required
                  placeholder="Titre Français *"
                  value={newProgCard.frTitle}
                  onChange={(e) => setNewProgCard({ ...newProgCard, frTitle: e.target.value })}
                  className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  placeholder="English Description"
                  value={newProgCard.enDescription}
                  onChange={(e) => setNewProgCard({ ...newProgCard, enDescription: e.target.value })}
                  className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  placeholder="Description Française"
                  value={newProgCard.frDescription}
                  onChange={(e) => setNewProgCard({ ...newProgCard, frDescription: e.target.value })}
                  className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  className="col-span-2 rounded-lg bg-slate-900 py-2 text-xs font-bold text-white hover:bg-slate-800"
                >
                  Add Showcase Card
                </button>
              </form>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {programmeCards.map((pc) => (
                  <div key={pc.id} className="px-3 py-2 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-mono font-bold text-blue-700 mr-2">{pc.code}</span>
                      <strong>{pc.en_title}</strong> / <span className="text-slate-600">{pc.fr_title}</span>
                    </div>
                    <button type="button" onClick={() => handleDeleteProgrammeCard(pc.id)} className="text-slate-400 hover:text-rose-600">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-6">
            <form onSubmit={handleSaveTemplate} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <FileText className="h-4 w-4 text-blue-700" />
                Create New Versioned A4 Template
              </h3>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Template Name</label>
                <input
                  required
                  value={tplForm.name}
                  onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Primary Color</label>
                  <input
                    type="color"
                    value={tplForm.primaryColor}
                    onChange={(e) => setTplForm({ ...tplForm, primaryColor: e.target.value })}
                    className="h-9 w-full rounded border border-slate-300 p-1"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Accent Color</label>
                  <input
                    type="color"
                    value={tplForm.accentColor}
                    onChange={(e) => setTplForm({ ...tplForm, accentColor: e.target.value })}
                    className="h-9 w-full rounded border border-slate-300 p-1"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Default Scale</label>
                  <input
                    type="number"
                    value={tplForm.maxMarkScale}
                    onChange={(e) => setTplForm({ ...tplForm, maxMarkScale: e.target.value })}
                    className="h-9 w-full rounded border border-slate-300 px-2.5 text-xs tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Included A4 Packet Pages</label>
                <div className="grid grid-cols-1 gap-1.5 text-xs">
                  {ALL_PAGES.map((pg) => {
                    const checked = tplForm.includedPages.includes(pg.id);
                    return (
                      <label key={pg.id} className="flex items-center gap-2 rounded border border-slate-200 px-2.5 py-1.5 bg-slate-50">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setTplForm((f) => ({
                              ...f,
                              includedPages: e.target.checked
                                ? [...f.includedPages, pg.id]
                                : f.includedPages.filter((x) => x !== pg.id),
                            }))
                          }
                        />
                        <span>{pg.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {(
                  [
                    ['showLogo', 'Show School Crest'],
                    ['showMotto', 'Show School Motto'],
                    ['showQrCode', 'Include QR Verification'],
                    ['showConduct', 'Include Conduct Section'],
                    ['showClassPosition', 'Include Class Standing'],
                  ] as const
                ).map(([field, label]) => (
                  <label key={field} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2">
                    <input
                      type="checkbox"
                      checked={(tplForm as any)[field]}
                      onChange={(e) => setTplForm({ ...tplForm, [field]: e.target.checked })}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
              >
                Publish New Template Version &amp; Set Active
              </button>
            </form>

            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Template Version History</h3>
              {templates.map((t) => (
                <div key={t.id} className="rounded-lg border border-slate-200 p-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="h-3 w-3 rounded border border-slate-300" style={{ backgroundColor: t.primary_color }} />
                      <span className="text-xs font-bold text-slate-900">{t.name}</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-mono">v{t.version}</span>
                      {t.is_active === 1 && (
                        <span className="rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          ACTIVE
                        </span>
                      )}
                    </div>
                  </div>
                  {t.is_active !== 1 && (
                    <button
                      type="button"
                      onClick={() => handleActivateTemplate(t.id)}
                      className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Activate
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: DIGITAL SIGNATURES */}
      {!loading && tab === 'signatures' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleSaveSignatory} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <PenTool className="h-4 w-4 text-blue-700" />
              Register Authorized Digital Signature
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Authority Slot</label>
                <select
                  value={sigForm.roleSlot}
                  onChange={(e) => setSigForm({ ...sigForm, roleSlot: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                >
                  <option value="principal">Principal / Headmaster</option>
                  <option value="vice_principal">Vice Principal / Censor</option>
                  <option value="exam_officer">Examination Officer</option>
                  <option value="class_teacher">Class Teacher / Titulaire</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Signatory Full Name</label>
                <input
                  required
                  placeholder="Dr. Nkeng Paul"
                  value={sigForm.signatoryName}
                  onChange={(e) => setSigForm({ ...sigForm, signatoryName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Official Designation Title</label>
              <input
                required
                placeholder="Principal & Executive Head"
                value={sigForm.officialTitle}
                onChange={(e) => setSigForm({ ...sigForm, officialTitle: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Valid From</label>
                <input
                  type="date"
                  value={sigForm.validFrom}
                  onChange={(e) => setSigForm({ ...sigForm, validFrom: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Valid Until</label>
                <input
                  type="date"
                  value={sigForm.validUntil}
                  onChange={(e) => setSigForm({ ...sigForm, validUntil: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700">Signature Capture Pad</label>
                <button
                  type="button"
                  onClick={clearCanvas}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-rose-600"
                >
                  <Trash2 className="h-3 w-3" />
                  Clear Pad
                </button>
              </div>
              <canvas
                ref={canvasRef}
                width={420}
                height={120}
                onPointerDown={startDraw}
                onPointerMove={drawMove}
                onPointerUp={endDraw}
                onPointerLeave={endDraw}
                className="w-full rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 cursor-crosshair touch-none"
              />
              <div className="mt-2">
                <label className="block text-[11px] text-slate-500 mb-1">Or upload PNG/SVG signature image:</label>
                <input
                  type="file"
                  accept="image/png,image/svg+xml"
                  onChange={(e) => handleSigFile(e.target.files?.[0] || null)}
                  className="text-xs text-slate-600"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-800"
            >
              Authorize &amp; Save Digital Signature
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Registered Institutional Signatories</h3>
            {signatories.map((s) => (
              <div key={s.id} className="rounded-xl border border-slate-200 p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <img
                    src={s.signature_data_url}
                    alt={s.signatory_name}
                    className="h-12 w-28 rounded border border-slate-200 bg-slate-50 object-contain p-1"
                  />
                  <div>
                    <p className="text-sm font-bold text-slate-900">{s.signatory_name}</p>
                    <p className="text-xs text-slate-600">{s.official_title}</p>
                    <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                      Slot: {s.role_slot} · Valid: {s.valid_from} → {s.valid_until || 'Open'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleSignatory(s)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    s.is_authorized
                      ? 'bg-emerald-100 text-emerald-800 hover:bg-rose-100 hover:text-rose-800'
                      : 'bg-slate-200 text-slate-700 hover:bg-emerald-100 hover:text-emerald-800'
                  }`}
                >
                  {s.is_authorized ? 'Authorized (Revoke)' : 'Revoked (Re-Authorize)'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 7: PUBLIC QR VERIFICATION SCANNER */}
      {!loading && tab === 'verify' && (
        <div className="max-w-3xl">
          <ReportCardQrScanner
            defaultMode="report_card"
            initialCode={verifyCodeInput}
            compact
            title="Verify Issued Report Card QR Code"
            subtitle="Use your device camera, upload a clear QR screenshot/photo, or paste a report card verification code or link."
          />
        </div>
      )}

      {/* AMEND REPORT CARD MODAL */}
      {amendCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form onSubmit={handleConfirmAmend} className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Amend Official Report Card (Creates v{(amendCard.version || 1) + 1})
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  Preserves {amendCard.verification_code} (v{amendCard.version || 1}) in immutable version archive.
                </p>
              </div>
              <button type="button" onClick={() => setAmendCard(null)} className="p-1 text-slate-500 hover:text-slate-800">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Amendment Justification (Required) *</label>
              <input
                required
                minLength={5}
                placeholder="e.g. Council re-evaluated practical physics mark & updated conduct observation"
                value={amendForm.reason}
                onChange={(e) => setAmendForm({ ...amendForm, reason: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Updated Council / Promotion Decision</label>
              <input
                value={amendForm.promotionDecision}
                onChange={(e) => setAmendForm({ ...amendForm, promotionDecision: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Updated Class Teacher Observation</label>
              <textarea
                rows={2}
                value={amendForm.classTeacherComment}
                onChange={(e) => setAmendForm({ ...amendForm, classTeacherComment: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Updated Principal Remark</label>
              <textarea
                rows={2}
                value={amendForm.principalRemark}
                onChange={(e) => setAmendForm({ ...amendForm, principalRemark: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAmendCard(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800">
                Create Amended Version v{(amendCard.version || 1) + 1}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* VERSION HISTORY MODAL */}
      {versionModalData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white p-6 space-y-4 shadow-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Version History — {versionModalData.card.student_name}
                </h3>
                <p className="text-xs text-slate-500">Immutable issuance snapshots preserved per academic period.</p>
              </div>
              <button type="button" onClick={() => setVersionModalData(null)} className="p-1 text-slate-500 hover:text-slate-800">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-2.5">
              {versionModalData.versions.map((v) => (
                <div key={v.id} className="rounded-lg border border-slate-200 p-3 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold text-slate-900">
                      Version v{v.version || 1} · <span className="font-mono">{v.verification_code}</span>{' '}
                      <span className="uppercase text-blue-700 ml-1">({v.workflow_status})</span>
                      {v.is_superseded === 1 && <span className="ml-2 text-amber-700 font-semibold">[Superseded]</span>}
                    </div>
                    {v.amendment_reason && <div className="text-slate-600 mt-0.5">Reason: {v.amendment_reason}</div>}
                    <div className="text-[11px] text-slate-400 tabular-nums">Updated: {String(v.updated_at || '').slice(0, 16).replace('T', ' ')}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setVersionModalData(null);
                      setPreviewCard(v);
                    }}
                    className="rounded border border-slate-300 px-2.5 py-1 text-xs font-semibold hover:bg-slate-50"
                  >
                    Preview & Download
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {previewCard && (
        <OfficialReportCardModal
          reportCard={previewCard}
          onClose={() => setPreviewCard(null)}
          onReportCardUpdated={(updated) => {
            setPreviewCard(updated);
            loadAll();
          }}
        />
      )}
    </div>
  );
};
