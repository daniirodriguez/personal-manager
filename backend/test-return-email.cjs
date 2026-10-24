require('dotenv').config();
const nodemailer = require('nodemailer');

async function main() {
  const {
    SMTP_HOST,
    SMTP_PORT,
    SMTP_SECURE,
    SMTP_USER,
    SMTP_PASSWORD,
    MAIL_FROM,
    MAIL_TO,
  } = process.env;

  if (
    !SMTP_HOST ||
    !SMTP_USER ||
    !SMTP_PASSWORD ||
    !MAIL_FROM ||
    !MAIL_TO
  ) {
    throw new Error('Falta configurar alguna variable SMTP en backend/.env');
  }

  const transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT || 465),
    secure: SMTP_SECURE === 'true',
    auth: {
      user: SMTP_USER,
      pass: SMTP_PASSWORD.replace(/\s+/g, ''),
    },
  });

  await transporter.verify();
  console.log('Conexión SMTP verificada.');

  const result = await transporter.sendMail({
    from: MAIL_FROM,
    to: MAIL_TO,
    subject: 'Prueba del sistema de devoluciones del ERP',
    text: [
      'El sistema de correo del ERP funciona correctamente.',
      '',
      'Esta es una prueba del servicio de recordatorios de devoluciones.',
      'No se ha modificado ningún producto.',
      '',
      'Los recordatorios automáticos están previstos para 7 y 3 días antes de la fecha límite.',
    ].join('\n'),
  });

  console.log('Correo enviado correctamente.');
  console.log('Identificador:', result.messageId);
}

main().catch((error) => {
  console.error('Error enviando el correo:', error.message);
  process.exitCode = 1;
});
