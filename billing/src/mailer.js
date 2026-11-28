let cachedTransporter = null;
let cachedKey = '';

/**
 * Lazy nodemailer transporter built from the admin SMTP settings. Transporters
 * are cached until the config fingerprint changes so admin edits take effect
 * without a restart, while normal sends reuse the connection pool.
 */
function getTransporter(settings, nodemailer) {
  const smtp = settings.smtp || {};
  if (!smtp.host || !smtp.from) {
    return null;
  }
  const key = [smtp.host, smtp.port, smtp.secure, smtp.user, smtp.pass, smtp.from].join('|');
  if (cachedTransporter && cachedKey === key) {
    return cachedTransporter;
  }
  cachedTransporter = nodemailer.createTransport({
    host: smtp.host,
    port: Number(smtp.port || 465),
    secure: smtp.secure !== false,
    auth: smtp.user && smtp.pass ? { user: smtp.user, pass: smtp.pass } : undefined,
  });
  cachedKey = key;
  return cachedTransporter;
}

/** The registration verification email. `from` always comes from SMTP settings. */
function buildVerificationMail({ smtpFrom, siteName, email, code }) {
  const name = siteName || 'Banchat';
  return {
    from: smtpFrom,
    to: email,
    subject: `${name} 注册验证码：${code}`,
    text: `你的 ${name} 注册验证码是 ${code}，10 分钟内有效。如果这不是你本人的操作，请忽略这封邮件。`,
    html: `
      <div style="max-width:520px;margin:0 auto;font-family:-apple-system,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;color:#1f2329;">
        <h2 style="font-size:18px;margin:0 0 16px;">${name} 注册验证码</h2>
        <p style="margin:0 0 16px;font-size:14px;color:#4b5563;">你的注册验证码：</p>
        <div style="font-size:32px;font-weight:700;letter-spacing:8px;color:#1f2329;margin:0 0 16px;">${code}</div>
        <p style="margin:0 0 8px;font-size:13px;color:#6b7280;">10 分钟内有效；请勿泄露给任何人。</p>
        <p style="margin:0;font-size:13px;color:#6b7280;">如果这不是你本人的操作，请忽略这封邮件。</p>
      </div>`,
  };
}

module.exports = { getTransporter, buildVerificationMail };
