/** Inspector artwork only. Its ring stays on the recorded point, including when seeking backwards. */
export function drawReplayGhost(c: CanvasRenderingContext2D, x: number, y: number, tick: number,
  horizontalSpeed: number, gaze: number, scale = 1): void {
  const turn = Math.max(-1, Math.min(1, horizontalSpeed / 3));
  const breath = Math.sin(tick * .12);
  const hem = Math.sin(tick * .25) * 2.5;
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  const halo = c.createRadialGradient(0, -20, 2, 0, -20, 42);
  halo.addColorStop(0, 'rgba(170,255,221,.21)');
  halo.addColorStop(1, 'rgba(157,247,209,0)');
  c.fillStyle = halo;
  c.fillRect(-43, -63, 86, 86);
  c.fillStyle = '#123c35';
  c.strokeStyle = '#b4fbe1';
  c.lineWidth = 1.7;
  c.beginPath(); c.ellipse(0, 0, 11, 4.4, 0, 0, 2 * Math.PI); c.fill(); c.stroke();
  c.fillStyle = '#f5ffe8';
  c.beginPath(); c.arc(0, 0, 2.4, 0, 2 * Math.PI); c.fill();

  // The crown leads. The hem catches up with the direction of travel.
  c.translate(0, -3 - (breath + 1) * 1.8);
  c.rotate(turn * .075);
  const drift = -turn * 6;
  const linen = c.createLinearGradient(-20, -46, 24, -13);
  linen.addColorStop(0, '#c5d9c5');
  linen.addColorStop(.28, '#fff6da');
  linen.addColorStop(.55, '#fff9e6');
  linen.addColorStop(.79, '#d3e0c8');
  linen.addColorStop(1, '#90b5a3');
  c.fillStyle = linen;
  c.strokeStyle = '#193830';
  c.lineJoin = 'round'; c.lineCap = 'round'; c.lineWidth = 2.4;
  c.beginPath();
  c.moveTo(-25 + drift, -7 + hem);
  c.bezierCurveTo(-20 + drift, -17, -22, -31, -18, -42);
  c.bezierCurveTo(-13, -56, -3, -61, 7, -57);
  c.bezierCurveTo(18, -53, 20, -46, 19, -34);
  c.bezierCurveTo(18, -23, 22 + drift, -14, 26 + drift, -8 - hem);
  c.quadraticCurveTo(22 + drift, -12, 16 + drift, -7 - hem);
  c.quadraticCurveTo(11 + drift, -1, 7 + drift, -8);
  c.quadraticCurveTo(3 + drift, -13, -2 + drift, -6 + hem);
  c.quadraticCurveTo(-7 + drift, 0, -12 + drift, -8);
  c.quadraticCurveTo(-15 + drift, -13, -20 + drift, -8 + hem);
  c.closePath(); c.fill(); c.stroke();
  c.strokeStyle = '#94b39e'; c.lineWidth = 1.6;
  c.beginPath(); c.moveTo(-11, -33); c.quadraticCurveTo(-10, -23, -16 + drift, -12 + hem);
  c.moveTo(8, -29); c.quadraticCurveTo(8, -21, 14 + drift, -12 - hem); c.stroke();
  c.strokeStyle = '#fbf9df'; c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(-15, -39); c.quadraticCurveTo(-14, -51, -3, -55); c.stroke();
  const lookX = Math.cos(gaze) * 2, lookY = Math.sin(gaze) * 1.5;
  c.fillStyle = '#1b2b24';
  c.beginPath(); c.ellipse(-6 + lookX, -40 + lookY, 3.6, 5.6, .22, 0, 2 * Math.PI); c.fill();
  c.beginPath(); c.ellipse(6 + lookX, -42 + lookY, 3.1, 5.1, .26, 0, 2 * Math.PI); c.fill();
  c.restore();
}
