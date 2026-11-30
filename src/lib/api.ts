import { auth } from './firebase';

export type EngineEndpoint =
  | 'valuate-409a'
  | 'asc718-schedule'
  | 'generate-3921'
  | 'optimize-patents'
  | 'export-409a-pdf';

export interface EngineResponse<T> {
  status: 'success';
  audit_hash: string;
  data: T;
}

export async function invokeValuBridgeEngine<TRequest, TResponse>(
  endpoint: EngineEndpoint,
  payload: TRequest,
  orgId?: string
): Promise<EngineResponse<TResponse>> {
  const user = auth.currentUser;

  if (!user) {
    throw new Error('Authentication required. Please sign in with Google to access ValuBridge.');
  }

  const idToken = await user.getIdToken();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${idToken}`,
  };
  if (orgId) {
    headers['X-Org-Id'] = orgId;
  }

  const response = await fetch(`/api/v1/engine/${endpoint}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errBody = await response.json().catch(() => ({}));
    throw new Error(errBody.error || errBody.detail || `Engine request failed (${response.status})`);
  }

  return response.json() as Promise<EngineResponse<TResponse>>;
}

export async function download409aPdfPackage(payload: Record<string, unknown>, orgId?: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Authentication required. Please sign in with Google to export the 409A Board PDF.');
  }

  const idToken = await user.getIdToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${idToken}`,
  };
  if (orgId) {
    headers['X-Org-Id'] = orgId;
  }

  const response = await fetch('/api/v1/engine/export-409a-pdf', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errBody = await response.json().catch(() => ({}));
    throw new Error(errBody.error || errBody.detail || `PDF export failed (${response.status})`);
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `ValuBridge_409A_${String(payload.valuation_date || 'Board_Package')}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

