import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Circle,
  Download,
  Eraser,
  FolderOpen,
  Image as ImageIcon,
  Minus,
  PenTool,
  Plus,
  Redo2,
  Save,
  Square,
  Trash2,
  Triangle,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
  FileDown,
  Sigma,
} from 'lucide-react';
import { apiClient, getApiAuthToken, getApiBaseUrl } from '../../services/api/apiClient.ts';
import type { VcLanguage, VcWhiteboardObject, VcWhiteboardPage } from './vcTypes.ts';

type ToolType = 'pen' | 'eraser' | 'line' | 'arrow' | 'rect' | 'circle' | 'triangle' | 'text' | 'formula';

const BOARD_COLORS = ['#0f172a', '#1d4ed8', '#dc2626', '#059669', '#d97706', '#7c3aed', '#ffffff'];
const MATH_SYMBOLS = ['½', '√', 'π', '∑', '∫', 'Δ', 'θ', 'α', 'β', '≤', '≥', '≠', '≈', '×', '÷', '²', '³', '→', 'H₂O', 'CO₂', 'E=mc²', 'a²+b²=c²'];

interface InteractiveWhiteboardProps {
  sessionId: string;
  pages: VcWhiteboardPage[];
  activePageId: string;
  canDraw: boolean;
  isHost: boolean;
  lang: VcLanguage;
  userId: string;
  onPagesChange: (pages: VcWhiteboardPage[]) => void;
  onActivePageChange: (pageId: string) => void;
  remoteCursor?: { userId: string; displayName: string; x: number; y: number; pageId: string } | null;
  onSendCursor?: (x: number, y: number, pageId: string) => void;
}

const LOGICAL_W = 1000;
const LOGICAL_H = 600;

