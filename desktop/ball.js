const button = document.getElementById('ball');
let pointer = null;
button.addEventListener('pointerdown', event => {
 if (event.button !== 0) return;
 pointer = { id: event.pointerId, x: event.screenX, y: event.screenY, moved: false };
 button.setPointerCapture(event.pointerId);
 window.chronote.startMove({ x: event.screenX, y: event.screenY });
});
button.addEventListener('pointermove', event => {
 if (!pointer || pointer.id !== event.pointerId) return;
 if (Math.hypot(event.screenX - pointer.x, event.screenY - pointer.y) > 4) pointer.moved = true;
 if (pointer.moved) window.chronote.move({ x: event.screenX, y: event.screenY });
});
button.addEventListener('pointerup', event => {
 if (!pointer || pointer.id !== event.pointerId) return;
 const clicked = !pointer.moved;
 pointer = null;
 window.chronote.endMove(!clicked);
 if (clicked) window.chronote.toggle();
});
function finishInterruptedDrag() {
 if (!pointer) return;
 window.chronote.endMove(pointer.moved);
 pointer = null;
}
button.addEventListener('lostpointercapture', finishInterruptedDrag);
button.addEventListener('pointercancel', finishInterruptedDrag);
button.addEventListener('click', event => { if (event.detail === 0) window.chronote.toggle(); });
button.addEventListener('contextmenu', event => { event.preventDefault(); window.chronote.menu(); });
window.chronote.onStatus((state, message) => {
 button.dataset.state = state;
 if (!message) return;
 button.title = message;
 document.getElementById('status').textContent = message;
});
