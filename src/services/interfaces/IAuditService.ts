import { AuditLogEntry } from '../../types/index.ts';

export interface IAuditService {
  log(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): AuditLogEntry | Promise<AuditLogEntry>;
  getLogsForSchool(schoolId: string, limit?: number): Promise<AuditLogEntry[]> | AuditLogEntry[];
  getAllLogs(limit?: number): Promise<AuditLogEntry[]> | AuditLogEntry[];
  subscribe(listener: (logs: AuditLogEntry[]) => void): () => void;
}
