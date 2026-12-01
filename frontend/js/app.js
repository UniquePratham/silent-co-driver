/**
 * Main Frontend Application Controller
 * Connects 3D Scene, Audio Player, Waveform Visualizer, AI Endpoints, and Chart.js
 */

document.addEventListener('DOMContentLoaded', () => {
  // 1. Initialize 3D Scene
  let scene3D = null;
  if (window.F1Scene3D) {
    scene3D = new F1Scene3D('f1CanvasContainer');
  }

  // 2. DOM Elements
  const playBtn = document.getElementById('playBtn');
  const playIcon = document.getElementById('playIcon');
  const playText = document.getElementById('playText');
  const audioPlayer = document.getElementById('audioPlayer');
  const waveformCanvas = document.getElementById('waveformCanvas');
  const currentTimeEl = document.getElementById('currentTime');
  const totalTimeEl = document.getElementById('totalTime');
  const diarizationFeed = document.getElementById('diarizationFeed');
  const explanationList = document.getElementById('explanationList');
  const dropZone = document.getElementById('dropZone');
  const audioFileInput = document.getElementById('audioFileInput');
  const sourceButtons = document.querySelectorAll('.source-btn');
  const camButtons = document.querySelectorAll('.cam-btn');

  let currentClipId = 'ham_monaco_stress';
  let currentAnalysis = null;
  let lapChart = null;
  let waveformPoints = [];
  let isPlaying = false;
  let animFrameId = null;

  // 3. Camera Preset Buttons
  camButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      camButtons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const camMode = btn.getAttribute('data-cam');
      if (scene3D) scene3D.setCameraPreset(camMode);
    });
  });

  // 4. Source Buttons
  sourceButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      sourceButtons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const clipId = btn.getAttribute('data-clip');
      currentClipId = clipId;
      analyzeClip(clipId);
    });
  });

  // 5. Drag and Drop Audio Upload
  if (dropZone && audioFileInput) {
    dropZone.addEventListener('click', () => audioFileInput.click());

    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.style.borderColor = 'var(--f1-cyan)';
    });

    dropZone.addEventListener('dragleave', () => {
      dropZone.style.borderColor = 'rgba(0, 240, 255, 0.3)';
    });

    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.style.borderColor = 'rgba(0, 240, 255, 0.3)';
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        handleFileUpload(e.dataTransfer.files[0]);
      }
    });

    audioFileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files.length > 0) {
        handleFileUpload(e.target.files[0]);
      }
    });
  }

  function handleFileUpload(file) {
    const reader = new FileReader();
    reader.onload = (evt) => {
      const base64Audio = evt.target.result;
      sourceButtons.forEach((b) => b.classList.remove('active'));
      analyzeCustomAudio(base64Audio, file.name);
    };
    reader.readAsDataURL(file);
  }

  // 6. Audio Playback & Waveform Animation
  playBtn.addEventListener('click', () => {
    if (!audioPlayer.src) return;
    if (audioPlayer.paused) {
      audioPlayer.play().then(() => {
        isPlaying = true;
        playIcon.textContent = '❚❚';
        playText.textContent = 'PAUSE';
        startWaveformAnimation();
      }).catch(err => {
        console.warn('Audio autoplay prevented or error:', err);
      });
    } else {
      audioPlayer.pause();
      isPlaying = false;
      playIcon.textContent = '▶';
      playText.textContent = 'PLAY TRANSMISSION';
      cancelAnimationFrame(animFrameId);
    }
  });

  audioPlayer.addEventListener('timeupdate', () => {
    const cur = audioPlayer.currentTime;
    const dur = audioPlayer.duration && !isNaN(audioPlayer.duration) ? audioPlayer.duration : 6.0;
    currentTimeEl.textContent = `${cur.toFixed(1)}s`;
    totalTimeEl.textContent = `${dur.toFixed(1)}s`;
    drawWaveform(dur > 0 ? cur / dur : 0);
  });

  audioPlayer.addEventListener('ended', () => {
    isPlaying = false;
    playIcon.textContent = '▶';
    playText.textContent = 'PLAY TRANSMISSION';
    cancelAnimationFrame(animFrameId);
    drawWaveform(0);
  });

  function startWaveformAnimation() {
    function loop() {
      if (isPlaying) {
        const dur = audioPlayer.duration && !isNaN(audioPlayer.duration) ? audioPlayer.duration : 6.0;
        const progress = dur > 0 ? audioPlayer.currentTime / dur : 0;
        drawWaveform(progress);
        animFrameId = requestAnimationFrame(loop);
      }
    }
    loop();
  }

  function drawWaveform(progress = 0) {
    if (!waveformCanvas) return;
    const ctx = waveformCanvas.getContext('2d');
    const width = (waveformCanvas.width = waveformCanvas.offsetWidth);
    const height = (waveformCanvas.height = waveformCanvas.offsetHeight);

    ctx.clearRect(0, 0, width, height);

    const bars = waveformPoints.length > 0 ? waveformPoints : Array(64).fill(0.25);
    const barWidth = width / bars.length;

    bars.forEach((val, i) => {
      const barHeight = Math.max(4, val * height * 0.9);
      const x = i * barWidth;
      const y = (height - barHeight) / 2;
      const barProgress = i / bars.length;

      if (barProgress <= progress) {
        // Active played portion
        ctx.fillStyle = currentAnalysis?.stress_analysis?.mood === 'Stressed' ? '#FF2A24' : '#00F0FF';
        ctx.shadowColor = ctx.fillStyle;
        ctx.shadowBlur = 8;
      } else {
        // Unplayed portion
        ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
        ctx.shadowBlur = 0;
      }

      ctx.fillRect(x + 1, y, barWidth - 2, barHeight);
    });
  }

  // 7. Static demo data, used when the Python AI backend is not running.
  let staticClips = null;

  async function loadStaticClips() {
    if (staticClips) return staticClips;
    const res = await fetch('data/clips.json');
    staticClips = await res.json();
    return staticClips;
  }

  // 8. Reset UI for Active Transmission Change
  function resetUIForLoading(clipId) {
    // 1. Immediately stop prior playback
    audioPlayer.pause();
    audioPlayer.currentTime = 0;
    isPlaying = false;
    playIcon.textContent = '▶';
    playText.textContent = 'PLAY TRANSMISSION';
    currentTimeEl.textContent = '0.0s';
    totalTimeEl.textContent = '6.0s';
    cancelAnimationFrame(animFrameId);

    // 2. Clear Diarization feed with loading skeleton
    diarizationFeed.innerHTML = `
      <div class="diarization-turn" style="opacity: 0.8; border-left-color: var(--f1-cyan); background: rgba(0, 240, 255, 0.05); padding: 14px;">
        <div class="turn-header">
          <div class="turn-speaker-label">
            <span>📡</span>
            <span style="letter-spacing: 1px;">RECEIVING TEAM RADIO STREAM...</span>
          </div>
          <div class="turn-time" style="color: var(--f1-cyan);">LIVE INGEST</div>
        </div>
        <div class="turn-text" style="font-style: italic; color: #8E9BAE; margin-top: 6px;">
          Separating driver cockpit harmonics, F0 pitch prosody & pit wall engineer voice...
        </div>
      </div>
    `;

    // 3. Reset stress values
    document.getElementById('stressScoreVal').textContent = '--.-';
    document.getElementById('moodText').textContent = 'ANALYZING...';
    document.getElementById('confidenceVal').textContent = '--%';
    document.getElementById('pacePenaltyVal').textContent = 'CALCULATING...';
    document.getElementById('f0MeanVal').textContent = '--- Hz';
    document.getElementById('jitterVal').textContent = '0.---';

    explanationList.innerHTML = `
      <div class="explanation-item">Ingesting 16kHz normalized audio waveform stream...</div>
      <div class="explanation-item">Extracting vocal prosody, tremor jitter & engine noise ratio...</div>
    `;
  }

  // 9. API Communication
  async function analyzeClip(clipId) {
    resetUIForLoading(clipId);

    // Preload audio immediately
    audioPlayer.src = `/api/audio/${clipId}`;
    audioPlayer.load();

    try {
      const response = await fetch('/api/analyze-audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clip_id: clipId }),
      });
      // A static deployment answers this route with the SPA fallback HTML, so
      // `response.json()` throws before the status can be checked. Read the
      // body as text and parse it, so a non-JSON answer falls through to the
      // demo payloads instead of surfacing as a parse error.
      const raw = await response.text();
      if (!response.ok) throw new Error(`backend unavailable (${response.status})`);
      const data = JSON.parse(raw);
      renderDashboard(data);
    } catch (err) {
      console.warn('Backend unavailable, using demo payloads:', err.message);
      // No backend: fall back to the pre-computed demo payloads.
      try {
        const clips = await loadStaticClips();
        const data = clips[clipId];
        if (data) renderDashboard(data);
        else console.error('No demo data for clip:', clipId);
      } catch (e) {
        console.error('Failed to load demo data:', e);
      }
    }
  }

  async function analyzeCustomAudio(base64Audio, filename) {
    resetUIForLoading('custom');

    try {
      const response = await fetch('/api/analyze-audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audio_base64: base64Audio, filename: filename }),
      });
      const raw = await response.text();
      if (!response.ok) throw new Error(`backend unavailable (${response.status})`);
      renderDashboard(JSON.parse(raw));
    } catch (err) {
      console.warn('Custom audio analysis needs the Python backend:', err.message);
    }
  }

  // 9. Render Dashboard Data
  function renderDashboard(data) {
    currentAnalysis = data;
    const meta = data.metadata || {};
    const stress = data.stress_analysis || {};
    const telem = data.telemetry || {};
    const snap = telem.snapshot || {};

    // 1. Top Bar & Viewport Header
    document.getElementById('driverNameBadge').textContent = (meta.driver_name || 'LEWIS HAMILTON').toUpperCase();
    document.getElementById('racingNumBadge').textContent = meta.racing_number || '44';
    document.getElementById('gpSessionBadge').textContent = `${(meta.grand_prix || 'MONACO GP').toUpperCase()} • LAP ${meta.lap || 48}/60`;

    // 2. HUD Telemetry
    document.getElementById('speedVal').textContent = snap.speed_kmh || 284;
    document.getElementById('gearVal').textContent = `G ${snap.gear || 7}`;
    if (snap.tire_temps_celsius) {
      document.getElementById('tempFL').textContent = `${snap.tire_temps_celsius.front_left}°C`;
      document.getElementById('tempFR').textContent = `${snap.tire_temps_celsius.front_right}°C`;
      document.getElementById('tempRL').textContent = `${snap.tire_temps_celsius.rear_left}°C`;
      document.getElementById('tempRR').textContent = `${snap.tire_temps_celsius.rear_right}°C`;
    }

    // 3. Stress Radar & Mood Banner
    const mood = stress.mood || 'Calm';
    const moodBadge = document.getElementById('moodBadge');
    const moodText = document.getElementById('moodText');
    const moodIcon = document.getElementById('moodIcon');
    const heroCard = document.getElementById('stressHeroCard');
    const scoreVal = document.getElementById('stressScoreVal');

    moodText.textContent = mood.toUpperCase();
    scoreVal.textContent = (stress.stress_level || 20.0).toFixed(1);
    document.getElementById('confidenceVal').textContent = `${Math.round((stress.confidence || 0.85) * 100)}%`;
    document.getElementById('pacePenaltyVal').textContent = telem.correlation_summary?.lap_delta_penalty || '+0.15s';
    document.getElementById('f0MeanVal').textContent = `${stress.metrics?.f0_mean_hz || 150} Hz`;
    document.getElementById('jitterVal').textContent = stress.metrics?.vocal_jitter || 0.02;

    moodBadge.className = `mood-badge-large ${mood.toLowerCase()}`;
    heroCard.className = `stress-hero-card glass-panel ${mood.toLowerCase()}`;

    if (mood === 'Stressed') {
      moodIcon.textContent = '🔥';
      scoreVal.style.color = 'var(--f1-neon-red)';
    } else if (mood === 'Tired') {
      moodIcon.textContent = '💤';
      scoreVal.style.color = 'var(--f1-amber)';
    } else {
      moodIcon.textContent = '🟢';
      scoreVal.style.color = 'var(--f1-cyan)';
    }

    // 4. AI Diagnostics
    explanationList.innerHTML = '';
    const explanations = stress.explanations || [];
    explanations.forEach((exp) => {
      const div = document.createElement('div');
      div.className = 'explanation-item';
      div.textContent = exp;
      explanationList.appendChild(div);
    });

    // 5. Speaker Diarization Conversation Feed
    diarizationFeed.innerHTML = '';
    // The live API returns `diarized_turns`; the pre-computed demo payloads
    // store the same list as `diarization`. Accept either so the static demo
    // renders the conversation instead of an empty panel.
    const turns = data.diarized_turns || data.diarization || [];
    turns.forEach((turn) => {
      const turnDiv = document.createElement('div');
      const isDriver = turn.role === 'driver';
      turnDiv.className = `diarization-turn ${isDriver ? 'driver' : 'engineer'} ${isDriver && mood === 'Stressed' ? 'stressed' : ''}`;

      const icon = isDriver ? '🏎️' : '🎧';
      const title = isDriver ? 'DRIVER (COCKPIT)' : 'PIT WALL ENGINEER';
      const timeStr = `${turn.start.toFixed(1)}s - ${turn.end.toFixed(1)}s`;

      turnDiv.innerHTML = `
        <div class="turn-header">
          <div class="turn-speaker-label">
            <span>${icon}</span>
            <span>${title}</span>
            <span style="font-size: 0.7rem; color: var(--text-dim); margin-left: 6px;">[Conf: ${Math.round(turn.confidence * 100)}%]</span>
          </div>
          <div class="turn-time">${timeStr}</div>
        </div>
        <div class="turn-text">"${turn.text}"</div>
      `;
      diarizationFeed.appendChild(turnDiv);
    });

    // 6. Audio Waveform & Player Source
    waveformPoints = data.waveform || [];
    drawWaveform(0);
    if (data.audio_url) {
      audioPlayer.src = data.audio_url;
      audioPlayer.load();
    }

    // 7. Update 3D Scene Visuals
    if (scene3D) {
      scene3D.updateStressState(mood, stress.stress_level, telem);
    }

    // 8. Update Lap Telemetry Chart
    renderLapChart(telem.lap_history || [], telem.radio_lap || 48);
  }

  // 10. Chart.js Lap Telemetry Curve
  function renderLapChart(lapHistory, radioLap) {
    const canvas = document.getElementById('lapTelemetryChart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const labels = lapHistory.map((l) => `L${l.lap}`);
    const lapTimes = lapHistory.map((l) => l.lap_time);
    const stressIndices = lapHistory.map((l) => l.stress_index);

    if (lapChart) {
      lapChart.destroy();
    }

    lapChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: labels,
        datasets: [
          {
            label: 'Lap Pace (s)',
            data: lapTimes,
            borderColor: '#00F0FF',
            backgroundColor: 'rgba(0, 240, 255, 0.08)',
            borderWidth: 2.5,
            tension: 0.35,
            fill: true,
            yAxisID: 'y',
            pointRadius: (ctx) => (labels[ctx.dataIndex] === `L${radioLap}` ? 6 : 2),
            pointBackgroundColor: (ctx) => (labels[ctx.dataIndex] === `L${radioLap}` ? '#FF1801' : '#00F0FF'),
          },
          {
            label: 'Driver Stress Index (FSI)',
            data: stressIndices,
            borderColor: '#FF2A24',
            backgroundColor: 'rgba(255, 42, 36, 0.05)',
            borderWidth: 2,
            borderDash: [4, 4],
            tension: 0.3,
            fill: false,
            yAxisID: 'y1',
            pointRadius: 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            labels: { color: '#8E9BAE', font: { family: 'Rajdhani', size: 12 } },
          },
        },
        scales: {
          x: {
            grid: { color: 'rgba(255, 255, 255, 0.04)' },
            ticks: { color: '#8E9BAE', font: { family: 'Rajdhani', size: 10 } },
          },
          y: {
            type: 'linear',
            position: 'left',
            grid: { color: 'rgba(255, 255, 255, 0.04)' },
            ticks: { color: '#00F0FF', font: { family: 'Orbitron', size: 10 } },
            title: { display: true, text: 'Lap Pace (s)', color: '#00F0FF' },
          },
          y1: {
            type: 'linear',
            position: 'right',
            grid: { drawOnChartArea: false },
            ticks: { color: '#FF2A24', font: { family: 'Orbitron', size: 10 } },
            min: 0,
            max: 100,
            title: { display: true, text: 'Stress Score', color: '#FF2A24' },
          },
        },
      },
    });
  }

  // 11. Dynamic Hardware GPU Detection
  async function initHardwareStatus() {
    try {
      const res = await fetch('/api/health');
      const data = await res.json();
      const gpuDisplay = document.getElementById('gpuNameDisplay');
      if (gpuDisplay) {
        if (data.device === 'cuda') {
          gpuDisplay.textContent = `CUDA ACCELERATED • ${data.device_name || 'RTX GPU'}`;
        } else {
          gpuDisplay.textContent = `CLOUD COMPUTE • CPU ACCELERATED`;
        }
      }
    } catch (e) {
      console.warn('Could not fetch hardware health status:', e);
    }
  }

  // 12. Initial Load
  initHardwareStatus();
  analyzeClip(currentClipId);

  // Live Clock ticker
  setInterval(() => {
    const now = new Date();
    const clockEl = document.getElementById('liveClock');
    if (clockEl) {
      clockEl.textContent = `${now.toTimeString().split(' ')[0]} UTC`;
    }
  }, 1000);
});
