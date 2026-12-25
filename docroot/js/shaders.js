const VERTEX_SHADER_SRC = `
attribute vec2 aPos;
varying vec2 vUv;

void main() {
	vUv = aPos * 0.5 + 0.5;
	gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_PRECISION = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`;

const GRADIENT_FRAG_SRC = FRAG_PRECISION + `
uniform sampler2D uPrevBase;
uniform int uHasPrev;
uniform int uMaskMode;
uniform float uMaskPhase;
uniform float uCutSeed;
uniform float uPersistChance;
uniform float uChaos;

uniform vec2 uResolution;
uniform float uDpr;
uniform vec4 uBgPosSize;
uniform int uLayerCount;
uniform vec3 uAngles;
uniform vec4 uColor1_0;
uniform vec4 uColor2_0;
uniform vec2 uStops_0;
uniform vec4 uColor1_1;
uniform vec4 uColor2_1;
uniform vec2 uStops_1;
uniform vec4 uColor1_2;
uniform vec4 uColor2_2;
uniform vec2 uStops_2;

varying vec2 vUv;

float hash21(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}

vec4 evalLayer(vec2 localPx, vec2 size, float rad, vec4 c1, vec4 c2, vec2 stops) {
	vec2 dir = vec2(sin(rad), -cos(rad));
	float gradLen = max(abs(dir.x) * size.x + abs(dir.y) * size.y, 1.0);
	float t = dot(localPx - 0.5 * size, dir) / gradLen + 0.5;

	float s1 = stops.x;
	float s2 = max(stops.y, s1);

	vec4 p1 = vec4(c1.rgb * c1.a, c1.a);
	vec4 p2 = vec4(c2.rgb * c2.a, c2.a);

	if (t <= s1) {
		return p1;
	}
	if (t <= s2) {
		float f = (s2 > s1) ? (t - s1) / (s2 - s1) : 1.0;
		return mix(p1, p2, clamp(f, 0.0, 1.0));
	}
	float f = (s2 < 1.0) ? (t - s2) / (1.0 - s2) : 1.0;
	return mix(p2, vec4(0.0), clamp(f, 0.0, 1.0));
}

void main() {
	// Match CSS top-left pixel space and background-position/size tiling
	vec2 cssRes = max(uResolution / uDpr, vec2(1.0));
	vec2 cssPx = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y) / uDpr;
	vec2 size = max(uBgPosSize.zw, vec2(1.0));
	vec2 tileCoord = floor((cssPx - uBgPosSize.xy) / size);

	bool drawNew = true;
	if (uHasPrev == 1 && uMaskMode > 0) {
		if (uMaskMode == 1) {
			drawNew = mod(tileCoord.y + uMaskPhase, 2.0) < 0.5;
		} else if (uMaskMode == 2) {
			drawNew = mod(tileCoord.x + uMaskPhase, 2.0) < 0.5;
		} else if (uMaskMode == 3) {
			drawNew = mod(tileCoord.x + tileCoord.y + uMaskPhase, 2.0) < 0.5;
		} else if (uMaskMode == 4) {
			float h = hash21(tileCoord + vec2(uCutSeed * 17.3, uCutSeed * 31.7));
			drawNew = h > uPersistChance;
		} else if (uMaskMode == 5) {
			float bandH = max(size.y * 0.25, 16.0);
			drawNew = mod(floor(cssPx.y / bandH) + uMaskPhase, 2.0) < 0.5;
		} else if (uMaskMode == 6) {
			vec2 macro = floor(tileCoord * 0.5);
			float h = hash21(macro + vec2(uCutSeed * 13.1, uCutSeed * 29.3));
			drawNew = h > uPersistChance;
		}
	}

	if (!drawNew) {
		// Step-degrade surviving blocks on each cut as chaos increases
		float bHash = hash21(tileCoord + vec2(uCutSeed * 7.1, uCutSeed * 19.9));
		vec2 driftPx = (vec2(bHash, fract(bHash * 37.3)) - 0.5) * (uChaos * 6.0);
		vec2 prevUv = clamp(vUv + driftPx / cssRes, 0.0, 1.0);

		vec2 chromaOff = vec2(uChaos * 3.5, 0.0) / cssRes;
		vec3 prevRgb;
		prevRgb.r = texture2D(uPrevBase, clamp(prevUv + chromaOff, 0.0, 1.0)).r;
		prevRgb.g = texture2D(uPrevBase, prevUv).g;
		prevRgb.b = texture2D(uPrevBase, clamp(prevUv - chromaOff, 0.0, 1.0)).b;

		float levels = mix(64.0, 6.0, uChaos * uChaos);
		vec3 crushed = floor(prevRgb * levels + 0.5) / levels;
		prevRgb = mix(prevRgb, crushed, uChaos * 0.75);

		gl_FragColor = vec4(prevRgb, 1.0);
		return;
	}

	vec2 tileUV = fract((cssPx - uBgPosSize.xy) / size);
	vec2 localPx = tileUV * size;

	// CSS pink (#ffc0cb) base
	vec3 outRgb = vec3(1.0, 0.752941, 0.796078);

	// Composite back-to-front so layer 0 sits on top as in CSS
	if (uLayerCount >= 3) {
		vec4 l2 = evalLayer(localPx, size, uAngles.z, uColor1_2, uColor2_2, uStops_2);
		outRgb = l2.rgb + outRgb * (1.0 - l2.a);
	}
	if (uLayerCount >= 2) {
		vec4 l1 = evalLayer(localPx, size, uAngles.y, uColor1_1, uColor2_1, uStops_1);
		outRgb = l1.rgb + outRgb * (1.0 - l1.a);
	}
	if (uLayerCount >= 1) {
		vec4 l0 = evalLayer(localPx, size, uAngles.x, uColor1_0, uColor2_0, uStops_0);
		outRgb = l0.rgb + outRgb * (1.0 - l0.a);
	}

	gl_FragColor = vec4(outRgb, 1.0);
}
`;

