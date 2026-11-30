#!/usr/bin/env bash

# AirScribe One-Click Startup Script
# Student: Nitishkumar B Chimmanakatti (USN: 2LB23AI025)
# Biluru Gurubasava Mahaswamiji Institute of Technology, Mudhol

echo "============================================================"
echo " ✦ Starting AirScribe Studio (Computer Vision + Web Engine) "
echo "============================================================"

# Navigate to script directory
cd "$(dirname "$0")"

# Start the Flask + OpenCV + SocketIO server
echo "Opening AirScribe on http://127.0.0.1:5001 ..."
python3 app.py
