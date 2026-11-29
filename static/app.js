const $ = id => document.getElementById(id);
let currentUrl = "";
let pollTimer = null;
let videoList = [], audioList = [];
const MAX_MULTI = 8;
const lockables = () => document.querySelectorAll("#multiBtn");
function setBusy(busy) { lockables().forEach(b => b.disabled = busy); if (!busy) updateMulti(); }
function formatSize(n) { return n >= 1073741824 ? (n/1073741824).toFixed(2)+" GB" : Math.round(n/1048576)+" MB"; }
function fillSelect(sel, items) {
  sel.innerHTML = "";
  items.forEach(it => { const o = document.createElement("option"); o.value = it.id; o.textContent = it.label; sel.appendChild(o); });
}

function renderMultiAudio() {
  const box = $("multiAudioList");
  box.innerHTML = "";
  audioList.forEach(t => {
    const row = document.createElement("label");
    row.className = "check";
    const cb = document.createElement("input");
    cb.type = "checkbox"; cb.value = t.id;
    cb.addEventListener("change", updateMulti);
    const text = document.createElement("span");
    text.textContent = t.label;
    row.append(cb, text);
    box.appendChild(row);
  });
}
function selectedAudioIds() {
  return [...document.querySelectorAll("#multiAudioList input:checked")].map(c => c.value);
}
function updateMulti() {
  const ids = selectedAudioIds();
  const hasVideo = !!$("multiVideoSelect").value;
  // cap selection
  document.querySelectorAll("#multiAudioList input").forEach(c => { c.disabled = !c.checked && ids.length >= MAX_MULTI; });
  $("multiCount").textContent = `${ids.length} selected`;
  $("multiBtn").disabled = !(hasVideo && ids.length >= 1);
  $("multiFormat").textContent = ids.length === 0 ? "Select an audio track" : ids.length === 1 ? "MP4 (single audio track)" : `MKV (${ids.length} separate audio tracks)`;
  const v = videoList.find(x => x.id === $("multiVideoSelect").value);
  const total = (v?.size || 0) + ids.reduce((sum, id) => sum + (audioList.find(a => a.id === id)?.size || 0), 0);
  $("multiEstimate").textContent = !hasVideo || audioList.length < 1
    ? "This video does not expose separate audio tracks."
    : ids.length < 1 ? "Select at least one audio track."
    : total ? `Estimated download: ~${formatSize(total)}` : "";
}

function showError(message) {
  $("error").textContent = message;
  $("error").classList.remove("hidden");
}
function clearError() {
  $("error").textContent = "";
  $("error").classList.add("hidden");
}
function formatDuration(seconds) {
  if (!seconds) return "Duration unavailable";
  const h = Math.floor(seconds / 3600), m = Math.floor(seconds % 3600 / 60), s = seconds % 60;
  return h ? `${h}:${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}` : `${m}:${String(s).padStart(2,"0")}`;
}
async function inspectVideo() {
  clearError();
  const url = $("url").value.trim();
  if (!url) return showError("Paste a YouTube video URL first.");
  $("inspectBtn").disabled = true;
  $("inspectBtn").textContent = "Checking…";
  $("videoCard").classList.add("hidden");
  $("progressCard").classList.add("hidden");
  try {
    const response = await fetch("/api/info", {
      method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({url})
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not read this video.");
    currentUrl = url;
    $("videoTitle").textContent = data.title;
    $("videoDetails").textContent = `${data.uploader || "YouTube"} · ${formatDuration(data.duration)}`;
    $("thumb").src = data.thumbnail || "";
    videoList = data.video_formats || [];
    audioList = data.audio_tracks || [];
    fillSelect($("multiVideoSelect"), videoList);
    renderMultiAudio();
    updateMulti();
    $("videoCard").classList.remove("hidden");
    $("videoCard").scrollIntoView({behavior:"smooth",block:"nearest"});
  } catch (err) { showError(err.message); }
  finally { $("inspectBtn").disabled = false; $("inspectBtn").innerHTML = 'Check video <span>→</span>'; }
}
async function startDownload(mode, extra = {}) {
  clearError();
  if (!currentUrl) return;
  setBusy(true);
  $("progressCard").classList.remove("hidden");
  $("downloadBtn").classList.add("hidden");
  $("resetBtn").classList.add("hidden");
  $("progressTitle").textContent = mode === "multi" ? "Combining audio tracks" : "Downloading video";
  $("progressMessage").textContent = "Starting…";
  $("progressBar").style.width = "0%";
  $("progressPct").textContent = "0%";
  try {
    const response = await fetch("/api/download", {
      method:"POST", headers:{"Content-Type":"application/json"},
      body:JSON.stringify({url:currentUrl,mode,...extra})
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not start download.");
    poll(data.job_id);
  } catch (err) {
    showError(err.message);
    setBusy(false);
  }
}
async function poll(jobId) {
  try {
    const response = await fetch(`/api/status/${jobId}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not read download status.");
    $("progressBar").style.width = `${data.progress || 0}%`;
    $("progressPct").textContent = `${data.progress || 0}%`;
    $("progressMessage").textContent = data.message || "Working…";
    if (data.status === "done") {
      $("progressTitle").textContent = "Your file is ready";
      $("progressMessage").textContent = "Click download. The file is deleted from the server as soon as your download completes.";
      $("downloadBtn").href = data.download_url;
      $("downloadBtn").classList.remove("hidden");
      $("resetBtn").classList.remove("hidden");
      setBusy(false);
      return;
    }
    if (data.status === "error") throw new Error(data.message || "Download failed.");
    pollTimer = setTimeout(() => poll(jobId), 1200);
  } catch (err) {
    showError(err.message);
    setBusy(false);
  }
}
$("downloadBtn").addEventListener("click", () => {
  // The server removes the file once the transfer completes, so the link works once.
  setTimeout(() => {
    $("downloadBtn").classList.add("hidden");
    $("progressTitle").textContent = "Download started";
    $("progressMessage").textContent = "Your browser is saving the file. It will be removed from the server when finished.";
  }, 300);
});
$("inspectBtn").addEventListener("click", inspectVideo);
$("multiVideoSelect").addEventListener("change", updateMulti);
$("multiAll").addEventListener("click", () => {
  document.querySelectorAll("#multiAudioList input").forEach((c, i) => { c.checked = i < MAX_MULTI; });
  updateMulti();
});
$("multiNone").addEventListener("click", () => {
  document.querySelectorAll("#multiAudioList input").forEach(c => { c.checked = false; });
  updateMulti();
});
$("multiBtn").addEventListener("click", () => startDownload("multi", {
  video_id: $("multiVideoSelect").value,
  audio_ids: selectedAudioIds(),
  combine: "tracks"
}));
$("url").addEventListener("keydown", e => { if (e.key === "Enter") inspectVideo(); });
$("resetBtn").addEventListener("click", () => {
  clearTimeout(pollTimer);
  $("progressCard").classList.add("hidden");
  $("videoCard").classList.add("hidden");
  $("url").value = "";
  $("url").focus();
});
