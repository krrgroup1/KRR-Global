export type WorkflowType =
  | 'admissions'
  | 'grade_approval'
  | 'fee_clearance'
  | 'discipline_escalation'
  | 'student_promotion';

export interface WorkflowState {
  id: string;
  name: string;
  color: string; // e.g. '#3b82f6'
  isInitial?: boolean;
  isFinal?: boolean;
  allowedRolesToView: string[];
}

export interface WorkflowTransition {
  id: string;
  name: string;
  fromStateId: string;
  toStateId: string;
  requiredRole: string[];
  requiresComment?: boolean;
  automatedActions?: {
    sendNotification?: boolean;
    notificationTemplateId?: string;
    updateRecordStatus?: string;
  };
}

export interface WorkflowDefinition {
  id: string;
  schoolId: string;
  type: WorkflowType;
  name: string;
  description: string;
  isActive: boolean;
  states: WorkflowState[];
  transitions: WorkflowTransition[];
  updatedAt: string;
}

export interface WorkflowInstance {
  id: string;
  schoolId: string;
  workflowDefinitionId: string;
  entityType: string;
  entityId: string;
  currentStateId: string;
  history: {
    transitionId: string;
    fromStateId: string;
    toStateId: string;
    performedByUserId: string;
    performedByName: string;
    comment?: string;
    timestamp: string;
  }[];
}
