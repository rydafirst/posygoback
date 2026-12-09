import { CONTACT, COMPANY_DETAILS } from "../../common/brand/brand";
import { LegalProfile } from "./legal-profiles";

export const TERMS_OF_SALE_TITLE = "Terms of Sale";

const CANCELLATION_DAYS = 14;
const REFUND_DAYS = 14;

export function termsOfSaleBody(profile: LegalProfile): string {
  const { name, currency, governingLaw, courts, dataProtection } = profile;
  const consumerLaw = profile.consumer ? `, including ${profile.consumer}` : "";

  return `## 1. Who you are buying from

1.1 These Terms of Sale apply when you buy products for delivery in ${name} on posygo.com, on a brand's store on posygo.com, or through a Posygo button on a brand's own website.

1.2 The seller is ${COMPANY_DETAILS} ("Posygo", "we", "us" or "our"). We buy these products from the brands that make them and sell them to you ourselves. Your contract is with us, not with the brand.

1.3 You can contact us at ${CONTACT.email}. Your order confirmation and order page also show how to reach us.

1.4 These terms are for consumers buying for their own use. Nothing in them affects your legal rights as a consumer${consumerLaw}.

## 2. Your order

2.1 Product descriptions, photos and sizes come from the brand that makes the product. We check them, but small differences in colour or finish may appear on your screen.

2.2 Your contract with us starts when we email you to confirm your order. If we cannot accept your order, for example because the product has just sold out or there is an obvious mistake in the price, we will tell you and refund anything you have paid.

## 3. Prices and payment

3.1 Prices are in ${currency} and include VAT where it applies. The delivery charge, if any, is shown before you pay.

3.2 You pay by card or another method shown at checkout. Payments are handled by our payment provider, and we never see your full card details.

3.3 We take payment when you place your order.

## 4. Delivery

4.1 We deliver to addresses in ${name} only. Your products are already in ${name}, so they are delivered locally, with tracking, and there are no customs charges for you to pay.

4.2 If your delivery is late, contact us. If we have not delivered within 30 days of your order, you may cancel and we will refund you in full.

4.3 The products are your responsibility from the time they are delivered to the address you gave us, and they become yours once you have paid for them.

## 5. Changing your mind

5.1 You can cancel your order for any reason within ${CANCELLATION_DAYS} days of the day you receive it. Tell us from your order page or by emailing ${CONTACT.email}. You don't need to give a reason. Some products give you longer, and the product page shows how long.

5.2 Send the products back within ${CANCELLATION_DAYS} days of telling us. We will tell you where to send them. Unless the product is faulty or not as described, you pay the cost of sending it back.

5.3 We refund the price and the standard delivery charge within ${REFUND_DAYS} days of receiving the products back, or of receiving proof that you have sent them, whichever is sooner. We refund to the payment method you used.

5.4 You may handle the products as you would in a shop to check them. If they have been used more than that, we may reduce your refund to reflect the loss in value.

5.5 This right does not apply to:
- sealed products, such as cosmetics, toiletries and underwear, that are not suitable for return for health or hygiene reasons once you have opened them;
- food and other products that go off quickly;
- products made to your own specification or clearly personalised.

## 6. Faulty products

6.1 Products must be as described, fit for purpose and of satisfactory quality. If something is wrong, contact us with your order number and, where you can, a photo.

6.2 Within 30 days of delivery you can reject a faulty product and get a full refund. After that, or if you prefer, we will repair or replace it, and if that does not fix the problem you can have a refund or a price reduction. We pay the cost of returning faulty products.

## 7. Our responsibility to you

7.1 We are responsible for loss or damage you suffer that is a foreseeable result of us breaking these terms or failing to use reasonable care and skill. We are not responsible for loss or damage that is not foreseeable.

7.2 We do not exclude or limit our liability for death or personal injury caused by our negligence, for fraud, for breaking your legal rights in relation to the products, or for defective products under product liability law.

7.3 We only supply products for domestic and private use.

## 8. Your personal data

8.1 We use your details to deliver your order, deal with returns and keep the records the law requires, under ${dataProtection}. Our Privacy Policy explains how. We share with the brand only what they need to deal with a problem with a product, and never your card details.

## 9. Complaints and the law

9.1 If you are unhappy, email ${CONTACT.email} and we will try to put things right.

9.2 These terms are governed by ${governingLaw}. You can bring legal proceedings in ${courts}, or in the courts of the part of ${name} where you live.

9.3 We may update these terms from time to time. The version that applies to your order is the one shown when you placed it.
`;
}
