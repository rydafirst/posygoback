import { COMPANY_FOOTER, CONTACT, FOUNDER, PLATFORM_NAME } from "../../common/brand/brand";
import type { EmailInlineImage } from "../../infrastructure/email/email.port";

export const COLOUR = {
  cream: "#f5f1e0",
  paper: "#fffdf2",
  ink: "#4d3927",
  inkSoft: "#6e5a47",
  inkFaint: "#76644f",
  line: "#e3dcc4",
  onInk: "#e2d8bf",
  yellow: "#f8e87d",
  lime: "#dce88c",
  sky: "#8dd0fb",
  pink: "#f3b2af",
  orange: "#ec905d",
  blue: "#4176c5",
} as const;

export const FONT = "'Instrument Sans','Helvetica Neue',Arial,sans-serif";
export const LABEL = `font-size:11px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;color:${COLOUR.inkFaint}`;

export interface DesignedEmail {
  html: string;
  images: EmailInlineImage[];
}

export interface Pill {
  text: string;
  background: string;
  colour: string;
}

export function escape(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export function row(content: string, padding: string, style = ""): string {
  return `<tr><td style="padding:${padding};${style}">${content}</td></tr>`;
}

export function image(src: string, alt: string, width: number, radius: number): string {
  return `<img src="${src}" width="${width}" alt="${escape(alt)}" style="display:block;border:0;width:100%;max-width:${width}px;height:auto;border-radius:${radius}px">`;
}

function contentId(file: string): string {
  return file.replace(/\.\w+$/, "");
}

export function inline(file: string): string {
  return `cid:${contentId(file)}`;
}

export function inlineImages(siteUrl: string, files: readonly string[]): EmailInlineImage[] {
  const assets = `${siteUrl.replace(/\/$/, "")}/email/brand`;
  return files.map((file) => ({ contentId: contentId(file), filename: file, url: `${assets}/${file}` }));
}

export function pills(items: readonly Pill[]): string {
  return items
    .map(
      (item) =>
        `<span style="display:inline-block;font-size:14px;font-weight:600;padding:8px 12px;border-radius:8px;background:${item.background};color:${item.colour};line-height:20px">${escape(item.text)}</span>`,
    )
    .join(" ");
}

export function whatsappUrl(message: string): string {
  return `https://wa.me/${CONTACT.whatsapp}?text=${encodeURIComponent(message)}`;
}

export function header(badge: string): string {
  return row(
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="left" valign="middle"><img src="${inline("logo.png")}" width="135" height="44" alt="${PLATFORM_NAME}" style="display:block;border:0;width:135px;height:44px"></td><td align="right" valign="middle"><span style="display:inline-block;background:${COLOUR.lime};${LABEL};color:${COLOUR.ink};padding:6px 10px;border-radius:8px">${escape(badge)}</span></td></tr></table>`,
    "8px 28px 0",
  );
}

export function callToAction(title: string, text: string, buttonUrl: string, buttonLabel: string): string {
  return row(
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLOUR.ink};border-radius:20px">
${row(escape(title), "28px 26px 0", `font-size:27px;line-height:31px;font-weight:600;letter-spacing:-0.8px;color:${COLOUR.cream}`)}
${row(escape(text), "12px 26px 0", `font-size:16px;line-height:24px;color:${COLOUR.onInk}`)}
${row(`<a href="${escape(buttonUrl)}" style="display:inline-block;background:${COLOUR.lime};color:${COLOUR.ink};font-size:16px;font-weight:700;text-decoration:none;padding:15px 22px;border-radius:8px">${escape(buttonLabel)}</a>`, "20px 26px 28px")}
</table>`,
    "34px 28px 0",
  );
}

export function signature(closing: string, siteUrl: string): string {
  const site = siteUrl.replace(/\/$/, "");
  return row(
    `${closing}<br><br>Best regards,<br><strong style="font-size:18px">${FOUNDER.name}</strong><br><span style="font-size:14px;color:${COLOUR.inkSoft}">${FOUNDER.title}</span><br><span style="font-size:14px;color:${COLOUR.inkSoft}"><a href="${site}" style="color:${COLOUR.ink}">${site.replace(/^https?:\/\//, "")}</a> · <a href="mailto:${CONTACT.email}" style="color:${COLOUR.ink}">${CONTACT.email}</a> · ${CONTACT.phone}</span>`,
    "32px 28px 0",
    "font-size:16px;line-height:24px",
  );
}

export function footer(tagline: string, forwardNote: string, stopUrl: string): string {
  return `${row(`<div style="height:1px;background:${COLOUR.line};line-height:1px;font-size:1px">&nbsp;</div>`, "32px 28px 8px")}
${row(escape(tagline), "8px 28px 0", LABEL)}
${row(`${escape(COMPANY_FOOTER)}<br>${escape(forwardNote)} Not interested? <a href="${escape(stopUrl)}" style="color:${COLOUR.inkFaint};text-decoration:underline">Don't email me again</a>`, "6px 28px 24px", `font-size:12px;line-height:18px;color:${COLOUR.inkFaint}`)}`;
}

export function page(title: string, preheader: string, body: string): string {
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escape(title)}</title></head>
<body style="margin:0;padding:0;background:${COLOUR.cream}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${escape(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLOUR.cream}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background:${COLOUR.cream};font-family:${FONT};color:${COLOUR.ink}">
${body}
</table>
</td></tr></table>
</body></html>`;
}
