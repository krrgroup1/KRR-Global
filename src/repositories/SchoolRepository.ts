import { doc, getDoc, getDocs, collection, setDoc } from 'firebase/firestore';
import { SchoolProfile } from '../types/index.ts';
import { firebaseClient } from '../services/firebase/firebaseClient.ts';
import { logger } from '../services/logging/LoggerService.ts';
import { INITIAL_SCHOOLS } from '../engine/core/CoreDataEngine.ts';

export class SchoolRepository {
  private localStore: Map<string, SchoolProfile> = new Map();

  constructor() {
    INITIAL_SCHOOLS.forEach((s) => this.localStore.set(s.id, s));
  }

  public async getAllSchools(): Promise<SchoolProfile[]> {
    const db = firebaseClient.getFirestoreInstance();
    if (!db) {
      return Array.from(this.localStore.values());
    }

    try {
      const snap = await getDocs(collection(db, 'schools'));
      if (snap.empty) {
        return Array.from(this.localStore.values());
      }
      return snap.docs.map((d) => ({ ...(d.data() as SchoolProfile), id: d.id }));
    } catch (err: any) {
      logger.warn('SchoolRepository', 'Using local school list due to Firestore read error', { error: err.message });
      return Array.from(this.localStore.values());
    }
  }

  public async getSchoolById(schoolId: string): Promise<SchoolProfile | null> {
    const db = firebaseClient.getFirestoreInstance();
    if (!db) {
      return this.localStore.get(schoolId) || null;
    }

    try {
      const snap = await getDoc(doc(db, 'schools', schoolId));
      if (!snap.exists()) {
        return this.localStore.get(schoolId) || null;
      }
      return { ...(snap.data() as SchoolProfile), id: snap.id };
    } catch (err: any) {
      logger.warn('SchoolRepository', `Error reading school ${schoolId} from Firestore`, { error: err.message });
      return this.localStore.get(schoolId) || null;
    }
  }

  public async saveSchool(school: SchoolProfile): Promise<SchoolProfile> {
    this.localStore.set(school.id, school);
    const db = firebaseClient.getFirestoreInstance();
    if (db) {
      try {
        await setDoc(doc(db, 'schools', school.id), school);
      } catch (err: any) {
        logger.error('SchoolRepository', `Failed to persist school ${school.id} to Firestore`, err);
      }
    }
    return school;
  }
}

export const schoolRepository = new SchoolRepository();
