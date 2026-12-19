import { ThemePresetName, BorderRadiusOption, ButtonStyleOption, CardStyleOption, SidebarStyleOption } from '../../types/school.ts';

export interface ThemePresetDefinition {
  id: ThemePresetName;
  name: string;
  tagline: string;
  description: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  backgroundColor: string;
  surfaceColor: string;
  textColor: string;
  fontHeadings: string;
  fontBody: string;
  borderRadius: BorderRadiusOption;
  buttonStyle: ButtonStyleOption;
  cardStyle: CardStyleOption;
  sidebarStyle: SidebarStyleOption;
  colorScheme: 'light' | 'dark' | 'system';
  previewBadge: string;
}

export const THEME_PRESETS: Record<ThemePresetName, ThemePresetDefinition> = {
  Classic: {
    id: 'Classic',
    name: 'Classic Heritage',
    tagline: 'Timeless Academic Authority',
    description: 'Traditional academic heritage with deep navy and gold heraldry, crisp serif accents, and authoritative structure.',
    primaryColor: '#1e3a8a', // Navy Blue
    secondaryColor: '#0284c7', // Sky Blue
    accentColor: '#d97706', // Amber Gold
    backgroundColor: '#f8fafc', // Slate 50
    surfaceColor: '#ffffff',
    textColor: '#0f172a',
    fontHeadings: 'Playfair Display, Georgia, serif',
    fontBody: 'Inter, system-ui, sans-serif',
    borderRadius: 'sm',
    buttonStyle: 'solid',
    cardStyle: 'outlined',
    sidebarStyle: 'dark',
    colorScheme: 'light',
    previewBadge: 'Traditional & Formal',
  },
  Modern: {
    id: 'Modern',
    name: 'Modern Dynamic',
    tagline: 'Fluid, High-Energy STEM & Arts',
    description: 'Contemporary forward-looking aesthetic featuring vibrant indigo and violet, rounded pill contours, and micro-gradients.',
    primaryColor: '#4f46e5', // Vibrant Indigo
    secondaryColor: '#7c3aed', // Purple Violet
    accentColor: '#f43f5e', // Rose Coral
    backgroundColor: '#f8fafc',
    surfaceColor: '#ffffff',
    textColor: '#0f172a',
    fontHeadings: 'Plus Jakarta Sans, sans-serif',
    fontBody: 'Inter, system-ui, sans-serif',
    borderRadius: 'lg',
    buttonStyle: 'gradient',
    cardStyle: 'elevated',
    sidebarStyle: 'brand',
    colorScheme: 'light',
    previewBadge: 'High-Impact & Fluid',
  },
  Professional: {
    id: 'Professional',
    name: 'Professional Slate',
    tagline: 'Corporate Grade & Analytical',
    description: 'Enterprise executive tone built on cool slate charcoal and emerald teal with balanced medium radii and crisp data density.',
    primaryColor: '#334155', // Slate Charcoal
    secondaryColor: '#0f766e', // Emerald Teal
    accentColor: '#d97706', // Warm Amber
    backgroundColor: '#f1f5f9', // Cool Slate 100
    surfaceColor: '#ffffff',
    textColor: '#0f172a',
    fontHeadings: 'Outfit, sans-serif',
    fontBody: 'Inter, system-ui, sans-serif',
    borderRadius: 'md',
    buttonStyle: 'flat',
    cardStyle: 'elevated',
    sidebarStyle: 'dark',
    colorScheme: 'light',
    previewBadge: 'Executive & Clean',
  },
  Academic: {
    id: 'Academic',
    name: 'Academic Collegiate',
    tagline: 'Regal Heraldry & Ivy Tradition',
    description: 'Collegiate prestige inspired by centuries of scholarship, Oxford burgundy, forest green, and classical Roman typography.',
    primaryColor: '#881337', // Crimson / Burgundy
    secondaryColor: '#065f46', // British Forest Green
    accentColor: '#ca8a04', // Classical Gold
    backgroundColor: '#fafaf9', // Stone 50
    surfaceColor: '#ffffff',
    textColor: '#1c1917',
    fontHeadings: 'Cinzel, Georgia, serif',
    fontBody: 'Merriweather, Georgia, serif',
    borderRadius: 'sm',
    buttonStyle: 'solid',
    cardStyle: 'outlined',
    sidebarStyle: 'dark',
    colorScheme: 'light',
    previewBadge: 'Ivy League & Classical',
  },
  Minimal: {
    id: 'Minimal',
    name: 'Minimal Monolith',
    tagline: 'Pure Monochrome Discipline',
    description: 'Ultra-clean architectural minimalism with zero radii, high contrast monochrome geometry, and pure focus on typography.',
    primaryColor: '#18181b', // Carbon Black
    secondaryColor: '#52525b', // Zinc Gray
    accentColor: '#2563eb', // Electric Accent Blue
    backgroundColor: '#ffffff', // Pure White
    surfaceColor: '#f4f4f5', // Zinc 100
    textColor: '#09090b',
    fontHeadings: 'Inter, -apple-system, sans-serif',
    fontBody: 'Inter, -apple-system, sans-serif',
    borderRadius: 'none',
    buttonStyle: 'outline',
    cardStyle: 'flat',
    sidebarStyle: 'light',
    colorScheme: 'light',
    previewBadge: 'Architectural & Ultra-Flat',
  },
};
