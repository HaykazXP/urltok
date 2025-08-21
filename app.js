(function() {
  'use strict';

  const statusText = document.getElementById('statusText');
  const stageVideo = document.getElementById('stageVideo');
  const pauseOverlay = document.getElementById('pauseOverlay');
  const loadingOverlay = document.getElementById('loadingOverlay');
  const deleteBtn = document.getElementById('deleteBtn');
  const autoScrollCheckbox = document.getElementById('autoScroll');
  const volumeSlider = document.getElementById('volume');
  const toggleAutoBtn = document.getElementById('toggleAutoBtn');
  const volumeBtn = document.getElementById('volumeBtn');
  const volumeGroup = document.getElementById('volumeGroup');

  let videoUrls = [];
  let currentIndex = 0;

  let loadedFileName = '';
  let soundEnabled = false;
  const LAST_INDEX_COOKIE = 'urltok_last_index';
  const LAST_VOLUME_COOKIE = 'urltok_volume';

  function setCookie(name, value, days) {
    const d = new Date();
    d.setTime(d.getTime() + days * 24 * 60 * 60 * 1000);
    document.cookie = `${name}=${encodeURIComponent(String(value))}; expires=${d.toUTCString()}; path=/`;
  }

  function getCookie(name) {
    const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
    return m ? decodeURIComponent(m[1]) : null;
  }

  function setStatus(message, isError = false) {
    statusText.textContent = message;
    statusText.classList.toggle('error', Boolean(isError));
  }

  function updateStatus() {
    if (videoUrls.length === 0) {
      setStatus('No videos');
      return;
    }
    const displayIndex = currentIndex + 1;
    const total = videoUrls.length;
    const url = videoUrls[currentIndex] || '';
    const fileInfo = loadedFileName ? ` • ${loadedFileName}` : '';
    setStatus(`Video ${displayIndex} of ${total}${fileInfo} — ${url}`);
  }

  function renderStage() {
    const url = videoUrls[currentIndex];
    if (!url) return;
    stageVideo.pause();
    stageVideo.src = url;
    stageVideo.preload = 'metadata';
    stageVideo.playsInline = true;
    const isMuted = !soundEnabled;
    stageVideo.muted = isMuted;
    if (isMuted) stageVideo.setAttribute('muted', ''); else stageVideo.removeAttribute('muted');
    stageVideo.controls = false;
    stageVideo.loop = !(autoScrollCheckbox && autoScrollCheckbox.checked);
    const savedVol = getSavedVolume();
    if (savedVol != null) stageVideo.volume = savedVol;
    const wrap = stageVideo.parentElement;
    if (wrap) wrap.classList.add('loading');
    stageVideo.load();
    stageVideo.play().catch(() => {});
    updateStatus();
    setCookie(LAST_INDEX_COOKIE, currentIndex, 365);
    if (wrap && wrap.classList.contains('paused')) wrap.classList.remove('paused');
  }

  function setActive(index) {
    if (index < 0 || index >= videoUrls.length || index === currentIndex) return;
    currentIndex = index;
    renderStage();
  }

  function parseTextToUrls(text) {
    return text
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(line => line.length > 0 && !line.startsWith('#'));
  }

  async function loadDefaultFile() {
    try {
      setStatus('Loading videos…');
      const res = await fetch('videos.txt', { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      const urls = parseTextToUrls(text);
      if (urls.length === 0) {
        setStatus('No URLs found in videos.txt', true);
        return;
      }
      videoUrls = urls;
      loadedFileName = 'videos.txt';
      const saved = parseInt(getCookie(LAST_INDEX_COOKIE) || '', 10);
      if (!Number.isNaN(saved)) {
        currentIndex = Math.min(Math.max(saved, 0), videoUrls.length - 1);
      }
      renderStage();
    } catch (e) {
      console.error(e);
      setStatus('Failed to load videos.txt', true);
    }
  }

  // Wheel and touch navigation (no scrollbars)
  let wheelTimeout = 0;
  const throttleMs = 300;
  window.addEventListener('wheel', (e) => {
    e.preventDefault();
    const now = Date.now();
    if (now - wheelTimeout < throttleMs) return;
    wheelTimeout = now;
    const dir = e.deltaY > 0 ? 1 : -1;
    const next = Math.min(Math.max(currentIndex + dir, 0), videoUrls.length - 1);
    if (next !== currentIndex) setActive(next);
  }, { passive: false });

  let touchStartY = 0;
  window.addEventListener('touchstart', (e) => {
    if (e.touches && e.touches[0]) touchStartY = e.touches[0].clientY;
  }, { passive: true });
  window.addEventListener('touchend', (e) => {
    const endY = (e.changedTouches && e.changedTouches[0]) ? e.changedTouches[0].clientY : touchStartY;
    const dy = endY - touchStartY;
    if (Math.abs(dy) < 40) return;
    const dir = dy < 0 ? 1 : -1;
    const next = Math.min(Math.max(currentIndex + dir, 0), videoUrls.length - 1);
    if (next !== currentIndex) setActive(next);
  }, { passive: true });

  // Keyboard navigation (ArrowUp / ArrowDown)
  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const dir = e.key === 'ArrowDown' ? 1 : -1;
      const next = Math.min(Math.max(currentIndex + dir, 0), videoUrls.length - 1);
      if (next !== currentIndex) setActive(next);
    }
  });

  // Enable sound after first user gesture
  function tryEnableSound() {
    if (soundEnabled) return;
    soundEnabled = true;
    stageVideo.muted = false;
    stageVideo.removeAttribute('muted');
    stageVideo.volume = 1;
    stageVideo.play().catch(() => {});
  }

  window.addEventListener('click', tryEnableSound, { passive: true });
  window.addEventListener('touchstart', tryEnableSound, { passive: true });
  window.addEventListener('wheel', tryEnableSound, { passive: true });
  window.addEventListener('keydown', tryEnableSound, { passive: true });

  async function deleteCurrent() {
    if (videoUrls.length === 0) return;
    const idx = currentIndex;
    try {
      setStatus('Deleting…');
      const res = await fetch('/api/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ index: idx })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || 'Delete failed');
      videoUrls.splice(idx, 1);
      if (videoUrls.length === 0) {
        stageVideo.pause();
        stageVideo.removeAttribute('src');
        stageVideo.load();
        setStatus('No videos');
        setCookie(LAST_INDEX_COOKIE, 0, 365);
        return;
      }
      currentIndex = Math.min(idx, videoUrls.length - 1);
      renderStage();
    } catch (e) {
      console.error(e);
      setStatus('Failed to delete video', true);
    }
  }

  if (deleteBtn) {
    deleteBtn.addEventListener('click', () => deleteCurrent());
  }

  if (autoScrollCheckbox) {
    autoScrollCheckbox.addEventListener('change', () => {
      // Toggle loop property based on checkbox
      stageVideo.loop = !autoScrollCheckbox.checked;
      if (toggleAutoBtn) {
        toggleAutoBtn.classList.toggle('active', autoScrollCheckbox.checked);
        toggleAutoBtn.querySelector('.label').textContent = autoScrollCheckbox.checked ? 'Auto on' : 'Auto off';
      }
    });
  }

  if (toggleAutoBtn && autoScrollCheckbox) {
    toggleAutoBtn.addEventListener('click', () => {
      autoScrollCheckbox.checked = !autoScrollCheckbox.checked;
      stageVideo.loop = !autoScrollCheckbox.checked;
      toggleAutoBtn.classList.toggle('active', autoScrollCheckbox.checked);
      toggleAutoBtn.querySelector('.label').textContent = autoScrollCheckbox.checked ? 'Auto on' : 'Auto off';
    });
    // Initialize visual state
    toggleAutoBtn.classList.toggle('active', autoScrollCheckbox.checked);
    toggleAutoBtn.querySelector('.label').textContent = autoScrollCheckbox.checked ? 'Auto on' : 'Auto off';
  }

  if (volumeBtn && volumeGroup && volumeSlider) {
    volumeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      volumeGroup.classList.toggle('open');
      if (volumeGroup.classList.contains('open')) setTimeout(() => volumeSlider.focus(), 0);
    });
    // Close popover when clicking outside
    window.addEventListener('click', (e) => {
      if (!volumeGroup.contains(e.target)) {
        volumeGroup.classList.remove('open');
      }
    });
  }

  stageVideo.addEventListener('ended', () => {
    const auto = autoScrollCheckbox && autoScrollCheckbox.checked;
    if (!auto) return; // loop handles itself when auto is off
    const next = (currentIndex + 1) % Math.max(videoUrls.length, 1);
    if (next !== currentIndex) setActive(next);
  });

  function getSavedVolume() {
    const v = getCookie(LAST_VOLUME_COOKIE);
    const n = v == null ? NaN : parseFloat(v);
    if (Number.isNaN(n)) return null;
    return Math.max(0, Math.min(1, n));
  }

  if (volumeSlider) {
    const saved = getSavedVolume();
    if (saved != null) {
      volumeSlider.value = String(Math.round(saved * 100));
      stageVideo.volume = saved;
    }
    volumeSlider.addEventListener('input', () => {
      const v = Math.max(0, Math.min(100, parseInt(volumeSlider.value || '0', 10)));
      const vol = v / 100;
      stageVideo.volume = vol;
      setCookie(LAST_VOLUME_COOKIE, vol, 365);
      if (vol > 0) tryEnableSound();
    });
  }

  // Initialize
  loadDefaultFile();

  // Click to toggle pause/play with overlay (bind to wrapper so overlay clicks work)
  const videoWrap = stageVideo.parentElement;
  if (videoWrap) {
    videoWrap.addEventListener('click', () => {
      if (stageVideo.paused) {
        stageVideo.play().catch(() => {});
        videoWrap.classList.remove('paused');
      } else {
        stageVideo.pause();
        videoWrap.classList.add('paused');
      }
    });
  }

  // Loading state events
  stageVideo.addEventListener('waiting', () => {
    const wrap = stageVideo.parentElement;
    if (wrap) wrap.classList.add('loading');
  });
  stageVideo.addEventListener('loadeddata', () => {
    const wrap = stageVideo.parentElement;
    if (wrap) wrap.classList.remove('loading');
  });
  stageVideo.addEventListener('canplay', () => {
    const wrap = stageVideo.parentElement;
    if (wrap) wrap.classList.remove('loading');
  });
})();


