import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { getFirestore, Firestore, collection, getDocs, limit, query } from 'firebase/firestore';
import { getAuth, Auth } from 'firebase/auth';
import { getStorage, FirebaseStorage } from 'firebase/storage';
import { environment } from '../../config/environment.ts';
import { logger } from '../logging/LoggerService.ts';
import { FirebaseErrorWrapper } from '../../types/index.ts';

export interface FirebaseConnectionStatus {
  isInitialized: boolean;
  isConfigured: boolean;
  firestoreConnected: boolean;
  authConnected: boolean;
  projectId: string;
  lastCheckedAt: string;
  errorMessage?: string;
}

class FirebaseClientManager {
  private static instance: FirebaseClientManager;
  private app: FirebaseApp | null = null;
  private firestore: Firestore | null = null;
  private auth: Auth | null = null;
  private storage: FirebaseStorage | null = null;
  private isInitialized = false;

  private constructor() {
    this.init();
  }

  public static getInstance(): FirebaseClientManager {
    if (!FirebaseClientManager.instance) {
      FirebaseClientManager.instance = new FirebaseClientManager();
    }
    return FirebaseClientManager.instance;
  }

  private init() {
    try {
      const config = environment.getConfig().firebase;

      if (!environment.isFirebaseConfigured()) {
        logger.info('FirebaseClient', 'Firebase config missing in environment. Using in-memory fallback provider.');
        return;
      }

      if (getApps().length === 0) {
        this.app = initializeApp(config);
      } else {
        this.app = getApp();
      }

      this.firestore = getFirestore(this.app);
      this.auth = getAuth(this.app);
      this.storage = getStorage(this.app);
      this.isInitialized = true;
      logger.info('FirebaseClient', 'Firebase client initialized successfully', { projectId: config.projectId });
    } catch (err: any) {
      logger.error('FirebaseClient', 'Failed to initialize Firebase client', err);
      this.isInitialized = false;
    }
  }

  public getFirestoreInstance(): Firestore | null {
    return this.firestore;
  }

  public getAuthInstance(): Auth | null {
    return this.auth;
  }

  public getStorageInstance(): FirebaseStorage | null {
    return this.storage;
  }

  public async checkConnectivity(): Promise<FirebaseConnectionStatus> {
    const config = environment.getConfig().firebase;
    const status: FirebaseConnectionStatus = {
      isInitialized: this.isInitialized,
      isConfigured: environment.isFirebaseConfigured(),
      firestoreConnected: false,
      authConnected: false,
      projectId: config.projectId || 'local-emulator',
      lastCheckedAt: new Date().toISOString(),
    };

    if (!this.isInitialized || !this.firestore) {
      status.errorMessage = 'Firebase credentials not supplied in environment (.env). In-memory mock engine active.';
      return status;
    }

    try {
      // Test Firestore connectivity with a limited query
      const schoolsRef = collection(this.firestore, 'schools');
      const q = query(schoolsRef, limit(1));
      await getDocs(q);
      status.firestoreConnected = true;
      status.authConnected = Boolean(this.auth);
    } catch (err: any) {
      status.firestoreConnected = false;
      status.errorMessage = err.message || 'Firestore connection check failed';
      logger.warn('FirebaseClient', 'Firestore ping check encountered issue', { error: err.message });
    }

    return status;
  }
}

export const firebaseClient = FirebaseClientManager.getInstance();
