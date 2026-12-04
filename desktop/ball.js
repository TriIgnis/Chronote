const button = document.getElementById('ball');
const statusLabel = document.getElementById('status');
const DRAG_THRESHOLD = 4;
let pointer = null;
button.addEventListener('pointerdown', event => {
 if (event.button !== 0) return;
 if (pointer) {
  if (pointer.id !== event.pointerId) return;
  // A frameless-window move can lose the prior gesture's terminal event.
  finishInterruptedDrag({ pointerId: pointer.id });
  try { button.releasePointerCapture(event.pointerId); } catch (_) {}
 }
 button.setPointerCapture(event.pointerId);
 pointer = {
  id: event.pointerId,
  x: event.screenX,
  y: event.screenY,
  moved: false,
  screenX: event.screenX,
  screenY: event.screenY,
 };
 button.dataset.gesture = 'pressed';
 window.chronote.startMove({ x: event.screenX, y: event.screenY });
});
function updatePosition(event) {
 if (!pointer || pointer.id !== event.pointerId) return;
 pointer.screenX = event.screenX;
 pointer.screenY = event.screenY;
 pointer.moved ||= Math.hypot(event.screenX - pointer.x, event.screenY - pointer.y) > DRAG_THRESHOLD;
 if (!pointer.moved) return;
 button.dataset.gesture = 'dragging';
 window.chronote.move({ x: event.screenX, y: event.screenY });
}
button.addEventListener('pointermove', updatePosition);
button.addEventListener('pointerup', event => {
 if (!pointer || pointer.id !== event.pointerId) return;
 updatePosition(event);
 const clicked = !pointer.moved;
 finishInterruptedDrag(event);
 if (clicked) window.chronote.toggle();
});
function finishInterruptedDrag(event) {
 if (!pointer || pointer.id !== event.pointerId) return;
 window.chronote.endMove(pointer.moved, { x: pointer.screenX, y: pointer.screenY });
 pointer = null;
 delete button.dataset.gesture;
}
button.addEventListener('lostpointercapture', finishInterruptedDrag);
button.addEventListener('pointercancel', finishInterruptedDrag);
window.addEventListener('blur', () => {
 if (!pointer) return;
 const pointerId = pointer.id;
 finishInterruptedDrag({ pointerId });
 try { button.releasePointerCapture(pointerId); } catch (_) {}
});
button.addEventListener('click', event => { if (event.detail === 0) window.chronote.toggle(); });
button.addEventListener('contextmenu', event => { event.preventDefault(); window.chronote.menu(); });
window.chronote.onStatus((state, message) => {
 button.dataset.connection = state;
 if (!message) return;
 button.title = message;
 statusLabel.textContent = message;
});
window.chronote.onCaptureState(({ phase, duration, breathing }) => {
 button.dataset.phase = phase;
 button.dataset.breathing = String(breathing);
 button.dataset.motion = duration === 0 ? 'off' : 'on';
 button.style.setProperty('--window-duration', `${duration}ms`);
 button.setAttribute('aria-expanded', String(phase === 'opening' || phase === 'open'));
});
