import { videoFps } from "./config.js";

const cine = document.querySelector(".cine");
const stage = cine.querySelector(".cine-stage");
const film = stage.querySelector(".cine-film");
const glitter = stage.querySelector(".cine-particles");
const moments = [...stage.querySelectorAll(".momento")];
const chapters = [...stage.querySelectorAll("[data-chapter]")];
const mobile = matchMedia("(max-width: 760px) and (max-aspect-ratio: 1/1)");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const menu = document.querySelector(".mobile-menu");

const clamp = (value) => Math.max(0, Math.min(1, value));
const ease = (value) => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};

menu.addEventListener("click", (event) => {
  if (event.target.closest("a")) menu.open = false;
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && menu.open) {
    menu.open = false;
    menu.querySelector("summary").focus();
  }
});

function composeCopy(progress, activeChapter) {
  const phase = progress * moments.length - activeChapter;
  const enters = activeChapter === 0 ? 1 : ease(phase / 0.16);
  const entersLate = activeChapter === 0 ? 1 : ease((phase - 0.035) / 0.18);
  const leaves = activeChapter === 2 ? 1 : 1 - ease((phase - 0.82) / 0.18);
  const leavesEarly = activeChapter === 2 ? 1 : 1 - ease((phase - 0.79) / 0.17);

  moments.forEach((moment, index) => {
    const active = index === activeChapter;
    moment.hidden = !active;
    if (!active) return;
    moment.style.setProperty("--reveal", enters * leaves);
    moment.style.setProperty("--reveal-late", entersLate * leavesEarly);
    moment.inert = entersLate * leavesEarly < 0.08;
  });
  chapters.forEach((chapter, index) => {
    chapter.style.setProperty("--fill", clamp(progress * chapters.length - index));
    if (index === activeChapter) chapter.setAttribute("aria-current", "step");
    else chapter.removeAttribute("aria-current");
  });
}

