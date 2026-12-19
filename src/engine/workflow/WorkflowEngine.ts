import {
  WorkflowDefinition,
  WorkflowInstance,
  WorkflowTransition,
  UserRole,
} from '../../types/index.ts';

export class WorkflowEngine {
  /**
   * Validates if a transition is allowable given the current state and user role.
   */
  public static canExecuteTransition(
    definition: WorkflowDefinition,
    instance: WorkflowInstance,
    transitionId: string,
    userRole: UserRole
  ): { allowed: boolean; reason?: string; transition?: WorkflowTransition } {
    if (!definition.isActive) {
      return { allowed: false, reason: 'Workflow definition is disabled.' };
    }

    const transition = definition.transitions.find((t) => t.id === transitionId);
    if (!transition) {
      return { allowed: false, reason: 'Transition does not exist.' };
    }

    if (transition.fromStateId !== instance.currentStateId) {
      return {
        allowed: false,
        reason: `Cannot transition from state '${instance.currentStateId}'. Expected state is '${transition.fromStateId}'.`,
      };
    }

    const hasRole =
      userRole === 'super_admin' ||
      transition.requiredRole.includes(userRole) ||
      transition.requiredRole.includes('*');

    if (!hasRole) {
      return {
        allowed: false,
        reason: `Role '${userRole}' is not authorized to trigger transition '${transition.name}'.`,
      };
    }

    return { allowed: true, transition };
  }

  /**
   * Executes a workflow transition and returns the updated instance state.
   */
  public static executeTransition(
    definition: WorkflowDefinition,
    instance: WorkflowInstance,
    transitionId: string,
    actor: { userId: string; displayName: string; role: UserRole },
    comment?: string
  ): {
    success: boolean;
    updatedInstance: WorkflowInstance;
    automatedActions?: WorkflowTransition['automatedActions'];
    error?: string;
  } {
    const check = this.canExecuteTransition(definition, instance, transitionId, actor.role);
    if (!check.allowed || !check.transition) {
      return {
        success: false,
        updatedInstance: instance,
        error: check.reason,
      };
    }

    const transition = check.transition;

    const newHistoryEntry = {
      transitionId: transition.id,
      fromStateId: instance.currentStateId,
      toStateId: transition.toStateId,
      performedByUserId: actor.userId,
      performedByName: actor.displayName,
      comment,
      timestamp: new Date().toISOString(),
    };

    const updatedInstance: WorkflowInstance = {
      ...instance,
      currentStateId: transition.toStateId,
      history: [...instance.history, newHistoryEntry],
    };

    return {
      success: true,
      updatedInstance,
      automatedActions: transition.automatedActions,
    };
  }

  /**
   * Returns all available outgoing transitions from current instance state.
   */
  public static getAvailableTransitions(
    definition: WorkflowDefinition,
    instance: WorkflowInstance,
    userRole: UserRole
  ): WorkflowTransition[] {
    return definition.transitions.filter((t) => {
      if (t.fromStateId !== instance.currentStateId) return false;
      return (
        userRole === 'super_admin' ||
        t.requiredRole.includes(userRole) ||
        t.requiredRole.includes('*')
      );
    });
  }
}
