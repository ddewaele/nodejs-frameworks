import { Injectable } from '@nestjs/common';
import { createTransport } from 'nodemailer';
import { config } from '../config/config';

@Injectable()
export class MailService {
  private readonly transport = createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: false,
    ignoreTLS: true,
  });

  /** Milestone 1 contract: exactly one link, to `{baseURL}/invitations/{token}`. */
  async sendInvitation(input: {
    to: string;
    orgName: string;
    inviterName: string;
    role: string;
    token: string;
  }) {
    const link = `${config.appBaseUrl}/invitations/${input.token}`;
    await this.transport.sendMail({
      from: 'TeamSpend <no-reply@teamspend.test>',
      to: input.to,
      subject: `${input.inviterName} invited you to ${input.orgName} on TeamSpend`,
      text: `${input.inviterName} invited you to join ${input.orgName} as ${input.role}.\n\nAccept the invitation (valid for 7 days, works once):\n${link}\n`,
      html: `<p>${escapeHtml(input.inviterName)} invited you to join <strong>${escapeHtml(input.orgName)}</strong> as ${escapeHtml(input.role)}.</p><p><a href="${link}">Accept the invitation</a> (valid for 7 days, works once).</p>`,
    });
  }
}

const escapeHtml = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
