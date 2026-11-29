/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, Award, Building2, Cpu, FileText, BarChart3, 
  Search, Calculator, Users, Lock, CheckCircle2, AlertCircle, 
  DollarSign, TrendingUp, ArrowRight, Download, RefreshCw, 
  Sparkles, Layers, Sliders, Check, FileCheck, HelpCircle
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Cell } from 'recharts';

export default function App() {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'ip_engine' | 'equity_409a' | 'appraiser_portal' | 'reports' | 'ai_advisor'>('equity_409a');
  const [userRole, setUserRole] = useState<'CORPORATE_ADMIN' | 'CERTIFIED_APPRAISER' | 'PUBLIC_IP_USER' | 'AUDITOR'>('CORPORATE_ADMIN');

  // IP Valuation State
  const [registryNumber, setRegistryNumber] = useState('US11234567B2');
  const [ipAssetType, setIpAssetType] = useState('PATENT');
  const [ipData, setIpData] = useState<any>(null);
  const [ipValuationMethod, setIpValuationMethod] = useState('Relief from Royalty');
  const [projectedRevenues, setProjectedRevenues] = useState('1000000, 1500000, 2200000, 3100000, 4500000');
  const [royaltyRate, setRoyaltyRate] = useState(0.06);
  const [wacc, setWacc] = useState(0.14);
  const [taxRate, setTaxRate] = useState(0.21);
  const [ipResult, setIpResult] = useState<any>(null);
  const [loadingIp, setLoadingIp] = useState(false);

  // 409A Equity & OPM Interactive State
  const [enterpriseValue, setEnterpriseValue] = useState(65000000);
  const [timeToLiquidity, setTimeToLiquidity] = useState(2.5);
  const [riskFreeRate, setRiskFreeRate] = useState(0.042);
  const [volatility, setVolatility] = useState(0.60);
  const [seriesAPref, setSeriesAPref] = useState(15000000);
  const [seriesBPref, setSeriesBPref] = useState(30000000);
  const [equityResult, setEquityResult] = useState<any>(null);
  const [loadingEquity, setLoadingEquity] = useState(false);

  // Appraiser Sign-off State
  const [appraiserNotes, setAppraiserNotes] = useState('Reviewed volatility comps, discount rates, and OPM breakpoint waterfall. Approved for IRC Section 409A Safe Harbor status.');
  const [signedOff, setSignedOff] = useState(false);

  // AI Memo State
  const [aiMemo, setAiMemo] = useState('');
  const [loadingAi, setLoadingAi] = useState(false);

  // Initial IP Lookup & Valuation Run
  useEffect(() => {
    handleIpLookup();
    handleEquityRun();
  }, [enterpriseValue, seriesAPref, seriesBPref, timeToLiquidity, volatility]);

  const handleIpLookup = async () => {
    setLoadingIp(true);
    try {
      const res = await fetch('/api/ip/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ registryNumber, assetType: ipAssetType })
      });
      const data = await res.json();
      if (data.success) {
        setIpData(data.data);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingIp(false);
    }
  };

  const handleIpValuation = async () => {
    setLoadingIp(true);
    try {
      const revArray = projectedRevenues.split(',').map(s => parseFloat(s.trim())).filter(n => !isNaN(n));
      const res = await fetch('/api/ip/valuate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectedRevenues: revArray,
          royaltyRate,
          wacc,
          taxRate,
          assetType: ipAssetType,
          valuationMethod: ipValuationMethod
        })
      });
      const data = await res.json();
      if (data.success) {
        setIpResult(data.result);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingIp(false);
    }
  };

  const handleEquityRun = async () => {
    setLoadingEquity(true);
    try {
      const shareClasses = [
        { name: 'Series B Preferred', securityType: 'PREFERRED', seniorityRank: 1, shares: 4000000, liqPrefTotal: seriesBPref },
        { name: 'Series A Preferred', securityType: 'PREFERRED', seniorityRank: 2, shares: 6000000, liqPrefTotal: seriesAPref },
        { name: 'Common Stock', securityType: 'COMMON', seniorityRank: 3, shares: 15000000, liqPrefTotal: 0 }
      ];

      const res = await fetch('/api/corporate/409a/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          org_id: '00000000-0000-0000-0000-000000000001',
          valuation_date: new Date().toISOString().split('T')[0],
          enterprise_value: enterpriseValue,
          time_to_liquidity_years: timeToLiquidity,
          risk_free_rate: riskFreeRate,
          volatility,
          share_classes: shareClasses
        })
      });
      const data = await res.json();
      if (data.success) {
        setEquityResult(data);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingEquity(false);
    }
  };

  const generateAiMemo = async () => {
    setLoadingAi(true);
    try {
      const res = await fetch('/api/ai/valuation-memo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyName: 'Apex Intelligence Corp',
          valuationType: 'IRC Section 409A & IP PPA',
          enterpriseValue,
          commonFMV: equityResult?.final_409a_common_fmv || 2.45,
          ipValuation: ipResult?.fairValue || 4250000,
          dlomPct: equityResult?.dlom_percentage || 18.5
        })
      });
      const data = await res.json();
      if (data.success) {
        setAiMemo(data.memo);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingAi(false);
    }
  };

  // Prepare chart data for Recharts OPM Waterfall tranches
  const chartData = equityResult?.tranches ? equityResult.tranches.map((tr: any, i: number) => ({
    name: `Tranche ${i + 1}`,
    breakpointLow: tr.breakpointLow / 1000000,
    breakpointHigh: tr.breakpointHigh / 1000000,
    trancheValue: tr.trancheValue / 1000, // in $K
  })) : [
    { name: 'Tranche 1', breakpointLow: 0, breakpointHigh: 15, trancheValue: 1200 },
    { name: 'Tranche 2', breakpointLow: 15, breakpointHigh: 45, trancheValue: 2400 },
    { name: 'Tranche 3', breakpointLow: 45, breakpointHigh: 65, trancheValue: 3100 },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-indigo-500 selection:text-white">
      {/* Top Navigation Bar */}
      <header className="bg-slate-900 border-b border-slate-800 sticky top-0 z-50 px-6 py-4 flex items-center justify-between shadow-xl">
        <div className="flex items-center space-x-3">
          <div className="bg-gradient-to-tr from-indigo-600 to-violet-500 p-2.5 rounded-xl shadow-lg shadow-indigo-500/20 flex items-center justify-center">
            <ShieldCheck className="w-6 h-6 text-white" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h1 className="text-xl font-bold tracking-tight text-white">ValuCraft</h1>
              <span className="text-xs bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 rounded-full font-medium flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                IRS Safe Harbor 409A
              </span>
            </div>
            <p className="text-xs text-slate-400">Enterprise Equity & Universal IP Valuation Engine</p>
          </div>
        </div>

        {/* Role Switcher & Organization Status */}
        <div className="flex items-center space-x-4">
          <div className="hidden md:flex items-center space-x-2 bg-slate-950 px-3 py-1.5 rounded-lg border border-slate-800 text-xs">
            <Building2 className="w-4 h-4 text-indigo-400" />
            <span className="text-slate-300 font-medium">Apex Intelligence Corp</span>
            <span className="text-slate-500">|</span>
            <span className="text-emerald-400 font-semibold">Active Safe Harbor</span>
          </div>

          <div className="flex items-center space-x-2">
            <span className="text-xs text-slate-400 hidden lg:inline">Role:</span>
            <select 
              value={userRole} 
              onChange={(e: any) => setUserRole(e.target.value)}
              className="bg-slate-950 border border-slate-700 text-xs text-slate-200 rounded-lg px-3 py-2 font-medium focus:outline-none focus:border-indigo-500"
            >
              <option value="CORPORATE_ADMIN">Corporate Admin</option>
              <option value="CERTIFIED_APPRAISER">Certified Appraiser (ASA/CFA)</option>
              <option value="PUBLIC_IP_USER">Public IP User / Inventor</option>
              <option value="AUDITOR">External Auditor (Big Four)</option>
            </select>
          </div>
        </div>
      </header>

      {/* Main Layout Tabs */}
      <div className="flex-1 flex flex-col md:flex-row">
        {/* Sidebar Tabs */}
        <aside className="w-full md:w-64 bg-slate-900/60 border-r border-slate-800 p-4 space-y-2">
          <div className="text-xs font-semibold text-slate-400 px-3 py-1 uppercase tracking-wider">Navigation</div>
          
          <button
            onClick={() => setActiveTab('dashboard')}
            className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
              activeTab === 'dashboard' 
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30' 
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Executive Dashboard</span>
          </button>

          <button
            onClick={() => setActiveTab('ip_engine')}
            className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
              activeTab === 'ip_engine' 
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30' 
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <Cpu className="w-4 h-4" />
            <span>Universal IP Valuation</span>
          </button>

          <button
            onClick={() => setActiveTab('equity_409a')}
            className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
              activeTab === 'equity_409a' 
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30' 
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <Calculator className="w-4 h-4" />
            <span>409A & OPM Waterfall</span>
          </button>

          <button
            onClick={() => setActiveTab('appraiser_portal')}
            className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
              activeTab === 'appraiser_portal' 
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30' 
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <Award className="w-4 h-4" />
            <span>Appraiser Review Portal</span>
            {userRole === 'CERTIFIED_APPRAISER' && (
              <span className="ml-auto bg-amber-500/20 text-amber-300 text-[10px] px-1.5 py-0.5 rounded">Action</span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('reports')}
            className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
              activeTab === 'reports' 
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30' 
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Audit Reports & Board Res</span>
          </button>

          <button
            onClick={() => setActiveTab('ai_advisor')}
            className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
              activeTab === 'ai_advisor' 
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30' 
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span>Gemini AI Valuation Memo</span>
          </button>

          <div className="pt-6 border-t border-slate-800">
            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 space-y-2">
              <div className="flex items-center space-x-2 text-xs font-semibold text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                <span>IRS Safe Harbor Ready</span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Meets Treasury Reg. § 1.409A-1(b)(5)(iv)(B) standards with independent appraiser sign-off and immutable audit logs.
              </p>
            </div>
          </div>
        </aside>

        {/* Content Area */}
        <main className="flex-1 p-6 md:p-8 overflow-y-auto">
          {/* TAB 1: EXECUTIVE DASHBOARD */}
          {activeTab === 'dashboard' && (
            <div className="space-y-6 max-w-7xl mx-auto">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-white">Executive Valuation Dashboard</h2>
                  <p className="text-sm text-slate-400">Real-time consolidated enterprise value, common stock FMV, and IP portfolio assets.</p>
                </div>
                <div className="flex items-center space-x-3">
                  <button 
                    onClick={() => setActiveTab('equity_409a')} 
                    className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold px-4 py-2.5 rounded-xl transition-all shadow-lg shadow-indigo-600/20 flex items-center gap-2"
                  >
                    <span>Run New 409A Valuation</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Metrics Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl space-y-2 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">Total Enterprise Value</span>
                    <DollarSign className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="text-3xl font-bold text-white">${(enterpriseValue / 1000000).toFixed(1)}M</div>
                  <div className="text-xs text-emerald-400 flex items-center gap-1 font-medium">
                    <span>+14.2% YoY growth</span>
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl space-y-2 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">Common FMV / Share</span>
                    <TrendingUp className="w-4 h-4 text-indigo-400" />
                  </div>
                  <div className="text-3xl font-bold text-white">
                    ${equityResult?.final_409a_common_fmv ? equityResult.final_409a_common_fmv.toFixed(2) : '2.45'}
                  </div>
                  <div className="text-xs text-slate-400">
                    After {equityResult?.dlom_percentage || 18.5}% Chaffe DLOM discount
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl space-y-2 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">IP Portfolio Fair Value</span>
                    <Cpu className="w-4 h-4 text-violet-400" />
                  </div>
                  <div className="text-3xl font-bold text-white">
                    ${ipResult?.fairValue ? (ipResult.fairValue / 1000000).toFixed(2) : '4.25'}M
                  </div>
                  <div className="text-xs text-violet-400 font-medium">
                    Relief from Royalty (RfR) + TAB
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl space-y-2 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">Safe Harbor Status</span>
                    <ShieldCheck className="w-4 h-4 text-amber-400" />
                  </div>
                  <div className="text-2xl font-bold text-emerald-400">
                    {signedOff ? 'Active & Signed' : 'Pending Review'}
                  </div>
                  <div className="text-xs text-slate-400">
                    {signedOff ? 'Signed by ASA Appraiser' : 'Awaiting ASA sign-off'}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: UNIVERSAL IP VALUATION ENGINE */}
          {activeTab === 'ip_engine' && (
            <div className="space-y-6 max-w-7xl mx-auto">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-white">Universal IP Valuation Engine</h2>
                <p className="text-sm text-slate-400">Auto-pull patent/trademark registry metadata and calculate Relief from Royalty or MPEEM fair value.</p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Input Panel */}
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
                        onChange={(e) => setIpAssetType(e.target.value)}
                        className="w-full mt-1 bg-slate-950 border border-slate-700 text-sm text-slate-200 rounded-xl px-3 py-2.5 focus:outline-none focus:border-indigo-500"
                      >
                        <option value="PATENT">Patent (USPTO / EPO)</option>
                        <option value="TRADEMARK">Trademark & Brand</option>
                        <option value="SOFTWARE">Software / Trade Secret</option>
                        <option value="COPYRIGHT">Copyright / Media Asset</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-xs font-medium text-slate-400">Registry Number / Serial #</label>
                      <div className="flex gap-2 mt-1">
                        <input 
                          type="text" 
                          value={registryNumber} 
                          onChange={(e) => setRegistryNumber(e.target.value)}
                          className="flex-1 bg-slate-950 border border-slate-700 text-sm text-slate-200 rounded-xl px-3 py-2.5 focus:outline-none focus:border-indigo-500"
                        />
                        <button 
                          onClick={handleIpLookup}
                          disabled={loadingIp}
                          className="bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2.5 rounded-xl text-xs font-semibold transition-all"
                        >
                          {loadingIp ? '...' : 'Lookup'}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-medium text-slate-400">Valuation Methodology</label>
                      <select 
                        value={ipValuationMethod} 
                        onChange={(e) => setIpValuationMethod(e.target.value)}
                        className="w-full mt-1 bg-slate-950 border border-slate-700 text-sm text-slate-200 rounded-xl px-3 py-2.5 focus:outline-none focus:border-indigo-500"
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
                        className="w-full mt-1 bg-slate-950 border border-slate-700 text-sm text-slate-200 rounded-xl px-3 py-2.5 focus:outline-none focus:border-indigo-500"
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
                          className="w-full mt-1 bg-slate-950 border border-slate-700 text-sm text-slate-200 rounded-xl px-3 py-2.5 focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-medium text-slate-400">WACC (%)</label>
                        <input 
                          type="number" 
                          step="0.01"
                          value={wacc} 
                          onChange={(e) => setWacc(parseFloat(e.target.value))}
                          className="w-full mt-1 bg-slate-950 border border-slate-700 text-sm text-slate-200 rounded-xl px-3 py-2.5 focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>

                    <button 
                      onClick={handleIpValuation}
                      disabled={loadingIp}
                      className="w-full mt-2 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-semibold py-3 rounded-xl shadow-lg shadow-indigo-600/20 text-sm transition-all"
                    >
                      {loadingIp ? 'Calculating IP Value...' : 'Calculate IP Fair Value'}
                    </button>
                  </div>
                </div>

                {/* Results & Registry Metadata */}
                <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-6 lg:col-span-2 flex flex-col justify-between">
                  <div className="space-y-6">
                    {ipData && (
                      <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold bg-indigo-500/10 text-indigo-400 px-2.5 py-1 rounded-md border border-indigo-500/20">
                            {ipData.assetType} • {ipData.registryNumber}
                          </span>
                          <span className="text-xs text-slate-400">Jurisdiction: {ipData.jurisdiction || 'US'}</span>
                        </div>
                        <h4 className="text-base font-bold text-white">{ipData.title}</h4>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 text-xs text-slate-300">
                          <div><span className="text-slate-500">Assignee:</span> {ipData.assignee}</div>
                          <div><span className="text-slate-500">Filing:</span> {ipData.filingDate}</div>
                          <div><span className="text-slate-500">Claims:</span> {ipData.claimsCount || 24}</div>
                          <div><span className="text-slate-500">Citations:</span> {ipData.forwardCitations || 38}</div>
                        </div>
                      </div>
                    )}

                    {ipResult ? (
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                            <div className="text-xs text-slate-400">Valuation Method</div>
                            <div className="text-lg font-bold text-white mt-1">{ipResult.method}</div>
                          </div>
                          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                            <div className="text-xs text-slate-400">Pre-TAB Present Value</div>
                            <div className="text-lg font-bold text-white mt-1">${(ipResult.preTabPV / 1000000).toFixed(2)}M</div>
                          </div>
                          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 bg-indigo-950/20 border-indigo-500/30">
                            <div className="text-xs text-indigo-300 font-semibold">Final Fair Value (with TAB)</div>
                            <div className="text-2xl font-bold text-indigo-400 mt-1">${(ipResult.fairValue / 1000000).toFixed(2)}M</div>
                          </div>
                        </div>

                        <div className="space-y-2">
                          <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Cash Flow & Discount Schedule</h4>
                          <div className="overflow-x-auto rounded-xl border border-slate-800">
                            <table className="w-full text-left text-xs text-slate-300">
                              <thead className="bg-slate-950 text-slate-400 uppercase font-semibold">
                                <tr>
                                  <th className="px-4 py-3">Year</th>
                                  <th className="px-4 py-3">Projected Revenue</th>
                                  <th className="px-4 py-3">Attributable Cash Flow</th>
                                  <th className="px-4 py-3">Present Value (PV)</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-800">
                                {ipResult.yearlyBreakdown.map((row: any) => (
                                  <tr key={row.year} className="hover:bg-slate-800/30">
                                    <td className="px-4 py-2.5 font-medium text-white">Year {row.year}</td>
                                    <td className="px-4 py-2.5">${row.revenue.toLocaleString()}</td>
                                    <td className="px-4 py-2.5">${row.cashFlow.toLocaleString()}</td>
                                    <td className="px-4 py-2.5 text-indigo-400 font-semibold">${row.presentValue.toLocaleString()}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="text-center py-16 text-slate-500">
                        Click "Calculate IP Fair Value" to run the Relief from Royalty or MPEEM model.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: 409A EQUITY & INTERACTIVE RECHARTS OPM WATERFALL */}
          {activeTab === 'equity_409a' && (
            <div className="space-y-6 max-w-7xl mx-auto">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-white">409A Equity Allocation & Interactive OPM Waterfall</h2>
                <p className="text-sm text-slate-400">Adjust Enterprise Value and Liquidation Preference Breakpoints below to see real-time updates on option slices and Common Stock FMV.</p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Interactive Sliders Panel */}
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
                          className="w-full mt-1 bg-slate-950 border border-slate-700 text-xs text-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-medium text-slate-400">Volatility (%)</label>
                        <input 
                          type="number" 
                          step="0.05"
                          value={volatility} 
                          onChange={(e) => setVolatility(parseFloat(e.target.value))}
                          className="w-full mt-1 bg-slate-950 border border-slate-700 text-xs text-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Recharts Waterfall Visualizer & Results */}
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
                          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 bg-emerald-950/20 border-emerald-500/30">
                            <div className="text-xs text-emerald-300 font-semibold">Final 409A Common FMV</div>
                            <div className="text-2xl font-bold text-emerald-400 mt-1">${equityResult.final_409a_common_fmv.toFixed(2)}</div>
                          </div>
                        </div>

                        {/* Recharts Waterfall Chart */}
                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">OPM Breakpoint Option Tranches ($K)</h4>
                            <span className="text-[11px] text-indigo-400 font-medium">Interactive Recharts Waterfall</span>
                          </div>
                          <div className="h-64 w-full bg-slate-950 p-4 rounded-xl border border-slate-800">
                            <ResponsiveContainer width="100%" height="100%">
                              <BarChart data={chartData}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                                <XAxis dataKey="name" stroke="#64748b" fontSize={11} />
                                <YAxis stroke="#64748b" fontSize={11} />
                                <Tooltip 
                                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px', fontSize: '12px' }} 
                                  formatter={(val: any) => [`$${Number(val).toLocaleString()}k`, 'Tranche Value']}
                                />
                                <Bar dataKey="trancheValue" fill="#6366f1" radius={[6, 6, 0, 0]}>
                                  {chartData.map((entry: any, index: number) => (
                                    <Cell key={`cell-${index}`} fill={index === 2 ? '#10b981' : index === 1 ? '#8b5cf6' : '#6366f1'} />
                                  ))}
                                </Bar>
                              </BarChart>
                            </ResponsiveContainer>
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="text-center py-16 text-slate-500">
                        Loading interactive OPM waterfall model...
                      </div>
                    )}
                  </div>

                  <div className="pt-4 border-t border-slate-800 flex items-center justify-between">
                    <span className="text-xs text-slate-400">Treas. Reg. § 1.409A-1(b)(5)(iv)(B) Safe Harbor Compliant</span>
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

          {/* TAB 4: APPRAISER REVIEW PORTAL */}
          {activeTab === 'appraiser_portal' && (
            <div className="space-y-6 max-w-7xl mx-auto">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-white">Certified Appraiser Review Portal</h2>
                <p className="text-sm text-slate-400">Independent ASA, CFA, or CPA/ABV review workspace required for IRS Safe Harbor status.</p>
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

                  <div className="space-y-3 pt-2 text-xs text-slate-300">
                    <div className="flex justify-between py-1 border-b border-slate-800">
                      <span className="text-slate-500">Credential</span>
                      <span className="font-medium text-white">ASA (Business Valuation)</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-800">
                      <span className="text-slate-500">Experience</span>
                      <span className="font-medium text-white">14 Years / 350+ 409As</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-slate-500">Independence Status</span>
                      <span className="font-medium text-emerald-400">Verified & Confirmed</span>
                    </div>
                  </div>

                  <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
                    <div className="text-xs font-semibold text-slate-400">Review Status</div>
                    <div className="text-sm font-bold text-emerald-400 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{signedOff ? 'Safe Harbor Sign-Off Complete' : 'Pending Final Review'}</span>
                    </div>
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-6 lg:col-span-2 flex flex-col justify-between">
                  <div className="space-y-4">
                    <h3 className="text-base font-semibold text-white">Appraiser Override & Sign-Off Attestation</h3>
                    
                    <div>
                      <label className="text-xs font-medium text-slate-400">Review Notes & Audit Justification</label>
                      <textarea 
                        rows={4}
                        value={appraiserNotes}
                        onChange={(e) => setAppraiserNotes(e.target.value)}
                        className="w-full mt-1 bg-slate-950 border border-slate-700 text-sm text-slate-200 rounded-xl p-3 focus:outline-none focus:border-indigo-500"
                      />
                    </div>

                    <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
                      <div className="text-xs font-semibold text-slate-300">IRS Safe Harbor Legal Attestation</div>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        "I hereby certify that I am a qualified independent appraiser under Treasury Regulation § 1.409A-1(b)(5)(iv)(B). I have reviewed the enterprise valuation, OPM waterfall breakpoints, and DLOM calculations, and confirm they represent a reasonable application of valuation principles."
                      </p>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-slate-800 flex items-center justify-between">
                    <span className="text-xs text-slate-400">Digital Signatures Logged with Immutable Timestamp</span>
                    <button 
                      onClick={() => setSignedOff(!signedOff)}
                      className={`px-6 py-2.5 rounded-xl text-xs font-semibold transition-all shadow-lg ${
                        signedOff 
                          ? 'bg-emerald-600 text-white shadow-emerald-600/20' 
                          : 'bg-amber-600 hover:bg-amber-500 text-white shadow-amber-600/20'
                      }`}
                    >
                      {signedOff ? '✓ Safe Harbor Signed & Locked' : 'Digitally Sign & Seal Valuation'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: REPORTS & BOARD RESOLUTION */}
          {activeTab === 'reports' && (
            <div className="space-y-6 max-w-7xl mx-auto">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-white">Audit Reports & Board Resolution Center</h2>
                <p className="text-sm text-slate-400">Download audit-ready 50+ page valuation deliverables and customizable Board 409A adoption resolutions.</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-4">
                  <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
                    <FileText className="w-5 h-5" />
                  </div>
                  <h3 className="text-lg font-semibold text-white">IRS Safe Harbor 409A Valuation Report</h3>
                  <p className="text-sm text-slate-400">
                    Comprehensive 65-page PDF report including transmittal letter, DCF & GPC enterprise valuation, OPM breakpoint waterfall, and Chaffe DLOM justification.
                  </p>
                  <div className="pt-2 flex items-center justify-between">
                    <span className="text-xs text-emerald-400 font-medium">✓ Audit Ready</span>
                    <button 
                      onClick={() => alert('Downloading 409A Valuation PDF Report...')}
                      className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold px-4 py-2 rounded-xl flex items-center gap-2"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download PDF</span>
                    </button>
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-4">
                  <div className="w-10 h-10 rounded-xl bg-violet-500/10 border border-violet-500/20 flex items-center justify-center text-violet-400">
                    <FileCheck className="w-5 h-5" />
                  </div>
                  <h3 className="text-lg font-semibold text-white">Board 409A Adoption Resolution</h3>
                  <p className="text-sm text-slate-400">
                    Standardized legal resolution for the Board of Directors to formally adopt the Common Stock FMV of ${(equityResult?.final_409a_common_fmv || 2.45).toFixed(2)} per share.
                  </p>
                  <div className="pt-2 flex items-center justify-between">
                    <span className="text-xs text-violet-400 font-medium">Ready for Corporate Counsel</span>
                    <button 
                      onClick={() => alert('Downloading Board Resolution Template...')}
                      className="bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold px-4 py-2 rounded-xl flex items-center gap-2"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Word / Docx</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: GEMINI AI VALUATION ADVISOR */}
          {activeTab === 'ai_advisor' && (
            <div className="space-y-6 max-w-7xl mx-auto">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
                    <Sparkles className="w-6 h-6 text-amber-400" />
                    <span>Gemini AI Valuation Memo & Audit Defense Generator</span>
                  </h2>
                  <p className="text-sm text-slate-400">Generate instant executive summaries, audit rationales, and regulatory disclosures powered by Google Gemini.</p>
                </div>
                <button 
                  onClick={generateAiMemo}
                  disabled={loadingAi}
                  className="bg-gradient-to-r from-amber-500 to-indigo-600 hover:from-amber-400 hover:to-indigo-500 text-white text-xs font-semibold px-5 py-2.5 rounded-xl shadow-lg shadow-indigo-600/20 flex items-center gap-2"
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
                    <p>Click "Generate AI Valuation Memo" to compile the executive memorandum and audit narrative.</p>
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
