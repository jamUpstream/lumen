import { Platform, type TextStyle } from 'react-native';

export const themeModes = ['Light', 'Dark', 'System'] as const;
export const accents = ['Indigo', 'Teal', 'Plum'] as const;
export const routingModes = ['Auto', 'Offline only', 'Online only'] as const;
export const reasoningEfforts = ['Low', 'Medium', 'High'] as const;
export const interfaceFonts = ['Default', 'System', 'Serif'] as const;
export const responseFonts = ['Match interface', 'Sans serif', 'Serif', 'Monospace'] as const;

export type ThemeMode = (typeof themeModes)[number];
export type Accent = (typeof accents)[number];
export type RoutingMode = (typeof routingModes)[number];
export type ReasoningEffort = (typeof reasoningEfforts)[number];
export type InterfaceFont = (typeof interfaceFonts)[number];
export type ResponseFont = (typeof responseFonts)[number];

const inter = { regular: 'Inter_400Regular', medium: 'Inter_600SemiBold', bold: 'Inter_700Bold' };
const serif = { regular: 'SourceSerif4_400Regular', medium: 'SourceSerif4_600SemiBold', bold: 'SourceSerif4_700Bold' };
type TypeWeight = keyof typeof inter;

export function interfaceType(font: InterfaceFont, weight: TypeWeight = 'regular'): TextStyle {
  if (font === 'System') return { fontWeight: { regular: '400', medium: '600', bold: '700' }[weight] as TextStyle['fontWeight'] };
  return { fontFamily: (font === 'Serif' ? serif : inter)[weight] };
}

export function responseType(font: ResponseFont, interfaceFont: InterfaceFont, weight: TypeWeight = 'regular'): Pick<TextStyle, 'fontFamily' | 'fontWeight'> {
  if (font === 'Match interface') return interfaceType(interfaceFont, weight);
  if (font === 'Monospace') return { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontWeight: weight === 'bold' ? '700' : undefined };
  return interfaceType(font === 'Serif' ? 'Serif' : 'Default', weight);
}

const surfaces = {
  dark: {
    bar: '#0b0b0b', panel: '#161616', card: '#20201f', button: '#2e2e2e',
    ink: '#f0f0eb', muted: '#bcbcb2', line: '#333332', bubble: '#2a2a29',
    danger: '#ad3740', dangerText: '#ffaaa2', dangerSoft: '#40262a', onDanger: '#ffffff',
  },
  light: {
    bar: '#eeeee9', panel: '#fbfbf9', card: '#ffffff', button: '#e5e5df',
    ink: '#1c1d1c', muted: '#5c5e5a', line: '#dfdfd8', bubble: '#ecece6',
    danger: '#af303a', dangerText: '#a52d32', dangerSoft: '#f6e4e5', onDanger: '#ffffff',
  },
};

const accentColors = {
  dark: {
    Indigo: { accent: '#9aa3f5', accentText: '#adb5fa', soft: '#2b2e4a', onAccent: '#14152a' },
    Teal: { accent: '#45c2b1', accentText: '#5fd1c1', soft: '#1f3935', onAccent: '#0d201d' },
    Plum: { accent: '#dc92c9', accentText: '#e6a5d5', soft: '#42293c', onAccent: '#2a1224' },
  },
  light: {
    Indigo: { accent: '#4a55c7', accentText: '#3b45ad', soft: '#e4e6f8', onAccent: '#ffffff' },
    Teal: { accent: '#0c7a6e', accentText: '#0a6a60', soft: '#dcefeb', onAccent: '#ffffff' },
    Plum: { accent: '#8f3f7d', accentText: '#7c336c', soft: '#f3e2ef', onAccent: '#ffffff' },
  },
};

export function palette(dark: boolean, accent: Accent) {
  const mode = dark ? 'dark' : 'light';
  return { dark, ...surfaces[mode], ...accentColors[mode][accent] };
}

export function greeting(hour: number) {
  if (hour < 12) return 'Morning';
  if (hour < 18) return 'Afternoon';
  return 'Evening';
}
