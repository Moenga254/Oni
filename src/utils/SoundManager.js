export default class SoundManager {
  static backgroundSound = null;
  static backgroundKey = null;
  static backgroundVolume = 0.45;
  static backgroundFadeInterval = null;
  static backgroundFadeId = 0;
  static muted = false;
  static sfxGain = null;

  static init(scene) {
    // Create all sounds procedurally using Web Audio
    const ctx = scene.sound.context;

    SoundManager.scene = scene;
    SoundManager.ctx = ctx;
    if (!SoundManager.sfxGain || SoundManager.sfxGain.context !== ctx) {
      if (SoundManager.sfxGain) SoundManager.sfxGain.disconnect();
      SoundManager.sfxGain = ctx.createGain();
      SoundManager.sfxGain.connect(ctx.destination);
    }
    SoundManager.sfxGain.gain.setValueAtTime(
      SoundManager.muted ? 0 : 1,
      ctx.currentTime,
    );
    scene.sound.setMute(SoundManager.muted);
  }

  static toggleMute(scene) {
    SoundManager.muted = !SoundManager.muted;
    scene.sound.setMute(SoundManager.muted);
    if (SoundManager.sfxGain) {
      SoundManager.sfxGain.gain.setTargetAtTime(
        SoundManager.muted ? 0 : 1,
        SoundManager.ctx.currentTime,
        0.015,
      );
    }
    return SoundManager.muted;
  }

  static startBackground(scene, key) {
    const current = SoundManager.backgroundSound;
    if (
      current &&
      SoundManager.backgroundKey === key &&
      (current.isPlaying || current.isPaused)
    ) {
      SoundManager.cancelBackgroundFade();
      if (current.isPaused) current.resume();
      SoundManager.fadeBackgroundVolume(
        current,
        SoundManager.backgroundVolume,
      );
      return;
    }

    const startTrack = () => {
      const sound = scene.sound.add(key, { loop: true, volume: 0 });
      SoundManager.backgroundSound = sound;
      SoundManager.backgroundKey = key;
      sound.play();
      SoundManager.fadeBackgroundVolume(
        sound,
        SoundManager.backgroundVolume,
      );
    };

    if (!current) {
      startTrack();
      return;
    }

    SoundManager.fadeBackgroundVolume(current, 0, 250, () => {
      if (SoundManager.backgroundSound !== current) return;
      SoundManager.destroyBackgroundSound(current);
      startTrack();
    });
  }

  static pauseBackground() {
    const sound = SoundManager.backgroundSound;
    if (!sound) return;

    SoundManager.fadeBackgroundVolume(sound, 0, 200, () => {
      if (SoundManager.backgroundSound === sound) sound.pause();
    });
  }

  static stopBackground() {
    const sound = SoundManager.backgroundSound;
    if (!sound) return;

    SoundManager.fadeBackgroundVolume(sound, 0, 250, () => {
      SoundManager.destroyBackgroundSound(sound);
    });
  }

  static fadeBackgroundVolume(sound, targetVolume, duration = 250, onComplete) {
    SoundManager.cancelBackgroundFade();
    const fadeId = SoundManager.backgroundFadeId;
    const startVolume = sound.volume;
    const startTime = Date.now();

    const fadeInterval = setInterval(() => {
      if (
        fadeId !== SoundManager.backgroundFadeId ||
        SoundManager.backgroundSound !== sound
      ) {
        clearInterval(fadeInterval);
        if (SoundManager.backgroundFadeInterval === fadeInterval) {
          SoundManager.backgroundFadeInterval = null;
        }
        return;
      }

      const progress = Math.min(1, (Date.now() - startTime) / duration);
      sound.setVolume(startVolume + (targetVolume - startVolume) * progress);

      if (progress === 1) {
        clearInterval(fadeInterval);
        SoundManager.backgroundFadeInterval = null;
        if (onComplete) onComplete();
      }
    }, 16);
    SoundManager.backgroundFadeInterval = fadeInterval;
  }

  static cancelBackgroundFade() {
    if (SoundManager.backgroundFadeInterval !== null) {
      clearInterval(SoundManager.backgroundFadeInterval);
      SoundManager.backgroundFadeInterval = null;
    }
    SoundManager.backgroundFadeId++;
  }

  static destroyBackgroundSound(sound) {
    if (SoundManager.backgroundSound !== sound) return;
    sound.stop();
    sound.destroy();
    SoundManager.backgroundSound = null;
    SoundManager.backgroundKey = null;
  }

  // 🎵 Play a procedural sound
  static play(type) {
    const ctx = SoundManager.ctx;
    if (!ctx) return;

    // Resume context if suspended (browser autoplay policy)
    if (ctx.state === "suspended") ctx.resume();

    switch (type) {
      case "jump": {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(SoundManager.sfxGain);
        osc.type = "sine";
        osc.frequency.setValueAtTime(300, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(600, ctx.currentTime + 0.1);
        gain.gain.setValueAtTime(0.3, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.2);
        break;
      }

      case "coin": {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(SoundManager.sfxGain);
        osc.type = "sine";
        osc.frequency.setValueAtTime(800, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(
          1200,
          ctx.currentTime + 0.05,
        );
        osc.frequency.exponentialRampToValueAtTime(
          1000,
          ctx.currentTime + 0.15,
        );
        gain.gain.setValueAtTime(0.3, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.2);
        break;
      }

      case "hit": {
        // Noise burst for getting hit
        const bufferSize = ctx.sampleRate * 0.15;
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
          data[i] = (Math.random() * 2 - 1) * 0.5;
        }
        const source = ctx.createBufferSource();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();
        source.buffer = buffer;
        filter.type = "lowpass";
        filter.frequency.value = 400;
        source.connect(filter);
        filter.connect(gain);
        gain.connect(SoundManager.sfxGain);
        gain.gain.setValueAtTime(0.6, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
        source.start(ctx.currentTime);
        break;
      }

      case "win": {
        // Happy jingle — 3 ascending notes
        const notes = [523, 659, 784, 1047]; // C E G C
        notes.forEach((freq, i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.connect(gain);
          gain.connect(SoundManager.sfxGain);
          osc.type = "square";
          osc.frequency.value = freq;
          const t = ctx.currentTime + i * 0.15;
          gain.gain.setValueAtTime(0, t);
          gain.gain.linearRampToValueAtTime(0.2, t + 0.05);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
          osc.start(t);
          osc.stop(t + 0.3);
        });
        break;
      }

      case "gameover": {
        // Sad descending notes
        const notes = [392, 349, 330, 262]; // G F E C
        notes.forEach((freq, i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.connect(gain);
          gain.connect(SoundManager.sfxGain);
          osc.type = "sawtooth";
          osc.frequency.value = freq;
          const t = ctx.currentTime + i * 0.2;
          gain.gain.setValueAtTime(0, t);
          gain.gain.linearRampToValueAtTime(0.2, t + 0.05);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
          osc.start(t);
          osc.stop(t + 0.35);
        });
        break;
      }
    }
  }

}
