import nodemailer from 'nodemailer';
import { config } from './config.js';

export type EmailPurpose = 'register' | 'reset' | 'bind';
export type VerificationEmail = { email: string; code: string; purpose: EmailPurpose };
export type EmailSender = (message: VerificationEmail) => Promise<void>;

export function configuredEmailSender(): EmailSender | undefined {
  const mail = config.mail;
  if (!mail.host || !mail.user || !mail.password || !mail.from) return undefined;
  const transport = nodemailer.createTransport({
    host: mail.host,
    port: mail.port,
    secure: mail.secure,
    requireTLS: !mail.secure,
    auth: { user: mail.user, pass: mail.password },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  return async ({ email, code, purpose }) => {
    const action = {
      register: '注册账号 / Create account',
      reset: '重置密码 / Reset password',
      bind: '绑定邮箱 / Verify email',
    }[purpose];
    await transport.sendMail({
      from: { name: 'GRXPLORE', address: mail.from },
      to: email,
      subject: `GRXPLORE ${action}`,
      text: `您的验证码 / Your verification code: ${code}\n\n${action}\n10 分钟内有效，请勿向他人透露。\nValid for 10 minutes. Do not share this code.\n\n如非本人操作，请忽略此邮件。\nIf you did not request this, ignore this email.`,
    });
  };
}
