import os
import time
import math
import cv2
import numpy as np
import mediapipe as mp
from mediapipe.tasks import python
from mediapipe.tasks.python import vision

class GestureEngine:
    def __init__(self, model_path=None):
        if model_path is None:
            base_dir = os.path.dirname(os.path.abspath(__file__))
            model_path = os.path.join(base_dir, "models", "hand_landmarker.task")
            
        base_options = python.BaseOptions(model_asset_path=model_path)
        options = vision.HandLandmarkerOptions(
            base_options=base_options,
            num_hands=2,
            min_hand_detection_confidence=0.55,
            min_hand_presence_confidence=0.55,
            min_tracking_confidence=0.55
        )
        self.detector = vision.HandLandmarker.create_from_options(options)
        
        # Adaptive smoothing variables
        self.smooth_x = None
        self.smooth_y = None
        
        # Pinch state with Hysteresis
        self.is_pinching = False
        
        # Dual-hand open palms "Vanish All" trigger
        self.both_palms_start = None
        self.last_vanish_time = 0
        self.vanish_cooldown = 1.2
        
        # Swipe tracking for Undo/Redo
        self.swipe_history = []
        self.last_swipe_time = 0
        self.swipe_cooldown = 0.85

    def dist(self, p1, p2):
        return math.hypot(p1.x - p2.x, p1.y - p2.y)

    def is_hand_open_palm(self, landmarks):
        wrist = landmarks[0]
        up_index = (self.dist(landmarks[8], wrist) > self.dist(landmarks[6], wrist)) and (landmarks[8].y < landmarks[6].y + 0.04)
        up_middle = (self.dist(landmarks[12], wrist) > self.dist(landmarks[10], wrist)) and (landmarks[12].y < landmarks[10].y + 0.04)
        up_ring = (self.dist(landmarks[16], wrist) > self.dist(landmarks[14], wrist)) and (landmarks[16].y < landmarks[14].y + 0.04)
        up_pinky = (self.dist(landmarks[20], wrist) > self.dist(landmarks[18], wrist)) and (landmarks[20].y < landmarks[18].y + 0.04)
        return (int(up_index) + int(up_middle) + int(up_ring) + int(up_pinky)) >= 4

    def process_frame(self, frame):
        flipped_frame = cv2.flip(frame, 1)
        h, w, _ = flipped_frame.shape

        rgb_frame = cv2.cvtColor(flipped_frame, cv2.COLOR_BGR2RGB)
        mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb_frame)

        result = self.detector.detect(mp_image)

        telemetry = {
            "mode": "IDLE",       # 'DRAW', 'HOVER', 'ERASER', 'VANISH_ALL', 'IDLE'
            "x": 0.5,
            "y": 0.5,
            "screen_x": int(w * 0.5),
            "screen_y": int(h * 0.5),
            "is_pinching": False,
            "index_finger_up": False,
            "middle_finger_up": False,
            "two_fingers_erase": False,
            "clear_all": False,
            "swipe": None,
            "hand_detected": False,
            "num_hands": 0
        }

        if not result.hand_landmarks or len(result.hand_landmarks) == 0:
            self.smooth_x = None
            self.smooth_y = None
            self.is_pinching = False
            self.swipe_history.clear()
            self.both_palms_start = None
            return telemetry, flipped_frame

        telemetry["hand_detected"] = True
        num_hands = len(result.hand_landmarks)
        telemetry["num_hands"] = num_hands

        # Draw hand skeletons for HUD
        connections = [
            (0, 1), (1, 2), (2, 3), (3, 4),
            (0, 5), (5, 6), (6, 7), (7, 8),
            (5, 9), (9, 10), (10, 11), (11, 12),
            (9, 13), (13, 14), (14, 15), (15, 16),
            (13, 17), (17, 18), (18, 19), (19, 20),
            (0, 17)
        ]
        
        for hand_lms in result.hand_landmarks:
            pixel_lms = [(int(lm.x * w), int(lm.y * h)) for lm in hand_lms]
            for p1_idx, p2_idx in connections:
                cv2.line(flipped_frame, pixel_lms[p1_idx], pixel_lms[p2_idx], (0, 240, 255), 2)
            for idx, (px, py) in enumerate(pixel_lms):
                color = (0, 255, 128) if idx in [4, 8, 12, 16, 20] else (255, 200, 0)
                cv2.circle(flipped_frame, (px, py), 4 if idx in [4, 8, 12, 16, 20] else 3, color, -1)

        current_time = time.time()

        # =========================================================================
        # 1. DUAL-HAND "VANISH ALL" GESTURE (UNMODIFIED)
        # Both hands open palms forward -> Wipes entire board instantly!
        # =========================================================================
        if num_hands >= 2:
            hand1_open = self.is_hand_open_palm(result.hand_landmarks[0])
            hand2_open = self.is_hand_open_palm(result.hand_landmarks[1])

            if hand1_open and hand2_open:
                if self.both_palms_start is None:
                    self.both_palms_start = current_time
                elif (current_time - self.both_palms_start > 0.35) and (current_time - self.last_vanish_time > self.vanish_cooldown):
                    telemetry["mode"] = "VANISH_ALL"
                    telemetry["clear_all"] = True
                    self.last_vanish_time = current_time
                    cv2.putText(flipped_frame, "VANISH ALL!", (20, 60),
                                cv2.FONT_HERSHEY_SIMPLEX, 0.9, (0, 0, 255), 3, cv2.LINE_AA)
                    return telemetry, flipped_frame
            else:
                self.both_palms_start = None
        else:
            self.both_palms_start = None

        # =========================================================================
        # 2. SINGLE-HAND LOGIC: 2 FINGERS UP = LOCAL ERASER
        # =========================================================================
        primary_hand = result.hand_landmarks[0]
        wrist = primary_hand[0]
        thumb_tip = primary_hand[4]
        index_tip = primary_hand[8]
        index_pip = primary_hand[6]
        middle_tip = primary_hand[12]
        middle_pip = primary_hand[10]
        ring_tip = primary_hand[16]
        ring_pip = primary_hand[14]
        pinky_tip = primary_hand[20]
        pinky_pip = primary_hand[18]
        middle_mcp = primary_hand[9]

        # Finger Up Evaluations
        index_up = (self.dist(index_tip, wrist) > self.dist(index_pip, wrist)) and (index_tip.y < index_pip.y + 0.04)
        middle_up = (self.dist(middle_tip, wrist) > self.dist(middle_pip, wrist)) and (middle_tip.y < middle_pip.y + 0.04)
        ring_up = (self.dist(ring_tip, wrist) > self.dist(ring_pip, wrist)) and (ring_tip.y < ring_pip.y + 0.04)
        pinky_up = (self.dist(pinky_tip, wrist) > self.dist(pinky_pip, wrist)) and (pinky_tip.y < pinky_pip.y + 0.04)

        telemetry["index_finger_up"] = bool(index_up)
        telemetry["middle_finger_up"] = bool(middle_up)

        # -----------------------------------------------------------------
        # USER REQUEST: Index + Middle finger UP (✌️ 2 Fingers) = LOCAL ERASER
        # -----------------------------------------------------------------
        two_fingers_erase = index_up and middle_up and (not ring_up) and (not pinky_up)
        telemetry["two_fingers_erase"] = bool(two_fingers_erase)

        # Pinch detection with Hysteresis
        palm_size = max(0.1, self.dist(wrist, middle_mcp))
        raw_pinch = self.dist(thumb_tip, index_tip) / palm_size

        if not self.is_pinching:
            if raw_pinch < 0.34:
                self.is_pinching = True
        else:
            if raw_pinch > 0.44:
                self.is_pinching = False

        telemetry["is_pinching"] = self.is_pinching

        # Target Coordinates Selection
        if two_fingers_erase:
            # Eraser centered between index tip and middle tip
            target_x = (index_tip.x + middle_tip.x) * 0.5
            target_y = (index_tip.y + middle_tip.y) * 0.5
        else:
            # Pen tip centered on index tip
            target_x = index_tip.x
            target_y = index_tip.y

        if self.smooth_x is None:
            self.smooth_x = target_x
            self.smooth_y = target_y
        else:
            movement_speed = math.hypot(target_x - self.smooth_x, target_y - self.smooth_y)
            alpha = min(0.65, max(0.35, movement_speed * 12.0))
            if movement_speed > 0.002:
                self.smooth_x = alpha * target_x + (1 - alpha) * self.smooth_x
                self.smooth_y = alpha * target_y + (1 - alpha) * self.smooth_y

        telemetry["x"] = round(self.smooth_x, 4)
        telemetry["y"] = round(self.smooth_y, 4)
        telemetry["screen_x"] = int(self.smooth_x * w)
        telemetry["screen_y"] = int(self.smooth_y * h)

        # Swipe detection for Undo/Redo
        self.swipe_history.append((wrist.x, current_time))
        self.swipe_history = [pt for pt in self.swipe_history if current_time - pt[1] <= 0.35]

        if len(self.swipe_history) >= 4 and (current_time - self.last_swipe_time > self.swipe_cooldown):
            dx = self.swipe_history[-1][0] - self.swipe_history[0][0]
            dt = self.swipe_history[-1][1] - self.swipe_history[0][1]
            if dt > 0.08:
                velocity = dx / dt
                if velocity > 1.4:
                    telemetry["swipe"] = "RIGHT"
                    self.last_swipe_time = current_time
                    self.swipe_history.clear()
                elif velocity < -1.4:
                    telemetry["swipe"] = "LEFT"
                    self.last_swipe_time = current_time
                    self.swipe_history.clear()

        # Mode Selection
        if two_fingers_erase:
            telemetry["mode"] = "ERASER"
        elif self.is_pinching:
            telemetry["mode"] = "DRAW"
        else:
            telemetry["mode"] = "HOVER"

        # Frame HUD Text
        mode_colors = {
            "DRAW": (0, 255, 0),
            "HOVER": (255, 200, 0),
            "ERASER": (0, 100, 255),
            "IDLE": (160, 160, 160)
        }
        color = mode_colors.get(telemetry["mode"], (200, 200, 200))
        cv2.putText(flipped_frame, f"MODE: {telemetry['mode']} | HANDS: {num_hands}", (15, 35),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.75, color, 2, cv2.LINE_AA)

        if telemetry["mode"] == "DRAW":
            cv2.circle(flipped_frame, (telemetry["screen_x"], telemetry["screen_y"]), 7, (0, 255, 0), -1)
            cv2.circle(flipped_frame, (telemetry["screen_x"], telemetry["screen_y"]), 14, (0, 255, 0), 2)
        elif telemetry["mode"] == "HOVER":
            cv2.circle(flipped_frame, (telemetry["screen_x"], telemetry["screen_y"]), 5, (255, 200, 0), -1)
        elif telemetry["mode"] == "ERASER":
            cv2.circle(flipped_frame, (telemetry["screen_x"], telemetry["screen_y"]), 32, (0, 100, 255), 2)

        return telemetry, flipped_frame
