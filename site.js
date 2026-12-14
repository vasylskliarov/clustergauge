"use strict";

const diagram = document.querySelector(".diagram");
const profiles = diagram.querySelectorAll("[data-profile]");
for (const button of profiles) {
  button.addEventListener("click", () => {
    for (const item of profiles) item.setAttribute("aria-pressed", String(item === button));
    const east = button.dataset.profile === "east";
    diagram.classList.toggle("healthy", east);
    diagram.querySelector(".reading strong").textContent = east ? "6 of 6 servers" : "5 of 6 servers";
    diagram.querySelector(".reading span").textContent = east ? "Healthy" : "Degraded";
  });
}

const screenshots = {
  fleet: ["Fleet overview", "Atlas East is healthy and Boreal West is degraded."],
  cache: ["Cache details", "The selected orders cache has 12,430 primary entries."],
  changes: ["Snapshot comparison", "Server west-06 left, the cluster state changed and the reads counter reset."]
};
const screenImage = document.querySelector("#screenshot");
const caption = document.querySelector("#caption");
const zoom = document.querySelector("#zoom");
const steps = document.querySelectorAll("[data-image]");
for (const button of steps) {
  button.addEventListener("click", () => {
    for (const item of steps) item.setAttribute("aria-pressed", String(item === button));
    const name = button.dataset.image;
    const [title, description] = screenshots[name];
    screenImage.src = zoom.href = "./" + name + ".png";
    screenImage.alt = title + ". " + description;
    caption.textContent = title;
  });
}

const viewer = document.querySelector("dialog");
const title = document.querySelector("#viewer-title");
const video = viewer.querySelector("video");
const full = document.querySelector("#full");
const transcript = document.querySelector("#transcript");
function openViewer(event, movie) {
  if (!viewer.showModal || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  title.textContent = movie ? "Offline demo" : caption.textContent;
  full.hidden = movie;
  video.hidden = transcript.hidden = !movie;
  if (movie) {
    video.src = event.currentTarget.href;
  } else {
    full.src = screenImage.src;
    full.alt = screenImage.alt;
  }
  viewer.showModal();
  viewer.scrollTo(0, 0);
  if (movie) video.play().catch(() => { /* Native controls remain available. */ });
}
zoom.addEventListener("click", event => openViewer(event, false));
document.querySelector("#watch").addEventListener("click", event => openViewer(event, true));
viewer.addEventListener("cancel", () => video.pause());
document.querySelector("#close").addEventListener("click", () => {
  video.pause();
  viewer.close();
});
viewer.addEventListener("close", () => {
  video.pause();
  video.removeAttribute("src");
  video.load();
});
