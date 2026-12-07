import { createI18n } from 'vue-i18n';
import { watch } from 'vue';
import { en, zhCN } from './messages';
import { additionalMessages } from './translations';
import { initialLocale } from './locale';
import { uiMessages } from './ui-catalog';
export { languages } from './locale';
export type { Locale } from './locale';
export const i18n = createI18n({
  legacy: false,
  globalInjection: true,
  locale: initialLocale(),
  fallbackLocale: 'en',
  missingWarn: false,
  fallbackWarn: false,
  warnHtmlMessage: false,
  messages: {
    en: { ...uiMessages.en, ...en },
    'zh-CN': { ...uiMessages['zh-CN'], ...zhCN },
    fr: { ...uiMessages.fr, ...additionalMessages.fr },
    it: { ...uiMessages.it, ...additionalMessages.it },
    de: { ...uiMessages.de, ...additionalMessages.de },
    es: { ...uiMessages.es, ...additionalMessages.es },
    ja: { ...uiMessages.ja, ...additionalMessages.ja },
  },
});
export const { t, te, locale } = i18n.global;
function syncBrowserLocale() {
  i18n.global.locale.value = initialLocale();
}
window.addEventListener('languagechange', syncBrowserLocale);
window.addEventListener('pageshow', syncBrowserLocale);
const stopWatching = watch(
  i18n.global.locale,
  (value) => {
    document.documentElement.lang = value;
    document.title = `GRXPLORE · ${i18n.global.t('library.title')}`;
  },
  { immediate: true },
);
if (import.meta.hot)
  import.meta.hot.dispose(() => {
    stopWatching();
    window.removeEventListener('languagechange', syncBrowserLocale);
    window.removeEventListener('pageshow', syncBrowserLocale);
  });

const serverErrors: Record<string, keyof typeof en.errors> = {
  接口不存在: 'featureUnavailable',
  '每批请选择 1 到 50 个素材': 'batchCount',
  请先登录素材库: 'login',
  账号或密码不正确: 'invalidLogin',
  '账号或密码不正确，或账号已停用': 'invalidLogin',
  请输入有效的邮箱地址: 'invalidEmail',
  邮箱地址过长: 'invalidEmail',
  '用户名或邮箱已被使用，请更换后重试': 'duplicateIdentity',
  '邮件服务尚未配置，请联系管理员': 'mailUnavailable',
  '验证码邮件发送失败，请稍后重试或联系管理员': 'mailFailed',
  '验证码发送过于频繁，请稍后重试': 'mailRate',
  '验证尝试过多，请稍后重试': 'verifyRate',
  '验证码无效或已过期，请重新获取': 'codeInvalid',
  请输入6位邮箱验证码: 'codeFormat',
  请先获取邮箱验证码: 'codeRequired',
  '此账号已绑定邮箱，如需更换请联系管理员': 'alreadyLinked',
  当前密码不正确: 'currentPassword',
  '账号已停用，请联系管理员': 'disabled',
  '此登录账号已存在，请更换账号或直接登录': 'duplicate',
  '账号至少需要 3 位': 'usernameMin',
  '账号最多 80 位': 'usernameMax',
  '账号只能包含字母、数字、_、.、@ 和 -': 'usernameFormat',
  '密码至少需要 6 位': 'passwordMin',
  '密码最多 128 位': 'passwordMax',
  '登录尝试过多，请稍后重试': 'loginRate',
  '注册尝试过多，请稍后重试': 'registerRate',
  '服务暂时不可用，请稍后重试': 'unavailable',
  服务器响应异常: 'response',
  素材不存在或已下架: 'assetMissing',
  '演示素材不包含原始文件，请先上传真实素材': 'demo',
  原文件不存在: 'fileMissing',
  'OSS 文件不存在': 'fileMissing',
  '素材服务尚未配置对应的 OSS 存储，请检查服务器配置': 'storage',
  'OSS 拒绝访问，请检查服务端凭据和 RAM 权限': 'ossDenied',
  'OSS 请求失败，请检查存储配置和网络': 'ossFailed',
  'OSS 文件处于归档状态，请恢复后重试': 'archived',
  '素材不在允许读取的 OSS 目录中': 'scope',
  '部分素材不存在或已下架，请重新选择': 'batchMissing',
  '演示素材不能批量下载，请取消选择演示素材': 'batchDemo',
  '每批最多下载 2 GB，请分批选择': 'batchSize',
  '批量下载请求过多，请稍后重试': 'batchBusy',
  '批量下载已过期，请重新准备': 'batchExpired',
  '已有批量下载正在传输，请等待完成': 'batchActive',
  请重新准备批量下载: 'batchAgain',
  '部分原文件不存在，请重新选择': 'filesMissing',
  '部分原文件暂时无法访问，请稍后重试': 'filesUnavailable',
  '原文件暂时无法访问，请稍后重试': 'filesUnavailable',
  '批量下载中断，请重新准备后重试': 'interrupted',
  '批量下载已中断，请重新准备后重试': 'interrupted',
  '批量下载失败，请稍后重试': 'downloadFailed',
  原文件读取失败: 'readFailed',
};
export function localizeError(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const key = serverErrors[message];
  if (key) return i18n.global.t(`errors.${key}`);
  if (error instanceof TypeError || (error instanceof Error && error.name === 'AbortError'))
    return i18n.global.t('errors.network');
  if (i18n.global.locale.value === 'zh-CN' && message) return message;
  return i18n.global.t('errors.generic');
}
