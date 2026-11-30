/**
 * AirScribe • Touchless In-Air Gesture Smartboard
 * - ✌️ Index + Middle Fingers Up = Blackboard Duster (Local Rub Erase)
 * - 👐 Both Hands Open Palms = Vanish Everything (Wipe All)
 * - ✍️ Freehand Pen (No Auto-Snapping)
 * - 📐 Shapes Mode (Multi-Shape Recognition: Circle, Rect, Triangle, Line, Arrow)
 * - 🤏 Pinch or ☝️ Index Finger Trigger
 */

// App State
let activeTool = 'pen'; // 'pen' | 'shapes' | 'eraser'
let selectedShapeType = 'auto'; // 'auto' | 'circle' | 'rect' | 'triangle' | 'line' | 'arrow'
let writingTrigger = 'pinch'; // 'pinch' | 'index'

let activeGestureMode = 'IDLE';
let brushColor = '#00f3ff';
let brushThickness = 6;
let cameraEnabled = false;

// History & Stroke Management
const MAX_HISTORY = 30;
let undoStack = [];
let redoStack = [];
let currentStrokePoints = [];
let isDrawingStroke = false;
let prevPoint = null;

// Audio Synthesizer
let audioCtx = null;
function initAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
}

function playSound(type) {
  try {
    initAudio();
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);

    const now = audioCtx.currentTime;
    if (type === 'pen_down') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.05);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.linearRampToValueAtTime(0.01, now + 0.05);
      osc.start(now);
      osc.stop(now + 0.05);
    } else if (type === 'eraser') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now);
      gain.gain.setValueAtTime(0.03, now);
      gain.gain.linearRampToValueAtTime(0.005, now + 0.05);
      osc.start(now);
      osc.stop(now + 0.05);
    } else if (type === 'undo') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(600, now);
      osc.frequency.exponentialRampToValueAtTime(300, now + 0.12);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.linearRampToValueAtTime(0.01, now + 0.12);
      osc.start(now);
      osc.stop(now + 0.12);
    } else if (type === 'shape_snap') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.1);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.linearRampToValueAtTime(0.01, now + 0.1);
      osc.start(now);
      osc.stop(now + 0.1);
    } else if (type === 'vanish_all') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.4);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.linearRampToValueAtTime(0.01, now + 0.4);
      osc.start(now);
      osc.stop(now + 0.4);
    }
  } catch (e) {}
}

// DOM Elements
const drawingCanvas = document.getElementById('drawingCanvas');
const drawingCtx = drawingCanvas.getContext('2d');

const stylusCursor = document.getElementById('stylusCursor');
const fistEraserCursor = document.getElementById('fistEraserCursor');
const coordsDisplay = document.getElementById('coordsDisplay');
const handStatus = document.getElementById('handStatus');
const hudGesturePill = document.getElementById('hudGesturePill');
const fpsCounter = document.getElementById('fpsCounter');
const activeModeLabel = document.getElementById('activeModeLabel');
const welcomeBanner = document.getElementById('welcomeBanner');
const toastNotification = document.getElementById('toastNotification');
const btnCameraToggle = document.getElementById('btnCameraToggle');
const btnHudCameraAction = document.getElementById('btnHudCameraAction');
const cameraBtnIcon = document.getElementById('cameraBtnIcon');
const cameraBtnLabel = document.getElementById('cameraBtnLabel');
const cameraStream = document.getElementById('cameraStream');
const recDot = document.getElementById('recDot');
const telemetryDot = document.getElementById('telemetryDot');
const aiStatusBadge = document.getElementById('aiStatusBadge');
const swipeActionBanner = document.getElementById('swipeActionBanner');

// Tools & Shapes sub-bar
const btnToolPen = document.getElementById('btnToolPen');
const btnToolShapes = document.getElementById('btnToolShapes');
const btnToolEraser = document.getElementById('btnToolEraser');
const shapeSubBar = document.getElementById('shapeSubBar');
const btnTriggerToggle = document.getElementById('btnTriggerToggle');

