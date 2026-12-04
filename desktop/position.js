function clampBallPosition(position, workArea, size, inset) {
 const minX = workArea.x + inset;
 const minY = workArea.y + inset;
 const maxX = workArea.x + workArea.width - size - inset;
 const maxY = workArea.y + workArea.height - size - inset;
 return {
  x: Math.round(Math.max(minX, Math.min(position.x, maxX))),
  y: Math.round(Math.max(minY, Math.min(position.y, maxY))),
 };
}

function draggedBallPositionByDelta(position, delta) {
 return { x: position.x + delta.x, y: position.y + delta.y };
}

function ballBounds(position, size) {
 return { x: Math.round(position.x), y: Math.round(position.y), width: size, height: size };
}

function draggedBallPosition(moving, cursor) {
 return {
  x: Math.round(moving.x + cursor.x - moving.cursorX),
  y: Math.round(moving.y + cursor.y - moving.cursorY),
 };
}

module.exports = { ballBounds, clampBallPosition, draggedBallPosition };
