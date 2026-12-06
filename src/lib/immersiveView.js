let originalViewport = null;
let originalHtmlBg = null;
let originalBodyBg = null;

export function setImmersiveView(on) {
  const meta = document.querySelector('meta[name="viewport"]');
  if (on) {
    if (meta && originalViewport === null) {
      originalViewport = meta.getAttribute("content");
      meta.setAttribute("content", `${originalViewport}, viewport-fit=cover`);
    }
    if (originalHtmlBg === null) originalHtmlBg = document.documentElement.style.background;
    if (originalBodyBg === null) originalBodyBg = document.body.style.background;
    document.documentElement.style.background = "#000";
    document.body.style.background = "#000";
    document.documentElement.classList.add("tb-immersive");
  } else {
    if (meta && originalViewport !== null) {
      meta.setAttribute("content", originalViewport);
      originalViewport = null;
    }
    if (originalHtmlBg !== null) {
      document.documentElement.style.background = originalHtmlBg;
      originalHtmlBg = null;
    }
    if (originalBodyBg !== null) {
      document.body.style.background = originalBodyBg;
      originalBodyBg = null;
    }
    document.documentElement.classList.remove("tb-immersive");
  }
}
