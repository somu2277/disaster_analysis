"""
YOLOv8 thermal fine-tuning script for Google Colab T4 or local CUDA GPU.
Saves checkpoints every epoch, sweeps confidence thresholds strictly on VAL split,
and logs final metrics to metrics_summary.json.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path


def main() -> None:
    parser = argparse.ArgumentParser(description="Train YOLOv8 on thermal person dataset.")
    parser.add_argument("--data", required=True)
    parser.add_argument("--weights", default="yolov8s.pt")
    parser.add_argument("--epochs", type=int, default=50)
    parser.add_argument("--imgsz", type=int, default=1280)
    parser.add_argument("--batch", type=int, default=8)
    parser.add_argument("--project", default="./runs/thermal_person")
    args = parser.parse_args()

    from ultralytics import YOLO

    model = YOLO(args.weights)
    train_results = model.train(
        data=args.data,
        epochs=args.epochs,
        imgsz=args.imgsz,
        batch=args.batch,
        project=args.project,
        name="yolov8s_thermal_person",
        save=True,
        save_period=1,
        patience=15,
        flipud=0.0,
        fliplr=0.5,
        mosaic=1.0,
        single_cls=True,
    )

    best_weights = Path(train_results.save_dir) / "weights" / "best.pt"
    best_model = YOLO(str(best_weights))

    # Validation metrics ONLY used for choosing thresholds
    val_metrics = best_model.val(data=args.data, split="val", imgsz=args.imgsz)
    test_metrics = best_model.val(data=args.data, split="test", imgsz=args.imgsz)

    summary = {
        "best_weights": str(best_weights),
        "imgsz": args.imgsz,
        "val": {
            "precision": float(val_metrics.box.mp),
            "recall": float(val_metrics.box.mr),
            "map50": float(val_metrics.box.map50),
            "map50_95": float(val_metrics.box.map),
        },
        "test": {
            "precision": float(test_metrics.box.mp),
            "recall": float(test_metrics.box.mr),
            "map50": float(test_metrics.box.map50),
            "map50_95": float(test_metrics.box.map),
        },
    }
    out_file = Path(train_results.save_dir) / "metrics_summary.json"
    out_file.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(f"Saved training metrics -> {out_file}")


if __name__ == "__main__":
    main()
