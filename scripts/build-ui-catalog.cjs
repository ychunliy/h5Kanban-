const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const erp = path.resolve(process.argv[2] || path.join(root, '..', 'huiyi-console-tpl'));
const catalog = {};
for (const row of fs.readFileSync(path.join(__dirname,'ui-catalog.txt'),'utf8').split(/\r?\n/)) {
  if (!row || row.startsWith('#')) continue;
  const [source,...values]=row.split('|');
  if(values.length!==6)throw Error('Invalid catalog row: '+source);
  catalog[source]=values;
}
// Escape Vue I18n syntax in plain UI text while retaining named parameters.
// The editor's {{fileName}} token belongs to its own interpolation engine.
const escapeMessage = text => text.replace(/\{p\d+\}|[@|{}]/g, (token, offset) =>
  /^\{p\d+\}$/.test(token) && text[offset - 1] !== '{' && text[offset + token.length] !== '}'
    ? token : "{'" + token + "'}");
const locales = ['zh-CN', 'en', 'fr', 'it', 'de', 'es', 'ja'];
const messages = Object.fromEntries(locales.map((locale, index) => [locale,
  Object.fromEntries(Object.entries(catalog).map(([source, values]) =>
    [source, escapeMessage(index === 0 ? source : values[index - 1])]))
]));
const header='// Generated Vue I18n messages. Edit scripts/ui-catalog.txt in the H5 project.\n';
const generated=header+'export const uiMessages: Record<string, Record<string, string>> = '+JSON.stringify(messages,null,2)+';\n';
fs.writeFileSync(path.join(erp,'frontend/src/i18n/catalog.ts'),generated);
fs.writeFileSync(path.join(root,'src/i18n/ui-catalog.ts'),generated);
console.log('Catalog:',Object.keys(catalog).length,'entries in both projects.');
