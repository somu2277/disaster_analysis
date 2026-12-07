"""
Phase C Consistency Benchmark Script:
Runs each image in a ground-truth manifest K=5 times against the thermal endpoint
or Python detector service and outputs real spread, stdDev, agreement%, MAE, and range coverage.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path
from typing import Any, Dict, List

import httpx


def evaluate_consistency(manifest_path: Path, endpoint_url: str, k_runs: int, mode_label: str) -> Dict[str, Any]:
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    samples = manifest.get("samples", [])
    if not samples:
        raise RuntimeError(f"Manifest {manifest_path} contains 0 samples.")

    per_image = []
    abs_errors = []
    all_agree_count = 0
    in_range_count = 0
    std_devs = []

    with httpx.Client(timeout=120.0) as client:
        for sample in samples:
            img_path = Path(sample["image_path"])
            if not img_path.is_file():
                raise FileNotFoundError(f"Missing evaluation image: {img_path}")

            true_count = sample.get("true_count")
            run_counts: List[int] = []
            last_min = None
            last_max = None

            for _ in range(k_runs):
                with img_path.open("rb") as handle:
                    params = {"forceReanalyze": "true"} if "analyze" in endpoint_url else {}
                    res = client.post(
                        endpoint_url,
                        params=params,
                        files={"image": (img_path.name, handle, "image/jpeg")},
                    )
                res.raise_for_status()
                body = res.json()

                if "peopleSummary" in body:
                    summary = body["peopleSummary"]
                    point = summary.get("estimated_max", body.get("peopleDetected", 0))
                    last_min = summary.get("estimated_min", point)
                    last_max = summary.get("estimated_max", point)
                elif "people" in body and isinstance(body["people"], dict):
                    p = body["people"]
                    point = p.get("estimated_max", 0)
                    last_min = p.get("estimated_min", point)
                    last_max = p.get("estimated_max", point)
                else:
                    point = int(body.get("peopleDetected", 0))
                    last_min = point
                    last_max = point

                run_counts.append(int(point))

            mean_c = sum(run_counts) / len(run_counts)
            variance = sum((c - mean_c) ** 2 for c in run_counts) / len(run_counts)
            std_c = math.sqrt(variance)
            spread = max(run_counts) - min(run_counts)
            all_agree = spread == 0

            if all_agree:
                all_agree_count += 1
            std_devs.append(std_c)

            in_range = None
            if isinstance(true_count, (int, float)):
                abs_errors.append(abs(mean_c - true_count))
                in_range = (last_min is not None and last_max is not None and last_min <= true_count <= last_max)
                if in_range:
                    in_range_count += 1

            per_image.append(
                {
                    "id": sample["id"],
                    "true_count": true_count,
                    "runs": run_counts,
                    "min": min(run_counts),
                    "max": max(run_counts),
                    "spread": spread,
                    "mean": round(mean_c, 3),
                    "std_dev": round(std_c, 3),
                    "all_runs_agree": all_agree,
                    "last_range": [last_min, last_max],
                    "true_in_range": in_range,
                }
            )

    n = len(per_image)
    return {
        "mode": mode_label,
        "endpoint": endpoint_url,
        "k_runs": k_runs,
        "num_images": n,
        "overall": {
            "mean_absolute_error_vs_ground_truth": round(sum(abs_errors) / len(abs_errors), 3) if abs_errors else None,
            "pct_all_runs_agree": round((all_agree_count / n) * 100.0, 2),
            "mean_std_dev": round(sum(std_devs) / n, 3),
            "pct_true_count_in_estimated_range": round((in_range_count / len(abs_errors)) * 100.0, 2) if abs_errors else None,
        },
        "per_image": per_image,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate K-run consistency on thermal ground-truth set.")
    parser.add_argument("--manifest", required=True)
    parser.add_argument("--endpoint", required=True, help="e.g. http://localhost:5000/api/thermal/analyze or http://localhost:7860/detect/people")
    parser.add_argument("--k", type=int, default=5)
    parser.add_argument("--mode", default="after")
    parser.add_argument("--out", required=True, help="e.g. reports/consistency_after.json")
    args = parser.parse_args()

    try:
        report = evaluate_consistency(Path(args.manifest), args.endpoint, args.k, args.mode)
    except Exception as exc:
        print(f"Benchmark halted cleanly (no synthetic numbers invented): {exc}", file=sys.stderr)
        sys.exit(1)

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"Saved real evaluation report -> {out_path}")
    print(json.dumps(report["overall"], indent=2))


if __name__ == "__main__":
    main()