function dismissWelcome() {
  if (welcomeBanner) {
    welcomeBanner.style.opacity = '0';
    setTimeout(() => { welcomeBanner.style.display = 'none'; }, 300);
  }
}

function startCameraFromBanner() {
  dismissWelcome();
  if (!cameraEnabled) {
    toggleCamera();
  }
}

function resizeCanvas() {
  const wbRect = drawingCanvas.parentElement.getBoundingClientRect();
  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = drawingCanvas.width;
  tempCanvas.height = drawingCanvas.height;
  const tempCtx = tempCanvas.getContext('2d');
  tempCtx.drawImage(drawingCanvas, 0, 0);

  drawingCanvas.width = wbRect.width;
  drawingCanvas.height = wbRect.height;
  drawingCtx.drawImage(tempCanvas, 0, 0);
}
window.addEventListener('resize', resizeCanvas);

// --------------------------------------------------------------------------
// 1. TOOL & SHAPE SELECTION
// --------------------------------------------------------------------------
function selectTool(tool) {
  activeTool = tool;
  [btnToolPen, btnToolShapes, btnToolEraser].forEach(b => b?.classList.remove('active'));
  
  if (tool === 'pen') {
    btnToolPen?.classList.add('active');
    shapeSubBar?.classList.add('hidden');
    showBannerNotice('✍️ Freehand Pen (No Shape Snapping)');
    toastNotification.innerText = 'Freehand Pen Active';
  } else if (tool === 'shapes') {
    btnToolShapes?.classList.add('active');
    shapeSubBar?.classList.remove('hidden');
    showBannerNotice('📐 Shape Mode Active');
    toastNotification.innerText = 'Shape Mode: Draw Shapes Easily';
  } else if (tool === 'eraser') {
    btnToolEraser?.classList.add('active');
    shapeSubBar?.classList.add('hidden');
    showBannerNotice('🧽 Eraser Tool Active');
    toastNotification.innerText = 'Eraser Active';
  }
}

function selectShapeType(type, btn) {
  selectedShapeType = type;
  document.querySelectorAll('#shapeSubBar .shape-pill').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');

  const names = {
    'auto': '🔄 Auto-Detect All Shapes',
    'circle': '⭕ Circle',
    'rect': '◻️ Rectangle',
    'triangle': '🔺 Triangle',
    'line': '📏 Straight Line',
    'arrow': '➡️ Arrow'
  };
  showBannerNotice(`Target Shape: ${names[type] || type}`);
}

function toggleWritingTrigger() {
  writingTrigger = (writingTrigger === 'pinch') ? 'index' : 'pinch';
  if (btnTriggerToggle) {
    if (writingTrigger === 'pinch') {
      btnTriggerToggle.innerHTML = '<span>Trigger:</span> 🤏 Pinch';
      showBannerNotice('🤏 Trigger: Pinch Thumb + Index to Write');
    } else {
      btnTriggerToggle.innerHTML = '<span>Trigger:</span> ☝️ Index Finger';
      showBannerNotice('☝️ Trigger: Index Finger UP to Write');
    }
  }
}

// --------------------------------------------------------------------------
// 2. UNDO / REDO STATE MANAGEMENT
// --------------------------------------------------------------------------
function saveCanvasState() {
  if (undoStack.length >= MAX_HISTORY) {
    undoStack.shift();
  }
  undoStack.push(drawingCtx.getImageData(0, 0, drawingCanvas.width, drawingCanvas.height));
  redoStack = [];
}

function undoAction() {
  if (undoStack.length === 0) {
    showBannerNotice('⚠️ Nothing to Undo');
    return;
  }
  redoStack.push(drawingCtx.getImageData(0, 0, drawingCanvas.width, drawingCanvas.height));
  const prevState = undoStack.pop();
  drawingCtx.putImageData(prevState, 0, 0);
  playSound('undo');
  showBannerNotice('↩️ IN-AIR UNDO (SWIPE LEFT)');
}

