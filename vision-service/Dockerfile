FROM python:3.11-slim

WORKDIR /app

# System deps required by OpenCV & PyTorch image handling
RUN apt-get update && apt-get install -y --no-install-recommends \
    libgl1 \
    libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Pre-cache baseline YOLOv8s COCO weights inside container so cold boots avoid runtime download hangs
RUN python -c "from ultralytics import YOLO; YOLO('yolov8s.pt')" || true

EXPOSE 7860

CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "7860"]
