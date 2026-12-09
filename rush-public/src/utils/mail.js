const nodemailer = require('nodemailer');

const createMailer = ({ gmailUser, gmailPassword, mailFrom, production, mailOnlyTo = [] }) => {
  const configured = Boolean(gmailUser && gmailPassword);
  let transport = null;

  const getTransport = () => {
    if (!transport) {
      transport = nodemailer.createTransport({
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        auth: { user: gmailUser, pass: gmailPassword },
      });
    }
    return transport;
  };

  const sendCode = async (email, code, minutes) => {
    if (!configured) {
      if (production) throw new Error('Mail is not configured');
      console.log(`[mail] to=${email} code=${code}`);
      return;
    }
    const text = [
      `Your AKPsi rush sign-in code is ${code}.`,
      '',
      `It expires in ${minutes} minutes.`,
      '',
      "If you didn't ask for this, you can ignore this email.",
    ].join('\n');
    const html = `<div style="font-family:Helvetica,Arial,sans-serif;color:#2e2e2e;max-width:480px">
  <p style="text-transform:uppercase;letter-spacing:3px;font-size:12px;color:#777">Alpha Kappa Psi · Georgia Tech Rush</p>
  <p>Your sign-in code is</p>
  <p style="font-size:32px;letter-spacing:8px;font-weight:bold;margin:8px 0">${code}</p>
  <p>It expires in ${minutes} minutes.</p>
  <p style="color:#777;font-size:13px">If you didn't ask for this, you can ignore this email.</p>
</div>`;
    if (mailOnlyTo.length && !mailOnlyTo.includes(email.toLowerCase())) {
      console.log(`[mail] held for ${email} (MAIL_ONLY_TO)`);
      return;
    }
    await getTransport().sendMail({
      from: { name: mailFrom, address: gmailUser },
      to: email,
      subject: 'Your rush sign-in code',
      text,
      html,
    });
  };

  return { configured, sendCode };
};

module.exports = { createMailer };
