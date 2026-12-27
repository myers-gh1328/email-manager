import { createServer, type AddressInfo, type Server } from 'node:net';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

interface ReceivedMail {
  auth: string;
  from: string;
  recipients: string[];
  data: string;
}

/** Minimal SMTP server, so these tests run the real nodemailer package over a socket. */
function startSmtpServer(rejectRecipient = '') {
  const mail: ReceivedMail = { auth: '', from: '', recipients: [], data: '' };
  const server = createServer((socket) => {
    let buffer = '';
    let inData = false;
    const reply = (line: string) => socket.write(`${line}\r\n`);
    const handleCommand = (line: string) => {
      const verb = line.toUpperCase();
      if (verb.startsWith('EHLO')) return reply('250-localhost\r\n250 AUTH PLAIN');
      if (verb.startsWith('AUTH PLAIN')) {
        mail.auth = Buffer.from(line.slice('AUTH PLAIN '.length), 'base64').toString('utf8');
        return reply('235 ok');
      }
      if (verb.startsWith('MAIL FROM:')) {
        mail.from = line.slice('MAIL FROM:'.length);
        return reply('250 ok');
      }
      if (verb.startsWith('RCPT TO:')) {
        const recipient = line.slice('RCPT TO:'.length);
        if (rejectRecipient && recipient.includes(rejectRecipient)) return reply('550 no such user');
        mail.recipients.push(recipient);
        return reply('250 ok');
      }
      if (verb === 'DATA') {
        inData = true;
        return reply('354 go ahead');
      }
      if (verb === 'QUIT') {
        reply('221 bye');
        return socket.end();
      }
      return reply('250 ok');
    };
    socket.on('error', () => undefined);
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      for (;;) {
        const terminator = inData ? '\r\n.\r\n' : '\r\n';
        const end = buffer.indexOf(terminator);
        if (end < 0) return;
        const part = buffer.slice(0, end);
        buffer = buffer.slice(end + terminator.length);
        if (inData) {
          mail.data = part;
          inData = false;
          reply('250 queued');
        } else {
          handleCommand(part);
        }
      }
    });
    reply('220 localhost ESMTP');
  });
  return new Promise<{ server: Server; port: number; mail: ReceivedMail }>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: (server.address() as AddressInfo).port, mail }));
  });
}

describe('sendOutboundEmail over SMTP', () => {
  let server: Server | undefined;

  beforeEach(() => {
    vi.resetModules();
    vi.doUnmock('nodemailer');
  });

  afterEach(async () => {
    vi.doUnmock('../src/lib/server/app');
    vi.doUnmock('../src/lib/server/settings');
    await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
    server = undefined;
  });

  test('delivers one authenticated message to exactly the requested recipient', async () => {
    const smtp = await startSmtpServer();
    server = smtp.server;
    const { sendOutboundEmail } = await loadMailer(smtp.port);

    const result = await sendOutboundEmail({ to: 'maya@example.com', subject: 'Class details', text: 'Hello <Maya>' });

    expect(smtp.mail.auth).toBe('\0instructor\0test-only');
    expect(smtp.mail.from).toContain('<instructor@example.com>');
    expect(smtp.mail.recipients).toHaveLength(1);
    expect(smtp.mail.recipients[0]).toContain('<maya@example.com>');
    expect(smtp.mail.data).toContain('From: Dive Desk <instructor@example.com>');
    expect(smtp.mail.data).toContain('Subject: Class details');
    expect(smtp.mail.data).toContain(`Message-ID: ${result.messageId}`);
    expect(smtp.mail.data).toContain('<p>Hello &lt;Maya&gt;</p>');
    expect(result.providerMessage).toBe(result.messageId);
  });

  test('fails when the server refuses the recipient', async () => {
    const smtp = await startSmtpServer('maya@example.com');
    server = smtp.server;
    const { sendOutboundEmail } = await loadMailer(smtp.port);

    await expect(sendOutboundEmail({ to: 'maya@example.com', subject: 'Hi', text: 'Hello' })).rejects.toThrow();
    expect(smtp.mail.data).toBe('');
  });

  test('refuses a malformed recipient instead of guessing an address from it', async () => {
    const smtp = await startSmtpServer();
    server = smtp.server;
    const { sendOutboundEmail } = await loadMailer(smtp.port);

    await expect(
      sendOutboundEmail({ to: 'maya@example.com <other@example.net>', subject: 'Hi', text: 'Hello' })
    ).rejects.toThrow();
    expect(smtp.mail.recipients).toEqual([]);
    expect(smtp.mail.data).toBe('');
  });
});

async function loadMailer(port: number) {
  vi.doMock('../src/lib/server/app', () => ({ repo: { recordEmailTestAudit: vi.fn(), getSetting: vi.fn() } }));
  vi.doMock('../src/lib/server/settings', () => ({
    getSettings: () => ({
      smtpHost: '127.0.0.1',
      smtpPort: String(port),
      smtpUser: 'instructor',
      smtpAuthMethod: 'password',
      smtpAllowSelfSignedCertificate: false,
      smtpFrom: 'Dive Desk <instructor@example.com>',
      emailTestModeEnabled: false,
      emailSignature: '',
      publicBaseUrl: 'https://contact.example.com'
    }),
    getSmtpPassword: () => 'test-only'
  }));
  return import('../src/lib/server/mailer');
}
