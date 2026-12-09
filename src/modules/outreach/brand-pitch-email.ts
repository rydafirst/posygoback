import { PLATFORM_NAME } from "../../common/brand/brand";
import { callToAction, COLOUR, type DesignedEmail, escape, footer, header, image, inline, inlineImages, LABEL, page, type Pill, pills, row, signature, whatsappUrl } from "./outreach-email-parts";

export interface BrandPitchFields {
  business: string;
  name: string | null;
  stopUrl: string;
  siteUrl: string;
}

interface Step {
  colour: string;
  image: string;
  alt: string;
  label: string;
  title: string;
}

const STEPS: readonly Step[] = [
  {
    colour: COLOUR.yellow,
    image: "ship.gif",
    alt: "Stock flying in one bulk shipment from Lagos to a Posygo hub abroad",
    label: "1 · Send once, in bulk",
    title: "Your stock goes in one shipment to our hub in your customers' country, like the UK.",
  },
  { colour: COLOUR.lime, image: "pack.gif", alt: "A hub worker picks, scans and packs a new order", label: "2 · A customer orders", title: "Our hub picks, checks and packs it the same day." },
  {
    colour: COLOUR.sky,
    image: "deliver.gif",
    alt: "A courier walks the parcel to the customer's door: delivered on day 2",
    label: "3 · Delivered locally",
    title: "Your customer gets it from close by, with no duties at the door.",
  },
];

const BENEFITS: readonly Pill[] = [
  { text: "Delivered locally", background: COLOUR.yellow, colour: COLOUR.ink },
  { text: "No customs charge for customers", background: COLOUR.pink, colour: COLOUR.ink },
  { text: "Local delivery prices", background: COLOUR.sky, colour: COLOUR.ink },
  { text: "Every order tracked from Lagos", background: COLOUR.lime, colour: COLOUR.ink },
  { text: "No warehouse to run", background: COLOUR.blue, colour: "#ffffff" },
  { text: "Pay only for what you use", background: COLOUR.orange, colour: COLOUR.ink },
];

const IMAGES = ["logo.png", "today.gif", ...STEPS.map((item) => item.image)];

function step(item: Step): string {
  return row(
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${item.colour};border-radius:6px">
${row(image(inline(item.image), item.alt, 508, 12), "18px 18px 0")}
${row(`<span style="font-size:12px;font-weight:700;text-transform:uppercase">${escape(item.label)}</span><br><span style="font-size:20px;line-height:26px;font-weight:600">${escape(item.title)}</span>`, "14px 18px 18px")}
</table>`,
    "18px 28px 0",
  );
}

export function brandPitchWhatsappUrl(): string {
  return whatsappUrl(`Hi Tolu, I'd like to know more about ${PLATFORM_NAME}`);
}

export function renderBrandPitch(fields: BrandPitchFields): DesignedEmail {
  return { html: pitchHtml(fields), images: inlineImages(fields.siteUrl, IMAGES) };
}

function pitchHtml(fields: BrandPitchFields): string {
  const brand = escape(fields.business);
  const body = `${header("For brands selling abroad")}
${row(`Hi ${escape(fields.name ?? "there")},`, "32px 28px 0", "font-size:16px;line-height:24px")}
${row(`Your customers abroad shouldn't wait two weeks for ${brand}.`, "14px 28px 0", "font-size:40px;line-height:42px;font-weight:600;letter-spacing:-1.4px")}
${row(`I'm Tolu, founder of ${PLATFORM_NAME}. I noticed ${brand} ships from Lagos to customers abroad, in places like the UK. Here's a faster, cheaper way to get your orders to them.`, "16px 28px 0", `font-size:17px;line-height:27px;color:${COLOUR.inkSoft}`)}
${row(
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLOUR.paper};border:1px solid ${COLOUR.line};border-radius:20px">
${row("Today", "20px 20px 0", LABEL)}
${row(image(inline("today.gif"), "A customer waiting at her door, days passing, with a customs charge to pay", 502, 14), "12px 20px 0")}
${row("Every order travels alone from Lagos. Your customer waits one to two weeks, and is often asked to pay import duties at her own door. Many don't order again, not because of your product, but because of the delivery.", "14px 20px 20px", "font-size:16px;line-height:24px")}
</table>`,
  "28px 28px 0",
)}
${row(`With ${PLATFORM_NAME}`, "40px 28px 0", LABEL)}
${row("Sell abroad like a local brand.", "6px 28px 0", "font-size:30px;line-height:33px;font-weight:600;letter-spacing:-1px")}
${STEPS.map(step).join("\n")}
${row(`What ${brand} gets`, "36px 28px 0", LABEL)}
${row(pills(BENEFITS), "10px 28px 0", "line-height:44px")}
${callToAction(`Can I show you how it would work for ${fields.business}?`, "Send me a message on WhatsApp and I'll walk you through it. Or simply reply to this email.", brandPitchWhatsappUrl(), "Chat with me on WhatsApp")}
${signature(`Thank you for your time. I'd love to help ${brand}'s customers abroad get their orders faster.`, fields.siteUrl)}
${footer("Sell abroad like a local brand", "Not the right person? I'd be grateful if you could forward this to whoever handles delivery.", fields.stopUrl)}`;
  return page(`Faster delivery for ${fields.business}'s customers abroad`, `Your customers abroad could get ${fields.business} orders from close by, with no duties at the door.`, body);
}