const BLIT_FRAG_SRC = FRAG_PRECISION + `
uniform sampler2D uTexture;
varying vec2 vUv;

void main() {
	gl_FragColor = texture2D(uTexture, vUv);
}
`;

const DECAY_FRAG_SRC = FRAG_PRECISION + `
uniform sampler2D uTexture;
uniform vec4 uPos;
uniform int uFreakMode;
uniform float uTime;
uniform float uChaos;

varying vec2 vUv;

float hash21(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}

void main() {
	vec2 uv = vUv;
	float t = mod(uTime, 3600.0);
	float boost = (uFreakMode > 0) ? 1.4 : 1.0;
	float c = clamp(uChaos * boost, 0.0, 1.2);

	// Occasional horizontal macro-row slip scaled by chaos
	float rowId = floor(uv.y * 24.0);
	float rowRand = hash21(vec2(rowId, floor(t * 2.5)));
	if (rowRand > (0.96 - c * 0.14)) {
		uv.x = fract(uv.x + (rowRand - 0.5) * 0.14 * c);
	}

	// Subtle chroma lag and bitcrush grain
	float shift = (0.003 + c * 0.012) * sin(t * 2.0 + uPos.w * 0.01);
	vec3 rgb;
	rgb.r = texture2D(uTexture, clamp(uv + vec2(shift, 0.0), 0.0, 1.0)).r;
	rgb.g = texture2D(uTexture, clamp(uv, 0.0, 1.0)).g;
	rgb.b = texture2D(uTexture, clamp(uv - vec2(shift, 0.0), 0.0, 1.0)).b;

	float grain = (hash21(uv * 256.0 + floor(t * 18.0)) - 0.5) * (0.05 + c * 0.08);
	rgb += vec3(grain);

	gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), 1.0);
}
`;

const GLITCH_FRAG_SRC = FRAG_PRECISION + `
uniform sampler2D uTexture;
uniform vec4 uPos;
uniform int uFreakMode;
uniform float uTime;
uniform float uChaos;

varying vec2 vUv;

void main() {
	vec2 uv = vUv;
	float cScale = 1.0 + uChaos * 0.85;

	if (uFreakMode == 0) {
		uv.x += sin(uv.y * 12.0 + uTime * 1.5 + uPos.x * 0.02) * 0.008 * cScale;
	} else if (uFreakMode == 1) {
		uv.x += sin(uv.y * (10.0 + uPos.x * 0.08) + uTime * 3.0) * 0.06 * cScale;
	} else if (uFreakMode == 2) {
		uv.y += cos(uv.x * (10.0 + uPos.y * 0.08) + uTime * 3.0) * 0.06 * cScale;
	} else if (uFreakMode == 3) {
		uv += sin(uPos.xy * 0.01 + uTime * 2.0) * 0.05 * cScale;
	} else if (uFreakMode == 4) {
		float d = distance(uv, vec2(0.5));
		uv = (uv - 0.5) * (1.0 + sin(d * (12.0 + uPos.z * 0.05) - uTime * 4.0) * 0.14 * cScale) + 0.5;
	} else if (uFreakMode == 5) {
		uv.x += sin(uv.y * 24.0 + uTime * 4.0) * 0.04 * cScale;
		uv.y += cos(uv.x * 18.0 - uTime * 3.0) * 0.04 * cScale;
	}

	uv = clamp(uv, 0.0, 1.0);

	float shiftAmp = ((uFreakMode > 0) ? 0.022 : 0.01) * cScale;
	float shift = sin(uPos.w * 0.01 + uTime * 2.0) * shiftAmp;

	vec4 col = texture2D(uTexture, uv);
	col.r = texture2D(uTexture, clamp(uv + vec2(shift, 0.0), 0.0, 1.0)).r;
	col.b = texture2D(uTexture, clamp(uv - vec2(shift, 0.0), 0.0, 1.0)).b;

	gl_FragColor = vec4(col.rgb, 1.0);
}
`;

