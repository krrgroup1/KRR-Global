import { IAuthService, UserProfile } from '../../types/index.ts';

export class FirebaseAuthService implements IAuthService {
  public providerName = 'firebase';

  public getProviderName(): string {
    return this.providerName;
  }
  private currentUser: UserProfile | null = null;
  private listeners: ((user: UserProfile | null) => void)[] = [];

  constructor() {}

  async signIn(credentials: { email?: string; password?: string; token?: string; userProfile?: UserProfile }): Promise<UserProfile> {
    if (credentials.userProfile) {
      this.currentUser = credentials.userProfile;
    } else {
      this.currentUser = {
        id: 'usr_admin_001',
        uid: 'firebase_uid_12345',
        schoolId: 'sch_oakridge',
        email: credentials.email || 'admin@oakridge.edu',
        displayName: 'Dr. Evelyn Vance',
        role: 'school_admin',
        isActive: true,
        createdAt: new Date().toISOString(),
      };
    }
    this.notifyListeners();
    return this.currentUser;
  }

  async signOut(): Promise<void> {
    this.currentUser = null;
    this.notifyListeners();
  }

  getCurrentUser(): UserProfile | null {
    return this.currentUser;
  }

  onAuthStateChanged(callback: (user: UserProfile | null) => void): () => void {
    this.listeners.push(callback);
    callback(this.currentUser);
    return () => {
      this.listeners = this.listeners.filter((cb) => cb !== callback);
    };
  }

  private notifyListeners() {
    for (const listener of this.listeners) {
      listener(this.currentUser);
    }
  }
}
