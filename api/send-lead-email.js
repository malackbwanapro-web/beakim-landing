/**
 * Independent Website Lead Email Sender (Vercel Serverless Function)
 * Compiles structured lead details and sends them directly to
 * beakimhospitalitygroup@gmail.com regardless of CRM server availability.
 * Zero external npm dependencies (uses Node.js built-in `tls`) so it always
 * runs cleanly on Vercel static/serverless deployments.
 * Formatted to be 100% parseable by Beakim CRM's Gmail Lead Recovery Engine.
 */

const tls = require('tls');

const EMAIL_CONFIG = Object.freeze({
  TARGET_EMAIL: 'beakimhospitalitygroup@gmail.com',
  RATE_LIMIT_WINDOW_MS: 10 * 60 * 1000,
  RATE_LIMIT_MAX_BUCKETS: 1000,
  RATE_LIMIT_MAX_REQUESTS: 5,
  SMTP_HOST: 'smtp.gmail.com',
  SMTP_PORT: 465,
  SMTP_TIMEOUT_MS: 8500,
  SMTP_EHLO_DOMAIN: 'beakimhospitalitygroup.co.ke',
  RESEND_API_URL: 'https://api.resend.com/emails',
  ALLOWED_HOSTS: Object.freeze(['www.beakimhospitalitygroup.co.ke', 'beakimhospitalitygroup.co.ke']),
  EMAIL_REGEX: /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/
});

const TARGET_EMAIL = EMAIL_CONFIG.TARGET_EMAIL;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanSingleLine(val, maxLen = 120) {
  return String(val || '').replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);
}

const emailRateBuckets = new Map();
function checkLeadEmailRate(req) {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  if (emailRateBuckets.size > 1000) {
    for (const [k, v] of emailRateBuckets.entries()) {
      if (!v || now - v.startedAt >= windowMs) emailRateBuckets.delete(k);
    }
  }
  const realIp = (req.headers && (req.headers['x-real-ip'] || req.headers['x-vercel-forwarded-for'])) || '';
  const xff = (req.headers && req.headers['x-forwarded-for']) ? String(req.headers['x-forwarded-for']).split(',').map(s => s.trim()).filter(Boolean) : [];
  const ip = String(realIp).trim() || (xff.length > 0 ? xff[xff.length - 1] : 'anon');
  const entry = emailRateBuckets.get(ip);
  if (!entry || now - entry.startedAt >= windowMs) {
    emailRateBuckets.set(ip, { startedAt: now, count: 1 });
    return true;
  }
  if (entry.count >= 5) return false;
  entry.count += 1;
  return true;
}

function isAllowedOrigin(origin) {
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') return true;
    if (parsed.protocol !== 'https:') return false;
    const allowedPreviewHost = String(process.env.ALLOWED_PREVIEW_HOST || process.env.VERCEL_URL || '').trim().toLowerCase();
    return parsed.hostname === 'www.beakimhospitalitygroup.co.ke' ||
      parsed.hostname === 'beakimhospitalitygroup.co.ke' ||
      (allowedPreviewHost && parsed.hostname.toLowerCase() === allowedPreviewHost);
  } catch (_) {
    return false;
  }
}

