import { collection, addDoc, getDocs, query, where, orderBy, limit } from 'firebase/firestore';
import { AuditLogEntry } from '../types/index.ts';
import { firebaseClient } from '../services/firebase/firebaseClient.ts';
import { logger } from '../services/logging/LoggerService.ts';

export class AuditLogRepository {
  private localLogs: AuditLogEntry[] = [];

  public async logEvent(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): Promise<AuditLogEntry> {
    const fullEntry: AuditLogEntry = {
      ...entry,
      id: `audit_${Date.now()}_${Math.random().toString(36).substring(7)}`,
      timestamp: new Date().toISOString(),
    };

    this.localLogs.unshift(fullEntry);
    if (this.localLogs.length > 500) {
      this.localLogs = this.localLogs.slice(0, 500);
    }

    const db = firebaseClient.getFirestoreInstance();
    if (db) {
      try {
        await addDoc(collection(db, 'auditLogs'), fullEntry);
      } catch (err: any) {
        logger.error('AuditLogRepository', 'Failed to push audit log to Firestore', err);
      }
    }

    return fullEntry;
  }

  public async getLogsForSchool(schoolId: string, limitCount = 50): Promise<AuditLogEntry[]> {
    const db = firebaseClient.getFirestoreInstance();
    if (!db) {
      return this.localLogs.filter((l) => l.schoolId === schoolId).slice(0, limitCount);
    }

    try {
      const q = query(
        collection(db, 'auditLogs'),
        where('schoolId', '==', schoolId),
        orderBy('timestamp', 'desc'),
        limit(limitCount)
      );
      const snap = await getDocs(q);
      if (snap.empty) {
        return this.localLogs.filter((l) => l.schoolId === schoolId).slice(0, limitCount);
      }
      return snap.docs.map((d) => ({ ...(d.data() as AuditLogEntry), id: d.id }));
    } catch (err: any) {
      logger.warn('AuditLogRepository', `Error reading audit logs for school ${schoolId}`, { error: err.message });
      return this.localLogs.filter((l) => l.schoolId === schoolId).slice(0, limitCount);
    }
  }

  public async getAllLogs(limitCount = 100): Promise<AuditLogEntry[]> {
    const db = firebaseClient.getFirestoreInstance();
    if (!db) {
      return this.localLogs.slice(0, limitCount);
    }

    try {
      const q = query(collection(db, 'auditLogs'), orderBy('timestamp', 'desc'), limit(limitCount));
      const snap = await getDocs(q);
      if (snap.empty) return this.localLogs.slice(0, limitCount);
      return snap.docs.map((d) => ({ ...(d.data() as AuditLogEntry), id: d.id }));
    } catch (err: any) {
      return this.localLogs.slice(0, limitCount);
    }
  }
}

export const auditLogRepository = new AuditLogRepository();
