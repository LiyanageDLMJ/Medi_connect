import nodemailer from 'nodemailer';
import { getConfig } from '../Config/env';

export const isEmailEnabled = (): boolean => getConfig().email !== undefined;

export interface ResetEmail {
  to: string;
  resetLink: string;
  expiresInMinutes: number;
}

export const sendPasswordResetEmail = async ({ to, resetLink, expiresInMinutes }: ResetEmail): Promise<void> => {
  const account = getConfig().email;
  if (!account) throw new Error('Email is not configured');

  const instructions = `Use this link to reset your password. It works once and expires in ${expiresInMinutes} minutes.`;
  const ignoreNote = 'If you did not ask for this, ignore this email.';
  const transporter = nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: account });
  await transporter.sendMail({
    from: account.user,
    to,
    subject: 'Reset your MediConnect password',
    text: `${instructions}\n${resetLink}\n\n${ignoreNote}`,
    html: `<p>${instructions}</p><p><a href="${resetLink}">${resetLink}</a></p><p>${ignoreNote}</p>`,
  });
};
