(() => {
  const app = document.getElementById('app');
  const nextBtn = document.getElementById('nextBtn');
  const statusLine = document.getElementById('statusLine');
  const stage = document.getElementById('stage');
  const frame = document.getElementById('siteFrame');
  const tapCatcher = document.getElementById('tapCatcher');
  const loading = document.getElementById('loading');
  const errorBox = document.getElementById('error');
  const errorText = document.getElementById('errorText');
  const retryBtn = document.getElementById('retryBtn');
  const minimizeTab = document.getElementById('minimizeTab');

  const LOAD_TIMEOUT_MS = 12000;
  let currentUrl = '';
  let exploring = false;
  let loadTimer = 0;
  let requestId = 0;
  let busy = false;

  function hostLabel(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch {
      return url;
    }
  }

  function setBusy(value) {
    busy = value;
    nextBtn.disabled = value;
  }

  function showLoading(message) {
    loading.hidden = false;
    errorBox.hidden = true;
    statusLine.textContent = message || 'Finding a site…';
  }

  function hideLoading() {
    loading.hidden = true;
  }

  function showError(message) {
    hideLoading();
    errorBox.hidden = false;
    errorText.textContent = message;
    statusLine.textContent = 'Could not load that site';
    setBusy(false);
  }

  function clearLoadTimer() {
    if (loadTimer) {
      window.clearTimeout(loadTimer);
      loadTimer = 0;
    }
  }

  function zoomOut() {
    if (!exploring) return;
    exploring = false;
    app.classList.add('zooming');
    app.classList.remove('exploring');
    minimizeTab.hidden = true;
    window.setTimeout(() => app.classList.remove('zooming'), 380);
  }

  function zoomIn() {
    if (exploring || !currentUrl || busy) return;
    exploring = true;
    app.classList.add('exploring');
    minimizeTab.hidden = false;
  }

  function armLoadTimeout(id) {
    clearLoadTimer();
    loadTimer = window.setTimeout(() => {
      if (id !== requestId) return;
      showError('This site is taking too long.');
    }, LOAD_TIMEOUT_MS);
  }

  function loadIntoFrame(url, id) {
    currentUrl = url;
    armLoadTimeout(id);
    frame.src = url;
  }

  async function fetchRandomSite() {
    const response = await fetch('/api/random', {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok || !data.url) {
      const error = new Error(data.error || 'unavailable');
      error.retry = true;
      throw error;
    }
    if (!String(data.url).startsWith('https://')) {
      throw new Error('insecure-url');
    }
    return data;
  }

  async function showNextSite() {
    if (busy) return;
    zoomOut();
    const id = ++requestId;
    setBusy(true);
    showLoading('Finding a site…');
    clearLoadTimer();

    try {
      const site = await fetchRandomSite();
      if (id !== requestId) return;
      statusLine.textContent = hostLabel(site.url);
      loadIntoFrame(site.url, id);
    } catch (error) {
      if (id !== requestId) return;
      showError('No site is ready yet. Try again.');
    }
  }

  frame.addEventListener('load', () => {
    if (!currentUrl) return;
    clearLoadTimer();
    hideLoading();
    errorBox.hidden = true;
    setBusy(false);
    if (currentUrl) statusLine.textContent = hostLabel(currentUrl);
  });

  nextBtn.addEventListener('click', () => {
    showNextSite();
  });

  retryBtn.addEventListener('click', () => {
    showNextSite();
  });

  tapCatcher.addEventListener('click', (event) => {
    event.preventDefault();
    zoomIn();
  });

  minimizeTab.addEventListener('click', () => {
    zoomOut();
  });

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') zoomOut();
  });

  showNextSite();
})();
