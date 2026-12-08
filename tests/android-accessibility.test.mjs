import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

test('static accessibilityRole props are accepted by React Native on Android', () => {
  const delegate = readFileSync(new URL(
    '../node_modules/react-native/ReactAndroid/src/main/java/com/facebook/react/uimanager/ReactAccessibilityDelegate.kt',
    import.meta.url,
  ), 'utf8');
  const definitions = /enum class AccessibilityRole\s*\{([^;]+);/u.exec(delegate)?.[1];
  assert.ok(definitions, 'Find the Android AccessibilityRole enum');
  const roles = new Set(definitions.trim().split(/\s*,\s*/u).map((role) => role.toLowerCase()));
  const invalid = [];

  for (const directory of ['app', 'src']) {
    const files = readdirSync(new URL(`../${directory}/`, import.meta.url), { recursive: true, withFileTypes: true });
    for (const file of files) {
      if (!file.isFile() || !file.name.endsWith('.tsx')) continue;
      const path = join(file.parentPath, file.name);
      for (const [, role] of readFileSync(path, 'utf8').matchAll(/\baccessibilityRole\s*=\s*["']([\w-]+)["']/gu)) {
        if (!roles.has(role)) invalid.push(`${path}: ${role}`);
      }
    }
  }

  assert.deepEqual(invalid, [], 'Use the role prop for ARIA roles such as status');
});
