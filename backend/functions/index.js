// Card subscriptions through Stripe. Setup steps are in the README.
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { defineSecret, defineString } from 'firebase-functions/params';
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https';
import { setGlobalOptions } from 'firebase-functions/v2';
import Stripe from 'stripe';
import { cardState } from './sync.js';

// Must match firestoreDatabaseId in firebase-applet-config.json.
const DATABASE_ID = 'ai-studio-roomiematch-ab2086d6-5966-4020-9efa-f07cbd23dc7b';

initializeApp();
setGlobalOptions({ region: 'asia-southeast1', maxInstances: 5 });
const db = getFirestore(DATABASE_ID);

const STRIPE_SECRET_KEY = defineSecret('STRIPE_SECRET_KEY');
const STRIPE_WEBHOOK_SECRET = defineSecret('STRIPE_WEBHOOK_SECRET');
const PRICE_WEEK = defineString('STRIPE_PRICE_WEEK');
const PRICE_MONTH = defineString('STRIPE_PRICE_MONTH');
// Comma-separated addresses Stripe may send members back to.
const APP_ORIGINS = defineString('APP_ORIGINS');

function requireUser(request) {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const origin = String(request.data?.origin || '');
  if (!APP_ORIGINS.value().split(',').map((o) => o.trim()).includes(origin)) {
    throw new HttpsError('permission-denied', 'This website is not allowed to start payments.');
  }
  return { uid: request.auth.uid, email: request.auth.token.email, origin };
}

export const createCheckoutSession = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
  const { uid, email, origin } = requireUser(request);
  const plan = request.data?.plan;
  const price = plan === 'week' ? PRICE_WEEK.value() : plan === 'month' ? PRICE_MONTH.value() : null;
  if (!price) throw new HttpsError('invalid-argument', 'Unknown plan.');

  const current = (await db.doc(`subscriptions/${uid}`).get()).data();
  if (current?.cardRenews) {
    throw new HttpsError('already-exists', 'You already have a card subscription.');
  }

  const stripe = new Stripe(STRIPE_SECRET_KEY.value());
  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    line_items: [{ price, quantity: 1 }],
    client_reference_id: uid,
    ...(current?.stripeCustomerId
      ? { customer: current.stripeCustomerId }
      : { customer_email: email }),
    subscription_data: { metadata: { firebaseUid: uid, plan } },
    success_url: `${origin}/premium`,
    cancel_url: `${origin}/premium`,
  });
  return { url: session.url };
});

export const createPortalSession = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
  const { uid, origin } = requireUser(request);
  const customer = (await db.doc(`subscriptions/${uid}`).get()).data()?.stripeCustomerId;
  if (!customer) throw new HttpsError('not-found', 'No card subscription found.');

  const stripe = new Stripe(STRIPE_SECRET_KEY.value());
  const session = await stripe.billingPortal.sessions.create({
    customer,
    return_url: `${origin}/premium`,
  });
  return { url: session.url };
});

async function syncSubscription(stripeSub) {
  const { firebaseUid: uid, plan } = stripeSub.metadata;
  if (!uid) return;
  const ref = db.doc(`subscriptions/${uid}`);

  await db.runTransaction(async (tx) => {
    const data = (await tx.get(ref)).data() ?? {};
    // A late event about an old subscription must not replace the current one.
    if (data.cardRenews && data.stripeSubscriptionId !== stripeSub.id && stripeSub.status !== 'active') {
      return;
    }
    const next = cardState(
      {
        cardExpiresAt: data.cardExpiresAt?.toMillis(),
        manualExpiresAt: data.manualExpiresAt?.toMillis(),
      },
      stripeSub
    );
    if (next.expiresAt === 0) return;

    const expiresAt = Timestamp.fromMillis(next.expiresAt);
    tx.set(
      ref,
      {
        userId: uid,
        plan: plan === 'week' ? 'week' : 'month',
        source: 'card',
        cardExpiresAt: Timestamp.fromMillis(next.cardExpiresAt),
        expiresAt,
        cardRenews: next.cardRenews,
        stripeCustomerId: stripeSub.customer,
        stripeSubscriptionId: stripeSub.id,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    tx.set(db.doc(`premium_members/${uid}`), { userId: uid, expiresAt });
  });
}

export const stripeWebhook = onRequest(
  { secrets: [STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET] },
  async (req, res) => {
    const stripe = new Stripe(STRIPE_SECRET_KEY.value());
    let event;
    try {
      event = stripe.webhooks.constructEvent(
        req.rawBody,
        req.headers['stripe-signature'],
        STRIPE_WEBHOOK_SECRET.value()
      );
    } catch {
      res.status(400).send('Invalid signature');
      return;
    }

    if (event.type.startsWith('customer.subscription.')) {
      // Fetch the latest copy, because events can arrive out of order.
      await syncSubscription(await stripe.subscriptions.retrieve(event.data.object.id));
    }
    res.json({ received: true });
  }
);
