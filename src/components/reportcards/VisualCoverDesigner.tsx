import React, { useEffect, useRef, useState } from 'react';
import {
  Palette,
  Image as ImageIcon,
  Upload,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Lock,
  Unlock,
  Save,
  CopyPlus,
  RotateCcw,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Layers,
  Eye,
} from 'lucide-react';
import { apiClient } from '../../services/api/apiClient';
import { useTenant } from '../../context/TenantContext';

interface VisualCoverDesignerProps {
  templates: any[];
  assets: any[];
  programmeCards: any[];
  onRefresh: () => Promise<void>;
  onFlash: (msg: string) => void;
  onError: (err: string) => void;
}

type DesignerSurface = 'front' | 'back';
type ThemePreset = 'white' | 'dark_green' | 'charcoal' | 'navy' | 'custom';

const PRESET_MAP: Record<Exclude<ThemePreset, 'custom'>, { label: string; bg: string; text: string; border: string; panelBg: string; isDark: boolean }> = {
  white: { label: 'Classic White', bg: '#ffffff', text: '#0f172a', border: '#1e3a8a', panelBg: '#f8fafc', isDark: false },
  dark_green: { label: 'Institutional Dark Green', bg: '#064e3b', text: '#ffffff', border: '#10b981', panelBg: '#065f46', isDark: true },
  charcoal: { label: 'Charcoal Slate', bg: '#1e293b', text: '#f8fafc', border: '#64748b', panelBg: '#0f172a', isDark: true },
  navy: { label: 'Royal Navy', bg: '#0f172a', text: '#ffffff', border: '#3b82f6', panelBg: '#1e293b', isDark: true },
};

const PAGE_LABELS: Record<string, string> = {
  front_cover: 'Page 1 · Front Cover & Identity',
  academic_evaluation: 'Page 2 · Academic Marks & Subjects',
  grading_reference: 'Page 3 · Grading Scale & Competency Grid',
  teacher_comments_bank: 'Page 4 · Bilingual Comment Bank',
  conduct_and_signatures: 'Page 5 · Conduct & Authorized Signatures',
  back_cover: 'Page 6 · Back Cover & Programmes',
};

const DEFAULT_PAGE_ORDER = [
  'front_cover',
  'academic_evaluation',
  'grading_reference',
  'teacher_comments_bank',
  'conduct_and_signatures',
  'back_cover',
];

