require('dotenv').config();
const nodemailer = require('nodemailer');

async function main() {
  const required = [
    'SMTP_HOST',
    'SMTP_PORT',
    'SMTP_USER',
    'SMTP_PASSWORD',
    'MAIL_FROM',
    'MAIL_TO',
  ];

  for (const key of required) {
    if (!process.env[key]) {
      throw new Error(`Falta la variable ${key} en backend/.env`);
    }
  }

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT),
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASSWORD.replace(/\s+/g, ''),
    },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
  });

  await transporter.verify();
  console.log('Conexión SMTP verificada correctamente.');

  const info = await transporter.sendMail({
    from: process.env.MAIL_FROM,
    to: process.env.MAIL_TO,
    subject: 'Prueba de correo — DRR Sneakers ERP',
    text: 'El envío de correos del ERP funciona correctamente.',
  });

  console.log('Correo enviado. Identificador:', info.messageId);
}

main().catch((error) => {
  console.error('Error al probar el correo:', error.message);
  process.exitCode = 1;
});
