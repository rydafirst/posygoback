import { EMAIL_SIGN_OFF } from "../../../common/brand/brand";
import type { EmailMessage } from "../../../infrastructure/email/email.port";

const purchaseOrders = (webUrl: string) => ({ label: "Open purchase orders", url: `${webUrl}/purchase-orders` });

export const WholesaleEmails = {
  purchaseOrderSent: (to: string, reference: string, total: string, webUrl: string): EmailMessage => ({
    to,
    kind: "wholesale.purchase_order_sent",
    subject: `New purchase order ${reference}`,
    text: `We'd like to buy stock from you. Purchase order ${reference} is for ${total}. Check the products and units, then accept or decline it.${EMAIL_SIGN_OFF}`,
    action: purchaseOrders(webUrl),
  }),
  supplierBankChanged: (to: string, summary: string, holdUntil: string, webUrl: string): EmailMessage => ({
    to,
    kind: "wholesale.bank_changed",
    subject: "The bank account for your wholesale payments was changed",
    text: `Payments for stock we buy from you will now go to ${summary}. For your safety we won't pay into it before ${holdUntil}. If you didn't make this change, contact us straight away.${EMAIL_SIGN_OFF}`,
    action: purchaseOrders(webUrl),
  }),
  supplierPaid: (to: string, reference: string, total: string, webUrl: string): EmailMessage => ({
    to,
    kind: "wholesale.supplier_paid",
    subject: `Payment sent for statement ${reference}`,
    text: `We've sent ${total} for statement ${reference}. International transfers usually arrive within a few working days. The statement lists every unit it covers.${EMAIL_SIGN_OFF}`,
    action: purchaseOrders(webUrl),
  }),
  vatRegistrationDecided: (to: string, approved: boolean, reason: string | null, webUrl: string): EmailMessage => ({
    to,
    kind: approved ? "wholesale.vat_verified" : "wholesale.vat_rejected",
    subject: approved ? "Your VAT number is verified" : "We couldn't verify your VAT number",
    text: approved
      ? `We've checked your VAT number. You can now send your own stock to our hub, and we'll store, pack and deliver it for you. Add your selling details and send your first shipment from your dashboard.${EMAIL_SIGN_OFF}`
      : `We couldn't verify your VAT number: ${reason ?? "it didn't match HMRC's records"}. You can correct it and send it again, or keep selling through Posygo's wholesale programme.${EMAIL_SIGN_OFF}`,
    action: { label: "Open your dashboard", url: `${webUrl}/purchase-orders` },
  }),
};
