"""
Phase B2/C Ablation Benchmark Script:
Measures Recall@IoU=0.5, Precision@IoU=0.5, MAE, and [estimated_min, estimated_max] coverage
for each detector setting step-by-step:
  1. baseline (imgsz=640, single conf=0.45, tiled=False, tta=False, clahe=False)
  2. +highres (imgsz=1280)
  3. +tiling (tiled=True)
  4. +tta (tta=True)
  5. +low_thresh (possible_conf=0.12)
  6. +clahe (clahe=True — keep only if validation recall improves)
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any, Dict, List

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "vision-service"))
from detector import DetectorConfig, ThermalPersonDetector, compute_iou  # noqa: E402


ABLATION_CONFIGS = [
    ("baseline_640", DetectorConfig(imgsz=640, tiled=False, tta=False, clahe=False, confirmed_conf=0.45, possible_conf=0.45)),
    ("highres_1280", DetectorConfig(imgsz=1280, tiled=False, tta=False, clahe=False, confirmed_conf=0.45, possible_conf=0.45)),
    ("highres_tiled", DetectorConfig(imgsz=1280, tiled=True, tta=False, clahe=False, confirmed_conf=0.45, possible_conf=0.45)),
    ("highres_tiled_tta", DetectorConfig(imgsz=1280, tiled=True, tta=True, clahe=False, confirmed_conf=0.45, possible_conf=0.45)),
    ("final_recall_first", DetectorConfig(imgsz=1280, tiled=True, tta=True, clahe=False, confirmed_conf=0.45, possible_conf=0.12)),
    ("candidate_plus_clahe", DetectorConfig(imgsz=1280, tiled=True, tta=True, clahe=True, confirmed_conf=0.45, possible_conf=0.12)),
]


def match_predictions(pred_boxes: List[List[float]], gt_boxes: List[List[float]], iou_thresh: float = 0.5):
    matched_gt = set()
    tp = 0
    for pb in pred_boxes:
        best_iou = 0.0
        best_idx = -1
        for idx, gb in enumerate(gt_boxes):
            if idx in matched_gt:
                continue
            iou = compute_iou(pb, gb)
            if iou >= iou_thresh and iou > best_iou:
                best_iou = iou
                best_idx = idx
        if best_idx != -1:
            matched_gt.add(best_idx)
            tp += 1
    fp = len(pred_boxes) - tp
    fn = len(gt_boxes) - tp
    return tp, fp, fn


def run_ablation(manifest_path: Path, split: str, weights_path: str) -> Dict[str, Any]:
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    samples = [s for s in manifest.get("samples", []) if s.get("split", "val") == split]
    if not samples:
        raise RuntimeError(f"No samples found for split='{split}' in {manifest_path}")

    detector = ThermalPersonDetector(weights_path=weights_path)
    results = {}

    for name, cfg in ABLATION_CONFIGS:
        total_tp = 0
        total_fp = 0
        total_fn = 0
        abs_errors = []
        in_range = 0

        for sample in samples:
            img_path = Path(sample["image_path"])
            rgb = np.array(Image.open(img_path).convert("RGB"))
            gt_boxes = sample.get("boxes_xyxy", [])
            true_count = sample.get("true_count", len(gt_boxes))

            pred = detector.detect(rgb, cfg)
            pred_boxes = [b["bbox"] for b in pred["boxes"]]

            tp, fp, fn = match_predictions(pred_boxes, gt_boxes, iou_thresh=0.5)
            total_tp += tp
            total_fp += fp
            total_fn += fn
            abs_errors.append(abs(pred["estimated_max"] - true_count))
            if pred["estimated_min"] <= true_count <= pred["estimated_max"]:
                in_range += 1

        recall = total_tp / max(total_tp + total_fn, 1)
        precision = total_tp / max(total_tp + total_fp, 1)
        results[name] = {
            "recall_iou_0_5": round(recall, 4),
            "precision_iou_0_5": round(precision, 4),
            "mae_vs_ground_truth": round(sum(abs_errors) / len(abs_errors), 3),
            "pct_true_in_range": round((in_range / len(samples)) * 100.0, 2),
        }

    return {"split": split, "weights": weights_path, "detector": detector.detector_id, "configs": results}


def main() -> None:
    parser = argparse.ArgumentParser(description="Run step-by-step recall ablation on thermal validation/test split.")
    parser.add_argument("--manifest", required=True)
    parser.add_argument("--split", choices=["val", "test"], default="val")
    parser.add_argument("--weights", default="yolov8s.pt")
    parser.add_argument("--out", default="reports/ablation_val.json")
    args = parser.parse_args()

    try:
        report = run_ablation(Path(args.manifest), args.split, args.weights)
    except Exception as exc:
        print(f"Ablation halted cleanly (no synthetic numbers invented): {exc}", file=sys.stderr)
        sys.exit(1)

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