function redoAction() {
  if (redoStack.length === 0) {
    showBannerNotice('⚠️ Nothing to Redo');
    return;
  }
  undoStack.push(drawingCtx.getImageData(0, 0, drawingCanvas.width, drawingCanvas.height));
  const nextState = redoStack.pop();
  drawingCtx.putImageData(nextState, 0, 0);
  playSound('undo');
  showBannerNotice('↪️ IN-AIR REDO (SWIPE RIGHT)');
}

function showBannerNotice(text) {
  if (!swipeActionBanner) return;
  swipeActionBanner.innerHTML = `<span>${text}</span>`;
  swipeActionBanner.classList.add('visible');
  setTimeout(() => {
    swipeActionBanner.classList.remove('visible');
  }, 850);
}

// --------------------------------------------------------------------------
// 3. CAMERA TOGGLE & CONTROLS
// --------------------------------------------------------------------------
async function toggleCamera() {
  initAudio();
  try {
    const res = await fetch('/api/toggle_camera', { method: 'POST' });
    const data = await res.json();
    cameraEnabled = data.camera_enabled;
    updateCameraUI(cameraEnabled);
    dismissWelcome();
  } catch (e) {
    console.error('Camera toggle error:', e);
  }
}

function updateCameraUI(enabled) {
  if (enabled) {
    btnCameraToggle.className = 'camera-toggle-btn active';
    cameraBtnIcon.innerText = '🚫';
    cameraBtnLabel.innerText = 'Turn Camera OFF';

    if (btnHudCameraAction) {
      btnHudCameraAction.className = 'hud-camera-btn stop';
      btnHudCameraAction.innerHTML = '<span>🚫</span> Turn Camera OFF';
    }

    if (recDot) recDot.className = 'rec-dot';
    if (telemetryDot) telemetryDot.className = 'status-dot online';
    if (aiStatusBadge) {
      aiStatusBadge.className = 'badge-pill ai-pulse';
      aiStatusBadge.innerText = 'AI ACTIVE';
    }
    toastNotification.innerText = 'Camera Ready';
    if (cameraStream) cameraStream.src = '/video_feed?t=' + Date.now();
  } else {
    btnCameraToggle.className = 'camera-toggle-btn disabled';
    cameraBtnIcon.innerText = '📷';
    cameraBtnLabel.innerText = 'Turn Camera ON';

    if (btnHudCameraAction) {
      btnHudCameraAction.className = 'hud-camera-btn';
      btnHudCameraAction.innerHTML = '<span>📷</span> Turn Camera ON';
    }

    if (recDot) recDot.className = 'rec-dot off';
    if (telemetryDot) telemetryDot.className = 'status-dot standby';
    if (aiStatusBadge) {
      aiStatusBadge.className = 'badge-pill';
      aiStatusBadge.innerText = 'STANDBY';
    }
    if (activeModeLabel) {
      activeModeLabel.className = 'mode-badge idle';
      activeModeLabel.innerText = 'CAMERA IS OFF';
    }
    if (hudGesturePill) {
      hudGesturePill.className = 'gesture-pill idle';
      hudGesturePill.innerText = 'OFF';
    }
    if (handStatus) handStatus.innerText = 'Camera: OFF';
    if (coordsDisplay) coordsDisplay.innerText = 'X: 0.00 | Y: 0.00';
    if (fpsCounter) fpsCounter.innerText = '0.0 FPS';

    toastNotification.innerText = 'Camera OFF • Click "Turn Camera ON"';
    stylusCursor.style.display = 'none';
    fistEraserCursor.style.display = 'none';
    prevPoint = null;
    isDrawingStroke = false;
  }
}

// --------------------------------------------------------------------------
// 4. SSE TELEMETRY STREAM
// --------------------------------------------------------------------------
let eventSource = null;

function setupTelemetryStream() {
  if (eventSource) {
    eventSource.close();
  }

  eventSource = new EventSource('/api/telemetry_stream');
  eventSource.onopen = () => console.log('[AirScribe] Telemetry Stream Active.');
  eventSource.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      processTelemetry(data);
    } catch (e) {}
  };
}

