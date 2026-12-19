import { AuditLogEntry } from '../../types/index.ts';
import { IAuditService } from '../interfaces/IAuditService.ts';

export class AuditLogger implements IAuditService {
  private static instance: AuditLogger;
  private logs: AuditLogEntry[] = [];
  private listeners: ((logs: AuditLogEntry[]) => void)[] = [];

  private constructor() {}

  public static getInstance(): AuditLogger {
    if (!AuditLogger.instance) {
      AuditLogger.instance = new AuditLogger();
    }
    return AuditLogger.instance;
  }

  public log(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): AuditLogEntry {
    const newLog: AuditLogEntry = {
      ...entry,
      id: `audit_${Date.now()}_${Math.random().toString(36).substring(7)}`,
      timestamp: new Date().toISOString(),
    };
    // Immutable log record prepended
    this.logs.unshift(newLog);
    this.notify();
    return newLog;
  }

  public getLogsForSchool(schoolId: string, limit = 100): AuditLogEntry[] {
    return this.logs.filter((log) => log.schoolId === schoolId).slice(0, limit);
  }

  public getAllLogs(limit = 100): AuditLogEntry[] {
    return this.logs.slice(0, limit);
  }

  public subscribe(listener: (logs: AuditLogEntry[]) => void): () => void {
    this.listeners.push(listener);
    listener(this.logs);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify() {
    for (const listener of this.listeners) {
      listener([...this.logs]);
    }
  }
}
