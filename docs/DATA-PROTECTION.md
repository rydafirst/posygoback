# Data protection, data loss prevention and incident response

Owner: Tolulope Olonibua, director, POSYGO LTD. Reviewed every 12 months, and after any incident.

## What we hold and why

- Sellers' customers' (Recipients') names, delivery addresses, emails and phone numbers, only to deliver orders, handle returns and claims, and support the seller.
- Posygo is the seller's processor for Recipient data (Fulfilment Services Agreement, section 16). We never sell it or use it for marketing.
- From Shopify we request only name, email, phone and address, because a parcel can't be delivered without them.

## Retention

- Retention periods are set out in the Privacy Policy, section 11.
- When a shop uninstalls the Posygo Shopify app, its access token is deleted at once. Shopify's shop/redact request deletes the shop's connection record.
- Proof-of-address documents are deleted automatically after 90 days.

## Data loss prevention

- Encryption: all traffic uses HTTPS/TLS. The database, files and backups are encrypted at rest (AES-256 at Railway, Cloudflare R2 for files). Shopify access tokens are encrypted again by the application before storage.
- Least access: staff see only what their role allows. Two-step sign-in is required for every staff and partner account. Passwords must be at least 8 characters.
- Files open through short-lived signed links. Each opening of an identity or business document is written to the audit log.
- Every change to orders, stock, money, accounts and settings is written to the audit log with who, when and from where.
- Test and production use separate databases and keys. Test data never contains real customers' details.
- Personal data is not copied to personal devices, spreadsheets or email, except a single order's details when needed to resolve a delivery issue.
- The production database is backed up daily, and a restore is tested every 6 months.

## Incident response

1. **Contain.** Anyone who suspects a breach (lost data, unexpected access, leaked key) tells the director straight away at hello@posygo.com. The director revokes the affected keys, sessions or accounts and stops the cause.
2. **Assess.** Work out what data and whose was affected, how, and when, using the audit log and service logs. Keep a written record from the start.
3. **Notify.**
   - Tell affected sellers (the controllers) without undue delay, and within 48 hours of becoming aware, so they can meet their own duties.
   - Tell the ICO within 72 hours where the breach is likely to put people's rights at risk.
   - Tell affected people directly where the risk is high.
   - Tell Shopify where Shopify merchants' data is involved.
4. **Fix and learn.** Rotate secrets, patch the cause, and add a test or control so it can't happen the same way again. Note the outcome in this file.

## Requests from people and shops

- Shopify customers/data_request and customers/redact requests are logged. We hold Recipient data only inside the seller's own orders, and we act on the seller's instructions.
- Shopify shop/redact deletes the shop's record.
- Requests sent to hello@posygo.com are answered within one month.