// --------------------------------------------------------------------------
// 5. MAIN GESTURE & DRAWING ENGINE
// --------------------------------------------------------------------------
function processTelemetry(data) {
  if (!data.camera_enabled) return;

  if (data.hand_detected && welcomeBanner && welcomeBanner.style.display !== 'none') {
    dismissWelcome();
  }

  if (fpsCounter && data.fps !== undefined) fpsCounter.innerText = `${data.fps} FPS`;
  if (coordsDisplay) coordsDisplay.innerText = `X: ${(data.x).toFixed(2)} | Y: ${(data.y).toFixed(2)}`;
  if (handStatus) handStatus.innerText = data.hand_detected ? 'Hand: Tracked' : 'Hand: Scanning...';

  const canvasX = data.x * drawingCanvas.width;
  const canvasY = data.y * drawingCanvas.height;

  checkFloatingColorDock(canvasX, canvasY);

  // In-Air Swipe Triggers (Undo / Redo)
  if (data.swipe) {
    if (data.swipe === 'LEFT') undoAction();
    else if (data.swipe === 'RIGHT') redoAction();
  }

  // =========================================================================
  // GESTURE 1: DUAL-HAND "VANISH ALL" (UNCHANGED)
  // Both hands open palms forward -> Wipes entire board instantly!
  // =========================================================================
  if (data.mode === 'VANISH_ALL' || data.clear_all) {
    if (isDrawingStroke) finalizeStroke();
    triggerVanishAllEffect();
    return;
  }

  // =========================================================================
  // GESTURE 2: USER REQUESTED SINGLE-HAND ERASER:
  // LIFTING INDEX + MIDDLE FINGER (✌️ 2 Fingers) = LOCAL DUSTER ERASER!
  // =========================================================================
  const isTwoFingerErase = data.two_fingers_erase || data.mode === 'ERASER' || activeTool === 'eraser';

  if (isTwoFingerErase && data.hand_detected) {
    if (isDrawingStroke) finalizeStroke();

    stylusCursor.style.display = 'none';
    fistEraserCursor.style.display = 'block';
    fistEraserCursor.style.left = `${canvasX}px`;
    fistEraserCursor.style.top = `${canvasY}px`;

    saveCanvasStateDebounced();
    const eraserRadius = 38;
    drawingCtx.save();
    drawingCtx.globalCompositeOperation = 'destination-out';
    drawingCtx.beginPath();
    drawingCtx.arc(canvasX, canvasY, eraserRadius, 0, Math.PI * 2);
    drawingCtx.fill();
    drawingCtx.restore();

    playSound('eraser');
    handleGestureState('ERASER');
    prevPoint = null;
    return;
  } else {
    fistEraserCursor.style.display = 'none';
  }

  // =========================================================================
  // GESTURE 3: WRITING (PEN OR SHAPE)
  // =========================================================================
  if (data.hand_detected) {
    stylusCursor.style.display = 'block';
    stylusCursor.style.left = `${canvasX}px`;
    stylusCursor.style.top = `${canvasY}px`;

    let shouldDraw = false;
    if (writingTrigger === 'pinch') {
      shouldDraw = data.is_pinching && !data.two_fingers_erase;
    } else {
      // 1 Finger alone (Index up, middle down)
      shouldDraw = data.index_finger_up && !data.middle_finger_up;
    }

    if (shouldDraw) {
      stylusCursor.classList.add('drawing');
      handleGestureState('DRAW');

      if (!isDrawingStroke) {
        saveCanvasState();
        isDrawingStroke = true;
        currentStrokePoints = [{ x: canvasX, y: canvasY }];
        prevPoint = { x: canvasX, y: canvasY };
        playSound('pen_down');
      } else {
        currentStrokePoints.push({ x: canvasX, y: canvasY });

        drawingCtx.beginPath();
        drawingCtx.strokeStyle = brushColor;
        drawingCtx.lineWidth = brushThickness;
        drawingCtx.lineCap = 'round';
        drawingCtx.lineJoin = 'round';
        drawingCtx.shadowColor = brushColor;
        drawingCtx.shadowBlur = 6;

        const p1 = prevPoint;
        const p2 = { x: canvasX, y: canvasY };
        const midPoint = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };

        drawingCtx.moveTo(p1.x, p1.y);
        drawingCtx.quadraticCurveTo(p1.x, p1.y, midPoint.x, midPoint.y);
        drawingCtx.stroke();

        prevPoint = midPoint;
      }
    } else {
      stylusCursor.classList.remove('drawing');
      handleGestureState('HOVER');
      if (isDrawingStroke) {
        finalizeStroke();
      }
      prevPoint = null;
    }
  } else {
    stylusCursor.style.display = 'none';
    if (isDrawingStroke) {
      finalizeStroke();
    }
    prevPoint = null;
    handleGestureState('IDLE');
  }
}

