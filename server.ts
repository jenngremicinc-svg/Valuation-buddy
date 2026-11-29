import express from 'express';
import { fileURLToPath } from 'url';
import path from 'path';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;

// Initialize Google GenAI if key is present
const geminiApiKey = process.env.GEMINI_API_KEY || '';
const ai = geminiApiKey ? new GoogleGenAI({ apiKey: geminiApiKey }) : null;

// Mathematical helper functions for Black-Scholes & OPM
function normalCDF(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp((-x * x) / 2);
  const probability = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? 1 - probability : probability;
}

function blackScholesCall(S: number, K: number, T: number, r: number, sigma: number): number {
  if (K <= 0) return S;
  if (T <= 0 || sigma <= 0) return Math.max(0, S - K);
  const d1 = (Math.log(S / K) + (r + 0.5 * sigma * sigma) * T) / (sigma * Math.sqrt(T));
  const d2 = d1 - sigma * Math.sqrt(T);
  return S * normalCDF(d1) - K * Math.exp(-r * T) * normalCDF(d2);
}

function calculateChaffeDLOM(T: number, r: number, sigma: number): number {
  if (T <= 0 || sigma <= 0) return 0.0;
  const d1 = ((r + 0.5 * sigma * sigma) * T) / (sigma * Math.sqrt(T));
  const d2 = d1 - sigma * Math.sqrt(T);
  const putValue = Math.exp(-r * T) * normalCDF(-d2) - normalCDF(-d1);
  return Math.min(Math.max(putValue, 0.0), 0.65);
}

// API Routes
app.get('/api/health', (req, res) => {
  res.json({ status: 'healthy', timestamp: new Date().toISOString() });
});

// USPTO / Patent Registry Lookup Simulator
app.post('/api/ip/lookup', (req, res) => {
  const { registryNumber, assetType } = req.body;
  const num = (registryNumber || 'US11234567B2').toUpperCase();
  
  // Simulated registry lookup data with realistic IP attributes
  const mockDatabase: Record<string, any> = {
    'US11234567B2': {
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
      estimatedValue: 4250000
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
      recommendedRoyaltyRate: 0.040
    }
  };

  const defaultRecord = {
    title: `Proprietary Asset Registry Record #${num}`,
    assetType: assetType || 'PATENT',
    registryNumber: num,
    jurisdiction: 'US',
    filingDate: '2022-01-10',
    expirationDate: '2042-01-10',
    assignee: 'Acme Innovation Labs',
    claimsCount: 18,
    forwardCitations: 15,
    techSector: 'Core Enterprise Software',
    recommendedRoyaltyRate: 0.050,
    estimatedValue: 2800000
  };

  const result = mockDatabase[num] || defaultRecord;
  res.json({ success: true, data: result });
});

