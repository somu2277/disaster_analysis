# Thermal Person Detector Microservice (PyTorch + Ultralytics YOLOv8)

Separate Python inference service for recall-first thermal human detection.  
**Why not Vercel Serverless?** PyTorch + Ultralytics + OpenCV easily exceed Vercel Serverless Functions' 250 MB bundle ceiling and cold-start timeouts. Host this folder on a PyTorch-capable container host and connect Express via `DETECTOR_SERVICE_URL`.

## Supported Hosting Targets

1. **Hugging Face Spaces (Recommended Free Tier — 16 GB RAM CPU or T4 GPU)**
   - Create a new Space with SDK = **Docker**.
   - Push the `vision-service/` directory contents (including `Dockerfile`, `app.py`, `detector.py`, `requirements.txt`).
   - HF Spaces automatically exposes port `7860` (`EXPOSE 7860` already configured).
   - Set Express/Render env var: `DETECTOR_SERVICE_URL=https://<username>-<space-name>.hf.space`

2. **Render Docker Web Service / Railway**
   - Create a Web Service with Root Directory = `vision-service`, Environment = **Docker**.
   - Set `PORT` if overridden by host (`uvicorn app:app --host 0.0.0.0 --port ${PORT:-7860}`).
   - Note: Render Free 512 MB RAM tier is frequently too tight for PyTorch + `imgsz=1280`; use Hugging Face Spaces (16 GB RAM) or a paid >=2 GB RAM instance.

3. **Google Colab T4 (Testing / Demo Tunnel)**
   - Launch `uvicorn app:app --host 0.0.0.0 --port 7860` inside Colab and expose temporarily via ngrok / Cloudflare Tunnel while benchmarking.

## API Contract (`POST /detect/people`)

Returns exact schema consumed by Node `thermalDetectorService.js`:

```json
{
  "people": {
    "confirmed": 4,
    "possible": 9,
    "estimated_min": 4,
    "estimated_max": 13,
    "boxes": [{"bbox": [x1, y1, x2, y2], "bbox_norm": [x1n, y1n, x2n, y2n], "score": 0.72, "tier": "confirmed"}],
    "uncertainty": "HIGH",
    "detector": "baseline-yolov8s-unhashed",
    "is_baseline": true,
    "tta": true,
    "tiled": true,
    "clahe": false
  },
  "radiometric": false,
  "temperature_status": "Not measurable from this image"
}
```

## Uncertainty Rule

- **`HIGH`**: `possible >= 4`, OR `possible > confirmed` (with >= 2 total boxes), OR `>= 45%` of detected boxes are tiny (`< 0.8%` image area or `< 8%` image height), OR `>= 2` overlapping box pairs (`IoU >= 0.25`), OR 0 boxes? (0 boxes sets `MEDIUM` + manual verification notice).
- **`MEDIUM`**: `possible >= 1`, OR `>= 1` overlapping box pair, OR `>= 20%` tiny boxes, OR 0 detections.
- **`LOW`**: All detections are >= `confirmed_conf`, well-separated, and reasonably sized.

## Run Tests Locally

```bash
cd vision-service
pytest -v
```
