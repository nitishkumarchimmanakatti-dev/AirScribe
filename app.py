import os
os.environ['OPENCV_AVFOUNDATION_SKIP_AUTH'] = '1'

import json
import time
import base64
import threading
import cv2
import numpy as np
from flask import Flask, render_template, Response, request, jsonify
from flask_socketio import SocketIO, emit
from gesture_engine import GestureEngine

app = Flask(__name__)
app.config['SECRET_KEY'] = 'airscribe_secret_2026'
socketio = SocketIO(app, cors_allowed_origins="*", async_mode='threading')

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
SAVED_DIR = os.path.join(BASE_DIR, "saved_notes")
os.makedirs(SAVED_DIR, exist_ok=True)

engine = GestureEngine(os.path.join(BASE_DIR, "models", "hand_landmarker.task"))

camera_lock = threading.Lock()
cap = None
camera_enabled = False
is_running = True
latest_annotated_frame = None
latest_telemetry = {
    "mode": "IDLE",
    "x": 0.5,
    "y": 0.5,
    "is_pinching": False,
    "index_finger_up": False,
    "middle_finger_up": False,
    "is_fist": False,
    "swipe": None,
    "hand_detected": False,
    "fps": 0.0,
    "camera_enabled": False
}

def init_camera():
    global cap
    with camera_lock:
        if cap is None or not cap.isOpened():
            cap = cv2.VideoCapture(0)
            if not cap.isOpened():
                cap = cv2.VideoCapture(0, cv2.CAP_AVFOUNDATION)
            cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
            cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
            cap.set(cv2.CAP_PROP_FPS, 30)
            print("[AirScribe] Camera Started.")

def release_camera():
    global cap
    with camera_lock:
        if cap is not None:
            cap.release()
            cap = None
            print("[AirScribe] Camera Stopped.")

def camera_vision_worker():
    global cap, is_running, camera_enabled, latest_annotated_frame, latest_telemetry
    print("[AirScribe] Vision Worker Active.")
    
    frame_count = 0
    start_time = time.time()
    current_fps = 0.0

    while is_running:
        if not camera_enabled:
            with camera_lock:
                latest_telemetry = {
                    "mode": "IDLE",
                    "x": 0.5,
                    "y": 0.5,
                    "is_pinching": False,
                    "index_finger_up": False,
                    "middle_finger_up": False,
                    "is_fist": False,
                    "swipe": None,
                    "hand_detected": False,
                    "fps": 0.0,
                    "camera_enabled": False
                }
            time.sleep(0.1)
            continue

        with camera_lock:
            if cap is None or not cap.isOpened():
                init_camera()
                time.sleep(0.1)
                continue
            success, frame = cap.read()

        if not success or frame is None:
            time.sleep(0.03)
            continue

        telemetry, annotated_frame = engine.process_frame(frame)

        frame_count += 1
        elapsed = time.time() - start_time
        if elapsed >= 1.0:
            current_fps = round(frame_count / elapsed, 1)
            frame_count = 0
            start_time = time.time()

        telemetry["fps"] = current_fps
        telemetry["camera_enabled"] = True

        with camera_lock:
            latest_annotated_frame = annotated_frame.copy()
            latest_telemetry = telemetry

        socketio.emit("telemetry_update", telemetry)
        time.sleep(0.015)

    release_camera()

@app.route("/")
def index():
    return render_template("index.html")

@app.route("/api/toggle_camera", methods=["POST"])
def toggle_camera():
    global camera_enabled
    if camera_enabled:
        camera_enabled = False
        release_camera()
    else:
        init_camera()
        camera_enabled = True
        
    return jsonify({"camera_enabled": camera_enabled})

@app.route("/api/telemetry_stream")
def telemetry_stream():
    def event_generator():
        while is_running:
            time.sleep(0.02)
            data = latest_telemetry.copy()
            yield f"data: {json.dumps(data)}\n\n"

    return Response(event_generator(), mimetype="text/event-stream")

def create_placeholder_frame():
    img = np.zeros((240, 320, 3), dtype=np.uint8)
    img[:] = (18, 12, 7)
    cv2.putText(img, "CAMERA IS OFF", (75, 110),
                cv2.FONT_HERSHEY_SIMPLEX, 0.65, (100, 116, 139), 2, cv2.LINE_AA)
    cv2.putText(img, "Click 'Turn Camera ON'", (55, 145),
                cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 243, 255), 1, cv2.LINE_AA)
    ret, buffer = cv2.imencode('.jpg', img, [cv2.IMWRITE_JPEG_QUALITY, 80])
    return buffer.tobytes()

def generate_video_stream():
    global latest_annotated_frame, camera_enabled
    placeholder = create_placeholder_frame()

    while is_running:
        if not camera_enabled:
            yield (b'--frame\r\nContent-Type: image/jpeg\r\n\r\n' + placeholder + b'\r\n')
            time.sleep(0.2)
            continue

        frame_to_send = None
        with camera_lock:
            if latest_annotated_frame is not None:
                frame_to_send = latest_annotated_frame.copy()

        if frame_to_send is not None:
            hud_view = cv2.resize(frame_to_send, (320, 240))
            ret, buffer = cv2.imencode('.jpg', hud_view, [cv2.IMWRITE_JPEG_QUALITY, 80])
            if ret:
                frame_bytes = buffer.tobytes()
                yield (b'--frame\r\nContent-Type: image/jpeg\r\n\r\n' + frame_bytes + b'\r\n')
        time.sleep(0.033)

@app.route("/video_feed")
def video_feed():
    return Response(generate_video_stream(),
                    mimetype='multipart/x-mixed-replace; boundary=frame')

@app.route("/api/save_note", methods=["POST"])
def save_note():
    try:
        data = request.get_json()
        image_data = data.get("image_base64", "")
        if not image_data:
            return jsonify({"success": False, "error": "No image data"}), 400

        if "," in image_data:
            image_data = image_data.split(",")[1]

        filename = f"airscribe_canvas_{int(time.time())}.png"
        filepath = os.path.join(SAVED_DIR, filename)

        with open(filepath, "wb") as f:
            f.write(base64.b64decode(image_data))

        return jsonify({
            "success": True,
            "filename": filename,
            "message": f"Saved {filename}"
        })
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500

@socketio.on("connect")
def handle_connect():
    emit("connection_ack", {"status": "connected", "time": time.time()})

if __name__ == "__main__":
    vision_thread = threading.Thread(target=camera_vision_worker, daemon=True)
    vision_thread.start()

    print("\n" + "="*60)
    print(" ✦ AirScribe Running on http://127.0.0.1:5001")
    print("="*60 + "\n")

    socketio.run(app, host="127.0.0.1", port=5001, debug=False)
