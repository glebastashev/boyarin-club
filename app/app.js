const view = document.querySelector("#view");
const playerBar = document.querySelector("#player-bar");
const player = document.querySelector("#audio-player");
const audioError = document.querySelector("#audio-error");
const toggle = document.querySelector("#play-toggle");
const seek = document.querySelector("#seek");
const elapsed = document.querySelector("#elapsed");
const totalDuration = document.querySelector("#duration");
const playerWave = document.querySelector("#player-wave");
const telegram = window.Telegram?.WebApp;
const themeToggle = document.querySelector("#theme-toggle");
let catalog;
let currentAudio = null;

function syncTheme() {
  const light = document.documentElement.dataset.theme === "light";
  const label = light ? "Тёмная тема" : "Светлая тема";
  const action = light ? "Включить тёмную тему" : "Включить светлую тему";
  const background = light ? "#ffffff" : "#131211";
  themeToggle.setAttribute("aria-label", action);
  themeToggle.title = action;
  themeToggle.querySelector(".theme-icon").textContent = light ? "☾" : "☀";
  themeToggle.querySelector(".theme-label").textContent = label;
  document.querySelector('meta[name="theme-color"]').content = background;
  if (telegram?.initData && telegram.isVersionAtLeast("6.9")) {
    telegram.setHeaderColor(background);
    telegram.setBackgroundColor(background);
  }
}

themeToggle.addEventListener("click", () => {
  const root = document.documentElement;
  const theme = root.dataset.theme === "light" ? "dark" : "light";
  root.dataset.theme = theme;
  try { localStorage.setItem("boyarin-theme", theme); } catch {}
  syncTheme();
});
syncTheme();

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function externalLink(text, url, className) {
  const anchor = element("a", text, className);
  anchor.href = url;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  if (telegram?.initData) {
    anchor.addEventListener("click", event => {
      event.preventDefault();
      if (new URL(url).hostname === "t.me") telegram.openTelegramLink(url);
      else telegram.openLink(url);
    });
  }
  return anchor;
}

function actions(screen) {
  return screen.reply_markup.inline_keyboard.flat();
}

function navigate(route) {
  const trail = history.state.trail;
  if (route === trail.at(-1)) return;
  const previous = trail.lastIndexOf(route);
  if (previous !== -1) {
    history.go(previous + 1 - trail.length);
    return;
  }
  history.pushState({ trail: [...trail, route] }, "");
  show(route, true);
}

function actionButton(action, className = "catalog-row", showTrackStatus = false) {
  if (action.url) return externalLink(action.text, action.url, className);
  const audio = catalog.audio[action.callback_data];
  if (audio?.url) return playButton(action.callback_data, className);
  const button = element("button", "", className);
  button.type = "button";
  if (audio) {
    button.textContent = "О пакете аудио";
    button.dataset.route = "pb:package";
    return button;
  }
  button.dataset.route = action.callback_data;
  if (className !== "catalog-row") {
    button.textContent = action.text;
    return button;
  }
  button.append(element("strong", action.text));
  const item = showTrackStatus && catalog.audio[`${action.callback_data}:send`];
  if (item) {
    const label = item.free ? "Бесплатно" : item.url ? "Демо" : "В пакете";
    button.append(element("small", `${label} · ${durationLabel(item.duration)}`));
  }
  const arrow = element("span", "›", "arrow");
  arrow.setAttribute("aria-hidden", "true");
  button.append(arrow);
  return button;
}

