// Optional email delivery. Configure SMTP_URL (e.g. smtps://user:pass@smtp.example.com:465)
// and MAIL_FROM. Without SMTP the application keeps working: staff copy the invitation link.
let transport;
const configured = () => Boolean(process.env.SMTP_URL);
function transporter() {
    if (!transport) transport = require('nodemailer').createTransport(process.env.SMTP_URL);
    return transport;
}
async function send({ to, subject, text }) {
    if (!configured() || !to) return false;
    try {
        await transporter().sendMail({ from: process.env.MAIL_FROM || 'Smart Attendance <no-reply@localhost>', to, subject, text });
        return true;
    } catch {
        console.error('Email delivery failed. Check SMTP_URL and MAIL_FROM.');
        return false;
    }
}
const frontendUrl = () => (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');

// Builds an activation invitation, emails it when SMTP is configured and returns what staff may share.
async function invitation(account, rawToken) {
    const activationUrl = `${frontendUrl()}/activate?token=${rawToken}`;
    const emailed = await send({
        to: account.email,
        subject: 'Activate your Smart Attendance account',
        text: `Hello ${account.name},\n\nAn account was created for you. Set your password within 72 hours:\n${activationUrl}\n\nIf you did not expect this email, ignore it.`
    });
    return { activationUrl, expiresAt: account.activationTokenExpiry, emailed };
}

module.exports = { configured, send, invitation, frontendUrl };
