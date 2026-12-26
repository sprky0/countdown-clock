const TIME_CONSTANTS = {
	DAY:    24 * 60 * 60 * 1000,
	HOUR:   60 * 60 * 1000,
	MINUTE: 60 * 1000,
	SECOND: 1000
};

const BG_MIN = 2;
const BG_MAX = 500;
const FREAKOUT_MODES = 5;
const FREAKOUT_INTERVAL_MS = 500;
const BLINK_INTERVAL_MS = 500;
const SWEEP_STEP_MS = 25;
const SWEEP_HOLD_MS = 100;
const BOUNCE_DURATION_MS = 380;
const BOUNCE_HEIGHT_EM = 0.18;
const SHADER_MODES = ['css', 'parity', 'decay', 'glitch', 'spiral', 'crazy'];

class CountdownTimer {
	constructor() {
		this.state = {
			numBgLayers: 1,
			didEnded: false,
			targetMS: null,
			backgroundPositions: {},
			completeMessage: 'HAPPY NEW YEAR!',
			shaderMode: 'glitch',
			reverbEnabled: true,
			persistEnabled: true
		};

		this.elements = {};
		this.shaderBg = null;
		this.freakymode = 0;
		this.freakymodes = FREAKOUT_MODES;
		this.lastFreakoutTime = null;
		this.lastSecond = null;
		this.sweepStartTime = null;
		this.sweepBounce = false;
		this.fillChars = [];
		this.strokeChars = [];
		this.rafId = null;
		this.blinkerId = null;
		this.endedTimeouts = [];
		this.manglerId = null;
		this.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
	}

	getElement = (selector, context = document) => context.querySelector(selector);
	getAllElements = (selector, context = document) => context.querySelectorAll(selector);
	prefersReducedMotion = () => this.reducedMotionQuery.matches;
	isWebGLActive = () => Boolean(
		this.shaderBg && this.shaderBg.available && this.state.shaderMode !== 'css' && !this.prefersReducedMotion()
	);

	cacheElements() {
		if (this.elements.body) {
			return;
		}
		this.elements = {
			body: this.getElement('body'),
			main: this.getElement('#main'),
			mainStroke: this.getElement('#main-stroke'),
			tools: this.getElement('#tools'),
			toolsClose: this.getElement('#tools-close'),
			message: this.getElement('#message'),
			messageStroke: this.getElement('#message-stroke'),
			rat: this.getElement('#rat-reaction'),
			freakout: this.getElement('.freakoutframe'),
			shaderCanvas: this.getElement('#shader-bg'),
			shaderSelect: this.getElement('#shader-mode'),
			persistToggle: this.getElement('#persist-toggle'),
			reverbToggle: this.getElement('#reverb-toggle'),
			resetDecayBtn: this.getElement('#reset-decay'),
			countdown: {
				days: this.getElement('#days'),
				hours: this.getElement('#hours'),
				minutes: this.getElement('#minutes'),
				seconds: this.getElement('#seconds'),
				milliseconds: this.getElement('#milliseconds')
			},
			countdownStroke: {
				days: this.getElement('#days-stroke'),
				hours: this.getElement('#hours-stroke'),
				minutes: this.getElement('#minutes-stroke'),
				seconds: this.getElement('#seconds-stroke'),
				milliseconds: this.getElement('#milliseconds-stroke')
			}
		};
	}

	initShaderBackground() {
		this.cacheElements();
		if (typeof ShaderBackground !== 'function' || !this.elements.shaderCanvas) {
			this.setShaderMode('css');
			return;
		}

		this.shaderBg = new ShaderBackground(this.elements.shaderCanvas, () => {
			this.setShaderMode('css');
		});

		if (!this.shaderBg.available) {
			if (this.elements.shaderSelect) {
				Array.from(this.elements.shaderSelect.options).forEach((opt) => {
					if (opt.value !== 'css') {
						opt.disabled = true;
					}
				});
			}
			this.setShaderMode('css');
			return;
		}

		const initialMode = this.prefersReducedMotion() ? 'css' : this.state.shaderMode;
		this.setShaderMode(initialMode);
	}

