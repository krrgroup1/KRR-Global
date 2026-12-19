import { UserProfile, UserRole } from '../../types/index.ts';

export interface AuthCredentials {
  email?: string;
  password?: string;
  token?: string;
  userProfile?: UserProfile;
}

export interface IAuthService {
  providerName: string;
  getProviderName(): string;
  signIn(credentials: AuthCredentials): Promise<UserProfile>;
  signOut(): Promise<void>;
  getCurrentUser(): UserProfile | null;
  onAuthStateChanged(callback: (user: UserProfile | null) => void): () => void;
  switchUserRole?(role: UserRole): Promise<UserProfile>;
}
