export interface SchoolSocialLinks {
  twitter?: string;
  facebook?: string;
  instagram?: string;
  linkedin?: string;
  youtube?: string;
}

export type BorderRadiusOption = 'none' | 'sm' | 'md' | 'lg' | 'xl' | 'full';
export type ButtonStyleOption = 'flat' | 'solid' | 'gradient' | 'outline' | 'soft';
export type CardStyleOption = 'flat' | 'elevated' | 'outlined' | 'glass';
export type SidebarStyleOption = 'dark' | 'light' | 'brand' | 'glass';
export type ColorSchemeOption = 'light' | 'dark' | 'system';
export type ThemePresetName = 'Classic' | 'Modern' | 'Professional' | 'Academic' | 'Minimal';

export interface SchoolLoginScreenConfig {
  logoUrl?: string;
  showLogo: boolean;
  showSchoolName: boolean;
  showMotto: boolean;
  showSchoolSeal: boolean;
  backgroundType: 'image' | 'video' | 'gradient' | 'solid';
  backgroundImageUrl: string;
  backgroundVideoUrl?: string;
  backgroundOverlayOpacity: number; // 0 to 1 (e.g. 0.6)
  welcomeMessage: string;
  loginMessage: string;
  footerText: string;
  showContactInfo: boolean;
  supportEmail: string;
  supportPhone: string;
  cardPosition: 'center' | 'left' | 'right';
  cardGlassmorphism: boolean;
}

export interface SchoolThemeConfig {
  primaryColor: string; // e.g. '#1e3a8a'
  secondaryColor: string; // e.g. '#0284c7'
  accentColor: string; // e.g. '#f59e0b'
  backgroundColor: string; // e.g. '#f8fafc'
  surfaceColor: string; // e.g. '#ffffff'
  textColor: string; // e.g. '#0f172a'
  fontFamily: string; // e.g. 'Inter, sans-serif'
  fontHeadings?: string; // e.g. 'Plus Jakarta Sans, sans-serif'
  fontBody?: string; // e.g. 'Inter, sans-serif'
  fontScale?: 'compact' | 'normal' | 'large';
  borderRadius: BorderRadiusOption;
  buttonStyle?: ButtonStyleOption;
  cardStyle?: CardStyleOption;
  sidebarStyle?: SidebarStyleOption;
  colorScheme?: ColorSchemeOption;
  density?: 'compact' | 'comfortable' | 'spacious';
  contrast?: 'normal' | 'high';
  headerStyle?: 'flat' | 'bordered' | 'elevated';
  animationsEnabled?: boolean;
  customCss?: string;
}

export interface SchoolBranding {
  schoolId: string;
  name: string;
  shortName: string;
  motto: string;
  logoUrl: string;
  darkLogoUrl?: string;
  faviconUrl?: string;
  schoolSealUrl?: string;
  website?: string;
  email: string;
  phone: string;
  socialLinks?: SchoolSocialLinks;
  address: {
    street: string;
    city: string;
    stateProvince: string;
    postalCode: string;
    country: string;
  };
  theme: SchoolThemeConfig;
  loginScreen?: SchoolLoginScreenConfig;
}

export interface SchoolProfile extends SchoolBranding {
  id: string;
  tenantCode: string; // e.g. 'OAK-01'
  establishedYear: number;
  accreditationNumber?: string;
  taxId?: string;
  status: 'active' | 'trial' | 'suspended';
  createdAt: string;
  updatedAt: string;
}