	setShaderMode(mode) {
		this.cacheElements();
		const validMode = SHADER_MODES.includes(mode) ? mode : 'css';
		const useWebGL = validMode !== 'css' && this.shaderBg && this.shaderBg.available && !this.prefersReducedMotion();
		const effectiveMode = useWebGL ? validMode : 'css';

		this.state.shaderMode = effectiveMode;
		if (this.elements.shaderSelect) {
			this.elements.shaderSelect.value = effectiveMode;
		}
		const disableFxControls = !useWebGL || effectiveMode === 'parity';
		this.elements.freakout.style.opacity = disableFxControls ? '' : '0';
		if (this.elements.persistToggle) {
			this.elements.persistToggle.disabled = disableFxControls;
		}
		if (this.elements.reverbToggle) {
			this.elements.reverbToggle.disabled = disableFxControls;
		}
		if (this.elements.resetDecayBtn) {
			this.elements.resetDecayBtn.disabled = disableFxControls;
		}

		if (this.elements.shaderCanvas) {
			this.elements.shaderCanvas.classList.toggle('hidden', !useWebGL);
		}
		Object.values(this.state.backgroundPositions).forEach((bg) => {
			bg.obj.classList.toggle('hidden', useWebGL);
		});

		if (this.shaderBg) this.shaderBg.setMode(effectiveMode);
		if (useWebGL) {
			this.syncShaderBackground();
		} else {
			this.syncCssBackgrounds();
		}
	}

	cycleShaderMode = () => {
		if (!this.shaderBg || !this.shaderBg.available || this.prefersReducedMotion()) {
			return;
		}
		const idx = SHADER_MODES.indexOf(this.state.shaderMode);
		const nextMode = SHADER_MODES[(idx + 1) % SHADER_MODES.length];
		this.setShaderMode(nextMode);
	};

	setReverbEnabled(enabled) {
		this.state.reverbEnabled = Boolean(enabled);
		if (this.elements.reverbToggle) {
			this.elements.reverbToggle.checked = this.state.reverbEnabled;
		}
		if (this.shaderBg) {
			this.shaderBg.setReverb(this.state.reverbEnabled);
		}
	}

	setPersistEnabled(enabled) {
		this.state.persistEnabled = Boolean(enabled);
		if (this.elements.persistToggle) {
			this.elements.persistToggle.checked = this.state.persistEnabled;
		}
		if (this.shaderBg) {
			this.shaderBg.setPersist(this.state.persistEnabled);
		}
	}

	resetDecay = () => {
		if (this.shaderBg) {
			this.shaderBg.resetDecay();
		}
	};

	syncShaderBackground() {
		if (!this.shaderBg || !this.shaderBg.available) {
			return;
		}
		const primary = this.state.backgroundPositions.bg1;
		if (primary) {
			this.shaderBg.setGradientData(primary.layers, primary.vars);
		}
	}

	syncCssBackgrounds() {
		Object.values(this.state.backgroundPositions).forEach((bg) => {
			if (bg.layers.length) {
				// Use backgroundImage so position and size are preserved
				bg.obj.style.backgroundImage = this.formatGradientCss(bg.layers);
			}
			bg.obj.style.backgroundPosition = `${bg.vars[0]}px ${bg.vars[1]}px`;
			bg.obj.style.backgroundSize = `${bg.vars[2]}px ${bg.vars[3]}px`;
		});
	}

	setClockVisible(visible) {
		this.elements.main.classList.toggle('hidden', !visible);
		if (this.elements.mainStroke) {
			this.elements.mainStroke.classList.toggle('hidden', !visible);
		}
	}

	setMessageVisible(visible) {
		this.elements.message.classList.toggle('hidden', !visible);
		if (this.elements.messageStroke) {
			this.elements.messageStroke.classList.toggle('hidden', !visible);
		}
	}

	setMessageText(text) {
		this.elements.message.textContent = text;
		if (this.elements.messageStroke) {
			this.elements.messageStroke.textContent = text;
		}
	}

	toggleMessageVisible() {
		const isHidden = this.elements.message.classList.contains('hidden');
		this.setMessageVisible(isHidden);
		if (isHidden) this.shaderBg?.flashChip(this.elements.message);
	}

	setToolsVisible(visible) {
		this.elements.tools.classList.toggle('is-open', visible);
		this.elements.tools.setAttribute('aria-hidden', String(!visible));
		this.elements.body.classList.toggle('cursor-hidden', !visible);
	}

	toggleTools = () => {
		this.cacheElements();
		const isOpen = this.elements.tools.classList.contains('is-open');
		this.setToolsVisible(!isOpen);
	};

	clearFreakout() {
		for (let i = 1; i <= this.freakymodes; i++) {
			this.elements.freakout.classList.remove('freakout-mode' + i);
		}
		this.elements.freakout.classList.add('hidden');
		this.freakymode = 0;
		this.lastFreakoutTime = null;
	}

