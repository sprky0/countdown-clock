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

class CountdownTimer {
	constructor() {
		this.state = {
			numBgLayers: 1,
			didEnded: false,
			targetMS: null,
			backgroundPositions: {},
			completeMessage: 'HAPPY NEW YEAR!'
		};

		this.elements = {};
		this.freakymode = 0;
		this.freakymodes = FREAKOUT_MODES;
		this.lastFreakoutTime = null;
		this.rafId = null;
		this.blinkerId = null;
		this.endedTimeouts = [];
		this.manglerId = null;
		this.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
	}

	getElement = (selector, context = document) => context.querySelector(selector);
	getAllElements = (selector, context = document) => context.querySelectorAll(selector);
	prefersReducedMotion = () => this.reducedMotionQuery.matches;

	cacheElements() {
		if (this.elements.body) {
			return;
		}
		this.elements = {
			body: this.getElement('body'),
			main: this.getElement('#main'),
			tools: this.getElement('#tools'),
			message: this.getElement('#message'),
			freakout: this.getElement('.freakoutframe'),
			countdown: {
				days: this.getElement('#days'),
				hours: this.getElement('#hours'),
				minutes: this.getElement('#minutes'),
				seconds: this.getElement('#seconds'),
				milliseconds: this.getElement('#milliseconds')
			}
		};
	}

	setToolsVisible(visible) {
		this.elements.tools.classList.toggle('hidden', !visible);
		this.elements.body.classList.toggle('cursor-hidden', !visible);
	}

	toggleTools = () => {
		this.cacheElements();
		const isHidden = this.elements.tools.classList.contains('hidden');
		this.setToolsVisible(isHidden);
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

		this.elements.message.classList.add('hidden');
		this.elements.main.classList.remove('hidden');

		switch (mode) {
			case 'test':
				this.setToolsVisible(true);
				this.startLoop();
				break;

			case 'happynewyear':
				this.setToolsVisible(false);
				this.state.didEnded = true;
				this.state.targetMS = Date.now();
				this.elements.main.classList.add('hidden');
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
		Object.entries(times).forEach(([key, value]) => {
			if (this.elements.countdown[key]) {
				this.elements.countdown[key].textContent = value;
			}
		});
	}

	generateColor = () => {
		const r = Math.floor(Math.random() * 100);
		const g = Math.floor(Math.random() * 255);
		const b = Math.floor(Math.random() * 255);
		const a = Math.random().toFixed(2);
		return `rgba(${r},${g},${b},${a})`;
	};

	generateGradient = () => {
		const numGradients = Math.floor(Math.random() * 3) + 1;
		return Array(numGradients).fill(null)
			.map(() => {
				const angle = Math.floor(Math.random() * 360);
				const color1 = this.generateColor();
				const color2 = this.generateColor();
				const stop1 = Math.floor(Math.random() * 100);
				const stop2 = Math.floor(Math.random() * 100);
				return `linear-gradient(${angle}deg, ${color1} ${stop1}%, ${color2} ${stop2}%, transparent)`;
			})
			.join(',');
	};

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
				speeds: this.randomBgSpeeds()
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
		Object.values(this.state.backgroundPositions).forEach((bg) => {
			bg.vars = bg.vars.map((val, i) => {
				const newVal = val + bg.speeds[i];
				if (newVal < BG_MIN || newVal > BG_MAX) {
					bg.speeds[i] *= -1;
					return Math.max(BG_MIN, Math.min(BG_MAX, newVal));
				}
				return newVal;
			});

			bg.obj.style.backgroundPosition = `${bg.vars[0]}px ${bg.vars[1]}px`;
			bg.obj.style.backgroundSize = `${bg.vars[2]}px ${bg.vars[3]}px`;
		});
	}

	randomizeBackgrounds() {
		Object.values(this.state.backgroundPositions).forEach((bg) => {
			// Use backgroundImage so position and size are preserved
			bg.obj.style.backgroundImage = this.generateGradient();
		});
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
		this.elements.message.textContent = this.state.completeMessage;
		this.elements.message.classList.remove('hidden');

		if (!this.prefersReducedMotion()) {
			this.blinkerId = setInterval(() => {
				this.elements.message.classList.toggle('hidden');
			}, BLINK_INTERVAL_MS);
		}

		const phaseTwoId = setTimeout(() => {
			if (this.blinkerId !== null) {
				clearInterval(this.blinkerId);
				this.blinkerId = null;
			}
			this.elements.message.classList.remove('hidden');
			this.elements.message.textContent = 'OH SHIT! HERE WE GO AGAIN!';

			const restartId = setTimeout(() => {
				this.elements.message.classList.add('hidden');
				this.elements.message.textContent = this.state.completeMessage;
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

	tick = (timestamp) => {
		const { remainMS, times } = this.updateTime();

		if (!remainMS && !this.state.didEnded) {
			this.state.didEnded = true;
			this.elements.main.classList.add('hidden');
			this.endedAnimation();
		}

		if (this.state.didEnded) {
			this.freakoutFrame(timestamp);
		} else {
			this.updateClockDisplay(times);
		}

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

document.addEventListener('keydown', (event) => {
	if (event.metaKey || event.ctrlKey || event.altKey) {
		return;
	}
	if (event.key === 'Escape' || event.key === 't' || event.key === 'T') {
		countdown.toggleTools();
	}
});

countdown.reducedMotionQuery.addEventListener('change', (event) => {
	if (event.matches) {
		countdown.stopBackgroundMangler();
		if (countdown.blinkerId !== null) {
			clearInterval(countdown.blinkerId);
			countdown.blinkerId = null;
			countdown.elements.message.classList.remove('hidden');
		}
	} else {
		countdown.backgroundMangler();
	}
});

window.run = (mode, quickMS) => countdown.initialize(mode, quickMS, true);
