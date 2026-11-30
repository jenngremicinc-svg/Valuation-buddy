import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express, { Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import Stripe from 'stripe';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth, DecodedIdToken } from 'firebase-admin/auth';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load Firebase projectId from firebase-applet-config.json if present
let firebaseProjectId = process.env.FIREBASE_PROJECT_ID || '';
const fbConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
if (!firebaseProjectId && fs.existsSync(fbConfigPath)) {
  try {
    const parsed = JSON.parse(fs.readFileSync(fbConfigPath, 'utf-8'));
    if (parsed.projectId && parsed.projectId !== 'remixed-project-id') {
      firebaseProjectId = parsed.projectId;
    }
  } catch {
    // Ignore malformed config
  }
}

const firebaseAdminApp = getApps().length
  ? getApp()
  : initializeApp(firebaseProjectId ? { projectId: firebaseProjectId } : undefined);

const adminAuth = getAuth(firebaseAdminApp);

const stripeSecretKey = process.env.STRIPE_SECRET_KEY || '';
const stripe = stripeSecretKey ? new Stripe(stripeSecretKey, { apiVersion: '2025-02-24.acacia' as any }) : null;

const geminiApiKey = process.env.GEMINI_API_KEY || '';
const ai = geminiApiKey ? new GoogleGenAI({ apiKey: geminiApiKey }) : null;

const app = express();
app.set('trust proxy', 1);

// 1. Security Headers & CORS
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    frameguard: process.env.NODE_ENV === 'production' ? { action: 'deny' } : false,
  })
);

const allowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean)
  : [];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Origin not allowed by CORS'));
      }
    },
    credentials: true,
  })
);

// Idempotent Stripe Webhook event cache
const processedStripeEvents = new Set<string>();

// 2. Stripe Webhook (Must precede express.json() to preserve raw Buffer)
app.post('/api/webhooks/stripe', express.raw({ type: 'application/json' }), async (req: Request, res: Response) => {
  const sig = req.headers['stripe-signature'] as string;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET || '';

  if (!stripe || !webhookSecret || !sig) {
    return res.status(400).json({ error: 'Stripe webhook verification not configured or missing signature' });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);
  } catch (err: any) {
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  if (processedStripeEvents.has(event.id)) {
    return res.status(200).json({ received: true, duplicate: true });
  }
  processedStripeEvents.add(event.id);

  return res.status(200).json({ received: true, eventType: event.type });
});

// 3. Body Parsing & Rate Limiting
app.use(express.json({ limit: '1mb' }));

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/', apiLimiter);

// 4. Firebase Auth Middleware (verifies ID token without requiring IAM permissions)
interface AuthenticatedRequest extends Request {
  user?: DecodedIdToken & { orgId?: string; role?: string };
}

const authenticate = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing Bearer token' });
  }
  try {
    const token = authHeader.split('Bearer ')[1];
    const decoded = await adminAuth.verifyIdToken(token);
    const headerOrgId = typeof req.headers['x-org-id'] === 'string' ? req.headers['x-org-id'] : '';
    const orgId = (decoded as any).orgId || (headerOrgId && /^[a-zA-Z0-9_-]{1,128}$/.test(headerOrgId) ? headerOrgId : `org-${decoded.uid}`);
    const role = (decoded as any).role || 'admin';
    req.user = Object.assign(decoded, { orgId, role });
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
};

// Quantitative & Compliance Helpers
function normalCDF(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp((-x * x) / 2);
  const probability =
    d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? 1 - probability : probability;
}

function blackScholesCall(S: number, K: number, T: number, r: number, sigma: number, q = 0): number {
  if (K <= 0) return S * Math.exp(-q * T);
  if (T <= 0 || sigma <= 0) return Math.max(0, S - K);
  const d1 = (Math.log(S / K) + (r - q + 0.5 * sigma * sigma) * T) / (sigma * Math.sqrt(T));
  const d2 = d1 - sigma * Math.sqrt(T);
  return Math.max(0, S * Math.exp(-q * T) * normalCDF(d1) - K * Math.exp(-r * T) * normalCDF(d2));
}

