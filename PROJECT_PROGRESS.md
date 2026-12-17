# CivicFlow — Upgrade Progress Log

**Project:** Public Grievance Auto-Routing System → **CivicFlow (AI-Powered Public Grievance Management)**
**Workspace:** `/Users/prathameshswami/Desktop/public`
**Baseline Checkpoint:** Git commit `v1.0-baseline` + DB backup `backups/grievance_system.v1.db`

## Phase Checklist

- [x] **Phase 0: Baseline Inspection & Backup**
  - Inspected `Synopsis.docx`, `Report_Draft 1.docx`, `PPT_Team11.pptx`, `backend/`, `ml/`, `frontend/`, `data/`, `tests/`.
  - Verified baseline metrics from `ml/artifacts/evaluation_report.json`: 1,235 records (864 train / 185 val / 186 test), selected model `TF-IDF + Calibrated Linear SVM`, threshold `0.65`, test accuracy `0.9892`, macro-F1 `0.9887`.
  - Baseline `pytest -v`: 9/9 passed (`TC-01`–`TC-10`).
  - Created `.gitignore`, Git baseline commit, and SQLite backup.
- [ ] **Phase 1: Design System, Navigation, Citizen Homepage & Theme Support**
- [ ] **Phase 2: Real Auth (Argon2id + HttpOnly + CSRF), RBAC & Alembic Migrations**
- [ ] **Phase 3: 4-Step Submission Wizard, Location/Attachments, Advanced Tracking & PDF Receipts**
- [ ] **Phase 4: Admin Dashboard, Department Workspace (Table/Kanban/Map), 3-Panel Manual Review & SLA Upgrades**
- [ ] **Phase 5: Hybrid/Multilingual ML, Semantic Duplicate Detection, Severity, Multi-Issue & Feedback Loop**
- [ ] **Phase 6: Interactive ML Intelligence Lab, Threshold Simulator, Error Analysis & Challenging Eval Dataset**
- [ ] **Phase 7: SSE Real-Time Notifications, Mumbai Geospatial Map, Community Issues & Demo Mode (350+ Operational Cases)**
- [ ] **Phase 8: Comprehensive Testing (Pytest + Vitest + Playwright 5-Viewport QA), Performance & Full Documentation**
