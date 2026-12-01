import { PLATFORM_NAME } from "../../common/brand/brand";
import { callToAction, COLOUR, type DesignedEmail, escape, footer, header, image, inline, inlineImages, LABEL, page, type Pill, pills, row, signature, whatsappUrl } from "./outreach-email-parts";

export interface CreatorPartnerFields {
  creator: string;
  name: string | null;
  country: string;
  stopUrl: string;
  siteUrl: string;
}

interface Offer {
  colour: string;
  image: string;
  alt: string;
  label: string;
  title: string;
  text: string;
}

const IMAGES = ["logo.png", "today.gif", "ship.gif", "deliver.gif", "pack.gif"] as const;

const PERKS: readonly Pill[] = [
  { text: "Earn on every order you pack", background: COLOUR.yellow, colour: COLOUR.ink },
  { text: "Founding partner in your country", background: COLOUR.lime, colour: COLOUR.ink },
  { text: "Work from home", background: COLOUR.sky, colour: COLOUR.ink },
  { text: "No deposit, no cost to join", background: COLOUR.pink, colour: COLOUR.ink },
  { text: "Your audience fills your hub", background: COLOUR.blue, colour: "#ffffff" },
  { text: "Support from me personally", background: COLOUR.orange, colour: COLOUR.ink },
];

function offers(country: string): readonly Offer[] {
  return [
    {
      colour: COLOUR.lime,
      image: "pack.gif",
      alt: "A hub partner picks, scans and packs a new order at home",
      label: `1 · Be the hub in ${country}`,
      title: "Store sellers' stock at home and pack their orders.",
      text: `Sellers send their stock to you in bulk. When a customer in ${country} orders, you pack it with our app and the courier collects it. You keep 70% of the storage, receiving and packing fees, and the first partner in each country gets an extra 5%.`,
    },
    {
      colour: COLOUR.yellow,
      image: "ship.gif",
      alt: "Stock flying in one bulk shipment from Lagos to a hub abroad",
      label: "2 · Bring the sellers",
      title: "Your audience fills your hub.",
      text: `Many of the people who watch you run businesses, or buy from businesses back home. When you tell them about Posygo, the sellers who join send their stock to the hub in ${country}. More sellers means more orders for you to pack, and more you earn.`,
    },
  ];
}

function offer(item: Offer): string {
  return row(
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${item.colour};border-radius:6px">
${row(image(inline(item.image), item.alt, 508, 12), "18px 18px 0")}
${row(`<span style="font-size:12px;font-weight:700;text-transform:uppercase">${escape(item.label)}</span><br><span style="font-size:20px;line-height:26px;font-weight:600">${escape(item.title)}</span>`, "14px 18px 0")}
${row(escape(item.text), "8px 18px 18px", "font-size:15px;line-height:23px")}
</table>`,
    "18px 28px 0",
  );
}

export function renderCreatorPartner(fields: CreatorPartnerFields): DesignedEmail {
  return { html: creatorHtml(fields), images: inlineImages(fields.siteUrl, IMAGES) };
}

function creatorHtml(fields: CreatorPartnerFields): string {
  const creator = escape(fields.creator);
  const country = escape(fields.country);
  const body = `${header("For creators abroad")}
${row(`Hi ${escape(fields.name ?? "there")},`, "32px 28px 0", "font-size:16px;line-height:24px")}
${row("I think we can make money together.", "14px 28px 0", "font-size:40px;line-height:42px;font-weight:600;letter-spacing:-1.4px")}
${row(`I'm Tolu, a Nigerian founder based in the UK. I came across ${creator} and love how you show our people's life in ${country}. I've spotted a gap in the market, and I think your audience is the key to closing it.`, "16px 28px 0", `font-size:17px;line-height:27px;color:${COLOUR.inkSoft}`)}
${row(
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLOUR.paper};border:1px solid ${COLOUR.line};border-radius:20px">
${row("The gap", "20px 20px 0", LABEL)}
${row(image(inline("today.gif"), "A customer waiting at her door, days passing, with a customs charge to pay", 502, 14), "12px 20px 0")}
${row(`Nigerian businesses already sell to customers in ${country}, our people abroad. But every order travels alone from Lagos. The customer waits two weeks and often pays import duties at her own door. Many never order again, and good businesses lose them.`, "14px 20px 20px", "font-size:16px;line-height:24px")}
</table>`,
  "28px 28px 0",
)}
${row(`What I built`, "40px 28px 0", LABEL)}
${row(`So I built ${PLATFORM_NAME}.`, "6px 28px 0", "font-size:30px;line-height:33px;font-weight:600;letter-spacing:-1px")}
${row(`Sellers send their stock once, in bulk, to a hub in their customers' country. Orders are packed there and delivered in 2–3 days, with no duties at the door.`, "10px 28px 0", `font-size:17px;line-height:27px;color:${COLOUR.inkSoft}`)}
${row(image(inline("deliver.gif"), "A courier walks the parcel to the customer's door: delivered on day 2", 544, 14), "18px 28px 0")}
${row("Where you come in", "40px 28px 0", LABEL)}
${row("One partnership, and your audience is the advantage.", "6px 28px 0", "font-size:30px;line-height:33px;font-weight:600;letter-spacing:-1px")}
${offers(fields.country).map(offer).join("\n")}
${row(`What ${creator} gets`, "36px 28px 0", LABEL)}
${row(pills(PERKS), "10px 28px 0", "line-height:44px")}
${callToAction("Can we talk for 15 minutes this week?", "Send me a message on WhatsApp and I'll walk you through it. Or simply reply to this email.", whatsappUrl(`Hi Tolu, I'm ${fields.creator}. I'd like to hear more about partnering with ${PLATFORM_NAME}`), "Chat with me on WhatsApp")}
${signature(`Your audience trusts you, and I'd love to build this with you in ${country}.`, fields.siteUrl)}
${footer("Sell abroad like a local brand", "Have a manager? I'd be grateful if you could forward this to them.", fields.stopUrl)}`;
  return page(`Let's make money together, ${fields.creator}`, `Run the ${PLATFORM_NAME} hub in ${fields.country} from home, and let your audience fill it with orders.`, body);
}
