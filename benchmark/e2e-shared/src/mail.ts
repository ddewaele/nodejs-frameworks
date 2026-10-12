/** Mailpit REST client (spec 03 §3.6). Implementations send SMTP to localhost:1125. */
export interface MailMessage {
  id: string;
  to: string[];
  subject: string;
  text: string;
}

export class MailCatcher {
  private readonly baseUrl: string;

  constructor(baseUrl: string = process.env.MAILPIT_URL ?? "http://localhost:8125") {
    this.baseUrl = baseUrl;
  }

  async clear(): Promise<void> {
    const res = await fetch(`${this.baseUrl}/api/v1/messages`, { method: "DELETE" });
    if (!res.ok) throw new Error(`Mailpit clear failed: ${res.status}`);
  }

  async messagesTo(email: string): Promise<MailMessage[]> {
    const list = (await (
      await fetch(`${this.baseUrl}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)
    ).json()) as { messages?: unknown[] };
    const out: MailMessage[] = [];
    for (const m of (list.messages ?? []) as {
      ID: string;
      Subject: string;
      To: { Address: string }[];
    }[]) {
      const full = (await (await fetch(`${this.baseUrl}/api/v1/message/${m.ID}`)).json()) as {
        Text?: string;
      };
      out.push({
        id: m.ID,
        subject: m.Subject,
        to: m.To.map((t) => t.Address),
        text: String(full.Text ?? ""),
      });
    }
    return out;
  }

  /**
   * Waits for an invitation email to `email` and returns its link. Contract: the email contains
   * exactly one link whose path starts with `/invitations/`.
   */
  async waitForInvitationLink(email: string, timeoutMs = 30_000): Promise<string> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      for (const m of await this.messagesTo(email)) {
        const link = m.text.match(/https?:\/\/[^\s"<>)]+\/invitations\/[^\s"<>)]+/)?.[0];
        if (link) return link;
      }
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error(`No invitation email for ${email} within ${timeoutMs} ms`);
  }
}
