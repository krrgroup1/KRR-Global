import React, { useMemo, useState } from 'react';
import { Check, Layers, Search, X } from 'lucide-react';

export interface ClassLevelOption {
  id: string;
  name: string;
  code?: string;
  educationLevelCode: 'nursery' | 'primary' | 'secondary';
  sequence?: number;
}

export interface ClassSectionOption {
  id: string;
  name: string;
  classLevelId: string;
}

export interface InterrelatedClassSelection {
  educationLevelCode: 'nursery' | 'primary' | 'secondary';
  classLevelId: string;
  classLevelName: string;
  classSectionId: string;
  classSectionName: string;
}

interface InterrelatedClassPickerProps {
  classLevels: Array<any>;
  sections?: Array<any>;
  selectedLevel?: string;
  selectedClassId?: string;
  selectedSectionId?: string;
  onSelect: (selection: InterrelatedClassSelection) => void;
  allowAllClassesOption?: boolean;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
}

const LEVEL_META: Record<'nursery' | 'primary' | 'secondary', { label: string; fr: string; badge: string; ring: string }> = {
  nursery: {
    label: 'Nursery',
    fr: 'Maternelle',
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    ring: 'border-amber-400 bg-amber-50/60',
  },
  primary: {
    label: 'Primary',
    fr: 'Primaire',
    badge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    ring: 'border-emerald-400 bg-emerald-50/60',
  },
  secondary: {
    label: 'Secondary',
    fr: 'Secondaire',
    badge: 'bg-blue-50 text-blue-800 border-blue-200',
    ring: 'border-blue-400 bg-blue-50/60',
  },
};

function normalizeLevel(raw: any): 'nursery' | 'primary' | 'secondary' {
  const s = String(raw || '').toLowerCase();
  if (s.includes('nurs') || s.includes('mater')) return 'nursery';
  if (s.includes('prim')) return 'primary';
  return 'secondary';
}

export function normalizeClassLevels(rows: Array<any>): ClassLevelOption[] {
  return (rows || []).map((r) => ({
    id: String(r.id),
    name: String(r.name || r.code || 'Class'),
    code: r.code ? String(r.code) : undefined,
    educationLevelCode: normalizeLevel(r.education_level_code ?? r.educationLevelCode ?? r.levelCode ?? r.level),
    sequence: Number(r.sequence ?? r.sort_order ?? 0),
  }));
}

export function normalizeSections(rows: Array<any>): ClassSectionOption[] {
  return (rows || []).map((r) => ({
    id: String(r.id),
    name: String(r.name || r.code || 'Section'),
    classLevelId: String(r.class_level_id ?? r.classLevelId ?? ''),
  }));
}

