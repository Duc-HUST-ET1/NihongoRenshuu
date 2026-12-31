import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { isDark, readTheme, THEME_KEY, themeColors } from '../src/theme.ts';

const storage = value => ({ getItem: () => value });

test('the theme follows the device unless the learner chose one', () => {
  assert.equal(readTheme(storage(null)), 'system');
  assert.equal(readTheme(storage('purple')), 'system');
  assert.equal(readTheme({ getItem() { throw new Error('blocked'); } }), 'system');
  assert.deepEqual([isDark(readTheme(storage('dark')), false), isDark(readTheme(storage('light')), true)], [true, false]);
  assert.deepEqual([isDark('system', true), isDark('system', false)], [true, false]);
});

test('the script in index.html applies the same rule before the first paint', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const run = (stored, systemDark) => {
    const classes = new Set();
    new Function('localStorage', 'matchMedia', 'document', script)(
      { getItem: key => key === THEME_KEY ? stored : null },
      () => ({ matches: systemDark }), { documentElement: { classList: classes } });
    return classes.has('dark');
  };
  for (const stored of [null, 'light', 'dark', 'system']) for (const systemDark of [true, false]) {
    assert.equal(run(stored, systemDark), isDark(readTheme(storage(stored)), systemDark), `${stored} ${systemDark}`);
  }
  assert.ok(html.includes(`name="theme-color" content="${themeColors.light}"`));
});
