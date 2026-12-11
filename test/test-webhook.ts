// test-webhook.js
// Envía un evento firmado al endpoint del webhook, simulando Stripe.
//
// Uso:
//   WHSEC=whsec_dev URL=http://localhost:3000/stripe-webhook/receive node test-webhook.js
//
// Vars (todas opcionales salvo WHSEC):
//   WHSEC     - signing secret (mismo valor que pongas en Stripe Account.webhook_secret)
//   URL       - endpoint completo del webhook (default localhost:3000/stripe-webhook/receive)
//   TYPE      - tipo de evento (default checkout.session.completed)
//   EVENT_ID  - fijar el id del evento (para probar idempotencia: corre 2 veces el mismo id)

import Stripe from 'stripe';

const url   = process.env.URL   || 'http://localhost:3000/stripe-webhook/receive';
const whsec = process.env.WHSEC;
const type  = process.env.TYPE  || 'checkout.session.completed';

if (!whsec) {
  console.error('Falta WHSEC. Pon el mismo valor en Stripe Account.webhook_secret y en este script.');
  process.exit(1);
}

const eventId = process.env.EVENT_ID ||
  ('evt_test_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8));

const event = {
  id: eventId,
  object: 'event',
  api_version: '2024-06-20',
  created: Math.floor(Date.now() / 1000),
  type,
  livemode: false,
  pending_webhooks: 1,
  request: ({ id: null, idempotency_key: null } as any),
  data: {
    object: {
      id: 'cs_test_' + Math.random().toString(36).slice(2, 12),
      object: 'checkout.session',
      mode: 'subscription',
      customer: 'cus_test_fake',
      subscription: 'sub_test_fake',
      payment_status: 'paid',
      metadata: { subscription_id: 'pending_test', tenant_name: 'test_tenant' }
    }
  }
};

const payload = JSON.stringify(event);

// Usamos el helper de la propia librería para que la firma sea
// exactamente lo que `constructEventAsync` espera del otro lado.
const stripe = new Stripe('sk_test_dummy');
const sigHeader = await stripe.webhooks.generateTestHeaderStringAsync({ payload, secret: whsec });

(async () => {
  console.log(`POST ${url}`);
  console.log(`  event.id   = ${event.id}`);
  console.log(`  event.type = ${event.type}`);
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Stripe-Signature': sigHeader,
      },
      body: payload,
    });
  } catch (err) {
    console.error('Request failed:', err.message);
    process.exit(2);
  }
  const text = await res.text();
  console.log(`Response: ${res.status}`);
  console.log(text);
})();