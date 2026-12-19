export type EnvironmentStage = 'development' | 'staging' | 'production';

export interface FirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

export interface EnvironmentConfig {
  stage: EnvironmentStage;
  isProduction: boolean;
  isDevelopment: boolean;
  isStaging: boolean;
  appName: string;
  appVersion: string;
  appUrl: string;
  firebase: FirebaseClientConfig;
  features: {
    enableMockFallback: boolean;
    enableDetailedAuditLogs: boolean;
    enableLiveMetrics: boolean;
  };
}
