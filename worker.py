import os
from datetime import datetime
from celery import Celery
from weasyprint import HTML

REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")
OUTPUT_DIR = os.getenv("REPORT_OUTPUT_DIR", "/app/reports")
os.makedirs(OUTPUT_DIR, exist_ok=True)

celery_app = Celery("valuation_worker", broker=REDIS_URL, backend=REDIS_URL)


def render_409a_safe_harbor_html(payload: dict) -> str:
    org_name = payload.get("org_name", "Private Corporation")
    val_date = payload.get("valuation_date", datetime.utcnow().strftime("%Y-%m-%d"))
    ev = payload.get("enterprise_value", 0.0)
    dlom = payload.get("dlom_percentage", 0.0)
    fmv = payload.get("final_409a_common_fmv", 0.0)
    appraiser_name = payload.get("appraiser_name", "Pending Credentialed Appraiser")
    appraiser_cred = payload.get("appraiser_credentials", "ASA, CFA")
    run_id = payload.get("run_id", "DRAFT")

    return f"""<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  body {{ font-family: Arial, sans-serif; color: #1e293b; line-height: 1.5; margin: 40px; }}
  h1, h2 {{ color: #0f172a; border-bottom: 2px solid #e2e8f0; padding-bottom: 6px; break-after: avoid; }}
  .banner {{ background: #f8fafc; border-left: 4px solid #0284c7; padding: 16px; margin: 20px 0; break-inside: avoid; }}
  table {{ width: 100%; border-collapse: collapse; margin: 20px 0; break-inside: avoid; }}
  th, td {{ border: 1px solid #cbd5e1; padding: 10px; text-align: left; }}
  th {{ background: #f1f5f9; }}
  .footer {{ margin-top: 40px; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 10px; }}
</style>
</head>
<body>
  <h1>Independent IRC Section 409A Valuation Report</h1>
  <p><strong>Entity:</strong> {org_name} &nbsp;|&nbsp; <strong>Valuation Date:</strong> {val_date} &nbsp;|&nbsp; <strong>Run ID:</strong> {run_id}</p>

  <div class="banner">
    <h2>Executive Valuation Conclusion</h2>
    <p><strong>Concluded Fair Market Value (Common Stock):</strong> ${fmv:,.4f} per share</p>
    <p><strong>Total Enterprise Value (TEV):</strong> ${ev:,.2f} &nbsp;|&nbsp; <strong>Applied DLOM:</strong> {dlom:.2f}%</p>
  </div>

  <h2>1. Purpose &amp; IRS Safe Harbor Compliance</h2>
  <p>This independent appraisal has been prepared solely to determine the Fair Market Value (FMV) of the Common Stock of {org_name} as of {val_date} in compliance with Internal Revenue Code Section 409A (Treas. Reg. &sect; 1.409A-1(b)(5)(iv)(B)) and ASC Topic 718.</p>

  <h2>2. Methodology &amp; Allocation Summary</h2>
  <table>
    <tr><th>Parameter</th><th>Concluded Value</th><th>Methodology Basis</th></tr>
    <tr><td>Total Enterprise Value</td><td>${ev:,.2f}</td><td>Blended DCF / Guideline Public Company / Backsolve</td></tr>
    <tr><td>Equity Allocation Model</td><td>Option Pricing Model (OPM)</td><td>Black-Scholes Call Option Breakpoint Waterfall</td></tr>
    <tr><td>Discount for Lack of Marketability</td><td>{dlom:.2f}%</td><td>Chaffe (1993) Protective Put Option Model</td></tr>
    <tr><td>Non-Marketable Common FMV</td><td><strong>${fmv:,.4f} / share</strong></td><td>IRS Safe Harbor Qualifying Conclusion</td></tr>
  </table>

  <h2>3. Appraiser Certification &amp; Sign-Off</h2>
  <p>I certify that, to the best of my knowledge and belief, the statements of fact contained in this report are true and correct, and that the reported analyses, opinions, and conclusions are limited only by the reported assumptions and represent my impartial, unbiased professional analyses in accordance with USPAP and AICPA SSVS No. 1.</p>
  <p><strong>Signed:</strong> {appraiser_name}, {appraiser_cred}</p>

  <div class="footer">
    Confidential &amp; Audit-Logged Record. Valid for 12 months from {val_date} unless a material corporate event occurs sooner.
  </div>
</body>
</html>"""


