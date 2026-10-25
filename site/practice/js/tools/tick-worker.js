// Ticks for the lookahead scheduler (scheduler.js). A Worker's timers keep their rate in a background
// tab, where the page's own timers are throttled to once a second or less.
// Message: the tick interval in ms, or 0 to stop. Each tick posts an empty message back.
let timer = 0;

onmessage = e => {
	clearInterval(timer);
	timer = e.data ? setInterval(() => postMessage(null), e.data) : 0;
};
