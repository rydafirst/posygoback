import { COMPANY, COMPANY_DETAILS } from "../../common/brand/brand";
import type { WholesaleSettings } from "../../shared";
import { LegalProfile } from "./legal-profiles";

export const SUPPLY_AGREEMENT_TITLE = "Wholesale Supply Agreement";

type SupplyTerms = Pick<WholesaleSettings, "settlementDays" | "payoutDayOfMonth">;

export function supplyAgreementBody(profile: LegalProfile, terms: SupplyTerms): string {
  const { name, currency, governingLaw, courts, dataProtection } = profile;
  const { settlementDays, payoutDayOfMonth } = terms;

  return `## 1. Parties and electronic signature

1.1 This Wholesale Supply Agreement is between ${COMPANY_DETAILS} ("Posygo", "we", "us" or "our") and the person or business that signs it electronically on our Platform to supply goods for sale in ${name} ("you" or "your"). If you sign for a business, you confirm you have authority to bind it, and "you" means that business.

1.2 Your electronic signature has the same effect as a handwritten one.

1.3 This agreement sits alongside our Fulfilment Services Agreement. Where they conflict for goods sold in ${name}, this agreement applies.

## 2. How the programme works

2.1 We buy goods from you at the wholesale price we agree, and we sell them to customers in ${name} as the seller.

2.2 Each purchase is made under a purchase order that we send through the Platform. A purchase order is binding once you accept it on the Platform.

2.3 You set a recommended retail price for each product. We decide the price customers pay and may run promotions at our own cost.

## 3. Ownership and risk

3.1 Ownership of the goods passes to us when they are delivered to the receiving address named in the purchase order and recorded as received on the Platform. You do not keep ownership or any security over the goods after delivery.

3.2 Risk of loss or damage passes to us on delivery. Before delivery, the goods are at your risk.

3.3 We record the quantity and condition of each delivery with photos. Units that are missing, damaged on arrival or do not match the purchase order are not accepted and we do not pay for them. You may ask for their return at your cost.

## 4. Price and payment

4.1 The price of each unit is the wholesale price in the accepted purchase order, in ${currency} unless the purchase order states otherwise.

4.2 We pay for each unit once the customer's return period for it has ended. Payments are made on or around day ${payoutDayOfMonth} of each month for units whose return period ended in the month before, with a statement showing units sold, returns and any deductions.

4.3 By the end of ${settlementDays} days after a delivery is received, we will either pay for every unit from that delivery that is still unsold, or return those units to you at our cost. We choose which.

4.4 We pay to the bank account you register on the Platform. Changes to that account take effect only after we verify them, and we may delay a payment while we do so.

4.5 You must give us an invoice for each delivery addressed to ${COMPANY.legalName}, showing our VAT number where we have one, the country of origin of the goods and any statement needed to claim reduced customs duty.

## 5. Returns and faulty goods

5.1 If a customer returns a unit in resaleable condition, we put it back into our stock and reverse the payment due for it.

5.2 For each product you choose the return period our customers get: at least the period the law gives them, or longer. You must tell us if a product is sealed for health or hygiene reasons, so that we can refuse returns of opened units.

5.3 If a unit is faulty, unsafe or not as described, you will refund what we paid for it, or we will deduct that amount from the next payment. You will also cover reasonable costs we incur because of the fault, including a product recall.

## 6. Your promises about the goods

6.1 You promise that the goods:
- are made and supplied lawfully and are safe for their intended use;
- match the descriptions, images, ingredients, dimensions and commodity codes you give us;
- comply with the product, labelling and safety rules that apply in ${name};
- do not infringe anyone else's intellectual property; and
- are not counterfeit, stolen or restricted.

6.2 You will give us the product information, safety information and documents we reasonably ask for, and you will cooperate with any recall or safety investigation.

6.3 You are responsible for your own export paperwork, export licences and the rules on receiving payment for exports in your own country.

## 7. Restricted products

7.1 We do not accept products in categories we have restricted in ${name}. We may refuse or stop listing any product for safety, legal or commercial reasons.

## 8. Liability

8.1 Nothing in this agreement limits liability for death or personal injury caused by negligence, fraud, or anything else that cannot be limited by law.

8.2 Apart from our obligation to pay for goods under section 4, our total liability to you under this agreement in any 12 months is limited to the total wholesale price of the goods we bought from you in that period.

8.3 You will compensate us for losses we suffer because goods you supplied break the promises in section 6.

## 9. Data protection

9.1 Each of us will handle personal data under ${dataProtection}. Customer personal data for sales in ${name} belongs to us as the seller, and we share with you only what you need to deal with a product issue.

## 10. Ending this agreement

10.1 Either of us may end this agreement with 30 days' written notice through the Platform.

10.2 Purchase orders already accepted continue under these terms until settled under section 4.

## 11. General

11.1 We may update this agreement by publishing a new version on the Platform. A new version applies to purchase orders you accept after it is published.

11.2 This agreement is governed by ${governingLaw}, and ${courts} have exclusive jurisdiction.
`;
}
