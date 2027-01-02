import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArrowRight,
  Camera,
  ChevronLeft,
  ChevronRight,
  Circle,
  Compass,
  Copy,
  Download,
  Eraser,
  FileDown,
  FileUp,
  FolderOpen,
  Hand,
  Highlighter,
  Image as ImageIcon,
  Layers,
  Lock,
  Maximize,
  Maximize2,
  Minimize2,
  Minus,
  Moon,
  MousePointer2,
  PenTool,
  Pencil,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Ruler,
  Save,
  Scissors,
  Search,
  Sigma,
  Square,
  StickyNote,
  Sun,
  Table2,
  Trash2,
  TrendingUp,
  Triangle,
  Type,
  Undo2,
  Unlock,
  X,
  ZoomIn,
  ZoomOut,
  ClipboardPaste,
  Edit3,
  LayoutGrid,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
// Bundle pdf.js worker locally with Vite so it works offline & without blocked CDNs
import pdfWorkerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { apiClient, getApiAuthToken, getApiBaseUrl } from '../../services/api/apiClient.ts';
import type {
  VcLanguage,
  VcWbBackgroundType,
  VcWhiteboardObject,
  VcWhiteboardPage,
} from './vcTypes.ts';
import {
  WB_LOGICAL_H,
  WB_LOGICAL_W,
  WB_TEMPLATES,
  buildGraphPlotPoints,
  computeAngleDegrees,
  computeDimensionLabel,
  getObjectBounds,
  hitTestObject,
  makeObjId,
  resizeObjectFromCorner,
  translateObject,
} from './whiteboardUtils.ts';

if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerSrc;
}

type ToolType =
  | 'select'
  | 'pan'
  | 'pen'
  | 'pencil'
  | 'highlighter'
  | 'marker'
  | 'calligraphy'
  | 'eraser'
  | 'line'
  | 'arrow'
  | 'dimension'
  | 'rect'
  | 'circle'
  | 'triangle'
  | 'polygon'
  | 'angle'
  | 'text'
  | 'formula'
  | 'table'
  | 'sticky'
  | 'graph_plot';

const BOARD_COLORS = [
  '#0f172a',
  '#1d4ed8',
  '#dc2626',
  '#059669',
  '#d97706',
  '#7c3aed',
  '#0891b2',
  '#be185d',
  '#facc15',
  '#ffffff',
];

const MATH_SYMBOLS = [
  '½', '⅓', '¼', '√', '∛', 'π', '∑', '∫', 'Δ', 'θ', 'α', 'β', 'γ', 'λ', 'Ω',
  '≤', '≥', '≠', '≈', '∞', '×', '÷', '±', '²', '³', 'ⁿ', '→', '⇒', '⇔',
  '∠', '⊥', '∥', '°', '∈', '∪', '∩', 'H₂O', 'CO₂', 'E=mc²', 'a²+b²=c²', 'f(x)=',
];

const BG_OPTIONS: Array<{ id: VcWbBackgroundType; en: string; fr: string }> = [
  { id: 'blank', en: 'White', fr: 'Blanc' },
  { id: 'black', en: 'Blackboard', fr: 'Tableau noir' },
  { id: 'grid', en: 'Square Grid', fr: 'Quadrillé' },
  { id: 'dotted', en: 'Dotted', fr: 'Pointillé' },
  { id: 'lined', en: 'Lined Paper', fr: 'Ligné' },
  { id: 'graph', en: 'Math Graph', fr: 'Papier millimétré' },
  { id: 'axis', en: 'XY Axes', fr: 'Axes XY' },
  { id: 'isometric', en: 'Isometric 30°', fr: 'Isométrique 30°' },
  { id: 'tracing', en: '4-Line Writing', fr: 'Écriture 4 lignes' },
  { id: 'blueprint', en: 'Blueprint', fr: 'Plan technique' },
];

interface QueuedOp {
  pageId: string;
  body: Record<string, any>;
}

interface InteractiveWhiteboardProps {
  sessionId: string;
  pages: VcWhiteboardPage[];
  activePageId: string;
  canDraw: boolean;
  isHost: boolean;
  boardMode?: 'teacher_only' | 'collaborative' | 'read_only';
  lang: VcLanguage;
  userId: string;
  onPagesChange: (pages: VcWhiteboardPage[]) => void;
  onActivePageChange: (pageId: string) => void;
  onBoardModeChange?: (mode: 'teacher_only' | 'collaborative' | 'read_only') => void;
  remoteCursor?: { userId: string; displayName: string; x: number; y: number; pageId: string } | null;
  remoteLiveStrokes?: Record<string, { displayName: string; pageId: string; object: VcWhiteboardObject }>;
  onSendCursor?: (x: number, y: number, pageId: string) => void;
  onSendStrokePreview?: (pageId: string, object: VcWhiteboardObject | null, done?: boolean) => void;
}

