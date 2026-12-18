import nodemailer from "nodemailer";
import { env } from "../config/env";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

export async function sendCompanyTeamInvitation(input: {
  email: string;
  companyName: string;
  inviterName: string;
  invitationUrl: string;
}): Promise<void> {
  if (!env.SMTP_HOST || !env.SMTP_FROM) {
    throw new Error("TEAM_EMAIL_NOT_CONFIGURED");
  }

  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    auth:
      env.SMTP_USER && env.SMTP_PASSWORD
        ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD }
        : undefined,
  });
  const companyName = escapeHtml(input.companyName);
  const inviterName = escapeHtml(input.inviterName);

  await transporter.sendMail({
    from: env.SMTP_FROM,
    to: input.email,
    subject: `Invitación al equipo de ${input.companyName.replace(/[\r\n]/g, " ")} en goDocumento`,
    text: `${input.inviterName} te invitó al equipo de ${input.companyName} en goDocumento. Acepta la invitación: ${input.invitationUrl}`,
    html: `<p>${inviterName} te invitó al equipo de <strong>${companyName}</strong> en goDocumento.</p><p><a href="${input.invitationUrl}">Aceptar invitación</a></p><p>El enlace vence en 7 días.</p>`,
  });
}
