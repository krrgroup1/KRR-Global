import React, { createContext, useContext, useState, useEffect } from 'react';
import {
  WorkflowDefinition,
  DocumentTemplate,
  MessageTemplate,
  AuditLogEntry,
  StudentProfile,
  StudentSubjectResult,
  StudentInvoice,
  AcademicYear,
  AcademicTerm,
  ClassLevel,
  ClassSection,
  Subject,
} from '../types/index.ts';
import { CoreDataEngine } from '../engine/core/CoreDataEngine.ts';
import { AuditLogger } from '../services/integrations/auditService.ts';
import { IntegrationRegistry } from '../services/integrations/registry.ts';
import { useTenant } from './TenantContext.tsx';
import { useAuth } from './AuthContext.tsx';

interface EngineContextType {
  workflows: WorkflowDefinition[];
  templates: DocumentTemplate[];
  messageTemplates: MessageTemplate[];
  auditLogs: AuditLogEntry[];
  students: StudentProfile[];
  academicYears: AcademicYear[];
  academicTerms: AcademicTerm[];
  classLevels: ClassLevel[];
  classSections: ClassSection[];
  subjects: Subject[];
  invoices: StudentInvoice[];
  integrationRegistry: IntegrationRegistry;
  refreshData: () => void;
  getStudentResults: (studentId: string) => StudentSubjectResult[];
}

const EngineContext = createContext<EngineContextType | undefined>(undefined);

export const EngineProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentSchool } = useTenant();
  const dataEngine = CoreDataEngine.getInstance();
  const auditLogger = AuditLogger.getInstance();
  const integrationRegistry = IntegrationRegistry.getInstance();

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const unsubscribe = auditLogger.subscribe((logs) => {
      setAuditLogs(logs);
    });
    return unsubscribe;
  }, []);

  const refreshData = () => {
    setVersion((v) => v + 1);
  };

  const schoolId = currentSchool?.id || '';

  const workflows = dataEngine.getWorkflows(schoolId);
  const templates = dataEngine.getTemplates(schoolId);
  const messageTemplates = dataEngine.getMessageTemplates(schoolId);
  const students = dataEngine.getStudents(schoolId);
  const academicYears = dataEngine.getAcademicYears(schoolId);
  const academicTerms = dataEngine.getAcademicTerms(schoolId);
  const classLevels = dataEngine.getClassLevels(schoolId);
  const classSections = dataEngine.getClassSections(schoolId);
  const subjects = dataEngine.getSubjects(schoolId);
  const invoices = dataEngine.getInvoices(schoolId);

  const getStudentResults = (studentId: string) => {
    return dataEngine.getStudentResults(schoolId, studentId);
  };

  return (
    <EngineContext.Provider
      value={{
        workflows,
        templates,
        messageTemplates,
        auditLogs: auditLogs.filter((l) => l.schoolId === schoolId || !l.schoolId),
        students,
        academicYears,
        academicTerms,
        classLevels,
        classSections,
        subjects,
        invoices,
        integrationRegistry,
        refreshData,
        getStudentResults,
      }}
    >
      {children}
    </EngineContext.Provider>
  );
};

export const useEngine = () => {
  const context = useContext(EngineContext);
  if (!context) {
    throw new Error('useEngine must be used within an EngineProvider');
  }
  return context;
};
