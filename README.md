# Public Grievance Auto-Routing System (Team 11)

End-to-end academic prototype implementing the architecture, ML pipeline, confidence-based manual review fallback, SLA-driven escalation workflow, and evaluation protocol specified in:
- `Public_Grievance_Auto_Routing_System_Synopsis.docx`
- `Public_Grievance_Auto_Routing_System_Report_Draft 1.docx`
- `Public_Grievance_PPT_Team11.pptx`

## Architecture Overview

1. **ML & Data Pipeline (`ml/`, `data/`)**
   - `ml/preprocess.py`: Unicode normalization, automatic PII redaction (`[PHONE]`, `[EMAIL]`, `[ID_NUMBER]`), domain-aware tokenization preserving civic negation words.
   - `ml/build_dataset.py`: Generates a deduplicated 7-department civic grievance benchmark (`data/grievances_dataset.csv`, `data/dataset_card.json`) across `Roads`, `Water Supply`, `Electricity`, `Sanitation`, `Drainage`, `Public Health`, and `Others`.
   - `ml/train_evaluate.py`: Stratified 70/15/15 split (`seed=42`), leakage-free TF-IDF fitting on training text only, comparison across Majority Baseline, Multinomial Naive Bayes, Logistic Regression, and Calibrated Linear SVM, validation-only confidence threshold ($\tau$) selection, and held-out test reporting (`ml/artifacts/evaluation_report.json`).
   - `ml/classifier.py`: Live inference service with class probability distributions, top contributing TF-IDF terms, and simulated outage fallback guard.

2. **FastAPI Backend & SLA Scheduler (`backend/`)**
   - `backend/models.py`: SQLAlchemy schema (`Department`, `SLAConfig`, `Complaint`, `RoutingDecision`, `StatusHistory`, `Escalation`, `AuditLog`).
   - `backend/services.py`: Complaint intake, PII sanitization, confidence routing, manual-review override preservation, state-machine transitions (`Received → Routed → In Progress → Resolved`), and idempotent SLA overdue checks.
   - `backend/main.py`: REST API, role-based access control (`citizen`, `operator`, `department_staff`, `admin` via `X-Role`), APScheduler 60-second SLA daemon, and static serving for the built React frontend.

3. **React + Tailwind Dashboard (`frontend/`)**
   - **Citizen Portal**: Grievance submission with sample presets, PII-redacted receipt, live confidence readout, and reference-ID status tracker.
   - **Manual Review Queue**: Operator triage for low-confidence (`c(x) < τ`) and fallback cases with probability bars, top TF-IDF terms, and confirm/override logging.
   - **Department Queues**: Staff case management, status transitions, reassignment, and full routing/status audit history.
   - **Admin & SLA Center**: Configurable versioned SLA rules, simulated clock overdue check, escalation queue, model outage toggle, RBAC denial check, ward/department analytics, and PII-free export.
   - **ML Evaluation Lab**: Live Chapter 3 benchmark tables, 7×7 confusion matrix heatmap, validation/test $\tau$ trade-off table, and Appendix F verification matrix (`TC-01`–`TC-10`).

## Quick Start

```bash
chmod +x run.sh
./run.sh
```

Then open **http://127.0.0.1:8000** in your browser.

### Development Mode (Separate Hot-Reload Servers)

- Backend API: `.venv/bin/uvicorn backend.main:app --reload --port 8000`
- Frontend Vite dev server: `cd frontend && npm run dev` (proxies `/api` to port `8000`)

### Re-run Training & Automated Tests

```bash
.venv/bin/python -m ml.build_dataset
.venv/bin/python -m ml.train_evaluate
.venv/bin/python tests/generate_test_matrix_report.py
```
