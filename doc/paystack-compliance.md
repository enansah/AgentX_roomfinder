# Paystack compliance: steps to go live

AGENTX uses Paystack in test mode now. To take real money, Paystack must approve the business first. These are the steps, in order.

Paystack changes its forms from time to time. When a step here differs from the dashboard, follow the dashboard.

## 1. Register the business

- Register AGENTX with the Office of the Registrar of Companies (ORC). A limited company is best for taking payments for other people.
- Get the certificate of incorporation and the company's details (Form 3 or the business profile).
- Get a Tax Identification Number (TIN) for the company.

## 2. Gather the documents

- Certificate of incorporation, and the company's registration documents.
- The company TIN.
- A Ghana Card for each director, and for anyone who owns a big share of the company.
- Proof of the business address, such as a utility bill or tenancy agreement, recent and in the company's name if possible.
- A bank account in the company's name. This is where Paystack pays out.
- A phone number and email for the business, not a personal one.

## 3. Get the website ready

Paystack checks the website before approving it. It must be live on its own domain (for example agentx.com.gh), not on localhost.

The site needs:
- A clear description of what AGENTX does and who pays for what.
- Terms of use. AGENTX already has landlord and renter terms; make sure they are on public pages.
- A privacy policy.
- A refund and cancellation policy: what happens if rent or a plan payment goes wrong, and how people ask for their money back.
- Contact details: email, phone number and business address.
- Prices shown clearly: the landlord plan (GH₵49 a month after the free month), boosts, and hostel plans.

## 4. Fill in the Paystack compliance form

In the Paystack dashboard, open Settings, then Compliance (or "Activate your business"). It has these parts:

1. **Profile:** business name, what the business does, the website, and the expected payments each month.
2. **Contact:** business email, phone and address.
3. **Owners:** each director's name, Ghana Card and details.
4. **Account:** the company bank account for payouts.
5. **Service agreement:** read it and accept it.

Then submit for review.

## 5. Explain how AGENTX handles money

AGENTX takes rent for landlords and hostels, so Paystack will look closely at this. Describe it plainly in the form, or in an email if they ask:

- Renters pay rent through AGENTX, and the money goes straight to the landlord's own payout account (Paystack subaccounts and split payments).
- AGENTX does not hold the rent.
- AGENTX keeps its own share: the 2% on Homes rent, the landlord plan, boosts and hostel plans.
- Every landlord checks their Ghana Card and face before they can list rooms or take rent.
- The Paystack fee (1.95%) is paid by whoever makes the payment, as the terms say.

Paystack may ask for more, such as how landlords are checked, or a short call. Answer quickly and keep the answers the same as the terms.

## 6. Wait for approval

- Review usually takes a few working days.
- If Paystack asks for changes, make them and submit again.
- When approved, the dashboard shows live keys.

## 7. Switch AGENTX to live

- Put the live secret key and public key in the server's `.env` on the live server only, never in the code or on GitHub.
- Set the webhook URL in the Paystack dashboard to the live server, and check that payments arrive on it.
- Make one small real payment end to end (pay, receipt, payout) and then refund it.
- Keep the test keys for development.

## 8. Stay compliant

- Keep the terms, refund policy and prices on the website up to date. If what AGENTX does changes, tell Paystack.
- Answer chargebacks and disputes inside the time Paystack gives.
- Keep payment records, receipts and landlord checks.
- Never store card numbers. Paystack handles them.
- Renew company documents and update Paystack when directors, the address or the bank account change.
