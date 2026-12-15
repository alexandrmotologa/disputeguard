# Compelling Evidence 3.0 and Network Reason-Code Rules

DisputeGuard evaluates each case deterministically according to the card network and reason code.

## Visa 10.4 (Other Fraud: Card-Absent Environment)

Under Visa Compelling Evidence 3.0 (CE 3.0), a merchant can shift fraud liability back to the issuer by establishing an undisputed historical relationship with the cardholder:

1. **Historical Transaction Window:** At least 2 prior transactions must have `status === "settled"` (never previously disputed or refunded) and must have settled between **120 and 365 days inclusive** prior to the disputed transaction date (`120 <= daysBeforeDispute <= 365`).
2. **Core Identifier Linkage:** Each qualifying prior transaction must match the disputed order on at least **2 distinct normalized identifiers** from:
   - `ipAddress`
   - `deviceFingerprint`
   - `customerEmail`
   - `shippingAddress`
3. **Device / IP Strictness Policy:** When enabled in `/policies`, at least one of the 2 matched identifiers per qualifying prior transaction must be `ipAddress` or `deviceFingerprint`, aligning with Visa's core CE 3.0 device-link mandate.

## Mastercard 4837 (No Cardholder Authorization)

1. Evaluates identity and device history across prior settled transactions alongside `3DS` / `AVS` / `CVV` authentication signals and delivery evidence where physical fulfillment applies.
2. Separately flags whether 2+ prior 120 to 365 day matched orders exist as supporting historical proof.

## Visa 13.1 and Mastercard 4855 (Merchandise or Services Not Received)

1. `carrierTrackingNumber` must be present and non-empty.
2. `deliveredTimestampUtc` must be a valid UTC timestamp occurring strictly prior to `openedAtUtc` (when the dispute was filed).
3. Delivery confirmation logs must match the invoice `shippingAddress` on normalized street/postal/city tokens.

## Visa 13.2 and Mastercard 4853 (Cancelled Recurring Transaction)

1. `termsAcceptedTimestampUtc` must be recorded on or before the disputed billing timestamp.
2. `postBillingSessionActivityCount` must be greater than `0`, proving continued usage after the billing cycle started.
3. No cancellation event (`cancellationEventTimestampUtc`) may exist prior to the disputed charge timestamp.

## Verbatim Grounding Rule

Every IPv4/IPv6 address, carrier tracking number, order/transaction ID, and UTC timestamp included in a generated rebuttal narrative must appear verbatim in the case's ingested source logs or verified structured fields. Any unverified identifier is stripped before export and reported to the analyst.
