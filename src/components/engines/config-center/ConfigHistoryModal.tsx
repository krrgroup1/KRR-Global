import React, { useState } from 'react';
import { ConfigVersionSnapshot } from '../../../types/configComprehensive.ts';
import { History, X, RotateCcw, CheckCircle2, Calendar, User, ArrowRight } from 'lucide-react';

interface ConfigHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  history: ConfigVersionSnapshot[];
  currentVersion: number;
  onRollback: (versionNumber: number) => Promise<void>;
}

export const ConfigHistoryModal: React.FC<ConfigHistoryModalProps> = ({
  isOpen,
  onClose,
  history,
  currentVersion,
  onRollback,
}) => {
  const [selectedSnapshot, setSelectedSnapshot] = useState<ConfigVersionSnapshot | null>(
    history[0] || null
  );
  const [isRollingBack, setIsRollingBack] = useState(false);

  if (!isOpen) return null;

  const handleRollback = async (version: number) => {
    if (confirm(`Are you sure you want to rollback to Configuration v${version}? This will create a new published version reflecting this snapshot.`)) {
      setIsRollingBack(true);
      try {
        await onRollback(version);
        onClose();
      } catch (err: any) {
        alert(`Rollback failed: ${err.message}`);
      } finally {
        setIsRollingBack(false);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Configuration Version History</h3>
              <p className="text-xs text-slate-500">Immutable ledger of published school configuration snapshots</p>
            </div>
          </div>
          <button
            onClick={onClose}
            type="button"
            className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body (Master / Detail) */}
        <div className="flex-1 grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200 overflow-hidden">
          {/* Version List */}
          <div className="p-4 overflow-y-auto space-y-2 max-h-[60vh]">
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider px-2 mb-1">
              Snapshots ({history.length})
            </div>
            {history.map((snapshot) => {
              const isCurrent = snapshot.version === currentVersion;
              const isSelected = selectedSnapshot?.version === snapshot.version;

              return (
                <button
                  key={snapshot.id}
                  onClick={() => setSelectedSnapshot(snapshot)}
                  className={`w-full text-left p-3 rounded-xl border transition-all text-xs ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-50/50 ring-1 ring-indigo-500'
                      : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="font-bold text-slate-900 flex items-center space-x-1.5">
                      <span>v{snapshot.version}</span>
                      {isCurrent && (
                        <span className="text-[10px] bg-emerald-100 text-emerald-700 px-1.5 py-0.2 rounded font-semibold">
                          Active Live
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {new Date(snapshot.publishedAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 line-clamp-1 mt-1 font-medium">
                    {snapshot.changeSummary || 'Configuration update'}
                  </p>
                  <div className="text-[10px] text-slate-400 mt-1 flex items-center space-x-1">
                    <User className="w-3 h-3" />
                    <span>{snapshot.publishedBy}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Snapshot Inspector */}
          <div className="md:col-span-2 p-6 overflow-y-auto max-h-[60vh] bg-slate-50/50 space-y-4">
            {selectedSnapshot ? (
              <div className="space-y-5">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-extrabold text-slate-900 flex items-center space-x-2">
                      <span>Snapshot v{selectedSnapshot.version}</span>
                      {selectedSnapshot.version === currentVersion ? (
                        <span className="text-xs bg-emerald-100 text-emerald-800 font-semibold px-2 py-0.5 rounded-full flex items-center space-x-1">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Currently Published</span>
                        </span>
                      ) : (
                        <span className="text-xs bg-slate-100 text-slate-600 font-medium px-2 py-0.5 rounded-full">
                          Historical
                        </span>
                      )}
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">{selectedSnapshot.changeSummary}</p>
                  </div>

                  {selectedSnapshot.version !== currentVersion && (
                    <button
                      onClick={() => handleRollback(selectedSnapshot.version)}
                      disabled={isRollingBack}
                      type="button"
                      className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 shadow-xs transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{isRollingBack ? 'Restoring...' : `Rollback to v${selectedSnapshot.version}`}</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs bg-white p-3.5 rounded-xl border border-slate-200">
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-bold">Published At</span>
                    <span className="font-semibold text-slate-800">
                      {new Date(selectedSnapshot.publishedAt).toLocaleString()}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-bold">Published By</span>
                    <span className="font-semibold text-slate-800">{selectedSnapshot.publishedBy}</span>
                  </div>
                </div>

                {/* Key Settings in this snapshot */}
                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                    Snapshot Highlights
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="p-3 bg-white rounded-xl border border-slate-200">
                      <div className="text-slate-400 text-[10px] font-bold uppercase">Curriculum Framework</div>
                      <div className="font-bold text-slate-800 mt-0.5 uppercase">
                        {selectedSnapshot.config.academic_structure?.curriculumType?.replace('_', ' ') || 'Standard K12'}
                      </div>
                    </div>
                    <div className="p-3 bg-white rounded-xl border border-slate-200">
                      <div className="text-slate-400 text-[10px] font-bold uppercase">Active Grading Scale</div>
                      <div className="font-bold text-slate-800 mt-0.5">
                        {selectedSnapshot.config.grading?.activeGradingScaleId || 'Standard Scale'}
                      </div>
                    </div>
                    <div className="p-3 bg-white rounded-xl border border-slate-200">
                      <div className="text-slate-400 text-[10px] font-bold uppercase">Fee Currency</div>
                      <div className="font-bold text-slate-800 mt-0.5">
                        {selectedSnapshot.config.fees?.currency || 'XAF'} ({selectedSnapshot.config.fees?.currencySymbol || 'FCFA'})
                      </div>
                    </div>
                    <div className="p-3 bg-white rounded-xl border border-slate-200">
                      <div className="text-slate-400 text-[10px] font-bold uppercase">Active Payment Gateway</div>
                      <div className="font-bold text-slate-800 mt-0.5 uppercase">
                        {selectedSnapshot.config.payments?.defaultGateway || 'Stripe'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-center py-12 text-slate-400 text-xs">Select a version from the left panel.</div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-end px-6 py-3 border-t border-slate-200 bg-slate-50">
          <button
            onClick={onClose}
            type="button"
            className="px-4 py-2 text-xs font-semibold bg-slate-800 hover:bg-slate-900 text-white rounded-lg transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
