import {
  Firestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  orderBy,
} from 'firebase/firestore';
import { IRepository, QueryOptions, TenantScopedEntity } from '../types/index.ts';
import { firebaseClient } from '../services/firebase/firebaseClient.ts';
import { PermissionError, TenantNotFoundError, FirebaseErrorWrapper } from '../types/errors.ts';
import { logger } from '../services/logging/LoggerService.ts';

export abstract class BaseFirestoreRepository<T extends TenantScopedEntity> implements IRepository<T> {
  protected collectionName: string;
  protected localFallbackStore: Map<string, T> = new Map();

  constructor(collectionName: string, initialData?: T[]) {
    this.collectionName = collectionName;
    if (initialData) {
      initialData.forEach((item) => this.localFallbackStore.set(item.id, item));
    }
  }

  protected getFirestore(): Firestore | null {
    return firebaseClient.getFirestoreInstance();
  }

  public async getById(schoolId: string, id: string): Promise<T | null> {
    const db = this.getFirestore();

    if (!db) {
      // Local fallback
      const item = this.localFallbackStore.get(id);
      if (!item) return null;
      if (item.schoolId !== schoolId) {
        throw new PermissionError(`Cross-tenant data access violation: Record belongs to different school.`, schoolId);
      }
      return item;
    }

    try {
      const docRef = doc(db, this.collectionName, id);
      const docSnap = await getDoc(docRef);

      if (!docSnap.exists()) return null;

      const data = docSnap.data() as T;
      if (data.schoolId !== schoolId) {
        logger.warn('BaseFirestoreRepository', `Blocked cross-tenant access attempt on ${this.collectionName}`, {
          requestedSchoolId: schoolId,
          recordSchoolId: data.schoolId,
          recordId: id,
        });
        throw new PermissionError(`Cross-tenant data access violation: Tenant isolation active.`, schoolId);
      }

      return { ...data, id: docSnap.id };
    } catch (err: any) {
      if (err instanceof PermissionError) throw err;
      logger.error('BaseFirestoreRepository', `Error fetching ${this.collectionName}/${id}`, err);
      throw new FirebaseErrorWrapper(err.message, err);
    }
  }

  public async listBySchool(schoolId: string, options?: QueryOptions): Promise<T[]> {
    const db = this.getFirestore();

    if (!db) {
      // Local fallback
      let items = Array.from(this.localFallbackStore.values()).filter((item) => item.schoolId === schoolId);
      if (options?.limitCount) {
        items = items.slice(0, options.limitCount);
      }
      return items;
    }

    try {
      const colRef = collection(db, this.collectionName);
      // Strictly scope to schoolId for multi-tenant isolation
      const constraints: any[] = [where('schoolId', '==', schoolId)];

      if (options?.filters) {
        for (const filter of options.filters) {
          constraints.push(where(filter.field, filter.operator as any, filter.value));
        }
      }

      if (options?.orderByField) {
        constraints.push(orderBy(options.orderByField, options.orderDirection || 'asc'));
      }

      if (options?.limitCount) {
        constraints.push(limit(options.limitCount));
      }

      const q = query(colRef, ...constraints);
      const querySnap = await getDocs(q);

      return querySnap.docs.map((docSnap) => ({
        ...(docSnap.data() as T),
        id: docSnap.id,
      }));
    } catch (err: any) {
      logger.error('BaseFirestoreRepository', `Error querying ${this.collectionName} for school ${schoolId}`, err);
      throw new FirebaseErrorWrapper(err.message, err);
    }
  }

  public async create(schoolId: string, item: T): Promise<T> {
    if (item.schoolId && item.schoolId !== schoolId) {
      throw new PermissionError(`Cannot create entity for school ${item.schoolId} under tenant ${schoolId}`);
    }

    const payload: T = {
      ...item,
      schoolId,
      createdAt: item.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const db = this.getFirestore();
    if (!db) {
      this.localFallbackStore.set(payload.id, payload);
      logger.debug('BaseFirestoreRepository', `Saved ${this.collectionName}/${payload.id} in local cache`);
      return payload;
    }

    try {
      const docRef = doc(db, this.collectionName, payload.id);
      await setDoc(docRef, payload);
      return payload;
    } catch (err: any) {
      logger.error('BaseFirestoreRepository', `Error creating document in ${this.collectionName}`, err);
      throw new FirebaseErrorWrapper(err.message, err);
    }
  }

  public async update(schoolId: string, id: string, updates: Partial<T>): Promise<T> {
    const existing = await this.getById(schoolId, id);
    if (!existing) {
      throw new TenantNotFoundError(`Entity ${id} not found under school ${schoolId}`);
    }

    const updated: T = {
      ...existing,
      ...updates,
      schoolId, // Ensure schoolId cannot be overwritten or hijacked
      updatedAt: new Date().toISOString(),
    };

    const db = this.getFirestore();
    if (!db) {
      this.localFallbackStore.set(id, updated);
      return updated;
    }

    try {
      const docRef = doc(db, this.collectionName, id);
      await updateDoc(docRef, updated as any);
      return updated;
    } catch (err: any) {
      logger.error('BaseFirestoreRepository', `Error updating document in ${this.collectionName}/${id}`, err);
      throw new FirebaseErrorWrapper(err.message, err);
    }
  }

  public async delete(schoolId: string, id: string): Promise<boolean> {
    const existing = await this.getById(schoolId, id);
    if (!existing) return false;

    const db = this.getFirestore();
    if (!db) {
      this.localFallbackStore.delete(id);
      return true;
    }

    try {
      const docRef = doc(db, this.collectionName, id);
      await deleteDoc(docRef);
      return true;
    } catch (err: any) {
      logger.error('BaseFirestoreRepository', `Error deleting ${this.collectionName}/${id}`, err);
      throw new FirebaseErrorWrapper(err.message, err);
    }
  }

  public async exists(schoolId: string, id: string): Promise<boolean> {
    const item = await this.getById(schoolId, id);
    return item !== null;
  }
}
