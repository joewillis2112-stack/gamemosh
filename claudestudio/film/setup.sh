#!/bin/bash
# Installs Blender (as the Python module bpy, free) into .cache/film/venv. About 15 seconds.
set -e
cd "$(dirname "$0")/../.."
mkdir -p .cache/film
[ -x .cache/film/venv/bin/python ] || python3 -m venv .cache/film/venv
.cache/film/venv/bin/python -c 'import bpy, PIL, numpy, scipy' 2>/dev/null || .cache/film/venv/bin/pip install -q 'bpy==5.3.1' numpy pillow scipy
.cache/film/venv/bin/python -c 'import bpy; print("Blender", bpy.app.version_string, "ready")'