	stopTimers() {
		if (this.rafId !== null) {
			cancelAnimationFrame(this.rafId);
			this.rafId = null;
		}
		if (this.blinkerId !== null) {
			clearInterval(this.blinkerId);
			this.blinkerId = null;
		}
		this.endedTimeouts.forEach((id) => clearTimeout(id));
		this.endedTimeouts = [];
		this.clearCharSweep();
		this.lastSecond = null;
	}

	clearCharSweep() {
		this.sweepStartTime = null;
		this.sweepBounce = false;
		this.strokeChars.forEach((span) => {
			span.classList.remove('sweep-invert');
			span.style.transform = '';
		});
		this.fillChars.forEach((span) => {
			span.style.transform = '';
		});
	}

	easeBounceOffset(p) {
		if (p <= 0 || p >= 1) {
			return 0;
		}
		if (p < 0.35) {
			const t = p / 0.35;
			return -Math.sin(t * Math.PI * 0.5);
		}
		if (p < 0.72) {
			const t = (p - 0.35) / 0.37;
			return -(1 - t * t);
		}
		const t = (p - 0.72) / 0.28;
		return -0.24 * Math.sin(t * Math.PI);
	}

	syncSegmentChars(container, value) {
		if (!container) {
			return false;
		}
		let rebuilt = false;
		if (container.children.length !== value.length) {
			container.textContent = '';
			for (let i = 0; i < value.length; i++) {
				const span = document.createElement('span');
				span.className = 'clock-char';
				span.textContent = value[i];
				container.appendChild(span);
			}
			rebuilt = true;
		} else {
			for (let i = 0; i < value.length; i++) {
				if (container.children[i].textContent !== value[i]) {
					container.children[i].textContent = value[i];
				}
			}
		}
		return rebuilt;
	}

	updateCharSweep(timestamp) {
		if (this.sweepStartTime === null || this.prefersReducedMotion()) {
			if (this.sweepStartTime !== null) {
				this.clearCharSweep();
			}
			return;
		}

		const elapsed = timestamp - this.sweepStartTime;
		const charEffectMs = this.sweepBounce ? Math.max(SWEEP_HOLD_MS, BOUNCE_DURATION_MS) : SWEEP_HOLD_MS;
		const totalDuration = Math.max(0, this.strokeChars.length - 1) * SWEEP_STEP_MS + charEffectMs;

		const landed = [];

		this.strokeChars.forEach((span, idx) => {
			const charStart = idx * SWEEP_STEP_MS;
			const localElapsed = elapsed - charStart;
			const invertActive = localElapsed >= 0 && localElapsed < SWEEP_HOLD_MS;
			span.classList.toggle('sweep-invert', invertActive);

			if (this.sweepBounce && !span.classList.contains('clock-sep')) {
				const fillSpan = this.fillChars[idx];
				if (localElapsed >= 0 && localElapsed < BOUNCE_DURATION_MS) {
					const offsetEm = this.easeBounceOffset(localElapsed / BOUNCE_DURATION_MS) * BOUNCE_HEIGHT_EM;
					const tf = `translateY(${offsetEm.toFixed(4)}em)`;
					span.style.transform = tf;
					if (fillSpan) {
						fillSpan.style.transform = tf;
					}
				} else if (span.style.transform) {
					span.style.transform = '';
					landed.push(span);
					if (fillSpan) {
						fillSpan.style.transform = '';
					}
				}
			}
		});

		// Measure after resetting both layers, including the final digit of the sweep.
		for (const digit of landed) this.shaderBg?.flashChip(digit);
		if (elapsed >= totalDuration) this.clearCharSweep();
	}

	initialize(mode = 'year', quickMS = null, userInitiated = false) {
		this.stopTimers();
		this.cacheElements();
		this.clearFreakout();

		this.state.didEnded = false;
		if (quickMS !== null && quickMS !== undefined) {
			this.state.targetMS = Date.now() + Number(quickMS);
		} else {
			const nextYear = new Date().getFullYear() + 1;
			this.state.targetMS = new Date(nextYear, 0, 1).getTime();
		}

		this.setMessageVisible(false);
		this.setClockVisible(true);

		switch (mode) {
			case 'test':
				this.setToolsVisible(true);
				this.startLoop();
				break;

			case 'happynewyear':
				this.setToolsVisible(false);
				this.state.didEnded = true;
				this.state.targetMS = Date.now();
				this.setClockVisible(false);
				this.endedAnimation();
				this.startLoop();
				break;

			case 'year':
			default:
				this.setToolsVisible(false);
				this.startLoop();
				break;
		}

		if (userInitiated && mode !== 'test') {
			this.requestFullscreen(this.elements.body);
		}
	}