// Finalize stroke: Snaps shapes ONLY if in 'shapes' tool
function finalizeStroke() {
  isDrawingStroke = false;
  if (activeTool === 'shapes' && currentStrokePoints.length >= 6) {
    recognizeAndSnapMultiShape(currentStrokePoints);
  }
  currentStrokePoints = [];
}

function triggerVanishAllEffect() {
  saveCanvasState();
  playSound('vanish_all');

  const stage = document.getElementById('whiteboardStage');
  if (stage) {
    stage.classList.add('vanish-flash');
    setTimeout(() => { stage.classList.remove('vanish-flash'); }, 600);
  }

  drawingCtx.clearRect(0, 0, drawingCanvas.width, drawingCanvas.height);
  toastNotification.innerText = '✨ Everything Vanished! (Both Hands Open)';
  showBannerNotice('✨ EVERYTHING VANISHED! (BOTH HANDS OPEN)');
  prevPoint = null;
  isDrawingStroke = false;
  currentStrokePoints = [];
}

let lastStateSaveTime = 0;
function saveCanvasStateDebounced() {
  const now = Date.now();
  if (now - lastStateSaveTime > 600) {
    saveCanvasState();
    lastStateSaveTime = now;
  }
}

// --------------------------------------------------------------------------
// 6. MULTI-SHAPE RECOGNITION (Circle, Rect, Triangle, Line, Arrow)
// --------------------------------------------------------------------------
function recognizeAndSnapMultiShape(pts) {
  if (pts.length < 6) return;

  const startPt = pts[0];
  const endPt = pts[pts.length - 1];
  const startEndDist = Math.hypot(endPt.x - startPt.x, endPt.y - startPt.y);

  let totalPathLength = 0;
  for (let i = 1; i < pts.length; i++) {
    totalPathLength += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  if (totalPathLength < 35) return;

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  pts.forEach(p => {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  });
  const bbWidth = maxX - minX;
  const bbHeight = maxY - minY;
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const isClosedLoop = (startEndDist / totalPathLength) < 0.35;

  // Restore state before rough stroke so we can draw clean vector shape
  if (undoStack.length > 0) {
    drawingCtx.putImageData(undoStack[undoStack.length - 1], 0, 0);
  }

  drawingCtx.beginPath();
  drawingCtx.strokeStyle = brushColor;
  drawingCtx.lineWidth = brushThickness;
  drawingCtx.lineCap = 'round';
  drawingCtx.lineJoin = 'round';
  drawingCtx.shadowColor = brushColor;
  drawingCtx.shadowBlur = 6;

  // -------------------------------------------------------------
  // A. EXPLICIT SHAPE SELECTED (Foolproof User Selection)
  // -------------------------------------------------------------
  if (selectedShapeType === 'circle') {
    const radius = Math.max(bbWidth, bbHeight) / 2;
    drawingCtx.arc(centerX, centerY, radius, 0, Math.PI * 2);
    drawingCtx.stroke();
    playSound('shape_snap');
    showBannerNotice('⭕ Perfect Circle');
    return;
  } else if (selectedShapeType === 'rect') {
    drawingCtx.roundRect(minX, minY, bbWidth, bbHeight, 6);
    drawingCtx.stroke();
    playSound('shape_snap');
    showBannerNotice('◻️ Perfect Rectangle');
    return;
  } else if (selectedShapeType === 'triangle') {
    drawTriangle(minX, minY, bbWidth, bbHeight);
    playSound('shape_snap');
    showBannerNotice('🔺 Perfect Triangle');
    return;
  } else if (selectedShapeType === 'line') {
    drawingCtx.moveTo(startPt.x, startPt.y);
    drawingCtx.lineTo(endPt.x, endPt.y);
    drawingCtx.stroke();
    playSound('shape_snap');
    showBannerNotice('📏 Straight Line');
    return;
  } else if (selectedShapeType === 'arrow') {
    drawArrow(startPt.x, startPt.y, endPt.x, endPt.y);
    playSound('shape_snap');
    showBannerNotice('➡️ Vector Arrow');
    return;
  }

  // -------------------------------------------------------------
  // B. AUTO-DETECT MODE (Classify between Circle, Rect, Triangle, Line)
  // -------------------------------------------------------------
  // 1. Straight Line or Arrow Check
  if (!isClosedLoop && (startEndDist / totalPathLength > 0.82)) {
    drawingCtx.moveTo(startPt.x, startPt.y);
    drawingCtx.lineTo(endPt.x, endPt.y);
    drawingCtx.stroke();
    playSound('shape_snap');
    showBannerNotice('📏 Snapped to Line');
    return;
  }

  // 2. Closed Loop: Calculate Circular Variance vs. Corner Count
  if (isClosedLoop) {
    const radius = (bbWidth + bbHeight) / 4;
    let radialVariance = 0;
    pts.forEach(p => {
      const d = Math.hypot(p.x - centerX, p.y - centerY);
      radialVariance += Math.abs(d - radius);
    });
    const avgRadialVariance = radialVariance / pts.length;
    const circularity = avgRadialVariance / Math.max(1, radius);

    // If circularity is high (low variance) -> Circle!
    if (circularity < 0.24) {
      drawingCtx.arc(centerX, centerY, radius, 0, Math.PI * 2);
      drawingCtx.stroke();
      playSound('shape_snap');
      showBannerNotice('⭕ Snapped to Circle');
      return;
    }

    // Simplify polygon with RDP algorithm to count corners
    const simplified = rdpSimplify(pts, 18);
    const numCorners = simplified.length - 1; // last point meets first

    if (numCorners === 3) {
      // Triangle!
      drawTriangle(minX, minY, bbWidth, bbHeight);
      playSound('shape_snap');
      showBannerNotice('🔺 Snapped to Triangle');
      return;
    } else {
      // Rectangle / Quad
      drawingCtx.roundRect(minX, minY, bbWidth, bbHeight, 6);
      drawingCtx.stroke();
      playSound('shape_snap');
      showBannerNotice('◻️ Snapped to Rectangle');
      return;
    }
  }

  // Default fallback if not recognized
  drawingCtx.moveTo(startPt.x, startPt.y);
  drawingCtx.lineTo(endPt.x, endPt.y);
  drawingCtx.stroke();
}

function drawTriangle(x, y, w, h) {
  drawingCtx.moveTo(x + w / 2, y);
  drawingCtx.lineTo(x + w, y + h);
  drawingCtx.lineTo(x, y + h);
  drawingCtx.closePath();
  drawingCtx.stroke();
}

function drawArrow(fromx, fromy, tox, toy) {
  const headlen = 16;
  const angle = Math.atan2(toy - fromy, tox - fromx);
  drawingCtx.moveTo(fromx, fromy);
  drawingCtx.lineTo(tox, toy);
  drawingCtx.lineTo(tox - headlen * Math.cos(angle - Math.PI / 6), toy - headlen * Math.sin(angle - Math.PI / 6));
  drawingCtx.moveTo(tox, toy);
  drawingCtx.lineTo(tox - headlen * Math.cos(angle + Math.PI / 6), toy - headlen * Math.sin(angle + Math.PI / 6));
  drawingCtx.stroke();
}

// Ramer-Douglas-Peucker Polyline Simplification
function rdpSimplify(points, epsilon) {
  if (points.length <= 2) return points;
  let dmax = 0, index = 0;
  const p1 = points[0], p2 = points[points.length - 1];

  for (let i = 1; i < points.length - 1; i++) {
    const d = perpDist(points[i], p1, p2);
    if (d > dmax) { dmax = d; index = i; }
  }

  if (dmax > epsilon) {
    const rec1 = rdpSimplify(points.slice(0, index + 1), epsilon);
    const rec2 = rdpSimplify(points.slice(index), epsilon);
    return rec1.slice(0, rec1.length - 1).concat(rec2);
  }
  return [p1, p2];
}

function perpDist(pt, lineStart, lineEnd) {
  const dx = lineEnd.x - lineStart.x;
  const dy = lineEnd.y - lineStart.y;
  const lineLen = Math.hypot(dx, dy);
  if (lineLen === 0) return Math.hypot(pt.x - lineStart.x, pt.y - lineStart.y);
  return Math.abs(dy * pt.x - dx * pt.y + lineEnd.x * lineStart.y - lineEnd.y * lineStart.x) / lineLen;
}

// --------------------------------------------------------------------------
// 7. FLOATING COLOR DOCK
// --------------------------------------------------------------------------
let lastColorSwitchTime = 0;
function checkFloatingColorDock(x, y) {
  const dock = document.getElementById('floatingColorDock');
  if (!dock) return;

  const rect = dock.getBoundingClientRect();
  const canvasRect = drawingCanvas.getBoundingClientRect();
  const dockLeft = rect.left - canvasRect.left;
  const dockRight = rect.right - canvasRect.left;
  const dockTop = rect.top - canvasRect.top;
  const dockBottom = rect.bottom - canvasRect.top;

  if (x >= dockLeft && x <= dockRight && y >= dockTop - 10 && y <= dockBottom + 10) {
    const swatches = dock.querySelectorAll('.dock-swatch');
    swatches.forEach(swatch => {
      const sRect = swatch.getBoundingClientRect();
      const sLeft = sRect.left - canvasRect.left;
      const sRight = sRect.right - canvasRect.left;
      const sTop = sRect.top - canvasRect.top;
      const sBottom = sRect.bottom - canvasRect.top;

      if (x >= sLeft && x <= sRight && y >= sTop && y <= sBottom) {
        swatch.classList.add('hover-focus');
        const now = Date.now();
        if (now - lastColorSwitchTime > 750) {
          const newColor = swatch.getAttribute('data-color');
          if (newColor && newColor !== brushColor) {
            setBrushColor(newColor);
            playSound('pen_down');
            showBannerNotice(`🎨 Switched to ${swatch.title}`);
            lastColorSwitchTime = now;
          }
        }
      } else {
        swatch.classList.remove('hover-focus');
      }
    });
  }
}

function setBrushColor(color) {
  brushColor = color;
  document.querySelectorAll('.dock-swatch, .color-swatch').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-color') === color);
  });
  if (stylusCursor) {
    stylusCursor.style.borderColor = color;
    stylusCursor.style.boxShadow = `0 0 16px ${color}`;
    stylusCursor.querySelector('.stylus-tip').style.backgroundColor = color;
  }
}