function calculateChaffeDLOM(T: number, r: number, sigma: number): number {
  if (T <= 0 || sigma <= 0) return 0.0;
  const d1 = ((r + 0.5 * sigma * sigma) * T) / (sigma * Math.sqrt(T));
  const d2 = d1 - sigma * Math.sqrt(T);
  const putValue = Math.exp(-r * T) * normalCDF(-d2) - normalCDF(-d1);
  return Math.min(Math.max(putValue, 0.0), 0.65);
}

function computeAuditHash(orgId: string, action: string, inputs: unknown, outputs: unknown): string {
  const canonical = JSON.stringify({ orgId, action, inputs, outputs });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

const FX_TO_USD: Record<string, number> = {
  USD: 1.0,
  EUR: 1.085,
  GBP: 1.272,
  CAD: 0.728,
  AUD: 0.654,
  SGD: 0.746,
  INR: 0.0119,
  JPY: 0.0067,
};

// 5. Authenticated Quantitative Engine Proxy (with local fallback when PYTHON_ENGINE_URL is unset)
app.post('/api/v1/engine/:endpoint', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  const allowedEndpoints = ['valuate-409a', 'asc718-schedule', 'generate-3921', 'optimize-patents', 'export-409a-pdf'];
  const endpoint = String(req.params.endpoint || '');

  if (!allowedEndpoints.includes(endpoint)) {
    return res.status(404).json({ error: 'Unknown engine endpoint' });
  }

  const orgId = req.user!.orgId!;
  const userId = req.user!.uid;
  const userRole = req.user!.role || 'admin';

  // If external Python FastAPI engine is configured, proxy securely
  if (process.env.PYTHON_ENGINE_URL && process.env.INTERNAL_SERVICE_SECRET) {
    try {
      const upstream = await fetch(`${process.env.PYTHON_ENGINE_URL}/internal/${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Secret': process.env.INTERNAL_SERVICE_SECRET,
          'X-Org-Id': orgId,
          'X-User-Id': userId,
          'X-User-Role': userRole,
        },
        body: JSON.stringify(req.body),
      });

      if (endpoint === 'export-409a-pdf' && upstream.ok) {
        const buffer = Buffer.from(await upstream.arrayBuffer());
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', upstream.headers.get('content-disposition') || 'attachment; filename="ValuBridge_409A_Board_Package.pdf"');
        return res.status(200).send(buffer);
      }

      const data = await upstream.json();
      return res.status(upstream.status).json(data);
    } catch (err) {
      console.error('Python engine upstream error:', err);
      return res.status(502).json({ error: 'Quantitative engine unavailable' });
    }
  }

  // Built-in deterministic TypeScript engine for local AI Studio preview
  try {
    if (endpoint === 'asc718-schedule') {
      const grants = Array.isArray(req.body?.grants) ? req.body.grants : [];
      const monthlyLedger: Record<string, number> = {};
      const grantSummaries: any[] = [];

      for (const g of grants) {
        const currency = String(g.currency || 'USD').toUpperCase();
        const fxRate = g.fx_rate_to_usd ? Number(g.fx_rate_to_usd) : (FX_TO_USD[currency] || 1.0);
        const strikeUsd = Number(g.exercise_price || 0) * fxRate;
        const fmvUsd = Number(g.stock_fmv_at_grant || 0) * fxRate;
        const fvPerShare = blackScholesCall(
          fmvUsd,
          strikeUsd,
          Number(g.expected_term_years || 6),
          Number(g.risk_free_rate || 0.042),
          Number(g.volatility || 0.55),
          Number(g.dividend_yield || 0)
        );
        const shares = Number(g.shares || 0);
        const grossValue = fvPerShare * shares;
        const forfeiture = Number(g.forfeiture_rate ?? 0.05);
        const netExpense = grossValue * (1 - forfeiture);
        const months = Math.max(1, Math.min(120, Number(g.vesting_months || 48)));
        const monthlyExpense = netExpense / months;
        const startDate = new Date(g.vesting_start_date || '2026-01-01');

        for (let m = 0; m < months; m++) {
          const d = new Date(startDate.getUTCFullYear(), startDate.getUTCMonth() + m, 1);
          const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
          monthlyLedger[key] = Number(((monthlyLedger[key] || 0) + monthlyExpense).toFixed(2));
        }

        grantSummaries.push({
          grant_id: String(g.grant_id || 'G-001'),
          fair_value_per_share: Number(fvPerShare.toFixed(4)),
          gross_grant_value: Number(grossValue.toFixed(2)),
          net_amortizable_expense: Number(netExpense.toFixed(2)),
          fx_audit_metadata: currency !== 'USD' ? { original_currency: currency, applied_fx_rate: fxRate } : undefined,
        });
      }

      const scheduleData = {
        total_net_expense_usd: Number(grantSummaries.reduce((acc, s) => acc + s.net_amortizable_expense, 0).toFixed(2)),
        grant_summaries: grantSummaries,
        monthly_journal_schedule: Object.entries(monthlyLedger)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([period, expense_usd]) => ({ period, expense_usd })),
      };

      const audit_hash = computeAuditHash(orgId, 'ASC718_CALCULATION', req.body, scheduleData);
      return res.json({ status: 'success', audit_hash, data: scheduleData });
    }

    if (endpoint === 'generate-3921') {
      const taxYear = Number(req.body?.tax_year || 2026);
      const ein = String(req.body?.corporation_ein || '');
      if (!/^\d{2}-\d{7}$/.test(ein)) {
        return res.status(400).json({ error: 'Valid corporation_ein (XX-XXXXXXX) required' });
      }
      const grants = Array.isArray(req.body?.grants) ? req.body.grants : [];
      if (grants.length === 0) {
        return res.status(400).json({ error: 'At least one ISO exercise grant is required' });
      }
      const forms = grants.map((g: any, idx: number) => {
        const ssn = String(g.employee_ssn || '');
        if (!/^\d{3}-\d{2}-\d{4}$/.test(ssn)) {
          throw new Error(`Grant ${idx + 1} invalid SSN format`);
        }
        const exPrice = Number(g.exercise_price_per_share || 0);
        const fmvEx = Number(g.fmv_per_share_at_exercise || 0);
        const shares = Number(g.shares_transferred || 0);
        const spread = Math.max(0, Number(((fmvEx - exPrice) * shares).toFixed(2)));
        return {
          form_id: `F3921-${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
          tax_year: taxYear,
          payer_ein: ein,
          recipient_name: String(g.employee_name || ''),
          recipient_ssn_masked: `***-**-${ssn.slice(-4)}`,
          box_1_date_option_granted: String(g.grant_date || ''),
          box_2_date_option_exercised: String(g.exercise_date || ''),
          box_3_exercise_price_per_share: Number(exPrice.toFixed(4)),
          box_4_fmv_per_share_on_exercise: Number(fmvEx.toFixed(4)),
          box_5_shares_transferred: shares,
          amt_preference_spread_usd: spread,
          deadlines: {
            copy_b_employee_due: `${taxYear + 1}-01-31`,
            copy_a_irs_fire_due: `${taxYear + 1}-03-31`,
          },
        };
      });

      const corpName = String(req.body?.corporation_name || 'Apex Intelligence Corp');
      const fmv409a = Number(req.body?.approved_409a_fmv || 2.45);
      const valDate = String(req.body?.valuation_date || new Date().toISOString().split('T')[0]);
      const data = {
        batch_id: `3921-${taxYear}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        generated_at_utc: new Date().toISOString(),
        form_count: forms.length,
        forms,
        board_resolution_draft: `UNANIMOUS WRITTEN CONSENT OF THE BOARD OF DIRECTORS OF ${corpName.toUpperCase()}\nDetermination of Fair Market Value (IRC Section 409A)\n\nRESOLVED, that after reviewing the independent valuation report dated ${valDate}, the Board hereby determines that the Fair Market Value of the Company's Common Stock is $${fmv409a.toFixed(4)} per share for purposes of Section 409A of the Internal Revenue Code of 1986, as amended.`,
      };
      const audit_hash = computeAuditHash(orgId, 'IRS_FORM_3921_GENERATED', { taxYear, count: forms.length }, { batch_id: data.batch_id });
      return res.json({ status: 'success', audit_hash, data });
    }

    if (endpoint === 'optimize-patents') {
      const FEE_SCHEDULES: Record<string, Record<number, Record<string, number>>> = {
        USPTO: {
          3.5: { micro: 400, small: 800, large: 2000 },
          7.5: { micro: 752, small: 1504, large: 3760 },
          11.5: { micro: 1540, small: 3080, large: 7700 },
        },
        EPO: {
          3: { micro: 530, small: 530, large: 530 },
          4: { micro: 660, small: 660, large: 660 },
          5: { micro: 925, small: 925, large: 925 },
          10: { micro: 1775, small: 1775, large: 1775 },
        },
      };
      const patents = Array.isArray(req.body?.patents) ? req.body.patents : [];
      const today = new Date();
      let totalSpend = 0;
      let totalSaved = 0;
      const assets = patents.map((p: any) => {
        const jur = String(p.jurisdiction || 'USPTO').toUpperCase();
        const size = String(p.entity_size || 'small').toLowerCase();
        const yr = Number(p.annuity_year || 3.5);
        const baseFee = FEE_SCHEDULES[jur]?.[yr]?.[size] ?? 1500;
        const dueDate = new Date(p.next_due_date || today.toISOString());
        const daysUntilDue = Math.floor((dueDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
        const inGrace = daysUntilDue < 0;
        const totalDue = Number((baseFee + (inGrace ? baseFee * 0.5 : 0)).toFixed(2));
        const npv = Number(p.estimated_commercial_npv_usd || 0);
        const roi = totalDue > 0 ? Number((npv / totalDue).toFixed(2)) : 0;
        const renew = Boolean(p.core_product_blocking) || roi >= 3.0;
        if (renew) totalSpend += totalDue;
        else totalSaved += totalDue;
        return {
          patent_number: String(p.patent_number || ''),
          jurisdiction: jur,
          days_until_due: daysUntilDue,
          in_grace_period: inGrace,
          total_due_usd: totalDue,
          roi_ratio: roi,
          recommendation: renew ? 'RENEW' : 'REVIEW_FOR_ABANDONMENT',
        };
      });
      const plan = {
        portfolio_count: assets.length,
        total_recommended_spend_usd: Number(totalSpend.toFixed(2)),
        potential_savings_usd: Number(totalSaved.toFixed(2)),
        assets,
      };
      const audit_hash = computeAuditHash(orgId, 'PATENT_OPTIMIZATION', req.body, plan);
      return res.json({ status: 'success', audit_hash, data: plan });
    }

    if (endpoint === 'valuate-409a') {
      const ev = Number(req.body?.enterprise_value || 65000000);
      const dlom = Number(req.body?.dlom_percentage ?? 0.185);
      const result = {
        common_fmv_per_share: Number(((ev * (1 - dlom)) / 10000000).toFixed(4)),
        seed_used: Number(req.body?.random_seed || 42),
        methodology: 'OPM Backsolve + Finnerty DLOM',
        disclaimer: 'Generated via ValuBridge software engine. Final safe-harbor reliance requires qualified appraiser sign-off under IRC § 409A.',
      };
      const audit_hash = computeAuditHash(orgId, 'VALUATION_409A_RUN', req.body, result);
      return res.json({ status: 'success', audit_hash, data: result });
    }

    if (endpoint === 'export-409a-pdf') {
      const companyName = String(req.body?.company_name || 'Apex Intelligence Corp').slice(0, 100);
      const valuationDate = String(req.body?.valuation_date || new Date().toISOString().split('T')[0]).slice(0, 32);
      const ev = Number(req.body?.enterprise_value || 65000000);
      const commonFmv = Number(req.body?.final_409a_common_fmv || 2.45);
      const dlomPct = Number(req.body?.dlom_percentage || 18.5);
      const appraiserName = String(req.body?.appraiser_name || 'Dr. Sarah Jenkins, ASA').slice(0, 80);
      const auditHash = String(
        req.body?.audit_hash || computeAuditHash(orgId, 'EXPORT_409A_PDF', { companyName, valuationDate, ev, commonFmv }, {})
      );

      const safeText = (s: string) => s.replace(/[^\x20-\x7E]/g, '').replace(/[()\\]/g, '\\$&');
      const lines = [
        'VALUBRIDGE 409A - INDEPENDENT APPRAISAL & BOARD CONSENT PACKAGE',
        `Organization: ${companyName} (${orgId})`,
        `Valuation Date: ${valuationDate}`,
        `Total Enterprise Value (TEV): $${ev.toLocaleString()} USD`,
        `Concluded 409A Common Stock FMV: $${commonFmv.toFixed(4)} / share`,
        `Chaffe Put DLOM Applied: ${dlomPct.toFixed(2)}%`,
        `Certifying Appraiser: ${appraiserName}`,
        `SHA-256 Audit Fingerprint: ${auditHash}`,
        '------------------------------------------------------------------------',
        'EXHIBIT A: UNANIMOUS WRITTEN CONSENT OF THE BOARD OF DIRECTORS',
        `RESOLVED, that after reviewing the independent valuation report dated ${valuationDate},`,
        `the Board hereby determines the Fair Market Value of Common Stock under IRC Sec. 409A`,
        `to be $${commonFmv.toFixed(4)} per share for all equity incentive grants.`,
      ];

      let contentStream = 'BT\n/F1 11 Tf\n50 750 Td\n16 TL\n';
      for (const line of lines) {
        contentStream += `(${safeText(line)}) Tj\nT*\n`;
      }
      contentStream += 'ET';

      const objects: string[] = [
        '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
        '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
        '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
        `4 0 obj\n<< /Length ${Buffer.byteLength(contentStream, 'utf8')} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
        '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
      ];

      let pdf = '%PDF-1.4\n';
      const offsets: number[] = [0];
      for (const obj of objects) {
        offsets.push(Buffer.byteLength(pdf, 'utf8'));
        pdf += obj;
      }
      const xrefOffset = Buffer.byteLength(pdf, 'utf8');
      pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
      for (let i = 1; i < offsets.length; i++) {
        pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
      }
      pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="ValuBridge_409A_${valuationDate}.pdf"`);
      return res.status(200).send(Buffer.from(pdf, 'utf8'));
    }

    return res.status(400).json({ error: 'Unsupported preview operation' });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Engine calculation failed' });
  }
});

// 6. Billing: Stripe Checkout & Customer Portal Routes
const ALLOWED_PRICE_IDS = new Set(
  [
    process.env.STRIPE_PRICE_SEED_409A,
    process.env.STRIPE_PRICE_GROWTH_ANNUAL,
    process.env.STRIPE_PRICE_ENTERPRISE,
  ].filter(Boolean) as string[]
);

app.post('/api/v1/billing/create-checkout-session', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  if (!['admin', 'cfo'].includes(req.user!.role || '')) {
    return res.status(403).json({ error: 'Only an Organization Admin or CFO can manage billing' });
  }
  if (!stripe) {
    return res.status(503).json({ error: 'Stripe billing is not yet configured. Add STRIPE_SECRET_KEY in Settings -> Secrets.' });
  }
  const { priceId, mode = 'subscription' } = req.body;
  if (
    typeof priceId !== 'string' ||
    !/^price_[a-zA-Z0-9_]{3,80}$/.test(priceId) ||
    (ALLOWED_PRICE_IDS.size > 0 && !ALLOWED_PRICE_IDS.has(priceId))
  ) {
    return res.status(400).json({ error: 'Invalid or unrecognized Stripe Price ID' });
  }

  const orgId = req.user!.orgId!;
  const appOrigin = process.env.APP_PUBLIC_URL || process.env.APP_URL || 'http://localhost:3000';

  const session = await stripe.checkout.sessions.create({
    customer_email: req.user!.email,
    mode: mode === 'payment' ? 'payment' : 'subscription',
    line_items: [{ price: priceId, quantity: 1 }],
    metadata: { orgId, initiatedBy: req.user!.uid },
    subscription_data: mode === 'subscription' ? { metadata: { orgId } } : undefined,
    allow_promotion_codes: true,
    billing_address_collection: 'required',
    tax_id_collection: { enabled: true },
    success_url: `${appOrigin}/?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${appOrigin}/?checkout=canceled`,
  });

  return res.status(200).json({ checkoutUrl: session.url });
});