export const InteractiveWhiteboard: React.FC<InteractiveWhiteboardProps> = ({
  sessionId,
  pages,
  activePageId,
  canDraw,
  isHost,
  boardMode = 'teacher_only',
  lang,
  userId,
  onPagesChange,
  onActivePageChange,
  onBoardModeChange,
  remoteCursor,
  remoteLiveStrokes,
  onSendCursor,
  onSendStrokePreview,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgInputRef = useRef<HTMLInputElement | null>(null);
  const camInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  const [tool, setTool] = useState<ToolType>(canDraw ? 'pen' : 'pan');
  const [color, setColor] = useState('#0f172a');
  const [fillColor, setFillColor] = useState<string>('');
  const [lineWidth, setLineWidth] = useState(5);
  const [opacity, setOpacity] = useState(1);
  const [dashed, setDashed] = useState(false);

  const [zoom, setZoom] = useState(0.55);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ cx: number; cy: number; px: number; py: number } | null>(null);
  const spaceDownRef = useRef(false);

  const [isBoardFullscreen, setIsBoardFullscreen] = useState(false);
  const [toolbarExpanded, setToolbarExpanded] = useState(true);

  const [drawing, setDrawing] = useState(false);
  const [draftObj, setDraftObj] = useState<VcWhiteboardObject | null>(null);
  const [polyPoints, setPolyPoints] = useState<Array<{ x: number; y: number }>>([]);
  const [anglePoints, setAnglePoints] = useState<Array<{ x: number; y: number }>>([]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [clipboardObj, setClipboardObj] = useState<VcWhiteboardObject | null>(null);
  const dragSelRef = useRef<{
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    orig: VcWhiteboardObject;
  } | null>(null);

  const [undoStack, setUndoStack] = useState<Record<string, VcWhiteboardObject[][]>>({});
  const [redoStack, setRedoStack] = useState<Record<string, VcWhiteboardObject[][]>>({});

  // Popovers & Modals (zero window.alert / window.confirm)
  const [showFormulas, setShowFormulas] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [showGraphModal, setShowGraphModal] = useState(false);
  const [graphExpr, setGraphExpr] = useState('x^2 - 4');
  const [graphDomain, setGraphDomain] = useState(8);
  const [showTableModal, setShowTableModal] = useState(false);
  const [tableRows, setTableRows] = useState(3);
  const [tableCols, setTableCols] = useState(4);

  const [showSnapshots, setShowSnapshots] = useState(false);
  const [snapshots, setSnapshots] = useState<any[]>([]);
  const [snapSearch, setSnapSearch] = useState('');
  const [snapShowArchived, setSnapShowArchived] = useState(false);
  const [snapshotTitle, setSnapshotTitle] = useState('');
  const [renameSnap, setRenameSnap] = useState<{ id: string; title: string } | null>(null);

  const [renamePageModal, setRenamePageModal] = useState<{ id: string; title: string } | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [confirmDeletePageId, setConfirmDeletePageId] = useState<string | null>(null);
  const [textDraft, setTextDraft] = useState<{
    x: number;
    y: number;
    value: string;
    kind: 'text' | 'formula' | 'sticky';
  } | null>(null);

  // Virtual Geometry Instruments
  const [showRuler, setShowRuler] = useState(false);
  const [showProtractor, setShowProtractor] = useState(false);
  const [showCompass, setShowCompass] = useState(false);
  const [rulerPos, setRulerPos] = useState({ x: 80, y: 120, angle: 0 });
  const [protPos, setProtPos] = useState({ x: 260, y: 140 });
  const [compassPos, setCompassPos] = useState({ x: 420, y: 180, radius: 90 });

  // Sync / Save state & Offline Queue
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'queued' | 'error'>('saved');
  const pendingOpsRef = useRef<QueuedOp[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [importingPdf, setImportingPdf] = useState(false);

  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const lastCursorSentRef = useRef<number>(0);
  const lastPreviewSentRef = useRef<number>(0);

  const activePage = pages.find((p) => p.id === activePageId) || pages[0];
  const objects = activePage?.objects || [];
  const selectedObj = selectedId ? objects.find((o) => o.id === selectedId) || null : null;
  const pageIdx = activePage ? pages.findIndex((p) => p.id === activePage.id) : -1;

  const flashNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((cur) => (cur === msg ? null : cur)), 3400);
  }, []);

  const fitToScreen = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const availW = Math.max(300, vp.clientWidth - 28);
    const availH = Math.max(240, vp.clientHeight - 28);
    const z = Math.max(0.25, Math.min(1.5, Math.min(availW / WB_LOGICAL_W, availH / WB_LOGICAL_H)));
    setZoom(Math.round(z * 100) / 100);
    setPan({ x: 0, y: 0 });
  }, []);

  const fitToContent = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp || objects.length === 0) {
      fitToScreen();
      return;
    }
    let minX = WB_LOGICAL_W;
    let minY = WB_LOGICAL_H;
    let maxX = 0;
    let maxY = 0;
    for (const o of objects) {
      const b = getObjectBounds(o);
      minX = Math.min(minX, b.minX);
      minY = Math.min(minY, b.minY);
      maxX = Math.max(maxX, b.maxX);
      maxY = Math.max(maxY, b.maxY);
    }
    const cw = Math.max(200, maxX - minX + 120);
    const ch = Math.max(150, maxY - minY + 120);
    const z = Math.max(0.3, Math.min(2.2, Math.min(vp.clientWidth / cw, vp.clientHeight / ch)));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    setZoom(Math.round(z * 100) / 100);
    setPan({
      x: (WB_LOGICAL_W / 2 - cx) * z,
      y: (WB_LOGICAL_H / 2 - cy) * z,
    });
  }, [objects, fitToScreen]);

  useEffect(() => {
    const t = window.setTimeout(fitToScreen, 120);
    return () => window.clearTimeout(t);
  }, [isBoardFullscreen, fitToScreen]);

  // Flush queued offline whiteboard operations when browser reconnects
  const sendOp = useCallback(
    async (pageId: string, body: Record<string, any>) => {
      setSaveState('saving');
      try {
        await apiClient.post(`/vc/sessions/${sessionId}/whiteboard/pages/${pageId}/ops`, body);
        setSaveState(pendingOpsRef.current.length > 0 ? 'queued' : 'saved');
      } catch (err: any) {
        const msg = String(err?.message || '');
        if (msg.toLowerCase().includes('locked') || msg.toLowerCase().includes('read-only') || msg.toLowerCase().includes('only teachers')) {
          setSaveState('error');
          flashNotice(msg);
          return;
        }
        pendingOpsRef.current.push({ pageId, body });
        setSaveState('queued');
      }
    },
    [sessionId, flashNotice]
  );

  useEffect(() => {
    const flushQueue = async () => {
      if (pendingOpsRef.current.length === 0) return;
      const batch = [...pendingOpsRef.current];
      pendingOpsRef.current = [];
      for (const item of batch) {
        try {
          await apiClient.post(`/vc/sessions/${sessionId}/whiteboard/pages/${item.pageId}/ops`, item.body);
        } catch {
          pendingOpsRef.current.push(item);
        }
      }
      setSaveState(pendingOpsRef.current.length > 0 ? 'queued' : 'saved');
      if (pendingOpsRef.current.length === 0) {
        flashNotice(lang === 'fr' ? 'Modifications synchronisées.' : 'Offline board edits synced.');
      }
    };
    window.addEventListener('online', flushQueue);
    const iv = window.setInterval(flushQueue, 12_000);
    return () => {
      window.removeEventListener('online', flushQueue);
      window.clearInterval(iv);
    };
  }, [sessionId, lang, flashNotice]);

  const mutateObjectsLocal = useCallback(
    (pageId: string, nextObjects: VcWhiteboardObject[], pushUndo = true) => {
      if (pushUndo) {
        setUndoStack((s) => ({
          ...s,
          [pageId]: [...(s[pageId] || []).slice(-29), objects],
        }));
        setRedoStack((s) => ({ ...s, [pageId]: [] }));
      }
      onPagesChange(pages.map((p) => (p.id === pageId ? { ...p, objects: nextObjects } : p)));
    },
    [objects, pages, onPagesChange]
  );

  const commitObject = useCallback(
    (obj: VcWhiteboardObject) => {
      if (!activePage) return;
      mutateObjectsLocal(activePage.id, [...objects, obj]);
      sendOp(activePage.id, { op: 'create', object: obj });
    },
    [activePage, objects, mutateObjectsLocal, sendOp]
  );

  const deleteObject = useCallback(
    (objId: string) => {
      if (!activePage) return;
      const target = objects.find((o) => o.id === objId);
      if (target?.locked && !isHost) {
        flashNotice(lang === 'fr' ? 'Cet élément est verrouillé.' : 'This item is locked by the teacher.');
        return;
      }
      mutateObjectsLocal(
        activePage.id,
        objects.filter((o) => o.id !== objId)
      );
      if (selectedId === objId) setSelectedId(null);
      sendOp(activePage.id, { op: 'delete', objectId: objId });
    },
    [activePage, objects, isHost, lang, selectedId, mutateObjectsLocal, sendOp, flashNotice]
  );

  const handleUndo = useCallback(() => {
    if (!activePage || !canDraw) return;
    const stack = undoStack[activePage.id] || [];
    if (stack.length === 0) return;
    const prev = stack[stack.length - 1];
    setUndoStack((s) => ({ ...s, [activePage.id]: stack.slice(0, -1) }));
    setRedoStack((s) => ({ ...s, [activePage.id]: [...(s[activePage.id] || []), objects] }));
    onPagesChange(pages.map((p) => (p.id === activePage.id ? { ...p, objects: prev } : p)));
    sendOp(activePage.id, { op: 'replace', objects: prev });
  }, [activePage, canDraw, undoStack, objects, pages, onPagesChange, sendOp]);

  const handleRedo = useCallback(() => {
    if (!activePage || !canDraw) return;
    const rStack = redoStack[activePage.id] || [];
    if (rStack.length === 0) return;
    const next = rStack[rStack.length - 1];
    setRedoStack((s) => ({ ...s, [activePage.id]: rStack.slice(0, -1) }));
    setUndoStack((s) => ({ ...s, [activePage.id]: [...(s[activePage.id] || []), objects] }));
    onPagesChange(pages.map((p) => (p.id === activePage.id ? { ...p, objects: next } : p)));
    sendOp(activePage.id, { op: 'replace', objects: next });
  }, [activePage, canDraw, redoStack, objects, pages, onPagesChange, sendOp]);

  // Helper to convert image file -> upload or validated data URL -> place on board
  const importImageFile = useCallback(
    async (file: File, asBackground = false) => {
      if (!activePage || !canDraw) return;
      if (!file.type.startsWith('image/')) {
        flashNotice('Please choose a PNG, JPEG, or WebP image.');
        return;
      }
      if (file.size > 4 * 1024 * 1024) {
        flashNotice('Image exceeds 4 MB limit.');
        return;
      }
      const reader = new FileReader();
      reader.onload = async () => {
        const dataUrl = String(reader.result || '');
        if (!dataUrl) return;
        let finalUrl = dataUrl;
        if (isHost) {
          try {
            const resp = await apiClient.post(`/vc/sessions/${sessionId}/whiteboard/import-asset`, {
              mimeType: file.type,
              fileName: file.name,
              base64: dataUrl,
            });
            if (resp?.url) finalUrl = resp.url;
          } catch {
            // Keep safe inline dataUrl
          }
        }
        if (asBackground && isHost) {
          onPagesChange(
            pages.map((p) => (p.id === activePage.id ? { ...p, backgroundImageUrl: finalUrl } : p))
          );
          await sendOp(activePage.id, {
            op: 'background',
            backgroundType: activePage.backgroundType,
            backgroundColor: activePage.backgroundColor,
            gridColor: activePage.gridColor,
            backgroundImageUrl: finalUrl,
          });
          flashNotice(lang === 'fr' ? 'Image de fond ajoutée.' : 'Image placed as annotatable background.');
        } else {
          const obj: VcWhiteboardObject = {
            id: makeObjId('img'),
            type: 'image',
            color: '#0f172a',
            width: 2,
            x1: 300,
            y1: 200,
            x2: 1200,
            y2: 860,
            imageUrl: finalUrl,
            createdBy: userId,
          };
          commitObject(obj);
          setSelectedId(obj.id);
          setTool('select');
          flashNotice(lang === 'fr' ? 'Image insérée sur le tableau.' : 'Image added to board.');
        }
      };
      reader.readAsDataURL(file);
    },
    [activePage, canDraw, isHost, sessionId, pages, onPagesChange, sendOp, userId, commitObject, lang, flashNotice]
  );

  // Import multi-page PDF via pdfjs-dist so teachers annotate directly over lesson PDFs
  const handlePdfUpload = async (file: File) => {
    if (!isHost) {
      flashNotice('Only teachers can import PDFs.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      flashNotice('PDF exceeds 15 MB limit.');
      return;
    }
    setImportingPdf(true);
    try {
      const arrayBuf = await file.arrayBuffer();
      const pdfDoc = await pdfjsLib.getDocument({ data: arrayBuf }).promise;
      const total = Math.min(12, pdfDoc.numPages);
      const createdPages: VcWhiteboardPage[] = [];
      for (let i = 1; i <= total; i++) {
        const pdfPage = await pdfDoc.getPage(i);
        const vp = pdfPage.getViewport({ scale: 1.6 });
        const off = document.createElement('canvas');
        off.width = vp.width;
        off.height = vp.height;
        const offCtx = off.getContext('2d');
        if (!offCtx) continue;
        await pdfPage.render({ canvasContext: offCtx, viewport: vp, canvas: off } as any).promise;
        const pngData = off.toDataURL('image/jpeg', 0.84);
        const resp = await apiClient.post(`/vc/sessions/${sessionId}/whiteboard/pages`, {
          title: `${file.name.replace(/\.pdf$/i, '').slice(0, 32)} p.${i}`,
          backgroundType: 'blank',
          backgroundColor: '#ffffff',
          backgroundImageUrl: pngData,
        });
        if (resp?.page) createdPages.push(resp.page);
      }
      if (createdPages.length > 0) {
        onPagesChange([...pages, ...createdPages]);
        onActivePageChange(createdPages[0].id);
        flashNotice(
          lang === 'fr'
            ? `${createdPages.length} page(s) PDF importée(s) pour annotation.`
            : `Imported ${createdPages.length} PDF page(s) — ready to draw & annotate!`
        );
      }
    } catch (err: any) {
      flashNotice(err?.message || 'Could not render this PDF file.');
    } finally {
      setImportingPdf(false);
    }
  };

  // Clipboard paste (images & copied whiteboard object)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (!canDraw) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const f = items[i].getAsFile();
          if (f) {
            e.preventDefault();
            importImageFile(f, false);
          }
          return;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [canDraw, importImageFile]);

  // Keyboard shortcuts (ignored when typing inside inputs/textareas)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        spaceDownRef.current = true;
        return;
      }
      if (e.key === 'Escape' && isBoardFullscreen) {
        setIsBoardFullscreen(false);
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (mod && e.key.toLowerCase() === 'c' && selectedObj) {
        setClipboardObj(selectedObj);
        flashNotice('Copied');
      } else if (mod && e.key.toLowerCase() === 'x' && selectedObj && canDraw) {
        setClipboardObj(selectedObj);
        deleteObject(selectedObj.id);
      } else if (mod && e.key.toLowerCase() === 'v' && clipboardObj && canDraw) {
        e.preventDefault();
        const pasted = translateObject({ ...clipboardObj, id: makeObjId('obj'), locked: false }, 36, 36);
        commitObject(pasted);
        setSelectedId(pasted.id);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedObj && canDraw) {
        e.preventDefault();
        deleteObject(selectedObj.id);
      } else if (!mod) {
        const k = e.key.toLowerCase();
        if (k === 'v') setTool('select');
        else if (k === 'h') setTool('pan');
        else if (k === 'p' && canDraw) setTool('pen');
        else if (k === 'e' && canDraw) setTool('eraser');
        else if (k === 't' && canDraw) setTool('text');
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceDownRef.current = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    isBoardFullscreen,
    handleUndo,
    handleRedo,
    selectedObj,
    clipboardObj,
    canDraw,
    deleteObject,
    commitObject,
    flashNotice,
  ]);

  // High-DPI canvas rendering loop
  const renderObject = useCallback((ctx: CanvasRenderingContext2D, o: VcWhiteboardObject) => {
    const strokeCol = o.color || '#0f172a';
    const baseW = Math.max(1, Number(o.width) || 3);
    const alpha =
      typeof o.opacity === 'number'
        ? Math.max(0.15, Math.min(1, o.opacity))
        : o.type === 'highlighter'
        ? 0.34
        : 1;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = strokeCol;
    ctx.fillStyle = o.fillColor || strokeCol;
    ctx.lineCap = o.type === 'calligraphy' ? 'butt' : 'round';
    ctx.lineJoin = 'round';
    if (o.dashed) ctx.setLineDash([16, 10]);

    if (o.rotation) {
      const b = getObjectBounds(o);
      ctx.translate(b.cx, b.cy);
      ctx.rotate((o.rotation * Math.PI) / 180);
      ctx.translate(-b.cx, -b.cy);
    }

    if (
      ['pen', 'pencil', 'highlighter', 'marker', 'calligraphy', 'graph_plot'].includes(o.type) &&
      Array.isArray(o.points) &&
      o.points.length > 0
    ) {
      const widthMult =
        o.type === 'highlighter' ? 4.5 : o.type === 'marker' ? 2.2 : o.type === 'pencil' ? 0.65 : 1;
      if (o.type === 'pen' && o.points.some((p) => typeof p.p === 'number' && p.p !== 0.5)) {
        for (let i = 1; i < o.points.length; i++) {
          const a = o.points[i - 1];
          const b = o.points[i];
          const pressure = Math.max(0.25, Math.min(1.8, (b.p ?? 0.5) * 1.6));
          ctx.lineWidth = Math.max(1.2, baseW * pressure);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      } else if (o.type === 'calligraphy' && o.points.length > 1) {
        ctx.lineWidth = Math.max(2, baseW * 1.6);
        for (let i = 1; i < o.points.length; i++) {
          const a = o.points[i - 1];
          const b = o.points[i];
          ctx.beginPath();
          ctx.moveTo(a.x - 4, a.y + 4);
          ctx.lineTo(a.x + 4, a.y - 4);
          ctx.lineTo(b.x + 4, b.y - 4);
          ctx.lineTo(b.x - 4, b.y + 4);
          ctx.closePath();
          ctx.fillStyle = strokeCol;
          ctx.fill();
        }
      } else {
        ctx.lineWidth = Math.max(1.2, baseW * widthMult);
        if (o.type === 'pencil') ctx.globalAlpha = Math.min(alpha, 0.78);
        ctx.beginPath();
        ctx.moveTo(o.points[0].x, o.points[0].y);
        for (let i = 1; i < o.points.length; i++) {
          ctx.lineTo(o.points[i].x, o.points[i].y);
        }
        ctx.stroke();
      }
      if (o.type === 'graph_plot' && o.expr && o.points.length > 0) {
        ctx.globalAlpha = 1;
        ctx.fillStyle = strokeCol;
        ctx.font = 'bold 28px system-ui, sans-serif';
        ctx.fillText(`y = ${o.expr}`, o.points[Math.floor(o.points.length * 0.7)].x + 12, o.points[Math.floor(o.points.length * 0.7)].y - 12);
      }
    } else if (o.type === 'line') {
      ctx.lineWidth = baseW;
      ctx.beginPath();
      ctx.moveTo(o.x1 ?? 0, o.y1 ?? 0);
      ctx.lineTo(o.x2 ?? 0, o.y2 ?? 0);
      ctx.stroke();
    } else if (o.type === 'arrow') {
      const x1 = o.x1 ?? 0;
      const y1 = o.y1 ?? 0;
      const x2 = o.x2 ?? 0;
      const y2 = o.y2 ?? 0;
      ctx.lineWidth = baseW;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      const ang = Math.atan2(y2 - y1, x2 - x1);
      const head = Math.max(16, baseW * 4);
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - head * Math.cos(ang - 0.45), y2 - head * Math.sin(ang - 0.45));
      ctx.lineTo(x2 - head * Math.cos(ang + 0.45), y2 - head * Math.sin(ang + 0.45));
      ctx.closePath();
      ctx.fillStyle = strokeCol;
      ctx.fill();
    } else if (o.type === 'dimension') {
      const x1 = o.x1 ?? 0;
      const y1 = o.y1 ?? 0;
      const x2 = o.x2 ?? 0;
      const y2 = o.y2 ?? 0;
      const ang = Math.atan2(y2 - y1, x2 - x1);
      const nx = -Math.sin(ang) * 18;
      const ny = Math.cos(ang) * 18;
      ctx.lineWidth = Math.max(2, baseW * 0.7);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      // End extension ticks
      ctx.moveTo(x1 - nx, y1 - ny);
      ctx.lineTo(x1 + nx, y1 + ny);
      ctx.moveTo(x2 - nx, y2 - ny);
      ctx.lineTo(x2 + nx, y2 + ny);
      ctx.stroke();
      const lbl = o.dimLabel || computeDimensionLabel(x1, y1, x2, y2);
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      ctx.setLineDash([]);
      ctx.fillStyle = '#0f172a';
      ctx.globalAlpha = 0.85;
      ctx.fillRect(mx - 58, my - 36, 116, 30);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 20px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(lbl, mx, my - 15);
      ctx.textAlign = 'left';
    } else if (o.type === 'rect') {
      const rx = Math.min(o.x1 ?? 0, o.x2 ?? 0);
      const ry = Math.min(o.y1 ?? 0, o.y2 ?? 0);
      const rw = Math.abs((o.x2 ?? 0) - (o.x1 ?? 0));
      const rh = Math.abs((o.y2 ?? 0) - (o.y1 ?? 0));
      ctx.lineWidth = baseW;
      if (o.fillColor) {
        ctx.fillStyle = o.fillColor;
        ctx.fillRect(rx, ry, rw, rh);
      }
      ctx.strokeRect(rx, ry, rw, rh);
    } else if (o.type === 'circle') {
      const cx = ((o.x1 ?? 0) + (o.x2 ?? 0)) / 2;
      const cy = ((o.y1 ?? 0) + (o.y2 ?? 0)) / 2;
      const rx = Math.max(4, Math.abs((o.x2 ?? 0) - (o.x1 ?? 0)) / 2);
      const ry = Math.max(4, Math.abs((o.y2 ?? 0) - (o.y1 ?? 0)) / 2);
      ctx.lineWidth = baseW;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      if (o.fillColor) {
        ctx.fillStyle = o.fillColor;
        ctx.fill();
      }
      ctx.stroke();
    } else if (o.type === 'triangle') {
      const x1 = o.x1 ?? 0;
      const y1 = o.y1 ?? 0;
      const x2 = o.x2 ?? 0;
      const y2 = o.y2 ?? 0;
      ctx.lineWidth = baseW;
      ctx.beginPath();
      ctx.moveTo((x1 + x2) / 2, Math.min(y1, y2));
      ctx.lineTo(Math.max(x1, x2), Math.max(y1, y2));
      ctx.lineTo(Math.min(x1, x2), Math.max(y1, y2));
      ctx.closePath();
      if (o.fillColor) {
        ctx.fillStyle = o.fillColor;
        ctx.fill();
      }
      ctx.stroke();
    } else if (o.type === 'polygon' && Array.isArray(o.points) && o.points.length >= 2) {
      ctx.lineWidth = baseW;
      ctx.beginPath();
      ctx.moveTo(o.points[0].x, o.points[0].y);
      for (let i = 1; i < o.points.length; i++) ctx.lineTo(o.points[i].x, o.points[i].y);
      if (o.points.length >= 3) ctx.closePath();
      if (o.fillColor && o.points.length >= 3) {
        ctx.fillStyle = o.fillColor;
        ctx.fill();
      }
      ctx.stroke();
    } else if (o.type === 'angle' && Array.isArray(o.points) && o.points.length >= 3) {
      const [a, v, b] = o.points;
      ctx.lineWidth = baseW;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(v.x, v.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      const ang1 = Math.atan2(a.y - v.y, a.x - v.x);
      const ang2 = Math.atan2(b.y - v.y, b.x - v.x);
      ctx.beginPath();
      ctx.arc(v.x, v.y, 48, ang1, ang2, false);
      ctx.stroke();
      const deg = o.angleDeg ?? computeAngleDegrees(a, v, b);
      ctx.setLineDash([]);
      ctx.fillStyle = strokeCol;
      ctx.font = 'bold 28px monospace';
      ctx.fillText(`${deg}°`, v.x + 56, v.y - 12);
    } else if (o.type === 'table' && o.rows && o.cols) {
      const rx = Math.min(o.x1 ?? 0, o.x2 ?? 0);
      const ry = Math.min(o.y1 ?? 0, o.y2 ?? 0);
      const rw = Math.max(120, Math.abs((o.x2 ?? 0) - (o.x1 ?? 0)));
      const rh = Math.max(80, Math.abs((o.y2 ?? 0) - (o.y1 ?? 0)));
      const cw = rw / o.cols;
      const ch = rh / o.rows;
      ctx.lineWidth = Math.max(2, baseW * 0.7);
      if (o.fillColor) {
        ctx.fillStyle = o.fillColor;
        ctx.fillRect(rx, ry, rw, rh);
      }
      ctx.strokeRect(rx, ry, rw, rh);
      for (let r = 1; r < o.rows; r++) {
        ctx.beginPath();
        ctx.moveTo(rx, ry + r * ch);
        ctx.lineTo(rx + rw, ry + r * ch);
        ctx.stroke();
      }
      for (let c = 1; c < o.cols; c++) {
        ctx.beginPath();
        ctx.moveTo(rx + c * cw, ry);
        ctx.lineTo(rx + c * cw, ry + rh);
        ctx.stroke();
      }
    } else if (o.type === 'sticky') {
      const rx = Math.min(o.x1 ?? 0, o.x2 ?? 0);
      const ry = Math.min(o.y1 ?? 0, o.y2 ?? 0);
      const rw = Math.max(220, Math.abs((o.x2 ?? 0) - (o.x1 ?? 0)));
      const rh = Math.max(140, Math.abs((o.y2 ?? 0) - (o.y1 ?? 0)));
      ctx.shadowColor = 'rgba(15, 23, 42, 0.25)';
      ctx.shadowBlur = 14;
      ctx.fillStyle = o.fillColor || '#fef08a';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#ca8a04';
      ctx.lineWidth = 3;
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.fillStyle = '#1e293b';
      ctx.font = '600 28px system-ui, sans-serif';
      const words = String(o.text || '').split(/\s+/);
      let line = '';
      let ly = ry + 42;
      for (const w of words) {
        const test = line ? `${line} ${w}` : w;
        if (ctx.measureText(test).width > rw - 32 && line) {
          ctx.fillText(line, rx + 16, ly);
          line = w;
          ly += 34;
        } else {
          line = test;
        }
      }
      if (line) ctx.fillText(line, rx + 16, ly);
    } else if (o.type === 'text' || o.type === 'formula') {
      const fs = o.fontSize || (o.type === 'formula' ? 42 : 34);
      ctx.fillStyle = strokeCol;
      ctx.font = o.type === 'formula' ? `bold italic ${fs}px Georgia, serif` : `600 ${fs}px system-ui, sans-serif`;
      String(o.text || '')
        .split('\n')
        .forEach((ln, idx) => {
          ctx.fillText(ln, o.x1 ?? 40, (o.y1 ?? 60) + idx * (fs * 1.25));
        });
    } else if (o.type === 'image' && o.imageUrl) {
      let img = imageCacheRef.current.get(o.imageUrl);
      if (!img) {
        img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = o.imageUrl;
        imageCacheRef.current.set(o.imageUrl, img);
      }
      if (img.complete && img.naturalWidth > 0) {
        const rx = Math.min(o.x1 ?? 0, o.x2 ?? 0);
        const ry = Math.min(o.y1 ?? 0, o.y2 ?? 0);
        const rw = Math.max(40, Math.abs((o.x2 ?? 0) - (o.x1 ?? 0)));
        const rh = Math.max(40, Math.abs((o.y2 ?? 0) - (o.y1 ?? 0)));
        ctx.drawImage(img, rx, ry, rw, rh);
      }
    }
    ctx.restore();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== WB_LOGICAL_W * dpr || canvas.height !== WB_LOGICAL_H * dpr) {
      canvas.width = WB_LOGICAL_W * dpr;
      canvas.height = WB_LOGICAL_H * dpr;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const bg = activePage?.backgroundType || 'blank';
    const bgColor =
      activePage?.backgroundColor ||
      (bg === 'black' ? '#0f172a' : bg === 'blueprint' ? '#0f294a' : '#ffffff');
    const gridColor =
      activePage?.gridColor ||
      (bg === 'black' ? '#334155' : bg === 'blueprint' ? '#1e4b85' : '#cbd5e1');

    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, WB_LOGICAL_W, WB_LOGICAL_H);

    // Educational & technical backgrounds
    if (bg === 'grid' || bg === 'blueprint') {
      const step = 48;
      ctx.strokeStyle = gridColor;
      ctx.lineWidth = 1;
      for (let x = 0; x <= WB_LOGICAL_W; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, WB_LOGICAL_H);
        ctx.stroke();
      }
      for (let y = 0; y <= WB_LOGICAL_H; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(WB_LOGICAL_W, y);
        ctx.stroke();
      }
      if (bg === 'blueprint') {
        ctx.strokeStyle = '#38bdf844';
        ctx.lineWidth = 1.6;
        for (let x = 0; x <= WB_LOGICAL_W; x += step * 5) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, WB_LOGICAL_H);
          ctx.stroke();
        }
        for (let y = 0; y <= WB_LOGICAL_H; y += step * 5) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(WB_LOGICAL_W, y);
          ctx.stroke();
        }
      }
    } else if (bg === 'graph') {
      const minor = 24;
      const major = 120;
      ctx.strokeStyle = gridColor;
      ctx.lineWidth = 0.7;
      for (let x = 0; x <= WB_LOGICAL_W; x += minor) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, WB_LOGICAL_H);
        ctx.stroke();
      }
      for (let y = 0; y <= WB_LOGICAL_H; y += minor) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(WB_LOGICAL_W, y);
        ctx.stroke();
      }
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.6;
      for (let x = 0; x <= WB_LOGICAL_W; x += major) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, WB_LOGICAL_H);
        ctx.stroke();
      }
      for (let y = 0; y <= WB_LOGICAL_H; y += major) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(WB_LOGICAL_W, y);
        ctx.stroke();
      }
    } else if (bg === 'dotted') {
      ctx.fillStyle = gridColor;
      for (let x = 32; x < WB_LOGICAL_W; x += 48) {
        for (let y = 32; y < WB_LOGICAL_H; y += 48) {
          ctx.beginPath();
          ctx.arc(x, y, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (bg === 'lined') {
      ctx.strokeStyle = gridColor;
      ctx.lineWidth = 1.4;
      for (let y = 72; y < WB_LOGICAL_H; y += 56) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(WB_LOGICAL_W, y);
        ctx.stroke();
      }
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(140, 0);
      ctx.lineTo(140, WB_LOGICAL_H);
      ctx.stroke();
    } else if (bg === 'tracing') {
      // Primary/Nursery 4-line French/English handwriting guide
      for (let base = 180; base < WB_LOGICAL_H - 60; base += 180) {
        ctx.strokeStyle = '#93c5fd';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(60, base - 72);
        ctx.lineTo(WB_LOGICAL_W - 60, base - 72);
        ctx.stroke();

        ctx.setLineDash([12, 10]);
        ctx.strokeStyle = '#60a5fa';
        ctx.beginPath();
        ctx.moveTo(60, base - 36);
        ctx.lineTo(WB_LOGICAL_W - 60, base - 36);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(60, base);
        ctx.lineTo(WB_LOGICAL_W - 60, base);
        ctx.stroke();

        ctx.strokeStyle = '#93c5fd';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(60, base + 36);
        ctx.lineTo(WB_LOGICAL_W - 60, base + 36);
        ctx.stroke();
      }
    } else if (bg === 'isometric') {
      const step = 68;
      ctx.strokeStyle = gridColor;
      ctx.lineWidth = 1.1;
      for (let x = -WB_LOGICAL_H; x < WB_LOGICAL_W + WB_LOGICAL_H; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + WB_LOGICAL_H * 1.732, WB_LOGICAL_H);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x - WB_LOGICAL_H * 1.732, WB_LOGICAL_H);
        ctx.stroke();
      }
      for (let x = 0; x <= WB_LOGICAL_W; x += step / 2) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, WB_LOGICAL_H);
        ctx.stroke();
      }
    } else if (bg === 'axis') {
      ctx.strokeStyle = gridColor;
      ctx.lineWidth = 1;
      for (let x = 0; x <= WB_LOGICAL_W; x += 60) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, WB_LOGICAL_H);
        ctx.stroke();
      }
      for (let y = 0; y <= WB_LOGICAL_H; y += 60) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(WB_LOGICAL_W, y);
        ctx.stroke();
      }
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(60, WB_LOGICAL_H / 2);
      ctx.lineTo(WB_LOGICAL_W - 60, WB_LOGICAL_H / 2);
      ctx.moveTo(WB_LOGICAL_W / 2, 60);
      ctx.lineTo(WB_LOGICAL_W / 2, WB_LOGICAL_H - 60);
      ctx.stroke();
    }

    // Uploaded PDF page or diagram background image
    if (activePage?.backgroundImageUrl) {
      let bgImg = imageCacheRef.current.get(activePage.backgroundImageUrl);
      if (!bgImg) {
        bgImg = new Image();
        bgImg.crossOrigin = 'anonymous';
        bgImg.onload = () => {
          // Force repaint once image finishes loading
          setZoom((z) => z);
        };
        bgImg.src = activePage.backgroundImageUrl;
        imageCacheRef.current.set(activePage.backgroundImageUrl, bgImg);
      }
      if (bgImg.complete && bgImg.naturalWidth > 0) {
        const scale = Math.min(WB_LOGICAL_W / bgImg.naturalWidth, WB_LOGICAL_H / bgImg.naturalHeight);
        const dw = bgImg.naturalWidth * scale;
        const dh = bgImg.naturalHeight * scale;
        ctx.drawImage(bgImg, (WB_LOGICAL_W - dw) / 2, (WB_LOGICAL_H - dh) / 2, dw, dh);
      }
    }

    for (const o of objects) renderObject(ctx, o);
    if (remoteLiveStrokes && activePage) {
      Object.values(remoteLiveStrokes).forEach((entry) => {
        if (entry.pageId === activePage.id && entry.object) {
          renderObject(ctx, entry.object);
        }
      });
    }
    if (draftObj) renderObject(ctx, draftObj);

    // Multi-click polygon / angle preview
    if (polyPoints.length > 0) {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 4;
      ctx.setLineDash([10, 6]);
      ctx.beginPath();
      ctx.moveTo(polyPoints[0].x, polyPoints[0].y);
      for (let i = 1; i < polyPoints.length; i++) ctx.lineTo(polyPoints[i].x, polyPoints[i].y);
      ctx.stroke();
      for (const p of polyPoints) {
        ctx.fillStyle = '#2563eb';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    if (anglePoints.length > 0) {
      ctx.save();
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(anglePoints[0].x, anglePoints[0].y);
      for (let i = 1; i < anglePoints.length; i++) ctx.lineTo(anglePoints[i].x, anglePoints[i].y);
      ctx.stroke();
      for (const p of anglePoints) {
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Selection bounding box & resize handle
    if (selectedId && tool === 'select') {
      const sel = objects.find((o) => o.id === selectedId);
      if (sel) {
        const b = getObjectBounds(sel);
        ctx.save();
        ctx.strokeStyle = sel.locked ? '#d97706' : '#2563eb';
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 6]);
        ctx.strokeRect(b.minX, b.minY, b.width, b.height);
        ctx.setLineDash([]);
        if (!sel.locked || isHost) {
          ctx.fillStyle = '#2563eb';
          ctx.fillRect(b.maxX - 12, b.maxY - 12, 24, 24);
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.strokeRect(b.maxX - 12, b.maxY - 12, 24, 24);
        }
        ctx.restore();
      }
    }

    ctx.restore();
  }, [activePage, objects, draftObj, remoteLiveStrokes, polyPoints, anglePoints, selectedId, tool, color, isHost, renderObject]);

  const getLogicalCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(WB_LOGICAL_W, ((e.clientX - rect.left) / rect.width) * WB_LOGICAL_W)),
      y: Math.max(0, Math.min(WB_LOGICAL_H, ((e.clientY - rect.top) / rect.height) * WB_LOGICAL_H)),
      p: e.pressure && e.pressure > 0 ? e.pressure : 0.5,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (tool === 'pan' || spaceDownRef.current || e.button === 1) {
      setIsPanning(true);
      panStartRef.current = { cx: e.clientX, cy: e.clientY, px: pan.x, py: pan.y };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    if (!canDraw || !activePage) {
      flashNotice(lang === 'fr' ? 'Demandez la permission au professeur pour écrire.' : 'Drawing is locked by the teacher.');
      return;
    }
    const { x, y, p } = getLogicalCoords(e);

    if (tool === 'select') {
      if (selectedObj) {
        const b = getObjectBounds(selectedObj);
        if (Math.abs(x - b.maxX) <= 28 && Math.abs(y - b.maxY) <= 28 && (!selectedObj.locked || isHost)) {
          dragSelRef.current = { mode: 'resize', startX: x, startY: y, orig: selectedObj };
          e.currentTarget.setPointerCapture(e.pointerId);
          return;
        }
      }
      const hit = [...objects].reverse().find((o) => hitTestObject(o, x, y));
      if (hit) {
        setSelectedId(hit.id);
        if (!hit.locked || isHost) {
          dragSelRef.current = { mode: 'move', startX: x, startY: y, orig: hit };
          e.currentTarget.setPointerCapture(e.pointerId);
        }
      } else {
        setSelectedId(null);
      }
      return;
    }

    if (tool === 'eraser') {
      const hit = [...objects].reverse().find((o) => hitTestObject(o, x, y, 22));
      if (hit) deleteObject(hit.id);
      setDrawing(true);
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (tool === 'text' || tool === 'formula' || tool === 'sticky') {
      setTextDraft({ x, y, value: '', kind: tool });
      return;
    }

    if (tool === 'polygon') {
      setPolyPoints((pts) => [...pts, { x, y }]);
      return;
    }

    if (tool === 'angle') {
      const next = [...anglePoints, { x, y }];
      if (next.length === 3) {
        const deg = computeAngleDegrees(next[0], next[1], next[2]);
        commitObject({
          id: makeObjId('ang'),
          type: 'angle',
          color,
          width: lineWidth,
          points: next,
          angleDeg: deg,
          createdBy: userId,
        });
        setAnglePoints([]);
      } else {
        setAnglePoints(next);
      }
      return;
    }

    if (tool === 'graph_plot') {
      setShowGraphModal(true);
      return;
    }
    if (tool === 'table') {
      setShowTableModal(true);
      return;
    }

    setDrawing(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    const id = makeObjId('obj');

    if (['pen', 'pencil', 'highlighter', 'marker', 'calligraphy'].includes(tool)) {
      setDraftObj({
        id,
        type: tool as any,
        color,
        opacity: tool === 'highlighter' ? 0.35 : opacity,
        width: lineWidth,
        points: [{ x, y, p }],
        createdBy: userId,
      });
    } else {
      setDraftObj({
        id,
        type: tool as any,
        color,
        fillColor: fillColor || undefined,
        opacity,
        dashed,
        width: lineWidth,
        x1: x,
        y1: y,
        x2: x,
        y2: y,
        createdBy: userId,
      });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isPanning && panStartRef.current) {
      setPan({
        x: panStartRef.current.px + (e.clientX - panStartRef.current.cx),
        y: panStartRef.current.py + (e.clientY - panStartRef.current.cy),
      });
      return;
    }
    const { x, y, p } = getLogicalCoords(e);
    if (activePage && canDraw && onSendCursor && Date.now() - lastCursorSentRef.current > 90) {
      lastCursorSentRef.current = Date.now();
      onSendCursor(x, y, activePage.id);
    }

    if (dragSelRef.current && activePage) {
      const ds = dragSelRef.current;
      const dx = x - ds.startX;
      const dy = y - ds.startY;
      const updated =
        ds.mode === 'move'
          ? translateObject(ds.orig, dx, dy)
          : resizeObjectFromCorner(ds.orig, ds.orig, dx, dy);
      onPagesChange(
        pages.map((pg) =>
          pg.id === activePage.id
            ? { ...pg, objects: pg.objects.map((o) => (o.id === updated.id ? updated : o)) }
            : pg
        )
      );
      return;
    }

    if (!drawing || !canDraw) return;

    if (tool === 'eraser') {
      const hit = [...objects].reverse().find((o) => hitTestObject(o, x, y, 22));
      if (hit) deleteObject(hit.id);
      return;
    }

    if (!draftObj) return;
    const now = Date.now();
    if (['pen', 'pencil', 'highlighter', 'marker', 'calligraphy'].includes(draftObj.type)) {
      const next: VcWhiteboardObject = {
        ...draftObj,
        points: [...(draftObj.points || []), { x, y, p }],
      };
      setDraftObj(next);
      if (activePage && onSendStrokePreview && now - lastPreviewSentRef.current >= 55) {
        lastPreviewSentRef.current = now;
        onSendStrokePreview(activePage.id, next, false);
      }
    } else {
      const next: VcWhiteboardObject = { ...draftObj, x2: x, y2: y };
      if (next.type === 'dimension' && next.x1 !== undefined && next.y1 !== undefined) {
        next.dimLabel = computeDimensionLabel(next.x1, next.y1, x, y);
      }
      setDraftObj(next);
      if (activePage && onSendStrokePreview && now - lastPreviewSentRef.current >= 55) {
        lastPreviewSentRef.current = now;
        onSendStrokePreview(activePage.id, next, false);
      }
    }
  };

  const handlePointerUp = () => {
    if (isPanning) {
      setIsPanning(false);
      panStartRef.current = null;
      return;
    }
    if (dragSelRef.current && activePage) {
      const targetId = dragSelRef.current.orig.id;
      const latest = activePage.objects.find((o) => o.id === targetId);
      dragSelRef.current = null;
      if (latest) sendOp(activePage.id, { op: 'update', object: latest });
      return;
    }
    if (!drawing) return;
    setDrawing(false);
    if (draftObj) {
      if (activePage && onSendStrokePreview) {
        onSendStrokePreview(activePage.id, null, true);
      }
      commitObject(draftObj);
      setDraftObj(null);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.1 : -0.1;
      setZoom((z) => Math.max(0.25, Math.min(3.0, Math.round((z + delta) * 100) / 100)));
    }
  };

  const handleFinishPolygon = () => {
    if (polyPoints.length < 3) {
      setPolyPoints([]);
      return;
    }
    commitObject({
      id: makeObjId('poly'),
      type: 'polygon',
      color,
      fillColor: fillColor || undefined,
      opacity,
      dashed,
      width: lineWidth,
      points: polyPoints,
      createdBy: userId,
    });
    setPolyPoints([]);
  };

  const handleCommitText = () => {
    if (!textDraft || !textDraft.value.trim()) {
      setTextDraft(null);
      return;
    }
    if (textDraft.kind === 'sticky') {
      commitObject({
        id: makeObjId('stk'),
        type: 'sticky',
        color: '#1e293b',
        fillColor: '#fef08a',
        width: 3,
        x1: textDraft.x,
        y1: textDraft.y,
        x2: textDraft.x + 340,
        y2: textDraft.y + 200,
        text: textDraft.value.trim(),
        createdBy: userId,
      });
    } else {
      commitObject({
        id: makeObjId('txt'),
        type: textDraft.kind,
        color,
        width: 2,
        x1: textDraft.x,
        y1: textDraft.y,
        text: textDraft.value.trim(),
        fontSize: textDraft.kind === 'formula' ? 44 : 36,
        createdBy: userId,
      });
    }
    setTextDraft(null);
  };

  const handleInsertGraph = () => {
    const pts = buildGraphPlotPoints(graphExpr, WB_LOGICAL_W / 2, WB_LOGICAL_H / 2, 1100, graphDomain, 240);
    if (pts.length < 2) {
      flashNotice('Invalid formula. Try: x^2 - 4, sin(x)*3, 2x + 1, or sqrt(x).');
      return;
    }
    commitObject({
      id: makeObjId('grp'),
      type: 'graph_plot',
      color,
      width: Math.max(4, lineWidth),
      expr: graphExpr,
      points: pts,
      createdBy: userId,
    });
    setShowGraphModal(false);
    flashNotice(`Plotted y = ${graphExpr}`);
  };

  const handleInsertTable = () => {
    commitObject({
      id: makeObjId('tbl'),
      type: 'table',
      color,
      fillColor: fillColor || undefined,
      width: 4,
      rows: Math.max(2, Math.min(10, tableRows)),
      cols: Math.max(2, Math.min(10, tableCols)),
      x1: 500,
      y1: 360,
      x2: 1900,
      y2: 1080,
      createdBy: userId,
    });
    setShowTableModal(false);
  };

  const handleApplyTemplate = async (tplId: string) => {
    const tpl = WB_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl || !activePage || !isHost) return;
    if (tpl.recommendedBg) {
      const bgColor = tpl.recommendedBg === 'blueprint' ? '#0f294a' : '#ffffff';
      const gColor = tpl.recommendedBg === 'blueprint' ? '#1e4b85' : '#cbd5e1';
      await apiClient.patch(`/vc/sessions/${sessionId}/whiteboard/pages/${activePage.id}`, {
        backgroundType: tpl.recommendedBg,
        backgroundColor: bgColor,
        gridColor: gColor,
      }).catch(() => {});
    }
    const newObjs = tpl.build(userId);
    const merged = [...objects, ...newObjs];
    onPagesChange(
      pages.map((p) =>
        p.id === activePage.id
          ? {
              ...p,
              backgroundType: tpl.recommendedBg || p.backgroundType,
              backgroundColor: tpl.recommendedBg === 'blueprint' ? '#0f294a' : tpl.recommendedBg ? '#ffffff' : p.backgroundColor,
              objects: merged,
            }
          : p
      )
    );
    sendOp(activePage.id, { op: 'replace', objects: merged });
    setShowTemplates(false);
    flashNotice(lang === 'fr' ? 'Modèle inséré.' : `Template "${tpl.labelEn}" added.`);
  };

  const handleBgChange = async (bg: VcWbBackgroundType) => {
    if (!activePage || !isHost) return;
    const bgColor = bg === 'black' ? '#0f172a' : bg === 'blueprint' ? '#0f294a' : '#ffffff';
    const gridColor = bg === 'black' ? '#334155' : bg === 'blueprint' ? '#1e4b85' : '#cbd5e1';
    if (bg === 'black' || bg === 'blueprint') {
      if (color === '#0f172a') setColor('#ffffff');
    } else if (color === '#ffffff') {
      setColor('#0f172a');
    }
    onPagesChange(
      pages.map((p) =>
        p.id === activePage.id ? { ...p, backgroundType: bg, backgroundColor: bgColor, gridColor } : p
      )
    );
    await sendOp(activePage.id, { op: 'background', backgroundType: bg, backgroundColor: bgColor, gridColor });
  };

  const handleToggleDarkBoard = () => {
    if (!activePage || !isHost) return;
    const isDark = activePage.backgroundType === 'black' || activePage.backgroundColor === '#0f172a';
    handleBgChange(isDark ? 'blank' : 'black');
  };

  // Multi-page management
  const handleAddPage = async () => {
    if (!isHost) return;
    try {
      const resp = await apiClient.post(`/vc/sessions/${sessionId}/whiteboard/pages`, {
        title: `Page ${pages.length + 1}`,
        backgroundType: activePage?.backgroundType || 'blank',
      });
      if (resp?.page) {
        onPagesChange([...pages, resp.page]);
        onActivePageChange(resp.page.id);
      }
    } catch (err: any) {
      flashNotice(err?.message || 'Unable to add page.');
    }
  };

  const handleDuplicatePage = async () => {
    if (!isHost || !activePage) return;
    try {
      const resp = await apiClient.post(`/vc/sessions/${sessionId}/whiteboard/pages/${activePage.id}/duplicate`, {});
      if (resp?.page) {
        onPagesChange([...pages, resp.page]);
        onActivePageChange(resp.page.id);
      }
    } catch (err: any) {
      flashNotice(err?.message || 'Unable to duplicate page.');
    }
  };

  const handleRenamePageConfirm = async () => {
    if (!renamePageModal || !renamePageModal.title.trim()) return;
    try {
      const resp = await apiClient.patch(`/vc/sessions/${sessionId}/whiteboard/pages/${renamePageModal.id}`, {
        title: renamePageModal.title.trim(),
      });
      if (resp?.page) {
        onPagesChange(pages.map((p) => (p.id === resp.page.id ? resp.page : p)));
      }
      setRenamePageModal(null);
    } catch (err: any) {
      flashNotice(err?.message || 'Unable to rename page.');
    }
  };

  const handleMovePage = async (dir: -1 | 1) => {
    if (!isHost || pageIdx < 0) return;
    const swapIdx = pageIdx + dir;
    if (swapIdx < 0 || swapIdx >= pages.length) return;
    const copy = [...pages];
    [copy[pageIdx], copy[swapIdx]] = [copy[swapIdx], copy[pageIdx]];
    onPagesChange(copy);
    await apiClient.post(`/vc/sessions/${sessionId}/whiteboard/pages/reorder`, {
      orderedIds: copy.map((p) => p.id),
    }).catch(() => {});
  };

  const handleDeletePageConfirm = async () => {
    if (!confirmDeletePageId) return;
    try {
      const resp = await apiClient.delete(`/vc/sessions/${sessionId}/whiteboard/pages/${confirmDeletePageId}`);
      if (resp?.pages) {
        onPagesChange(resp.pages);
        onActivePageChange(resp.activeBoardPageId || resp.pages[0]?.id || '');
      }
      setConfirmDeletePageId(null);
    } catch (err: any) {
      flashNotice(err?.message || 'Cannot delete last remaining page.');
      setConfirmDeletePageId(null);
    }
  };

  const handleClearPageConfirm = () => {
    if (!activePage || !isHost) return;
    mutateObjectsLocal(activePage.id, []);
    sendOp(activePage.id, { op: 'clear' });
    setSelectedId(null);
    setConfirmClearOpen(false);
  };

  // Manual save & snapshots
  const handleManualSave = async () => {
    if (!activePage) return;
    await sendOp(activePage.id, { op: 'replace', objects });
    flashNotice(lang === 'fr' ? 'Tableau enregistré.' : 'Whiteboard saved to database.');
  };

  const loadSnapshots = useCallback(async () => {
    try {
      const resp = await apiClient.get(
        `/vc/whiteboard/snapshots?includeArchived=${snapShowArchived ? '1' : '0'}&search=${encodeURIComponent(snapSearch)}`
      );
      setSnapshots(resp?.snapshots || []);
    } catch {
      setSnapshots([]);
    }
  }, [snapShowArchived, snapSearch]);

  useEffect(() => {
    if (showSnapshots) loadSnapshots();
  }, [showSnapshots, loadSnapshots]);

  const handleSaveSnapshot = async () => {
    if (!isHost) return;
    try {
      await apiClient.post(`/vc/sessions/${sessionId}/whiteboard/snapshots`, {
        title: snapshotTitle.trim() || undefined,
      });
      setSnapshotTitle('');
      await loadSnapshots();
      flashNotice(lang === 'fr' ? 'Version enregistrée !' : 'Snapshot saved to library!');
    } catch (err: any) {
      flashNotice(err?.message || 'Could not save snapshot.');
    }
  };

  const handleRestoreSnapshot = async (snapId: string) => {
    if (!isHost) return;
    try {
      const resp = await apiClient.post(`/vc/sessions/${sessionId}/whiteboard/snapshots/${snapId}/restore`, {});
      if (resp?.pages) {
        onPagesChange(resp.pages);
        onActivePageChange(resp.activeBoardPageId || resp.pages[0]?.id || '');
        setShowSnapshots(false);
        flashNotice(lang === 'fr' ? 'Tableau restauré.' : 'Snapshot restored to active lesson!');
      }
    } catch (err: any) {
      flashNotice(err?.message || 'Could not restore snapshot.');
    }
  };

  // High-res PNG & Authenticated PDF export
  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `${(activePage?.title || 'whiteboard').replace(/[^a-z0-9_-]/gi, '_')}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const handleExportPdf = async () => {
    try {
      const token = getApiAuthToken();
      const resp = await fetch(`${getApiBaseUrl()}/vc/sessions/${sessionId}/whiteboard/export-pdf`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!resp.ok) throw new Error('PDF export failed');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `whiteboard_${sessionId.slice(0, 10)}.pdf`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (err: any) {
      flashNotice(err?.message || 'Unable to export PDF.');
    }
  };

  // Selected object quick transforms
  const updateSelected = (mutator: (o: VcWhiteboardObject) => VcWhiteboardObject) => {
    if (!selectedObj || !activePage) return;
    const next = mutator(selectedObj);
    mutateObjectsLocal(
      activePage.id,
      objects.map((o) => (o.id === next.id ? next : o))
    );
    sendOp(activePage.id, { op: 'update', object: next });
  };

  const containerCls = isBoardFullscreen
    ? 'fixed inset-0 z-[90] flex flex-col bg-slate-100 text-slate-900'
    : 'flex flex-col h-full min-h-[540px] bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm text-slate-900';

  return (
    <div
      className={containerCls}
      onDragOver={(e) => {
        if (canDraw) e.preventDefault();
      }}
      onDrop={(e) => {
        e.preventDefault();
        if (!canDraw) return;
        const f = e.dataTransfer.files?.[0];
        if (!f) return;
        if (f.type === 'application/pdf') handlePdfUpload(f);
        else if (f.type.startsWith('image/')) importImageFile(f, false);
      }}
    >
      {/* Hidden file inputs */}
      <input
        ref={imgInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) importImageFile(f, false);
          e.target.value = '';
        }}
      />
      <input
        ref={camInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) importImageFile(f, false);
          e.target.value = '';
        }}
      />
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handlePdfUpload(f);
          e.target.value = '';
        }}
      />

      {/* Top Action Bar */}
      <div className="bg-slate-900 text-white px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setToolbarExpanded((v) => !v)}
            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold cursor-pointer"
            title="Show/Hide drawing toolbar"
          >
            <LayoutGrid className="w-3.5 h-3.5 inline mr-1" />
            {toolbarExpanded ? 'Hide Tools' : 'Tools'}
          </button>

          {isHost && onBoardModeChange && (
            <select
              value={boardMode}
              onChange={(e) => onBoardModeChange(e.target.value as any)}
              className="bg-slate-800 border border-slate-700 rounded px-2 py-1 text-[11px] font-semibold text-white"
              title="Whiteboard Editing Permission Mode"
            >
              <option value="teacher_only">🔒 Teacher Only</option>
              <option value="collaborative">👥 Collaborative</option>
              <option value="read_only">👁 Read Only</option>
            </select>
          )}

          {isHost && activePage && (
            <select
              value={activePage.backgroundType}
              onChange={(e) => handleBgChange(e.target.value as VcWbBackgroundType)}
              className="bg-slate-800 border border-slate-700 rounded px-2 py-1 text-[11px] text-white"
              title="Board background"
            >
              {BG_OPTIONS.map((b) => (
                <option key={b.id} value={b.id}>
                  {lang === 'fr' ? b.fr : b.en}
                </option>
              ))}
            </select>
          )}

          {isHost && (
            <button
              type="button"
              onClick={handleToggleDarkBoard}
              className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 cursor-pointer"
              title="Toggle Light / Blackboard Theme"
            >
              {activePage?.backgroundType === 'black' ? (
                <Sun className="w-3.5 h-3.5 text-amber-300" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-slate-300" />
              )}
            </button>
          )}

          {/* Save status indicator */}
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded ${
              saveState === 'saved'
                ? 'bg-emerald-900/70 text-emerald-300'
                : saveState === 'saving'
                ? 'bg-blue-900/70 text-blue-200'
                : saveState === 'queued'
                ? 'bg-amber-900/70 text-amber-200'
                : 'bg-rose-900/70 text-rose-200'
            }`}
          >
            {saveState === 'saved'
              ? '✓ Saved'
              : saveState === 'saving'
              ? 'Saving...'
              : saveState === 'queued'
              ? `Queued (${pendingOpsRef.current.length})`
              : 'Sync Error'}
          </span>
        </div>

        {/* Right Zoom / Import / Export / Fullscreen Controls */}
        <div className="flex items-center gap-1 flex-wrap">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.25, Math.round((z - 0.15) * 100) / 100))}
            className="p-1 rounded hover:bg-slate-800 cursor-pointer"
            title="Zoom Out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] font-mono w-11 text-center">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3.0, Math.round((z + 0.15) * 100) / 100))}
            className="p-1 rounded hover:bg-slate-800 cursor-pointer"
            title="Zoom In"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={fitToScreen}
            className="px-1.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-semibold cursor-pointer"
            title="Fit Entire Board"
          >
            Fit
          </button>
          <button
            type="button"
            onClick={fitToContent}
            className="px-1.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-semibold cursor-pointer"
            title="Fit Drawn Content"
          >
            Focus
          </button>

          {canDraw && (
            <button
              type="button"
              onClick={handleManualSave}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-blue-600 hover:bg-blue-700 text-[11px] font-semibold cursor-pointer"
              title="Save board now"
            >
              <Save className="w-3.5 h-3.5" /> Save
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowSnapshots(true)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold cursor-pointer"
            title="Saved Boards & Version History"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Library</span>
          </button>
          <button
            type="button"
            onClick={handleExportPng}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 cursor-pointer"
            title="Download Current Page (PNG)"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-[11px] font-semibold cursor-pointer"
            title="Export All Pages as PDF"
          >
            <FileDown className="w-3.5 h-3.5" /> PDF
          </button>
          <button
            type="button"
            onClick={() => setIsBoardFullscreen((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-indigo-600 hover:bg-indigo-700 text-[11px] font-bold cursor-pointer"
            title="True Fullscreen Whiteboard (Esc to exit)"
          >
            {isBoardFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{isBoardFullscreen ? 'Exit Full' : 'Fullscreen'}</span>
          </button>
        </div>
      </div>

      {/* Collapsible Full Tool Ribbon */}
      {toolbarExpanded && (
        <div className="bg-slate-50 border-b border-slate-200 px-2.5 py-1.5 flex flex-wrap items-center gap-1.5 shrink-0">
          {/* Primary Drawing Tools */}
          {([
            ['select', MousePointer2, 'Select / Move (V)'],
            ['pan', Hand, 'Pan Canvas (H)'],
            ['pen', PenTool, 'Pressure Pen (P)'],
            ['pencil', Pencil, 'Fine Pencil'],
            ['highlighter', Highlighter, 'Highlighter'],
            ['marker', Maximize, 'Bold Marker'],
            ['calligraphy', Edit3, 'Calligraphy Pen'],
            ['eraser', Eraser, 'Eraser (E)'],
            ['line', Minus, 'Straight Line'],
            ['arrow', ArrowRight, 'Arrow'],
            ['dimension', Ruler, 'Dimension Line (Auto cm/m)'],
            ['rect', Square, 'Rectangle'],
            ['circle', Circle, 'Circle / Ellipse'],
            ['triangle', Triangle, 'Triangle'],
            ['polygon', Layers, 'Multi-Point Polygon'],
            ['angle', Compass, '3-Point Angle (°)'],
            ['text', Type, 'Text Box (T)'],
            ['formula', Sigma, 'Formula / Symbol'],
            ['table', Table2, 'Insert Table'],
            ['sticky', StickyNote, 'Sticky Note'],
            ['graph_plot', TrendingUp, 'Plot y = f(x)'],
          ] as Array<[ToolType, any, string]>).map(([id, Icon, title]) => {
            const disabled = !canDraw && id !== 'pan' && id !== 'select';
            return (
              <button
                key={id}
                type="button"
                disabled={disabled}
                onClick={() => {
                  setTool(id);
                  if (id === 'graph_plot') setShowGraphModal(true);
                  if (id === 'table') setShowTableModal(true);
                }}
                title={title}
                className={`p-1.5 rounded-lg border transition cursor-pointer ${
                  tool === id
                    ? 'bg-blue-700 text-white border-blue-800 shadow-xs'
                    : disabled
                    ? 'opacity-35 cursor-not-allowed bg-white border-slate-200 text-slate-400'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-blue-50'
                }`}
              >
                <Icon className="w-4 h-4" />
              </button>
            );
          })}

          <div className="h-5 w-px bg-slate-300 mx-0.5" />

          {/* Colors */}
          <div className="flex items-center gap-1">
            {BOARD_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                title={`Color ${c}`}
                className={`w-5 h-5 rounded-full border cursor-pointer ${
                  color === c ? 'ring-2 ring-blue-600 scale-110' : 'border-slate-300'
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="w-6 h-6 rounded border border-slate-300 cursor-pointer"
              title="Custom Stroke Color"
            />
          </div>

          {/* Stroke Width / Opacity / Fill / Dashed */}
          <div className="flex items-center gap-1.5 text-[11px] bg-white border border-slate-200 rounded-lg px-2 py-0.5">
            <label className="text-slate-500">W</label>
            <input
              type="range"
              min={1}
              max={24}
              value={lineWidth}
              onChange={(e) => setLineWidth(Number(e.target.value))}
              className="w-16 accent-blue-700"
            />
            <span className="font-mono w-5">{lineWidth}</span>
            <label className="text-slate-500 ml-1">α</label>
            <input
              type="range"
              min={0.2}
              max={1}
              step={0.1}
              value={opacity}
              onChange={(e) => setOpacity(Number(e.target.value))}
              className="w-12 accent-blue-700"
            />
            <button
              type="button"
              onClick={() => setDashed((d) => !d)}
              className={`px-1.5 py-0.5 rounded font-mono text-[10px] border cursor-pointer ${
                dashed ? 'bg-slate-800 text-white border-slate-800' : 'bg-slate-50 text-slate-600 border-slate-200'
              }`}
              title="Dashed Line"
            >
              --
            </button>
            <button
              type="button"
              onClick={() => setFillColor((f) => (f ? '' : '#dbeafe'))}
              className={`px-1.5 py-0.5 rounded text-[10px] border cursor-pointer ${
                fillColor ? 'bg-blue-100 text-blue-800 border-blue-400 font-bold' : 'bg-slate-50 text-slate-600 border-slate-200'
              }`}
              title="Toggle Shape Fill"
            >
              Fill
            </button>
          </div>

          <div className="h-5 w-px bg-slate-300 mx-0.5" />

          {/* Math Symbols, Templates, Document Import & Instruments */}
          <button
            type="button"
            disabled={!canDraw}
            onClick={() => setShowFormulas((v) => !v)}
            className="px-2 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 text-[11px] font-semibold hover:bg-indigo-100 disabled:opacity-40 cursor-pointer"
          >
            ∑ Symbols
          </button>
          {isHost && (
            <button
              type="button"
              onClick={() => setShowTemplates((v) => !v)}
              className="px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold hover:bg-amber-100 cursor-pointer"
            >
              Templates
            </button>
          )}
          {canDraw && (
            <>
              <button
                type="button"
                onClick={() => imgInputRef.current?.click()}
                className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 cursor-pointer"
                title="Insert Image (or paste / drag-and-drop)"
              >
                <ImageIcon className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => camInputRef.current?.click()}
                className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 cursor-pointer"
                title="Capture Photo with Camera"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          {isHost && (
            <button
              type="button"
              disabled={importingPdf}
              onClick={() => pdfInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold hover:bg-emerald-100 cursor-pointer"
              title="Import PDF pages onto board for live annotation"
            >
              <FileUp className="w-3.5 h-3.5" />
              {importingPdf ? 'Importing...' : 'Import PDF'}
            </button>
          )}

          {/* Virtual Geometry Tools */}
          <button
            type="button"
            onClick={() => setShowRuler((v) => !v)}
            className={`px-1.5 py-1 rounded border text-[10px] font-bold cursor-pointer ${
              showRuler ? 'bg-amber-500 text-slate-950 border-amber-600' : 'bg-white text-slate-700 border-slate-200'
            }`}
            title="Show/Hide Draggable Ruler"
          >
            Ruler
          </button>
          <button
            type="button"
            onClick={() => setShowProtractor((v) => !v)}
            className={`px-1.5 py-1 rounded border text-[10px] font-bold cursor-pointer ${
              showProtractor ? 'bg-amber-500 text-slate-950 border-amber-600' : 'bg-white text-slate-700 border-slate-200'
            }`}
            title="Show/Hide Draggable Protractor"
          >
            Protractor
          </button>
          <button
            type="button"
            onClick={() => setShowCompass((v) => !v)}
            className={`px-1.5 py-1 rounded border text-[10px] font-bold cursor-pointer ${
              showCompass ? 'bg-amber-500 text-slate-950 border-amber-600' : 'bg-white text-slate-700 border-slate-200'
            }`}
            title="Show/Hide Draggable Compass"
          >
            Compass
          </button>

          <div className="h-5 w-px bg-slate-300 mx-0.5" />

          {/* Undo / Redo / Clear */}
          <button
            type="button"
            onClick={handleUndo}
            disabled={!canDraw || (undoStack[activePage?.id || ''] || []).length === 0}
            className="p-1.5 rounded border border-slate-200 bg-white disabled:opacity-35 cursor-pointer"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={!canDraw || (redoStack[activePage?.id || ''] || []).length === 0}
            className="p-1.5 rounded border border-slate-200 bg-white disabled:opacity-35 cursor-pointer"
            title="Redo (Ctrl+Y)"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          {isHost && (
            <button
              type="button"
              onClick={() => setConfirmClearOpen(true)}
              className="p-1.5 rounded border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
              title="Clear Page"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Selected Object Quick Action Strip */}
      {selectedObj && canDraw && (
        <div className="bg-blue-50 border-b border-blue-200 px-3 py-1 flex flex-wrap items-center gap-1.5 text-[11px] shrink-0">
          <span className="font-bold text-blue-900 mr-1">Selected ({selectedObj.type}):</span>
          <button
            type="button"
            onClick={() => updateSelected((o) => ({ ...o, rotation: ((o.rotation || 0) - 15) % 360 }))}
            className="px-2 py-0.5 rounded bg-white border border-blue-200 hover:bg-blue-100 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3 inline mr-0.5" /> -15°
          </button>
          <button
            type="button"
            onClick={() => updateSelected((o) => ({ ...o, rotation: ((o.rotation || 0) + 15) % 360 }))}
            className="px-2 py-0.5 rounded bg-white border border-blue-200 hover:bg-blue-100 cursor-pointer"
          >
            <RotateCw className="w-3 h-3 inline mr-0.5" /> +15°
          </button>
          <button
            type="button"
            onClick={() => {
              const dup = translateObject({ ...selectedObj, id: makeObjId('dup'), locked: false }, 40, 40);
              commitObject(dup);
              setSelectedId(dup.id);
            }}
            className="px-2 py-0.5 rounded bg-white border border-blue-200 hover:bg-blue-100 cursor-pointer"
          >
            <Copy className="w-3 h-3 inline mr-0.5" /> Duplicate
          </button>
          <button
            type="button"
            onClick={() => {
              setClipboardObj(selectedObj);
              deleteObject(selectedObj.id);
            }}
            className="px-2 py-0.5 rounded bg-white border border-blue-200 hover:bg-blue-100 cursor-pointer"
          >
            <Scissors className="w-3 h-3 inline mr-0.5" /> Cut
          </button>
          {clipboardObj && (
            <button
              type="button"
              onClick={() => {
                const p = translateObject({ ...clipboardObj, id: makeObjId('pst'), locked: false }, 40, 40);
                commitObject(p);
                setSelectedId(p.id);
              }}
              className="px-2 py-0.5 rounded bg-white border border-blue-200 hover:bg-blue-100 cursor-pointer"
            >
              <ClipboardPaste className="w-3 h-3 inline mr-0.5" /> Paste
            </button>
          )}
          {isHost && (
            <button
              type="button"
              onClick={() => updateSelected((o) => ({ ...o, locked: !o.locked }))}
              className="px-2 py-0.5 rounded bg-white border border-blue-200 hover:bg-blue-100 cursor-pointer"
            >
              {selectedObj.locked ? <Unlock className="w-3 h-3 inline mr-0.5" /> : <Lock className="w-3 h-3 inline mr-0.5" />}
              {selectedObj.locked ? 'Unlock' : 'Lock'}
            </button>
          )}
          <button
            type="button"
            onClick={() => deleteObject(selectedObj.id)}
            className="px-2 py-0.5 rounded bg-rose-600 text-white hover:bg-rose-700 font-semibold cursor-pointer ml-auto"
          >
            Delete
          </button>
        </div>
      )}

      {/* Polygon finish helper bar */}
      {tool === 'polygon' && polyPoints.length > 0 && (
        <div className="bg-amber-50 border-b border-amber-200 px-3 py-1 flex items-center justify-between text-xs">
          <span>Polygon vertices: {polyPoints.length} (click canvas to add corners)</span>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={handleFinishPolygon}
              className="px-2.5 py-0.5 rounded bg-blue-700 text-white font-bold cursor-pointer"
            >
              Close Polygon
            </button>
            <button
              type="button"
              onClick={() => setPolyPoints([])}
              className="px-2 py-0.5 rounded border border-slate-300 bg-white cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Angle helper bar */}
      {tool === 'angle' && (
        <div className="bg-amber-50 border-b border-amber-200 px-3 py-1 text-xs text-amber-900">
          Angle Tool: click 3 points (Ray A → Vertex O → Ray B). Selected: {anglePoints.length}/3
        </div>
      )}

      {/* Symbols strip */}
      {showFormulas && (
        <div className="bg-indigo-50 border-b border-indigo-200 px-3 py-2 flex flex-wrap gap-1 shrink-0">
          {MATH_SYMBOLS.map((sym) => (
            <button
              key={sym}
              type="button"
              onClick={() => {
                if (textDraft) {
                  setTextDraft((d) => (d ? { ...d, value: `${d.value}${sym}` } : null));
                } else {
                  setTextDraft({ x: 320 + Math.random() * 240, y: 260 + Math.random() * 140, value: sym, kind: 'formula' });
                }
              }}
              className="px-2 py-1 rounded bg-white border border-indigo-200 text-sm font-semibold hover:bg-indigo-100 cursor-pointer"
            >
              {sym}
            </button>
          ))}
          <button type="button" onClick={() => setShowFormulas(false)} className="ml-auto text-xs font-bold text-indigo-700 cursor-pointer">
            Close
          </button>
        </div>
      )}

      {/* Templates strip */}
      {showTemplates && isHost && (
        <div className="bg-amber-50 border-b border-amber-200 px-3 py-2 space-y-1.5 shrink-0">
          <div className="flex items-center justify-between text-xs font-bold text-amber-950">
            <span>Educational & Technical Templates (Math · Building Construction · Nursery/Primary)</span>
            <button type="button" onClick={() => setShowTemplates(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {WB_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleApplyTemplate(tpl.id)}
                className="px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-semibold hover:bg-amber-100 cursor-pointer"
              >
                <span className="uppercase text-[9px] px-1 py-0.5 mr-1 rounded bg-slate-200 text-slate-700 font-bold">
                  {tpl.category === 'technical' ? 'TECH' : tpl.category === 'primary' ? 'K-6' : 'MATH'}
                </span>
                {lang === 'fr' ? tpl.labelFr : tpl.labelEn}
              </button>
            ))}
          </div>
        </div>
      )}

      {notice && (
        <div className="bg-blue-700 text-white text-xs font-semibold px-3 py-1.5 flex items-center justify-between shrink-0">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">✕</button>
        </div>
      )}

      {/* Extra-Large Pannable / Zoomable Canvas Viewport */}
      <div
        ref={viewportRef}
        onWheel={handleWheel}
        className="relative flex-1 overflow-auto bg-slate-300/70 flex items-center justify-center p-4 min-h-0"
      >
        <div
          className="relative shadow-2xl border border-slate-400 bg-white shrink-0"
          style={{
            width: `${WB_LOGICAL_W * zoom}px`,
            height: `${WB_LOGICAL_H * zoom}px`,
            transform: `translate(${pan.x}px, ${pan.y}px)`,
          }}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onDoubleClick={() => {
              if (tool === 'polygon' && polyPoints.length >= 3) handleFinishPolygon();
            }}
            style={{
              width: '100%',
              height: '100%',
              touchAction: 'none',
              cursor:
                tool === 'pan' || spaceDownRef.current
                  ? isPanning
                    ? 'grabbing'
                    : 'grab'
                  : tool === 'select'
                  ? 'default'
                  : canDraw
                  ? 'crosshair'
                  : 'not-allowed',
            }}
          />

          {/* Live Remote Collaborator Cursor */}
          {remoteCursor && activePage && remoteCursor.pageId === activePage.id && (
            <div
              className="pointer-events-none absolute -translate-x-1 -translate-y-1 flex items-center gap-1"
              style={{
                left: `${(remoteCursor.x / WB_LOGICAL_W) * 100}%`,
                top: `${(remoteCursor.y / WB_LOGICAL_H) * 100}%`,
              }}
            >
              <span className="w-3 h-3 rounded-full bg-rose-600 ring-2 ring-white shadow" />
              <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold shadow whitespace-nowrap">
                {remoteCursor.displayName}
              </span>
            </div>
          )}

          {/* Inline Text / Formula / Sticky Composer */}
          {textDraft && (
            <div
              className="absolute z-30 bg-white border-2 border-blue-600 rounded-xl shadow-xl p-2 flex flex-col gap-1.5"
              style={{
                left: `${Math.min(72, (textDraft.x / WB_LOGICAL_W) * 100)}%`,
                top: `${Math.min(72, (textDraft.y / WB_LOGICAL_H) * 100)}%`,
                minWidth: 230,
              }}
            >
              <div className="text-[10px] font-bold uppercase text-blue-700">
                {textDraft.kind === 'sticky' ? 'Sticky Note' : textDraft.kind === 'formula' ? 'Math / Science Formula' : 'Text Label'}
              </div>
              <textarea
                autoFocus
                rows={2}
                value={textDraft.value}
                onChange={(e) => setTextDraft({ ...textDraft, value: e.target.value })}
                placeholder="Type text or formula..."
                className="border border-slate-300 rounded p-1.5 text-sm text-slate-900"
              />
              <div className="flex justify-end gap-1.5">
                <button type="button" onClick={() => setTextDraft(null)} className="px-2 py-1 rounded border border-slate-300 text-xs cursor-pointer">Cancel</button>
                <button type="button" onClick={handleCommitText} className="px-3 py-1 rounded bg-blue-700 text-white text-xs font-bold cursor-pointer">Place</button>
              </div>
            </div>
          )}
        </div>

        {/* Draggable Virtual Ruler Overlay */}
        {showRuler && (
          <div
            className="absolute z-30 bg-amber-100/90 border-2 border-amber-700 rounded shadow-lg cursor-move select-none flex flex-col justify-between"
            style={{
              left: rulerPos.x,
              top: rulerPos.y,
              width: 380,
              height: 52,
              transform: `rotate(${rulerPos.angle}deg)`,
            }}
            onPointerDown={(e) => {
              const startX = e.clientX;
              const startY = e.clientY;
              const origX = rulerPos.x;
              const origY = rulerPos.y;
              const move = (ev: PointerEvent) => {
                setRulerPos((r) => ({ ...r, x: origX + ev.clientX - startX, y: origY + ev.clientY - startY }));
              };
              const up = () => {
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', up);
              };
              window.addEventListener('pointermove', move);
              window.addEventListener('pointerup', up);
            }}
          >
            <div className="flex justify-between px-2 pt-0.5 text-[9px] font-mono font-bold text-amber-950">
              {Array.from({ length: 11 }).map((_, i) => (
                <span key={i}>{i} cm</span>
              ))}
            </div>
            <div className="flex items-center justify-between px-2 pb-1 text-[10px]">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setRulerPos((r) => ({ ...r, angle: r.angle - 15 }));
                }}
                className="px-1.5 rounded bg-amber-300 text-amber-950 font-bold cursor-pointer"
              >
                ↺
              </button>
              <span className="font-mono text-amber-950 font-bold">{rulerPos.angle}°</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setRulerPos((r) => ({ ...r, angle: r.angle + 15 }));
                }}
                className="px-1.5 rounded bg-amber-300 text-amber-950 font-bold cursor-pointer"
              >
                ↻
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowRuler(false);
                }}
                className="px-1.5 rounded bg-rose-600 text-white font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {/* Draggable Virtual Protractor Overlay */}
        {showProtractor && (
          <div
            className="absolute z-30 cursor-move select-none"
            style={{ left: protPos.x, top: protPos.y, width: 260, height: 140 }}
            onPointerDown={(e) => {
              const startX = e.clientX;
              const startY = e.clientY;
              const ox = protPos.x;
              const oy = protPos.y;
              const move = (ev: PointerEvent) => setProtPos({ x: ox + ev.clientX - startX, y: oy + ev.clientY - startY });
              const up = () => {
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', up);
              };
              window.addEventListener('pointermove', move);
              window.addEventListener('pointerup', up);
            }}
          >
            <svg viewBox="0 0 260 140" className="w-full h-full drop-shadow-md">
              <path d="M 10 130 A 120 120 0 0 1 250 130 Z" fill="rgba(186,230,253,0.55)" stroke="#0369a1" strokeWidth="2.5" />
              {[0, 30, 45, 60, 90, 120, 135, 150, 180].map((deg) => {
                const rad = (Math.PI * (180 - deg)) / 180;
                const x1 = 130 + Math.cos(rad) * 100;
                const y1 = 130 - Math.sin(rad) * 100;
                const x2 = 130 + Math.cos(rad) * 120;
                const y2 = 130 - Math.sin(rad) * 120;
                const tx = 130 + Math.cos(rad) * 86;
                const ty = 130 - Math.sin(rad) * 86;
                return (
                  <g key={deg}>
                    <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#0369a1" strokeWidth="1.5" />
                    <text x={tx} y={ty + 4} textAnchor="middle" fontSize="9" fontWeight="bold" fill="#0c4a6e">
                      {deg}°
                    </text>
                  </g>
                );
              })}
              <circle cx="130" cy="130" r="4" fill="#dc2626" />
            </svg>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowProtractor(false);
              }}
              className="absolute top-1 right-1 bg-rose-600 text-white rounded-full w-5 h-5 text-[10px] font-bold cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {/* Draggable Virtual Compass Overlay */}
        {showCompass && (
          <div
            className="absolute z-30 border-2 border-dashed border-emerald-600 bg-emerald-500/10 rounded-full cursor-move flex items-center justify-center"
            style={{
              left: compassPos.x,
              top: compassPos.y,
              width: compassPos.radius * 2,
              height: compassPos.radius * 2,
            }}
            onPointerDown={(e) => {
              const startX = e.clientX;
              const startY = e.clientY;
              const ox = compassPos.x;
              const oy = compassPos.y;
              const move = (ev: PointerEvent) => setCompassPos((c) => ({ ...c, x: ox + ev.clientX - startX, y: oy + ev.clientY - startY }));
              const up = () => {
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', up);
              };
              window.addEventListener('pointermove', move);
              window.addEventListener('pointerup', up);
            }}
          >
            <div className="bg-white/90 border border-emerald-600 rounded-lg px-2 py-1 text-[10px] font-bold flex items-center gap-1 shadow">
              <span>r={compassPos.radius}px</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setCompassPos((c) => ({ ...c, radius: Math.max(40, c.radius - 15) }));
                }}
                className="px-1 bg-slate-200 rounded cursor-pointer"
              >
                -
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setCompassPos((c) => ({ ...c, radius: Math.min(220, c.radius + 15) }));
                }}
                className="px-1 bg-slate-200 rounded cursor-pointer"
              >
                +
              </button>
              {canDraw && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const rLog = Math.round(compassPos.radius / zoom);
                    commitObject({
                      id: makeObjId('cmp'),
                      type: 'circle',
                      color,
                      width: lineWidth,
                      x1: WB_LOGICAL_W / 2 - rLog,
                      y1: WB_LOGICAL_H / 2 - rLog,
                      x2: WB_LOGICAL_W / 2 + rLog,
                      y2: WB_LOGICAL_H / 2 + rLog,
                      createdBy: userId,
                    });
                    flashNotice('Circle stamped onto board center!');
                  }}
                  className="px-1.5 bg-emerald-600 text-white rounded cursor-pointer"
                >
                  Stamp
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowCompass(false);
                }}
                className="px-1 bg-rose-600 text-white rounded cursor-pointer"
              >
                ✕
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Multi-Page Manager Bar */}
      <div className="bg-slate-900 text-white px-2.5 py-1.5 flex items-center gap-1.5 overflow-x-auto shrink-0">
        <button
          type="button"
          disabled={pageIdx <= 0}
          onClick={() => pageIdx > 0 && onActivePageChange(pages[pageIdx - 1].id)}
          className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-30 cursor-pointer"
          title="Previous Page"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>

        {pages.map((pg, idx) => (
          <button
            key={pg.id}
            type="button"
            onClick={() => onActivePageChange(pg.id)}
            className={`px-2.5 py-1 rounded text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
              pg.id === activePage?.id ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            {idx + 1}. {pg.title}
          </button>
        ))}

        <button
          type="button"
          disabled={pageIdx < 0 || pageIdx >= pages.length - 1}
          onClick={() => pageIdx < pages.length - 1 && onActivePageChange(pages[pageIdx + 1].id)}
          className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-30 cursor-pointer"
          title="Next Page"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>

        {isHost && (
          <div className="flex items-center gap-1 ml-auto pl-2 border-l border-slate-700">
            <button
              type="button"
              onClick={handleAddPage}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-[11px] font-bold cursor-pointer"
            >
              <Plus className="w-3 h-3" /> Page
            </button>
            {activePage && (
              <>
                <button
                  type="button"
                  onClick={handleDuplicatePage}
                  className="p-1 rounded bg-slate-800 hover:bg-slate-700 cursor-pointer"
                  title="Duplicate Page"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setRenamePageModal({ id: activePage.id, title: activePage.title })}
                  className="p-1 rounded bg-slate-800 hover:bg-slate-700 cursor-pointer"
                  title="Rename Page"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={pageIdx <= 0}
                  onClick={() => handleMovePage(-1)}
                  className="px-1.5 py-0.5 rounded bg-slate-800 disabled:opacity-30 text-[10px] cursor-pointer"
                  title="Move Left"
                >
                  ◀
                </button>
                <button
                  type="button"
                  disabled={pageIdx >= pages.length - 1}
                  onClick={() => handleMovePage(1)}
                  className="px-1.5 py-0.5 rounded bg-slate-800 disabled:opacity-30 text-[10px] cursor-pointer"
                  title="Move Right"
                >
                  ▶
                </button>
                {pages.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setConfirmDeletePageId(activePage.id)}
                    className="p-1 rounded bg-rose-800/80 hover:bg-rose-700 cursor-pointer"
                    title="Delete Page"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Graph Plotter Modal */}
      {showGraphModal && (
        <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 text-slate-900 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">Plot Mathematical Function y = f(x)</h3>
              <button type="button" onClick={() => setShowGraphModal(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-xs text-slate-600">
              Supports <code>+ - * / ^ ( )</code>, <code>sin</code>, <code>cos</code>, <code>tan</code>, <code>sqrt</code>, <code>abs</code>, <code>log</code>, <code>ln</code>, <code>exp</code>, <code>pi</code>.
            </p>
            <div>
              <label className="block text-xs font-semibold mb-1">Formula: y =</label>
              <input
                type="text"
                value={graphExpr}
                onChange={(e) => setGraphExpr(e.target.value)}
                placeholder="e.g. x^2 - 4"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono"
              />
            </div>
            <div className="flex gap-1.5 flex-wrap text-[11px]">
              {['x^2 - 4', '2x + 1', 'sin(x)*3', 'cos(x)*4', 'sqrt(x)*2', '1/x'].map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => setGraphExpr(ex)}
                  className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono hover:bg-blue-50 cursor-pointer"
                >
                  {ex}
                </button>
              ))}
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">X Domain (±{graphDomain})</label>
              <input
                type="range"
                min={4}
                max={20}
                value={graphDomain}
                onChange={(e) => setGraphDomain(Number(e.target.value))}
                className="w-full accent-blue-700"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowGraphModal(false)} className="px-3 py-1.5 rounded border border-slate-300 text-xs cursor-pointer">Cancel</button>
              <button type="button" onClick={handleInsertGraph} className="px-4 py-1.5 rounded bg-blue-700 text-white text-xs font-bold cursor-pointer">Plot Curve</button>
            </div>
          </div>
        </div>
      )}

      {/* Insert Table Modal */}
      {showTableModal && (
        <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xs w-full p-5 space-y-3 text-slate-900 shadow-2xl">
            <h3 className="font-bold text-base">Insert Grid Table</h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-semibold">Rows</span>
                <input type="number" min={2} max={10} value={tableRows} onChange={(e) => setTableRows(Number(e.target.value))} className="w-full border border-slate-300 rounded p-1.5" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Columns</span>
                <input type="number" min={2} max={10} value={tableCols} onChange={(e) => setTableCols(Number(e.target.value))} className="w-full border border-slate-300 rounded p-1.5" />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowTableModal(false)} className="px-3 py-1.5 rounded border border-slate-300 text-xs cursor-pointer">Cancel</button>
              <button type="button" onClick={handleInsertTable} className="px-4 py-1.5 rounded bg-blue-700 text-white text-xs font-bold cursor-pointer">Insert</button>
            </div>
          </div>
        </div>
      )}

      {/* Saved Boards & Version History Library Modal */}
      {showSnapshots && (
        <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col text-slate-900 shadow-2xl overflow-hidden">
            <div className="px-5 py-3 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="font-bold text-base">Saved Whiteboards & Version History</h3>
              <button type="button" onClick={() => setShowSnapshots(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>

            {isHost && (
              <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-wrap gap-2">
                <input
                  type="text"
                  value={snapshotTitle}
                  onChange={(e) => setSnapshotTitle(e.target.value)}
                  placeholder="Save current board as (e.g. Form 4 Trigonometry Lesson 3)..."
                  className="flex-1 min-w-[200px] border border-slate-300 rounded-lg px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={handleSaveSnapshot}
                  className="px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-bold cursor-pointer"
                >
                  Save Snapshot
                </button>
              </div>
            )}

            <div className="px-4 py-2 border-b border-slate-200 flex items-center gap-2 text-xs">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={snapSearch}
                  onChange={(e) => setSnapSearch(e.target.value)}
                  placeholder="Search saved boards..."
                  className="w-full border border-slate-300 rounded-lg pl-8 pr-3 py-1.5"
                />
              </div>
              <label className="inline-flex items-center gap-1 cursor-pointer">
                <input type="checkbox" checked={snapShowArchived} onChange={(e) => setSnapShowArchived(e.target.checked)} />
                Show archived
              </label>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {snapshots.length === 0 ? (
                <p className="text-center text-sm text-slate-500 py-8">No saved whiteboard snapshots found.</p>
              ) : (
                snapshots.map((sn) => (
                  <div key={sn.id} className="border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 bg-white hover:bg-slate-50">
                    <div className="min-w-0">
                      <div className="font-bold text-sm flex items-center gap-1.5">
                        <span className="truncate">{sn.title}</span>
                        {sn.isArchived && <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">Archived</span>}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {sn.subjectName || 'General'} · {sn.pageCount || sn.pages?.length || 0} page(s) · {String(sn.createdAt || '').slice(0, 16).replace('T', ' ')}
                      </div>
                    </div>
                    {isHost && (
                      <div className="flex items-center gap-1 text-[11px]">
                        <button
                          type="button"
                          onClick={() => handleRestoreSnapshot(sn.id)}
                          className="px-2.5 py-1 rounded bg-emerald-700 text-white font-bold cursor-pointer"
                        >
                          Restore
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenameSnap({ id: sn.id, title: sn.title })}
                          className="p-1.5 rounded border border-slate-300 cursor-pointer"
                          title="Rename"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiClient.post(`/vc/whiteboard/snapshots/${sn.id}/duplicate`, {});
                            loadSnapshots();
                          }}
                          className="p-1.5 rounded border border-slate-300 cursor-pointer"
                          title="Duplicate"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiClient.patch(`/vc/whiteboard/snapshots/${sn.id}`, { isArchived: !sn.isArchived });
                            loadSnapshots();
                          }}
                          className="p-1.5 rounded border border-slate-300 cursor-pointer"
                          title={sn.isArchived ? 'Unarchive' : 'Archive'}
                        >
                          <Archive className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiClient.delete(`/vc/whiteboard/snapshots/${sn.id}`);
                            loadSnapshots();
                          }}
                          className="p-1.5 rounded border border-rose-300 text-rose-700 cursor-pointer"
                          title="Delete Snapshot"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Rename Snapshot Modal */}
      {renameSnap && (
        <div className="fixed inset-0 z-[110] bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-sm w-full p-4 space-y-3 text-slate-900">
            <h4 className="font-bold text-sm">Rename Saved Board</h4>
            <input
              type="text"
              value={renameSnap.title}
              onChange={(e) => setRenameSnap({ ...renameSnap, title: e.target.value })}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRenameSnap(null)} className="px-3 py-1.5 rounded border border-slate-300 text-xs cursor-pointer">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  await apiClient.patch(`/vc/whiteboard/snapshots/${renameSnap.id}`, { title: renameSnap.title });
                  setRenameSnap(null);
                  loadSnapshots();
                }}
                className="px-3 py-1.5 rounded bg-blue-700 text-white text-xs font-bold cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rename Page Modal */}
      {renamePageModal && (
        <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-sm w-full p-4 space-y-3 text-slate-900">
            <h4 className="font-bold text-sm">Rename Whiteboard Page</h4>
            <input
              type="text"
              value={renamePageModal.title}
              onChange={(e) => setRenamePageModal({ ...renamePageModal, title: e.target.value })}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRenamePageModal(null)} className="px-3 py-1.5 rounded border border-slate-300 text-xs cursor-pointer">Cancel</button>
              <button type="button" onClick={handleRenamePageConfirm} className="px-3 py-1.5 rounded bg-blue-700 text-white text-xs font-bold cursor-pointer">Save</button>
            </div>
          </div>
        </div>
      )}

      {/* Clear Page Confirmation Modal */}
      {confirmClearOpen && (
        <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-sm w-full p-5 space-y-3 text-slate-900">
            <h4 className="font-bold text-base">Clear this whiteboard page?</h4>
            <p className="text-xs text-slate-600">All drawings on "{activePage?.title}" will be cleared for every participant. You can still Undo right after.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmClearOpen(false)} className="px-3 py-1.5 rounded border border-slate-300 text-xs cursor-pointer">Cancel</button>
              <button type="button" onClick={handleClearPageConfirm} className="px-4 py-1.5 rounded bg-rose-700 text-white text-xs font-bold cursor-pointer">Clear Page</button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Page Confirmation Modal */}
      {confirmDeletePageId && (
        <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-sm w-full p-5 space-y-3 text-slate-900">
            <h4 className="font-bold text-base">Delete this whiteboard page?</h4>
            <p className="text-xs text-slate-600">This page and its drawings will be permanently removed from this classroom.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmDeletePageId(null)} className="px-3 py-1.5 rounded border border-slate-300 text-xs cursor-pointer">Cancel</button>
              <button type="button" onClick={handleDeletePageConfirm} className="px-4 py-1.5 rounded bg-rose-700 text-white text-xs font-bold cursor-pointer">Delete Page</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
