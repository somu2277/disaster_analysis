# Ground-Truth Labelling Guide (Phase C Evaluation)

No hand-labelled images currently exist inside the repository, so evaluation benchmarks are currently **`NOT TESTED`**. Use this guide to annotate **>= 30 thermal images** (bounding boxes + counts) and **>= 15 building damage pairs** without leakage.

> **Do NOT use watermarked stock photos** (such as `123RF`, Shutterstock, or Getty thumbnails) in your benchmark split: stock watermarks occlude tiny figures and bias both vision detectors and VLMs.

---

## 1. Annotating >= 30 Thermal Images (Free Tools)

### Recommended Tools
- **Label Studio** (free open-source local app: `pip install label-studio && label-studio start`) — full privacy, exports YOLO `.txt` and COCO `.json`.
- **Roboflow** (free public/starter workspace) — browser polygon/box labelling with YOLO v8 export.

### Thermal Annotation Rules (Class `0: person`)
1. Draw tight boxes around **every visible human silhouette** (both large foreground figures AND small/partially occluded background pedestrians).
2. If you can tell a warm blob in a crowd is an individual person (head + torso or separated silhouette), label it cleanly as `person`. Do not guess empty reflections.
3. Export YOLO `.txt` labels (one file per image) AND save a `eval/thermal_ground_truth.json` manifest matching `eval/thermal_ground_truth.example.json`:
   - Assign `"split": "val"` (~10 images) for calibration sweeps (`possible_conf`, `confirmed_conf`, CLAHE check).
   - Assign `"split": "test"` (~20+ images) held strictly **untouched** until final measurement!

---

## 2. Annotating >= 15 Building Damage Pairs

For each before/after image pair in `eval/damage_ground_truth.json`:
1. Count `totalBuildings` visible in the before/after scene.
2. Count `damagedBuildings` with clear roof collapse, structural shift, wall failure, or debris (`>10%` visual impact).
3. Record expected `severityLevel` (`NO DAMAGE`, `LOW`, `MEDIUM`, `HIGH`, `CRITICAL`) and overall `damageRate` band consistent with the canonical rules in `server/utils/priorityRules.js`.