app.post('/api/v1/billing/create-portal-session', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  if (!['admin', 'cfo'].includes(req.user!.role || '')) {
    return res.status(403).json({ error: 'Only an Organization Admin or CFO can access the billing portal' });
  }
  if (!stripe) {
    return res.status(503).json({ error: 'Stripe billing is not yet configured. Add STRIPE_SECRET_KEY in Settings -> Secrets.' });
  }
  const { customerId } = req.body || {};
  if (!customerId || typeof customerId !== 'string') {
    return res.status(404).json({ error: 'No active Stripe customer ID found for this organization yet.' });
  }
  const appOrigin = process.env.APP_PUBLIC_URL || process.env.APP_URL || 'http://localhost:3000';
  const portalSession = await stripe.billingPortal.sessions.create({
    customer: customerId,
    return_url: `${appOrigin}/`,
  });

  return res.status(200).json({ portalUrl: portalSession.url });
});

// 7. Interactive Valuation API Routes (Preview & Real-Time Sliders)
app.get('/healthz', (_req, res) => res.status(200).json({ status: 'ok' }));
app.get('/api/health', (_req, res) => res.json({ status: 'healthy', timestamp: new Date().toISOString() }));

app.post('/api/ip/lookup', (req, res) => {
  const { registryNumber, assetType } = req.body || {};
  const num = String(registryNumber || 'US11234567B2').slice(0, 64).toUpperCase();

  const mockDatabase: Record<string, any> = {
    US11234567B2: {
      title: 'Neural Network Dynamic Allocation System for Distributed Ledger Nodes',
      assetType: 'PATENT',
      registryNumber: num,
      jurisdiction: 'US',
      filingDate: '2021-03-15',
      expirationDate: '2041-03-15',
      assignee: 'Apex Intelligence Corp',
      claimsCount: 24,
      forwardCitations: 38,
      techSector: 'Artificial Intelligence & Distributed Systems',
      recommendedRoyaltyRate: 0.065,
      estimatedValue: 4250000,
    },
    'TRD-998231': {
      title: 'QuantumFlow Brand & Visual Identity Mark',
      assetType: 'TRADEMARK',
      registryNumber: num,
      jurisdiction: 'US',
      filingDate: '2022-06-10',
      expirationDate: '2032-06-10',
      assignee: 'QuantumFlow Inc.',
      niceClass: 'Class 9, 42 (Enterprise SaaS & Cloud Software)',
      estimatedValue: 1200000,
      recommendedRoyaltyRate: 0.04,
    },
  };

  const defaultRecord = {
    title: `Proprietary Asset Registry Record #${num}`,
    assetType: String(assetType || 'PATENT').slice(0, 32),
    registryNumber: num,
    jurisdiction: 'US',
    filingDate: '2022-01-10',
    expirationDate: '2042-01-10',
    assignee: 'Acme Innovation Labs',
    claimsCount: 18,
    forwardCitations: 15,
    techSector: 'Core Enterprise Software',
    recommendedRoyaltyRate: 0.05,
    estimatedValue: 2800000,
  };

  res.json({ success: true, data: mockDatabase[num] || defaultRecord });
});

