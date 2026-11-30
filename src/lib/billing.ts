import { auth } from './firebase';

async function getBearerHeader(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in with Google to manage your subscription.');
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function startPlanCheckout(
  priceId: string,
  mode: 'subscription' | 'payment' = 'subscription'
): Promise<void> {
  const headers = await getBearerHeader();
  const res = await fetch('/api/v1/billing/create-checkout-session', {
    method: 'POST',
    headers,
    body: JSON.stringify({ priceId, mode }),
  });

  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to start checkout session');
  if (data.checkoutUrl) window.location.assign(data.checkoutUrl);
}

export async function openBillingPortal(customerId?: string): Promise<void> {
  const headers = await getBearerHeader();
  const res = await fetch('/api/v1/billing/create-portal-session', {
    method: 'POST',
    headers,
    body: JSON.stringify({ customerId }),
  });

  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to open billing portal');
  if (data.portalUrl) window.location.assign(data.portalUrl);
}
