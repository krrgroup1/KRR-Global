export class SecretSanitizer {
  private static readonly SECRET_KEYS = [
    'apiKey',
    'secretKey',
    'privateKey',
    'password',
    'token',
    'secret',
    'smtpPassword',
    'webhookSecret',
    'authToken',
  ];

  public static sanitizeObject<T>(obj: T): T {
    if (!obj || typeof obj !== 'object') {
      return obj;
    }

    if (Array.isArray(obj)) {
      return obj.map((item) => this.sanitizeObject(item)) as any;
    }

    const sanitized: any = {};
    for (const [key, value] of Object.entries(obj)) {
      const lowerKey = key.toLowerCase();
      const isSecretKey = this.SECRET_KEYS.some((secret) => lowerKey.includes(secret.toLowerCase()));

      if (isSecretKey && typeof value === 'string' && value.length > 0) {
        // Redact secret: keep first 2 and last 2 chars if long enough, else full mask
        sanitized[key] = value.length > 6 ? `${value.slice(0, 2)}••••••••${value.slice(-2)}` : '••••••••';
      } else if (typeof value === 'object' && value !== null) {
        sanitized[key] = this.sanitizeObject(value);
      } else {
        sanitized[key] = value;
      }
    }

    return sanitized as T;
  }

  public static isRedactedSecret(val: string): boolean {
    return typeof val === 'string' && val.includes('••••••••');
  }
}