function buildLeadEmailContent(payload) {
  const leadRef = cleanSingleLine(payload.leadRef || payload.idempotencyKey || `WEB-${Date.now()}`, 64);
  const guestName = cleanSingleLine(payload.guestName, 120);
  const guestPhone = cleanSingleLine(payload.guestPhone, 40);
  const guestEmail = cleanSingleLine(payload.guestEmail, 120);
  const propertyName = cleanSingleLine(payload.propertyName || 'Beakim Hospitality', 120);
  const unitPreference = cleanSingleLine(payload.unitPreference || propertyName, 120);
  const checkInDate = cleanSingleLine(payload.checkInDate, 32);
  const checkOutDate = cleanSingleLine(payload.checkOutDate, 32);
  const adults = Number(payload.adults) || 1;
  const children = Number(payload.children) || 0;
  const unitsCount = Math.max(1, Number(payload.unitsCount) || 1);
  const estimatedTotal = Number(payload.estimatedTotal) || 0;
  const preferredContactMethod = cleanSingleLine(payload.preferredContactMethod || 'WhatsApp / Text', 64);
  const selectedAddons = Array.isArray(payload.selectedAddons) ? payload.selectedAddons : [];
  const mealPlan = selectedAddons.some(a => /breakfast/i.test(String(a))) ? 'Bed & Breakfast' : 'Bed Only';
  const specialRequests = String(payload.specialRequests || '').trim().slice(0, 2000);
  const sourceUrl = cleanSingleLine(payload.sourceUrl, 256);
  const idempotencyKey = cleanSingleLine(payload.idempotencyKey, 128);

  const subject = `[${propertyName}] 🛎️ New Lead ${leadRef}: ${guestName} (Prefers ${preferredContactMethod})`;

  // Plain-text fields match extractInquiryFromEmailText() in Beakim CRM/lib/gmail-lead-recovery.js
  const text = [
    `New Booking Lead ${leadRef} from ${guestName}`,
    `Lead Reference: ${leadRef}`,
    `Guest Name: ${guestName}`,
    `Contact Phone: ${guestPhone}`,
    `Guest Email: ${guestEmail || 'Not provided'}`,
    `Preferred Contact: ${preferredContactMethod}`,
    `Property: ${propertyName}`,
    `Unit Preference: ${unitPreference}`,
    `Stay Dates: ${checkInDate} to ${checkOutDate}`,
    `Guests: ${adults} Adults, ${children} Children`,
    `Units: ${unitsCount}`,
    `Meal Plan: ${mealPlan}`,
    `Estimated Total: KES ${estimatedTotal.toLocaleString('en-KE')}`,
    `Special Requests: ${specialRequests || 'None'}`,
    `Idempotency Key: ${idempotencyKey || 'N/A'}`,
    `Source URL: ${sourceUrl || 'Website'}`,
    `Ref: ${leadRef}`
  ].join('\n');

  const html = `
    <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:600px;margin:0 auto;background:#0d2318;color:#f7f4ee;border:1px solid #b8965a;border-radius:12px;overflow:hidden;">
      <div style="padding:20px 24px;border-bottom:1px solid rgba(184,150,90,0.25);background:#132d22;">
        <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#d4b07a;font-weight:700;">Beakim Hospitality Group • Website Lead</div>
        <h2 style="margin:6px 0 0;font-size:20px;color:#ffffff;">${escapeHtml(guestName)} — ${escapeHtml(propertyName)}</h2>
      </div>
      <div style="padding:20px 24px;font-size:14px;line-height:1.6;">
        <table style="width:100%;border-collapse:collapse;">
          <tr><td style="padding:6px 0;color:#d4b07a;width:165px;"><strong>Lead Reference:</strong></td><td style="padding:6px 0;">${escapeHtml(leadRef)}</td></tr>
          <tr><td style="padding:6px 0;color:#d4b07a;"><strong>Guest Name:</strong></td><td style="padding:6px 0;">${escapeHtml(guestName)}</td></tr>
          <tr><td style="padding:6px 0;color:#d4b07a;"><strong>Contact Phone:</strong></td><td style="padding:6px 0;">${escapeHtml(guestPhone)}</td></tr>
          <tr><td style="padding:6px 0;color:#d4b07a;"><strong>Guest Email:</strong></td><td style="padding:6px 0;">${escapeHtml(guestEmail || 'Not provided')}</td></tr>
          <tr><td style="padding:6px 0;color:#d4b07a;"><strong>Preferred Contact:</strong></td><td style="padding:6px 0;">${escapeHtml(preferredContactMethod)}</td></tr>
          <tr><td style="padding:6px 0;color:#d4b07a;"><strong>Property:</strong></td><td style="padding:6px 0;">${escapeHtml(unitPreference)}</td></tr>
          <tr><td style="padding:6px 0;color:#d4b07a;"><strong>Stay Dates:</strong></td><td style="padding:6px 0;">${escapeHtml(checkInDate)} to ${escapeHtml(checkOutDate)}</td></tr>
          <tr><td style="padding:6px 0;color:#d4b07a;"><strong>Guests / Units:</strong></td><td style="padding:6px 0;">${adults} Adults, ${children} Children (${unitsCount} unit${unitsCount > 1 ? 's' : ''})</td></tr>
          <tr><td style="padding:6px 0;color:#d4b07a;"><strong>Meal Plan:</strong></td><td style="padding:6px 0;">${escapeHtml(mealPlan)}</td></tr>
          <tr><td style="padding:6px 0;color:#d4b07a;"><strong>Estimated Total:</strong></td><td style="padding:6px 0;font-weight:700;color:#d4b07a;">KES ${estimatedTotal.toLocaleString('en-KE')}</td></tr>
          <tr><td style="padding:6px 0;color:#d4b07a;"><strong>Special Requests:</strong></td><td style="padding:6px 0;">${escapeHtml(specialRequests || 'None')}</td></tr>
        </table>
      </div>
      <div style="padding:12px 24px;background:#132d22;border-top:1px solid rgba(184,150,90,0.2);font-size:11px;color:#b8c4bc;">
        Idempotency Key: ${escapeHtml(idempotencyKey || 'N/A')} • Source: ${escapeHtml(sourceUrl || 'Website')}
      </div>
    </div>
  `.trim();

  return { leadRef, subject, text, html };
}

function encodeMimeHeader(value) {
  const str = String(value || '');
  return /^[\x20-\x7E]*$/.test(str) ? str : `=?UTF-8?B?${Buffer.from(str, 'utf8').toString('base64')}?=`;
}

