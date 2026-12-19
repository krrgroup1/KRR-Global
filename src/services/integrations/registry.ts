import {
  IAuthService,
  IStorageService,
  IEmailService,
  IPaymentService,
  INotificationService,
  IAuditService,
  IConfigurationService,
  ILoggerService,
} from '../interfaces/index.ts';
import { FirebaseAuthService } from './authService.ts';
import { SupabaseStorageService, CloudinaryStorageService } from './storageService.ts';
import { SmtpEmailService, SendGridEmailService } from './emailService.ts';
import { StripePaymentService, FlutterwavePaymentService, TwilioNotificationService } from './paymentService.ts';
import { AuditLogger } from './auditService.ts';
import { ConfigurationService } from '../config/ConfigurationService.ts';
import { LoggerService } from '../logging/LoggerService.ts';

export class ServiceRegistry {
  private static instance: ServiceRegistry;
  private authServices: Map<string, IAuthService> = new Map();
  private storageServices: Map<string, IStorageService> = new Map();
  private emailServices: Map<string, IEmailService> = new Map();
  private paymentServices: Map<string, IPaymentService> = new Map();
  private notificationServices: Map<string, INotificationService> = new Map();
  
  private activeAuth = 'firebase';
  private activeStorage = 'supabase';
  private activeEmail = 'smtp';
  private activePayment = 'stripe';
  private activeNotification = 'twilio';

  private constructor() {
    this.registerDefaults();
  }

  public static getInstance(): ServiceRegistry {
    if (!ServiceRegistry.instance) {
      ServiceRegistry.instance = new ServiceRegistry();
    }
    return ServiceRegistry.instance;
  }

  private registerDefaults() {
    this.registerAuthService('firebase', new FirebaseAuthService());
    this.registerStorageService('supabase', new SupabaseStorageService());
    this.registerStorageService('cloudinary', new CloudinaryStorageService());
    this.registerEmailService('smtp', new SmtpEmailService());
    this.registerEmailService('sendgrid', new SendGridEmailService());
    this.registerPaymentService('stripe', new StripePaymentService());
    this.registerPaymentService('flutterwave', new FlutterwavePaymentService());
    this.registerNotificationService('twilio', new TwilioNotificationService());
  }

  public registerAuthService(name: string, service: IAuthService) {
    this.authServices.set(name, service);
  }

  public registerStorageService(name: string, service: IStorageService) {
    this.storageServices.set(name, service);
  }

  public registerEmailService(name: string, service: IEmailService) {
    this.emailServices.set(name, service);
  }

  public registerPaymentService(name: string, service: IPaymentService) {
    this.paymentServices.set(name, service);
  }

  public registerNotificationService(name: string, service: INotificationService) {
    this.notificationServices.set(name, service);
  }

  public getAuthService(name: string = this.activeAuth): IAuthService {
    return this.authServices.get(name) || this.authServices.values().next().value;
  }

  public getStorageService(name: string = this.activeStorage): IStorageService {
    return this.storageServices.get(name) || this.storageServices.values().next().value;
  }

  public getEmailService(name: string = this.activeEmail): IEmailService {
    return this.emailServices.get(name) || this.emailServices.values().next().value;
  }

  public getPaymentService(name: string = this.activePayment): IPaymentService {
    return this.paymentServices.get(name) || this.paymentServices.values().next().value;
  }

  public getNotificationService(name: string = this.activeNotification): INotificationService {
    return this.notificationServices.get(name) || this.notificationServices.values().next().value;
  }

  public getConfigurationService(): IConfigurationService {
    return ConfigurationService.getInstance();
  }

  public getAuditService(): IAuditService {
    return AuditLogger.getInstance();
  }

  public getLoggerService(): ILoggerService {
    return LoggerService.getInstance();
  }

  public listRegisteredProviders(): {
    auth: string[];
    storage: string[];
    email: string[];
    payment: string[];
    notification: string[];
  } {
    return {
      auth: Array.from(this.authServices.keys()),
      storage: Array.from(this.storageServices.keys()),
      email: Array.from(this.emailServices.keys()),
      payment: Array.from(this.paymentServices.keys()),
      notification: Array.from(this.notificationServices.keys()),
    };
  }

  public setActiveProvider(type: 'auth' | 'storage' | 'email' | 'payment' | 'notification', name: string) {
    if (type === 'auth') this.activeAuth = name;
    if (type === 'storage') this.activeStorage = name;
    if (type === 'email') this.activeEmail = name;
    if (type === 'payment') this.activePayment = name;
    if (type === 'notification') this.activeNotification = name;
  }

  public getActiveProviders() {
    return {
      auth: this.activeAuth,
      storage: this.activeStorage,
      email: this.activeEmail,
      payment: this.activePayment,
      notification: this.activeNotification,
    };
  }
}

// Backward compatibility alias as class and type
export const IntegrationRegistry = ServiceRegistry;
export type IntegrationRegistry = ServiceRegistry;
export const serviceRegistry = ServiceRegistry.getInstance();
