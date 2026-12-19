export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogEntry {
  id: string;
  timestamp: string;
  level: LogLevel;
  module: string;
  message: string;
  tenantId?: string;
  userId?: string;
  meta?: Record<string, any>;
}

export interface ILoggerService {
  debug(module: string, message: string, meta?: Record<string, any>): void;
  info(module: string, message: string, meta?: Record<string, any>): void;
  warn(module: string, message: string, meta?: Record<string, any>): void;
  error(module: string, message: string, error?: any, meta?: Record<string, any>): void;
  getLogs(limit?: number): LogEntry[];
  clearLogs(): void;
  subscribe(callback: (log: LogEntry) => void): () => void;
}

export class LoggerService implements ILoggerService {
  private static instance: LoggerService;
  private logs: LogEntry[] = [];
  private maxLogs: number = 250;
  private subscribers: ((log: LogEntry) => void)[] = [];
  private currentTenantId?: string;
  private currentUserId?: string;

  private constructor() {}

  public static getInstance(): LoggerService {
    if (!LoggerService.instance) {
      LoggerService.instance = new LoggerService();
    }
    return LoggerService.instance;
  }

  public setContext(tenantId?: string, userId?: string) {
    this.currentTenantId = tenantId;
    this.currentUserId = userId;
  }

  public debug(module: string, message: string, meta?: Record<string, any>): void {
    this.appendLog('debug', module, message, meta);
  }

  public info(module: string, message: string, meta?: Record<string, any>): void {
    this.appendLog('info', module, message, meta);
  }

  public warn(module: string, message: string, meta?: Record<string, any>): void {
    this.appendLog('warn', module, message, meta);
  }

  public error(module: string, message: string, error?: any, meta?: Record<string, any>): void {
    const errorDetails = error instanceof Error ? {
      name: error.name,
      message: error.message,
      stack: error.stack,
    } : error;

    this.appendLog('error', module, message, {
      ...meta,
      error: errorDetails,
    });
  }

  private appendLog(level: LogLevel, module: string, message: string, meta?: Record<string, any>) {
    const entry: LogEntry = {
      id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      timestamp: new Date().toISOString(),
      level,
      module,
      message,
      tenantId: this.currentTenantId,
      userId: this.currentUserId,
      meta,
    };

    this.logs.unshift(entry);
    if (this.logs.length > this.maxLogs) {
      this.logs = this.logs.slice(0, this.maxLogs);
    }

    // Output to browser devtools with structured styling
    const styleMap = {
      debug: 'color: #64748b; font-weight: bold;',
      info: 'color: #0284c7; font-weight: bold;',
      warn: 'color: #d97706; font-weight: bold;',
      error: 'color: #dc2626; font-weight: bold;',
    };

    if (level === 'error') {
      console.error(`[${entry.module.toUpperCase()}] ${message}`, meta || '');
    } else if (level === 'warn') {
      console.warn(`[${entry.module.toUpperCase()}] ${message}`, meta || '');
    } else {
      console.log(`%c[${entry.module.toUpperCase()}] ${message}`, styleMap[level], meta || '');
    }

    for (const sub of this.subscribers) {
      try {
        sub(entry);
      } catch (err) {
        console.error('Error executing log subscriber:', err);
      }
    }
  }

  public getLogs(limit: number = 50): LogEntry[] {
    return this.logs.slice(0, limit);
  }

  public clearLogs(): void {
    this.logs = [];
  }

  public subscribe(callback: (log: LogEntry) => void): () => void {
    this.subscribers.push(callback);
    return () => {
      this.subscribers = this.subscribers.filter((cb) => cb !== callback);
    };
  }
}

export const logger = LoggerService.getInstance();