const SPIRAL_FRAG_SRC = FRAG_PRECISION + `
uniform sampler2D uTexture;
uniform vec4 uPos;
uniform int uFreakMode;
uniform float uTime;
uniform float uChaos;
uniform vec2 uGravityCenter;
uniform vec2 uResolution;

varying vec2 vUv;

void main() {
	vec2 uv = vUv;
	vec2 center = uGravityCenter / max(uResolution, vec2(1.0));
	float cScale = 1.0 + uChaos * 0.65;

	float dist = distance(uv, center);
	float angle = atan(uv.y - center.y, uv.x - center.x);
	float spiral = sin(dist * 10.0 + uTime) * 0.12 * cScale;
	vec2 spiralOffset = vec2(cos(angle + spiral), sin(angle + spiral)) * dist * 0.1 * cScale;

	// Accumulate 8-sample spiral motion blur with per-channel RGB bleed
	float bleed = sin(uTime * 1.5 + dist * 10.0) * 0.12 * cScale;
	vec3 accum = vec3(0.0);
	for (int i = 0; i < 8; i++) {
		float t = float(i) / 8.0;
		vec2 baseOff = spiralOffset * t;
		accum.r += texture2D(uTexture, clamp(uv + baseOff * (1.0 + bleed), 0.0, 1.0)).r;
		accum.g += texture2D(uTexture, clamp(uv + baseOff, 0.0, 1.0)).g;
		accum.b += texture2D(uTexture, clamp(uv + baseOff * (1.0 - bleed), 0.0, 1.0)).b;
	}
	vec4 color = vec4(accum / 8.0, 1.0);

	if (uFreakMode > 0) {
		vec2 glitchUV = uv;
		if (uFreakMode == 1) {
			glitchUV.x += sin(uv.y * (10.0 + uPos.x * 0.05) + uTime * 2.0) * 0.08;
		} else if (uFreakMode == 2) {
			glitchUV.y += cos(uv.x * (10.0 + uPos.y * 0.05) + uTime * 2.0) * 0.08;
		} else if (uFreakMode == 3) {
			glitchUV += sin(uPos.xy * 0.01 + uTime) * 0.08;
		} else {
			float d = distance(glitchUV, vec2(0.5));
			glitchUV = (glitchUV - 0.5) * (1.0 + sin(d * (10.0 + uPos.z * 0.04) - uTime * 3.0) * 0.15) + 0.5;
		}
		color = mix(color, texture2D(uTexture, clamp(glitchUV, 0.0, 1.0)), 0.45);
	}

	gl_FragColor = vec4(color.rgb, 1.0);
}
`;

const CRAZY_FRAG_SRC = FRAG_PRECISION + `
uniform sampler2D uTexture;
uniform vec4 uPos;
uniform int uFreakMode;
uniform float uTime;
uniform float uChaos;

varying vec2 vUv;

float random(vec2 st) {
	return fract(sin(dot(st.xy, vec2(12.9898, 78.233))) * 43758.5453123);
}

void main() {
	vec2 uv = vUv;
	float t = mod(uTime, 3600.0);
	float boost = ((uFreakMode > 0) ? 1.5 : 1.0) * (1.0 + uChaos * 0.6);

	// Block glitch displacement
	vec2 blockUV = floor(uv * 28.0);
	float blockNoise = random(blockUV + floor(t * 2.0));
	float blockHit = step(0.95 - uChaos * 0.08, blockNoise);
	if (blockHit > 0.5) {
		uv.x = fract(uv.x + 0.18);
	}

	// RGB split before scanlines so scanlines are preserved
	float rgbOffset = sin(t * 2.5) * 0.025 * boost;
	vec3 rgb;
	rgb.r = texture2D(uTexture, clamp(uv + vec2(rgbOffset, rgbOffset), 0.0, 1.0)).r;
	rgb.g = texture2D(uTexture, clamp(uv, 0.0, 1.0)).g;
	rgb.b = texture2D(uTexture, clamp(uv - vec2(rgbOffset, -rgbOffset), 0.0, 1.0)).b;

	if (blockHit > 0.5) {
		rgb *= vec3(1.15, 0.85, 1.05);
	}

	// Wave echo
	float wave1 = sin(uv.y * 40.0 + t * 2.5) * 0.006 * boost;
	float wave2 = cos(uv.x * 30.0 - t * 3.0) * 0.004 * boost;
	rgb = mix(rgb, texture2D(uTexture, clamp(uv + vec2(wave1, wave2), 0.0, 1.0)).rgb, 0.25);

	// VHS tracking drift
	float tracking = sin(uv.y * 10.0 + t) * sin(t * 1.5) * 0.02 * boost;
	rgb = mix(rgb, texture2D(uTexture, clamp(uv + vec2(tracking, 0.0), 0.0, 1.0)).rgb, 0.18);

	// Scanlines
	float scanline = sin(uv.y * 360.0 + t * 12.0) * 0.1;
	rgb += vec3(scanline);

	// Subtle tear lines and static (bounded below harsh strobe contrast)
	float tearNoise = step(0.975 - uChaos * 0.02, random(vec2(floor(uv.y * 70.0), floor(t * 2.0))));
	rgb = mix(rgb, vec3(1.0), tearNoise * 0.22);

	float staticNoise = (random(uv + floor(t * 24.0) * 0.1) - 0.5) * (0.12 + uChaos * 0.06);
	rgb += vec3(staticNoise);

	gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), 1.0);
}
`;

