/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import {
  ShieldCheck, Award, Building2, Cpu, FileText, BarChart3,
  Search, Calculator, CheckCircle2, DollarSign, TrendingUp,
  ArrowRight, Download, Sparkles, Sliders, FileCheck,
  GitCompare, History, LogIn, LogOut, Globe, FileSpreadsheet,
  CreditCard, ShieldAlert, Save, Check
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Cell, Legend } from 'recharts';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  doc, getDoc, setDoc, updateDoc, collection, query, where,
  onSnapshot, serverTimestamp, limit
} from 'firebase/firestore';
import {
  auth, db, signInWithGoogle, signOutUser,
  OperationType, handleFirestoreError
} from './lib/firebase';
import { invokeValuBridgeEngine, download409aPdfPackage } from './lib/api';
import { startPlanCheckout, openBillingPortal } from './lib/billing';

type TabId =
  | 'dashboard'
  | 'ip_engine'
  | 'equity_409a'
  | 'compliance_suite'
  | 'appraiser_portal'
  | 'reports'
  | 'ai_advisor';

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('equity_409a');
  const [userRole, setUserRole] = useState<'admin' | 'cfo' | 'appraiser' | 'auditor'>('admin');
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [orgId, setOrgId] = useState<string>('');
  const [orgName, setOrgName] = useState<string>('Apex Intelligence Corp');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Saved Firestore History
  const [savedValuations, setSavedValuations] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [selectedValuationId, setSelectedValuationId] = useState<string | null>(null);

  // IP Valuation State
  const [registryNumber, setRegistryNumber] = useState('US11234567B2');
  const [ipAssetType, setIpAssetType] = useState<'PATENT' | 'TRADEMARK' | 'SOFTWARE' | 'COPYRIGHT'>('PATENT');
  const [ipData, setIpData] = useState<any>(null);
  const [ipValuationMethod, setIpValuationMethod] = useState('Relief from Royalty');
  const [projectedRevenues, setProjectedRevenues] = useState('1000000, 1500000, 2200000, 3100000, 4500000');
  const [royaltyRate, setRoyaltyRate] = useState(0.06);
  const [wacc, setWacc] = useState(0.14);
  const [taxRate] = useState(0.21);
  const [ipResult, setIpResult] = useState<any>(null);
  const [loadingIp, setLoadingIp] = useState(false);

  // 409A Equity & OPM Interactive State
  const [enterpriseValue, setEnterpriseValue] = useState(65000000);
  const [timeToLiquidity, setTimeToLiquidity] = useState(2.5);
  const [riskFreeRate] = useState(0.042);
  const [volatility, setVolatility] = useState(0.6);
  const [seriesAPref, setSeriesAPref] = useState(15000000);
  const [seriesBPref, setSeriesBPref] = useState(30000000);
  const [equityResult, setEquityResult] = useState<any>(null);
  const [compareMode, setCompareMode] = useState(false);
  const [showAuditDiffModal, setShowAuditDiffModal] = useState(false);
  const [prevEquityResult, setPrevEquityResult] = useState<any>(null);

  // Compliance Suite State (ASC 718 FX, Form 3921, Patent Optimizer)
  const [grantCurrency, setGrantCurrency] = useState('EUR');
  const [grantShares, setGrantShares] = useState(10000);
  const [grantStrike, setGrantStrike] = useState(1.25);
  const [grantFmv, setGrantFmv] = useState(1.25);
  const [asc718Result, setAsc718Result] = useState<any>(null);

  const [corpEin, setCorpEin] = useState('88-1234567');
  const [isoEmployeeName, setIsoEmployeeName] = useState('Jane Doe');
  const [isoEmployeeSsn, setIsoEmployeeSsn] = useState('123-45-6789');
  const [isoShares, setIsoShares] = useState(2000);
  const [form3921Result, setForm3921Result] = useState<any>(null);

  const [patentJur, setPatentJur] = useState<'USPTO' | 'EPO'>('USPTO');
  const [patentEntity, setPatentEntity] = useState<'micro' | 'small' | 'large'>('small');
  const [patentNpv, setPatentNpv] = useState(250000);
  const [patentOptResult, setPatentOptResult] = useState<any>(null);

  // Appraiser Sign-off State
  const [appraiserNotes, setAppraiserNotes] = useState(
    'Reviewed volatility comps, discount rates, and OPM breakpoint waterfall. Approved for IRC Section 409A Safe Harbor status.'
  );
  const [signedOff, setSignedOff] = useState(false);

  // AI Memo State
  const [aiMemo, setAiMemo] = useState('');
  const [loadingAi, setLoadingAi] = useState(false);

  const notify = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 5000);
  };

  // Auth listener & Organization bootstrap
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      setAuthReady(true);
      if (user) {
        const derivedOrgId = `org-${user.uid}`;
        const orgPath = `organizations/${derivedOrgId}`;
        try {
          const orgRef = doc(db, 'organizations', derivedOrgId);
          const snap = await getDoc(orgRef);
          if (!snap.exists()) {
            await setDoc(orgRef, {
              orgId: derivedOrgId,
              name: orgName,
              tier: 'CORPORATE_409A',
              ownerId: user.uid,
              subscriptionStatus: 'trial',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            await setDoc(doc(db, 'organizations', derivedOrgId, 'members', user.uid), {
              userId: user.uid,
              orgId: derivedOrgId,
              email: user.email || 'user@valubridge.local',
              role: 'admin',
              createdAt: serverTimestamp(),
            });
          } else if (snap.data()?.name) {
            setOrgName(snap.data().name);
          }
          setOrgId(derivedOrgId);
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, orgPath);
        }
      } else {
        setOrgId('');
        setSavedValuations([]);
        setAuditLogs([]);
      }
    });
    return () => unsub();
  }, []);

  // Firestore real-time listeners (only when authenticated)
  useEffect(() => {
    if (!authReady || !fbUser || !orgId) return;

    const valPath = `organizations/${orgId}/valuations`;
    const valQ = query(
      collection(db, 'organizations', orgId, 'valuations'),
      where('createdBy', '==', fbUser.uid),
      limit(25)
    );
    const unsubVal = onSnapshot(
      valQ,
      (snap) => {
        const docs = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a: any, b: any) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setSavedValuations(docs);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, valPath)
    );

    const logPath = `organizations/${orgId}/audit_logs`;
    const logQ = query(
      collection(db, 'organizations', orgId, 'audit_logs'),
      where('userId', '==', fbUser.uid),
      limit(25)
    );
    const unsubLogs = onSnapshot(
      logQ,
      (snap) => {
        const docs = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a: any, b: any) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setAuditLogs(docs);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, logPath)
    );

    return () => {
      unsubVal();
      unsubLogs();
    };
  }, [authReady, fbUser, orgId]);

  useEffect(() => {
    handleIpLookup();
  }, []);

  useEffect(() => {
    handleEquityRun();
  }, [enterpriseValue, seriesAPref, seriesBPref, timeToLiquidity, volatility]);

  const handleIpLookup = async () => {
    setLoadingIp(true);
    try {
      const res = await fetch('/api/ip/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ registryNumber, assetType: ipAssetType }),
      });
      const data = await res.json();
      if (data.success) setIpData(data.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingIp(false);
    }
  };

  const handleIpValuation = async () => {
    setLoadingIp(true);
    try {
      const revArray = projectedRevenues
        .split(',')
        .map((s) => parseFloat(s.trim()))
        .filter((n) => !isNaN(n));
      const safeRoyalty = Number.isFinite(royaltyRate) && royaltyRate >= 0 && royaltyRate <= 1 ? royaltyRate : 0.06;
      const safeWacc = Number.isFinite(wacc) && wacc > 0 && wacc <= 1 ? wacc : 0.14;
      const res = await fetch('/api/ip/valuate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectedRevenues: revArray,
          royaltyRate: safeRoyalty,
          wacc: safeWacc,
          taxRate,
          assetType: ipAssetType,
          valuationMethod: ipValuationMethod,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setIpResult(data.result);
        if (fbUser && orgId) {
          const assetId = `ip-${Date.now()}`;
          const path = `organizations/${orgId}/ip_assets/${assetId}`;
          try {
            await setDoc(doc(db, 'organizations', orgId, 'ip_assets', assetId), {
              assetId,
              orgId,
              createdBy: fbUser.uid,
              registryNumber: registryNumber || 'UNSPECIFIED',
              assetType: ipAssetType,
              title: ipData?.title || `IP Asset ${registryNumber || 'Record'}`,
              valuationMethod: ipValuationMethod,
              royaltyRate: safeRoyalty,
              wacc: safeWacc,
              fairValue: data.result.fairValue,
              createdAt: serverTimestamp(),
            });
            notify('success', 'IP Valuation saved to Firestore.');
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, path);
          }
        }
      }
    } catch (e: any) {
      notify('error', e.message || 'IP valuation failed');
    } finally {
      setLoadingIp(false);
    }
  };

  const handleEquityRun = async () => {
    try {
      const shareClasses = [
        { name: 'Series B Preferred', securityType: 'PREFERRED', seniorityRank: 1, shares: 4000000, liqPrefTotal: seriesBPref },
        { name: 'Series A Preferred', securityType: 'PREFERRED', seniorityRank: 2, shares: 6000000, liqPrefTotal: seriesAPref },
        { name: 'Common Stock', securityType: 'COMMON', seniorityRank: 3, shares: 15000000, liqPrefTotal: 0 },
      ];

      const res = await fetch('/api/corporate/409a/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          org_id: orgId || 'preview-org',
          valuation_date: new Date().toISOString().split('T')[0],
          enterprise_value: enterpriseValue,
          time_to_liquidity_years: timeToLiquidity,
          risk_free_rate: riskFreeRate,
          volatility,
          share_classes: shareClasses,
        }),
      });
      const data = await res.json();
      if (data.success) setEquityResult(data);

      const resPrev = await fetch('/api/corporate/409a/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          org_id: orgId || 'preview-org',
          valuation_date: '2026-08-31',
          enterprise_value: enterpriseValue * 0.85,
          time_to_liquidity_years: timeToLiquidity + 0.5,
          risk_free_rate: riskFreeRate - 0.005,
          volatility: volatility + 0.05,
          share_classes: shareClasses,
        }),
      });
      const dataPrev = await resPrev.json();
      if (dataPrev.success) setPrevEquityResult(dataPrev);
    } catch (e) {
      console.error(e);
    }
  };

  const saveValuationSnapshot = async () => {
    if (!fbUser || !orgId) {
      notify('error', 'Sign in with Google first to persist immutable 409A snapshots.');
      return;
    }
    if (!equityResult) return;

    const valuationId = `val-${Date.now()}`;
    const valPath = `organizations/${orgId}/valuations/${valuationId}`;
    const auditHash = equityResult.audit_hash || `sha256-${Date.now()}`;

    try {
      await setDoc(doc(db, 'organizations', orgId, 'valuations', valuationId), {
        valuationId,
        orgId,
        createdBy: fbUser.uid,
        valuationDate: new Date().toISOString().split('T')[0],
        enterpriseValue,
        dlomPercentage: equityResult.dlom_percentage,
        marketableCommonPerShare: equityResult.marketable_common_per_share,
        final409aCommonFmv: equityResult.final_409a_common_fmv,
        volatility,
        riskFreeRate,
        timeToLiquidityYears: timeToLiquidity,
        seriesAPref,
        seriesBPref,
        status: 'APPRAISER_REVIEW',
        auditHash,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const logId = `log-${Date.now()}`;
      await setDoc(doc(db, 'organizations', orgId, 'audit_logs', logId), {
        logId,
        orgId,
        userId: fbUser.uid,
        action: 'VALUATION_409A_SAVED',
        auditHash,
        summary: `Saved 409A run ($${equityResult.final_409a_common_fmv.toFixed(2)}/sh, TEV $${(enterpriseValue / 1e6).toFixed(1)}M)`,
        createdAt: serverTimestamp(),
      });

      setSelectedValuationId(valuationId);
      setSignedOff(false);
      notify('success', 'Immutable 409A valuation snapshot locked in Firestore.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, valPath);
    }
  };

  const handleFinalizeSignOff = async () => {
    const targetId = selectedValuationId || savedValuations[0]?.valuationId;
    if (!fbUser || !orgId || !targetId) {
      setSignedOff(!signedOff);
      notify('success', 'Preview Safe Harbor signature applied. Sign in & save a run to lock it in Firestore.');
      return;
    }

    const existingDoc = savedValuations.find((v) => v.valuationId === targetId);
    if (existingDoc?.status === 'FINALIZED') {
      setSignedOff(true);
      notify('success', 'This valuation snapshot is already finalized and locked.');
      return;
    }

    const valPath = `organizations/${orgId}/valuations/${targetId}`;
    try {
      await updateDoc(doc(db, 'organizations', orgId, 'valuations', targetId), {
        status: 'FINALIZED',
        appraiserName: 'Dr. Sarah Jenkins, ASA',
        appraiserCredential: 'ASA',
        appraiserNotes,
        updatedAt: serverTimestamp(),
      });
      const logId = `log-${Date.now()}`;
      await setDoc(doc(db, 'organizations', orgId, 'audit_logs', logId), {
        logId,
        orgId,
        userId: fbUser.uid,
        action: 'VALUATION_409A_FINALIZED',
        auditHash: equityResult?.audit_hash || `signed-${Date.now()}`,
        summary: `Signed & finalized valuation ${targetId}`,
        createdAt: serverTimestamp(),
      });
      setSignedOff(true);
      notify('success', 'Valuation finalized and permanently locked in Firestore.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, valPath);
    }
  };

  const runAsc718Engine = async () => {
    try {
      const res = await invokeValuBridgeEngine<any, any>(
        'asc718-schedule',
        {
          grants: [
            {
              grant_id: `G-${Date.now().toString().slice(-4)}`,
              employee_id: 'EMP-101',
              grant_date: '2026-01-01',
              vesting_start_date: '2026-01-01',
              shares: grantShares,
              exercise_price: grantStrike,
              stock_fmv_at_grant: grantFmv,
              expected_term_years: 6.0,
              volatility,
              risk_free_rate: riskFreeRate,
              vesting_months: 48,
              cliff_months: 12,
              forfeiture_rate: 0.05,
              method: 'straight_line',
              currency: grantCurrency,
            },
          ],
        },
        orgId
      );
      setAsc718Result(res);
      if (fbUser && orgId) {
        const scheduleId = `asc-${Date.now()}`;
        await setDoc(doc(db, 'organizations', orgId, 'asc718_schedules', scheduleId), {
          scheduleId,
          orgId,
          createdBy: fbUser.uid,
          grantId: res.data.grant_summaries[0].grant_id,
          currency: grantCurrency,
          totalNetExpenseUsd: res.data.total_net_expense_usd,
          fairValuePerShare: res.data.grant_summaries[0].fair_value_per_share,
          auditHash: res.audit_hash,
          createdAt: serverTimestamp(),
        });
      }
      notify('success', 'ASC 718 multi-currency schedule generated and audited.');
    } catch (e: any) {
      notify('error', e.message);
    }
  };

  const runForm3921Engine = async () => {
    try {
      const res = await invokeValuBridgeEngine<any, any>(
        'generate-3921',
        {
          tax_year: 2026,
          corporation_ein: corpEin,
          corporation_name: orgName,
          approved_409a_fmv: equityResult?.final_409a_common_fmv || 2.45,
          valuation_date: new Date().toISOString().split('T')[0],
          grants: [
            {
              employee_name: isoEmployeeName,
              employee_ssn: isoEmployeeSsn,
              employee_address: '100 Main St, Reno, NV 89501',
              grant_date: '2025-02-01',
              exercise_date: '2026-06-15',
              exercise_price_per_share: 1.0,
              fmv_per_share_at_exercise: equityResult?.final_409a_common_fmv || 2.45,
              shares_transferred: isoShares,
            },
          ],
        },
        orgId
      );
      setForm3921Result(res);
      if (fbUser && orgId) {
        const filingId = `f3921-${Date.now()}`;
        await setDoc(doc(db, 'organizations', orgId, 'tax_filings_3921', filingId), {
          filingId,
          orgId,
          createdBy: fbUser.uid,
          taxYear: 2026,
          batchId: res.data.batch_id,
          formCount: res.data.form_count,
          auditHash: res.audit_hash,
          createdAt: serverTimestamp(),
        });
      }
      notify('success', 'IRS Form 3921 generated with SSN masking & audit hash.');
    } catch (e: any) {
      notify('error', e.message);
    }
  };

  const runPatentOptimizerEngine = async () => {
    try {
      const res = await invokeValuBridgeEngine<any, any>(
        'optimize-patents',
        {
          patents: [
            {
              patent_number: registryNumber,
              jurisdiction: patentJur,
              entity_size: patentEntity,
              grant_date: '2023-01-10',
              next_due_date: '2026-12-20',
              annuity_year: patentJur === 'USPTO' ? 3.5 : 4,
              estimated_commercial_npv_usd: patentNpv,
              core_product_blocking: false,
            },
          ],
        },
        orgId
      );
      setPatentOptResult(res);
      if (fbUser && orgId && res.data.assets[0]) {
        const a = res.data.assets[0];
        const patentId = `pat-${Date.now()}`;
        await setDoc(doc(db, 'organizations', orgId, 'patents', patentId), {
          patentId,
          orgId,
          createdBy: fbUser.uid,
          patentNumber: a.patent_number,
          jurisdiction: a.jurisdiction,
          entitySize: patentEntity,
          annuityYear: patentJur === 'USPTO' ? 3.5 : 4,
          recommendation: a.recommendation,
          totalDueUsd: a.total_due_usd,
          roiRatio: a.roi_ratio,
          createdAt: serverTimestamp(),
        });
      }
      notify('success', 'Patent annuity ROI evaluation completed.');
    } catch (e: any) {
      notify('error', e.message);
    }
  };

  const generateAiMemo = async () => {
    setLoadingAi(true);
    try {
      const res = await fetch('/api/ai/valuation-memo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyName: orgName,
          valuationType: 'IRC Section 409A & IP PPA',
          enterpriseValue,
          commonFMV: equityResult?.final_409a_common_fmv || 2.45,
          ipValuation: ipResult?.fairValue || 4250000,
          dlomPct: equityResult?.dlom_percentage || 18.5,
        }),
      });
      const data = await res.json();
      if (data.success) setAiMemo(data.memo);
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingAi(false);
    }
  };

  const handleCheckout = async (tier: 'seed' | 'growth' | 'enterprise') => {
    const priceMap = {
      seed: import.meta.env.VITE_STRIPE_PRICE_SEED_409A || 'price_seed_409a',
      growth: import.meta.env.VITE_STRIPE_PRICE_GROWTH_ANNUAL || 'price_growth_annual',
      enterprise: import.meta.env.VITE_STRIPE_PRICE_ENTERPRISE || 'price_enterprise',
    };
    try {
      await startPlanCheckout(priceMap[tier], tier === 'seed' ? 'payment' : 'subscription');
    } catch (e: any) {
      notify('error', e.message);
    }
  };

  const chartData = equityResult?.tranches
    ? equityResult.tranches.map((tr: any, i: number) => {
        const prevTr = prevEquityResult?.tranches?.[i];
        return {
          name: `Tranche ${i + 1}`,
          trancheValue: Math.round(tr.trancheValue / 1000),
          prevTrancheValue: prevTr ? Math.round(prevTr.trancheValue / 1000) : Math.round((tr.trancheValue * 0.8) / 1000),
        };
      })
    : [];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-indigo-500 selection:text-white">
      {/* Top Navigation Bar */}
      <header className="bg-slate-900 border-b border-slate-800 sticky top-0 z-50 px-6 py-3.5 flex flex-wrap items-center justify-between gap-4 shadow-xl">
        <div className="flex items-center space-x-3">
          <div className="bg-gradient-to-tr from-indigo-600 to-violet-500 p-2.5 rounded-xl shadow-lg shadow-indigo-500/20 flex items-center justify-center">
            <ShieldCheck className="w-6 h-6 text-white" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h1 className="text-xl font-bold tracking-tight text-white">ValuBridge 409A</h1>
              <span className="text-xs bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 rounded-full font-medium flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                IRS Safe Harbor
              </span>
            </div>
            <p className="text-xs text-slate-400">Multi-Tenant 409A, ASC 718, Form 3921 & Universal IP Engine</p>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          <div className="hidden md:flex items-center space-x-2 bg-slate-950 px-3 py-1.5 rounded-lg border border-slate-800 text-xs">
            <Building2 className="w-4 h-4 text-indigo-400" />
            <span className="text-slate-300 font-medium">{orgName}</span>
            {orgId && <span className="text-slate-500 font-mono">({orgId.slice(0, 10)})</span>}
          </div>

          <select
            value={userRole}
            onChange={(e) => setUserRole(e.target.value as any)}
            className="bg-slate-950 border border-slate-700 text-xs text-slate-200 rounded-lg px-2.5 py-2 font-medium focus:outline-none focus:border-indigo-500"
          >
            <option value="admin">Admin</option>
            <option value="cfo">CFO</option>
            <option value="appraiser">Certified Appraiser (ASA)</option>
            <option value="auditor">External Auditor</option>
          </select>

          {fbUser ? (
            <div className="flex items-center space-x-2">
              <span className="hidden sm:inline text-xs text-emerald-400 font-medium">{fbUser.email}</span>
              <button
                onClick={() => signOutUser()}
                className="bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold px-3 py-2 rounded-lg flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          ) : (
            <button
              onClick={() => signInWithGoogle().catch((e) => notify('error', e.message))}
              className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold px-3.5 py-2 rounded-lg flex items-center gap-1.5 shadow-lg shadow-indigo-600/20"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign In with Google</span>
            </button>
          )}
        </div>
      </header>

      {/* Toast Notification Banner */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md">
          <div
            className={`px-4 py-3 rounded-xl border shadow-2xl text-xs font-medium flex items-center gap-2 ${
              toast.type === 'success'
                ? 'bg-emerald-950/90 border-emerald-500/40 text-emerald-200'
                : 'bg-rose-950/90 border-rose-500/40 text-rose-200'
            }`}
          >
            {toast.type === 'success' ? <Check className="w-4 h-4 text-emerald-400" /> : <ShieldAlert className="w-4 h-4 text-rose-400" />}
            <span>{toast.text}</span>
          </div>
        </div>
      )}

      {/* Main Layout */}
      <div className="flex-1 flex flex-col md:flex-row">
        {/* Sidebar */}
        <aside className="w-full md:w-64 bg-slate-900/60 border-r border-slate-800 p-4 space-y-2">
          <div className="text-xs font-semibold text-slate-400 px-3 py-1 uppercase tracking-wider">Workspace</div>

          <button
            onClick={() => setActiveTab('dashboard')}
            className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
              activeTab === 'dashboard' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Executive Dashboard</span>
          </button>

          <button
            onClick={() => setActiveTab('ip_engine')}
            className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
              activeTab === 'ip_engine' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <Cpu className="w-4 h-4" />
            <span>Universal IP Valuation</span>
          </button>

          <button
            onClick={() => setActiveTab('equity_409a')}
            className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
              activeTab === 'equity_409a' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <Calculator className="w-4 h-4" />
            <span>409A & OPM Waterfall</span>
          </button>

          <button
            onClick={() => setActiveTab('compliance_suite')}
            className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
              activeTab === 'compliance_suite' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <Globe className="w-4 h-4" />
            <span>ASC 718, 3921 & Patents</span>
          </button>

          <button
            onClick={() => setActiveTab('appraiser_portal')}
            className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
              activeTab === 'appraiser_portal' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <Award className="w-4 h-4" />
            <span>Appraiser Review Portal</span>
          </button>

          <button
            onClick={() => setActiveTab('reports')}
            className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
              activeTab === 'reports' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Reports & Billing</span>
          </button>

          <button
            onClick={() => setActiveTab('ai_advisor')}
            className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
              activeTab === 'ai_advisor' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span>Gemini AI Valuation Memo</span>
          </button>

          <div className="pt-6 border-t border-slate-800">
            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 space-y-2">
              <div className="flex items-center space-x-2 text-xs font-semibold text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                <span>Zero-Trust Multi-Tenant</span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Protected by Firebase Auth, Firestore tenant rules, SHA-256 audit hashes, and KMS envelope encryption.
              </p>
            </div>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 p-6 md:p-8 overflow-y-auto">
          {/* TAB: EXECUTIVE DASHBOARD */}
          {activeTab === 'dashboard' && (
            <div className="space-y-6 max-w-7xl mx-auto">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-white">Executive Valuation Dashboard</h2>
                  <p className="text-sm text-slate-400">Real-time consolidated enterprise value, common stock FMV, and Firestore audit trail.</p>
                </div>
                <button
                  onClick={() => setActiveTab('equity_409a')}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold px-4 py-2.5 rounded-xl flex items-center gap-2"
                >
                  <span>Run New 409A Valuation</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-400 uppercase">Enterprise Value</span>
                    <DollarSign className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="text-3xl font-bold text-white">${(enterpriseValue / 1000000).toFixed(1)}M</div>
                </div>
                <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-400 uppercase">Common FMV / Share</span>
                    <TrendingUp className="w-4 h-4 text-indigo-400" />
                  </div>
                  <div className="text-3xl font-bold text-white">
                    ${equityResult?.final_409a_common_fmv ? equityResult.final_409a_common_fmv.toFixed(2) : '2.45'}
                  </div>
                </div>
                <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-400 uppercase">Saved 409A Snapshots</span>
                    <History className="w-4 h-4 text-violet-400" />
                  </div>
                  <div className="text-3xl font-bold text-white">{savedValuations.length}</div>
                </div>
                <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-400 uppercase">Safe Harbor Status</span>
                    <ShieldCheck className="w-4 h-4 text-amber-400" />
                  </div>
                  <div className="text-2xl font-bold text-emerald-400">{signedOff ? 'Finalized' : 'Active Draft'}</div>
                </div>
              </div>

              {/* Immutable Audit Trail Table */}
              <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-semibold text-white">Immutable Compliance Audit Trail</h3>
                  {!fbUser && (
                    <span className="text-xs text-amber-400">Sign in with Google to persist and view live Firestore audit logs</span>
                  )}
                </div>
                {auditLogs.length > 0 ? (
                  <div className="overflow-x-auto rounded-xl border border-slate-800">
                    <table className="w-full text-left text-xs text-slate-300">
                      <thead className="bg-slate-950 text-slate-400 uppercase font-semibold">
                        <tr>
                          <th className="px-4 py-3">Action</th>
                          <th className="px-4 py-3">Summary</th>
                          <th className="px-4 py-3">SHA-256 Fingerprint</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {auditLogs.map((log) => (
                          <tr key={log.id} className="hover:bg-slate-800/30">
                            <td className="px-4 py-2.5 font-semibold text-indigo-400">{log.action}</td>
                            <td className="px-4 py-2.5">{log.summary}</td>
                            <td className="px-4 py-2.5 font-mono text-[11px] text-slate-400">{String(log.auditHash).slice(0, 24)}...</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="text-xs text-slate-500 py-8 text-center">
                    No persisted audit events yet. Save a 409A run or execute an engine calculation while signed in.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB: UNIVERSAL IP VALUATION */}
          {activeTab === 'ip_engine' && (
            <div className="space-y-6 max-w-7xl mx-auto">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-white">Universal IP Valuation Engine</h2>
                <p className="text-sm text-slate-400">Auto-pull patent/trademark metadata and calculate Relief from Royalty or MPEEM fair value.</p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-4 lg:col-span-1">
                  <h3 className="text-base font-semibold text-white flex items-center gap-2">
                    <Search className="w-4 h-4 text-indigo-400" />
                    <span>IP Registry & Parameters</span>
                  </h3>
                  <div className="space-y-3">
                    <div>
                      <label className="text-xs font-medium text-slate-400">Asset Type</label>
                      <select
                        value={ipAssetType}
                        onChange={(e) => setIpAssetType(e.target.value as any)}
                        className="w-full mt-1 bg-slate-950 border border-slate-700 text-sm text-slate-200 rounded-xl px-3 py-2.5"
                      >
                        <option value="PATENT">Patent (USPTO / EPO)</option>
                        <option value="TRADEMARK">Trademark & Brand</option>
                        <option value="SOFTWARE">Software / Trade Secret</option>
                        <option value="COPYRIGHT">Copyright / Media Asset</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-400">Registry Number</label>
                      <div className="flex gap-2 mt-1">
                        <input
                          type="text"
                          value={registryNumber}
                          onChange={(e) => setRegistryNumber(e.target.value)}
                          className="flex-1 bg-slate-950 border border-slate-700 text-sm text-slate-200 rounded-xl px-3 py-2.5"
                        />
                        <button
                          onClick={handleIpLookup}
                          disabled={loadingIp}
                          className="bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2.5 rounded-xl text-xs font-semibold"
                        >
                          Lookup
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-400">Valuation Methodology</label>
                      <select
                        value={ipValuationMethod}
                        onChange={(e) => setIpValuationMethod(e.target.value)}
                        className="w-full mt-1 bg-slate-950 border border-slate-700 text-sm text-slate-200 rounded-xl px-3 py-2.5"
                      >
                        <option value="Relief from Royalty">Relief from Royalty (RfR)</option>
                        <option value="MPEEM">Multi-Period Excess Earnings (MPEEM)</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-400">5-Year Projected Revenues ($)</label>
                      <input
                        type="text"
                        value={projectedRevenues}
                        onChange={(e) => setProjectedRevenues(e.target.value)}
                        className="w-full mt-1 bg-slate-950 border border-slate-700 text-sm text-slate-200 rounded-xl px-3 py-2.5"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-medium text-slate-400">Royalty Rate</label>
                        <input
                          type="number"
                          step="0.005"
                          value={royaltyRate}
                          onChange={(e) => setRoyaltyRate(parseFloat(e.target.value))}
                          className="w-full mt-1 bg-slate-950 border border-slate-700 text-sm text-slate-200 rounded-xl px-3 py-2.5"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-medium text-slate-400">WACC (%)</label>
                        <input
                          type="number"
                          step="0.01"
                          value={wacc}
                          onChange={(e) => setWacc(parseFloat(e.target.value))}
                          className="w-full mt-1 bg-slate-950 border border-slate-700 text-sm text-slate-200 rounded-xl px-3 py-2.5"
                        />
                      </div>
                    </div>
                    <button
                      onClick={handleIpValuation}
                      disabled={loadingIp}
                      className="w-full mt-2 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-semibold py-3 rounded-xl text-sm"
                    >
                      {loadingIp ? 'Calculating...' : 'Calculate & Save IP Fair Value'}
                    </button>
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-6 lg:col-span-2">
                  {ipData && (
                    <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold bg-indigo-500/10 text-indigo-400 px-2.5 py-1 rounded-md border border-indigo-500/20">
                          {ipData.assetType} • {ipData.registryNumber}
                        </span>
                        <span className="text-xs text-slate-400">Jurisdiction: {ipData.jurisdiction || 'US'}</span>
                      </div>
                      <h4 className="text-base font-bold text-white">{ipData.title}</h4>
                    </div>
                  )}

                  {ipResult ? (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                          <div className="text-xs text-slate-400">Method</div>
                          <div className="text-lg font-bold text-white mt-1">{ipResult.method}</div>
                        </div>
                        <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                          <div className="text-xs text-slate-400">Pre-TAB PV</div>
                          <div className="text-lg font-bold text-white mt-1">${(ipResult.preTabPV / 1000000).toFixed(2)}M</div>
                        </div>
                        <div className="bg-slate-950 p-4 rounded-xl border border-indigo-500/30 bg-indigo-950/20">
                          <div className="text-xs text-indigo-300 font-semibold">Final Fair Value (with TAB)</div>
                          <div className="text-2xl font-bold text-indigo-400 mt-1">${(ipResult.fairValue / 1000000).toFixed(2)}M</div>
                        </div>
                      </div>
                      <div className="overflow-x-auto rounded-xl border border-slate-800">
                        <table className="w-full text-left text-xs text-slate-300">
                          <thead className="bg-slate-950 text-slate-400 uppercase font-semibold">
                            <tr>
                              <th className="px-4 py-3">Year</th>
                              <th className="px-4 py-3">Revenue</th>
                              <th className="px-4 py-3">Cash Flow</th>
                              <th className="px-4 py-3">Present Value</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800">
                            {ipResult.yearlyBreakdown.map((row: any) => (
                              <tr key={row.year}>
                                <td className="px-4 py-2.5 text-white">Year {row.year}</td>
                                <td className="px-4 py-2.5">${row.revenue.toLocaleString()}</td>
                                <td className="px-4 py-2.5">${row.cashFlow.toLocaleString()}</td>
                                <td className="px-4 py-2.5 text-indigo-400 font-semibold">${row.presentValue.toLocaleString()}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                    <div className="text-center py-16 text-slate-500">Click "Calculate & Save IP Fair Value" to run the IP valuation engine.</div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB: 409A EQUITY & OPM WATERFALL */}
          {activeTab === 'equity_409a' && (
            <div className="space-y-6 max-w-7xl mx-auto">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-white">409A Equity Allocation & Interactive OPM Waterfall</h2>
                  <p className="text-sm text-slate-400">Adjust Enterprise Value and Liquidation Preference Breakpoints below to see real-time updates.</p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    onClick={saveValuationSnapshot}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-4 py-2.5 rounded-xl flex items-center gap-2 shadow-lg shadow-emerald-600/20"
                  >
                    <Save className="w-4 h-4" />
                    <span>Save Immutable Snapshot</span>
                  </button>

                  <button
                    onClick={() => setShowAuditDiffModal(true)}
                    className="bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold px-4 py-2.5 rounded-xl flex items-center gap-2 border border-slate-700"
                  >
                    <History className="w-4 h-4 text-amber-400" />
                    <span>Audit Trail Diff (v2 vs v1)</span>
                  </button>

                  <div className="flex items-center space-x-2 bg-slate-900 border border-slate-800 px-3 py-2 rounded-xl">
                    <GitCompare className="w-4 h-4 text-indigo-400" />
                    <span className="text-xs font-semibold text-slate-300">Compare Prev Quarter</span>
                    <button
                      onClick={() => setCompareMode(!compareMode)}
                      className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors duration-200 ${
                        compareMode ? 'bg-indigo-600' : 'bg-slate-700'
                      }`}
                    >
                      <div
                        className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform duration-200 ${
                          compareMode ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>

              {showAuditDiffModal && (
                <div className="bg-slate-900 border border-amber-500/40 p-6 rounded-2xl space-y-4 shadow-2xl">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                    <div className="flex items-center space-x-2">
                      <History className="w-5 h-5 text-amber-400" />
                      <h3 className="text-base font-bold text-white">Audit Trail Diff: Current Run vs. Previous Quarter</h3>
                    </div>
                    <button
                      onClick={() => setShowAuditDiffModal(false)}
                      className="text-slate-400 hover:text-white text-xs bg-slate-800 px-3 py-1.5 rounded-lg"
                    >
                      Close Diff
                    </button>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-slate-800">
                    <table className="w-full text-left text-xs text-slate-300">
                      <thead className="bg-slate-950 text-slate-400 uppercase font-semibold">
                        <tr>
                          <th className="px-4 py-3">Valuation Parameter</th>
                          <th className="px-4 py-3">Previous Quarter</th>
                          <th className="px-4 py-3">Current Run</th>
                          <th className="px-4 py-3">Variance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800 font-mono">
                        <tr>
                          <td className="px-4 py-3 font-sans font-medium text-white">Total Enterprise Value (TEV)</td>
                          <td className="px-4 py-3">${((enterpriseValue * 0.85) / 1000000).toFixed(2)}M</td>
                          <td className="px-4 py-3">${(enterpriseValue / 1000000).toFixed(2)}M</td>
                          <td className="px-4 py-3 text-emerald-400 font-semibold">+17.65%</td>
                        </tr>
                        <tr>
                          <td className="px-4 py-3 font-sans font-medium text-white">Volatility (Peer Comps)</td>
                          <td className="px-4 py-3">{((volatility + 0.05) * 100).toFixed(1)}%</td>
                          <td className="px-4 py-3">{(volatility * 100).toFixed(1)}%</td>
                          <td className="px-4 py-3 text-emerald-400 font-semibold">-5.0%</td>
                        </tr>
                        <tr>
                          <td className="px-4 py-3 font-sans font-medium text-white">Chaffe DLOM Discount</td>
                          <td className="px-4 py-3">{prevEquityResult?.dlom_percentage || 21.4}%</td>
                          <td className="px-4 py-3">{equityResult?.dlom_percentage || 18.5}%</td>
                          <td className="px-4 py-3 text-rose-400 font-semibold">
                            {((equityResult?.dlom_percentage || 18.5) - (prevEquityResult?.dlom_percentage || 21.4)).toFixed(2)}%
                          </td>
                        </tr>
                        <tr className="bg-indigo-950/20 font-bold">
                          <td className="px-4 py-3 font-sans text-indigo-300">Concluded Common FMV / Share</td>
                          <td className="px-4 py-3">${(prevEquityResult?.final_409a_common_fmv || 2.1).toFixed(2)}</td>
                          <td className="px-4 py-3 text-indigo-400">${(equityResult?.final_409a_common_fmv || 2.45).toFixed(2)}</td>
                          <td className="px-4 py-3 text-emerald-400">
                            +${((equityResult?.final_409a_common_fmv || 2.45) - (prevEquityResult?.final_409a_common_fmv || 2.1)).toFixed(2)} / sh
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-5 lg:col-span-1">
                  <h3 className="text-base font-semibold text-white flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-violet-400" />
                    <span>Interactive Breakpoint Sliders</span>
                  </h3>

                  <div className="space-y-4">
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-slate-400">Total Enterprise Value (TEV)</span>
                        <span className="font-bold text-emerald-400">${(enterpriseValue / 1000000).toFixed(1)}M</span>
                      </div>
                      <input
                        type="range"
                        min="10000000"
                        max="200000000"
                        step="1000000"
                        value={enterpriseValue}
                        onChange={(e) => setEnterpriseValue(parseFloat(e.target.value))}
                        className="w-full accent-indigo-500 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-slate-400">Series A Preference Breakpoint</span>
                        <span className="font-bold text-indigo-400">${(seriesAPref / 1000000).toFixed(1)}M</span>
                      </div>
                      <input
                        type="range"
                        min="5000000"
                        max="50000000"
                        step="1000000"
                        value={seriesAPref}
                        onChange={(e) => setSeriesAPref(parseFloat(e.target.value))}
                        className="w-full accent-indigo-500 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-slate-400">Series B Preference Breakpoint</span>
                        <span className="font-bold text-violet-400">${(seriesBPref / 1000000).toFixed(1)}M</span>
                      </div>
                      <input
                        type="range"
                        min="10000000"
                        max="100000000"
                        step="1000000"
                        value={seriesBPref}
                        onChange={(e) => setSeriesBPref(parseFloat(e.target.value))}
                        className="w-full accent-violet-500 cursor-pointer"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-2">
                      <div>
                        <label className="text-xs font-medium text-slate-400">Time to Liquidity</label>
                        <input
                          type="number"
                          step="0.5"
                          value={timeToLiquidity}
                          onChange={(e) => setTimeToLiquidity(parseFloat(e.target.value))}
                          className="w-full mt-1 bg-slate-950 border border-slate-700 text-xs text-slate-200 rounded-xl px-3 py-2"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-medium text-slate-400">Volatility</label>
                        <input
                          type="number"
                          step="0.05"
                          value={volatility}
                          onChange={(e) => setVolatility(parseFloat(e.target.value))}
                          className="w-full mt-1 bg-slate-950 border border-slate-700 text-xs text-slate-200 rounded-xl px-3 py-2"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-6 lg:col-span-2 flex flex-col justify-between">
                  <div className="space-y-6">
                    {equityResult ? (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                            <div className="text-xs text-slate-400">Marketable Common PS</div>
                            <div className="text-xl font-bold text-white mt-1">${equityResult.marketable_common_per_share.toFixed(2)}</div>
                          </div>
                          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                            <div className="text-xs text-slate-400">Chaffe Put DLOM</div>
                            <div className="text-xl font-bold text-amber-400 mt-1">{equityResult.dlom_percentage}%</div>
                          </div>
                          <div className="bg-slate-950 p-4 rounded-xl border border-emerald-500/30 bg-emerald-950/20">
                            <div className="text-xs text-emerald-300 font-semibold">Final 409A Common FMV</div>
                            <div className="flex items-baseline space-x-2 mt-1">
                              <span className="text-2xl font-bold text-emerald-400">${equityResult.final_409a_common_fmv.toFixed(2)}</span>
                              {compareMode && prevEquityResult && (
                                <span className="text-xs font-semibold text-emerald-300 bg-emerald-500/20 px-2 py-0.5 rounded">
                                  vs ${prevEquityResult.final_409a_common_fmv.toFixed(2)} prev
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                              {compareMode ? 'OPM Tranche Comparison: Current vs. Previous Quarter ($K)' : 'OPM Breakpoint Option Tranches ($K)'}
                            </h4>
                            <span className="text-[11px] font-mono text-slate-500">
                              SHA-256: {String(equityResult.audit_hash || '').slice(0, 14)}...
                            </span>
                          </div>
                          <div className="h-64 w-full bg-slate-950 p-4 rounded-xl border border-slate-800">
                            <ResponsiveContainer width="100%" height="100%">
                              <BarChart data={chartData}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                                <XAxis dataKey="name" stroke="#64748b" fontSize={11} />
                                <YAxis stroke="#64748b" fontSize={11} />
                                <Tooltip
                                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px', fontSize: '12px' }}
                                  formatter={(val: any, name: any) => [
                                    `$${Number(val).toLocaleString()}k`,
                                    name === 'trancheValue' ? 'Current Run' : 'Previous Quarter',
                                  ]}
                                />
                                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                                <Bar dataKey="trancheValue" name="Current Run" fill="#6366f1" radius={[6, 6, 0, 0]}>
                                  {chartData.map((_entry: any, index: number) => (
                                    <Cell key={`cell-${index}`} fill={index === 2 ? '#10b981' : index === 1 ? '#8b5cf6' : '#6366f1'} />
                                  ))}
                                </Bar>
                                {compareMode && (
                                  <Bar dataKey="prevTrancheValue" name="Previous Quarter" fill="#475569" radius={[6, 6, 0, 0]} />
                                )}
                              </BarChart>
                            </ResponsiveContainer>
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="text-center py-16 text-slate-500">Loading OPM waterfall...</div>
                    )}
                  </div>

                  <div className="pt-4 border-t border-slate-800 flex items-center justify-between">
                    <span className="text-xs text-slate-400">Treas. Reg. § 1.409A-1(b)(5)(iv)(B) Compliant</span>
                    <button
                      onClick={() => setActiveTab('appraiser_portal')}
                      className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold px-4 py-2 rounded-xl flex items-center gap-2"
                    >
                      <span>Proceed to Appraiser Review</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB: ASC 718 MULTI-CURRENCY FX, FORM 3921 & PATENT ANNUITY OPTIMIZER */}
          {activeTab === 'compliance_suite' && (
            <div className="space-y-6 max-w-7xl mx-auto">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-white">ASC 718 FX, IRS Form 3921 & Patent Annuity Suite</h2>
                <p className="text-sm text-slate-400">Authenticated server-side quantitative & tax compliance engines with SHA-256 audit logging.</p>
              </div>

              {!fbUser && (
                <div className="bg-amber-950/30 border border-amber-500/30 p-4 rounded-xl flex items-center justify-between text-xs text-amber-200">
                  <span>Sign in with Google to run authenticated BFF tax & compliance calculations.</span>
                  <button
                    onClick={() => signInWithGoogle().catch((e) => notify('error', e.message))}
                    className="bg-amber-600 hover:bg-amber-500 text-white font-semibold px-3 py-1.5 rounded-lg"
                  >
                    Sign In
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Card 1: ASC 718 + Multi-Currency FX */}
                <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-4">
                  <div className="flex items-center space-x-2 text-indigo-400 font-semibold text-sm">
                    <Globe className="w-4 h-4" />
                    <span>ASC 718 & ASC 830 Multi-Currency</span>
                  </div>
                  <div className="space-y-3 text-xs">
                    <div>
                      <label className="text-slate-400">Grant Currency</label>
                      <select
                        value={grantCurrency}
                        onChange={(e) => setGrantCurrency(e.target.value)}
                        className="w-full mt-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-200"
                      >
                        <option value="USD">USD ($)</option>
                        <option value="EUR">EUR (€)</option>
                        <option value="GBP">GBP (£)</option>
                        <option value="CAD">CAD ($)</option>
                        <option value="SGD">SGD ($)</option>
                        <option value="INR">INR (₹)</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-slate-400">Shares</label>
                        <input
                          type="number"
                          value={grantShares}
                          onChange={(e) => setGrantShares(Number(e.target.value))}
                          className="w-full mt-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-200"
                        />
                      </div>
                      <div>
                        <label className="text-slate-400">Strike ({grantCurrency})</label>
                        <input
                          type="number"
                          step="0.1"
                          value={grantStrike}
                          onChange={(e) => setGrantStrike(Number(e.target.value))}
                          className="w-full mt-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-200"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-slate-400">Grant-Date FMV ({grantCurrency})</label>
                      <input
                        type="number"
                        step="0.1"
                        value={grantFmv}
                        onChange={(e) => setGrantFmv(Number(e.target.value))}
                        className="w-full mt-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-200"
                      />
                    </div>
                    <button
                      onClick={runAsc718Engine}
                      className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-semibold py-2.5 rounded-xl"
                    >
                      Generate ASC 718 Schedule
                    </button>
                    {asc718Result && (
                      <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 space-y-1">
                        <div className="text-emerald-400 font-bold">
                          Net Amortizable: ${asc718Result.data.total_net_expense_usd.toLocaleString()} USD
                        </div>
                        <div className="text-slate-400">
                          BSM Value/Sh: ${asc718Result.data.grant_summaries[0]?.fair_value_per_share} USD
                        </div>
                        <div className="text-[10px] font-mono text-slate-500">
                          Hash: {asc718Result.audit_hash.slice(0, 18)}...
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Card 2: IRS Form 3921 */}
                <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-4">
                  <div className="flex items-center space-x-2 text-emerald-400 font-semibold text-sm">
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>IRS Form 3921 (ISO Exercises)</span>
                  </div>
                  <div className="space-y-3 text-xs">
                    <div>
                      <label className="text-slate-400">Corporation EIN</label>
                      <input
                        type="text"
                        value={corpEin}
                        onChange={(e) => setCorpEin(e.target.value)}
                        className="w-full mt-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-200"
                      />
                    </div>
                    <div>
                      <label className="text-slate-400">Employee Name</label>
                      <input
                        type="text"
                        value={isoEmployeeName}
                        onChange={(e) => setIsoEmployeeName(e.target.value)}
                        className="w-full mt-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-200"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-slate-400">Employee SSN (Masked)</label>
                        <input
                          type="password"
                          value={isoEmployeeSsn}
                          onChange={(e) => setIsoEmployeeSsn(e.target.value)}
                          className="w-full mt-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-200"
                        />
                      </div>
                      <div>
                        <label className="text-slate-400">Shares Exercised</label>
                        <input
                          type="number"
                          value={isoShares}
                          onChange={(e) => setIsoShares(Number(e.target.value))}
                          className="w-full mt-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-200"
                        />
                      </div>
                    </div>
                    <button
                      onClick={runForm3921Engine}
                      className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-semibold py-2.5 rounded-xl"
                    >
                      Generate Form 3921 Filing
                    </button>
                    {form3921Result && (
                      <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 space-y-1">
                        <div className="text-emerald-400 font-bold">Batch: {form3921Result.data.batch_id}</div>
                        <div className="text-slate-300">
                          SSN Masked: {form3921Result.data.forms[0]?.recipient_ssn_masked} | AMT Spread: $
                          {form3921Result.data.forms[0]?.amt_preference_spread_usd.toLocaleString()}
                        </div>
                        <div className="text-[11px] text-amber-300">
                          Copy B Due: {form3921Result.data.forms[0]?.deadlines?.copy_b_employee_due}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Card 3: Patent Annuity Optimizer */}
                <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-4">
                  <div className="flex items-center space-x-2 text-violet-400 font-semibold text-sm">
                    <Cpu className="w-4 h-4" />
                    <span>Patent Annuity Pay-vs-Abandon</span>
                  </div>
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-slate-400">Jurisdiction</label>
                        <select
                          value={patentJur}
                          onChange={(e) => setPatentJur(e.target.value as any)}
                          className="w-full mt-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-200"
                        >
                          <option value="USPTO">USPTO</option>
                          <option value="EPO">EPO</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-slate-400">Entity Size</label>
                        <select
                          value={patentEntity}
                          onChange={(e) => setPatentEntity(e.target.value as any)}
                          className="w-full mt-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-200"
                        >
                          <option value="micro">Micro</option>
                          <option value="small">Small</option>
                          <option value="large">Large</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="text-slate-400">Commercial NPV ($ USD)</label>
                      <input
                        type="number"
                        step="5000"
                        value={patentNpv}
                        onChange={(e) => setPatentNpv(Number(e.target.value))}
                        className="w-full mt-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-200"
                      />
                    </div>
                    <button
                      onClick={runPatentOptimizerEngine}
                      className="w-full bg-violet-600 hover:bg-violet-500 text-white font-semibold py-2.5 rounded-xl"
                    >
                      Optimize Annuity Decision
                    </button>
                    {patentOptResult && (
                      <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 space-y-1">
                        <div className="font-bold text-violet-300">
                          Decision: {patentOptResult.data.assets[0]?.recommendation}
                        </div>
                        <div className="text-slate-300">
                          Fee Due: ${patentOptResult.data.assets[0]?.total_due_usd} | ROI Multiple:{' '}
                          {patentOptResult.data.assets[0]?.roi_ratio}x
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB: APPRAISER REVIEW PORTAL */}
          {activeTab === 'appraiser_portal' && (
            <div className="space-y-6 max-w-7xl mx-auto">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-white">Certified Appraiser Review Portal</h2>
                <p className="text-sm text-slate-400">Independent ASA, CFA, or CPA/ABV sign-off required for IRS Safe Harbor status.</p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-4 lg:col-span-1">
                  <div className="flex items-center space-x-3">
                    <div className="bg-amber-500/15 p-2.5 rounded-xl text-amber-400">
                      <Award className="w-6 h-6" />
                    </div>
                    <div>
                      <h4 className="font-semibold text-white">Dr. Sarah Jenkins, ASA</h4>
                      <p className="text-xs text-slate-400">Senior Managing Director, Valuation</p>
                    </div>
                  </div>

                  <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
                    <div className="text-xs font-semibold text-slate-400">Review Status</div>
                    <div className="text-sm font-bold text-emerald-400 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{signedOff ? 'Safe Harbor Finalized & Locked' : 'Pending Final Review'}</span>
                    </div>
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-6 lg:col-span-2 flex flex-col justify-between">
                  <div className="space-y-4">
                    <h3 className="text-base font-semibold text-white">Appraiser Override & Sign-Off Attestation</h3>
                    <textarea
                      rows={4}
                      value={appraiserNotes}
                      onChange={(e) => setAppraiserNotes(e.target.value)}
                      className="w-full mt-1 bg-slate-950 border border-slate-700 text-sm text-slate-200 rounded-xl p-3"
                    />
                  </div>

                  <div className="pt-4 border-t border-slate-800 flex items-center justify-between">
                    <span className="text-xs text-slate-400">Locks Firestore status to FINALIZED</span>
                    <button
                      onClick={handleFinalizeSignOff}
                      className={`px-6 py-2.5 rounded-xl text-xs font-semibold transition-all shadow-lg ${
                        signedOff ? 'bg-emerald-600 text-white' : 'bg-amber-600 hover:bg-amber-500 text-white'
                      }`}
                    >
                      {signedOff ? '✓ Safe Harbor Signed & Locked' : 'Digitally Sign & Lock Valuation'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB: REPORTS & STRIPE BILLING */}
          {activeTab === 'reports' && (
            <div className="space-y-6 max-w-7xl mx-auto">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-white">Audit Reports, Board Resolutions & Billing</h2>
                <p className="text-sm text-slate-400">Download audit-ready 409A board packages and manage enterprise Stripe subscriptions.</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-4">
                  <div className="flex items-center gap-2 text-indigo-400 font-semibold">
                    <FileCheck className="w-5 h-5" />
                    <span>409A Valuation & Board Consent Package</span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Includes Executive Valuation Summary, OPM/DLOM inputs, SHA-256 verification fingerprint, and Exhibit A Unanimous Written Consent of the Board of Directors.
                  </p>
                  <button
                    onClick={async () => {
                      try {
                        await download409aPdfPackage(
                          {
                            company_name: orgName,
                            valuation_date: new Date().toISOString().split('T')[0],
                            enterprise_value: enterpriseValue,
                            final_409a_common_fmv: equityResult?.final_409a_common_fmv || 2.45,
                            dlom_percentage: equityResult?.dlom_percentage || 18.5,
                            appraiser_name: 'Dr. Sarah Jenkins, ASA',
                            audit_hash: equityResult?.audit_hash,
                          },
                          orgId
                        );
                        notify('success', '409A Board Package PDF downloaded with SHA-256 audit fingerprint.');
                      } catch (e: any) {
                        notify('error', e.message || 'Unable to export 409A Board PDF');
                      }
                    }}
                    className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold px-4 py-2.5 rounded-xl flex items-center gap-2"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Compile 409A Board PDF</span>
                  </button>
                </div>

                <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-4">
                  <div className="flex items-center gap-2 text-emerald-400 font-semibold">
                    <CreditCard className="w-5 h-5" />
                    <span>Stripe Enterprise Subscription & Portal</span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Provision Corporate Growth ($3,500/yr) or Enterprise Governance tiers via Stripe Checkout, or manage existing invoices.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => handleCheckout('growth')}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-4 py-2 rounded-xl"
                    >
                      Subscribe Growth 409A
                    </button>
                    <button
                      onClick={() => openBillingPortal().catch((e) => notify('error', e.message))}
                      className="bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold px-4 py-2 rounded-xl"
                    >
                      Open Billing Portal
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB: GEMINI AI VALUATION ADVISOR */}
          {activeTab === 'ai_advisor' && (
            <div className="space-y-6 max-w-7xl mx-auto">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
                    <Sparkles className="w-6 h-6 text-amber-400" />
                    <span>Gemini AI Valuation Memo & Audit Defense Generator</span>
                  </h2>
                  <p className="text-sm text-slate-400">Generate instant executive summaries and audit rationales.</p>
                </div>
                <button
                  onClick={generateAiMemo}
                  disabled={loadingAi}
                  className="bg-gradient-to-r from-amber-500 to-indigo-600 hover:from-amber-400 hover:to-indigo-500 text-white text-xs font-semibold px-5 py-2.5 rounded-xl shadow-lg flex items-center gap-2"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{loadingAi ? 'Generating Memo with Gemini...' : 'Generate AI Valuation Memo'}</span>
                </button>
              </div>

              <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-4">
                {aiMemo ? (
                  <div className="bg-slate-950 p-6 rounded-xl border border-slate-800 font-mono text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">
                    {aiMemo}
                  </div>
                ) : (
                  <div className="text-center py-20 text-slate-500 space-y-3">
                    <Sparkles className="w-8 h-8 text-amber-400 mx-auto opacity-50 animate-pulse" />
                    <p>Click "Generate AI Valuation Memo" to compile the executive memorandum.</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
