#!/usr/bin/env python3
"""Generate Thai temple audio assets for 'Is this cap?' (Stage 1)."""

import asyncio
import math
import struct
import subprocess
import tempfile
import wave
from pathlib import Path

import edge_tts

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "assets" / "audio"

VOICE = "th-TH-NiwatNeural"
VOICE_RATE = "-18%"
VOICE_PITCH = "-10Hz"
PITCH_FACTOR = 2 ** (-1.5 / 12)  # -1.5 semitones

MONK_LINES = {
    "monk_ask.mp3": "มนุสฺโสสิ... เธอเป็นมนุษย์ใช่ไหม... จงพนมมือ แล้วสวดมนต์ เพื่อยืนยันตัวตน",
    "monk_hands_down.mp3": "อ้าว... มือตกแล้วนะโยม... พนมมือให้เรียบร้อยก่อน หรือว่าเจ้าคือพญานาคปลอมตัวมา",
    "monk_too_quiet.mp3": "พนมมือสวยแล้วโยม... แต่สวดในใจ อาตมาไม่ได้ยิน... กรุณาเปล่งเสียงออกมาด้วย",
    "monk_pass.mp3": "สาธุ... ยืนยันแล้วว่าเจ้าคือมนุษย์ตัวจริง ไม่ใช่พญานาค หรือบอท",
}


def run_ffmpeg(args: list[str]) -> None:
    cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", *args]
    subprocess.run(cmd, check=True)


async def generate_monk_voice(filename: str, text: str, tmp_dir: Path) -> None:
    raw_mp3 = tmp_dir / f"raw_{filename}"
    out_mp3 = OUT_DIR / filename

    communicate = edge_tts.Communicate(
        text,
        voice=VOICE,
        rate=VOICE_RATE,
        pitch=VOICE_PITCH,
    )
    await communicate.save(str(raw_mp3))

    sr = 48000
    shifted_sr = sr * PITCH_FACTOR
    tempo_restore = 1.0 / PITCH_FACTOR

    af_chain = ",".join(
        [
            f"aresample={sr}",
            f"asetrate={shifted_sr:.4f}",
            f"aresample={sr}",
            f"atempo={tempo_restore:.6f}",
            "highpass=f=70",
            "equalizer=f=180:t=q:w=1.2:g=3.5",
            "equalizer=f=320:t=q:w=1.2:g=2.0",
            "equalizer=f=4500:t=q:w=1.0:g=-2.5",
            "apad=pad_dur=0.45",
            "aecho=0.8:0.82:55|110|175:0.28|0.18|0.10",
            "afade=t=in:st=0:d=0.02",
            "loudnorm=I=-16:TP=-1.5:LRA=9",
        ]
    )

    run_ffmpeg(
        [
            "-i",
            str(raw_mp3),
            "-af",
            af_chain,
            "-ac",
            "1",
            "-ar",
            "44100",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "192k",
            str(out_mp3),
        ]
    )


def generate_temple_bell(tmp_dir: Path) -> None:
    raw_wav = tmp_dir / "raw_temple_bell.wav"
    out_mp3 = OUT_DIR / "temple_bell.mp3"

    sr = 48000
    duration = 4.6
    n_samples = int(sr * duration)
    f0 = 220.0

    # (frequency_hz, amplitude, decay_tau_s)
    partials = [
        (f0 * 0.500, 0.42, 2.50),
        (f0 * 0.503, 0.14, 2.35),  # subtle bronze beating
        (f0 * 1.000, 0.55, 2.00),
        (f0 * 1.003, 0.18, 1.85),
        (f0 * 1.189, 0.28, 1.55),  # minor-third tierce
        (f0 * 1.498, 0.22, 1.30),  # quint
        (f0 * 2.000, 0.30, 1.05),  # nominal octave
        (f0 * 2.756, 0.16, 0.48),  # upper bronze shimmer
        (f0 * 3.580, 0.10, 0.26),
        (f0 * 4.210, 0.06, 0.14),
    ]

    two_pi = 2.0 * math.pi
    samples = array_samples = []
    for i in range(n_samples):
        t = i / sr
        attack = 1.0 - math.exp(-t / 0.006)
        tail_fade = 1.0 if t < 3.9 else max(0.0, (duration - t) / (duration - 3.9))

        val = 0.0
        for freq, amp, tau in partials:
            val += amp * math.exp(-t / tau) * math.sin(two_pi * freq * t)

        # Soft wooden mallet strike transient
        if t < 0.04:
            val += 0.22 * math.exp(-t / 0.005) * math.sin(two_pi * 145.0 * t)

        val *= attack * tail_fade * 0.45
        clamped = max(-0.98, min(0.98, val))
        array_samples.append(int(clamped * 32767))

    with wave.open(str(raw_wav), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(struct.pack(f"<{len(samples)}h", *samples))

    af_chain = ",".join(
        [
            "aecho=0.8:0.88:70|145|240:0.35|0.22|0.12",
            "afade=t=in:st=0:d=0.008",
            "afade=t=out:st=4.0:d=0.6",
            "loudnorm=I=-16:TP=-1.5:LRA=11",
        ]
    )

    run_ffmpeg(
        [
            "-i",
            str(raw_wav),
            "-af",
            af_chain,
            "-ac",
            "1",
            "-ar",
            "44100",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "192k",
            str(out_mp3),
        ]
    )


async def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="is_this_cap_audio_") as tmp:
        tmp_dir = Path(tmp)
        print("Generating temple_bell.mp3...")
        generate_temple_bell(tmp_dir)
        for filename, text in MONK_LINES.items():
            print(f"Generating {filename}...")
            await generate_monk_voice(filename, text, tmp_dir)
    print(f"Done. Generated 5 audio files in {OUT_DIR}")


if __name__ == "__main__":
    asyncio.run(main())