const BUFFER_FRAG_SRC = FRAG_PRECISION + `
uniform sampler2D uTexture;
uniform sampler2D uPreviousFrame;
uniform float uTime;
uniform float uMixAmount;

varying vec2 vUv;

void main() {
	vec4 currentFrame = texture2D(uTexture, vUv);
	vec4 lastFrame = texture2D(uPreviousFrame, vUv);

	float brightness = dot(currentFrame.rgb, vec3(0.299, 0.587, 0.114));
	float blurAmount = mix(0.25, 0.65, brightness);
	float decay = clamp(uMixAmount * (0.85 + sin(uTime * 2.0) * 0.1), 0.0, 0.92);

	gl_FragColor = vec4(mix(currentFrame.rgb, lastFrame.rgb, decay * blurAmount), 1.0);
}
`;

const CHAOS_RAMP_SEC = 75;

const CHIP_VERT_SRC = `
attribute vec2 aPos;
uniform vec3 uAngularVelocity;
uniform float uAge;
uniform vec2 uCenter;
uniform vec2 uScale;
varying vec2 vUV;
varying vec3 vNormal;

// Rodrigues' formula keeps the spin axis fixed in world space.
vec3 spin(vec3 p) {
	float speed = length(uAngularVelocity);
	vec3 axis = uAngularVelocity / speed;
	float angle = speed * uAge;
	float c = cos(angle);
	return p * c + cross(axis, p) * sin(angle) + axis * dot(axis, p) * (1.0 - c);
}

void main() {
	// Map the square grid onto a disk, then bend it into a saddle.
	vec2 d = aPos * sqrt(1.0 - 0.5 * aPos.yx * aPos.yx);
	vec2 p = d * vec2(1.0, 0.74);
	vec3 point = spin(vec3(p, 0.52 * (p.x*p.x - p.y*p.y)));
	vNormal = spin(vec3(-1.04*p.x, 1.04*p.y, 1.0));
	vUV = d * 0.5 + 0.5;
	gl_Position = vec4(uCenter + point.xy * uScale, -0.5 * point.z, 1.0);
}
`;

const CHIP_FRAG_SRC = `
precision mediump float;
uniform sampler2D uTexture;
varying vec2 vUV;
varying vec3 vNormal;

void main() {
	vec3 n = normalize(vNormal);
	if (!gl_FrontFacing) n = -n;
	float diffuse = max(0.0, dot(n, normalize(vec3(-0.5, 0.7, 0.6))));
	float rim = pow(1.0 - abs(n.z), 3.0);
	vec3 color = texture2D(uTexture, vUV).rgb;
	gl_FragColor = vec4(color * (0.55 + 0.65 * diffuse) + 0.24 * rim, 1.0);
}
`;

function createChipMesh(gl) {
	const vertices = [];
	const steps = 32;
	for (let i = 0; i < steps; i++) {
		for (let j = 0; j < steps; j++) {
			const x = 2 * i / steps - 1;
			const y = 2 * j / steps - 1;
			const right = x + 2 / steps;
			const top = y + 2 / steps;
			vertices.push(x, y, right, y, x, top, x, top, right, y, right, top);
		}
	}
	const buffer = gl.createBuffer();
	gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
	return { buffer, count: vertices.length / 2 };
}

class ShaderBackground {
	constructor(canvas, onContextLost = null) {
		this.canvas = canvas;
		this.onContextLost = onContextLost;
		this.gl = null;
		this.available = false;
		this.mode = 'glitch';
		this.reverbEnabled = true;
		this.persistEnabled = true;
		this.mixAmount = 0.85;
		this.dpr = 1;
		this.width = 0;
		this.height = 0;

		this.programs = {};
		this.fbos = {};
		this.quadBuffer = null;

		this.baseIdx = 0;
		this.baseReady = false;
		this.cutDirty = true;
		this.cutParams = { maskMode: 0, maskPhase: 0, cutSeed: 0, persistChance: 0 };
		this.chaosStartMs = null;
		this.chaosLevel = 0.12;

		this.prevFeedbackIdx = 0;
		this.feedbackReady = false;

		this.gradientLayers = [];
		this.bgPosSize = [0, 0, 250, 250];

		this.initContext();
	}

