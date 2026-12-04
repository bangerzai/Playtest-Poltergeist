// A full-screen triangle shades the same ledges and player as the 2D demo.
export function createWebGLRenderer(canvas, cameraY) {
  const gl = canvas.getContext('webgl');
  if (!gl) throw new Error('Ledge Hop needs WebGL on this page.');
  function shader(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl.VERTEX_SHADER, `
    attribute vec2 position;
    void main() { gl_Position = vec4(position, 0., 1.); }
  `));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `
    precision highp float;
    uniform vec2 size;
    uniform float camera, recording;
    uniform vec4 player;
    uniform vec3 ledges[2];
    bool inside(vec2 point, vec4 box) {
      return all(greaterThanEqual(point, box.xy)) && all(lessThan(point, box.xy + box.zw));
    }
    void main() {
      vec2 screen = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
      vec2 world = screen + vec2(0., camera);
      vec3 color = mix(vec3(34,56,74), vec3(14,26,34), screen.y / size.y);
      for (int i = 0; i < 2; ++i) {
        vec3 s = ledges[i];
        if (inside(world, vec4(s.xy, s.z, 500.)))
          color = world.y < s.y + 5. ? vec3(159,208,138) : vec3(59,47,42);
      }
      if (inside(world, player)) color = vec3(245,235,211);
      if (inside(world, vec4(player.xy + vec2(8,5), 3., 3.))) color = vec3(16,27,23);
      if (recording > .5 && distance(screen, vec2(size.x - 16., 15.)) < 5.) color = vec3(255,107,94);
      gl_FragColor = vec4(color / 255., 1.);
    }
  `));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const attr = gl.getAttribLocation(program, 'position');
  gl.enableVertexAttribArray(attr);
  gl.vertexAttribPointer(attr, 2, gl.FLOAT, false, 0, 0);
  const uniform = name => gl.getUniformLocation(program, name);
  gl.uniform2f(uniform('size'), canvas.width, canvas.height);
  gl.uniform1f(uniform('camera'), cameraY);
  const player = uniform('player'), recording = uniform('recording');
  const ledges = [uniform('ledges[0]'), uniform('ledges[1]')];
  return (p, platforms, active) => {
    gl.uniform4f(player, p.x, p.y - p.h, p.w, p.h);
    gl.uniform1f(recording, active ? 1 : 0);
    platforms.forEach((s, i) => gl.uniform3f(ledges[i], s.x, s.y, s.w));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}