function buildMimeMessage({ from, to, replyTo, subject, text, html }) {
  const boundary = `beakim_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const headers = [
    `From: Beakim Hospitality Website <${from}>`,
    `To: <${to}>`,
    ...(replyTo ? [`Reply-To: <${replyTo}>`] : []),
    `Subject: ${encodeMimeHeader(subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`
  ];

  const body = [
    ...headers,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(text, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n'),
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(html, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n'),
    '',
    `--${boundary}--`,
    ''
  ].join('\r\n');

  // Dot-stuff lines beginning with '.' per RFC 5321
  return body.replace(/^\./gm, '..');
}

function buildSmtpCommands(gmailUser, gmailPass, mimePayload) {
  return [
    () => `EHLO ${EMAIL_CONFIG.SMTP_EHLO_DOMAIN}\r\n`,
    () => `AUTH LOGIN\r\n`,
    () => `${Buffer.from(gmailUser, 'utf8').toString('base64')}\r\n`,
    () => `${Buffer.from(gmailPass, 'utf8').toString('base64')}\r\n`,
    () => `MAIL FROM:<${gmailUser}>\r\n`,
    () => `RCPT TO:<${TARGET_EMAIL}>\r\n`,
    () => `DATA\r\n`,
    () => `${mimePayload}\r\n.\r\n`,
    () => `QUIT\r\n`
  ];
}

function sendViaGmailSmtp({ subject, text, html, replyTo }) {
  const gmailUser = (process.env.GMAIL_USER || process.env.GMAIL_RECOVERY_EMAIL || TARGET_EMAIL).trim();
  const rawPass = process.env.GMAIL_APP_PASSWORD || process.env.GMAIL_RECOVERY_APP_PASSWORD || '';
  const gmailPass = rawPass.replace(/\s+/g, '');
  if (!gmailPass) return Promise.resolve(null);

  const mimePayload = buildMimeMessage({
    from: gmailUser,
    to: TARGET_EMAIL,
    replyTo,
    subject,
    text,
    html
  });

  return new Promise((resolve, reject) => {
    const socket = tls.connect(EMAIL_CONFIG.SMTP_PORT, EMAIL_CONFIG.SMTP_HOST, { servername: EMAIL_CONFIG.SMTP_HOST });
    let buffer = '';
    let step = 0;
    let settled = false;

    const finish = (err, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { socket.destroy(); } catch (_) { /* best-effort socket teardown */ }
      if (err) reject(err);
      else resolve(result);
    };

    const timer = setTimeout(() => finish(new Error('Gmail SMTP timeout')), EMAIL_CONFIG.SMTP_TIMEOUT_MS);
    socket.on('error', err => finish(err));

    const commands = buildSmtpCommands(gmailUser, gmailPass, mimePayload);

    socket.on('data', chunk => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop();

      for (const line of lines) {
        if (!line || /^\d{3}-/.test(line)) continue;
        const code = parseInt(line.slice(0, 3), 10);
        if (Number.isNaN(code) || code >= 400) {
          return finish(new Error(`SMTP error at step ${step}: ${line}`));
        }
        if (step < commands.length) {
          socket.write(commands[step]());
          step++;
        } else {
          return finish(null, { provider: 'gmail_smtp_tls', messageId: line });
        }
      }
    });
  });
}

async function sendViaResend({ subject, text, html, replyTo }) {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) return null;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from: process.env.RESEND_FROM_EMAIL || `Beakim Hospitality Website <${TARGET_EMAIL}>`,
      to: [TARGET_EMAIL],
      reply_to: replyTo || undefined,
      subject,
      text,
      html
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `Resend failed with HTTP ${res.status}`);
  }
  return { provider: 'resend', messageId: data.id || null };
}

async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  const origin = req.headers && (req.headers.origin || req.headers.Origin);
  if (origin && !isAllowedOrigin(origin)) {
    return res.status(403).json({ success: false, error: 'Origin not allowed' });
  }
  if (!checkLeadEmailRate(req)) {
    return res.status(429).json({ success: false, error: 'Too many requests. Please wait a few minutes and try again.' });
  }

  try {
    const payload = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});

    if (payload.hp_field || payload.website_hp) {
      return res.status(400).json({ success: false, error: 'Automated bot submission detected' });
    }
    if (!payload.guestName || !payload.guestPhone || !payload.checkInDate || !payload.checkOutDate) {
      return res.status(400).json({ success: false, error: 'Missing required lead fields' });
    }

    const emailContent = buildLeadEmailContent(payload);
    const replyTo = payload.guestEmail && EMAIL_CONFIG.EMAIL_REGEX.test(String(payload.guestEmail).trim())
      ? String(payload.guestEmail).trim()
      : undefined;

    const delivery = (await sendViaGmailSmtp({ ...emailContent, replyTo }))
      || (await sendViaResend({ ...emailContent, replyTo }));

    if (!delivery) {
      return res.status(503).json({
        success: false,
        code: 'EMAIL_NOT_CONFIGURED',
        error: 'Email service is temporarily unavailable.'
      });
    }

    return res.status(200).json({
      success: true,
      leadRef: emailContent.leadRef,
      provider: delivery.provider,
      messageId: delivery.messageId
    });
  } catch (err) {
    console.error('[send-lead-email] Error:', err && err.message ? err.message : err);
    return res.status(500).json({ success: false, error: 'Failed to send inquiry notification.' });
  }
}

module.exports = handler;
module.exports.buildLeadEmailContent = buildLeadEmailContent;
