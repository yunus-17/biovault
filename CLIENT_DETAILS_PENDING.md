# BIOVAULT — Original Client Details Pending Before Production

This checklist tracks every temporary/placeholder configuration value currently used in development.
**Do not commit real API keys or `.env` files to Git.**

| Detail | Current Status | Where Used | File / Environment Variable | What Must Be Replaced Before Production |
|---|---|---|---|---|
| **Official WhatsApp number** | Awaiting client confirmation | Booking confirmation WhatsApp click-to-chat button (`wa.me`) | `server/.env` → `BIOVAULT_WHATSAPP_NUMBER` | Set digits with country code (no `+` or spaces, e.g. `91XXXXXXXXXX`). Until set, the WhatsApp button is hidden. |
| **Official business email** | Placeholder in `siteConfig.js` | Footer, header drawer, contact notices | `client/src/siteConfig.js` → `siteConfig.contact.email` | Replace `info@biovault-placeholder.example` with verified BIOVAULT email. |
| **Booking notification recipient email** | Awaiting client confirmation | Internal booking alert email sent by backend | `server/.env` → `BOOKING_NOTIFICATION_EMAIL` | Set the BIOVAULT team inbox that should receive new booking alerts. |
| **Verified sender email (`From`)** | Awaiting domain & client confirmation | Outgoing Resend booking confirmation emails | `server/.env` → `EMAIL_FROM` (and optional `EMAIL_REPLY_TO`) | Set verified domain sender address (e.g. `BIOVAULT <bookings@yourdomain.com>`) after verifying the domain in Resend. |
| **Official domain name** | Not purchased yet | Frontend origin / CORS / email sender domain | `server/.env` → `CLIENT_ORIGIN` & `EMAIL_FROM` | Update `CLIENT_ORIGIN` to the live HTTPS domain and verify the domain in Resend DNS settings. |
| **Official business address** | Placeholder in `siteConfig.js` | Footer & About/Contact sections | `client/src/siteConfig.js` → `siteConfig.contact.address` | Replace placeholder address text with verified BIOVAULT laboratory address. |
| **Official phone number** | Placeholder in `siteConfig.js` | Footer & header drawer | `client/src/siteConfig.js` → `siteConfig.contact.phone` | Replace `+00 0000 000000 (Placeholder)` with verified BIOVAULT phone number. |
| **LinkedIn company page URL** | Placeholder in `siteConfig.js` | Footer & header drawer | `client/src/siteConfig.js` → `siteConfig.contact.linkedinUrl` | Replace placeholder URL with official BIOVAULT LinkedIn page URL. |
| **Resend API key** | To be configured securely later | Backend Resend SDK (`emailService.js`) | `server/.env` → `RESEND_API_KEY` | Generate a live Resend API key and paste into `server/.env` (never in frontend code or Git). |
