"use strict";
(() => {
  const panel = document.querySelector(".controls");
  const button = panel.querySelector("button");
  const seek = panel.querySelector("input");
  const time = panel.querySelector("time");
  const frames = document.querySelectorAll(".ad-copy span");
  const duration = Number(seek.max);
  let elapsed = 0, since = 0, frame = null;

  function render(seconds) {
    elapsed = Math.min(duration, seconds);
    const index = Math.min(frames.length - 1, Math.floor(elapsed * frames.length / duration));
    frames.forEach((item, n) => { item.hidden = n !== index; });
    seek.value = String(elapsed);
    const text = Math.floor(elapsed) + " / " + duration + "s";
    if (time.textContent !== text) time.textContent = text;
  }
  function pause() {
    cancelAnimationFrame(frame);
    frame = null;
    button.classList.remove("playing");
    button.textContent = elapsed === duration ? "Replay" : elapsed ? "Resume" : "Play concept";
  }
  function tick(now) {
    render(Math.max(0, (now - since) / 1000));
    if (elapsed >= duration) pause();
    else frame = requestAnimationFrame(tick);
  }
  button.addEventListener("click", () => {
    if (frame !== null) return pause();
    if (elapsed === duration) render(0);
    since = performance.now() - elapsed * 1000;
    button.textContent = "Pause";
    button.classList.add("playing");
    frame = requestAnimationFrame(tick);
  });
  seek.addEventListener("input", () => {
    render(Number(seek.value));
    if (frame === null || elapsed === duration) pause();
    else since = performance.now() - elapsed * 1000;
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });
  panel.hidden = false;
})();