	numberPad = (num, length, padChar) => String(num).padStart(length, padChar);

	updateTime() {
		const remainMS = this.state.targetMS - Date.now();

		if (remainMS <= 0) {
			return {
				remainMS: 0,
				times: { days: '00', hours: '00', minutes: '00', seconds: '00', milliseconds: '00' }
			};
		}

		const times = {
			days: this.numberPad(Math.floor(remainMS / TIME_CONSTANTS.DAY), 2, '0'),
			hours: this.numberPad(Math.floor((remainMS % TIME_CONSTANTS.DAY) / TIME_CONSTANTS.HOUR), 2, '0'),
			minutes: this.numberPad(Math.floor((remainMS % TIME_CONSTANTS.HOUR) / TIME_CONSTANTS.MINUTE), 2, '0'),
			seconds: this.numberPad(Math.floor((remainMS % TIME_CONSTANTS.MINUTE) / TIME_CONSTANTS.SECOND), 2, '0'),
			milliseconds: this.numberPad(Math.floor((remainMS % TIME_CONSTANTS.SECOND) / 10), 2, '0')
		};

		return { remainMS, times };
	}

	updateClockDisplay(times) {
		let rebuilt = false;

		Object.entries(times).forEach(([key, value]) => {
			if (this.syncSegmentChars(this.elements.countdown[key], value)) {
				rebuilt = true;
			}
			if (this.elements.countdownStroke && this.syncSegmentChars(this.elements.countdownStroke[key], value)) {
				rebuilt = true;
			}
		});

		if (rebuilt) {
			this.fillChars = this.elements.main ? Array.from(this.elements.main.querySelectorAll('.clock-char')) : [];
			this.strokeChars = this.elements.mainStroke ? Array.from(this.elements.mainStroke.querySelectorAll('.clock-char')) : [];
		}
	}

	generateColorData = () => [
		Math.floor(Math.random() * 100),
		Math.floor(Math.random() * 255),
		Math.floor(Math.random() * 255),
		Number(Math.random().toFixed(2))
	];

	formatRgba = (c) => `rgba(${c[0]},${c[1]},${c[2]},${c[3]})`;

	generateGradientLayers = () => {
		const numGradients = Math.floor(Math.random() * 3) + 1;
		return Array(numGradients).fill(null).map(() => ({
			angle: Math.floor(Math.random() * 360),
			color1: this.generateColorData(),
			color2: this.generateColorData(),
			stop1: Math.floor(Math.random() * 100),
			stop2: Math.floor(Math.random() * 100)
		}));
	};

	formatGradientCss = (layers) => layers
		.map((l) => `linear-gradient(${l.angle}deg, ${this.formatRgba(l.color1)} ${l.stop1}%, ${this.formatRgba(l.color2)} ${l.stop2}%, transparent)`)
		.join(',');

	randomBgVars = () => Array(4).fill(null).map(() => BG_MIN + Math.random() * (BG_MAX - BG_MIN));
	randomBgSpeeds = () => Array(4).fill(null).map(() => Math.random() * 100 - 50);

	initializeBackgrounds() {
		const layers = this.getAllElements('.floaty');
		this.state.numBgLayers = layers.length;
		this.state.backgroundPositions = {};

		layers.forEach((el, idx) => {
			this.state.backgroundPositions[`bg${idx + 1}`] = {
				obj: el,
				vars: this.randomBgVars(),
				speeds: this.randomBgSpeeds(),
				layers: []
			};
		});
	}

	resetBackgroundMotion() {
		Object.values(this.state.backgroundPositions).forEach((bg) => {
			bg.vars = this.randomBgVars();
			bg.speeds = this.randomBgSpeeds();
		});
	}

	updateBackgrounds() {
		const useWebGL = this.isWebGLActive();

		Object.values(this.state.backgroundPositions).forEach((bg) => {
			bg.vars = bg.vars.map((val, i) => {
				const newVal = val + bg.speeds[i];
				if (newVal < BG_MIN || newVal > BG_MAX) {
					bg.speeds[i] *= -1;
					return Math.max(BG_MIN, Math.min(BG_MAX, newVal));
				}
				return newVal;
			});

			if (!useWebGL) {
				bg.obj.style.backgroundPosition = `${bg.vars[0]}px ${bg.vars[1]}px`;
				bg.obj.style.backgroundSize = `${bg.vars[2]}px ${bg.vars[3]}px`;
			}
		});

		if (useWebGL) {
			this.syncShaderBackground();
		}
	}