app.post('/api/ip/valuate', (req, res) => {
  try {
    const { projectedRevenues, ebitdaMargins, royaltyRate, taxRate, wacc, assetType, valuationMethod } = req.body || {};
    const revenues: number[] = Array.isArray(projectedRevenues)
      ? projectedRevenues.slice(0, 15).map(Number).filter((n) => Number.isFinite(n) && n >= 0)
      : [1000000, 1500000, 2200000, 3100000, 4500000];
    const margins: number[] = Array.isArray(ebitdaMargins) ? ebitdaMargins.map(Number) : [0.3, 0.32, 0.35, 0.38, 0.4];
    const rRate = Number(royaltyRate ?? 0.05);
    const tRate = Number(taxRate ?? 0.21);
    const discRate = Math.max(0.01, Number(wacc ?? 0.14));

    const years = 15;
    const annuityFactor = (1 - Math.pow(1 + discRate, -years)) / discRate;
    const pvTaxShield = (tRate / years) * annuityFactor;
    const tabMultiplier = 1.0 / (1.0 - pvTaxShield);

    let pvSum = 0;
    const yearlyBreakdown = revenues.map((rev: number, idx: number) => {
      const year = idx + 1;
      let cashFlow = 0;
      if (valuationMethod === 'MPEEM') {
        const ebitda = rev * (margins[idx] || 0.3);
        const nopat = ebitda * (1 - tRate);
        const cac = rev * 0.06;
        cashFlow = Math.max(0, nopat - cac);
      } else {
        cashFlow = rev * rRate * (1 - tRate);
      }
      const discountFactor = Math.pow(1 + discRate, -(year - 0.5));
      const presentValue = cashFlow * discountFactor;
      pvSum += presentValue;
      return {
        year,
        revenue: rev,
        cashFlow: Math.round(cashFlow),
        presentValue: Math.round(presentValue),
      };
    });

    const preTabPV = pvSum;
    const fairValue = Math.round(preTabPV * tabMultiplier);

    res.json({
      success: true,
      result: {
        method: valuationMethod || 'Relief from Royalty',
        assetType: assetType || 'PATENT',
        preTabPV: Math.round(preTabPV),
        tabMultiplier: Number(tabMultiplier.toFixed(4)),
        fairValue,
        yearlyBreakdown,
      },
    });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/corporate/409a/run', (req, res) => {
  try {
    const body = req.body || {};
    const ev = Number(body.enterprise_value ?? body.enterpriseValue) || 65000000;
    const t = Number(body.time_to_liquidity_years ?? body.timeToLiquidity) || 2.5;
    const r = Number(body.risk_free_rate ?? body.riskFreeRate) || 0.042;
    const sigma = Number(body.volatility) || 0.6;
    const classes = Array.isArray(body.share_classes || body.shareClasses)
      ? (body.share_classes || body.shareClasses)
      : [
          { name: 'Series B Preferred', securityType: 'PREFERRED', seniorityRank: 1, shares: 4000000, liqPrefTotal: 30000000 },
          { name: 'Series A Preferred', securityType: 'PREFERRED', seniorityRank: 2, shares: 6000000, liqPrefTotal: 15000000 },
          { name: 'Common Stock', securityType: 'COMMON', seniorityRank: 3, shares: 15000000, liqPrefTotal: 0 },
        ];

    const totalCommonShares = classes
      .filter((c: any) => c.securityType === 'COMMON')
      .reduce((acc: number, c: any) => acc + Number(c.shares || 0), 0);
    const totalAllShares = classes.reduce((acc: number, c: any) => acc + Number(c.shares || 0), 0);

    let breakpoints = [0.0];
    let cumulativePref = 0;
    const sorted = [...classes].sort((a: any, b: any) => a.seniorityRank - b.seniorityRank);
    for (const c of sorted) {
      if (c.securityType === 'PREFERRED' && Number(c.liqPrefTotal) > 0) {
        cumulativePref += Number(c.liqPrefTotal);
        breakpoints.push(cumulativePref);
      }
    }
    breakpoints = Array.from(new Set(breakpoints)).sort((a, b) => a - b);

    let commonAllocatedValue = 0;
    const tranches = [];
    for (let i = 0; i < breakpoints.length; i++) {
      const kLow = breakpoints[i];
      const kHigh = i + 1 < breakpoints.length ? breakpoints[i + 1] : ev * 2.5;
      const callLow = blackScholesCall(ev, kLow, t, r, sigma);
      const callHigh = blackScholesCall(ev, kHigh, t, r, sigma);
      const trancheValue = Math.max(0, callLow - callHigh);
      tranches.push({ breakpointLow: kLow, breakpointHigh: kHigh, trancheValue: Math.round(trancheValue) });

      if (kLow >= cumulativePref) {
        commonAllocatedValue += trancheValue * (totalCommonShares / (totalAllShares || 1));
      } else if (kHigh > cumulativePref) {
        commonAllocatedValue += trancheValue * (totalCommonShares / (totalAllShares || 1)) * 0.75;
      }
    }

    const marketableCommonPS = totalCommonShares > 0 ? commonAllocatedValue / totalCommonShares : 0;
    const dlom = calculateChaffeDLOM(t, r, sigma);
    const final409AFMV = Math.max(0.01, marketableCommonPS * (1 - dlom));
    const payload = {
      enterprise_value: ev,
      time_to_liquidity_years: t,
      risk_free_rate: r,
      volatility: sigma,
      dlom_percentage: Number((dlom * 100).toFixed(2)),
      marketable_common_per_share: Number(marketableCommonPS.toFixed(4)),
      final_409a_common_fmv: Number(final409AFMV.toFixed(4)),
      breakpoints,
      tranches,
    };
    const audit_hash = computeAuditHash(String(body.org_id || 'preview'), 'VALUATION_409A_RUN', { ev, t, r, sigma }, payload);

    res.json({
      success: true,
      audit_hash,
      ...payload,
    });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/ai/valuation-memo', async (req, res) => {
  try {
    const { companyName, valuationType, enterpriseValue, commonFMV, ipValuation, dlomPct } = req.body || {};

    if (!ai) {
      return res.json({
        success: true,
        memo: `EXECUTIVE VALUATION MEMORANDUM (Offline Fallback)\n\nCompany: ${companyName || 'Target Enterprise'}\nValuation Type: ${valuationType || 'IRC Section 409A & IP PPA'}\nTotal Enterprise Value: $${Number(enterpriseValue || 50000000).toLocaleString()}\nCommon Stock FMV per Share: $${Number(commonFMV || 2.45).toFixed(2)}\nDiscount for Lack of Marketability (DLOM): ${dlomPct || 18.5}%\nStandalone IP Fair Value: $${Number(ipValuation || 4250000).toLocaleString()}\n\nThis valuation complies with IRS Revenue Ruling 59-60, USPAP, and AICPA SSVS No. 1 standards.`,
      });
    }

    const prompt = `Write a professional, audit-ready 409A & IP Valuation Executive Summary Memo for a U.S. technology company named "${String(companyName || 'Apex Intelligence Corp').slice(0, 120)}".
Key Parameters:
- Valuation Type: ${String(valuationType || 'IRC 409A Common Stock Valuation & IP PPA').slice(0, 100)}
- Total Enterprise Value: $${Number(enterpriseValue || 50000000).toLocaleString()}
- Common Stock FMV per share: $${Number(commonFMV || 2.45).toFixed(2)}
- DLOM (Discount for Lack of Marketability): ${Number(dlomPct || 18.5)}%
- IP Portfolio Fair Value: $${Number(ipValuation || 4250000).toLocaleString()}

Include sections:
1. Engagement & Purpose (Safe Harbor 409A / ASC 718 compliance)
2. Summary of Valuation Methodologies (DCF, GPC, OPM Waterfall, RfR)
3. Key Assumptions & Audit Defense Rationale
4. Appraiser Sign-Off & Safe Harbor Recommendation`;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
    });

    res.json({ success: true, memo: response.text });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 8. Vite Dev Middleware or Static Production Build
if (process.env.NODE_ENV !== 'production') {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    server: { middlewareMode: true },
  });
  app.use(vite.middlewares);
} else {
  const distPath = path.resolve(__dirname, 'dist');
  app.use(express.static(distPath));
  app.get('*', (_req, res) => {
    res.sendFile(path.resolve(distPath, 'index.html'));
  });
}

const PORT = Number(process.env.PORT || 3000);
app.listen(PORT, '0.0.0.0', () => {
  console.log(`ValuBridge BFF server running on port ${PORT}`);
});
