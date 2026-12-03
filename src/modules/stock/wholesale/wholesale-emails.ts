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
};