export const VisualCoverDesigner: React.FC<VisualCoverDesignerProps> = ({
  templates,
  assets,
  programmeCards,
  onRefresh,
  onFlash,
  onError,
}) => {
  const { currentSchool, governancePolicy } = useTenant();

  const activeTpl = templates.find((t) => t.is_active === 1) || templates[0] || null;
  const [selectedTplId, setSelectedTplId] = useState<string>(activeTpl?.id || '');
  const [surface, setSurface] = useState<DesignerSurface>('front');
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [lockAspect, setLockAspect] = useState(true);

  const [tplName, setTplName] = useState('Official Bilingual Terminal Report Card');
  const [primaryColor, setPrimaryColor] = useState('#1e3a8a');
  const [accentColor, setAccentColor] = useState('#0f172a');
  const [headerText, setHeaderText] = useState('MINISTRY & INSTITUTIONAL ACADEMIC TRANSCRIPT');
  const [footerText, setFooterText] = useState('Official Institutional Record · Document Authenticity Protected');
  const [showLogo, setShowLogo] = useState(true);
  const [showMotto, setShowMotto] = useState(true);
  const [showQrCode, setShowQrCode] = useState(true);
  const [showConduct, setShowConduct] = useState(true);
  const [showClassPosition, setShowClassPosition] = useState(true);
  const [includedPages, setIncludedPages] = useState<string[]>(DEFAULT_PAGE_ORDER);
  const [pageOrder, setPageOrder] = useState<string[]>(DEFAULT_PAGE_ORDER);

  // Front Cover JSON
  const [coverCfg, setCoverCfg] = useState<any>({
    themePreset: 'white',
    backgroundColor: '#ffffff',
    textColor: '#0f172a',
    borderColor: '#1e3a8a',
    borderWidthPt: 1.5,
    showMinistryHeader: true,
    headerAlignment: 'center',
    headlineEn: 'OFFICIAL ACADEMIC REPORT CARD',
    subtitleEn: 'Official Terminal Academic Evaluation & Conduct Record',
    subtitleFr: "Relevé Officiel d'Évaluation Académique et de Conduite",
    logo: {
      url: '',
      widthMm: 18,
      heightMm: 18,
      xPct: 43,
      yPct: 1,
      alignment: 'center',
    },
    blocks: {
      titleFontSize: 16,
    },
  });

  // Back Cover JSON
  const [backCfg, setBackCfg] = useState<any>({
    themePreset: 'white',
    backgroundColor: '#ffffff',
    textColor: '#0f172a',
    borderColor: '#1e3a8a',
    headline: 'Excellence in General & Technical Education',
    subtitle: 'Pathways, Workshops & Institutional Standards',
    showSummaryNotes: true,
    summaryNotesEn: 'KRR Global certified academic transcript with multi-page bilingual verification and digital signature seals.',
    summaryNotesFr: 'Relevé académique certifié KRR Global avec vérification bilingue et signatures numériques autorisées.',
    footerNote: 'Official Academic Record · Verified by School Administration',
    showProgrammeCards: true,
    photos: [] as Array<{ id: string; slotType: string; url: string; captionEn: string; captionFr: string }>,
  });

  // Hydrate designer state when selected template changes
  useEffect(() => {
    const target = templates.find((t) => t.id === selectedTplId) || activeTpl;
    if (!target) return;
    if (!selectedTplId) setSelectedTplId(target.id);

    setTplName(target.name || 'Official Bilingual Terminal Report Card');
    setPrimaryColor(target.primary_color || '#1e3a8a');
    setAccentColor(target.accent_color || '#0f172a');
    setHeaderText(target.header_text || '');
    setFooterText(target.footer_text || 'Official Institutional Record · Document Authenticity Protected');
    setShowLogo(target.show_logo !== 0);
    setShowMotto(target.show_motto !== 0);
    setShowQrCode(target.show_qr_code !== 0);
    setShowConduct(target.show_conduct !== 0);
    setShowClassPosition(target.show_class_position !== 0);
    setIncludedPages(Array.isArray(target.includedPages) && target.includedPages.length > 0 ? target.includedPages : DEFAULT_PAGE_ORDER);
    setPageOrder(Array.isArray(target.pageOrder) && target.pageOrder.length > 0 ? target.pageOrder : DEFAULT_PAGE_ORDER);

    const existingCover = target.coverConfig || {};
    const existingBack = target.backCoverConfig || {};
    const schoolLogo = assets.find((a) => a.asset_type === 'logo')?.asset_url || currentSchool?.logoUrl || '';

    setCoverCfg({
      themePreset: existingCover.themePreset || 'white',
      backgroundColor: existingCover.backgroundColor || '#ffffff',
      textColor: existingCover.textColor || '#0f172a',
      borderColor: existingCover.borderColor || target.primary_color || '#1e3a8a',
      borderWidthPt: Number(existingCover.borderWidthPt || 1.5),
      showMinistryHeader: existingCover.showMinistryHeader !== false,
      headerAlignment: existingCover.headerAlignment || 'center',
      headlineEn: existingCover.headlineEn || 'OFFICIAL ACADEMIC REPORT CARD',
      subtitleEn: existingCover.subtitleEn || 'Official Terminal Academic Evaluation & Conduct Record',
      subtitleFr: existingCover.subtitleFr || "Relevé Officiel d'Évaluation Académique et de Conduite",
      logo: {
        url: existingCover.logo?.url || schoolLogo,
        widthMm: Number(existingCover.logo?.widthMm || 18),
        heightMm: Number(existingCover.logo?.heightMm || 18),
        xPct: typeof existingCover.logo?.xPct === 'number' ? existingCover.logo.xPct : 43,
        yPct: typeof existingCover.logo?.yPct === 'number' ? existingCover.logo.yPct : 1,
        alignment: existingCover.logo?.alignment || 'center',
      },
      blocks: {
        titleFontSize: Number(existingCover.blocks?.titleFontSize || 16),
      },
    });

    const fallbackCampus = assets.find((a) => a.asset_type === 'campus_photo');
    const fallbackLab = assets.find((a) => a.asset_type === 'lab_photo');
    const initialPhotos =
      Array.isArray(existingBack.photos) && existingBack.photos.length > 0
        ? existingBack.photos
        : [
            ...(fallbackCampus
              ? [{ id: fallbackCampus.id, slotType: 'campus', url: fallbackCampus.asset_url, captionEn: fallbackCampus.label || 'Main Campus', captionFr: fallbackCampus.label || 'Campus Principal' }]
              : []),
            ...(fallbackLab
              ? [{ id: fallbackLab.id, slotType: 'lab', url: fallbackLab.asset_url, captionEn: fallbackLab.label || 'Science & Technical Lab', captionFr: fallbackLab.label || 'Laboratoire Technique' }]
              : []),
          ];

    setBackCfg({
      themePreset: existingBack.themePreset || 'white',
      backgroundColor: existingBack.backgroundColor || '#ffffff',
      textColor: existingBack.textColor || '#0f172a',
      borderColor: existingBack.borderColor || target.primary_color || '#1e3a8a',
      headline: existingBack.headline || existingBack.headlineEn || 'Excellence in General & Technical Education',
      subtitle: existingBack.subtitle || 'Pathways, Workshops & Institutional Standards',
      showSummaryNotes: existingBack.showSummaryNotes !== false,
      summaryNotesEn:
        existingBack.summaryNotesEn ||
        'Certified bilingual academic transcript issued through institutional examination controls.',
      summaryNotesFr:
        existingBack.summaryNotesFr ||
        'Relevé académique bilingue certifié sous contrôle de la direction des examens.',
      footerNote: existingBack.footerNote || 'Official Academic Record · Verified by School Administration',
      showProgrammeCards: existingBack.showProgrammeCards !== false,
      photos: initialPhotos,
    });
  }, [selectedTplId, templates.length]);

  // Interactive A4 Logo Drag Support
  const canvasBoxRef = useRef<HTMLDivElement | null>(null);
  const [draggingLogo, setDraggingLogo] = useState(false);

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingLogo || !canvasBoxRef.current) return;
    const rect = canvasBoxRef.current.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * 100;
    const relY = ((e.clientY - rect.top) / rect.height) * 100;
    setCoverCfg((prev: any) => ({
      ...prev,
      logo: {
        ...prev.logo,
        xPct: Math.round(Math.max(2, Math.min(82, relX - 7))),
        yPct: Math.round(Math.max(1, Math.min(34, relY - 4))),
      },
    }));
  };

  const applyThemePreset = (which: DesignerSurface, preset: ThemePreset) => {
    const updater = which === 'front' ? setCoverCfg : setBackCfg;
    if (preset === 'custom') {
      updater((prev: any) => ({ ...prev, themePreset: 'custom' }));
      return;
    }
    const p = PRESET_MAP[preset];
    updater((prev: any) => ({
      ...prev,
      themePreset: preset,
      backgroundColor: p.bg,
      textColor: p.text,
      borderColor: p.border,
    }));
  };

  const handleUploadRealImage = async (file: File | null, target: 'logo' | 'back_photo', slotType = 'campus') => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type)) {
      onError('Only PNG, JPEG, or WEBP raster images can be embedded in A4 PDF & Word exports.');
      return;
    }
    setUploadingPhoto(true);
    try {
      const base64Content = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });
      const res = await apiClient.post('/report-cards/assets', {
        assetType: target === 'logo' ? 'logo' : slotType === 'lab' ? 'lab_photo' : 'campus_photo',
        label: file.name.replace(/\.[^.]+$/, ''),
        fileName: file.name,
        mimeType: file.type,
        base64Content,
      });
      const url = res.assetUrl;
      if (target === 'logo') {
        setCoverCfg((prev: any) => ({ ...prev, logo: { ...prev.logo, url } }));
        onFlash('Uploaded school crest/logo and applied to Front Cover.');
      } else {
        setBackCfg((prev: any) => ({
          ...prev,
          photos: [
            ...(prev.photos || []).slice(0, 3),
            {
              id: res.id || `slot_${Date.now()}`,
              slotType,
              url,
              captionEn: file.name.replace(/\.[^.]+$/, ''),
              captionFr: file.name.replace(/\.[^.]+$/, ''),
            },
          ],
        }));
        onFlash('Uploaded real institutional photo to Back Cover gallery.');
      }
      await onRefresh();
    } catch (err: any) {
      onError(err?.message || 'Image upload failed.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveCurrentTemplate = async () => {
    if (!selectedTplId) return;
    setSaving(true);
    try {
      await apiClient.patch(`/report-cards/templates/${selectedTplId}`, {
        name: tplName,
        primaryColor,
        accentColor,
        headerText,
        footerText,
        showLogo,
        showMotto,
        showQrCode,
        showConduct,
        showClassPosition,
        includedPages,
        pageOrder,
        coverConfig: coverCfg,
        backCoverConfig: backCfg,
      });
      onFlash(`Saved visual cover & packet design for '${tplName}'. Applies to active template & draft report cards (approved snapshots remain immutable).`);
      await onRefresh();
    } catch (err: any) {
      onError(err?.message || 'Failed to save cover design');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAsNewVersion = async () => {
    setSaving(true);
    try {
      const res = await apiClient.post('/report-cards/templates', {
        name: `${tplName} (Studio Edition)`,
        primaryColor,
        accentColor,
        headerText,
        footerText,
        showLogo,
        showMotto,
        showQrCode,
        showConduct,
        showClassPosition,
        includedPages,
        pageOrder,
        coverConfig: coverCfg,
        backCoverConfig: backCfg,
        activate: true,
      });
      setSelectedTplId(res.id);
      onFlash(`Published & activated new template version v${res.version}.`);
      await onRefresh();
    } catch (err: any) {
      onError(err?.message || 'Failed to create new template version');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDesign = () => {
    applyThemePreset('front', 'white');
    applyThemePreset('back', 'white');
    setPrimaryColor('#1e3a8a');
    setAccentColor('#0f172a');
    setIncludedPages(DEFAULT_PAGE_ORDER);
    setPageOrder(DEFAULT_PAGE_ORDER);
    setCoverCfg((prev: any) => ({
      ...prev,
      borderWidthPt: 1.5,
      headerAlignment: 'center',
      showMinistryHeader: true,
      logo: { ...prev.logo, widthMm: 18, heightMm: 18, xPct: 43, yPct: 1, alignment: 'center' },
      blocks: { titleFontSize: 16 },
    }));
    onFlash('Reset cover designer controls to institutional defaults. Click Save Design to persist.');
  };

  const movePageOrder = (pageId: string, dir: -1 | 1) => {
    const idx = pageOrder.indexOf(pageId);
    const nextIdx = idx + dir;
    if (idx < 0 || nextIdx < 0 || nextIdx >= pageOrder.length) return;
    const copy = [...pageOrder];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    setPageOrder(copy);
  };

  const activeSurfaceCfg = surface === 'front' ? coverCfg : backCfg;
  const activePreset = (activeSurfaceCfg.themePreset || 'white') as ThemePreset;
  const presetInfo = activePreset !== 'custom' ? PRESET_MAP[activePreset] : null;
  const canvasBg = activeSurfaceCfg.backgroundColor || presetInfo?.bg || '#ffffff';
  const canvasText = activeSurfaceCfg.textColor || presetInfo?.text || '#0f172a';
  const canvasBorder = activeSurfaceCfg.borderColor || presetInfo?.border || primaryColor;
  const isDarkSurface = presetInfo ? presetInfo.isDark : canvasBg.toLowerCase() !== '#ffffff';
  const canvasPanelBg = presetInfo?.panelBg || (isDarkSurface ? '#1e293b' : '#f8fafc');
  const ml = governancePolicy?.ministryLabels || {};
  const availableMedia = assets.filter((a) => a.asset_type !== 'ministry_emblem');

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">Active Template Version</label>
            <select
              value={selectedTplId}
              onChange={(e) => setSelectedTplId(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold bg-white"
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  v{t.version} — {t.name} {t.is_active === 1 ? '(Active)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setSurface('front')}
              className={`px-3 py-1.5 rounded-md text-xs font-bold transition ${
                surface === 'front' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-white'
              }`}
            >
              Front Cover (Page 1)
            </button>
            <button
              type="button"
              onClick={() => setSurface('back')}
              className={`px-3 py-1.5 rounded-md text-xs font-bold transition ${
                surface === 'back' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-white'
              }`}
            >
              Back Cover (Last Page)
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleResetDesign}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={handleSaveAsNewVersion}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            <CopyPlus className="h-3.5 w-3.5" />
            Save as New Version
          </button>
          <button
            type="button"
            onClick={handleSaveCurrentTemplate}
            disabled={saving || !selectedTplId}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Save Design'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* LEFT CONTROLS */}
        <div className="xl:col-span-5 space-y-5">
          {/* Theme & Colors */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
              <Palette className="h-4 w-4 text-blue-700" />
              {surface === 'front' ? 'Front Cover' : 'Back Cover'} Theme &amp; Typography
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {(['white', 'dark_green', 'charcoal', 'navy', 'custom'] as ThemePreset[]).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => applyThemePreset(surface, preset)}
                  className={`rounded-lg border px-2.5 py-2 text-left text-[11px] font-semibold transition ${
                    activePreset === preset
                      ? 'border-blue-700 bg-blue-50 text-blue-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="h-3 w-3 rounded border border-slate-300 shrink-0"
                      style={{ backgroundColor: preset === 'custom' ? canvasBg : PRESET_MAP[preset].bg }}
                    />
                    <span className="truncate">{preset === 'custom' ? 'Custom Hex' : PRESET_MAP[preset].label}</span>
                  </div>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Background</label>
                <input
                  type="color"
                  value={canvasBg}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (surface === 'front') setCoverCfg((p: any) => ({ ...p, themePreset: 'custom', backgroundColor: v }));
                    else setBackCfg((p: any) => ({ ...p, themePreset: 'custom', backgroundColor: v }));
                  }}
                  className="h-8 w-full rounded border border-slate-300 p-0.5"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Text Color</label>
                <input
                  type="color"
                  value={canvasText}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (surface === 'front') setCoverCfg((p: any) => ({ ...p, themePreset: 'custom', textColor: v }));
                    else setBackCfg((p: any) => ({ ...p, themePreset: 'custom', textColor: v }));
                  }}
                  className="h-8 w-full rounded border border-slate-300 p-0.5"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Frame Border</label>
                <input
                  type="color"
                  value={canvasBorder}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (surface === 'front') setCoverCfg((p: any) => ({ ...p, borderColor: v }));
                    else setBackCfg((p: any) => ({ ...p, borderColor: v }));
                  }}
                  className="h-8 w-full rounded border border-slate-300 p-0.5"
                />
              </div>
            </div>

            {surface === 'front' ? (
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Title Size ({coverCfg.blocks?.titleFontSize || 16}pt)
                    </label>
                    <input
                      type="range"
                      min={12}
                      max={20}
                      value={coverCfg.blocks?.titleFontSize || 16}
                      onChange={(e) =>
                        setCoverCfg((p: any) => ({ ...p, blocks: { ...p.blocks, titleFontSize: Number(e.target.value) } }))
                      }
                      className="w-full"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Border Thickness ({coverCfg.borderWidthPt || 1.5}pt)
                    </label>
                    <input
                      type="range"
                      min={1}
                      max={5}
                      step={0.5}
                      value={coverCfg.borderWidthPt || 1.5}
                      onChange={(e) => setCoverCfg((p: any) => ({ ...p, borderWidthPt: Number(e.target.value) }))}
                      className="w-full"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">English Cover Subtitle</label>
                  <input
                    value={coverCfg.subtitleEn || ''}
                    onChange={(e) => setCoverCfg((p: any) => ({ ...p, subtitleEn: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Sous-titre Français</label>
                  <input
                    value={coverCfg.subtitleFr || ''}
                    onChange={(e) => setCoverCfg((p: any) => ({ ...p, subtitleFr: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <label className="flex items-center gap-2 rounded border border-slate-200 px-2.5 py-1.5">
                    <input
                      type="checkbox"
                      checked={coverCfg.showMinistryHeader !== false}
                      onChange={(e) => setCoverCfg((p: any) => ({ ...p, showMinistryHeader: e.target.checked }))}
                    />
                    <span>Show Ministry Header</span>
                  </label>
                  <label className="flex items-center gap-2 rounded border border-slate-200 px-2.5 py-1.5">
                    <input type="checkbox" checked={showLogo} onChange={(e) => setShowLogo(e.target.checked)} />
                    <span>Show School Crest</span>
                  </label>
                  <label className="flex items-center gap-2 rounded border border-slate-200 px-2.5 py-1.5">
                    <input type="checkbox" checked={showMotto} onChange={(e) => setShowMotto(e.target.checked)} />
                    <span>Show Motto</span>
                  </label>
                  <label className="flex items-center gap-2 rounded border border-slate-200 px-2.5 py-1.5">
                    <input type="checkbox" checked={showQrCode} onChange={(e) => setShowQrCode(e.target.checked)} />
                    <span>Include QR Seal</span>
                  </label>
                </div>

                {/* Logo Placement & Sizing */}
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-800">Logo Sizing &amp; Position (Drag on A4 Preview)</span>
                    <button
                      type="button"
                      onClick={() => setLockAspect((v) => !v)}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700"
                    >
                      {lockAspect ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                      {lockAspect ? 'Ratio Locked' : 'Free Resize'}
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer hover:bg-slate-100">
                      <Upload className="h-3.5 w-3.5 text-blue-700" />
                      {uploadingPhoto ? 'Uploading...' : 'Upload Logo'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => handleUploadRealImage(e.target.files?.[0] || null, 'logo')}
                      />
                    </label>
                    <div className="inline-flex rounded border border-slate-300 bg-white p-0.5">
                      {(
                        [
                          ['left', 6, AlignLeft],
                          ['center', 43, AlignCenter],
                          ['right', 78, AlignRight],
                        ] as const
                      ).map(([al, xVal, Icon]) => (
                        <button
                          key={al}
                          type="button"
                          onClick={() =>
                            setCoverCfg((p: any) => ({
                              ...p,
                              headerAlignment: al,
                              logo: { ...p.logo, alignment: al, xPct: xVal },
                            }))
                          }
                          className={`p-1 rounded ${coverCfg.logo?.alignment === al ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
                          title={`Align ${al}`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div>
                      <label className="text-slate-600">Width ({coverCfg.logo?.widthMm || 18} mm)</label>
                      <input
                        type="range"
                        min={10}
                        max={46}
                        value={coverCfg.logo?.widthMm || 18}
                        onChange={(e) => {
                          const w = Number(e.target.value);
                          setCoverCfg((p: any) => ({
                            ...p,
                            logo: { ...p.logo, widthMm: w, ...(lockAspect ? { heightMm: w } : {}) },
                          }));
                        }}
                        className="w-full"
                      />
                    </div>
                    <div>
                      <label className="text-slate-600">Height ({coverCfg.logo?.heightMm || 18} mm)</label>
                      <input
                        type="range"
                        min={10}
                        max={46}
                        value={coverCfg.logo?.heightMm || 18}
                        onChange={(e) => {
                          const h = Number(e.target.value);
                          setCoverCfg((p: any) => ({
                            ...p,
                            logo: { ...p.logo, heightMm: h, ...(lockAspect ? { widthMm: h } : {}) },
                          }));
                        }}
                        className="w-full"
                      />
                    </div>
                    <div>
                      <label className="text-slate-600">X Offset ({coverCfg.logo?.xPct ?? 43}%)</label>
                      <input
                        type="range"
                        min={2}
                        max={82}
                        value={coverCfg.logo?.xPct ?? 43}
                        onChange={(e) =>
                          setCoverCfg((p: any) => ({ ...p, logo: { ...p.logo, xPct: Number(e.target.value) } }))
                        }
                        className="w-full"
                      />
                    </div>
                    <div>
                      <label className="text-slate-600">Y Offset ({coverCfg.logo?.yPct ?? 1}%)</label>
                      <input
                        type="range"
                        min={1}
                        max={34}
                        value={coverCfg.logo?.yPct ?? 1}
                        onChange={(e) =>
                          setCoverCfg((p: any) => ({ ...p, logo: { ...p.logo, yPct: Number(e.target.value) } }))
                        }
                        className="w-full"
                      />
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* BACK COVER CONTROLS */
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Back Cover Headline</label>
                  <input
                    value={backCfg.headline || ''}
                    onChange={(e) => setBackCfg((p: any) => ({ ...p, headline: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Back Cover Subtitle</label>
                  <input
                    value={backCfg.subtitle || ''}
                    onChange={(e) => setBackCfg((p: any) => ({ ...p, subtitle: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <label className="flex items-center gap-2 rounded border border-slate-200 px-2.5 py-1.5">
                    <input
                      type="checkbox"
                      checked={backCfg.showProgrammeCards !== false}
                      onChange={(e) => setBackCfg((p: any) => ({ ...p, showProgrammeCards: e.target.checked }))}
                    />
                    <span>Programme Cards</span>
                  </label>
                  <label className="flex items-center gap-2 rounded border border-slate-200 px-2.5 py-1.5">
                    <input
                      type="checkbox"
                      checked={backCfg.showSummaryNotes !== false}
                      onChange={(e) => setBackCfg((p: any) => ({ ...p, showSummaryNotes: e.target.checked }))}
                    />
                    <span>Summary Notes</span>
                  </label>
                </div>
                {backCfg.showSummaryNotes !== false && (
                  <textarea
                    rows={2}
                    placeholder="Institutional summary note (EN)"
                    value={backCfg.summaryNotesEn || ''}
                    onChange={(e) => setBackCfg((p: any) => ({ ...p, summaryNotesEn: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                )}
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Footer Note</label>
                  <input
                    value={backCfg.footerNote || ''}
                    onChange={(e) => setBackCfg((p: any) => ({ ...p, footerNote: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>

                {/* Real Campus / Classroom / Lab / Workshop Photos (NO FAKE IMAGES) */}
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-800 flex items-center gap-1">
                      <ImageIcon className="h-3.5 w-3.5 text-blue-700" />
                      Real Back-Cover Photos ({(backCfg.photos || []).length}/4)
                    </span>
                    <label className="inline-flex items-center gap-1 rounded bg-blue-700 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer hover:bg-blue-800">
                      <Plus className="h-3 w-3" />
                      Upload Photo
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => handleUploadRealImage(e.target.files?.[0] || null, 'back_photo', 'campus')}
                      />
                    </label>
                  </div>

                  {availableMedia.length > 0 && (
                    <div>
                      <select
                        value=""
                        onChange={(e) => {
                          const found = availableMedia.find((m) => m.id === e.target.value);
                          if (!found) return;
                          setBackCfg((p: any) => ({
                            ...p,
                            photos: [
                              ...(p.photos || []).slice(0, 3),
                              {
                                id: `${found.id}_${Date.now()}`,
                                slotType: found.asset_type.replace('_photo', ''),
                                url: found.asset_url,
                                captionEn: found.label,
                                captionFr: found.label,
                              },
                            ],
                          }));
                        }}
                        className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-[11px]"
                      >
                        <option value="">+ Attach existing uploaded school photo...</option>
                        {availableMedia.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label} ({m.asset_type.replace(/_/g, ' ')})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="space-y-2">
                    {(backCfg.photos || []).map((slot: any, idx: number) => (
                      <div key={slot.id || idx} className="rounded border border-slate-200 bg-white p-2 flex items-center gap-2">
                        <img src={slot.url} alt={slot.captionEn} className="h-10 w-14 rounded object-cover border border-slate-200 shrink-0" />
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-center gap-1.5">
                            <select
                              value={slot.slotType || 'campus'}
                              onChange={(e) => {
                                const next = [...backCfg.photos];
                                next[idx] = { ...next[idx], slotType: e.target.value };
                                setBackCfg((p: any) => ({ ...p, photos: next }));
                              }}
                              className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold bg-slate-50"
                            >
                              <option value="campus">Campus</option>
                              <option value="classroom">Classroom</option>
                              <option value="lab">Laboratory</option>
                              <option value="workshop">Workshop</option>
                              <option value="training">Technical Training</option>
                            </select>
                            <input
                              value={slot.captionEn || ''}
                              onChange={(e) => {
                                const next = [...backCfg.photos];
                                next[idx] = { ...next[idx], captionEn: e.target.value };
                                setBackCfg((p: any) => ({ ...p, photos: next }));
                              }}
                              placeholder="Caption (EN)"
                              className="flex-1 rounded border border-slate-200 px-2 py-0.5 text-[11px]"
                            />
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setBackCfg((p: any) => ({
                              ...p,
                              photos: (p.photos || []).filter((_: any, i: number) => i !== idx),
                            }))
                          }
                          className="text-slate-400 hover:text-rose-600 p-1"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                    {(backCfg.photos || []).length === 0 && (
                      <p className="text-[11px] text-slate-500 italic">
                        No photos attached. Upload genuine school photos to render visual panels on the Back Cover.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Packet Page Order & Toggles */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
              <Layers className="h-4 w-4 text-blue-700" />
              Packet Pages &amp; Reordering
            </h3>
            <div className="space-y-1.5">
              {pageOrder.map((pageId, idx) => {
                const checked = includedPages.includes(pageId);
                return (
                  <div key={pageId} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs bg-slate-50">
                    <label className="flex items-center gap-2 cursor-pointer flex-1">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setIncludedPages((prev) =>
                            e.target.checked ? [...prev, pageId] : prev.filter((x) => x !== pageId)
                          )
                        }
                      />
                      <span className="font-medium text-slate-800">{PAGE_LABELS[pageId] || pageId}</span>
                    </label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => movePageOrder(pageId, -1)}
                        className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === pageOrder.length - 1}
                        onClick={() => movePageOrder(pageId, 1)}
                        className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* RIGHT INTERACTIVE A4 PORTRAIT PREVIEW CANVAS */}
        <div className="xl:col-span-7">
          <div className="rounded-xl border border-slate-200 bg-slate-100 p-5 flex flex-col items-center">
            <div className="w-full max-w-[540px] flex items-center justify-between mb-3 text-xs text-slate-600">
              <span className="font-bold flex items-center gap-1.5 text-slate-800">
                <Eye className="h-4 w-4 text-blue-700" />
                Live A4 Portrait Canvas (210 × 297 mm) — {surface === 'front' ? 'Front Cover' : 'Back Cover'}
              </span>
              {surface === 'front' && (
                <span className="text-[11px] font-mono text-slate-500">Tip: Drag logo to reposition</span>
              )}
            </div>

            <div
              ref={canvasBoxRef}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={() => setDraggingLogo(false)}
              onPointerLeave={() => setDraggingLogo(false)}
              className="relative w-full max-w-[540px] aspect-[210/297] rounded-sm shadow-xl overflow-hidden select-none p-5 flex flex-col justify-between transition-colors"
              style={{
                backgroundColor: canvasBg,
                color: canvasText,
                border: `${coverCfg.borderWidthPt || 1.5}px solid ${canvasBorder}`,
              }}
            >
              {surface === 'front' ? (
                <>
                  {/* Draggable / Resizable School Logo Overlay */}
                  {showLogo && (
                    <div
                      onPointerDown={(e) => {
                        e.preventDefault();
                        setDraggingLogo(true);
                      }}
                      title="Drag to move logo"
                      className={`absolute z-20 cursor-move rounded border transition ${
                        draggingLogo ? 'border-blue-500 ring-2 ring-blue-400/50' : 'border-dashed border-transparent hover:border-blue-400'
                      }`}
                      style={{
                        left: `${coverCfg.logo?.xPct ?? 43}%`,
                        top: `${coverCfg.logo?.yPct ?? 2}%`,
                        width: `${Math.min(35, Math.max(8, (coverCfg.logo?.widthMm || 18) * 1.15))}%`,
                        height: `${Math.min(26, Math.max(6, (coverCfg.logo?.heightMm || 18) * 0.82))}%`,
                      }}
                    >
                      {coverCfg.logo?.url ? (
                        <img
                          src={coverCfg.logo.url}
                          alt="School Logo"
                          className="w-full h-full object-contain pointer-events-none"
                        />
                      ) : (
                        <div
                          className="w-full h-full rounded-full border-2 flex items-center justify-center text-[10px] font-black"
                          style={{ borderColor: canvasBorder, color: canvasText }}
                        >
                          {currentSchool?.shortName || 'CREST'}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="space-y-4">
                    {coverCfg.showMinistryHeader !== false && (
                      <div className="grid grid-cols-3 gap-2 items-start border-b pb-3 text-[8px] leading-tight" style={{ borderColor: canvasBorder }}>
                        <div className="text-center space-y-0.5">
                          <div className="font-bold uppercase">{ml.enRepublic || 'REPUBLIC OF CAMEROON'}</div>
                          <div className="opacity-75 italic">Peace - Work - Fatherland</div>
                          <div className="font-semibold uppercase mt-0.5">{ml.enMinistry || 'MINISTRY OF SECONDARY EDUCATION'}</div>
                        </div>
                        <div className="h-12" />
                        <div className="text-center space-y-0.5">
                          <div className="font-bold uppercase">{ml.frRepublic || 'RÉPUBLIQUE DU CAMEROUN'}</div>
                          <div className="opacity-75 italic">Paix - Travail - Patrie</div>
                          <div className="font-semibold uppercase mt-0.5">{ml.frMinistry || 'MINISTÈRE DES ENSEIGNEMENTS SECONDAIRES'}</div>
                        </div>
                      </div>
                    )}

                    <div
                      className="pt-2 space-y-1"
                      style={{ textAlign: coverCfg.headerAlignment || 'center' }}
                    >
                      <div
                        className="font-serif font-black uppercase tracking-wide"
                        style={{ fontSize: `${Math.min(20, Math.max(12, coverCfg.blocks?.titleFontSize || 16))}px` }}
                      >
                        {currentSchool?.name || 'INSTITUTIONAL ACADEMY'}
                      </div>
                      {showMotto && currentSchool?.motto && (
                        <div className="text-[10px] italic opacity-80">"{currentSchool.motto}"</div>
                      )}
                    </div>

                    <div
                      className="rounded-md px-4 py-3 text-center text-white"
                      style={{ backgroundColor: isDarkSurface ? canvasPanelBg : primaryColor, border: `1px solid ${canvasBorder}` }}
                    >
                      <div className="text-xs font-black uppercase tracking-wider">
                        {coverCfg.headlineEn || 'OFFICIAL ACADEMIC REPORT CARD'}
                      </div>
                      <div className="text-[10px] opacity-90 mt-0.5">
                        {coverCfg.subtitleEn}
                      </div>
                      {coverCfg.subtitleFr && (
                        <div className="text-[9px] opacity-75 italic">{coverCfg.subtitleFr}</div>
                      )}
                    </div>

                    {/* Class & Period Standing Preview */}
                    <div className="grid grid-cols-3 gap-2 text-[10px]">
                      <div className="rounded border p-2.5 text-center" style={{ backgroundColor: canvasPanelBg, borderColor: canvasBorder }}>
                        <div className="text-[8px] uppercase opacity-70 font-bold">Class Level</div>
                        <div className="text-xs font-black mt-0.5">Form 5 Science A</div>
                      </div>
                      <div className="rounded border p-2.5 text-center" style={{ backgroundColor: canvasPanelBg, borderColor: canvasBorder }}>
                        <div className="text-[8px] uppercase opacity-70 font-bold">Academic Year</div>
                        <div className="text-xs font-black tabular-nums mt-0.5">2025 / 2026</div>
                      </div>
                      <div className="rounded border p-2.5 text-center" style={{ backgroundColor: canvasPanelBg, borderColor: canvasBorder }}>
                        <div className="text-[8px] uppercase opacity-70 font-bold">Period</div>
                        <div className="text-xs font-black mt-0.5">Term 1</div>
                      </div>
                    </div>

                    {/* Sample Student Identity Box */}
                    <div className="rounded-lg border overflow-hidden text-[10px]" style={{ borderColor: canvasBorder }}>
                      <div className="px-3 py-1.5 font-bold uppercase text-white text-[9px]" style={{ backgroundColor: isDarkSurface ? canvasBorder : accentColor }}>
                        Student Identity / Identité de l&apos;Élève
                      </div>
                      <div className="grid grid-cols-2 gap-2 p-3" style={{ backgroundColor: canvasPanelBg }}>
                        <div>
                          <div className="text-[8px] uppercase opacity-70">Full Name</div>
                          <div className="font-bold">AMBE DANIEL NGWA</div>
                        </div>
                        <div>
                          <div className="text-[8px] uppercase opacity-70">Matricule</div>
                          <div className="font-mono font-bold">OAK-2026-001</div>
                        </div>
                        <div>
                          <div className="text-[8px] uppercase opacity-70">Academic System</div>
                          <div className="font-semibold">Anglophone General Education</div>
                        </div>
                        <div>
                          <div className="text-[8px] uppercase opacity-70">Guardian Contact</div>
                          <div className="font-semibold tabular-nums">+237 677 000 111</div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="border-t pt-2 flex items-center justify-between text-[9px] opacity-75" style={{ borderColor: canvasBorder }}>
                    <span className="truncate">{footerText}</span>
                    <span className="font-mono shrink-0">RPT-VERIFY · QR</span>
                  </div>
                </>
              ) : (
                /* BACK COVER A4 PREVIEW */
                <>
                  <div className="space-y-3">
                    <div
                      className="rounded-md px-4 py-3 text-center text-white"
                      style={{ backgroundColor: isDarkSurface ? canvasPanelBg : primaryColor, border: `1px solid ${canvasBorder}` }}
                    >
                      <div className="text-[9px] uppercase font-bold opacity-80">{currentSchool?.name}</div>
                      <div className="text-xs font-black uppercase mt-0.5">{backCfg.headline}</div>
                      <div className="text-[9px] opacity-85 mt-0.5">{backCfg.subtitle}</div>
                    </div>

                    {(backCfg.photos || []).length > 0 && (
                      <div className={`grid gap-2 ${(backCfg.photos || []).length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
                        {(backCfg.photos || []).slice(0, 4).map((slot: any, i: number) => (
                          <div key={slot.id || i} className="rounded border overflow-hidden" style={{ backgroundColor: canvasPanelBg, borderColor: canvasBorder }}>
                            <img src={slot.url} alt={slot.captionEn} className="w-full h-24 object-cover" />
                            <div className="px-2 py-1 text-[9px] font-bold text-center truncate">{slot.captionEn}</div>
                          </div>
                        ))}
                      </div>
                    )}

                    {backCfg.showSummaryNotes !== false && backCfg.summaryNotesEn && (
                      <div className="rounded border p-2.5 text-[9px] leading-snug" style={{ backgroundColor: canvasPanelBg, borderColor: canvasBorder }}>
                        {backCfg.summaryNotesEn}
                      </div>
                    )}

                    {backCfg.showProgrammeCards !== false && (
                      <div className="grid grid-cols-2 gap-2">
                        {programmeCards.slice(0, 4).map((pc, idx) => (
                          <div key={pc.id || idx} className="rounded border p-2 text-[9px]" style={{ backgroundColor: canvasPanelBg, borderColor: canvasBorder }}>
                            <div className="font-mono font-bold text-[8px] opacity-75">{pc.code}</div>
                            <div className="font-bold truncate mt-0.5">{pc.en_title}</div>
                            <div className="opacity-75 text-[8px] line-clamp-2 mt-0.5">{pc.en_description}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded p-2.5 text-center bg-slate-900 text-white text-[9px] space-y-0.5">
                    <div className="font-bold uppercase">{currentSchool?.name}</div>
                    <div className="opacity-80 text-[8px]">{backCfg.footerNote}</div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
