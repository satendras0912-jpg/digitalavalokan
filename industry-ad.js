"use strict";
(() => {
  const cover = document.querySelector(".film-cover");
  const film = document.querySelector(".creative video");
  const message = document.querySelector(".film-error");
  if (!cover || !film || !film.canPlayType("video/mp4")) return;

  function restoreCover() {
    if (film.hidden) return;
    film.hidden = true;
    cover.hidden = false;
    message.hidden = false;
    cover.focus({ preventScroll: true });
  }

  // Without JavaScript the cover remains a direct link to the film.
  cover.addEventListener("click", event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    message.hidden = true;
    cover.hidden = true;
    film.hidden = false;
    film.src = cover.href;
    film.focus({ preventScroll: true });
    film.play().catch(error => {
      if (error.name !== "AbortError") restoreCover();
    });
  });
  film.addEventListener("error", restoreCover);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && !film.paused) film.pause();
  });
})();