function durationLabel(seconds) {
  const time = Math.floor(seconds);
  const minutes = Math.floor(time / 60);
  const remainder = String(time % 60).padStart(2, "0");
  if (minutes >= 60) return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}:${remainder}`;
  return `${minutes}:${remainder}`;
}

function renderWave(samples = []) {
  const wave = element("div", "", "waveform");
  wave.setAttribute("aria-hidden", "true");
  const bars = Math.min(64, samples.length);
  for (let i = 0; i < bars; i += 1) {
    const height = samples[Math.floor(i * samples.length / bars)];
    const bar = element("span");
    bar.style.setProperty("--bar-height", `${Math.max(10, height / 31 * 100)}%`);
    wave.append(bar);
  }
  return wave;
}

function playButton(route, className, idleLabel = "Слушать") {
  const button = element("button", "", `track-toggle ${className}`);
  button.type = "button";
  button.dataset.play = route;
  button.dataset.idleLabel = idleLabel;
  const icon = element("span", "▶", "play-icon");
  icon.setAttribute("aria-hidden", "true");
  button.append(icon);
  if (className !== "quick-play") button.append(element("span", "", "play-label"));
  button.addEventListener("click", () => toggleTrack(route));
  updateButton(button, route === currentAudio && !player.paused && !player.ended);
  return button;
}

function updateButton(button, playing) {
  const label = playing ? "Пауза" : button.dataset.idleLabel;
  button.querySelector(".play-icon").textContent = playing ? "Ⅱ" : "▶";
  const text = button.querySelector(".play-label");
  if (text) text.textContent = label;
  const title = catalog.audio[button.dataset.play].title;
  button.setAttribute("aria-label", text ? label : `${label}: ${title}`);
}

function image(cover, className) {
  const photo = element("img", "", className);
  photo.src = cover;
  photo.alt = "";
  photo.loading = "lazy";
  return photo;
}

function postPreview(excerpt) {
  const preview = element("span", "", "post-preview");
  const author = element("span", "", "post-author");
  author.append(image("portrait.png", "post-avatar"), element("span", "Андрей Боярин"));
  preview.append(author, element("span", excerpt, "post-excerpt"));
  return preview;
}

function telegramPodcastLink(action) {
  const link = externalLink("Слушать в Telegram", action.url, "primary");
  link.addEventListener("click", () => player.pause());
  return link;
}

function mediaTile(route, visual) {
  const screen = catalog.screens[route];
  const title = screen.text.split("\n", 1)[0];
  const item = element("div", "", `media-tile ${visual.type}-tile`);
  const button = element("button", "", "media-card");
  button.type = "button";
  button.dataset.route = route;
  button.setAttribute("aria-label", title);
  const routeToPlay = `${route}:send`;
  const audio = catalog.audio[routeToPlay];
  if (visual.type === "film") button.append(image(visual.cover, "film-cover"));
  else if (visual.type === "post") button.append(postPreview(visual.excerpt));
  else if (audio) {
    const backdrop = element("span", "", "podcast-preview");
    backdrop.append(renderWave(audio.waveform));
    button.append(backdrop);
  }
  const caption = element("span", "", "media-caption");
  const kind = { film: "Разбор фильма", post: "Пост", podcast: `Подкаст · ${durationLabel(audio?.duration ?? 0)}` };
  const arrow = element("span", "↗", "arrow");
  arrow.setAttribute("aria-hidden", "true");
  caption.append(element("span", kind[visual.type], "card-type"), element("strong", title), arrow);
  button.append(caption);
  item.append(button);
  if (visual.type === "podcast") {
    const controls = element("div", "", "podcast-actions");
    controls.append(telegramPodcastLink(actions(screen).find(action => action.url)));
    if (audio?.url) controls.append(playButton(routeToPlay, "quick-play", "Слушать здесь"));
    item.append(controls);
  }
  return item;
}

function articleCopy(screen, offset) {
  const node = element("div", "", "copy");
  if (!screen.entities?.length) {
    node.textContent = screen.text.slice(offset).replace(
      /^(?:Подпись Андрея|Описание Андрея|Аннотация (?:для бота|бота))[ \t]*(?:\n|$)/gm, "",
    );
    return node;
  }
  let cursor = offset;
  for (const entity of screen.entities) {
    const end = entity.offset + entity.length;
    node.append(screen.text.slice(cursor, entity.offset),
      externalLink(screen.text.slice(entity.offset, end), entity.url));
    cursor = end;
  }
  node.append(screen.text.slice(cursor));
  return node;
}

function showHome() {
  view.append(document.querySelector("#home").content.cloneNode(true));
  const starters = view.querySelector(".grid");
  const routes = [...starters.querySelectorAll("[data-route]")].map(button => button.dataset.route);
  if (routes.every(route => catalog.visuals[route])) {
    starters.replaceChildren(...routes.map(route => mediaTile(route, catalog.visuals[route])));
  }
  const contact = actions(catalog.screens[catalog.home]).find(action => action.url);
  view.querySelector("#home-contact").append(externalLink("Записаться на диагностику", contact.url, "secondary"));
}

function backButton() {
  const back = element("button", "‹ Назад", "back");
  back.type = "button";
  back.addEventListener("click", () => history.back());
  return back;
}

function showFreeMaterials() {
  const materials = document.querySelector("#free-materials").content.cloneNode(true);
  materials.firstElementChild.prepend(backButton());
  view.append(materials);
}

function showClub(route) {
  view.append(document.querySelector("#club").content.cloneNode(true));
  const club = view.querySelector(".club-page");
  club.prepend(backButton());
  const join = actions(catalog.screens[route]).find(action => action.url);
  for (const slot of club.querySelectorAll("[data-club-join]")) {
    slot.replaceWith(externalLink("Вступить через Telegram", join.url, "primary"));
  }
  const clubSite = club.querySelector("#club-site");
  clubSite.replaceWith(externalLink(clubSite.textContent, clubSite.href, clubSite.className));
  club.querySelector("#club-terms").replaceWith(
    externalLink("Условия на сайте клуба", "https://learn.boarin.ru/club#tariffs", "secondary"),
  );
  for (const button of club.querySelectorAll("[data-club-section]")) {
    button.addEventListener("click", () => {
      const section = document.getElementById(button.dataset.clubSection);
      section.scrollIntoView({ block: "start" });
      section.querySelector("h2").focus({ preventScroll: true });
    });
  }
  const preview = club.querySelector(".club-preview-dialog");
  const previewTitle = preview.querySelector("h3");
  const previewContent = preview.querySelector(".club-preview-content");
  const openPreview = (title, ...content) => {
    previewTitle.textContent = title;
    previewContent.replaceChildren(...content);
    preview.showModal();
    previewContent.scrollTop = 0;
  };
  preview.addEventListener("close", () => {
    previewContent.querySelector("video")?.pause();
    previewContent.replaceChildren();
  });
  for (const button of club.querySelectorAll("[data-club-shot]")) {
    button.addEventListener("click", () => {
      const shot = button.closest("figure");
      openPreview(shot.querySelector("figcaption").textContent, shot.querySelector("img").cloneNode());
    });
  }
  for (const button of club.querySelectorAll("[data-club-lesson]")) {
    const lesson = button.closest("article");
    const details = document.getElementById(button.dataset.clubLesson);
    const title = lesson.querySelector("h4").textContent;
    const cover = lesson.querySelector("img");
    const clipUrl = catalog.club_previews?.[lesson.dataset.clip];
    if (clipUrl) {
      button.textContent = "▶ Смотреть фрагмент";
      button.setAttribute("aria-label", `Смотреть фрагмент урока «${title}»`);
      button.className = "primary";
    }
    button.addEventListener("click", () => {
      const copy = details.content.cloneNode(true);
      if (!clipUrl) {
        openPreview(title, cover.cloneNode(), copy);
        return;
      }
      const video = element("video", "", "club-preview-video");
      video.controls = true;
      video.playsInline = true;
      video.preload = "metadata";
      video.poster = cover.src;
      video.setAttribute("aria-label", `Видеофрагмент урока «${title}»`);
      video.addEventListener("play", () => player.pause());
      const error = element("p", "Видео не загрузилось. Открой превью ещё раз.");
      error.setAttribute("role", "status");
      error.hidden = true;
      video.addEventListener("error", () => { error.hidden = false; });
      video.src = clipUrl;
      openPreview(title, video, error, copy);
      video.play().catch(() => {});
    });
  }
}

function showArticle(route) {
  const screen = catalog.screens[route];
  const [catalogHeading] = screen.text.split("\n", 1);
  const heading = route === "pb:audio" ? "Аудио-проработки и медитации" : catalogHeading;
  const article = element("article", "", "catalog");
  const galleryView = route === "pb:films" || route === "pb:channel";
  if (galleryView) article.classList.add("wide-catalog");
  article.append(backButton(), element("h1", heading));
  let body = screen.text.length - screen.text.slice(catalogHeading.length).trimStart().length;

  const buttons = actions(screen);
  const audio = catalog.audio[`${route}:send`];
  const visual = catalog.visuals[route];
  const podcast = visual?.type === "podcast";
  const podcastSource = podcast ? buttons.find(action => action.url) : null;
  if (visual?.type === "film") article.append(image(visual.cover, "film-feature"));
  if (visual?.type === "post") article.append(postPreview(visual.excerpt));
  if (audio) {
    const metadataEnd = screen.text.indexOf("\n", body);
    const summary = element("div", "", "track-heading");
    summary.append(element("p", screen.text.slice(body, metadataEnd)));
    if (audio.free && !podcast) summary.append(element("p", "Бесплатная запись"));
    else if (!audio.url) summary.append(element("p", "Доступ по пакету"));
    if (audio.waveform) summary.append(renderWave(audio.waveform));
    const controls = element("div", "", "article-actions");
    if (podcast) {
      controls.append(telegramPodcastLink(podcastSource));
      if (audio.url) controls.append(playButton(`${route}:send`, "secondary", "Слушать здесь"));
    } else {
      controls.append(actionButton(buttons[0], "primary"), actionButton(buttons[1], "secondary"));
    }
    summary.append(controls);
    article.append(summary);
    body = screen.text.length - screen.text.slice(metadataEnd).trimStart().length;
  }
  article.append(articleCopy(screen, body));
  const list = element("div", "", "catalog-list");
  const gallery = element("div", "", `media-gallery ${route === "pb:films" ? "film-gallery" : "channel-gallery"}`);
  for (const action of buttons.slice(audio && !podcast ? 2 : 0)) {
    if (audio && action === podcastSource) continue;
    const entry = galleryView && catalog.visuals[action.callback_data];
    if (entry) gallery.append(mediaTile(action.callback_data, entry));
    else list.append(actionButton(action, "catalog-row", route === "pb:audio" || route === "pb:free"));
  }
  if (gallery.childElementCount) article.append(gallery);
  article.append(list);
  view.append(article);
}

function show(route, focus = false) {
  view.querySelector(".club-preview-video")?.pause();
  view.replaceChildren();
  if (route === catalog.home) showHome();
  else if (route === "pb:club") showClub(route);
  else if (route === "pb:materials") showFreeMaterials();
  else showArticle(route);
  for (const tab of document.querySelectorAll(".nav [data-route]")) {
    const related = tab.dataset.relatedRoutes?.split(" ") ?? [];
    const active = [tab.dataset.route, ...related].some(section => route === section || route.startsWith(`${section}:`));
    if (active) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
  if (telegram?.initData) {
    if (route === catalog.home) telegram.BackButton.hide();
    else telegram.BackButton.show();
  }
  window.scrollTo(0, 0);
  if (focus) {
    const heading = view.querySelector("h1");
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
}

function toggleTrack(route) {
  const track = catalog.audio[route];
  if (currentAudio === route && !player.paused && !player.ended) {
    player.pause();
    return;
  }
  audioError.hidden = true;
  if (currentAudio !== route) {
    currentAudio = route;
    document.querySelector("#track-title").textContent = track.title;
    playerWave.replaceChildren(renderWave(track.waveform));
    seek.value = "0";
    seek.disabled = true;
    elapsed.textContent = "0:00";
    totalDuration.textContent = durationLabel(track.duration);
    player.src = track.url;
  }
  playerBar.hidden = false;
  document.body.classList.add("player-open");
  player.play().catch(() => {});
  syncControls();
}

function syncControls() {
  const playing = !player.paused && !player.ended;
  toggle.setAttribute("aria-label", playing ? "Пауза" : "Воспроизвести");
  toggle.querySelector(".play-icon").textContent = playing ? "Ⅱ" : "▶";
  for (const button of view.querySelectorAll("[data-play]")) {
    updateButton(button, playing && button.dataset.play === currentAudio);
  }
}

function syncTime() {
  if (!currentAudio) return;
  const duration = Number.isFinite(player.duration) ? player.duration : catalog.audio[currentAudio].duration;
  const time = Math.min(player.currentTime, duration);
  seek.max = String(duration);
  seek.value = String(time);
  seek.disabled = player.readyState === 0;
  elapsed.textContent = durationLabel(time);
  totalDuration.textContent = durationLabel(duration);
  seek.setAttribute("aria-valuetext", `${elapsed.textContent} из ${totalDuration.textContent}`);
  const bars = playerWave.querySelectorAll(".waveform span");
  bars.forEach((bar, index) => bar.classList.toggle("played", index < time / duration * bars.length));
}

toggle.addEventListener("click", () => {
  if (currentAudio) toggleTrack(currentAudio);
});
seek.addEventListener("input", () => {
  player.currentTime = seek.valueAsNumber;
  syncTime();
});
for (const event of ["play", "pause", "ended"]) player.addEventListener(event, syncControls);
for (const event of ["loadedmetadata", "timeupdate"]) player.addEventListener(event, syncTime);
document.querySelector("#close-player").addEventListener("click", () => {
  player.pause();
  currentAudio = null;
  player.removeAttribute("src");
  player.load();
  playerBar.hidden = true;
  document.body.classList.remove("player-open");
});
player.addEventListener("error", () => {
  if (!playerBar.hidden) audioError.hidden = false;
});

async function init() {
  try {
    const response = await fetch("catalog.json");
    if (!response.ok) throw new Error("Catalog unavailable");
    catalog = await response.json();
    catalog.visuals ??= {};
    history.replaceState({ trail: [catalog.home] }, "");
    document.addEventListener("click", event => {
      const trigger = event.target.closest("[data-route]");
      if (trigger) navigate(trigger.dataset.route);
    });
    window.addEventListener("popstate", event => show(event.state?.trail.at(-1) ?? catalog.home, true));
    if (telegram?.initData) {
      telegram.BackButton.onClick(() => {
        const preview = view.querySelector(".club-preview-dialog[open]");
        if (preview) preview.close();
        else history.back();
      });
      telegram.expand();
    }
    show(catalog.home);
  } catch {
    view.replaceChildren(element("p", "Не удалось загрузить библиотеку. Обнови страницу."));
  } finally {
    telegram?.ready();
  }
}

init();
