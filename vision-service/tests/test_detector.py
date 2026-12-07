import sys
from pathlib import Path

import numpy as np
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as app_module  # noqa: E402
from detector import (  # noqa: E402
    DetectorConfig,
    ThermalPersonDetector,
    compute_uncertainty,
    generate_tile_windows,
    non_max_suppression,
)


def test_detector_count_always_equals_box_count_and_tiers():
    """Detector count invariant: estimated_max == confirmed + possible == len(boxes)."""
    def mock_predict(image_rgb, imgsz, conf, person_class_id):
        return [
            {"bbox": [20, 20, 120, 260], "score": 0.82},
            {"bbox": [150, 30, 230, 240], "score": 0.52},
            {"bbox": [300, 40, 340, 130], "score": 0.19},
            {"bbox": [350, 45, 380, 120], "score": 0.14},
            {"bbox": [400, 45, 420, 100], "score": 0.05},  # Below possible_conf -> dropped
        ]

    det = ThermalPersonDetector(weights_path="yolov8s.pt", predict_fn=mock_predict)
    img = np.zeros((320, 480, 3), dtype=np.uint8)
    result = det.detect(img, DetectorConfig(tiled=False, tta=False, confirmed_conf=0.45, possible_conf=0.12))

    assert result["confirmed"] == 2
    assert result["possible"] == 2
    assert result["estimated_min"] == 2
    assert result["estimated_max"] == 4
    assert len(result["boxes"]) == result["confirmed"] + result["possible"] == result["estimated_max"]
    assert all(b["tier"] in ("confirmed", "possible") for b in result["boxes"])


def test_tta_horizontal_flip_keeps_union():
    """A mirrored-only detection discovered in flipped orientation must appear in merged output."""
    def flip_aware_predict(image_rgb, imgsz, conf, person_class_id):
        # Detect marker bright patch on left side [10..60] when bright pixel exists there
        if int(image_rgb[50, 30, 0]) > 200:
            return [{"bbox": [10.0, 20.0, 60.0, 140.0], "score": 0.61}]
        return []

    img = np.zeros((200, 400, 3), dtype=np.uint8)
    # Place white target on right side x=370 so ONLY flipped pass places it at x=30!
    img[50, 370] = [255, 255, 255]

    det = ThermalPersonDetector(weights_path="yolov8s.pt", predict_fn=flip_aware_predict)
    no_tta = det.detect(img, DetectorConfig(tiled=False, tta=False))
    with_tta = det.detect(img, DetectorConfig(tiled=False, tta=True))

    assert no_tta["estimated_max"] == 0
    assert with_tta["estimated_max"] == 1
    bx1, _, bx2, _ = with_tta["boxes"][0]["bbox"]
    assert 330.0 <= bx1 <= 350.0 and 380.0 <= bx2 <= 400.0


def test_tiling_remaps_tile_coordinates_and_nms_merges_overlaps():
    windows = generate_tile_windows(1280, 720, overlap=0.25)
    assert len(windows) == 6

    merged = non_max_suppression(
        [
            {"bbox": [100, 100, 200, 300], "score": 0.8},
            {"bbox": [104, 102, 202, 298], "score": 0.65},
            {"bbox": [500, 120, 560, 240], "score": 0.4},
        ],
        iou_threshold=0.45,
    )
    assert len(merged) == 2
    assert merged[0]["score"] == 0.8


def test_uncertainty_high_when_many_possible_or_small_overlapping_boxes():
    boxes = [
        {"bbox": [10, 10, 25, 35], "tier": "possible"},
        {"bbox": [18, 12, 32, 37], "tier": "possible"},
        {"bbox": [24, 14, 38, 39], "tier": "possible"},
        {"bbox": [100, 10, 115, 35], "tier": "possible"},
    ]
    level, reasons = compute_uncertainty(boxes, width=1000, height=600)
    assert level == "HIGH"
    assert len(reasons) >= 1


def test_fastapi_detect_endpoint_returns_schema_and_non_radiometric_flag():
    def mock_predict(image_rgb, imgsz, conf, person_class_id):
        return [{"bbox": [50, 50, 150, 250], "score": 0.77}]

    app_module.detector = ThermalPersonDetector(weights_path="yolov8s.pt", predict_fn=mock_predict)
    client = TestClient(app_module.app)

    import io
    from PIL import Image

    buf = io.BytesIO()
    Image.new("RGB", (300, 300), color=(20, 30, 80)).save(buf, format="PNG")
    buf.seek(0)

    res = client.post(
        "/detect/people?tiled=false&tta=false",
        files={"image": ("thermal_screenshot.png", buf.read(), "image/png")},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["radiometric"] is False
    assert body["temperature_status"] == "Not measurable from this image"
    assert body["people"]["confirmed"] == 1
    assert body["people"]["possible"] == 0
    assert body["people"]["estimated_max"] == len(body["people"]["boxes"]) == 1