function updateBrushThickness(val) {
  brushThickness = parseInt(val, 10);
  document.getElementById('brushThicknessDisplay').innerText = `${val}px`;
}

function clearCurrentCanvas() {
  saveCanvasState();
  playSound('eraser');
  drawingCtx.clearRect(0, 0, drawingCanvas.width, drawingCanvas.height);
  toastNotification.innerText = 'Canvas Cleared';
  showBannerNotice('🗑️ Canvas Cleared');
}

function clearCanvasAction() {
  initAudio();
  clearCurrentCanvas();
}

function handleGestureState(mode) {
  if (activeGestureMode === mode) return;
  activeGestureMode = mode;

  if (hudGesturePill) {
    hudGesturePill.className = `gesture-pill ${mode.toLowerCase()}`;
    hudGesturePill.innerText = mode;
  }

  if (activeModeLabel) {
    if (mode === 'DRAW') {
      activeModeLabel.className = 'mode-badge draw';
      activeModeLabel.innerText = (writingTrigger === 'pinch') ? '✍️ PINCH: WRITING IN AIR' : '✍️ 1 FINGER: WRITING IN AIR';
    } else if (mode === 'HOVER') {
      activeModeLabel.className = 'mode-badge hover';
      activeModeLabel.innerText = '🎯 HOVER / AIMING';
    } else if (mode === 'ERASER') {
      activeModeLabel.className = 'mode-badge erase';
      activeModeLabel.innerText = '✌️ 2 FINGERS: RUB ERASER';
    } else if (mode === 'VANISH_ALL') {
      activeModeLabel.className = 'mode-badge erase';
      activeModeLabel.innerText = '✨ BOTH HANDS: VANISH ALL';
    } else {
      activeModeLabel.className = 'mode-badge idle';
      activeModeLabel.innerText = '🖐️ SCANNING FOR HAND';
    }
  }

  document.querySelectorAll('.gesture-row').forEach(row => row.classList.remove('active'));
  if (mode === 'DRAW') document.getElementById('gestureItemDraw')?.classList.add('active');
  else if (mode === 'HOVER') document.getElementById('gestureItemHover')?.classList.add('active');
  else if (mode === 'ERASER') document.getElementById('gestureItemErase')?.classList.add('active');
  else if (mode === 'VANISH_ALL') document.getElementById('gestureItemVanish')?.classList.add('active');
}

