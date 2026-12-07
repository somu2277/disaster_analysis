# Thermal Person Fine-Tuning Pipeline (Phase B3 — `NOT TESTED` Locally)

Standard `yolov8s.pt` COCO weights are trained on visible-light RGB images and suffer a **domain gap** on thermal/infrared imagery. Use these scripts on a free **Google Colab T4 GPU** (or local CUDA machine) to fine-tune YOLOv8 specifically for class `0: person` on thermal datasets.

> **Status:** `NOT TESTED` here (this workspace has no GPU runtime, no CLI execution, and no pre-downloaded thermal dataset). No synthetic training metrics are fabricated.

---

## 1. Dataset Availability & Licensing

| Dataset | Domain & Relevance | License / Usage Terms | Download Mechanism |
| :--- | :--- | :--- | :--- |
| **HIT-UAV** | High-altitude drone infrared thermal (`Person` class included; very high disaster-drone relevance) | **Creative Commons Attribution 4.0 (`CC-BY-4.0`)** — open share/adapt with citation | Automated GitHub/Zenodo direct archive OR manual clone (`suojiashun/HIT-UAV-Infrared-Thermal-Dataset`) |
| **FLIR ADAS Thermal** (v1 / v2) | Street-level & vehicle thermal pedestrian scenes (many small/overlapping street figures) | **Teledyne FLIR Terms of Use** — free for research/ADAS algorithm development ("AS IS"); check portal terms before commercial use | Official FLIR portal requires email registration form (cannot be bypassed programmatically); Kaggle CLI (`kaggle datasets download`) is an alternate option once signed in |
| **LLVIP** | Paired visible-infrared street pedestrian imagery | **Academic / Non-Commercial Use Only** (must cite Jia et al., ICCV 2021) | Authors' GitHub (`bupt-ai-cz/LLVIP`) requires submitting institutional request form to receive Google Drive / Baidu links |

---

## 2. Step-by-Step Colab T4 / Local Execution

### Step 1: Download Available Open Data (e.g., HIT-UAV)
```bash
# Checks minimum free disk space (>=10 GB recommended), resumes partial downloads, writes manifest.json
python vision-service/training/download_datasets.py --dataset hit-uav --out ./datasets/raw
```
For **LLVIP** or **FLIR ADAS**: submit the official access/registration form cleanly and place the downloaded `.zip` archive into `./datasets/raw/llvip/` or `./datasets/raw/flir/`.

### Step 2: Convert Annotations to Single-Class `0: person` YOLO Format
```bash
python vision-service/training/convert_to_yolo.py --source ./datasets/raw --format coco --person-names person pedestrian --out ./datasets/yolo_all
# For LLVIP VOC XML annotations:
python vision-service/training/convert_to_yolo.py --source ./datasets/raw/llvip --format voc --person-names person --out ./datasets/yolo_all
```

### Step 3: Leakage-Free Sequence Split (Train / Val / Test)
Frames from the same video clip or street sequence share backgrounds and pedestrians. `split_dataset.py` groups files by sequence prefix (`<seq>_frame123.jpg` → group `<seq>`) BEFORE splitting so adjacent frames never leak between train and test:
```bash
python vision-service/training/split_dataset.py --input ./datasets/yolo_all --out ./datasets/thermal_person_yolo --train 0.7 --val 0.15 --test 0.15
```

### Step 4: Fine-Tune YOLOv8s on Colab T4 (With Per-Epoch Checkpoints & Validation Threshold Sweep)
```bash
python vision-service/training/train_thermal_yolo.py \
  --data ./datasets/thermal_person_yolo/data.yaml \
  --weights yolov8s.pt \
  --epochs 50 \
  --imgsz 1280 \
  --batch 8 \
  --project ./runs/thermal_person
```
The script saves checkpoints every epoch (`save_period=1`), logs validation PR metrics, sweeps confidence thresholds `[0.08..0.65]` on **`val` ONLY** to recommend `possible_conf` (maximizing recall / F2) and `confirmed_conf` (high precision), and evaluates the untouched `test` split once at the end.

### Step 5: Deploy Fine-Tuned Weights
Upload `best.pt` (renamed e.g. `thermal-yolov8s.pt`) into `vision-service/` (or Space Storage) and set:
`DETECTOR_WEIGHTS_PATH=thermal-yolov8s.pt`
`DETECTOR_CONFIRMED_CONF=<calibrated_confirmed>`
`DETECTOR_POSSIBLE_CONF=<calibrated_possible>`
