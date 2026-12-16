# Real WhatsApp messages with Meta (free)

Twilio does not give free trials to Sri Lankan accounts, so WhatsApp goes through Meta's own
**WhatsApp Cloud API**. It's free with a test number, and it works with a normal Facebook account.

If the Meta keys are set, the app sends WhatsApp messages through Meta. If not, it falls back to Twilio. If neither is set,
the app stays in demo mode and only logs messages. SMS still needs Twilio.

## The two rules of the free test number

1. **Only up to 5 registered phones** can receive messages: your team's phones and a demo phone.
2. **Normal messages need a 24-hour window.** The customer's phone must send any WhatsApp message
   (for example "hi") to the test number first. After that the app can message them freely for 24 hours.
   The **test message** on the Messages page uses Meta's pre-approved `hello_world` template, so it
   arrives even without the window.

## Setup (about 20 minutes)

### 1. Developer account
1. Go to https://developers.facebook.com and log in with Facebook.
2. Click **Get started** and verify your phone and email if asked.

### 2. Create the app
1. **My Apps → Create app**.
2. Use case: **Connect with customers through WhatsApp** (or **Other → Business**).
3. App name: `Loyalty360`. If it asks for a business portfolio, create one with any name.
4. Open the app and add **WhatsApp** if it isn't there yet.

### 3. Copy the keys (WhatsApp → API Setup)
| On the Meta page | Put in `server/.env` |
|---|---|
| **Temporary access token** | `WHATSAPP_TOKEN=` |
| **Phone number ID** (under the test "From" number) | `WHATSAPP_PHONE_NUMBER_ID=` |

The temporary token expires after **24 hours**. Get a new one the day before the demo, or make a
permanent one (see the end of this guide).

### 4. Register your phone
1. Still on **API Setup**, under **To**, click **Manage phone number list**.
2. Add your number (`+94 7X XXX XXXX`) and enter the code WhatsApp sends you.
3. Repeat for up to 5 phones.
4. Click **Send message** on that page. You should get Meta's "Hello World" on WhatsApp.
5. **Reply "hi"** to that chat. This opens the 24-hour window.

### 5. Turn it on in the app
1. Restart the app (Ctrl+C, then `npm run dev`). The terminal should say `WhatsApp (Meta): configured`.
2. Log in as `merchant@demo.com` and go to **Settings → WhatsApp/SMS**: set channel **WhatsApp** and mode **Live**, then save.
3. Go to **Messages → Send a test message** with your number. Hello World arrives.
4. Go to **Point of sale**, find the member with your phone number (or add yourself as a member), and add a purchase.
   *"Brew & Bean Café: You earned N points…"* arrives on WhatsApp.

## Delivery status (delivered, read, failed)

Meta calls our webhook when a message is delivered, read or fails. The Messages page then changes
the status (**sent → delivered → read**, or **failed** with the reason). This needs a public HTTPS address,
so do it after the Render deploy, or with ngrok.

1. Choose any word and put it in `WHATSAPP_VERIFY_TOKEN=`.
2. Meta app → **App settings → Basic → App secret** → `WHATSAPP_APP_SECRET=`. This is used to check that webhook calls really come from Meta.
3. **WhatsApp → Configuration → Webhook → Edit**:
   * Callback URL: `https://<your-app>/api/webhooks/whatsapp`
   * Verify token: the same word as `WHATSAPP_VERIFY_TOKEN`
   * Click **Verify and save**, then subscribe to the **messages** field.

## Permanent token (optional, so it doesn't expire after 24 hours)

1. https://business.facebook.com/settings → **Users → System users → Add** (role Admin).
2. **Assign assets** → your app (**Manage app**, full control) **and** your WhatsApp account
   (**Manage WhatsApp Business accounts**, full control).
3. **Generate token** → pick the app, expiry **Never**, permissions
   `business_management`, `whatsapp_business_messaging` and `whatsapp_business_management`.
4. Put it in `WHATSAPP_TOKEN=` instead of the temporary token.

## Errors you might see on the Messages page

| Error | Meaning |
|---|---|
| Outside the 24-hour window | That phone hasn't messaged the test number in the last 24 hours. Send "hi" from it. |
| Not on the test number's allowed list | Add the phone in step 4. |
| Access token expired | Copy a new temporary token (or make a permanent one) and restart the app. |

## Where the code is

| What | File |
|---|---|
| Choosing Meta, Twilio or demo | `server/src/config.js` → `providerFor()` |
| Sending through Meta, and error messages | `server/src/services/messaging.js` → `sendViaMeta()`, `metaError()` |
| Delivery-status webhook | `server/src/routes/webhooks.js` → `/whatsapp` (signature check, statuses only move forward) |
| Statuses in the database | `server/src/models/Message.js` (`sent`, `delivered`, `read`, `failed`, `demo`, `skipped`) |
