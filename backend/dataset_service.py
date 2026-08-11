from __future__ import annotations

import json
import logging
import math
import wave
import struct
from pathlib import Path
from typing import Dict, List, Any, Optional
import httpx

from backend.config import (
    AUDIO_DIR,
    DATA_DIR,
    OPENF1_RADIO_ENDPOINT,
    OPENF1_LAPS_ENDPOINT,
    OPENF1_SESSIONS_ENDPOINT,
    HF_DATASETS,
    CURATED_RADIO_CATALOG,
)

logger = logging.getLogger("DatasetService")
logging.basicConfig(level=logging.INFO)


class DatasetService:
    """Multi-source audio & telemetry dataset engine supporting OpenF1, Hugging Face, and local caches."""

    def __init__(self):
        self.audio_dir = AUDIO_DIR
        self.data_dir = DATA_DIR
        self._ensure_sample_audio_files()

    def _ensure_sample_audio_files(self) -> None:
        """Generates distinct, high-fidelity cockpit & radio WAV files for each Grand Prix preset."""
        for item in CURATED_RADIO_CATALOG:
            wav_path = self.audio_dir / f"{item['id']}.wav"
            # Always ensure unique file exists
            if not wav_path.exists() or wav_path.stat().st_size < 1000:
                self._generate_synthetic_f1_radio(wav_path, item["id"], item["expected_mood"])

    def _generate_synthetic_f1_radio(self, file_path: Path, clip_id: str, mood: str) -> None:
        """Synthesizes a distinct, realistic 16kHz F1 team radio audio wave with unique driver voice & engine acoustics."""
        sample_rate = 16000
        duration_s = 6.0
        num_samples = int(sample_rate * duration_s)

        # Profile customized per driver and racing situation
        if clip_id == "ham_monaco_stress":
            base_f0 = 295.0
            jitter_speed = 7.5
            rpm_base = 180.0
            rpm_sweep = 40.0
            ambient_level = 0.14
        elif clip_id == "lec_silverstone_tire":
            base_f0 = 230.0
            jitter_speed = 5.0
            rpm_base = 150.0
            rpm_sweep = 25.0
            ambient_level = 0.22 # wet track hiss
        elif clip_id == "ver_bahrain_lead":
            base_f0 = 142.0
            jitter_speed = 2.0
            rpm_base = 110.0
            rpm_sweep = 10.0
            ambient_level = 0.06 # clean cruise
        elif clip_id == "nor_hungary_tired":
            base_f0 = 128.0
            jitter_speed = 1.8
            rpm_base = 135.0
            rpm_sweep = 15.0
            ambient_level = 0.12 # thermal cockpit drone
        elif clip_id == "alo_monza_engine":
            base_f0 = 265.0
            jitter_speed = 6.2
            rpm_base = 210.0
            rpm_sweep = 55.0
            ambient_level = 0.18 # high speed Monza slipstream
        else:
            base_f0 = 160.0 if mood == "Calm" else (280.0 if mood == "Stressed" else 110.0)
            jitter_speed = 3.5
            rpm_base = 140.0
            rpm_sweep = 20.0
            ambient_level = 0.10

        frames = bytearray()
        for i in range(num_samples):
            t = i / sample_rate

            # 1. Dynamic V6 Turbo Hybrid RPM Drone
            current_rpm = rpm_base + rpm_sweep * math.sin(2 * math.pi * 0.4 * t)
            engine_noise = 0.16 * math.sin(2 * math.pi * current_rpm * t) + 0.09 * math.sin(2 * math.pi * (current_rpm * 2) * t)

            # 2. Add situation-specific ambient (rain hiss, telemetry alarm, crackle)
            if clip_id == "alo_monza_engine" and 0.5 < (t % 1.5) < 0.7:
                # Electrical battery alarm pulsar beeps
                alarm = 0.18 * math.sin(2 * math.pi * 1400 * t)
            elif clip_id == "lec_silverstone_tire":
                # Rain spray white noise proxy
                alarm = 0.08 * (math.sin(2 * math.pi * 1900 * t) * math.sin(2 * math.pi * 4700 * t))
            else:
                alarm = 0.0

            # 3. Conversational Turns (Driver: 0s-3.7s, Gap: 3.7s-4.2s, Engineer: 4.2s-6.0s)
            if t < 3.7:
                # Driver turn: vocal tremor + modulated formants
                vocal_tremor = math.sin(2 * math.pi * jitter_speed * t)
                voice_freq = base_f0 * (1.0 + 0.18 * vocal_tremor)
                # Formants F1 and F2
                formant1 = math.sin(2 * math.pi * voice_freq * t)
                formant2 = 0.35 * math.sin(2 * math.pi * (voice_freq * 2.2) * t)
                cadence = (0.75 + 0.25 * math.sin(2 * math.pi * 9 * t)) # speech syllable cadence
                voice = (formant1 + formant2) * 0.48 * cadence
                cockpit_ambient = ambient_level * (math.sin(2 * math.pi * 850 * t) * math.sin(2 * math.pi * 3100 * t))
                sample_val = engine_noise + voice + cockpit_ambient + alarm
            elif t < 4.2:
                # PTT (Push-To-Talk) mic click release
                sample_val = 0.03 * math.sin(2 * math.pi * 1200 * t) * math.exp(-(t - 3.7) * 8)
            else:
                # Pit Wall Engineer turn: clean radio tone with low engine bleed
                eng_freq = 135.0
                eng_voice = 0.42 * math.sin(2 * math.pi * eng_freq * t) * (0.8 + 0.2 * math.sin(2 * math.pi * 8 * t))
                sample_val = 0.02 * engine_noise + eng_voice

            # 4. Clamp & convert to 16-bit PCM
            sample_val = max(-0.95, min(0.95, sample_val))
            pcm_val = int(sample_val * 32767)
            frames.extend(struct.pack("<h", pcm_val))

        with wave.open(str(file_path), "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(sample_rate)
            wf.writeframes(frames)

    def list_sources(self) -> Dict[str, Any]:
        """Returns the list of available multi-source providers and datasets."""
        return {
            "huggingface_datasets": HF_DATASETS,
            "openf1_live_sessions": [
                {"meeting_name": "Bahrain Grand Prix", "session_key": "9472", "year": 2024},
                {"meeting_name": "Monaco Grand Prix", "session_key": "9515", "year": 2024},
                {"meeting_name": "British Grand Prix (Silverstone)", "session_key": "9550", "year": 2024},
                {"meeting_name": "Italian Grand Prix (Monza)", "session_key": "9590", "year": 2024},
            ],
            "curated_catalog": CURATED_RADIO_CATALOG,
        }

    async def fetch_openf1_radios(self, session_key: str = "9472", driver_number: Optional[str] = None) -> List[Dict[str, Any]]:
        """Queries the live OpenF1 API for team radio audio URLs and metadata."""
        params: Dict[str, Any] = {"session_key": session_key}
        if driver_number:
            params["driver_number"] = driver_number

        cache_file = self.data_dir / f"openf1_radio_{session_key}_{driver_number or 'all'}.json"
        if cache_file.exists():
            try:
                with open(cache_file, "r", encoding="utf-8") as f:
                    return json.load(f)
            except Exception as e:
                logger.warning(f"Failed to read cache {cache_file}: {e}")

        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                response = await client.get(OPENF1_RADIO_ENDPOINT, params=params)
                if response.status_code == 200:
                    data = response.json()
                    # Cache successful result
                    with open(cache_file, "w", encoding="utf-8") as f:
                        json.dump(data, f, indent=2)
                    return data
        except Exception as e:
            logger.warning(f"OpenF1 API request failed or timed out: {e}. Falling back to curated catalog.")

        # Fallback to curated catalog if OpenF1 network is unavailable
        return [
            {
                "session_key": session_key,
                "driver_number": item["racing_number"],
                "date": f"{item['year']}-05-26T15:42:10.000Z",
                "recording_url": item["audio_url"],
                "curated_id": item["id"],
                "driver_name": item["driver_name"],
                "grand_prix": item["grand_prix"],
            }
            for item in CURATED_RADIO_CATALOG
        ]

    async def fetch_openf1_laps(self, session_key: str = "9472", driver_number: str = "44") -> List[Dict[str, Any]]:
        """Queries live OpenF1 API for lap times and sector performance."""
        cache_file = self.data_dir / f"openf1_laps_{session_key}_{driver_number}.json"
        if cache_file.exists():
            try:
                with open(cache_file, "r", encoding="utf-8") as f:
                    return json.load(f)
            except Exception as e:
                logger.warning(f"Failed to read cache {cache_file}: {e}")

        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                response = await client.get(OPENF1_LAPS_ENDPOINT, params={"session_key": session_key, "driver_number": driver_number})
                if response.status_code == 200:
                    data = response.json()
                    with open(cache_file, "w", encoding="utf-8") as f:
                        json.dump(data, f, indent=2)
                    return data
        except Exception as e:
            logger.warning(f"OpenF1 laps API request failed: {e}. Generating realistic telemetry curve.")

        # Generate synthetic realistic lap times with telemetry
        laps = []
        base_lap = 78.5
        for lap_num in range(1, 60):
            noise = (lap_num % 7) * 0.12 - 0.2
            lap_duration = base_lap + (lap_num * 0.04) + noise
            # Spike around lap 48
            if 46 <= lap_num <= 50:
                lap_duration += 1.45
            laps.append({
                "lap_number": lap_num,
                "lap_duration": round(lap_duration, 3),
                "duration_sector_1": round(lap_duration * 0.32, 3),
                "duration_sector_2": round(lap_duration * 0.38, 3),
                "duration_sector_3": round(lap_duration * 0.30, 3),
                "is_pit_out_lap": lap_num in (18, 42),
            })
        return laps

    def get_curated_sample(self, sample_id: str) -> Optional[Dict[str, Any]]:
        """Fetches a specific curated sample with ground truth metadata."""
        for item in CURATED_RADIO_CATALOG:
            if item["id"] == sample_id:
                wav_path = self.audio_dir / f"{item['id']}.wav"
                return {**item, "local_audio_path": str(wav_path)}
        return None
