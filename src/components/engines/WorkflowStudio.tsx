import React, { useState } from 'react';
import { useTenant } from '../../context/TenantContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { useEngine } from '../../context/EngineContext.tsx';
import { WorkflowEngine } from '../../engine/workflow/WorkflowEngine.ts';
import { WorkflowDefinition, WorkflowInstance, WorkflowTransition } from '../../types/index.ts';
import { GitFork, ArrowRight, Play, CheckCircle2, AlertTriangle, ShieldCheck, Plus, Sparkles } from 'lucide-react';

export const WorkflowStudio: React.FC = () => {
  const { workflows } = useEngine();
  const { activeRole, currentUser } = useAuth();

  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string>(
    workflows[0]?.id || 'wf_admissions_oakridge'
  );

  const selectedWorkflow =
    workflows.find((w) => w.id === selectedWorkflowId) || workflows[0];

  // Interactive Live Simulator State
  const [simulatorInstance, setSimulatorInstance] = useState<WorkflowInstance>({
    id: 'inst_demo_01',
    schoolId: selectedWorkflow?.schoolId || 'sch_oakridge',
    workflowDefinitionId: selectedWorkflow?.id || 'wf_admissions_oakridge',
    entityType: 'admission_applicant',
    entityId: 'app_2025_998',
    currentStateId: selectedWorkflow?.states[0]?.id || 'st_submitted',
    history: [
      {
        transitionId: 'initial',
        fromStateId: 'none',
        toStateId: selectedWorkflow?.states[0]?.id || 'st_submitted',
        performedByUserId: currentUser.id,
        performedByName: currentUser.displayName,
        comment: 'Online application submitted by parent portal',
        timestamp: new Date().toISOString(),
      },
    ],
  });

  const [commentInput, setCommentInput] = useState('');
  const [lastActionMessage, setLastActionMessage] = useState<string | null>(null);

  // Sync simulator if selected workflow changes
  React.useEffect(() => {
    if (selectedWorkflow) {
      setSimulatorInstance({
        id: `inst_${selectedWorkflow.id}_${Date.now().toString(36)}`,
        schoolId: selectedWorkflow.schoolId,
        workflowDefinitionId: selectedWorkflow.id,
        entityType: selectedWorkflow.type,
        entityId: 'simulated_record_01',
        currentStateId: selectedWorkflow.states[0]?.id || 'st_submitted',
        history: [
          {
            transitionId: 'init',
            fromStateId: 'none',
            toStateId: selectedWorkflow.states[0]?.id || 'st_submitted',
            performedByUserId: currentUser.id,
            performedByName: currentUser.displayName,
            comment: 'Instance initialized in entry state',
            timestamp: new Date().toISOString(),
          },
        ],
      });
      setLastActionMessage(null);
    }
  }, [selectedWorkflow?.id]);

  if (!selectedWorkflow) {
    return <div className="p-8 text-center text-slate-500">No workflows configured.</div>;
  }

  const currentState = selectedWorkflow.states.find((s) => s.id === simulatorInstance.currentStateId);
  const availableTransitions = WorkflowEngine.getAvailableTransitions(
    selectedWorkflow,
    simulatorInstance,
    activeRole
  );

  const handleExecuteTransition = (transition: WorkflowTransition) => {
    const result = WorkflowEngine.executeTransition(
      selectedWorkflow,
      simulatorInstance,
      transition.id,
      {
        userId: currentUser.id,
        displayName: currentUser.displayName,
        role: activeRole,
      },
      commentInput || `Transitioned via ${transition.name}`
    );

    if (result.success) {
      setSimulatorInstance(result.updatedInstance);
      setCommentInput('');
      setLastActionMessage(
        `Transition '${transition.name}' executed successfully! New state: ${
          selectedWorkflow.states.find((s) => s.id === transition.toStateId)?.name
        }`
      );
    } else {
      setLastActionMessage(`Blocked: ${result.error}`);
    }
  };

  const handleResetSimulator = () => {
    setSimulatorInstance({
      ...simulatorInstance,
      currentStateId: selectedWorkflow.states[0]?.id || 'st_submitted',
      history: [
        {
          transitionId: 'reset',
          fromStateId: 'none',
          toStateId: selectedWorkflow.states[0]?.id || 'st_submitted',
          performedByUserId: currentUser.id,
          performedByName: currentUser.displayName,
          comment: 'Simulator reset to starting state',
          timestamp: new Date().toISOString(),
        },
      ],
    });
    setLastActionMessage('Workflow simulator reset.');
  };

  return (
    <div className="space-y-6 p-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="inline-flex items-center space-x-2 text-xs font-bold uppercase tracking-wider text-blue-600 mb-1">
            <GitFork className="w-4 h-4" />
            <span>Workflow Engine • Engine 3</span>
          </div>
          <h2 className="text-xl font-bold text-slate-900">Deterministic Finite State Machine Studio</h2>
          <p className="text-xs text-slate-500">
            Define discrete operational states, role-gated transitions, and automated notification triggers.
          </p>
        </div>

        {/* Workflow Switcher */}
        <div className="flex items-center space-x-2 bg-slate-100 p-1.5 rounded-lg border border-slate-200">
          <span className="text-xs text-slate-500 font-semibold pl-1">Workflow:</span>
          <select
            value={selectedWorkflowId}
            onChange={(e) => setSelectedWorkflowId(e.target.value)}
            className="bg-transparent text-xs font-bold text-slate-900 focus:outline-hidden cursor-pointer"
          >
            {workflows.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Visual State Machine Flow */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            Workflow States & Pipeline Structure: {selectedWorkflow.name}
          </h3>
          <span className="text-xs text-slate-500">
            {selectedWorkflow.states.length} States • {selectedWorkflow.transitions.length} Transitions
          </span>
        </div>

        {/* State nodes visualization */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 pt-2">
          {selectedWorkflow.states.map((state, idx) => {
            const isCurrentSimState = simulatorInstance.currentStateId === state.id;
            return (
              <div
                key={state.id}
                className={`p-3 rounded-lg border text-center transition-all ${
                  isCurrentSimState
                    ? 'ring-2 ring-blue-500 border-blue-600 bg-blue-50/70 shadow-sm'
                    : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div
                  className="w-3 h-3 rounded-full mx-auto mb-2"
                  style={{ backgroundColor: state.color }}
                />
                <div className="text-[11px] font-bold text-slate-900 line-clamp-2 min-h-[32px] flex items-center justify-center">
                  {state.name}
                </div>
                <div className="mt-2 text-[9px] font-mono text-slate-400">
                  {state.isInitial ? '● START' : state.isFinal ? '■ TERMINAL' : `STEP ${idx + 1}`}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Interactive Workflow Execution Simulator */}
      <div className="bg-slate-900 text-white rounded-xl p-6 shadow-lg border border-slate-800 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center space-x-2">
            <Play className="w-5 h-5 text-emerald-400" />
            <h3 className="text-sm font-bold text-white">
              Interactive State Machine Execution Simulator
            </h3>
          </div>
          <button
            type="button"
            onClick={handleResetSimulator}
            className="text-xs text-slate-400 hover:text-white px-2.5 py-1 bg-slate-800 rounded border border-slate-700 transition-colors"
          >
            Reset Simulator
          </button>
        </div>

        {/* Current State & Role Context */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-slate-950/60 p-4 rounded-lg border border-slate-800">
          <div>
            <span className="text-[10px] uppercase text-slate-400 font-semibold block">
              Current Simulated State
            </span>
            <div className="flex items-center space-x-2 mt-1">
              <div
                className="w-3 h-3 rounded-full"
                style={{ backgroundColor: currentState?.color || '#3b82f6' }}
              />
              <span className="font-bold text-sm text-white">{currentState?.name}</span>
            </div>
          </div>

          <div>
            <span className="text-[10px] uppercase text-slate-400 font-semibold block">
              Active Acting User Role
            </span>
            <div className="flex items-center space-x-2 mt-1">
              <ShieldCheck className="w-4 h-4 text-indigo-400" />
              <span className="font-bold text-sm text-indigo-300 capitalize">
                {activeRole.replace('_', ' ')}
              </span>
            </div>
          </div>

          <div>
            <span className="text-[10px] uppercase text-slate-400 font-semibold block">
              Role Authority Status
            </span>
            <div className="text-xs text-emerald-400 font-medium mt-1">
              {availableTransitions.length > 0
                ? `${availableTransitions.length} Transitions Authorized`
                : 'No Outgoing Actions for Role'}
            </div>
          </div>
        </div>

        {/* Transition Action Buttons */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-300">
            Available State Transitions for Role ({activeRole}):
          </label>

          {availableTransitions.length === 0 ? (
            <div className="p-4 bg-slate-800/60 rounded-lg border border-slate-700 text-xs text-slate-400 text-center">
              No authorized transitions from "{currentState?.name}" for role '{activeRole}'. Switch roles in the top bar to simulate another staff perspective.
            </div>
          ) : (
            <div className="flex flex-wrap gap-2.5">
              {availableTransitions.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleExecuteTransition(t)}
                  className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-lg shadow-xs transition-all flex items-center space-x-2 border border-blue-400/30 cursor-pointer"
                >
                  <span>{t.name}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Transition Comment Input */}
        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-1">
            Optional Audit Comment / Justification Note:
          </label>
          <input
            type="text"
            placeholder="e.g. Candidate scored 92% on Mathematics aptitude test..."
            value={commentInput}
            onChange={(e) => setCommentInput(e.target.value)}
            className="w-full text-xs px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
          />
        </div>

        {/* Last Action Notification */}
        {lastActionMessage && (
          <div className="p-3 bg-emerald-950/60 border border-emerald-800/80 rounded-lg text-xs text-emerald-300 flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{lastActionMessage}</span>
          </div>
        )}

        {/* Immutable Transition History Trail */}
        <div className="space-y-2 pt-2 border-t border-slate-800">
          <span className="text-xs font-bold text-slate-300">
            Immutable Instance Transition Audit Trail
          </span>
          <div className="space-y-1.5 max-h-36 overflow-y-auto">
            {simulatorInstance.history.map((h, idx) => (
              <div
                key={idx}
                className="text-[11px] bg-slate-950 p-2.5 rounded border border-slate-800 flex items-center justify-between text-slate-400"
              >
                <div>
                  <strong className="text-slate-200">{h.performedByName}:</strong> {h.comment}
                </div>
                <div className="text-[10px] font-mono text-slate-500">
                  {new Date(h.timestamp).toLocaleTimeString()}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
