import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Preferences } from './state';

const preferenceKey = 'lumen.preferences.v1';

export async function readLegacyPreferences(): Promise<Partial<Preferences> | null> {
  const stored = await AsyncStorage.getItem(preferenceKey);
  return stored ? JSON.parse(stored) : null;
}

export function writeLegacyPreferences(preferences: Preferences) {
  return AsyncStorage.setItem(preferenceKey, JSON.stringify(preferences));
}

export function clearLegacyPreferences() {
  return AsyncStorage.removeItem(preferenceKey);
}
