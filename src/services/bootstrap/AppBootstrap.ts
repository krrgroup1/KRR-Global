import { environment } from '../../config/environment.ts';
import { firebaseClient, FirebaseConnectionStatus } from '../firebase/firebaseClient.ts';
import { logger } from '../logging/LoggerService.ts';
import { IntegrationRegistry } from '../integrations/registry.ts';
import { configurationService } from '../config/ConfigurationService.ts';
import { CoreDataEngine } from '../../engine/core/CoreDataEngine.ts';

export interface BootstrapReport {
  isSuccess: boolean;
  stage: string;
  appName: string;
  appVersion: string;
  initializedAt: string;
  firebaseStatus: FirebaseConnectionStatus;
  registeredProviders: {
    auth: string[];
    storage: string[];
    email: string[];
    payment: string[];
    notification: string[];
  };
  totalSchoolsLoaded: number;
  warnings: string[];
}

export class AppBootstrap {
  private static instance: AppBootstrap;
  private isBootstrapped = false;
  private lastReport: BootstrapReport | null = null;

  private constructor() {}

  public static getInstance(): AppBootstrap {
    if (!AppBootstrap.instance) {
      AppBootstrap.instance = new AppBootstrap();
    }
    return AppBootstrap.instance;
  }

  public async initialize(): Promise<BootstrapReport> {
    const startTime = new Date().toISOString();
    logger.info('AppBootstrap', 'Starting School Management Platform application initialization...');

    const envConfig = environment.getConfig();
    const warnings: string[] = [];

    // 1. Verify Environment & Firebase
    const firebaseStatus = await firebaseClient.checkConnectivity();
    if (!firebaseStatus.isConfigured) {
      warnings.push('Firebase credentials not set in environment. Running in local in-memory persistence mode.');
    }

    // 2. Initialize Core Engine & Tenancy
    const coreEngine = CoreDataEngine.getInstance();
    const schools = coreEngine.getSchools();

    // 3. Register Service Adapters in IntegrationRegistry
    const registry = IntegrationRegistry.getInstance();
    const registeredProviders = registry.listRegisteredProviders();

    this.isBootstrapped = true;

    this.lastReport = {
      isSuccess: true,
      stage: envConfig.stage,
      appName: envConfig.appName,
      appVersion: envConfig.appVersion,
      initializedAt: startTime,
      firebaseStatus,
      registeredProviders,
      totalSchoolsLoaded: schools.length,
      warnings,
    };

    logger.info('AppBootstrap', 'Platform initialization complete.', {
      stage: envConfig.stage,
      schoolsLoaded: schools.length,
    });

    return this.lastReport;
  }

  public getReport(): BootstrapReport | null {
    return this.lastReport;
  }

  public isReady(): boolean {
    return this.isBootstrapped;
  }
}

export const appBootstrap = AppBootstrap.getInstance();
