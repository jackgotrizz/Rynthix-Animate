(() => {
  'use strict';

  const projectKey = 'rynthix-animate-project';
  const canvas = document.getElementById('canvas');
  const context = canvas.getContext('2d');
  const onionCanvas = document.getElementById('onionCanvas');
  const onionContext = onionCanvas.getContext('2d');
  const timeline = document.getElementById('timeline');
  const status = document.getElementById('saveStatus');
  const toast = document.getElementById('toast');
  const $ = (id) => document.getElementById(id);

  let frames = [null];
  let currentFrame = 0;
  let tool = 'brush';
  let brushColor = $('color').value;
  let brushSize = Number($('size').value);
  let drawing = false;
  let undoStack = [];
  let redoStack = [];
  let isPlaying = false;
  let playbackTimer = null;
  let renderId = 0;
  let toastTimer = null;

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
    } else if (action === 'showShortcuts') {
      showToast('Shortcuts: B brush · E eraser · Ctrl/⌘ Z undo · Ctrl/⌘ Shift Z redo · Space play');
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
    document.querySelector('[data-action="undo"]').disabled = $('undo').disabled;
    document.querySelector('[data-action="redo"]').disabled = $('redo').disabled;
    document.querySelector('[data-action="delFrame"]').disabled = $('delFrame').disabled;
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
    $('canvasStage').style.setProperty('--canvas-ratio', String(width / height));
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
      { index: currentFrame - 1, alpha: 0.2 },
      { index: currentFrame + 1, alpha: 0.1 }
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
      card.setAttribute('role', 'listitem');
      card.setAttribute('aria-label', `Frame ${index + 1}${index === currentFrame ? ', selected' : ''}`);
      card.setAttribute('aria-pressed', String(index === currentFrame));
      const preview = document.createElement('span');
      preview.className = `frame-preview${frame ? ' has-drawing' : ''}`;
      if (frame) preview.style.backgroundImage = `url("${frame}")`;
      const label = document.createElement('span');
      label.className = 'frame-label';
      label.textContent = `Frame ${index + 1}`;
      if (index === currentFrame) {
        const dot = document.createElement('span');
        dot.className = 'frame-dot';
        dot.setAttribute('aria-hidden', 'true');
        label.append(dot);
      }
      card.append(preview, label);
      card.addEventListener('click', () => selectFrame(index));
      timeline.append(card);
    });
    updateProjectInfo();
  }

  function saveProject() {
    try {
      localStorage.setItem(projectKey, JSON.stringify({
        version: 1,
        width: canvas.width,
        height: canvas.height,
        fps: getFps(),
        frames
      }));
      setSaveStatus('All changes saved');
    } catch (error) {
      console.error(error);
      setSaveStatus('Autosave unavailable', true);
      showToast('Could not autosave. Export your project to keep a backup.');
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
    stopPlayback();
    saveCurrentFrame();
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

  canvas.addEventListener('pointerdown', (event) => {
    if (isPlaying || event.button > 0) return;
    event.preventDefault();
    stopPlayback();
    drawing = true;
    snapshot();
    canvas.setPointerCapture(event.pointerId);
    const point = pointFromEvent(event);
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
    context.lineTo(point.x, point.y);
    context.stroke();
  });

  function finishStroke() {
    if (!drawing) return;
    drawing = false;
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
    $('brushBtn').classList.toggle('selected', tool === 'brush');
    $('eraserBtn').classList.toggle('selected', tool === 'eraser');
  }

  $('brushBtn').addEventListener('click', () => setTool('brush'));
  $('eraserBtn').addEventListener('click', () => setTool('eraser'));
  $('color').addEventListener('input', (event) => { brushColor = event.target.value; });
  $('size').addEventListener('input', (event) => {
    brushSize = Number(event.target.value);
    $('sizeValue').textContent = `${brushSize} px`;
  });
  $('fps').addEventListener('input', () => {
    $('fps').value = String(getFps());
    updateProjectInfo();
    saveProject();
  });
  $('onion').addEventListener('change', () => {
    document.querySelector('[data-action="toggleOnion"]').setAttribute('aria-checked', String($('onion').checked));
    renderOnionSkin(++renderId);
  });
  $('undo').addEventListener('click', undo);
  $('redo').addEventListener('click', redo);

  $('addFrame').addEventListener('click', () => {
    if (isPlaying) stopPlayback();
    saveCurrentFrame();
    frames.splice(currentFrame + 1, 0, null);
    currentFrame++;
    undoStack = [];
    redoStack = [];
    renderFrame();
    renderTimeline();
    saveProject();
  });

  $('dupFrame').addEventListener('click', () => {
    if (isPlaying) stopPlayback();
    saveCurrentFrame();
    frames.splice(currentFrame + 1, 0, frames[currentFrame]);
    currentFrame++;
    undoStack = [];
    redoStack = [];
    renderFrame();
    renderTimeline();
    saveProject();
  });

  $('delFrame').addEventListener('click', () => {
    if (frames.length < 2) return;
    if (isPlaying) stopPlayback();
    frames.splice(currentFrame, 1);
    currentFrame = Math.min(currentFrame, frames.length - 1);
    undoStack = [];
    redoStack = [];
    renderFrame();
    renderTimeline();
    saveProject();
  });

  $('clearFrame').addEventListener('click', () => {
    if (isPlaying) stopPlayback();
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

  function stopPlayback() {
    if (!isPlaying) return;
    isPlaying = false;
    clearTimeout(playbackTimer);
    updateProjectInfo();
    renderFrame();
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
    if (isPlaying) stopPlayback();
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
    if (isPlaying) stopPlayback();
    resizeDisplayCanvases(width, height);
    frames = [null];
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
      frames
    };
    downloadFile(new Blob([JSON.stringify(project)], { type: 'application/json' }), 'animation.rynthix');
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
      if (isPlaying) stopPlayback();
      resizeDisplayCanvases(width, height);
      frames = importedFrames.slice();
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
    }
  });

  function restoreProject() {
    try {
      const saved = localStorage.getItem(projectKey);
      if (!saved) return;
      const data = JSON.parse(saved);
      if (Array.isArray(data)) {
        frames = data.length ? data : [null];
        return;
      }
      if (!Array.isArray(data.frames) || data.frames.length === 0) throw new Error('Invalid saved project.');
      const width = Number(data.width) || 800;
      const height = Number(data.height) || 500;
      if (width < 1 || width > 4096 || height < 1 || height > 4096) throw new Error('Invalid saved canvas dimensions.');
      resizeDisplayCanvases(width, height);
      frames = data.frames;
      $('fps').value = String(Math.min(60, Math.max(1, Number(data.fps) || 12)));
    } catch (error) {
      console.error(error);
      localStorage.removeItem(projectKey);
      frames = [null];
      showToast('The saved project was invalid and could not be restored.');
    }
  }

  restoreProject();
  resizeDisplayCanvases(canvas.width, canvas.height);
  $('sizeValue').textContent = `${brushSize} px`;
  renderTimeline();
  renderFrame();
})();
