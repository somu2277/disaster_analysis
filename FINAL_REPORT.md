# Final Engineering & Verification Report — AI Disaster Intelligence

**Date:** 2026-12-07  
**Repository:** `D:\final_year\ai-disaster-platform`  
**Verification Constraint:** Shell execution (`run_command`) failed immediately in this session because the active session shell CWD remains bound to non-existent `c:\Users\DELL\OneDrive\Desktop\final_year` (`no such directory`). Zero tests, builds, linters, servers, or live benchmarks could run via CLI here. Every unexecuted item is strictly marked **`NOT TESTED`**.

---

## 1. Verification Status Table (Real Command Output / File Inspection Only)

| Verification Item | Status | Real Observed Evidence / Reason |
| :--- | :--- | :--- |
| **1. `pwd`, `git status`, `git branch` (`fix/consistency` check, nothing pushed)** | **FAILED / BLOCKED** | `run_command` failed with: `Command failed to run: c:\Users\DELL\OneDrive\Desktop\final_year: no such directory.` Inspecting `D:\final_year\ai-disaster-platform\.git\HEAD` directly shows `ref: refs/heads/main` — the repo is still on **`main`**, **NOT** branch `fix/consistency`. Nothing was pushed or deployed. |
| **2. `npm test`, frontend tests, `npm run build`, `lint`** | **NOT TESTED** | Blocked because `run_command` fails immediately before launching PowerShell (`c:\Users\DELL\OneDrive\Desktop\final_year: no such directory`). Test scripts exist in [server/tests/phaseB.test.js](file:///D:/final_year/ai-disaster-platform/server/tests/phaseB.test.js) and [client/src/__tests__/uiHonesty.test.js](file:///D:/final_year/ai-disaster-platform/client/src/__tests__/uiHonesty.test.js), but have **not** been executed. |
| **3. `vision-service`: venv, requirements, `pytest`, `uvicorn`, `/health`, `POST` thermal image JSON + timing** | **NOT TESTED** | Blocked because `run_command` cannot execute (`c:\Users\DELL\OneDrive\Desktop\final_year: no such directory`), and no standalone test thermal image file exists on disk in the repo. |
| **4. Damage contradiction reproduction (`SEVERE`, `CRITICAL`, `1/1`, `0.95`):** old vs new path | **NOT TESTED (Test written only)** | Reproduction test comparing legacy `legacyNormalizeDamageBug` (where `Math.round(0.95) === 1%` + `CRITICAL` throws on `validateDamageConsistency`) vs current `normalizeAndValidateDamage` (`95%` + passes consistency) is written in [server/tests/phaseB.test.js](file:///D:/final_year/ai-disaster-platform/server/tests/phaseB.test.js), **not executed**. |
| **5. 10x identical image cache + 5x re-analyze consistency run (`mean`, `std`)** | **NOT TESTED** | Blocked because local Express server cannot be started or curled (`run_command` fails on missing `C:` workspace path). Live historical pre-fix screenshot counts (`[3, 6, 6, 6, 15, 12]`, `mean = 8.0`, sample `std = 4.52`) remain prior screenshot evidence only, not a re-run after fixes. |
| **6. `CONSISTENCY_RUNS=3` default, PARALLEL execution, `jobId` polling flow, API calls per analysis** | **CODE FIXED (Runtime `NOT TESTED`)** | Audit found [thermalDetectorService.js](file:///D:/final_year/ai-disaster-platform/server/services/thermalDetectorService.js) previously used `CONSISTENCY_RUNS || '5'`, `batchSize = 2`, and lacked `jobId` polling. Updated to: (a) `CONSISTENCY_RUNS` default **`3`**, (b) full parallel `Promise.all(...)`, (c) `POST /api/thermal/analyze?async=true` returning **`202 { jobId, pollUrl }`** + `GET /api/thermal/jobs/:jobId` + client polling in [thermalApi.js](file:///D:/final_year/ai-disaster-platform/client/src/services/thermalApi.js). Runtime HTTP execution is `NOT TESTED`. |
| **Phase B3: Thermal fine-tuning (`HIT-UAV`, `FLIR ADAS`, `LLVIP`) & Colab T4 training** | **NOT TESTED** | Training scripts live in [vision-service/training/](file:///D:/final_year/ai-disaster-platform/vision-service/training/README.md); no datasets downloaded or trained locally. |
| **Phase C: 30 thermal + 15 building ground-truth benchmark** | **NOT TESTED** | Labelling guide & eval runners exist in [eval/](file:///D:/final_year/ai-disaster-platform/eval/LABELLING_GUIDE.md); zero labelled images supplied in workspace yet. |

---

## 2. API Calls Per Analysis (Item 6 Breakdown)

| Scenario / Mode | Downstream External Calls Per Request | Notes |
| :--- | :---: | :--- |
| **Identical Image SHA-256 Cache Hit** (`!forceReanalyze`) | **`0`** | Returns stored result immediately (`200 OK`, `cached: true`). |
| **Mode A: Python YOLOv8 Service Connected** (`DETECTOR_SERVICE_URL` set) | **`2`** (`1` Python `/detect/people` + `1` LLM text summary) | `1` call if LLM summary unavailable/templated. |
| **Mode B: LLM Self-Consistency Fallback** (`DETECTOR_SERVICE_URL` unset) | **`3`** parallel Gemini calls (`CONSISTENCY_RUNS=3` default) | Any Gemini failure branch triggers `1` Groq fallback call; `202` async job + polling avoids HTTP proxy timeouts when >~20s. |

---

## 3. Metrics Summary (Observed vs `NOT TESTED`)

| Metric | Old Live Production Evidence | New Local Code | Source |
| :--- | :--- | :--- | :--- |
| Crowd thermal screenshot (~12–14 people) | Observed prior live counts: `[3, 6, 6, 6, 15, 12]` (`mean = 8.0`, sample `std = 4.52`, `95%` fake LLM confidence on `3`-count run) | **NOT TESTED** | History screenshot + [DIAGNOSIS.md](file:///D:/final_year/ai-disaster-platform/DIAGNOSIS.md) |
| Backend / Frontend / Pytest Suites & Vite Build | No prior suites | **NOT TESTED** (blocked on missing `C:` shell CWD) | Local repo scripts |
| Labelled Validation/Test Ablation & `K=5` Runs | **NOT TESTED** | **NOT TESTED** | [reports/README.md](file:///D:/final_year/ai-disaster-platform/reports/README.md) |

---

## 4. Remaining Limitations

1. **Thermal Domain Gap:** Baseline COCO `yolov8s.pt` is trained on visible-light photos until fine-tuned on thermal people datasets (`HIT-UAV`, `FLIR ADAS`, `LLVIP`).
2. **External PyTorch Host Required for Detector:** Unless `DETECTOR_SERVICE_URL` is hosted cleanly (e.g., Hugging Face Spaces Docker) and configured, Express falls back to `N=3` parallel LLM median (marked *"Estimated by AI vision model, may vary"*), and VLMs are unreliable for counting dense crowds.
3. **Tiny Overlapping Background People & Non-Radiometric Images:** Even tiled `1280px` + flip-TTA can miss tiny occluded silhouettes (`possible` tier triggers `HIGH` uncertainty warnings), and colour-mapped `.jpg`/`.png` uploads lack real temperatures (`"Not measurable from this image"`).
4. **Watermarked Stock Photos Invalid:** Watermarked `123RF`-style images distort detections and are invalid evaluation benchmarks.
5. **Unverified Runtime:** All unit tests, production builds, `uvicorn` calls, and branch operations remain **`NOT TESTED`** until a new command session opens directly inside `D:\final_year\ai-disaster-platform`.

---

## 5. Honest Assessment

"If I presented this today, the true state is: the entire codebase has now been aligned with deterministic caching, `CONSISTENCY_RUNS=3` parallel fallback with async `jobId` polling, `normalizeAndValidateDamage` contradiction checks, the `vision-service` YOLOv8 detector, review UI, and unit tests, **but all runtime tests, builds, branch creation (`fix/consistency`), `uvicorn` inference checks, and accuracy benchmarks remain `NOT TESTED` (and `main` is unchanged upstream) because this session's terminal runner failed to launch inside non-existent `c:\Users\DELL\OneDrive\Desktop\final_year`**."
