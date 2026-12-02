"use strict";

const model = document.getElementById("assembly");
const viewport = document.getElementById("viewport");
const chapterList = document.getElementById("chapters");
const partLinks = document.getElementById("parts");
const stageState = document.getElementById("stage-state");
const narrow = matchMedia("(max-width: 760px)");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const parts = [
  {id:"front", label:"Front shell", x:-326, y:0, z:19},
  {id:"display", label:"IPS display", x:-198, y:42, z:16},
  {id:"board", label:"ESP32 & audio", x:-63, y:0, z:4},
  {id:"battery", label:"AA/AAA power", x:62, y:0, z:-16},
  {id:"controls", label:"Control pad", x:175, y:-58, z:15},
  {id:"rear", label:"Rear shell", x:315, y:0, z:-32},
];
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function addCallouts(markdown) {
  const copy = new Map();
  const sections = markdown.split(/^##\s+/m).slice(1);
  for (const section of sections) {
    const [heading, ...lines] = section.split(/\r?\n/);
    const divider = heading.indexOf("|");
    if (divider === -1) continue;
    copy.set(heading.slice(0, divider).trim(), {
      title: heading.slice(divider + 1).trim(),
      paragraphs: lines.join("\n").trim().split(/\n\s*\n/).filter(Boolean),
    });
  }
  for (const part of parts) {
    const card = document.createElement("section");
    card.className = "chapter";
    card.id = part.id;
    const box = document.createElement("div");
    box.className = "callout";
    const title = document.createElement("h2");
    const content = copy.get(part.id);
    title.textContent = content?.title || part.label;
    box.append(title);
    for (const paragraph of content?.paragraphs || []) {
      const text = document.createElement("p");
      text.textContent = paragraph;
      box.append(text);
    }
    card.append(box);
    chapterList.append(card);

    const link = document.createElement("a");
    link.href = "#" + part.id;
    link.textContent = part.label;
    partLinks.append(link);
    part.chapter = card;
    part.link = link;
    part.element = model.querySelector('[data-part="' + part.id + '"]');
  }
}

function connectScroll() {
  const hero = document.getElementById("overview");
  const finish = document.getElementById("try");
  const canvas = document.getElementById("hardware-canvas");
  let renderer;
  function enableModel() {
    try {
      renderer = new HardwareModel(canvas, schedule);
      canvas.hidden = false;
      model.hidden = true;
    } catch {
      renderer = null;
    }
  }
  enableModel();
  let frame = 0;
  let selected = null;
  let orbit = 0;
  let drag;
  function update() {
    frame = 0;
    const center = element => {
      const bounds = element.getBoundingClientRect();
      return bounds.top + bounds.height * .5;
    };
    const focus = innerHeight * (narrow.matches ? .72 : .5);
    const positions = [center(hero), ...parts.map(part => center(part.chapter)), center(finish)];
    const start = (positions[0] + positions[1]) / 2;
    const end = positions[3];
    const progress = clamp((focus - start) / Math.max(1, end - start), 0, 1);
    const closest = positions.reduce((nearest, position, index) =>
      Math.abs(position - focus) < Math.abs(positions[nearest] - focus) ? index : nearest, 0);
    const active = parts[closest - 1] ?? null;
    const spread = reducedMotion.matches ? Number(closest > 0) : progress * progress * (3 - 2 * progress);
    const assembled = Math.min(2.05, viewport.clientHeight / 276, viewport.clientWidth / 224);
    const exploded = Math.min(1.2, viewport.clientWidth / 838, viewport.clientHeight / 285);
    const scale = assembled + (exploded - assembled) * spread;
    if (renderer) renderer.render(parts, {
      scale, spread, active, yaw:24 - 11*spread + orbit, pitch:-8 + 3*spread, roll:10 - 10*spread,
    });
    model.style.setProperty("--scale", scale);
    model.style.setProperty("--tilt", (-8 + 3 * spread) + "deg");
    model.style.setProperty("--turn", (-24 + 11 * spread) + "deg");
    model.style.setProperty("--roll", (-10 + 10 * spread) + "deg");
    for (const part of parts) {
      part.element.style.setProperty("--x", part.x * spread + "px");
      part.element.style.setProperty("--y", part.y * spread + "px");
      part.element.style.setProperty("--z", part.z * (1 + .2 * spread) + "px");
    }
    if (selected !== active) {
      for (const part of parts) {
        part.element.classList.toggle("selected", part === active);
        if (part === active) part.link.setAttribute("aria-current", "location");
        else part.link.removeAttribute("aria-current");
      }
      selected = active;
    }
    stageState.textContent = active?.label || (spread > .99 ? "Exploded view" : "Assembled");
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }
  addEventListener("scroll", schedule, {passive:true});
  addEventListener("resize", schedule);
  reducedMotion.addEventListener("change", schedule);
  canvas.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    drag = {id:event.pointerId,x:event.clientX,orbit};
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId) return;
    orbit = clamp(drag.orbit + (event.clientX - drag.x) * .35, -72, 48);
    schedule();
  });
  canvas.addEventListener("lostpointercapture", () => { drag = null; });
  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    renderer = null;
    canvas.hidden = true;
    model.hidden = false;
    schedule();
  });
  canvas.addEventListener("webglcontextrestored", () => { enableModel(); schedule(); });
  new ResizeObserver(schedule).observe(viewport);
  update();
}

(async () => {
  let markdown = "";
  try {
    const response = await fetch("tour.md");
    if (!response.ok) throw Error("Callout file unavailable.");
    markdown = await response.text();
  } catch {
    // Module navigation still works if the callout file cannot be loaded.
  }
  addCallouts(markdown);
  connectScroll();
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
})();