	initContext() {
		if (!this.canvas) {
			return;
		}
		const gl = this.canvas.getContext('webgl', {
			alpha: false,
			antialias: false,
			depth: true,
			stencil: false,
			preserveDrawingBuffer: false
		});

		if (!gl) {
			return;
		}

		this.gl = gl;

		try {
			this.chipMesh = createChipMesh(gl);
			this.programs = {
				chip:     this.createProgram(CHIP_VERT_SRC, CHIP_FRAG_SRC),
				gradient: this.createProgram(VERTEX_SHADER_SRC, GRADIENT_FRAG_SRC),
				blit:     this.createProgram(VERTEX_SHADER_SRC, BLIT_FRAG_SRC),
				decay:    this.createProgram(VERTEX_SHADER_SRC, DECAY_FRAG_SRC),
				glitch:   this.createProgram(VERTEX_SHADER_SRC, GLITCH_FRAG_SRC),
				spiral:   this.createProgram(VERTEX_SHADER_SRC, SPIRAL_FRAG_SRC),
				crazy:    this.createProgram(VERTEX_SHADER_SRC, CRAZY_FRAG_SRC),
				buffer:   this.createProgram(VERTEX_SHADER_SRC, BUFFER_FRAG_SRC)
			};

			this.quadBuffer = gl.createBuffer();
			gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer);
			gl.bufferData(
				gl.ARRAY_BUFFER,
				new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
				gl.STATIC_DRAW
			);

			this.available = true;
			this.resize();
		} catch (err) {
			this.available = false;
			this.gl = null;
			return;
		}

