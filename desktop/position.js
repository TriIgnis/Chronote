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

module.exports = { clampBallPosition };