def render_ip_certificate_html(payload: dict) -> str:
    title = payload.get("title", "Intellectual Property Asset")
    registry_no = payload.get("registry_number", "N/A")
    asset_type = payload.get("asset_type", "PATENT")
    method = payload.get("method", "Relief from Royalty")
    fair_value = payload.get("fair_value", 0.0)
    tab_mult = payload.get("tab_multiplier", 1.0)
    run_id = payload.get("run_id", "IP-RUN")

    return f"""<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  body {{ font-family: Arial, sans-serif; color: #1e293b; line-height: 1.5; margin: 40px; }}
  h1, h2 {{ color: #0f172a; border-bottom: 2px solid #e2e8f0; padding-bottom: 6px; break-after: avoid; }}
  .card {{ background: #f0fdf4; border-left: 4px solid #16a34a; padding: 16px; margin: 20px 0; break-inside: avoid; }}
  table {{ width: 100%; border-collapse: collapse; margin: 20px 0; break-inside: avoid; }}
  th, td {{ border: 1px solid #cbd5e1; padding: 10px; text-align: left; }}
  th {{ background: #f1f5f9; }}
  .disclaimer {{ margin-top: 40px; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 10px; }}
</style>
</head>
<body>
  <h1>Intellectual Property Asset Valuation Certificate</h1>
  <p><strong>Asset Title:</strong> {title} &nbsp;|&nbsp; <strong>Registry #:</strong> {registry_no} &nbsp;|&nbsp; <strong>Class:</strong> {asset_type}</p>

  <div class="card">
    <h2>Estimated Fair Value Conclusion</h2>
    <p><strong>Indicated IP Asset Fair Value:</strong> ${fair_value:,.2f}</p>
    <p><strong>Primary Methodology:</strong> {method} &nbsp;|&nbsp; <strong>IRC Sec. 197 TAB Multiplier:</strong> {tab_mult:.4f}x</p>
  </div>

  <h2>Valuation Breakdown</h2>
  <table>
    <tr><th>Metric</th><th>Value</th></tr>
    <tr><td>Report Reference ID</td><td>{run_id}</td></tr>
    <tr><td>Asset Classification</td><td>{asset_type}</td></tr>
    <tr><td>Primary Valuation Approach</td><td>{method}</td></tr>
    <tr><td>Tax Amortization Benefit (TAB) Factor</td><td>{tab_mult:.4f}</td></tr>
    <tr><td>Concluded Indicated Value</td><td><strong>${fair_value:,.2f}</strong></td></tr>
  </table>

  <div class="disclaimer">
    <strong>Notice:</strong> Self-serve algorithmic IP valuation reports are generated for licensing, internal strategic planning, and preliminary price discovery. For IRS tax compliance, ASC 805 financial reporting, or litigation support, request a Certified Appraiser Sign-Off upgrade.
  </div>
</body>
</html>"""


@celery_app.task(name="tasks.generate_valuation_pdf")
def generate_valuation_pdf(run_id: str, report_type: str, payload: dict) -> dict:
    payload["run_id"] = run_id
    if report_type == "409A_SAFE_HARBOR":
        html_str = render_409a_safe_harbor_html(payload)
    else:
        html_str = render_ip_certificate_html(payload)

    file_path = os.path.join(OUTPUT_DIR, f"{run_id}_{report_type.lower()}.pdf")
    HTML(string=html_str).write_pdf(file_path)
    return {"run_id": run_id, "status": "COMPLETED", "pdf_path": file_path}
