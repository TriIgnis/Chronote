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

function draggedBallPosition(moving, cursor, workArea, size, inset) {
 return clampBallPosition({
  x: Math.round(moving.x + cursor.x - moving.cursorX),
  y: Math.round(moving.y + cursor.y - moving.cursorY),
 }, workArea, size, inset);
}

module.exports = { clampBallPosition, draggedBallPosition };