export const InteractiveWhiteboard: React.FC<InteractiveWhiteboardProps> = ({
  sessionId,
  pages,
  activePageId,
  canDraw,
  isHost,
  lang,
  userId,
  onPagesChange,
  onActivePageChange,
  remoteCursor,
  onSendCursor,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [tool, setTool] = useState<ToolType>('pen');
  const [color, setColor] = useState('#0f172a');
  const [lineWidth, setLineWidth] = useState(3);
  const [zoom, setZoom] = useState(1);
  const [drawing, setDrawing] = useState(false);
  const [draftObj, setDraftObj] = useState<VcWhiteboardObject | null>(null);
  const [undoStack, setUndoStack] = useState<Record<string, VcWhiteboardObject[][]>>({});
  const [redoStack, setRedoStack] = useState<Record<string, VcWhiteboardObject[][]>>({});
  const [showFormulas, setShowFormulas] = useState(false);
  const [showSnapshots, setShowSnapshots] = useState(false);
  const [snapshots, setSnapshots] = useState<any[]>([]);
  const [snapshotTitle, setSnapshotTitle] = useState('');
  const [textDraft, setTextDraft] = useState<{ x: number; y: number; value: string; isFormula: boolean } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const lastCursorSentRef = useRef<number>(0);

  const activePage = pages.find((p) => p.id === activePageId) || pages[0];
  const objects = activePage?.objects || [];

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(LOGICAL_W, ((e.clientX - rect.left) / rect.width) * LOGICAL_W)),
      y: Math.max(0, Math.min(LOGICAL_H, ((e.clientY - rect.top) / rect.height) * LOGICAL_H)),
    };
  };

  // Render vector objects & educational backgrounds smoothly onto HTML5 canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Background patterns
    const bg = activePage?.backgroundType || 'blank';
    if (bg === 'grid') {
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      for (let x = 0; x <= LOGICAL_W; x += 25) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, LOGICAL_H);
        ctx.stroke();
      }
      for (let y = 0; y <= LOGICAL_H; y += 25) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(LOGICAL_W, y);
        ctx.stroke();
      }
    } else if (bg === 'lined') {
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      for (let y = 40; y < LOGICAL_H; y += 36) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(LOGICAL_W, y);
        ctx.stroke();
      }
      ctx.strokeStyle = '#fca5a5';
      ctx.beginPath();
      ctx.moveTo(72, 0);
      ctx.lineTo(72, LOGICAL_H);
      ctx.stroke();
    } else if (bg === 'axis') {
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      for (let x = 0; x <= LOGICAL_W; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, LOGICAL_H);
        ctx.stroke();
      }
      for (let y = 0; y <= LOGICAL_H; y += 40) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(LOGICAL_W, y);
        ctx.stroke();
      }
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, LOGICAL_H / 2);
      ctx.lineTo(LOGICAL_W, LOGICAL_H / 2);
      ctx.moveTo(LOGICAL_W / 2, 0);
      ctx.lineTo(LOGICAL_W / 2, LOGICAL_H);
      ctx.stroke();
    }

    const drawObj = (o: VcWhiteboardObject) => {
      ctx.save();
      ctx.strokeStyle = o.color || '#0f172a';
      ctx.fillStyle = o.color || '#0f172a';
      ctx.lineWidth = o.width || 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (o.type === 'pen' && o.points && o.points.length > 0) {
        ctx.beginPath();
        ctx.moveTo(o.points[0].x, o.points[0].y);
        for (let i = 1; i < o.points.length; i++) {
          ctx.lineTo(o.points[i].x, o.points[i].y);
        }
        ctx.stroke();
      } else if (o.type === 'line' && o.x1 !== undefined && o.y1 !== undefined && o.x2 !== undefined && o.y2 !== undefined) {
        ctx.beginPath();
        ctx.moveTo(o.x1, o.y1);
        ctx.lineTo(o.x2, o.y2);
        ctx.stroke();
      } else if (o.type === 'arrow' && o.x1 !== undefined && o.y1 !== undefined && o.x2 !== undefined && o.y2 !== undefined) {
        ctx.beginPath();
        ctx.moveTo(o.x1, o.y1);
        ctx.lineTo(o.x2, o.y2);
        ctx.stroke();
        const angle = Math.atan2(o.y2 - o.y1, o.x2 - o.x1);
        const head = 14;
        ctx.beginPath();
        ctx.moveTo(o.x2, o.y2);
        ctx.lineTo(o.x2 - head * Math.cos(angle - Math.PI / 6), o.y2 - head * Math.sin(angle - Math.PI / 6));
        ctx.lineTo(o.x2 - head * Math.cos(angle + Math.PI / 6), o.y2 - head * Math.sin(angle + Math.PI / 6));
        ctx.closePath();
        ctx.fill();
      } else if (o.type === 'rect' && o.x1 !== undefined && o.y1 !== undefined && o.x2 !== undefined && o.y2 !== undefined) {
        ctx.strokeRect(o.x1, o.y1, o.x2 - o.x1, o.y2 - o.y1);
      } else if (o.type === 'circle' && o.x1 !== undefined && o.y1 !== undefined && o.x2 !== undefined && o.y2 !== undefined) {
        const rx = Math.abs(o.x2 - o.x1) / 2;
        const ry = Math.abs(o.y2 - o.y1) / 2;
        ctx.beginPath();
        ctx.ellipse((o.x1 + o.x2) / 2, (o.y1 + o.y2) / 2, Math.max(2, rx), Math.max(2, ry), 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (o.type === 'triangle' && o.x1 !== undefined && o.y1 !== undefined && o.x2 !== undefined && o.y2 !== undefined) {
        ctx.beginPath();
        ctx.moveTo((o.x1 + o.x2) / 2, o.y1);
        ctx.lineTo(o.x2, o.y2);
        ctx.lineTo(o.x1, o.y2);
        ctx.closePath();
        ctx.stroke();
      } else if ((o.type === 'text' || o.type === 'formula') && o.text) {
        ctx.font = o.type === 'formula' ? 'italic bold 24px Georgia, serif' : '600 20px system-ui, sans-serif';
        ctx.fillText(o.text, o.x1 || 30, o.y1 || 40);
      } else if (o.type === 'image' && o.imageUrl) {
        let img = imageCacheRef.current.get(o.imageUrl);
        if (!img) {
          img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            // trigger redraw safely via micro-state or direct blit
            if (canvasRef.current) {
              const c = canvasRef.current.getContext('2d');
              c?.drawImage(img!, o.x1 || 40, o.y1 || 40, (o.x2 || 380) - (o.x1 || 40), (o.y2 || 300) - (o.y1 || 40));
            }
          };
          img.src = o.imageUrl;
          imageCacheRef.current.set(o.imageUrl, img);
        } else if (img.complete) {
          ctx.drawImage(img, o.x1 || 40, o.y1 || 40, (o.x2 || 380) - (o.x1 || 40), (o.y2 || 300) - (o.y1 || 40));
        }
      }
      ctx.restore();
    };

    for (const o of objects) drawObj(o);
    if (draftObj) drawObj(draftObj);
  }, [activePage, objects, draftObj]);

  const commitOp = async (
    pageId: string,
    op: 'create' | 'delete' | 'clear' | 'replace' | 'background',
    payload: { object?: VcWhiteboardObject; objectId?: string; objects?: VcWhiteboardObject[]; backgroundType?: string }
  ) => {
    try {
      await apiClient.post(`/vc/sessions/${sessionId}/whiteboard/pages/${pageId}/ops`, {
        op,
        ...payload,
      });
    } catch (err: any) {
      setNotice(err?.message || 'Unable to sync whiteboard.');
    }
  };

  const pushUndo = (pageId: string, prevObjects: VcWhiteboardObject[]) => {
    setUndoStack((s) => ({ ...s, [pageId]: [...(s[pageId] || []).slice(-20), prevObjects] }));
    setRedoStack((s) => ({ ...s, [pageId]: [] }));
  };

  const updateLocalPageObjects = (pageId: string, nextObjs: VcWhiteboardObject[]) => {
    onPagesChange(pages.map((p) => (p.id === pageId ? { ...p, objects: nextObjs } : p)));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canDraw || !activePage) return;
    const pt = getCoords(e);

    if (tool === 'text' || tool === 'formula') {
      setTextDraft({ x: pt.x, y: pt.y, value: '', isFormula: tool === 'formula' });
      return;
    }

    if (tool === 'eraser') {
      // Hit-test nearest object to erase cleanly
      const hit = [...objects].reverse().find((o) => {
        if (o.type === 'pen' && o.points) {
          return o.points.some((p) => Math.hypot(p.x - pt.x, p.y - pt.y) < 18);
        }
        const cx = ((o.x1 || 0) + (o.x2 || o.x1 || 0)) / 2;
        const cy = ((o.y1 || 0) + (o.y2 || o.y1 || 0)) / 2;
        return Math.hypot(cx - pt.x, cy - pt.y) < 42;
      });
      if (hit) {
        pushUndo(activePage.id, objects);
        updateLocalPageObjects(activePage.id, objects.filter((o) => o.id !== hit.id));
        commitOp(activePage.id, 'delete', { objectId: hit.id });
      }
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    setDrawing(true);
    const id = `obj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    if (tool === 'pen') {
      setDraftObj({ id, type: 'pen', color, width: lineWidth, points: [pt], createdBy: userId });
    } else {
      setDraftObj({ id, type: tool, color, width: lineWidth, x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y, createdBy: userId });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activePage) return;
    const pt = getCoords(e);
    if (canDraw && onSendCursor && Date.now() - lastCursorSentRef.current > 90) {
      lastCursorSentRef.current = Date.now();
      onSendCursor(pt.x, pt.y, activePage.id);
    }
    if (!drawing || !draftObj) return;
    if (draftObj.type === 'pen') {
      setDraftObj({ ...draftObj, points: [...(draftObj.points || []), pt] });
    } else {
      setDraftObj({ ...draftObj, x2: pt.x, y2: pt.y });
    }
  };

  const handlePointerUp = () => {
    if (!drawing || !draftObj || !activePage) {
      setDrawing(false);
      return;
    }
    const finalObj = draftObj;
    setDrawing(false);
    setDraftObj(null);
    pushUndo(activePage.id, objects);
    updateLocalPageObjects(activePage.id, [...objects, finalObj]);
    commitOp(activePage.id, 'create', { object: finalObj });
  };

  const handleCommitText = () => {
    if (!textDraft || !activePage || !textDraft.value.trim()) {
      setTextDraft(null);
      return;
    }
    const obj: VcWhiteboardObject = {
      id: `obj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: textDraft.isFormula ? 'formula' : 'text',
      color,
      width: lineWidth,
      x1: textDraft.x,
      y1: textDraft.y,
      text: textDraft.value.trim(),
      createdBy: userId,
    };
    pushUndo(activePage.id, objects);
    updateLocalPageObjects(activePage.id, [...objects, obj]);
    commitOp(activePage.id, 'create', { object: obj });
    setTextDraft(null);
  };

  const handleUndo = () => {
    if (!activePage) return;
    const stack = undoStack[activePage.id] || [];
    if (stack.length === 0) return;
    const prev = stack[stack.length - 1];
    setUndoStack((s) => ({ ...s, [activePage.id]: stack.slice(0, -1) }));
    setRedoStack((s) => ({ ...s, [activePage.id]: [...(s[activePage.id] || []), objects] }));
    updateLocalPageObjects(activePage.id, prev);
    commitOp(activePage.id, 'replace', { objects: prev });
  };

  const handleRedo = () => {
    if (!activePage) return;
    const stack = redoStack[activePage.id] || [];
    if (stack.length === 0) return;
    const next = stack[stack.length - 1];
    setRedoStack((s) => ({ ...s, [activePage.id]: stack.slice(0, -1) }));
    setUndoStack((s) => ({ ...s, [activePage.id]: [...(s[activePage.id] || []), objects] }));
    updateLocalPageObjects(activePage.id, next);
    commitOp(activePage.id, 'replace', { objects: next });
  };

  const handleClear = () => {
    if (!activePage || !canDraw) return;
    pushUndo(activePage.id, objects);
    updateLocalPageObjects(activePage.id, []);
    commitOp(activePage.id, 'clear', {});
  };

  const handleAddPage = async () => {
    try {
      const res = await apiClient.post(`/vc/sessions/${sessionId}/whiteboard/pages`, {
        backgroundType: activePage?.backgroundType || 'blank',
      });
      if (res?.page) {
        onPagesChange([...pages, res.page]);
        onActivePageChange(res.page.id);
      }
    } catch (err: any) {
      setNotice(err?.message || 'Unable to add whiteboard page.');
    }
  };

  const handleBgChange = (bgType: 'blank' | 'grid' | 'lined' | 'axis') => {
    if (!activePage || !canDraw) return;
    onPagesChange(pages.map((p) => (p.id === activePage.id ? { ...p, backgroundType: bgType } : p)));
    commitOp(activePage.id, 'background', { backgroundType: bgType });
  };

  const handleImageInsert = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activePage) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl.startsWith('data:image/')) return;
      const obj: VcWhiteboardObject = {
        id: `obj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        type: 'image',
        color,
        width: 1,
        x1: 80,
        y1: 60,
        x2: 480,
        y2: 360,
        imageUrl: dataUrl,
        createdBy: userId,
      };
      pushUndo(activePage.id, objects);
      updateLocalPageObjects(activePage.id, [...objects, obj]);
      commitOp(activePage.id, 'create', { object: obj });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `whiteboard_${activePage?.title || 'page'}.png`;
    a.click();
  };

  const handleExportPdf = async () => {
    try {
      const token = getApiAuthToken();
      const resp = await fetch(`${getApiBaseUrl()}/vc/sessions/${sessionId}/whiteboard/export-pdf`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!resp.ok) throw new Error('Unable to export PDF.');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `whiteboard_${sessionId.slice(0, 10)}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setNotice(err?.message || 'PDF export failed.');
    }
  };

  const handleSaveSnapshot = async () => {
    try {
      await apiClient.post(`/vc/sessions/${sessionId}/whiteboard/snapshots`, {
        title: snapshotTitle.trim() || undefined,
      });
      setSnapshotTitle('');
      setNotice(lang === 'fr' ? 'Tableau enregistré dans la base.' : 'Whiteboard saved to Neon PostgreSQL.');
    } catch (err: any) {
      setNotice(err?.message || 'Unable to save whiteboard.');
    }
  };

  const openSnapshotsDrawer = async () => {
    setShowSnapshots((v) => !v);
    try {
      const res = await apiClient.get('/vc/whiteboard/snapshots');
      setSnapshots(res.snapshots || []);
    } catch {
      setSnapshots([]);
    }
  };

  const handleLoadSnapshot = async (snap: any) => {
    if (!activePage || !canDraw) return;
    const firstPg = Array.isArray(snap.pages) && snap.pages[0];
    const objs = Array.isArray(firstPg?.objects_json)
      ? firstPg.objects_json
      : typeof firstPg?.objects_json === 'string'
      ? JSON.parse(firstPg.objects_json || '[]')
      : [];
    pushUndo(activePage.id, objects);
    updateLocalPageObjects(activePage.id, objs);
    await commitOp(activePage.id, 'replace', { objects: objs });
    setShowSnapshots(false);
    setNotice(lang === 'fr' ? 'Tableau chargé.' : `Loaded board "${snap.title}".`);
  };

  return (
    <div className="flex flex-col h-full bg-slate-100 rounded-xl border border-slate-200 overflow-hidden">
      {/* Toolbar */}
      <div className="bg-white border-b border-slate-200 p-2 flex flex-wrap items-center gap-1.5">
        {canDraw ? (
          <>
            {([
              ['pen', PenTool, 'Pen'],
              ['eraser', Eraser, 'Erase'],
              ['line', Minus, 'Line'],
              ['arrow', ArrowRight, 'Arrow'],
              ['rect', Square, 'Rect'],
              ['circle', Circle, 'Circle'],
              ['triangle', Triangle, 'Triangle'],
              ['text', Type, 'Text'],
              ['formula', Sigma, 'Formula'],
            ] as const).map(([id, Icon, label]) => (
              <button
                key={id}
                type="button"
                title={label}
                onClick={() => {
                  setTool(id);
                  if (id === 'formula') setShowFormulas(true);
                }}
                className={`p-2 rounded-lg border text-xs cursor-pointer ${
                  tool === id ? 'bg-blue-700 text-white border-blue-700' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-4 h-4" />
              </button>
            ))}

            <div className="h-5 w-px bg-slate-200 mx-1" />
            <div className="flex items-center gap-1">
              {BOARD_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`w-5 h-5 rounded-full border cursor-pointer ${color === c ? 'ring-2 ring-blue-600 ring-offset-1' : 'border-slate-300'}`}
                  style={{ backgroundColor: c }}
                  aria-label={`Color ${c}`}
                />
              ))}
            </div>
            <input
              type="range"
              min={1}
              max={12}
              value={lineWidth}
              onChange={(e) => setLineWidth(Number(e.target.value))}
              className="w-16"
              title="Brush thickness"
            />
            <button type="button" onClick={handleUndo} className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer" title="Undo">
              <Undo2 className="w-4 h-4" />
            </button>
            <button type="button" onClick={handleRedo} className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer" title="Redo">
              <Redo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
              title="Insert Image / Diagram"
            >
              <ImageIcon className="w-4 h-4" />
            </button>
            <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleImageInsert} />
            <button type="button" onClick={handleClear} className="p-2 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 cursor-pointer" title="Clear page">
              <Trash2 className="w-4 h-4" />
            </button>
            <select
              value={activePage?.backgroundType || 'blank'}
              onChange={(e) => handleBgChange(e.target.value as any)}
              className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="blank">Blank</option>
              <option value="grid">Grid</option>
              <option value="lined">Lined</option>
              <option value="axis">Graph Axes</option>
            </select>
          </>
        ) : (
          <span className="text-xs font-semibold text-slate-600 px-2">
            {lang === 'fr' ? 'Lecture seule — demandez la permission pour écrire' : 'View-only — ask teacher to grant drawing access'}
          </span>
        )}

        <div className="ml-auto flex items-center gap-1">
          <button type="button" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))} className="p-1.5 rounded border border-slate-200 hover:bg-slate-50 cursor-pointer" title="Zoom Out">
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] font-mono text-slate-600 w-10 text-center">{Math.round(zoom * 100)}%</span>
          <button type="button" onClick={() => setZoom((z) => Math.min(2, +(z + 0.15).toFixed(2)))} className="p-1.5 rounded border border-slate-200 hover:bg-slate-50 cursor-pointer" title="Zoom In">
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={handleExportPng} className="p-1.5 rounded border border-slate-200 hover:bg-slate-50 cursor-pointer" title="Export PNG">
            <Download className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={handleExportPdf} className="p-1.5 rounded border border-slate-200 hover:bg-slate-50 cursor-pointer" title="Export PDF">
            <FileDown className="w-3.5 h-3.5" />
          </button>
          {isHost && (
            <>
              <button type="button" onClick={handleSaveSnapshot} className="p-1.5 rounded border border-emerald-200 bg-emerald-50 text-emerald-800 cursor-pointer" title="Save Board">
                <Save className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={openSnapshotsDrawer} className="p-1.5 rounded border border-slate-200 hover:bg-slate-50 cursor-pointer" title="Open Saved Boards">
                <FolderOpen className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Formula quick bar */}
      {canDraw && showFormulas && (
        <div className="bg-blue-50 border-b border-blue-200 px-3 py-1.5 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold text-blue-900 mr-1">Math / Science:</span>
          {MATH_SYMBOLS.map((sym) => (
            <button
              key={sym}
              type="button"
              onClick={() => setTextDraft((d) => ({ x: d?.x || 120, y: d?.y || 140, value: `${d?.value || ''}${sym}`, isFormula: true }))}
              className="px-2 py-0.5 text-xs bg-white border border-blue-200 rounded hover:bg-blue-100 cursor-pointer"
            >
              {sym}
            </button>
          ))}
          <button type="button" onClick={() => setShowFormulas(false)} className="ml-auto text-xs text-blue-700 font-semibold cursor-pointer">
            Close
          </button>
        </div>
      )}

      {notice && (
        <div className="px-3 py-1.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-900 flex justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="font-bold cursor-pointer">✕</button>
        </div>
      )}

      {/* Saved boards drawer */}
      {showSnapshots && (
        <div className="bg-white border-b border-slate-200 p-3 flex flex-wrap items-center gap-2 text-xs">
          <input
            type="text"
            value={snapshotTitle}
            onChange={(e) => setSnapshotTitle(e.target.value)}
            placeholder="Board name to save..."
            className="px-2.5 py-1 border border-slate-300 rounded"
          />
          <button type="button" onClick={handleSaveSnapshot} className="px-3 py-1 rounded bg-emerald-700 text-white font-semibold cursor-pointer">
            Save Current
          </button>
          <div className="flex flex-wrap gap-1.5 ml-2">
            {snapshots.map((sn) => (
              <button
                key={sn.id}
                type="button"
                onClick={() => handleLoadSnapshot(sn)}
                className="px-2.5 py-1 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 font-medium cursor-pointer"
              >
                {sn.title}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Canvas Viewport */}
      <div className="flex-1 overflow-auto p-3 flex items-center justify-center relative">
        <div
          className="relative bg-white shadow-lg border border-slate-300 rounded-md"
          style={{ width: `${Math.round(LOGICAL_W * zoom)}px`, maxWidth: '100%' }}
        >
          <canvas
            ref={canvasRef}
            width={LOGICAL_W}
            height={LOGICAL_H}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className={`w-full h-auto block touch-none ${canDraw ? 'cursor-crosshair' : 'cursor-default'}`}
          />

          {/* Live collaborator pointer */}
          {remoteCursor && remoteCursor.pageId === activePage?.id && remoteCursor.userId !== userId && (
            <div
              className="pointer-events-none absolute -translate-x-1 -translate-y-1 bg-blue-700 text-white text-[10px] font-bold px-1.5 py-0.5 rounded shadow"
              style={{
                left: `${(remoteCursor.x / LOGICAL_W) * 100}%`,
                top: `${(remoteCursor.y / LOGICAL_H) * 100}%`,
              }}
            >
              {remoteCursor.displayName}
            </div>
          )}

          {/* Inline text/formula prompt */}
          {textDraft && (
            <div
              className="absolute z-20 bg-white border-2 border-blue-600 rounded-lg shadow-lg p-1.5 flex items-center gap-1"
              style={{
                left: `${Math.min(72, (textDraft.x / LOGICAL_W) * 100)}%`,
                top: `${Math.min(82, (textDraft.y / LOGICAL_H) * 100)}%`,
              }}
            >
              <input
                type="text"
                autoFocus
                value={textDraft.value}
                onChange={(e) => setTextDraft({ ...textDraft, value: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCommitText();
                  if (e.key === 'Escape') setTextDraft(null);
                }}
                placeholder={textDraft.isFormula ? 'Formula (e.g. x²+2x=0)' : 'Type text...'}
                className="px-2 py-1 text-xs border border-slate-300 rounded w-44"
              />
              <button type="button" onClick={handleCommitText} className="px-2 py-1 bg-blue-700 text-white text-xs font-bold rounded cursor-pointer">
                Add
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Multi-page bar */}
      <div className="bg-white border-t border-slate-200 px-3 py-2 flex items-center gap-1.5 overflow-x-auto">
        {pages.map((pg) => (
          <button
            key={pg.id}
            type="button"
            onClick={() => onActivePageChange(pg.id)}
            className={`px-3 py-1 rounded-lg border text-xs font-semibold shrink-0 cursor-pointer ${
              pg.id === activePage?.id
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            {pg.title}
          </button>
        ))}
        {isHost && (
          <button
            type="button"
            onClick={handleAddPage}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50 text-blue-800 text-xs font-semibold shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Page</span>
          </button>
        )}
      </div>
    </div>
  );
};
