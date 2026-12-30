import { Injectable } from '@nestjs/common';
import 'dotenv/config';
import { Resend } from 'resend';

@Injectable()
export class MailService {
  private resend = new Resend(process.env.MAIL_API_KEY);

  async sendConfirmationEmail(email: string, token: string) {
    const confirmationUrl = `${process.env.FRONTEND_URL}` + `/confirm/${token}`;
    await this.resend.emails.send({
      from: process.env.MAIL_FROM || 'no-reply@myapp.com',
      to: email,
      subject: 'Confirm your email',
      html: `
         <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#f8faf9; margin:0; padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:640px; background-color:#ffffff; border:1px solid #e2e8f0; border-radius:20px; overflow:hidden;">
            <tr>
              <td style="background-color:#09152A; padding:28px 32px 24px;">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                  <tr>
                    <td align="left" style="padding-bottom:22px;">
                      <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                        <tr>
                          <td style="width:34px; height:34px; background-color:#1D9E75; border-radius:10px; text-align:center; vertical-align:middle;">
                            <span style="display:inline-block; color:#ffffff; font-size:16px; line-height:34px; font-weight:700;">•</span>
                          </td>
                          <td style="padding-left:10px; color:#ffffff; font-size:20px; font-weight:600; letter-spacing:-0.2px;">
                            neighbor<span style="font-family:Georgia, serif; font-style:italic;">IQ</span>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>

                <div style="display:inline-block; font-size:12px; font-weight:500; letter-spacing:0.04em; color:#5DCAA5; background-color:rgba(29,158,117,0.15); border:1px solid rgba(29,158,117,0.3); border-radius:999px; padding:6px 14px; margin-bottom:18px;">
                  ACCOUNT CONFIRMATION
                </div>

                <h1 style="margin:0 0 14px; font-family:Georgia, serif; font-size:38px; line-height:1.15; font-weight:400; color:#ffffff;">
                  Confirm your email
                </h1>

                <p style="margin:0; font-size:16px; line-height:1.7; color:rgba(255,255,255,0.68);">
                  You’re one step away from activating your account. Verify your email to start using NeighborIQ with full access.
                </p>
              </td>
            </tr>

            <tr>
              <td style="padding:32px;">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#f8faf9; border:1px solid #e2e8f0; border-radius:16px;">
                  <tr>
                    <td style="padding:24px;">
                      <p style="margin:0 0 14px; font-size:15px; line-height:1.75; color:#5a6a7a;">
                        Click the button below to confirm your email address and finish setting up your account.
                      </p>

                      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 18px;">
                        <tr>
                          <td align="center" style="background-color:#1D9E75; border-radius:10px;">
                            <a
                              href="${confirmationUrl}"
                              style="display:inline-block; padding:14px 24px; font-size:14px; font-weight:600; color:#ffffff; text-decoration:none; border-radius:10px;"
                            >
                              Confirm Email
                            </a>
                          </td>
                        </tr>
                      </table>

                      <p style="margin:0 0 8px; font-size:13px; line-height:1.7; color:#5a6a7a;">
                        If the button doesn’t work, copy and paste this link into your browser:
                      </p>

                      <p style="margin:0; font-size:13px; line-height:1.8; word-break:break-all;">
                        <a href="${confirmationUrl}" style="color:#0F6E56; text-decoration:underline;">
                          ${confirmationUrl}
                        </a>
                      </p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <tr>
              <td style="padding:0 32px 28px;">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                  <tr>
                    <td style="padding:18px 0 0; border-top:1px solid #e2e8f0;">
                      <p style="margin:0 0 8px; font-size:13px; font-weight:600; color:#0F1923;">
                        Didn’t create an account?
                      </p>
                      <p style="margin:0; font-size:13px; line-height:1.75; color:#5a6a7a;">
                        You can safely ignore this email. No changes will be made unless the address is confirmed.
                      </p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <tr>
              <td style="background-color:#ffffff; border-top:1px solid #e2e8f0; padding:18px 32px;">
                <p style="margin:0; font-size:12px; line-height:1.6; color:#5a6a7a;">
                  NeighborIQ • This is an automated message, please do not reply.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
      `,
    });
  }
}
