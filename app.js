(() => {
  'use strict';

  const projectKey = 'rynthix-animate-project';
  const canvas = document.getElementById('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const onionCanvas = document.getElementById('onionCanvas');
  const onionContext = onionCanvas.getContext('2d');
  const previewCanvas = document.getElementById('previewCanvas');
  const previewContext = previewCanvas.getContext('2d');
  const timeline = document.getElementById('timeline');
  const status = document.getElementById('saveStatus');
  const toast = document.getElementById('toast');
  const $ = (id) => document.getElementById(id);

  let frames = [null];
  let frameNames = ['Frame 1'];
  let currentFrame = 0;
  let tool = 'brush';
  let brushColor = $('color').value;
  let brushSize = Number($('size').value);
  let drawing = false;
  let drawingStart = null;
  let drawingEnd = null;
  let drawingTool = null;
  let undoStack = [];
  let redoStack = [];
  let isPlaying = false;
  let playbackTimer = null;
  let renderId = 0;
  let toastTimer = null;
  let zoomLevel = 1;

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('visible'), 2600);
  }

  function closeMenus() {
    document.querySelectorAll('.menu-trigger[aria-expanded="true"]').forEach((trigger) => {
      trigger.setAttribute('aria-expanded', 'false');
    });
    document.querySelectorAll('.menu-popover:not([hidden])').forEach((menu) => {
      menu.hidden = true;
    });
  }

  document.querySelectorAll('.menu-trigger').forEach((trigger) => {
    trigger.addEventListener('click', () => {
      const menu = trigger.nextElementSibling;
      const shouldOpen = trigger.getAttribute('aria-expanded') !== 'true';
      closeMenus();
      if (shouldOpen) {
        trigger.setAttribute('aria-expanded', 'true');
        menu.hidden = false;
        menu.querySelector('.menu-item:not(:disabled)')?.focus();
      }
    });
  });

  document.addEventListener('click', (event) => {
    if (event.target.closest('.menu-bar')) return;
    closeMenus();
  });

  document.querySelector('.menu-bar').addEventListener('click', (event) => {
    const item = event.target.closest('.menu-item');
    if (!item || item.disabled) return;
    const action = item.dataset.action;
    closeMenus();
    if (action === 'toggleOnion') {
      $('onion').checked = !$('onion').checked;
      $('onion').dispatchEvent(new Event('change'));
    } else if (action === 'toggleGrid') {
      $('showGrid').checked = !$('showGrid').checked;
      $('showGrid').dispatchEvent(new Event('change'));
      item.setAttribute('aria-checked', String($('showGrid').checked));
    } else if (action === 'toggleBackground') {
      $('backgroundToggle').click();
      item.setAttribute('aria-checked', $('backgroundToggle').getAttribute('aria-pressed'));
    } else if (action === 'showShortcuts') {
      showToast('Shortcuts: B brush, E eraser, L line, R rectangle, O ellipse, T text, I eyedropper, arrows change frame, +/- zoom, Ctrl/⌘ Z undo, Space play');
    } else {
      $(action)?.click();
    }
  });

  function setSaveStatus(message, unsaved = false) {
    status.textContent = message;
    status.classList.toggle('unsaved', unsaved);
  }

  function updateEmptyHint() {
    $('emptyHint').hidden = Boolean(frames[currentFrame]);
  }

  function updateProjectInfo() {
    const count = frames.length;
    $('frameCount').textContent = `${count} ${count === 1 ? 'frame' : 'frames'}`;
    $('propertyFrameCount').textContent = String(count);
    $('frameReadout').textContent = `Frame ${currentFrame + 1} of ${count}`;
    $('fpsReadout').textContent = `${getFps()} fps`;
    $('canvasDimensions').textContent = `${canvas.width} × ${canvas.height}`;
    $('canvasWidth').value = canvas.width;
    $('canvasHeight').value = canvas.height;
    $('undo').disabled = undoStack.length === 0;
    $('redo').disabled = redoStack.length === 0;
    $('delFrame').disabled = frames.length === 1;
    $('previousFrame').disabled = currentFrame === 0;
    $('firstFrame').disabled = currentFrame === 0;
    $('nextFrame').disabled = currentFrame === frames.length - 1;
    $('lastFrame').disabled = currentFrame === frames.length - 1;
    document.querySelector('[data-action="undo"]').disabled = $('undo').disabled;
    document.querySelector('[data-action="redo"]').disabled = $('redo').disabled;
    document.querySelector('[data-action="delFrame"]').disabled = $('delFrame').disabled;
    document.querySelector('[data-action="firstFrame"]').disabled = $('firstFrame').disabled;
    document.querySelector('[data-action="previousFrame"]').disabled = $('previousFrame').disabled;
    document.querySelector('[data-action="nextFrame"]').disabled = $('nextFrame').disabled;
    document.querySelector('[data-action="lastFrame"]').disabled = $('lastFrame').disabled;
    document.querySelector('[data-action="toggleOnion"]').setAttribute('aria-checked', String($('onion').checked));
    $('play').querySelector('span').textContent = isPlaying ? 'Stop' : 'Play';
    $('play').setAttribute('aria-label', isPlaying ? 'Stop animation (Space)' : 'Play animation (Space)');
  }

  function getFps() {
    const value = Number($('fps').value);
    return Number.isFinite(value) ? Math.min(60, Math.max(1, Math.round(value))) : 12;
  }

  function resizeDisplayCanvases(width, height) {
    canvas.width = width;
    canvas.height = height;
    onionCanvas.width = width;
    onionCanvas.height = height;
    previewCanvas.width = width;
    previewCanvas.height = height;
    $('canvasStage').style.setProperty('--canvas-ratio', String(width / height));
    updateCanvasView();
  }

  function updateCanvasView() {
    const area = $('canvasArea');
    const availableWidth = Math.max(1, area.clientWidth - 64);
    const availableHeight = Math.max(1, area.clientHeight - 64);
    const fitScale = Math.min(1, availableWidth / canvas.width, availableHeight / canvas.height);
    const scale = Math.max(0.05, fitScale * zoomLevel);
    $('canvasStage').style.width = `${Math.round(canvas.width * scale)}px`;
    $('canvasStage').style.height = `${Math.round(canvas.height * scale)}px`;
    $('zoomReadout').textContent = `${Math.round(scale * 100)}%`;
  }

  function loadImage(source) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Could not decode a frame image.'));
      image.src = source;
    });
  }

  async function renderOnionSkin(id) {
    onionContext.clearRect(0, 0, onionCanvas.width, onionCanvas.height);
    if (!$('onion').checked || isPlaying) return;

    const neighbors = [
      { index: currentFrame - 1, alpha: Number($('onionOpacity').value) / 100 },
      { index: currentFrame + 1, alpha: Number($('onionOpacity').value) / 200 }
    ];
    for (const neighbor of neighbors) {
      if (id !== renderId) return;
      const source = frames[neighbor.index];
      if (neighbor.index < 0 || neighbor.index >= frames.length || !source) continue;
      try {
        const image = await loadImage(source);
        if (id !== renderId) return;
        onionContext.globalAlpha = neighbor.alpha;
        onionContext.drawImage(image, 0, 0, onionCanvas.width, onionCanvas.height);
      } catch (error) {
        console.error(error);
        showToast('A neighboring frame could not be displayed.');
      }
    }
    onionContext.globalAlpha = 1;
  }

  async function renderFrame() {
    const id = ++renderId;
    context.clearRect(0, 0, canvas.width, canvas.height);
    onionContext.clearRect(0, 0, onionCanvas.width, onionCanvas.height);
    previewContext.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
    updateEmptyHint();
    const source = frames[currentFrame];
    if (source) {
      try {
        const image = await loadImage(source);
        if (id !== renderId) return;
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        updateEmptyHint();
      } catch (error) {
        console.error(error);
        showToast('This frame could not be displayed.');
      }
    }
    if (id === renderId) await renderOnionSkin(id);
  }

  function renderTimeline() {
    timeline.replaceChildren();
    frames.forEach((frame, index) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `frame-card${index === currentFrame ? ' active' : ''}`;
      card.draggable = true;
      card.setAttribute('role', 'listitem');
      card.setAttribute('aria-label', `Frame ${index + 1}${index === currentFrame ? ', selected' : ''}`);
      card.setAttribute('aria-pressed', String(index === currentFrame));
      const preview = document.createElement('span');
      preview.className = `frame-preview${frame ? ' has-drawing' : ''}`;
      if (frame) preview.style.backgroundImage = `url("${frame}")`;
      const label = document.createElement('span');
      label.className = 'frame-label';
      label.textContent = frameNames[index] || `Frame ${index + 1}`;
      if (index === currentFrame) {
        const dot = document.createElement('span');
        dot.className = 'frame-dot';
        dot.setAttribute('aria-hidden', 'true');
        label.append(dot);
      }
      card.append(preview, label);
      card.addEventListener('click', () => selectFrame(index));
      card.addEventListener('dblclick', (event) => {
        event.preventDefault();
        event.stopPropagation();
        const name = prompt('Rename frame:', frameNames[index] || `Frame ${index + 1}`);
        if (name?.trim()) {
          frameNames[index] = name.trim().slice(0, 40);
          renderTimeline();
          saveProject();
        }
      });
      card.addEventListener('dragstart', (event) => {
        event.dataTransfer.setData('text/plain', String(index));
        event.dataTransfer.effectAllowed = 'move';
      });
      card.addEventListener('dragover', (event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
      });
      card.addEventListener('drop', (event) => {
        event.preventDefault();
        const from = Number(event.dataTransfer.getData('text/plain'));
        reorderFrame(from, index);
      });
      timeline.append(card);
    });
    updateProjectInfo();
  }

  function reorderFrame(from, to) {
    if (!Number.isInteger(from) || from < 0 || from >= frames.length || from === to) return;
    const wasPlaying = isPlaying;
    stopPlayback(false);
    if (!wasPlaying) saveCurrentFrame();
    const [frame] = frames.splice(from, 1);
    const [name] = frameNames.splice(from, 1);
    frames.splice(to, 0, frame);
    frameNames.splice(to, 0, name);
    if (currentFrame === from) currentFrame = to;
    else if (from < currentFrame && to >= currentFrame) currentFrame--;
    else if (from > currentFrame && to <= currentFrame) currentFrame++;
    undoStack = [];
    redoStack = [];
    renderFrame();
    renderTimeline();
    saveProject();
  }

  function saveProject() {
    try {
      localStorage.setItem(projectKey, JSON.stringify({
        version: 1,
        width: canvas.width,
        height: canvas.height,
        fps: getFps(),
        name: $('projectName').value.trim() || 'Untitled animation',
        frames,
        frameNames
      }));
      setSaveStatus('All changes saved');
      return true;
    } catch (error) {
      console.error(error);
      setSaveStatus('Autosave unavailable', true);
      showToast('Could not autosave. Export your project to keep a backup.');
      return false;
    }
  }

  function saveCurrentFrame() {
    frames[currentFrame] = canvas.toDataURL('image/png');
    updateEmptyHint();
    renderTimeline();
    saveProject();
  }

  function selectFrame(index) {
    if (index === currentFrame || index < 0 || index >= frames.length) return;
    const wasPlaying = isPlaying;
    stopPlayback(false);
    if (!wasPlaying) saveCurrentFrame();
    currentFrame = index;
    undoStack = [];
    redoStack = [];
    renderFrame();
    renderTimeline();
  }

  function snapshot() {
    undoStack.push(frames[currentFrame] || canvas.toDataURL('image/png'));
    if (undoStack.length > 50) undoStack.shift();
    redoStack = [];
    setSaveStatus('Unsaved changes', true);
    updateProjectInfo();
  }

  async function restoreSnapshot(source) {
    const id = ++renderId;
    context.clearRect(0, 0, canvas.width, canvas.height);
    onionContext.clearRect(0, 0, onionCanvas.width, onionCanvas.height);
    previewContext.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
    frames[currentFrame] = source;
    if (source) {
      try {
        const image = await loadImage(source);
        if (id !== renderId) return;
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
      } catch (error) {
        console.error(error);
        showToast('Could not restore the selected drawing.');
        return;
      }
    }
    updateEmptyHint();
    renderTimeline();
    saveProject();
    renderOnionSkin(id);
  }

  function undo() {
    if (isPlaying || !undoStack.length) return;
    redoStack.push(canvas.toDataURL('image/png'));
    restoreSnapshot(undoStack.pop());
  }

  function redo() {
    if (isPlaying || !redoStack.length) return;
    undoStack.push(canvas.toDataURL('image/png'));
    restoreSnapshot(redoStack.pop());
  }

  function pointFromEvent(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * canvas.width / rect.width,
      y: (event.clientY - rect.top) * canvas.height / rect.height
    };
  }

  function isShapeTool(value) {
    return value === 'line' || value === 'rectangle' || value === 'ellipse';
  }

  function drawShape(target, from, to, shape) {
    target.beginPath();
    target.strokeStyle = brushColor;
    target.fillStyle = brushColor;
    target.lineWidth = brushSize;
    target.lineCap = 'round';
    target.lineJoin = 'round';
    if (shape === 'line') {
      target.moveTo(from.x, from.y);
      target.lineTo(to.x, to.y);
    } else if (shape === 'rectangle') {
      const x = Math.min(from.x, to.x);
      const y = Math.min(from.y, to.y);
      const width = Math.abs(to.x - from.x);
      const height = Math.abs(to.y - from.y);
      if ($('shapeFill').checked) target.fillRect(x, y, width, height);
      target.rect(x, y, width, height);
    } else {
      const radiusX = Math.max(0.5, Math.abs(to.x - from.x) / 2);
      const radiusY = Math.max(0.5, Math.abs(to.y - from.y) / 2);
      target.ellipse((from.x + to.x) / 2, (from.y + to.y) / 2, radiusX, radiusY, 0, 0, Math.PI * 2);
      if ($('shapeFill').checked) target.fill();
    }
    if (shape !== 'rectangle' || !$('shapeFill').checked) target.stroke();
  }

  function sampleColor(point) {
    const x = Math.max(0, Math.min(canvas.width - 1, Math.floor(point.x)));
    const y = Math.max(0, Math.min(canvas.height - 1, Math.floor(point.y)));
    const [red, green, blue, alpha] = context.getImageData(x, y, 1, 1).data;
    if (!alpha) {
      showToast('There is no painted color at that pixel.');
      return;
    }
    brushColor = `#${[red, green, blue].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
    $('color').value = brushColor;
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (isPlaying || event.button > 0) return;
    event.preventDefault();
    stopPlayback();
    const point = pointFromEvent(event);
    if (tool === 'eyedropper') {
      sampleColor(point);
      return;
    }
    if (tool === 'text') {
      const text = prompt('Text to add:');
      if (!text) return;
      snapshot();
      context.fillStyle = brushColor;
      context.font = `${Math.max(14, brushSize * 4)}px sans-serif`;
      context.textBaseline = 'top';
      context.fillText(text, point.x, point.y);
      saveCurrentFrame();
      return;
    }
    drawing = true;
    drawingTool = tool;
    drawingStart = point;
    drawingEnd = point;
    snapshot();
    canvas.setPointerCapture(event.pointerId);
    if (isShapeTool(drawingTool)) return;
    context.beginPath();
    context.moveTo(point.x, point.y);
    context.lineTo(point.x, point.y);
    context.strokeStyle = brushColor;
    context.lineWidth = brushSize;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
    context.fillStyle = brushColor;
    context.beginPath();
    context.arc(point.x, point.y, brushSize / 2, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.moveTo(point.x, point.y);
  });

  canvas.addEventListener('pointermove', (event) => {
    if (!drawing) return;
    const point = pointFromEvent(event);
    drawingEnd = point;
    if (isShapeTool(drawingTool)) {
      previewContext.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
      drawShape(previewContext, drawingStart, point, drawingTool);
      return;
    }
    context.lineTo(point.x, point.y);
    context.stroke();
  });

  function finishStroke(event) {
    if (!drawing) return;
    if (event && Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) {
      drawingEnd = pointFromEvent(event);
    }
    if (isShapeTool(drawingTool)) {
      drawShape(context, drawingStart, drawingEnd, drawingTool);
    }
    drawing = false;
    previewContext.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
    context.beginPath();
    context.globalCompositeOperation = 'source-over';
    saveCurrentFrame();
    renderOnionSkin(++renderId);
  }

  canvas.addEventListener('pointerup', finishStroke);
  canvas.addEventListener('pointercancel', finishStroke);
  canvas.addEventListener('lostpointercapture', finishStroke);

  function setTool(nextTool) {
    tool = nextTool;
    canvas.dataset.tool = tool;
    const buttons = {
      brush: 'brushBtn',
      eraser: 'eraserBtn',
      line: 'lineBtn',
      rectangle: 'rectBtn',
      ellipse: 'ellipseBtn',
      text: 'textBtn',
      eyedropper: 'eyedropperBtn'
    };
    Object.entries(buttons).forEach(([name, id]) => {
      $(id).classList.toggle('selected', tool === name);
      $(id).setAttribute('aria-pressed', String(tool === name));
    });
  }

  [
    ['brushBtn', 'brush'],
    ['eraserBtn', 'eraser'],
    ['lineBtn', 'line'],
    ['rectBtn', 'rectangle'],
    ['ellipseBtn', 'ellipse'],
    ['textBtn', 'text'],
    ['eyedropperBtn', 'eyedropper']
  ].forEach(([id, name]) => $(id).addEventListener('click', () => setTool(name)));
  $('color').addEventListener('input', (event) => { brushColor = event.target.value; });
  document.querySelectorAll('.color-swatch').forEach((swatch) => {
    swatch.style.backgroundColor = swatch.dataset.color;
    swatch.addEventListener('click', () => {
      brushColor = swatch.dataset.color;
      $('color').value = brushColor;
    });
  });
  $('size').addEventListener('input', (event) => {
    brushSize = Number(event.target.value);
    $('sizeValue').textContent = `${brushSize} px`;
  });
  $('fps').addEventListener('input', () => {
    $('fps').value = String(getFps());
    updateProjectInfo();
    saveProject();
  });
  $('projectName').addEventListener('input', saveProject);
  $('onion').addEventListener('change', () => {
    document.querySelector('[data-action="toggleOnion"]').setAttribute('aria-checked', String($('onion').checked));
    renderOnionSkin(++renderId);
  });
  $('onionOpacity').addEventListener('input', (event) => {
    $('onionOpacityValue').textContent = `${event.target.value}%`;
    renderOnionSkin(++renderId);
  });
  $('undo').addEventListener('click', undo);
  $('redo').addEventListener('click', redo);

  $('addFrame').addEventListener('click', () => {
    const wasPlaying = isPlaying;
    stopPlayback(false);
    if (!wasPlaying) saveCurrentFrame();
    frames.splice(currentFrame + 1, 0, null);
    frameNames.splice(currentFrame + 1, 0, `Frame ${frames.length}`);
    currentFrame++;
    undoStack = [];
    redoStack = [];
    renderFrame();
    renderTimeline();
    saveProject();
  });

  $('dupFrame').addEventListener('click', () => {
    const wasPlaying = isPlaying;
    stopPlayback(false);
    if (!wasPlaying) saveCurrentFrame();
    frames.splice(currentFrame + 1, 0, frames[currentFrame]);
    frameNames.splice(currentFrame + 1, 0, `Copy of ${frameNames[currentFrame]}`);
    currentFrame++;
    undoStack = [];
    redoStack = [];
    renderFrame();
    renderTimeline();
    saveProject();
  });

  $('delFrame').addEventListener('click', () => {
    if (frames.length < 2) return;
    stopPlayback(false);
    frames.splice(currentFrame, 1);
    frameNames.splice(currentFrame, 1);
    currentFrame = Math.min(currentFrame, frames.length - 1);
    undoStack = [];
    redoStack = [];
    renderFrame();
    renderTimeline();
    saveProject();
  });

  $('insertBefore').addEventListener('click', () => {
    const wasPlaying = isPlaying;
    stopPlayback(false);
    if (!wasPlaying) saveCurrentFrame();
    frames.splice(currentFrame, 0, null);
    frameNames.splice(currentFrame, 0, `Frame ${frames.length}`);
    undoStack = [];
    redoStack = [];
    renderFrame();
    renderTimeline();
    saveProject();
  });

  $('firstFrame').addEventListener('click', () => selectFrame(0));
  $('previousFrame').addEventListener('click', () => selectFrame(currentFrame - 1));
  $('nextFrame').addEventListener('click', () => selectFrame(currentFrame + 1));
  $('lastFrame').addEventListener('click', () => selectFrame(frames.length - 1));

  $('showGrid').addEventListener('change', (event) => {
    $('canvasArea').classList.toggle('grid-hidden', !event.target.checked);
    document.querySelector('[data-action="toggleGrid"]').setAttribute('aria-checked', String(event.target.checked));
  });
  $('backgroundToggle').addEventListener('click', (event) => {
    const solid = $('canvasStage').classList.toggle('solid-background');
    event.currentTarget.textContent = solid ? 'Solid' : 'Checker';
    event.currentTarget.setAttribute('aria-pressed', String(solid));
    document.querySelector('[data-action="toggleBackground"]').setAttribute('aria-checked', String(solid));
  });
  $('zoomIn').addEventListener('click', () => {
    zoomLevel = Math.min(2, Math.round((zoomLevel + 0.1) * 100) / 100);
    updateCanvasView();
  });
  $('zoomOut').addEventListener('click', () => {
    zoomLevel = Math.max(0.25, Math.round((zoomLevel - 0.1) * 100) / 100);
    updateCanvasView();
  });
  $('fitCanvas').addEventListener('click', () => {
    zoomLevel = 1;
    updateCanvasView();
  });
  new ResizeObserver(updateCanvasView).observe($('canvasArea'));

  $('clearFrame').addEventListener('click', () => {
    stopPlayback(false);
    snapshot();
    context.clearRect(0, 0, canvas.width, canvas.height);
    saveCurrentFrame();
    renderOnionSkin(++renderId);
  });

  async function showPlaybackFrame(index) {
    context.clearRect(0, 0, canvas.width, canvas.height);
    const source = frames[index];
    if (source) {
      const image = await loadImage(source);
      if (isPlaying) context.drawImage(image, 0, 0, canvas.width, canvas.height);
    }
  }

  function stopPlayback(restoreFrame = true) {
    if (!isPlaying) return;
    isPlaying = false;
    clearTimeout(playbackTimer);
    updateProjectInfo();
    if (restoreFrame) renderFrame();
  }

  async function playAnimation() {
    if (isPlaying) {
      stopPlayback();
      return;
    }
    if (frames.length < 2) {
      showToast('Add another frame to preview your animation.');
      return;
    }
    saveCurrentFrame();
    isPlaying = true;
    onionContext.clearRect(0, 0, onionCanvas.width, onionCanvas.height);
    updateProjectInfo();
    let index = currentFrame;
    const tick = async () => {
      if (!isPlaying) return;
      try {
        await showPlaybackFrame(index);
      } catch (error) {
        console.error(error);
        stopPlayback();
        showToast('Could not play one of the frames.');
        return;
      }
      if (!isPlaying) return;
      currentFrame = index;
      document.querySelectorAll('.frame-card').forEach((card, frameIndex) => {
        card.classList.toggle('active', frameIndex === currentFrame);
        card.setAttribute('aria-pressed', String(frameIndex === currentFrame));
      });
      $('frameReadout').textContent = `Frame ${currentFrame + 1} of ${frames.length}`;
      if (!frames.length) return stopPlayback();
      if (index === frames.length - 1 && !$('loopPlayback').checked) {
        stopPlayback();
        return;
      }
      index = (index + 1) % frames.length;
      playbackTimer = setTimeout(tick, 1000 / getFps());
    };
    await tick();
  }
  $('play').addEventListener('click', playAnimation);

  async function resizeProject(width, height) {
    const validWidth = Number.isInteger(width) && width >= 1 && width <= 4096;
    const validHeight = Number.isInteger(height) && height >= 1 && height <= 4096;
    if (!validWidth || !validHeight) {
      showToast('Canvas dimensions must be between 1 and 4096 pixels.');
      return;
    }
    stopPlayback(false);
    const resizedFrames = await Promise.all(frames.map(async (source) => {
      if (!source) return null;
      const image = await loadImage(source);
      const offscreen = document.createElement('canvas');
      offscreen.width = width;
      offscreen.height = height;
      offscreen.getContext('2d').drawImage(image, 0, 0, width, height);
      return offscreen.toDataURL('image/png');
    }));
    frames = resizedFrames;
    resizeDisplayCanvases(width, height);
    undoStack = [];
    redoStack = [];
    renderFrame();
    renderTimeline();
    saveProject();
  }

  $('applySize').addEventListener('click', () => {
    resizeProject(Number($('canvasWidth').value), Number($('canvasHeight').value))
      .catch((error) => {
        console.error(error);
        showToast('Could not resize the canvas.');
      });
  });

  $('newProject').addEventListener('click', async () => {
    const widthInput = prompt('Canvas width in pixels (1–4096):', String(canvas.width));
    if (widthInput === null) return;
    const heightInput = prompt('Canvas height in pixels (1–4096):', String(canvas.height));
    if (heightInput === null) return;
    const width = Number(widthInput);
    const height = Number(heightInput);
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || width > 4096 || height < 1 || height > 4096) {
      showToast('Canvas dimensions must be between 1 and 4096 pixels.');
      return;
    }
    stopPlayback(false);
    resizeDisplayCanvases(width, height);
    frames = [null];
    frameNames = ['Frame 1'];
    $('projectName').value = 'Untitled animation';
    currentFrame = 0;
    undoStack = [];
    redoStack = [];
    renderFrame();
    renderTimeline();
    saveProject();
  });

  function downloadFile(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  $('exportProject').addEventListener('click', () => {
    saveCurrentFrame();
    const project = {
      format: 'rynthix-animate',
      version: 1,
      width: canvas.width,
      height: canvas.height,
      fps: getFps(),
      name: $('projectName').value.trim() || 'Untitled animation',
      frames,
      frameNames
    };
    const filename = project.name.replace(/[^a-z0-9-_ ]/gi, '').trim().replace(/\s+/g, '-') || 'animation';
    downloadFile(new Blob([JSON.stringify(project)], { type: 'application/json' }), `${filename}.rynthix`);
    showToast('Project exported.');
  });

  $('exportPng').addEventListener('click', () => {
    canvas.toBlob((blob) => {
      if (!blob) {
        showToast('Could not export this frame as a PNG.');
        return;
      }
      downloadFile(blob, `frame-${currentFrame + 1}.png`);
      showToast('PNG frame exported.');
    }, 'image/png');
  });

  $('exportSheet').addEventListener('click', async () => {
      const sheetWidth = canvas.width * frames.length;
      if (sheetWidth > 16384) {
        showToast('This sprite sheet would exceed the 16,384 px width limit.');
        return;
      }
      try {
        const sheet = document.createElement('canvas');
        sheet.width = sheetWidth;
        sheet.height = canvas.height;
        const sheetContext = sheet.getContext('2d');
        for (let index = 0; index < frames.length; index++) {
          if (!frames[index]) continue;
          const image = await loadImage(frames[index]);
          sheetContext.drawImage(image, index * canvas.width, 0, canvas.width, canvas.height);
        }
        sheet.toBlob((blob) => {
          if (!blob) {
            showToast('Could not export the sprite sheet.');
            return;
          }
          downloadFile(blob, 'animation-sprite-sheet.png');
          showToast('Sprite sheet exported.');
        }, 'image/png');
      } catch (error) {
        console.error(error);
        showToast('Could not export the sprite sheet.');
      }
  });

  $('importProject').addEventListener('click', () => $('projectFile').click());
  $('projectFile').addEventListener('change', async (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const width = Number(data.width) || 800;
      const height = Number(data.height) || 500;
      const importedFrames = data.frames;
      if (!Array.isArray(importedFrames) || importedFrames.length === 0 || importedFrames.length > 1000) {
        throw new Error('Project must contain between 1 and 1000 frames.');
      }
      if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 4096 || height > 4096) {
        throw new Error('Project canvas dimensions are invalid.');
      }
      if (importedFrames.some((frame) => frame !== null && (typeof frame !== 'string' || !frame.startsWith('data:image/png;base64,')))) {
        throw new Error('Project contains an invalid frame. PNG frames are required.');
      }
      await Promise.all(importedFrames.filter(Boolean).map(loadImage));
      stopPlayback(false);
      resizeDisplayCanvases(width, height);
      frames = importedFrames.slice();
      $('projectName').value = typeof data.name === 'string' ? data.name.slice(0, 60) : 'Untitled animation';
      frameNames = importedFrames.map((_, index) =>
        typeof data.frameNames?.[index] === 'string' ? data.frameNames[index].slice(0, 40) : `Frame ${index + 1}`
      );
      currentFrame = 0;
      $('fps').value = String(Math.min(60, Math.max(1, Number(data.fps) || 12)));
      undoStack = [];
      redoStack = [];
      renderFrame();
      renderTimeline();
      saveProject();
      showToast('Project opened.');
    } catch (error) {
      console.error(error);
      showToast(`Could not open project: ${error.message}`);
    }
  });

  document.addEventListener('keydown', (event) => {
    const target = event.target;
    const typing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target.isContentEditable;
    if (typing) return;
    const key = event.key.toLowerCase();
    if (event.key === 'Escape') {
      closeMenus();
    } else if ((event.ctrlKey || event.metaKey) && key === 'z') {
      event.preventDefault();
      if (event.shiftKey) redo(); else undo();
    } else if ((event.ctrlKey || event.metaKey) && key === 'y') {
      event.preventDefault();
      redo();
    } else if ((event.ctrlKey || event.metaKey) && key === 's') {
      event.preventDefault();
      saveCurrentFrame();
      showToast('Project saved in this browser.');
    } else if (event.code === 'Space') {
      event.preventDefault();
      playAnimation();
    } else if (key === 'b') {
      setTool('brush');
    } else if (key === 'e') {
      setTool('eraser');
    } else if (key === 'l') {
      setTool('line');
    } else if (key === 'r') {
      setTool('rectangle');
    } else if (key === 'o') {
      setTool('ellipse');
    } else if (key === 't') {
      setTool('text');
    } else if (key === 'i') {
      setTool('eyedropper');
    } else if (event.key === 'ArrowLeft') {
      selectFrame(currentFrame - 1);
    } else if (event.key === 'ArrowRight') {
      selectFrame(currentFrame + 1);
    } else if (event.key === '+' || event.key === '=') {
      zoomLevel = Math.min(2, Math.round((zoomLevel + 0.1) * 100) / 100);
      updateCanvasView();
    } else if (event.key === '-') {
      zoomLevel = Math.max(0.25, Math.round((zoomLevel - 0.1) * 100) / 100);
      updateCanvasView();
    }
  });

  function restoreProject() {
    let legacySave = false;
    try {
      let saved = localStorage.getItem(projectKey);
      if (!saved) {
        saved = localStorage.getItem('rynthix-autosave');
        legacySave = Boolean(saved);
      }
      if (!saved) return;
      const data = JSON.parse(saved);
      if (Array.isArray(data)) {
        frames = data.length ? data : [null];
        frameNames = frames.map((_, index) => `Frame ${index + 1}`);
        if (legacySave) {
          localStorage.removeItem('rynthix-autosave');
          if (!saveProject()) localStorage.setItem('rynthix-autosave', saved);
        }
        return;
      }
      if (!Array.isArray(data.frames) || data.frames.length === 0) throw new Error('Invalid saved project.');
      const width = Number(data.width) || 800;
      const height = Number(data.height) || 500;
      if (width < 1 || width > 4096 || height < 1 || height > 4096) throw new Error('Invalid saved canvas dimensions.');
      resizeDisplayCanvases(width, height);
      frames = data.frames;
      $('projectName').value = typeof data.name === 'string' ? data.name.slice(0, 60) : 'Untitled animation';
      frameNames = data.frames.map((_, index) =>
        typeof data.frameNames?.[index] === 'string' ? data.frameNames[index].slice(0, 40) : `Frame ${index + 1}`
      );
      $('fps').value = String(Math.min(60, Math.max(1, Number(data.fps) || 12)));
      if (legacySave) {
        localStorage.removeItem('rynthix-autosave');
        if (!saveProject()) localStorage.setItem('rynthix-autosave', saved);
      }
    } catch (error) {
      console.error(error);
      localStorage.removeItem(projectKey);
      if (legacySave) localStorage.removeItem('rynthix-autosave');
      frames = [null];
      showToast('The saved project was invalid and could not be restored.');
    }
  }

  restoreProject();
  setTool('brush');
  resizeDisplayCanvases(canvas.width, canvas.height);
  $('sizeValue').textContent = `${brushSize} px`;
  renderTimeline();
  renderFrame();
})();
