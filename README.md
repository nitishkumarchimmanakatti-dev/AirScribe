# ✦ AirScribe: Virtual Stylus & Computer Vision Smartboard

AirScribe is a touchless in-air smartboard powered by computer vision (MediaPipe LiteRT & OpenCV) and a high-performance web interface (HTML5 Canvas, CSS Grid/Glassmorphism, and Python Flask).

---

## 🌟 The 5 Advanced Creative Features

### 1. 🤏 Pinch-to-Write Virtual Stylus (Pen Up / Pen Down)
* **The Problem Solved:** Writing with an open index finger forced continuous ink lines, connecting every word into an unreadable streak.
* **The Solution:** Holding an imaginary pen between your **Thumb and Index finger**:
  * **Pinch (Thumb & Index touch):** **Pen Down** — ink flows smoothly on the canvas.
  * **Unpinch (Fingers apart):** **Pen Up** — moves the hovering targeting cursor without drawing ink. You can cross 't's, dot 'i's, and leave spaces between letters naturally.

### 2. ✌️ 2-Finger Local Duster & 👐 Dual-Hand Board Vanish
* **Local Duster (✌️ Index + Middle Fingers Up):** Rubs to erase only the specific area or mistake under your fingers like a physical blackboard duster.
* **Instant Vanish-All (👐 Open Both Hands Simultaneously):** Flashes a sci-fi ripple and instantly clears the entire board clean in one second.

### 3. 📐 Dedicated Shape Mode & Geometric Snapping
* To prevent accidental shape conversion while handwriting words, shapes have their own dedicated **`[ 📐 Shapes ]`** mode with an explicit sub-picker:
  * **🔄 Auto:** Intelligently classifies strokes into Circles, Triangles, or Rectangles.
  * **⭕ Circle:** Snaps into perfect circles.
  * **🔺 Triangle:** Snaps into sharp 3-sided polygons.
  * **◻️ Rectangle:** Snaps into crisp 4-sided boxes.
  * **📏 Line & ➡️ Arrow:** Perfect straight lines and directional arrows.
* In **`[ ✍️ Pen ]`** mode, shape snapping is 100% disabled so your handwriting never turns into shapes.

### 4. ↩️ In-Air Swipe Undo & Redo (Ctrl + Z)
* Made a mistake while writing? A quick **wave of your hand to the left** undoes the last stroke!
* Waving your hand to the right redoes it. 
* Works both in mid-air and via the top toolbar buttons.

### 5. 🎨 Floating In-Air Color Dock
* An interactive floating palette at the top of the canvas displays 6 vibrant neon colors.
* Move your hand to the top of the screen and hover or pinch over any color swatch to switch ink colors touch-free.

---

## 🖐️ Recognized In-Air Gestures Summary

| Gesture | Real-World Interaction | Action on Canvas |
| :--- | :--- | :--- |
| **✌️ 2 Fingers Up (Index + Middle)** | **Blackboard Duster** | Rubs to erase local spots under the fingers. |
| **👐 Open BOTH Hands** | **Vanish All** | Instantly wipes the entire board clean with a sci-fi ripple. |
| **✍️ 1 Finger or Pinch** | **Pen Down on Paper** | Writes smooth neon ink or draws shapes. |
| **✋ Open Hand (1 hand)** | **Pen Lifted in Air** | Hover & aim without drawing. |
| **👋 Swipe Hand Left** | **Undo** | Reverts the last stroke (`Ctrl + Z`). |
| **👋 Swipe Hand Right** | **Redo** | Restores the reverted stroke (`Ctrl + Y`). |

---

## 🚀 How to Run the Project

1. In your **Antigravity IDE terminal**:
   ```bash
   cd "/Users/nitishkumarbchimmanakatti/Documents/Projects/AirScribe"
   python3 app.py
   ```

2. Open **[http://127.0.0.1:5001](http://127.0.0.1:5001)** in your browser.

3. Click **"Turn Camera ON"** in the top bar to start your touchless workspace.