	randomizeBackgrounds() {
		const useWebGL = this.isWebGLActive();

		Object.values(this.state.backgroundPositions).forEach((bg) => {
			bg.layers = this.generateGradientLayers();
			if (!useWebGL) {
				// Use backgroundImage so position and size are preserved
				bg.obj.style.backgroundImage = this.formatGradientCss(bg.layers);
			}
		});

		if (useWebGL) {
			this.syncShaderBackground();
		}
	}

	stopBackgroundMangler() {
		if (this.manglerId !== null) {
			clearTimeout(this.manglerId);
			this.manglerId = null;
		}
	}

	backgroundMangler = () => {
		this.stopBackgroundMangler();
		if (this.prefersReducedMotion()) {
			return;
		}

		this.updateBackgrounds();
		if (Math.random() > 0.5) {
			this.randomizeBackgrounds();
		}
		if (Math.random() > 0.5) {
			this.resetBackgroundMotion();
		}
		this.manglerId = setTimeout(this.backgroundMangler, Math.random() * 600);
	};

	freakoutFrame = (timestamp) => {
		this.elements.freakout.classList.remove('hidden');

		if (this.prefersReducedMotion()) {
			if (this.freakymode !== 1) {
				this.freakymode = 1;
				this.elements.freakout.classList.add('freakout-mode1');
			}
			return;
		}

		// Throttle below WCAG 2.3.1 3 Hz flash limit
		if (this.lastFreakoutTime !== null && timestamp - this.lastFreakoutTime < FREAKOUT_INTERVAL_MS) {
			return;
		}
		this.lastFreakoutTime = timestamp;

		if (this.freakymode > 0) {
			this.elements.freakout.classList.remove('freakout-mode' + this.freakymode);
		}
		this.freakymode = (this.freakymode % this.freakymodes) + 1;
		this.elements.freakout.classList.add('freakout-mode' + this.freakymode);
	};

	endedAnimation() {
		this.setMessageText(this.state.completeMessage);
		this.setMessageVisible(true);

		if (!this.prefersReducedMotion()) {
			this.shaderBg?.flashChip(this.elements.message);
			this.blinkerId = setInterval(() => {
				this.toggleMessageVisible();
			}, BLINK_INTERVAL_MS);
		}

		const phaseTwoId = setTimeout(() => {
			if (this.blinkerId !== null) {
				clearInterval(this.blinkerId);
				this.blinkerId = null;
			}
			this.setMessageVisible(true);
			this.setMessageText('OH SHIT! HERE WE GO AGAIN!');

			const restartId = setTimeout(() => {
				this.setMessageVisible(false);
				this.setMessageText(this.state.completeMessage);
				this.initialize('year', null, false);
			}, 10 * TIME_CONSTANTS.SECOND);

			this.endedTimeouts.push(restartId);
		}, 45 * TIME_CONSTANTS.SECOND);

		this.endedTimeouts.push(phaseTwoId);
	}

	startLoop() {
		if (!this.state.didEnded) {
			this.updateClockDisplay(this.updateTime().times);
		}
		this.rafId = requestAnimationFrame(this.tick);
	}

	startRatReaction(timestamp, speaking = Math.random() < 0.4) {
		this.ratStart = timestamp;
		this.elements.rat.classList.toggle('speaking', speaking);
	}

	updateRatReaction(timestamp) {
		const rat = this.elements.rat;
		if (this.shaderBg?.lastSmashMs != null) {
			if (!this.prefersReducedMotion()) this.startRatReaction(this.shaderBg.lastSmashMs);
			this.shaderBg.lastSmashMs = null;
		}
		const start = this.ratStart;
		if (start == null) return;
		const elapsed = Math.max(0, timestamp - start);
		if (elapsed >= 2000) {
			rat.hidden = true;
			this.ratStart = null;
			return;
		}

		// Three equal beats through the wink, then hold the thumbs-up.
		const frame = elapsed < 500 ? Math.floor(elapsed * 3 / 500) : 1;
		if (!rat.hidden && this.ratFrame === frame) return;
		const image = rat.children[frame];
		if (!image.complete || !image.naturalWidth) return;
		const ctx = rat.getContext('2d');
		ctx.clearRect(0, 0, rat.width, rat.height);
		ctx.drawImage(image, 0, 0, rat.width, rat.height);
		this.ratFrame = frame;
		rat.hidden = false;
	}

