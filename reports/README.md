# Evaluation Reports (`NOT TESTED`)

Real JSON reports (`consistency_before.json`, `consistency_after.json`, `ablation_val.json`) will be generated here once a hand-labelled thermal ground-truth set (`>=30` images, annotated per `eval/LABELLING_GUIDE.md`) is supplied and executed locally via:

```bash
# 1. Measure baseline/after consistency across K=5 repeats:
python eval/run_consistency.py --manifest eval/thermal_ground_truth.json --endpoint http://localhost:5000/api/thermal/analyze --k 5 --mode after --out reports/consistency_after.json

# 2. Run detector recall ablation strictly on validation split first (before touching test):
python eval/benchmark_ablation.py --manifest eval/thermal_ground_truth.json --split val --weights yolov8s.pt --out reports/ablation_val.json
```

> Zero fabricated benchmark numbers exist in `reports/`.
