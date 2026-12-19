import { EnvironmentConfig, EnvironmentStage, FirebaseClientConfig } from '../types/index.ts';

class EnvironmentService {
  private static instance: EnvironmentService;
  private config: EnvironmentConfig;

  private constructor() {
    const metaEnv = ((import.meta as unknown as { env?: Record<string, string> }).env) || {};
    const rawStage = (metaEnv.VITE_APP_ENV || 'development').toLowerCase();
    const stage: EnvironmentStage = ['development', 'staging', 'production'].includes(rawStage)
      ? (rawStage as EnvironmentStage)
      : 'development';

    const firebase: FirebaseClientConfig = {
      apiKey: metaEnv.VITE_FIREBASE_API_KEY || '',
      authDomain: metaEnv.VITE_FIREBASE_AUTH_DOMAIN || '',
      projectId: metaEnv.VITE_FIREBASE_PROJECT_ID || '',
      storageBucket: metaEnv.VITE_FIREBASE_STORAGE_BUCKET || '',
      messagingSenderId: metaEnv.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
      appId: metaEnv.VITE_FIREBASE_APP_ID || '',
    };

    this.config = {
      stage,
      isProduction: stage === 'production',
      isDevelopment: stage === 'development',
      isStaging: stage === 'staging',
      appName: metaEnv.VITE_APP_NAME || 'School Management Platform',
      appVersion: metaEnv.VITE_APP_VERSION || '1.0.0',
      appUrl: metaEnv.VITE_APP_URL || (typeof window !== 'undefined' ? window.location.origin : ''),
      firebase,
      features: {
        enableMockFallback: stage !== 'production',
        enableDetailedAuditLogs: true,
        enableLiveMetrics: true,
      },
    };
  }

  public static getInstance(): EnvironmentService {
    if (!EnvironmentService.instance) {
      EnvironmentService.instance = new EnvironmentService();
    }
    return EnvironmentService.instance;
  }

  public getConfig(): EnvironmentConfig {
    return this.config;
  }

  public getStage(): EnvironmentStage {
    return this.config.stage;
  }

  public isFirebaseConfigured(): boolean {
    const { apiKey, projectId } = this.config.firebase;
    return Boolean(apiKey && projectId && apiKey.trim() !== '' && projectId.trim() !== '');
  }

  public getPublicInfo() {
    return {
      stage: this.config.stage,
      appName: this.config.appName,
      appVersion: this.config.appVersion,
      firebaseConfigured: this.isFirebaseConfigured(),
      projectId: this.config.firebase.projectId || 'local-emulator',
    };
  }
}

export const environment = EnvironmentService.getInstance();