	tick = (timestamp) => {
		const { remainMS, times } = this.updateTime();

		if (!remainMS && !this.state.didEnded) {
			this.state.didEnded = true;
			this.setClockVisible(false);
			this.endedAnimation();
		}

		if (this.state.didEnded) {
			this.freakoutFrame(timestamp);
		} else {
			this.updateClockDisplay(times);
			if (this.lastSecond !== null && times.seconds !== this.lastSecond && !this.prefersReducedMotion()) {
				this.clearCharSweep();
				this.sweepStartTime = timestamp;
				this.sweepBounce = Number(times.seconds) % 10 === 0;
			}
			this.lastSecond = times.seconds;
			this.updateCharSweep(timestamp);
		}

		if (this.shaderBg && this.state.shaderMode !== 'css' && !this.prefersReducedMotion()) {
			this.shaderBg.render(timestamp, this.state.didEnded ? this.freakymode : 0, this.elements.freakout);
		}
		this.updateRatReaction(timestamp);

		this.rafId = requestAnimationFrame(this.tick);
	};

	requestFullscreen(element) {
		const fullscreenMethods = [
			'requestFullscreen',
			'msRequestFullscreen',
			'mozRequestFullScreen',
			'webkitRequestFullscreen'
		];

		const method = fullscreenMethods.find((name) => typeof element[name] === 'function');
		if (method) {
			Promise.resolve(element[method]()).catch(() => {});
		}
	}
}

const countdown = new CountdownTimer();
countdown.initializeBackgrounds();
countdown.initShaderBackground();
countdown.randomizeBackgrounds();
countdown.backgroundMangler();
countdown.initialize('test', null, false);

document.querySelectorAll('#tools button[data-mode]').forEach((btn) => {
	btn.addEventListener('click', () => {
		const mode = btn.dataset.mode;
		const quickMS = btn.dataset.quickMs ? Number(btn.dataset.quickMs) : null;
		countdown.initialize(mode, quickMS, true);
	});
});

if (countdown.elements.shaderSelect) {
	countdown.elements.shaderSelect.addEventListener('change', (event) => {
		countdown.setShaderMode(event.target.value);
	});
}

if (countdown.elements.persistToggle) {
	countdown.elements.persistToggle.addEventListener('change', (event) => {
		countdown.setPersistEnabled(event.target.checked);
	});
}

if (countdown.elements.reverbToggle) {
	countdown.elements.reverbToggle.addEventListener('change', (event) => {
		countdown.setReverbEnabled(event.target.checked);
	});
}

if (countdown.elements.resetDecayBtn) {
	countdown.elements.resetDecayBtn.addEventListener('click', () => {
		countdown.resetDecay();
	});
}

if (countdown.elements.toolsClose) {
	countdown.elements.toolsClose.addEventListener('click', () => {
		countdown.setToolsVisible(false);
	});
}

window.addEventListener('resize', () => {
	if (countdown.shaderBg) {
		countdown.shaderBg.resize();
	}
});

document.addEventListener('keydown', (event) => {
	if (event.metaKey || event.ctrlKey || event.altKey) {
		return;
	}
	if (event.key === 'Escape') {
		countdown.toggleTools();
		return;
	}
	const tag = event.target && event.target.tagName;
	if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
		return;
	}
	if (event.key === 't' || event.key === 'T') {
		countdown.toggleTools();
	} else if (event.key === 's' || event.key === 'S') {
		countdown.cycleShaderMode();
	} else if (!event.repeat && event.key.toLowerCase() === 'r') {
		if (event.shiftKey) countdown.resetDecay();
		else countdown.startRatReaction(performance.now(), true);
	} else if (!event.repeat && event.key.toLowerCase() === 'c') {
		countdown.shaderBg?.requestChip();
	}
});

countdown.reducedMotionQuery.addEventListener('change', (event) => {
	if (event.matches) {
		countdown.stopBackgroundMangler();
		countdown.setShaderMode('css');
		countdown.clearCharSweep();
		if (countdown.blinkerId !== null) {
			clearInterval(countdown.blinkerId);
			countdown.blinkerId = null;
			countdown.setMessageVisible(true);
		}
	} else {
		countdown.backgroundMangler();
	}
});

window.run = (mode, quickMS) => countdown.initialize(mode, quickMS, true);
