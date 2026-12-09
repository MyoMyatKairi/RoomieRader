# RoomieRader

Find a compatible roommate in Bangkok. RoomieRader compares daily routines, habits and budgets, then explains why two people are likely to get along.

## Features

- Sign in with Google or email and password
- Guided profile and lifestyle questionnaire
- Weighted compatibility scores with strengths and possible conflicts
- Listings for people looking for a room and people who have one, with budgets in THB
- Favorites, connection requests and private real-time chat
- Blocking, reporting and an admin dashboard
- Light and dark modes with rose, green and blue color themes

## How matching works

| Category | Default weight |
| --- | --- |
| Accommodation preferences | 25% |
| Lifestyle and daily routine | 20% |
| Cleanliness and organization | 20% |
| Personality and social preferences | 15% |
| Work and study habits | 10% |
| Food and shared living | 10% |

Admins can change the weights and manage questions.

## Free and Premium plans

| | Free | Premium |
| --- | --- | --- |
| Matches in Discover | 3 | All |
| Connection requests per month | 5 | 30 |
| Saved favorites | 5 | Unlimited |
| Listed first, with a badge | No | Yes |

Premium costs 59 THB for 7 days or 149 THB for 30 days. Prices and limits are in `shared/plans.ts`. Request, favorite and price rules are also enforced in `backend/firestore.rules`, so change both together. The Discover limit is applied in the app only. Months reset on the 1st at 07:00 Bangkok time.

**Publish `backend/firestore.rules` before using this version.** Without the new rules, saving favorites and sending requests fail.

### PromptPay (manual approval)

1. Save your PromptPay QR image as `public/promptpay-qr.png`.
2. Set `PROMPTPAY.accountName` in `shared/plans.ts`.
3. Members enter the transfer reference and upload a slip image. The **Payments** tab in the Admin Dashboard shows how many are waiting. View the slip, check your bank app, then approve or reject.

### Card subscription (Stripe)

Card buttons stay disabled until this is set up. It needs a Stripe account and the Firebase **Blaze** plan.

1. In Stripe, create two recurring prices in THB: 59 every 7 days and 149 every 30 days. Turn on the customer portal.
2. Create `backend/functions/.env`:

   ```
   STRIPE_PRICE_WEEK=price_...
   STRIPE_PRICE_MONTH=price_...
   APP_ORIGINS=https://your-domain.com,http://localhost:3000
   ```

3. Store the secret key, then deploy:

   ```bash
   (cd backend/functions && npm install)
   npx firebase-tools login
   npx firebase-tools --config backend/firebase.json functions:secrets:set STRIPE_SECRET_KEY --project YOUR_PROJECT_ID
   npx firebase-tools --config backend/firebase.json functions:secrets:set STRIPE_WEBHOOK_SECRET --project YOUR_PROJECT_ID
   npx firebase-tools --config backend/firebase.json deploy --only functions --project YOUR_PROJECT_ID
   ```

4. In Stripe, add a webhook to the deployed `stripeWebhook` URL for the `customer.subscription.created`, `updated` and `deleted` events. Set its signing secret as `STRIPE_WEBHOOK_SECRET` and deploy again. For the first deploy, any placeholder value works.
5. Set `CARD_PAYMENTS_ENABLED` to `true` in `shared/plans.ts`.

Test with Stripe test keys before using live keys.

## Tech stack

React 19, TypeScript, Vite, Tailwind CSS 4, Firebase Authentication and Cloud Firestore.

## Run locally

You need [Node.js](https://nodejs.org/).

```bash
npm install
npm run dev
```

Open <http://localhost:3000>.

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Build for production into `dist/` |
| `npm run preview` | Preview the production build |
| `npm run lint` | Type-check the project |

## Firebase setup

The app reads its Firebase settings from `frontend/src/config/firebase-applet-config.json`. To use your own Firebase project, replace the values in that file, then:

1. In **Authentication → Sign-in method**, enable **Google** and **Email/Password**.
2. In **Authentication → Settings → Authorized domains**, add every domain you open the app from, including `localhost`.
3. Create a Firestore database and set its ID as `firestoreDatabaseId` in the config file.
4. Publish the contents of `backend/firestore.rules` to **that database** (Firestore → Rules).
5. Create the first admin (see below). Admin access comes only from a document at `admins/{uid}`; no email address is stored in the code or the rules.

### First admin

Sign in once with the account that should be admin and copy its UID (Authentication → Users). The account must have a verified email. Then, in the Firestore console, open the `admins` collection and add a document whose ID is that UID with these fields:

- `uid` (string): the same UID
- `email` (string): the account email
- `grantedAt` (timestamp): now

Admins can add or remove other admins in the same collection. Do this before you publish the rules to a project that has no admin yet, or you will not be able to manage questions or payments.

### Security tests

`npm run test:rules` starts the Firestore emulator (needs Java 21+) and runs `backend/tests/`. It covers the attack payloads in `docs/security_spec.md`, the admin rules, and the Premium and payment rules. Run it after every change to `backend/firestore.rules`.

Publish the rules again whenever `backend/firestore.rules` changes.

## Project structure

```text
frontend/             React + Vite app
  src/app/            Entry (main.tsx), root App, global CSS
  src/pages/          Application screens
  src/components/     layout/, ui/, match/, premium/, admin/, common/
  src/context/        Authentication, premium and theme state
  src/services/       Firebase init and Firestore/premium data access
  src/data/           Seed data
  src/lib/            UI helpers
  src/config/         Firebase web config
backend/              Firebase project
  functions/          Cloud Functions (Stripe, card sync)
  firestore.rules     Database security rules
  firebase.json
  tests/              Firestore rules tests (emulator)
shared/               Code used by frontend and backend logic: types, plans, matching engine
docs/                 Security spec and data blueprint
```

Scripts (run from the repo root): `npm run dev`, `npm run build`, `npm run lint`, `npm run test:backend`, `npm run test:rules`.

## Security and privacy

- Never commit private keys or `.env` files. `.env*` is ignored by Git, except `.env.example`.
- The Firebase web API key is visible to anyone using the app. Restrict it in Google Cloud Console and rely on Firestore rules to protect data.
- **Known limitation:** the "hide age, occupation, city and bio" settings only hide details in the app's screens. Signed-in users can still read them, and the questionnaire answers of discoverable members, directly from the database.
