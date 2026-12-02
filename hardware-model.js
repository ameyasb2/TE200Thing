"use strict";

class HardwareModel {
  constructor(canvas, onScreenReady) {
    this.canvas = canvas;
    this.gl = canvas.getContext("webgl", {alpha:true, antialias:true});
    if (!this.gl) throw Error("WebGL unavailable");
    this.meshes = this.buildModels();
    const gl = this.gl;
    const program = gl.createProgram();
    const shaders = [
      [gl.VERTEX_SHADER, `
        attribute vec3 position, normal, color;
        uniform vec3 offset;
        uniform vec2 yaw, pitch, roll, extent;
        uniform float scale, selection;
        varying mediump vec3 shade;
        varying mediump vec2 screenUV;
        vec3 rotate(vec3 v) {
          v = vec3(v.x*yaw.x + v.z*yaw.y, v.y, v.z*yaw.x - v.x*yaw.y);
          v = vec3(v.x, v.y*pitch.x - v.z*pitch.y, v.y*pitch.y + v.z*pitch.x);
          return vec3(v.x*roll.x - v.y*roll.y, v.x*roll.y + v.y*roll.x, v.z);
        }
        void main() {
          vec3 p = rotate(position + offset);
          gl_Position = vec4(p.xy * scale / extent, -p.z / 750.0, 1.0);
          vec3 n = normalize(rotate(normal));
          vec3 key = normalize(vec3(-0.55,0.8,1.0));
          float light = 0.44 + 0.51*max(0.0, dot(n,key)) + 0.15*max(0.0,dot(n,vec3(0.7,0.0,-0.7)));
          float spec = pow(max(0.0, dot(n,normalize(key+vec3(0.0,0.0,1.0)))), 22.0);
          shade = color*light + spec*0.13 + selection*vec3(0.055,0.04,0.065);
          screenUV = vec2(position.x/98.0+0.5,0.5-(position.y-47.0)/88.0);
        }
      `],
      [gl.FRAGMENT_SHADER, `
        precision mediump float;
        varying mediump vec3 shade;
        varying mediump vec2 screenUV;
        uniform float textured;
        uniform sampler2D screenImage;
        void main() {
          gl_FragColor = textured > 0.5 ? texture2D(screenImage,screenUV) : vec4(shade,1.0);
        }
      `],
    ];
    for (const [kind, source] of shaders) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    this.uniforms = Object.fromEntries(["offset","yaw","pitch","roll","extent","scale","selection","textured","screenImage"]
      .map(name => [name, gl.getUniformLocation(program, name)]));
    this.attributes = ["position","normal","color"].map(name => gl.getAttribLocation(program, name));
    for (const mesh of Object.values(this.meshes)) {
      mesh.buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.vertices), gl.STATIC_DRAW);
      mesh.count = mesh.vertices.length / 9;
    }
    gl.enable(gl.DEPTH_TEST);
    this.initScreen(onScreenReady);
  }

  initScreen(onScreenReady) {
    const gl = this.gl;
    const texture = gl.createTexture();
    const screen = document.createElement("canvas");
    screen.width = 512;
    screen.height = 460;
    function upload(cover) {
      if (gl.isContextLost()) return;
      const ctx = screen.getContext("2d");
      const rect = (x,y,w,h,color) => { ctx.fillStyle=color; ctx.fillRect(x,y,w,h); };
      const text = (label,x,y,size,color="#123d43",weight=650) => {
        ctx.fillStyle=color;
        ctx.font=weight+" "+size+"px system-ui, sans-serif";
        ctx.fillText(label,x,y);
      };
      rect(0,0,512,460,"#f4faf5");
      rect(0,0,512,47,"#124b4f");
      rect(15,19,9,9,"#bcf790");
      text("OFFLINE",32,29,18,"#e7fff0");
      text("▣  Demo card",352,29,18,"#e7fff0");
      rect(0,47,512,57,"#d3eee4");
      rect(78,58,137,34,"#08736a");
      text("Music",16,83,20);
      text("Now Playing",86,82,19,"#ffffff");
      text("Videos",233,83,20);
      text("Stats",323,83,20);
      text("Settings",395,83,20);
      rect(14,118,279,263,"#377f8e");
      if (cover) ctx.drawImage(cover,14,118,279,263);
      const tint=ctx.createLinearGradient(0,185,0,381);
      tint.addColorStop(0,"#04282a00");
      tint.addColorStop(1,"#04282af5");
      rect(14,118,279,263,tint);
      text("NOW PLAYING",27,300,17,"#d3eee4",750);
      text("Glass Harbor",27,339,35,"#ffffff",800);
      text("Mira Vale · Tidal Forms",27,364,18,"#ffffff");
      text("PLAY QUEUE",310,148,16,"#08736a",750);
      text("Up next",310,184,32);
      text("Item 1 of 2",310,213,17);
      rect(310,230,189,2,"#cadbd1");
      text("Surface Tension",310,262,20);
      text("Mira Vale",310,288,17);
      rect(0,397,512,63,"#d3eee4");
      text("Ⅱ  Glass Harbor",13,435,19);
      text("0:42",175,435,17);
      rect(222,425,225,5,"#a5bbb3");
      rect(222,425,91,5,"#08736a");
      text("1:44",459,435,17);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D,texture);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,screen);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    }
    upload(null);
    gl.uniform1i(this.uniforms.screenImage,0);
    const cover = new Image();
    cover.onload = () => { upload(cover); onScreenReady(); };
    cover.src = "assets/cover0.jpg";
  }

  buildModels() {
    const meshes = {};
    let vertices;
    const group = name => { vertices = []; meshes[name] = {vertices}; };
    function triangle(a,b,c,hex) {
      const u = b.map((value,i) => value-a[i]);
      const v = c.map((value,i) => value-a[i]);
      const n = [u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
      const length = Math.hypot(...n);
      if (length < .0001) return;
      const color = [16,8,0].map(shift => ((hex >> shift) & 255)/255);
      for (const point of [a,b,c]) vertices.push(...point,...n.map(value => value/length),...color);
    }
    function outline(x,y,w,h,r,z) {
      const corners = [[1,1],[-1,1],[-1,-1],[1,-1]];
      return corners.flatMap(([sx,sy],corner) => Array.from({length:7},(_,i) => {
        const angle = (corner + i/6) * Math.PI/2;
        return [x+sx*(w/2-r)+r*Math.cos(angle),y+sy*(h/2-r)+r*Math.sin(angle),z];
      }));
    }
    function surface(a,b,color) {
      for (let i=0; i<a.length; i++) {
        const j=(i+1)%a.length;
        triangle(a[i],a[j],b[j],color);
        triangle(a[i],b[j],b[i],color);
      }
    }
    function solid(x,y,w,h,r,z,depth,face,edge=face) {
      const back = outline(x,y,w,h,r,z-depth/2);
      const front = outline(x,y,w,h,r,z+depth/2);
      surface(back,front,edge);
      for (let i=0; i<front.length; i++) {
        const j=(i+1)%front.length;
        triangle([x,y,front[i][2]],front[i],front[j],face);
        triangle([x,y,back[i][2]],back[j],back[i],edge);
      }
    }
    function frame(y,w,h,r,t,z,depth,face,edge) {
      const bevel = Math.min(1.6,t/3,depth/3);
      const outerShoulder=outline(0,y,w,h,r,z+depth/2-bevel);
      const outerFront=outline(0,y,w-2*bevel,h-2*bevel,r-bevel,z+depth/2);
      const outerBack=outline(0,y,w,h,r,z-depth/2);
      const innerFront=outline(0,y,w-t*2,h-t*2,Math.max(0,r-t),z+depth/2);
      const innerBack=outline(0,y,w-t*2,h-t*2,Math.max(0,r-t),z-depth/2);
      surface(outerBack,outerShoulder,edge);
      surface(outerShoulder,outerFront,face);
      surface(innerFront,innerBack,edge);
      surface(outerFront,innerFront,face);
      surface(innerBack,outerBack,edge);
    }
    function cellSection(x,y,r,length,body,cap) {
      const ring = end => Array.from({length:24},(_,i) => {
        const angle = i * Math.PI / 12;
        return [x + r * Math.cos(angle), y + end * length / 2, r * Math.sin(angle)];
      });
      const base = ring(-1), top = ring(1);
      surface(top,base,body);
      for (let i=0;i<top.length;i++) {
        const next = (i+1) % top.length;
        triangle([x,top[i][1],0],top[next],top[i],cap);
        triangle([x,base[i][1],0],base[i],base[next],cap);
      }
    }

    group("front");
    frame(0,144,232,22,7,0,12,0x8165ac,0x594577);
    frame(47,122,112,13,4,5,5,0xa795c5,0x695687);
    frame(-57,76,76,38,3,5,5,0xa99abd,0x695687);
    solid(0,-12,131,17,5,1,5,0x80699e);
    for (const x of [-60,60]) for (const y of [-100,100]) {
      solid(x,y,8,8,4,7,2,0xb9b6bd,0x686471);
      solid(x,y,5,1,0,8.1,.2,0x47424e);
      solid(x,y,1,5,0,8.2,.2,0x47424e);
    }

    group("display");
    solid(0,47,113,104,11,0,12,0x39383d,0x78777d);
    solid(0,47,103,93,8,7,2,0x17191c);
    solid(0,-13,25,25,2,-3,2,0xb77d36,0x764c28);
    for (let i=0;i<8;i++) solid(-10+i*2.8,-22,1,6,0,-1.8,.4,0xe6b76e);

    group("screenSurface");
    const pixels = outline(0,47,98,88,5,8.1);
    for (let i=0;i<pixels.length;i++) {
      triangle([0,47,8.1],pixels[i],pixels[(i+1)%pixels.length],0xffffff);
    }

    group("board");
    solid(0,0,105,191,9,0,5,0x245c4d,0x17362e);
    solid(0,11,66,121,5,4,3,0x24363c,0x131c27);
    solid(0,23,46,48,3,8,6,0xc4cbdc,0x797f96);
    solid(0,-27,21,15,2,8,5,0x151c29,0x333d49);
    solid(0,-50,24,12,2,8,7,0xc7cfdb,0x717984);
    solid(0,-55,15,2,1,9,2,0x262838);
    for (const x of [-37,37]) {
      solid(x,9,9,112,2,5,6,0x161a24);
      for (let i=0;i<14;i++) solid(x,-40+i*7.5,3,3,0,10,4,0xf3c36a,0x9f6e32);
    }
    for (let i=0;i<5;i++) {
      solid(-17+i*8.5,59,2,15,0,6,1,0xc29450);
      if (i<4) solid(-13+i*8.5,i%2 ? 52 : 66,8,2,0,6,1,0xc29450);
    }
    for (const x of [-42,42]) for (const y of [-80,80]) solid(x,y,9,9,4.5,4,2,0xf9cc6f,0x905d30);
    // Separate SD reader and DAC footprints on the carrier board.
    solid(-22,-74,35,27,2,6,5,0xa7b5bd,0x697b87);
    solid(-22,-86,25,3,1,8,2,0x272b35);
    solid(-22,-93,22,14,2,8,2,0x294668);
    solid(21,-73,37,29,3,6,3,0x297ca2,0x215774);
    solid(13,-71,11,11,1,9,3,0x252936);
    for (const x of [23,28,33]) solid(x,-62,2,3,0,9,1,0xe7c478);
    solid(38,-78,21,14,2,11,13,0x2c303b,0x191c27);
    solid(43,-78,10,10,5,18,2,0xb9beca);
    solid(43,-78,6,6,3,19.5,1,0x11131a);
    for (const side of [-1,1]) {
      for (let i=0;i<7;i++) {
        solid(side*48,-46+i*14,4,2,0,2.6,.5,i%2 ? 0xaaa598 : 0x4b7761);
        solid(side*45,-46+i*14,2,2,0,2.6,.5,0xc0a971);
      }
    }

    group("battery");
    for (const x of [-15,15]) {
      cellSection(x,-8,12,92,0x565568,0xa9aabc);
      cellSection(x,46,12,16,0xc38247,0xd2a537);
      cellSection(x,56,5,4,0xb9becc,0xe0e3ec);
    }

    group("controls");
    solid(0,-56,111,85,12,0,6,0x4c465c,0x383143);
    solid(0,-57,68,68,34,6,10,0xc9c7cf,0x88838d);
    solid(0,-57,28,28,14,12,5,0x655571,0x4b4355);
    triangle([-4,-62,15],[5,-57,15],[-4,-52,15],0xffffff);
    solid(-43,-83,18,18,9,6,7,0xd9b4f8,0x8454b8);
    for (const [x,y] of [[0,-32],[0,-82],[-25,-57],[25,-57]]) solid(x,y,5,5,2.5,12,2,0x7548a6);

    group("rear");
    solid(0,0,144,232,22,-5,7,0x567d91,0x345464);
    frame(0,144,232,22,5,0,16,0x7499aa,0x48697a);
    for (const x of [-57,57]) for (const y of [-92,92]) {
      solid(x,y,11,11,5.5,4,8,0x7997a2,0x4e737f);
      solid(x,y,4,4,2,8.2,.4,0x263b41);
    }
    return meshes;
  }

  render(parts, pose) {
    const gl = this.gl;
    const {canvas, uniforms, attributes} = this;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const pixelsWide = Math.round(width*ratio), pixelsHigh = Math.round(height*ratio);
    if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
      canvas.width = pixelsWide;
      canvas.height = pixelsHigh;
    }
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform2f(uniforms.extent,width/2,height/2);
    gl.uniform1f(uniforms.scale,pose.scale);
    for (const axis of ["yaw","pitch","roll"]) {
      const angle = pose[axis]*Math.PI/180;
      gl.uniform2f(uniforms[axis],Math.cos(angle),Math.sin(angle));
    }
    function draw(mesh,textured) {
      gl.uniform1f(uniforms.textured,Number(textured));
      gl.bindBuffer(gl.ARRAY_BUFFER,mesh.buffer);
      for (const [i, attribute] of attributes.entries()) {
        gl.enableVertexAttribArray(attribute);
        gl.vertexAttribPointer(attribute,3,gl.FLOAT,false,36,i*12);
      }
      gl.drawArrays(gl.TRIANGLES,0,mesh.count);
    }
    for (const part of parts) {
      gl.uniform3f(uniforms.offset,part.x*pose.spread,-part.y*pose.spread,part.z*(1+.2*pose.spread));
      gl.uniform1f(uniforms.selection,Number(part === pose.active));
      draw(this.meshes[part.id],false);
      if (part.id === "display") draw(this.meshes.screenSurface,true);
    }
  }
}
