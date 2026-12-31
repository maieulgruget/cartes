@echo off
chcp 65001 >nul
set PYTHONIOENCODING=utf-8
python --version >nul 2>nul || (echo Python est introuvable. L'installer depuis python.org, puis relancer. & pause & exit /b 1)
python -c "import numpy, scipy, cv2, onnxruntime, pyproj" 2>nul || python -m pip install numpy scipy opencv-python-headless onnxruntime pyproj
python -c "import DracoPy, PIL" 2>nul || python -m pip install DracoPy pillow
python "%~dp0relever.py" %*
pause