async function saveSnapshot() {
  initAudio();
  const base64Image = drawingCanvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.download = `airscribe_notes_${Date.now()}.png`;
  a.href = base64Image;
  a.click();

  try {
    const res = await fetch('/api/save_note', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image_base64: base64Image })
    });
    const result = await res.json();
    if (result.success) {
      toastNotification.innerText = 'Saved: ' + result.filename;
      showBannerNotice('💾 Saved Snapshot PNG');
    }
  } catch (err) {}
}

// Mouse Fallback
let isMouseDown = false;
drawingCanvas.addEventListener('mousedown', (e) => {
  initAudio();
  saveCanvasState();
  isMouseDown = true;
  const rect = drawingCanvas.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;
  prevPoint = { x, y };
  currentStrokePoints = [{ x, y }];
});

window.addEventListener('mouseup', () => {
  if (isMouseDown) finalizeStroke();
  isMouseDown = false;
  prevPoint = null;
});

drawingCanvas.addEventListener('mousemove', (e) => {
  if (!isMouseDown) return;
  const rect = drawingCanvas.getBoundingClientRect();
  const curX = e.clientX - rect.left;
  const curY = e.clientY - rect.top;

  currentStrokePoints.push({ x: curX, y: curY });

  drawingCtx.beginPath();
  drawingCtx.moveTo(prevPoint.x, prevPoint.y);
  drawingCtx.lineTo(curX, curY);
  drawingCtx.strokeStyle = brushColor;
  drawingCtx.lineWidth = brushThickness;
  drawingCtx.lineCap = 'round';
  drawingCtx.lineJoin = 'round';
  drawingCtx.shadowColor = brushColor;
  drawingCtx.shadowBlur = 6;
  drawingCtx.stroke();

  prevPoint = { x: curX, y: curY };
});

function handleStreamError(img) {
  if (cameraEnabled) {
    setTimeout(() => { img.src = '/video_feed?t=' + Date.now(); }, 1000);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  resizeCanvas();
  setupTelemetryStream();
  saveCanvasState();
});