		this.canvas.addEventListener('webglcontextlost', (event) => {
			event.preventDefault();
			this.available = false;
			if (this.onContextLost) {
				this.onContextLost();
			}
		});
	}

	compileShader(type, source) {
		const gl = this.gl;
		const shader = gl.createShader(type);
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
			const log = gl.getShaderInfoLog(shader);
			gl.deleteShader(shader);
			throw new Error('Shader compile failed: ' + log);
		}
		return shader;
	}

	createProgram(vertSrc, fragSrc) {
		const gl = this.gl;
		const vert = this.compileShader(gl.VERTEX_SHADER, vertSrc);
		const frag = this.compileShader(gl.FRAGMENT_SHADER, fragSrc);
		const program = gl.createProgram();
		gl.attachShader(program, vert);
		gl.attachShader(program, frag);
		gl.linkProgram(program);
		gl.deleteShader(vert);
		gl.deleteShader(frag);

		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			const log = gl.getProgramInfoLog(program);
			gl.deleteProgram(program);
			throw new Error('Program link failed: ' + log);
		}

		return {
			program,
			aPos: gl.getAttribLocation(program, 'aPos'),
			uniforms: {}
		};
	}

	getUniform(prog, name) {
		if (!(name in prog.uniforms)) {
			prog.uniforms[name] = this.gl.getUniformLocation(prog.program, name);
		}
		return prog.uniforms[name];
	}

	createFBO(width, height) {
		const gl = this.gl;
		const texture = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

		const fbo = gl.createFramebuffer();
		gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);

		return { fbo, texture };
	}

	destroyFBOs() {
		const gl = this.gl;
		if (!gl) {
			return;
		}
		Object.values(this.fbos).forEach((entry) => {
			if (entry) {
				gl.deleteFramebuffer(entry.fbo);
				gl.deleteTexture(entry.texture);
			}
		});
		this.fbos = {};
		this.baseReady = false;
		this.feedbackReady = false;
		this.cutDirty = true;
	}

	resize() {
		if (!this.available) {
			return;
		}
		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		const cssW = this.canvas.clientWidth || window.innerWidth || 1;
		const cssH = this.canvas.clientHeight || window.innerHeight || 1;
		const w = Math.max(1, Math.floor(cssW * dpr));
		const h = Math.max(1, Math.floor(cssH * dpr));

		if (w === this.width && h === this.height && dpr === this.dpr && this.fbos.base0) {
			return;
		}

		this.dpr = dpr;
		this.width = w;
		this.height = h;
		this.canvas.width = w;
		this.canvas.height = h;

		this.destroyFBOs();
		this.fbos = {
			base0:     this.createFBO(w, h),
			base1:     this.createFBO(w, h),
			effect:    this.createFBO(w, h),
			feedback0: this.createFBO(w, h),
			feedback1: this.createFBO(w, h)
		};
		this.baseIdx = 0;
		this.baseReady = false;
		this.prevFeedbackIdx = 0;
		this.feedbackReady = false;
		this.cutDirty = true;
	}

	resetFeedback() {
		this.feedbackReady = false;
	}

	resetDecay() {
		this.chaosStartMs = null;
		this.chaosLevel = 0.12;
		this.baseReady = false;
		this.cutDirty = true;
		this.feedbackReady = false;
	}

	setMode(mode) {
		if (mode === 'parity' || mode === 'css') this.clearChip();
		this.mode = mode;
		this.cutDirty = true;
		this.resetFeedback();
	}

	setReverb(enabled) {
		this.reverbEnabled = Boolean(enabled);
		this.resetFeedback();
	}

	setPersist(enabled) {
		this.persistEnabled = Boolean(enabled);
		if (!this.persistEnabled) {
			this.baseReady = false;
		}
		this.cutDirty = true;
	}

	pickCutPattern(chaos) {
		if (!this.persistEnabled || this.mode === 'parity' || !this.baseReady) {
			return { maskMode: 0, maskPhase: 0, cutSeed: 0, persistChance: 0 };
		}

		const fullCutChance = chaos < 0.3 ? 0.18 : (chaos < 0.65 ? 0.08 : 0.04);
		if (Math.random() < fullCutChance) {
			return { maskMode: 0, maskPhase: 0, cutSeed: 0, persistChance: 0 };
		}

		// 1: rows, 2: cols, 3: checkerboard, 4: per-block lifetime, 5: scanbands, 6: macro-blocks
		const maxMode = chaos < 0.35 ? 4 : (chaos < 0.65 ? 5 : 6);
		const maskMode = Math.floor(Math.random() * maxMode) + 1;
		const maskPhase = Math.random() > 0.5 ? 1.0 : 0.0;
		const cutSeed = Math.random() * 1000.0;
		const persistChance = Math.min(0.82, 0.32 + chaos * 0.5);

		return { maskMode, maskPhase, cutSeed, persistChance };
	}

	setGradientData(layers, posSize) {
		this.gradientLayers = layers || [];
		if (posSize && posSize.length === 4) {
			this.bgPosSize = posSize.slice();
		}
		this.cutParams = this.pickCutPattern(this.chaosLevel);
		this.cutDirty = true;
	}

	drawQuad(prog) {
		const gl = this.gl;
		gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer);
		gl.enableVertexAttribArray(prog.aPos);
		gl.vertexAttribPointer(prog.aPos, 2, gl.FLOAT, false, 0, 0);
		gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
	}

	bindLayerUniforms(prog, index, layer) {
		const gl = this.gl;
		const c1 = layer ? layer.color1 : [0, 0, 0, 0];
		const c2 = layer ? layer.color2 : [0, 0, 0, 0];
		const s1 = layer ? layer.stop1 / 100 : 0;
		const s2 = layer ? layer.stop2 / 100 : 1;

		gl.uniform4f(this.getUniform(prog, 'uColor1_' + index), c1[0] / 255, c1[1] / 255, c1[2] / 255, c1[3]);
		gl.uniform4f(this.getUniform(prog, 'uColor2_' + index), c2[0] / 255, c2[1] / 255, c2[2] / 255, c2[3]);
		gl.uniform2f(this.getUniform(prog, 'uStops_' + index), s1, s2);
	}

	renderGradientPass(targetFBO, prevBaseTex, cutParams, chaos) {
		const gl = this.gl;
		const prog = this.programs.gradient;
		const layers = this.gradientLayers;
		const count = Math.min(layers.length, 3);

		gl.bindFramebuffer(gl.FRAMEBUFFER, targetFBO ? targetFBO.fbo : null);
		gl.viewport(0, 0, this.width, this.height);
		gl.useProgram(prog.program);

		const hasPrev = Boolean(prevBaseTex && cutParams.maskMode > 0);
		gl.uniform1i(this.getUniform(prog, 'uHasPrev'), hasPrev ? 1 : 0);
		gl.uniform1i(this.getUniform(prog, 'uMaskMode'), hasPrev ? cutParams.maskMode : 0);
		gl.uniform1f(this.getUniform(prog, 'uMaskPhase'), cutParams.maskPhase);
		gl.uniform1f(this.getUniform(prog, 'uCutSeed'), cutParams.cutSeed);
		gl.uniform1f(this.getUniform(prog, 'uPersistChance'), cutParams.persistChance);
		gl.uniform1f(this.getUniform(prog, 'uChaos'), chaos);

		if (prevBaseTex) {
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, prevBaseTex);
			gl.uniform1i(this.getUniform(prog, 'uPrevBase'), 0);
		}

		gl.uniform2f(this.getUniform(prog, 'uResolution'), this.width, this.height);
		gl.uniform1f(this.getUniform(prog, 'uDpr'), this.dpr);
		gl.uniform4f(
			this.getUniform(prog, 'uBgPosSize'),
			this.bgPosSize[0],
			this.bgPosSize[1],
			this.bgPosSize[2],
			this.bgPosSize[3]
		);
		gl.uniform1i(this.getUniform(prog, 'uLayerCount'), count);
		gl.uniform3f(
			this.getUniform(prog, 'uAngles'),
			layers[0] ? (layers[0].angle * Math.PI) / 180 : 0,
			layers[1] ? (layers[1].angle * Math.PI) / 180 : 0,
			layers[2] ? (layers[2].angle * Math.PI) / 180 : 0
		);

		this.bindLayerUniforms(prog, 0, layers[0]);
		this.bindLayerUniforms(prog, 1, layers[1]);
		this.bindLayerUniforms(prog, 2, layers[2]);

		this.drawQuad(prog);
	}

	renderEffectPass(effectName, inputTex, targetFBO, timeSec, freakMode, chaos) {
		const gl = this.gl;
		const prog = this.programs[effectName] || this.programs.blit;

		gl.bindFramebuffer(gl.FRAMEBUFFER, targetFBO ? targetFBO.fbo : null);
		gl.viewport(0, 0, this.width, this.height);
		gl.useProgram(prog.program);

		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, inputTex);
		gl.uniform1i(this.getUniform(prog, 'uTexture'), 0);

		const posLoc = this.getUniform(prog, 'uPos');
		if (posLoc !== null) {
			gl.uniform4f(posLoc, this.bgPosSize[0], this.bgPosSize[1], this.bgPosSize[2], this.bgPosSize[3]);
		}

		const freakLoc = this.getUniform(prog, 'uFreakMode');
		if (freakLoc !== null) {
			gl.uniform1i(freakLoc, freakMode);
		}

		const timeLoc = this.getUniform(prog, 'uTime');
		if (timeLoc !== null) {
			gl.uniform1f(timeLoc, timeSec);
		}

		const chaosLoc = this.getUniform(prog, 'uChaos');
		if (chaosLoc !== null) {
			gl.uniform1f(chaosLoc, chaos);
		}

		const resLoc = this.getUniform(prog, 'uResolution');
		if (resLoc !== null) {
			gl.uniform2f(resLoc, this.width, this.height);
		}

		const gravLoc = this.getUniform(prog, 'uGravityCenter');
		if (gravLoc !== null) {
			const radius = Math.min(this.width, this.height) * 0.3;
			const gx = this.width * 0.5 + Math.cos(timeSec) * radius * Math.sin(timeSec * 0.5);
			const gy = this.height * 0.5 + Math.sin(timeSec) * radius * Math.cos(timeSec * 0.5);
			gl.uniform2f(gravLoc, gx, gy);
		}

		this.drawQuad(prog);
	}

	renderBlitPass(inputTex, targetFBO) {
		const gl = this.gl;
		const prog = this.programs.blit;

		gl.bindFramebuffer(gl.FRAMEBUFFER, targetFBO ? targetFBO.fbo : null);
		gl.viewport(0, 0, this.width, this.height);
		gl.useProgram(prog.program);

		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, inputTex);
		gl.uniform1i(this.getUniform(prog, 'uTexture'), 0);

		this.drawQuad(prog);
	}

	renderReverbPass(currentTex, timeSec) {
		const gl = this.gl;
		const prevKey = this.prevFeedbackIdx === 0 ? 'feedback0' : 'feedback1';
		const currKey = this.prevFeedbackIdx === 0 ? 'feedback1' : 'feedback0';
		const prevFBO = this.fbos[prevKey];
		const currFBO = this.fbos[currKey];

		if (!this.feedbackReady) {
			this.renderBlitPass(currentTex, currFBO);
			this.renderBlitPass(currFBO.texture, null);
			this.prevFeedbackIdx = 1 - this.prevFeedbackIdx;
			this.feedbackReady = true;
			return;
		}

		const prog = this.programs.buffer;
		gl.bindFramebuffer(gl.FRAMEBUFFER, currFBO.fbo);
		gl.viewport(0, 0, this.width, this.height);
		gl.useProgram(prog.program);

		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, currentTex);
		gl.uniform1i(this.getUniform(prog, 'uTexture'), 0);

		gl.activeTexture(gl.TEXTURE1);
		gl.bindTexture(gl.TEXTURE_2D, prevFBO.texture);
		gl.uniform1i(this.getUniform(prog, 'uPreviousFrame'), 1);

		gl.uniform1f(this.getUniform(prog, 'uTime'), timeSec);
		gl.uniform1f(this.getUniform(prog, 'uMixAmount'), this.mixAmount);

		this.drawQuad(prog);
		this.renderBlitPass(currFBO.texture, null);
		this.prevFeedbackIdx = 1 - this.prevFeedbackIdx;
	}

	clearChip() {
		if (this.chip) {
			this.gl.deleteTexture(this.chip.texture);
			this.chip = null;
		}
		this.nextChipAt = null;
	}

	spawnChip(time) {
		const gl = this.gl;
		const size = Math.max(1, Math.floor(Math.min(this.width, this.height) * 0.32));
		const offset = length => Math.floor(Math.random() * (length - size + 1));
		const texture = gl.createTexture();
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB, offset(this.width), offset(this.height), size, size, 0);

		// Clip-space endpoints keep the entire mesh offscreen even after a resize.
		const startX = Math.random() < 0.5 ? -1.4 : 1.4;
		const startY = Math.random() * 1.3 - 0.65;
		const endY = Math.random() * 1.3 - 0.65;
		const duration = 6 + Math.random() * 4;
		const spin = () => (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 1.6);
		this.chip = {
			texture, time, duration, startX, startY,
			vx: -2 * startX / duration, vy: (endY - startY) / duration,
			angularVelocity: [spin(), spin(), spin()]
		};
	}

	renderChip(time) {
		if (!this.chip) {
			if (this.nextChipAt == null) this.nextChipAt = time + 2;
			if (time < this.nextChipAt) return;
			this.spawnChip(time);
		}
		const chip = this.chip;
		const age = time - chip.time;
		if (age >= chip.duration) {
			this.clearChip();
			this.nextChipAt = time + 8 + Math.random() * 12;
			return;
		}

		const gl = this.gl;
		const prog = this.programs.chip;
		const diameter = 0.28 * Math.min(this.width, this.height);
		gl.useProgram(prog.program);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, chip.texture);
		gl.uniform1i(this.getUniform(prog, 'uTexture'), 0);
		gl.uniform2f(this.getUniform(prog, 'uCenter'), chip.startX + age * chip.vx, chip.startY + age * chip.vy);
		gl.uniform2f(this.getUniform(prog, 'uScale'), diameter / this.width, diameter / this.height);
		gl.uniform3fv(this.getUniform(prog, 'uAngularVelocity'), chip.angularVelocity);
		gl.uniform1f(this.getUniform(prog, 'uAge'), age);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.chipMesh.buffer);
		gl.enableVertexAttribArray(prog.aPos);
		gl.vertexAttribPointer(prog.aPos, 2, gl.FLOAT, false, 0, 0);
		gl.enable(gl.DEPTH_TEST);
		gl.clear(gl.DEPTH_BUFFER_BIT);
		gl.drawArrays(gl.TRIANGLES, 0, this.chipMesh.count);
		gl.disable(gl.DEPTH_TEST);
	}

	render(timestampMs, freakMode = 0) {
		if (!this.available || this.mode === 'css') {
			return;
		}

		this.resize();
		const timeSec = timestampMs * 0.001;

		if (this.chaosStartMs === null) {
			this.chaosStartMs = timestampMs;
		}
		const elapsedSec = Math.max(0, (timestampMs - this.chaosStartMs) * 0.001);
		const rampChaos = Math.min(1.0, 0.12 + (elapsedSec / CHAOS_RAMP_SEC) * 0.88);
		this.chaosLevel = freakMode > 0 ? 1.0 : rampChaos;

		if (this.mode === 'parity') {
			this.renderGradientPass(null, null, { maskMode: 0, maskPhase: 0, cutSeed: 0, persistChance: 0 }, 0);
			this.cutDirty = false;
			return;
		}

		// Update persistent base FBO only when a background cut occurs
		if (this.cutDirty || !this.baseReady) {
			const prevBase = this.baseIdx === 0 ? this.fbos.base0 : this.fbos.base1;
			const currBase = this.baseIdx === 0 ? this.fbos.base1 : this.fbos.base0;
			const params = this.baseReady ? this.cutParams : { maskMode: 0, maskPhase: 0, cutSeed: 0, persistChance: 0 };
			this.renderGradientPass(currBase, this.baseReady ? prevBase.texture : null, params, this.chaosLevel);
			this.baseIdx = 1 - this.baseIdx;
			this.baseReady = true;
			this.cutDirty = false;
		}

		const activeBase = this.baseIdx === 0 ? this.fbos.base0 : this.fbos.base1;

		if (this.reverbEnabled) {
			this.renderEffectPass(this.mode, activeBase.texture, this.fbos.effect, timeSec, freakMode, this.chaosLevel);
			this.renderReverbPass(this.fbos.effect.texture, timeSec);
		} else {
			this.renderEffectPass(this.mode, activeBase.texture, null, timeSec, freakMode, this.chaosLevel);
		}
		this.renderChip(timeSec);
	}
}