function makeParticles(count) {
  const random = (n) => {
    const x = Math.sin(n * 127.1 + 19.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const styles = getComputedStyle(document.documentElement);
  const colors = ["--shine", "--pink", "--acid", "--green", "--lilac", "--blue"]
    .map((token) => styles.getPropertyValue(token).trim());

  return Array.from({ length: count }, (_, index) => {
    const seed = index * 11;
    return {
      x: random(seed + 1),
      y: random(seed + 2),
      depth: random(seed + 3),
      tilt: random(seed + 4) * Math.PI,
      phase: random(seed + 5) * Math.PI * 2,
      color: colors[index % colors.length],
    };
  });
}

function paintGlitter(context, particles, width, height, progress, portable) {
  context.clearRect(0, 0, width, height);
  const drift = progress * 1.25;
  const energy = 0.58 + 0.42 * Math.sin(progress * Math.PI);

  for (const particle of particles) {
    const parallax = (0.23 + particle.depth * 0.52) * drift;
    const x = (portable ? 0.06 : 0.44) * width
      + (particle.x + 0.05 * Math.sin(particle.phase + drift * 4)) * width * (portable ? 0.9 : 0.53);
    const y = ((particle.y + parallax) % 1) * height * (portable ? 0.52 : 0.83) + height * 0.09;
    const flicker = 0.26 + 0.74 * Math.pow(Math.abs(Math.sin(particle.phase + drift * 11)), 3);
    const size = 1 + particle.depth * (portable ? 2 : 3.3);
    context.save();
    context.translate(x, y);
    context.rotate(particle.tilt + parallax * 3);
    context.fillStyle = particle.color;
    context.globalAlpha = energy * flicker * (0.17 + particle.depth * 0.45);
    context.fillRect(-size / 2, -size / 2, size, size * (0.5 + flicker * 0.7));
    context.restore();
  }
}

function play(sparkContext) {
  const session = new AbortController();
  const listen = { passive: true, signal: session.signal };
  const portable = mobile.matches;
  const particles = sparkContext ? makeParticles(portable ? 19 : 42) : [];
  let animation = 0;
  let start = 0;
  let distance = 1;
  let width = 1;
  let height = 1;
  let lastProgress = -1;
  let copyFrame = -2;
  let frame = -1;
  let lastFrame = 0;

  cine.classList.add("is-playing");

  function schedule() {
    if (!animation) animation = requestAnimationFrame(render);
  }

  function fit() {
    width = stage.clientWidth;
    height = stage.clientHeight;
    start = cine.getBoundingClientRect().top + window.scrollY;
    distance = Math.max(1, cine.offsetHeight - height);
    glitter.width = Math.max(1, width);
    glitter.height = Math.max(1, height);
    lastProgress = -1;
    fitVideo();
    schedule();
  }

  function fitVideo() {
    if (frame < 0) return;
    // The source has 54px letterbox bars that retract between frames 22 and 29.
    const bar = frame < 29 ? Math.min(56, Math.max(0, 56 - (frame - 22) * 8)) : 0;
    const cover = Math.max(width / film.videoWidth, height / film.videoHeight);
    const zoom = Math.max(1, height / ((film.videoHeight - 2 * bar) * cover));
    film.style.transform = zoom > 1 ? `scale(${zoom})` : "";
    if (portable) {
      const progress = lastFrame ? frame / lastFrame : 0;
      const pan = 51 - 3 * ease((progress - 0.16) / 0.34)
        + 5 * ease((progress - 0.59) / 0.22);
      film.style.setProperty("--film-position", `${pan}%`);
    }
  }

  function showFrame() {
    if (film.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || film.seeking) return;
    frame = Math.min(lastFrame, Math.floor(film.currentTime * videoFps));
    fitVideo();
    if (!film.hasAttribute("data-ready")) film.setAttribute("data-ready", "");
  }

  function render() {
    animation = 0;
    const progress = clamp((window.scrollY - start) / distance);

    if (film.readyState >= HTMLMediaElement.HAVE_METADATA && !film.seeking) {
      const target = Math.round(progress * lastFrame);
      if (target !== frame && (target > 0 || frame >= 0)) {
        // Seek inside the frame interval and keep one decode in flight.
        film.currentTime = target === 0 ? 0 : (target + 0.5) / videoFps;
      }
    }

    // Keep chapter transitions on the same timeline as the displayed video.
    if (frame !== copyFrame) {
      const copyProgress = lastFrame && frame >= 0 ? frame / lastFrame : 0;
      const activeChapter = Math.min(moments.length - 1, Math.floor(copyProgress * moments.length));
      composeCopy(copyProgress, activeChapter);
      copyFrame = frame;
    }

    if (progress !== lastProgress && sparkContext) {
      paintGlitter(sparkContext, particles, width, height, progress, portable);
    }
    lastProgress = progress;
  }

  function onFrame() {
    showFrame();
    schedule();
  }

  function onMetadata() {
    lastFrame = Math.max(0, Math.round(film.duration * videoFps) - 1);
    schedule();
  }

  film.addEventListener("loadedmetadata", onMetadata, listen);
  film.addEventListener("loadeddata", onFrame, listen);
  film.addEventListener("seeked", onFrame, listen);
  film.addEventListener("error", syncPlayback, listen);
  film.preload = "auto";
  if (film.readyState >= HTMLMediaElement.HAVE_METADATA) onMetadata();
  showFrame();

  window.addEventListener("scroll", schedule, listen);
  window.addEventListener("resize", fit, listen);
  window.visualViewport?.addEventListener("resize", fit, listen);
  chapters.forEach((chapter, index) => {
    chapter.addEventListener("click", () => {
      const destinations = [0, 0.49, 0.82];
      window.scrollTo({ top: start + distance * destinations[index], behavior: "instant" });
    }, { signal: session.signal });
  });
  fit();

  return () => {
    session.abort();
    cancelAnimationFrame(animation);
    film.removeAttribute("data-ready");
    film.style.transform = "";
    film.style.removeProperty("--film-position");
    glitter.width = glitter.height = 1;
    cine.classList.remove("is-playing");
    composeCopy(0, 0);
  };
}

let stop;
function syncPlayback() {
  const oldHeight = cine.offsetHeight;
  const oldY = window.scrollY;
  const oldTravel = Math.max(0, oldHeight - stage.offsetHeight);
  const wasPlaying = Boolean(stop);
  stop?.();
  stop = undefined;
  if (!reduced.matches && !film.error) stop = play(glitter.getContext("2d"));
  if (wasPlaying && oldY > 0) {
    const newHeight = cine.offsetHeight;
    const newTravel = Math.max(0, newHeight - stage.offsetHeight);
    const newY = oldY >= oldTravel ? oldY + newHeight - oldHeight : oldY / oldTravel * newTravel;
    window.scrollTo(0, Math.max(0, newY));
  }
}
syncPlayback();
mobile.addEventListener("change", syncPlayback);
reduced.addEventListener("change", syncPlayback);
