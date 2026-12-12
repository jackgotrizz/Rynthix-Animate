# Rynthix Animate

A lightweight, browser-based frame-by-frame animation editor. Open `index.html` in a modern browser; no build step or dependencies are required.

## Drawing and animation

- File, Edit, View, Animation, and Help menus are keyboard-accessible buttons with working editor actions.
- Draw with a mouse, pen, or touch using the brush and transparent eraser.
- Adjust brush color and size, then use undo/redo for up to 50 recent edits on the selected frame.
- Add blank frames, duplicate a drawing, clear a frame, or remove frames from the timeline.
- Turn on onion skinning to see adjacent frames while drawing.
- Preview the animation with the selected frame rate (1–60 FPS).
- Resize the canvas from the document panel; artwork is scaled to fit the new dimensions.

Keyboard shortcuts: `B` brush, `E` eraser, `Ctrl/⌘ Z` undo, `Ctrl/⌘ Shift Z` or `Ctrl/⌘ Y` redo, `Space` play/stop, and `Ctrl/⌘ S` save to browser storage.

## Saving and exporting

The current project autosaves to this browser's local storage. Use **Export project** to download a `.rynthix` project file, or **Open project file** to restore one in another browser. **Export current frame as PNG** saves the selected drawing with transparency.

Browser storage is local to this device and can be cleared by browser settings; export project files for backups.