export const InterrelatedClassPicker: React.FC<InterrelatedClassPickerProps> = ({
  classLevels,
  sections = [],
  selectedLevel = 'secondary',
  selectedClassId = '',
  selectedSectionId = '',
  onSelect,
  allowAllClassesOption = true,
  label = 'Class & Level (Nursery / Primary / Secondary)',
  placeholder = 'Select any class across Nursery, Primary & Secondary...',
  disabled = false,
}) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [filterLevel, setFilterLevel] = useState<'all' | 'nursery' | 'primary' | 'secondary'>('all');

  const normalizedClasses = useMemo(() => normalizeClassLevels(classLevels), [classLevels]);
  const normalizedSections = useMemo(() => normalizeSections(sections), [sections]);

  const sectionsByClass = useMemo(() => {
    const map = new Map<string, ClassSectionOption[]>();
    for (const sec of normalizedSections) {
      if (!sec.classLevelId) continue;
      const list = map.get(sec.classLevelId) || [];
      list.push(sec);
      map.set(sec.classLevelId, list);
    }
    return map;
  }, [normalizedSections]);

  const selectedClass = normalizedClasses.find((c) => c.id === selectedClassId);
  const selectedSection = normalizedSections.find((s) => s.id === selectedSectionId);
  const displayLevel = selectedClass ? selectedClass.educationLevelCode : normalizeLevel(selectedLevel);
  const meta = LEVEL_META[displayLevel];

  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();
    const order: Array<'nursery' | 'primary' | 'secondary'> = ['nursery', 'primary', 'secondary'];
    return order
      .filter((lvl) => filterLevel === 'all' || filterLevel === lvl)
      .map((lvl) => {
        const items = normalizedClasses
          .filter((c) => c.educationLevelCode === lvl)
          .filter((c) => {
            if (!q) return true;
            if (c.name.toLowerCase().includes(q) || lvl.includes(q) || LEVEL_META[lvl].fr.toLowerCase().includes(q)) return true;
            return (sectionsByClass.get(c.id) || []).some((sec) => sec.name.toLowerCase().includes(q));
          })
          .sort((a, b) => (a.sequence || 0) - (b.sequence || 0) || a.name.localeCompare(b.name));
        return { level: lvl, items };
      });
  }, [normalizedClasses, sectionsByClass, search, filterLevel]);

  const handlePick = (cls: ClassLevelOption | null, sec: ClassSectionOption | null, fallbackLevel?: 'nursery' | 'primary' | 'secondary') => {
    onSelect({
      educationLevelCode: cls ? cls.educationLevelCode : fallbackLevel || normalizeLevel(selectedLevel),
      classLevelId: cls ? cls.id : '',
      classLevelName: cls ? cls.name : '',
      classSectionId: sec ? sec.id : '',
      classSectionName: sec ? sec.name : '',
    });
    setOpen(false);
    setSearch('');
  };

  return (
    <div className="space-y-1">
      {label && <div className="text-xs font-semibold text-slate-700">{label}</div>}
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 bg-white hover:border-blue-400 hover:bg-slate-50 text-left flex items-center justify-between gap-2 transition cursor-pointer disabled:opacity-60"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase shrink-0 ${meta.badge}`}>
            {meta.label}
          </span>
          <span className="text-sm font-medium text-slate-900 truncate">
            {selectedClass
              ? `${selectedClass.name}${selectedSection ? ` — ${selectedSection.name}` : ''}`
              : allowAllClassesOption
              ? `All ${meta.label} Classes`
              : placeholder}
          </span>
        </div>
        <Layers className="w-4 h-4 text-slate-400 shrink-0" />
      </button>

      {open && (
        <div className="fixed inset-0 z-[70] bg-slate-950/60 flex items-center justify-center p-4" onClick={() => setOpen(false)}>
          <div
            className="bg-white rounded-2xl max-w-3xl w-full max-h-[85vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Select Class Across All Levels</h3>
                <p className="text-xs text-slate-500">Nursery, Primary, and Secondary classes are linked together — click any class or stream below.</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 py-3 border-b border-slate-100 space-y-2.5 bg-slate-50">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search Nursery, Class 1, Form 3, Science, Art..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                  autoFocus
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {([
                  ['all', `All Levels (${normalizedClasses.length})`],
                  ['nursery', `Nursery (${normalizedClasses.filter((c) => c.educationLevelCode === 'nursery').length})`],
                  ['primary', `Primary (${normalizedClasses.filter((c) => c.educationLevelCode === 'primary').length})`],
                  ['secondary', `Secondary (${normalizedClasses.filter((c) => c.educationLevelCode === 'secondary').length})`],
                ] as const).map(([id, text]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFilterLevel(id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                      filterLevel === id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {text}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 flex-1">
              {grouped.map(({ level, items }) => {
                const lm = LEVEL_META[level];
                return (
                  <div key={level} className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className={`px-2.5 py-0.5 rounded border text-[11px] font-bold uppercase ${lm.badge}`}>
                          {lm.label} / {lm.fr}
                        </span>
                        <span className="text-xs text-slate-500">{items.length} classes</span>
                      </div>
                      {allowAllClassesOption && (
                        <button
                          type="button"
                          onClick={() => handlePick(null, null, level)}
                          className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                        >
                          Use all {lm.label} classes
                        </button>
                      )}
                    </div>

                    {items.length === 0 ? (
                      <div className="text-xs text-slate-400 italic py-2 px-3 rounded-lg bg-slate-50 border border-dashed border-slate-200">
                        No {lm.label.toLowerCase()} classes match your filter.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {items.map((cls) => {
                          const clsSections = sectionsByClass.get(cls.id) || [];
                          const isClsSelected = selectedClassId === cls.id;
                          return (
                            <div
                              key={cls.id}
                              className={`rounded-xl border p-3 transition ${
                                isClsSelected ? lm.ring : 'border-slate-200 hover:border-slate-400 bg-white'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => handlePick(cls, null)}
                                className="w-full text-left flex items-center justify-between gap-2 cursor-pointer"
                              >
                                <span className="text-sm font-bold text-slate-900">{cls.name}</span>
                                {isClsSelected && !selectedSectionId && (
                                  <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                                )}
                              </button>
                              {clsSections.length > 0 && (
                                <div className="flex flex-wrap gap-1.5 mt-2 pt-2 border-t border-slate-100">
                                  {clsSections.map((sec) => {
                                    const activeSec = isClsSelected && selectedSectionId === sec.id;
                                    return (
                                      <button
                                        key={sec.id}
                                        type="button"
                                        onClick={() => handlePick(cls, sec)}
                                        className={`px-2 py-0.5 rounded text-[11px] font-semibold border cursor-pointer ${
                                          activeSec
                                            ? 'bg-slate-900 text-white border-slate-900'
                                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-200'
                                        }`}
                                      >
                                        {sec.name}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
