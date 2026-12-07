import test from 'node:test';
import assert from 'node:assert/strict';
import { en, zhCN } from '../src/i18n/messages';
import { additionalMessages, messageKeys } from '../src/i18n/translations';
import { detectLocale, initialLocale, normalizeLocale } from '../src/i18n/locale';
import { uiMessages } from '../src/i18n/ui-catalog';
import { createI18n } from 'vue-i18n';

test('all seven H5 languages cover every message and preserve interpolation', () => {
  const entries = (tree: Record<string, unknown>, prefix = ''): [string, string][] =>
    Object.entries(tree).flatMap(([key, value]) => typeof value === 'string'
      ? [[prefix + key, value] as [string, string]]
      : entries(value as Record<string, unknown>, prefix + key + '.'));
  const base = Object.fromEntries(entries(en));
  const placeholders = (value: string) => (value.match(/\{\w+\}/g) || []).sort();
  for (const [language, messages] of Object.entries({ 'zh-CN': zhCN, ...additionalMessages })) {
    assert.deepEqual(messageKeys(messages).sort(), messageKeys(en).sort(), language);
    for (const [key, value] of entries(messages)) {
      assert.ok(value.trim(), `${language}: ${key}`);
      assert.deepEqual(placeholders(value), placeholders(base[key]!), `${language}: ${key}`);
    }
  }
});

test('regional browser locales normalize to supported languages', () => {
  for (const [input, expected] of [['zh-TW', 'zh-CN'], ['en-US', 'en'], ['fr-CA', 'fr'], ['it_IT', 'it'], ['de-AT', 'de'], ['es-MX', 'es'], ['ja-JP', 'ja']])
    assert.equal(normalizeLocale(input), expected);
  assert.equal(detectLocale(['ko-KR', 'fr-CA', 'en-US']), 'fr');
  assert.equal(detectLocale(['ko-KR']), 'en');
  assert.equal(normalizeLocale('unknown'), undefined);
});

test('management translations provide seven Vue I18n locales and preserve placeholders', () => {
  for (const [source] of Object.entries(uiMessages['zh-CN'])) {
    const expected = (source.match(/\{p\d+\}/g) || []).sort();
    for (const messages of Object.values(uiMessages)) {
      const value = messages[source];
      assert.ok(value.trim(), source);
      assert.deepEqual((value.match(/\{p\d+\}/g) || []).sort(), expected, source);
    }
  }
});

test('Vue I18n compiles every management message and keeps literal tokens intact', () => {
  const errors: string[] = [];
  const originalError = console.error;
  console.error = (...args) => errors.push(args.join(' '));
  const i18n = createI18n({ legacy: false, locale: 'en', fallbackLocale: 'en', messages: uiMessages, missingWarn: false, fallbackWarn: false, warnHtmlMessage: false });
  try {
    for (const language of Object.keys(uiMessages)) {
      i18n.global.locale.value = language;
      for (const source of Object.keys(uiMessages[language])) {
        assert.ok(i18n.global.t(source, { p0: 'A', p1: 'B', p2: 'C' }).trim(), language + ': ' + source);
      }
    }
    assert.deepEqual(errors, []);
    i18n.global.locale.value = 'en';
    assert.equal(i18n.global.t('移除 {p0}', { p0: '测试@example.com | {name}' }), 'Remove 测试@example.com | {name}');
    assert.equal(i18n.global.t('{{fileName}} 上传出错'), 'Failed to upload {{fileName}}');
    assert.equal(i18n.global.t('missing-key'), 'missing-key');
    i18n.global.setLocaleMessage('fr', {});
    i18n.global.locale.value = 'fr';
    assert.equal(i18n.global.t('权限管理'), 'Access management');
  } finally {
    console.error = originalError;
    i18n.dispose();
  }
});

test('initial language follows browser preferences without consulting saved choices', () => {
  const previousNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('Saved choices must not be read'); } });
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { languages: ['de-AT', 'en-US'], language: 'en-US' } });
    assert.equal(initialLocale(), 'de');
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { languages: [], language: 'ja-JP' } });
    assert.equal(initialLocale(), 'ja');
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { languages: ['ko-KR'], language: 'ko-KR' } });
    assert.equal(initialLocale(), 'en');
  } finally {
    if (previousNavigator) Object.defineProperty(globalThis, 'navigator', previousNavigator);
    else Reflect.deleteProperty(globalThis, 'navigator');
    if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});