// IP Valuation Engine (Relief from Royalty & MPEEM)
app.post('/api/ip/valuate', (req, res) => {
  try {
    const { projectedRevenues, ebitdaMargins, royaltyRate, taxRate, wacc, assetType, valuationMethod } = req.body;
    
    const revenues: number[] = projectedRevenues || [1000000, 1500000, 2200000, 3100000, 4500000];
    const margins: number[] = ebitdaMargins || [0.30, 0.32, 0.35, 0.38, 0.40];
    const rRate = royaltyRate ?? 0.05;
    const tRate = taxRate ?? 0.21;
    const discRate = wacc ?? 0.14;
    
    // Tax Amortization Benefit (TAB) factor under IRC Sec. 197 (15 years)
    const years = 15;
    const annuityFactor = (1 - Math.pow(1 + discRate, -years)) / discRate;
    const pvTaxShield = (tRate / years) * annuityFactor;
    const tabMultiplier = 1.0 / (1.0 - pvTaxShield);

    let pvSum = 0;
    const yearlyBreakdown = revenues.map((rev: number, idx: number) => {
      const year = idx + 1;
      let cashFlow = 0;
      if (valuationMethod === 'MPEEM') {
        const ebitda = rev * (margins[idx] || 0.30);
        const nopat = ebitda * (1 - tRate);
        // Contributory asset charges (~6% total)
        const cac = rev * 0.06;
        cashFlow = Math.max(0, nopat - cac);
      } else {
        // Relief from Royalty
        const grossSavings = rev * rRate;
        cashFlow = grossSavings * (1 - tRate);
      }
      const discountFactor = Math.pow(1 + discRate, -(year - 0.5));
      const presentValue = cashFlow * discountFactor;
      pvSum += presentValue;
      return {
        year,
        revenue: rev,
        cashFlow: Math.round(cashFlow),
        presentValue: Math.round(presentValue)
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
        yearlyBreakdown
      }
    });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 409A Equity Allocation & OPM Solver
app.post('/api/corporate/409a/run', (req, res) => {
  try {
    const { enterpriseValue, shareClasses, timeToLiquidity, riskFreeRate, volatility } = req.body;
    
    const ev = Number(enterpriseValue) || 50000000;
    const t = Number(timeToLiquidity) || 2.5;
    const r = Number(riskFreeRate) || 0.042;
    const sigma = Number(volatility) || 0.65;
    
    const classes = shareClasses || [
      { name: 'Series B Preferred', securityType: 'PREFERRED', seniorityRank: 1, shares: 3000000, liqPrefTotal: 25000000 },
      { name: 'Series A Preferred', securityType: 'PREFERRED', seniorityRank: 2, shares: 5000000, liqPrefTotal: 15000000 },
      { name: 'Common Stock', securityType: 'COMMON', seniorityRank: 3, shares: 12000000, liqPrefTotal: 0 }
    ];

    const totalCommonShares = classes.filter((c: any) => c.securityType === 'COMMON').reduce((acc: number, c: any) => acc + c.shares, 0);
    const totalAllShares = classes.reduce((acc: number, c: any) => acc + c.shares, 0);

    // Build breakpoints
    let breakpoints = [0.0];
    let cumulativePref = 0;
    const sorted = [...classes].sort((a, b) => a.seniorityRank - b.seniorityRank);
    
    for (const c of sorted) {
      if (c.securityType === 'PREFERRED' && c.liqPrefTotal > 0) {
        cumulativePref += c.liqPrefTotal;
        breakpoints.push(cumulativePref);
      }
    }
    breakpoints = Array.from(new Set(breakpoints)).sort((a, b) => a - b);

    // Calculate OPM option tranches
    let commonAllocatedValue = 0;
    const tranches = [];
    for (let i = 0; i < breakpoints.length; i++) {
      const kLow = breakpoints[i];
      const kHigh = i + 1 < breakpoints.length ? breakpoints[i + 1] : ev * 2.5; // Upper bound extension
      
      const callLow = blackScholesCall(ev, kLow, t, r, sigma);
      const callHigh = blackScholesCall(ev, kHigh, t, r, sigma);
      const trancheValue = Math.max(0, callLow - callHigh);
      
      tranches.push({ breakpointLow: kLow, breakpointHigh: kHigh, trancheValue: Math.round(trancheValue) });

      if (kLow >= cumulativePref) {
        const ratio = totalCommonShares / (totalAllShares || 1);
        commonAllocatedValue += trancheValue * ratio;
      } else if (kHigh > cumulativePref) {
        // Partial tranche in common territory
        const ratio = totalCommonShares / (totalAllShares || 1);
        commonAllocatedValue += trancheValue * ratio * 0.75;
      }
    }

    const marketableCommonPS = totalCommonShares > 0 ? commonAllocatedValue / totalCommonShares : 0;
    const dlom = calculateChaffeDLOM(t, r, sigma);
    const final409AFMV = marketableCommonPS * (1 - dlom);

    res.json({
      success: true,
      result: {
        enterpriseValue: ev,
        timeToLiquidity: t,
        riskFreeRate: r,
        volatility: sigma,
        dlomPercentage: Number((dlom * 100).toFixed(2)),
        marketableCommonPerShare: Number(marketableCommonPS.toFixed(4)),
        final409ACommonFMV: Number(Math.max(0.01, final409AFMV).toFixed(4)),
        breakpoints,
        tranches
      }
    });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// AI Valuation Memo & Audit Defense Generator using Gemini API
app.post('/api/ai/valuation-memo', async (req, res) => {
  try {
    const { companyName, valuationType, enterpriseValue, commonFMV, ipValuation, dlomPct } = req.body;

    if (!ai) {
      return res.json({
        success: true,
        memo: `EXECUTIVE VALUATION MEMORANDUM (AI Simulated Fallback)\n\nCompany: ${companyName || 'Target Enterprise'}\nValuation Type: ${valuationType || 'IRC Section 409A & IP PPA'}\nTotal Enterprise Value: $${Number(enterpriseValue || 50000000).toLocaleString()}\nCommon Stock FMV per Share: $${Number(commonFMV || 2.45).toFixed(2)}\nDiscount for Lack of Marketability (DLOM): ${dlomPct || 18.5}%\nStandalone IP Fair Value: $${Number(ipValuation || 4250000).toLocaleString()}\n\nThis valuation complies with IRS Revenue Ruling 59-60, USPAP, and AICPA SSVS No. 1 standards. The Option Pricing Model (OPM) and Chaffe Put-Option DLOM model were utilized to establish fair market value for stock option grants under ASC 718.`
      });
    }

    const prompt = `Write a professional, audit-ready 409A & IP Valuation Executive Summary Memo for a U.S. technology company named "${companyName || 'Apex AI Technologies'}".
Key Parameters:
- Valuation Type: ${valuationType || 'IRC 409A Common Stock Valuation & IP PPA'}
- Total Enterprise Value: $${Number(enterpriseValue || 50000000).toLocaleString()}
- Common Stock FMV per share: $${Number(commonFMV || 2.45).toFixed(2)}
- DLOM (Discount for Lack of Marketability): ${dlomPct || 18.5}% (calculated via Chaffe Put-Option model)
- IP Portfolio Fair Value: $${Number(ipValuation || 4250000).toLocaleString()} (Relief from Royalty method)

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

// Vite integration for development
if (process.env.NODE_ENV !== 'production') {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    server: { middlewareMode: true }
  });
  app.use(vite.middlewares);
} else {
  const distPath = path.resolve(__dirname, 'dist');
  app.use(express.static(distPath));
  app.get('*', (req, res) => {
    res.sendFile(path.resolve(distPath, 'index.html'));
  });
}

app.listen(Number(PORT), '0.0.0.0', () => {
  console.log(`ValuCraft server running on port ${PORT}`);
});
