// Audio I/O: metronome clicks, the piano (song-practice's: a Tone.js Sampler
// over the Salamander Grand with the same release, volume, bus level and
// reverb), microphone capture, MIDI and keyboard tap input. All times are
// AudioContext seconds; Tone.js runs on the same AudioContext.
(function (RP) {
  'use strict';

  let ctx = null;
  let master = null;
  let pianoBuffers = null; // note name → Tone.ToneAudioBuffer, shared by every run
  let pianoBus = null;
  let pianoLoad = null;   // promise: true once the samples and reverb are ready
  let reverb = null;
  let clickVolume = 1;
  let clickBus = null;
  let backingVolume = 1;
  let backingBus = null;  // Tone gain for the chords played over a recorded take
  // The Salamander files song-practice loads, bundled locally (A1–C6).
  const SAMPLES = {
    A1: 'A1', C2: 'C2', 'D#2': 'Ds2', 'F#2': 'Fs2', A2: 'A2', C3: 'C3', 'D#3': 'Ds3', 'F#3': 'Fs3',
    A3: 'A3', C4: 'C4', 'D#4': 'Ds4', 'F#4': 'Fs4', A4: 'A4', C5: 'C5', 'D#5': 'Ds5', 'F#5': 'Fs5',
    A5: 'A5', C6: 'C6',
  };

  function getCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC({ latencyHint: 'interactive' });
      master = ctx.createGain();
      master.gain.value = 0.9;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp);
      comp.connect(ctx.destination);
      if (window.Tone) {
        Tone.setContext(ctx);
        Tone.getContext().lookAhead = 0; // we pass exact AudioContext times
        // song-practice: Reverb({ decay: 2.2, wet: 0.18 }).toDestination(), piano bus 0.4
        reverb = new Tone.Reverb({ decay: 2.2, wet: 0.18 }).toDestination();
        pianoBus = new Tone.Gain(0.4).connect(reverb);
        backingBus = new Tone.Gain(backingVolume).connect(pianoBus);
        pianoLoad = loadPiano();
      }
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  async function loadPiano() {
    try {
      const bufs = {};
      for (const [note, file] of Object.entries(SAMPLES)) bufs[note] = new Tone.ToneAudioBuffer(`piano/${file}.mp3`);
      await Tone.loaded();
      await reverb.ready;
      if (!Object.values(bufs).every((b) => b.loaded)) throw new Error('a sample did not load');
      pianoBuffers = bufs;
      return true;
    } catch (e) {
      console.warn('Piano samples unavailable.', e);
      return false;
    }
  }

  // The Lead voice of the song practice app: the clean electric guitar of the nbrosowsky/tonejs-instruments pack,
  // with the same sampler settings and bus level. Its samples are fetched from that site the first time it is
  // asked for, so it needs a connection; until they arrive (or if they never do) lead() falls back to the piano.
  const LEAD_URL = 'https://nbrosowsky.github.io/tonejs-instruments/samples/guitar-electric/';
  const LEAD_SAMPLES = { 'C#2': 'Cs2', E2: 'E2', 'F#2': 'Fs2', A2: 'A2', C3: 'C3', 'D#3': 'Ds3', 'F#3': 'Fs3', A3: 'A3', C4: 'C4', 'D#4': 'Ds4', 'F#4': 'Fs4', A4: 'A4', C5: 'C5', 'D#5': 'Ds5', 'F#5': 'Fs5', A5: 'A5', C6: 'C6' };
  let leadBuffers = null, leadLoad = null, leadBus = null;
  function leadReady() {
    getCtx();
    if (!window.Tone || !reverb) return Promise.resolve(false);
    if (!leadLoad) {
      leadLoad = Promise.all(Object.entries(LEAD_SAMPLES).map(([note, file]) => new Promise((res) => {
        const b = new Tone.ToneAudioBuffer(LEAD_URL + file + '.mp3', () => res([note, b]), () => res(null));
      }))).then((list) => {
        const got = list.filter(Boolean);
        if (got.length < 6) { console.warn('Lead samples unavailable.'); leadLoad = null; return false; }
        leadBus = new Tone.Gain(0.4).connect(reverb);
        leadBuffers = Object.fromEntries(got);
        return true;
      });
    }
    return leadLoad;
  }
  // A note on the Lead voice (or on the piano while the Lead is not loaded). Same arguments as tone().
  function lead(out, midi, when, dur, peak) {
    if (!leadBuffers) { tone(out, midi, when, dur, peak); return; }
    if (!out.lead) out.lead = new Tone.Sampler({ urls: leadBuffers, release: 0.6, volume: -2 }).connect(leadBus);
    out.lead.triggerAttackRelease(Tone.Frequency(Math.round(midi), 'midi').toNote(), Math.max(0.03, dur), when, Math.min(1, peak * 2.5));
  }

  // Resolves true when the piano can play, false if its samples failed to load.
  function pianoReady() {
    getCtx();
    return pianoLoad || Promise.resolve(false);
  }

  const pianoLoaded = () => !!pianoBuffers;

  // A run owns a gain node and its own sampler; stopping the run silences
  // everything it scheduled.
  // withBacking: also give the run a separately adjustable piano, run.backing,
  // to pass to tone() in place of run.out.
  function startRun(withBacking) {
    const c = getCtx();
    const out = c.createGain();
    out.connect(master);
    // Clicks go through their own gain, so the volume can change mid-run.
    clickBus = c.createGain();
    clickBus.gain.value = clickVolume;
    clickBus.connect(out);
    out.clickBus = clickBus;
    if (pianoBuffers) {
      // Same settings as song-practice's piano.
      out.sampler = new Tone.Sampler({ urls: pianoBuffers, release: 1.2, volume: -3 }).connect(pianoBus);
    }
    let backing = null;
    if (withBacking && pianoBuffers) {
      backing = { sampler: new Tone.Sampler({ urls: pianoBuffers, release: 1.2, volume: -3 }).connect(backingBus) };
    }
    return {
      out,
      backing,
      stop() {
        out.gain.cancelScheduledValues(c.currentTime);
        out.gain.setTargetAtTime(0, c.currentTime, 0.01);
        const samplers = [out.sampler, out.lead, backing && backing.sampler].filter(Boolean);
        samplers.forEach((s) => s.volume.rampTo(-Infinity, 0.08));
        setTimeout(() => { out.disconnect(); samplers.forEach((s) => s.dispose()); }, 200);
      },
    };
  }

  // 1 = the click's normal level, 0 = silent.
  function setClickVolume(v) {
    clickVolume = v;
    if (clickBus) clickBus.gain.setTargetAtTime(v, clickBus.context.currentTime, 0.01);
  }

  // Chords over a recorded take: 1 = the same level as Listen, 0 = silent.
  function setBackingVolume(v) {
    backingVolume = v;
    if (backingBus) backingBus.gain.rampTo(v, 0.02);
  }

  // level: 2 = downbeat, 1 = beat, 0 = subdivision
  function click(out, when, level) {
    const c = getCtx();
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'square';
    osc.frequency.value = level === 2 ? 1760 : level === 1 ? 1320 : 990;
    const peak = level === 2 ? 0.32 : level === 1 ? 0.22 : 0.12;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(peak, when + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.045);
    osc.connect(g);
    g.connect(out.clickBus || out);
    osc.start(when);
    osc.stop(when + 0.06);
  }

  // Drums: the four recorded loops of the song practice app (four bars of 4/4 each, at 80, 100, 120 and 180), the
  // nearest one shifted in speed to the tempo. The loop's own tempo is taken from its length, so it cannot drift.
  const LOOPS = [[90, 'drums/ballad-4-4-80bpm.mp3'], [110, 'drums/medium-4-4-100bpm.mp3'], [150, 'drums/medium-4-4-120bpm.mp3'], [1e9, 'drums/up-4-4-180bpm.mp3']], LOOP_BEATS = 16;
  // 1 = the drums' normal level (half of what they were first set to), 0 = silent. Can change while they play.
  const DRUM_LEVEL = 0.25; let drumVolume = 1, drumGain = null;
  function setDrumVolume(v) { drumVolume = v; if (drumGain) drumGain.gain.setTargetAtTime(DRUM_LEVEL * v, drumGain.context.currentTime, 0.01); }
  const loopFor = (tempo) => LOOPS.find((l) => tempo < l[0])[1], drumBuf = {}, drumLoad = {};
  // Fetch and decode the loop for a tempo (once). Resolves to true, or rejects when it cannot be had.
  function drumsReady(tempo) {
    const url = loopFor(tempo);
    if (!drumLoad[url]) drumLoad[url] = fetch(url).then((r) => { if (!r.ok) throw new Error('no drum loop'); return r.arrayBuffer(); })
      .then((b) => getCtx().decodeAudioData(b)).then((buf) => { drumBuf[url] = buf; return true; })
      .catch((e) => { delete drumLoad[url]; throw e; });
    return drumLoad[url];
  }
  // Play the loop from `when` (bar 1, beat 1) until `until`. False when the loop is not loaded.
  function drums(out, tempo, when, until) {
    const buf = drumBuf[loopFor(tempo)];
    if (!buf) return false;
    const c = getCtx(), src = c.createBufferSource(), g = c.createGain();
    src.buffer = buf; src.loop = true; src.playbackRate.value = tempo / (60 * LOOP_BEATS / buf.duration);
    g.gain.value = DRUM_LEVEL * drumVolume; drumGain = g;
    src.connect(g); g.connect(out);
    src.start(when); src.stop(until);
    return true;
  }

  // peak 0…0.4 maps onto Tone velocity 0…1 (song-practice comps at 0.45–0.8).
  function tone(out, midi, when, dur, peak) {
    if (!out.sampler) return;
    const name = Tone.Frequency(Math.round(midi), 'midi').toNote();
    out.sampler.triggerAttackRelease(name, Math.max(0.03, dur), when, Math.min(1, peak * 2.5));
  }

  // Map a performance.now()-domain timestamp onto "what the listener was hearing"
  // in AudioContext time.
  function perfToCtx(perfMs) {
    const c = getCtx();
    if (c.getOutputTimestamp) {
      const ts = c.getOutputTimestamp();
      if (ts.performanceTime) return ts.contextTime + (perfMs - ts.performanceTime) / 1000;
    }
    return c.currentTime - (c.outputLatency || 0) - (performance.now() - perfMs) / 1000;
  }

  /* ---------------- microphone ---------------- */

  let mic = null; // { stream, node, chunks, recording }
  let micTap = null; // called with (time, samples) for every block of input while set
  const onMicBlock = (fn) => { micTap = fn; };

  function closeMic() {
    if (!mic) return;
    mic.stream.getTracks().forEach((t) => t.stop());
    if (mic.node) { mic.node.onaudioprocess = null; if (mic.node.port) mic.node.port.onmessage = null; }
    mic.src.disconnect();
    if (mic.node) mic.node.disconnect();
    mic = null;
  }

  // deviceId '' = the system's default input. A named device must be the one
  // that opens: if it's gone this fails rather than recording some other input.
  async function openMic(deviceId) {
    const c = getCtx();
    const id = deviceId || '';
    if (mic && mic.deviceId === id && mic.stream.getAudioTracks().some((t) => t.readyState === 'live')) return mic;
    closeMic();
    const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
    if (id) audio.deviceId = { exact: id };
    const stream = await navigator.mediaDevices.getUserMedia({ audio });
    const src = c.createMediaStreamSource(stream);
    const sink = c.createGain();
    sink.gain.value = 0;
    const m = mic = { deviceId: id, stream, src, node: null, chunks: [], recording: false, level: 0 };
    const take = (t, d) => { // one block of input: t = AudioContext time of its first sample
      let peak = 0;
      for (let i = 0; i < d.length; i += 4) peak = Math.max(peak, Math.abs(d[i]));
      m.level = Math.max(peak, m.level * 0.9);
      if (m.recording) m.chunks.push({ t, data: d });
      if (micTap) micTap(t, d);
    };
    let node = null;
    // Record on the audio thread. The older ScriptProcessor runs on the page's main thread, and whenever the page is
    // busy (drawing the cursor, laying out the score) it drops blocks: clicks in the recording, and time lost.
    if (c.audioWorklet && window.AudioWorkletNode) {
      try {
        if (!c.rpCaptureReady) {
          const code = `class RPCapture extends AudioWorkletProcessor {
            constructor() { super(); this.buf = new Float32Array(2048); this.n = 0; this.t = 0; }
            process(inputs) {
              const ch = inputs[0] && inputs[0][0];
              if (ch) {
                if (this.n === 0) this.t = currentFrame / sampleRate;
                this.buf.set(ch, this.n); this.n += ch.length;
                if (this.n >= this.buf.length) { this.port.postMessage({ t: this.t, data: this.buf }, [this.buf.buffer]); this.buf = new Float32Array(2048); this.n = 0; }
              }
              return true;
            }
          }
          registerProcessor('rp-capture', RPCapture);`;
          const url = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
          c.rpCaptureReady = c.audioWorklet.addModule(url);
        }
        await c.rpCaptureReady;
        node = new AudioWorkletNode(c, 'rp-capture', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
        node.port.onmessage = (ev) => take(ev.data.t, ev.data.data);
      } catch (e) { node = null; c.rpCaptureReady = null; }
    }
    if (!node) { // browsers without AudioWorklet
      const BUF = 1024;
      node = c.createScriptProcessor(BUF, 1, 1);
      node.onaudioprocess = (ev) => take(ev.playbackTime - BUF / c.sampleRate, new Float32Array(ev.inputBuffer.getChannelData(0)));
    }
    m.node = node;
    if (mic !== m) { stream.getTracks().forEach((t) => t.stop()); return mic; } // another input was opened while this one loaded
    src.connect(node);
    node.connect(sink);
    sink.connect(c.destination);
    return mic;
  }

  function startCapture() {
    mic.chunks = [];
    mic.recording = true;
  }

  function stopCapture() {
    mic.recording = false;
    const chunks = mic.chunks;
    mic.chunks = [];
    if (!chunks.length) return null;
    const n = chunks.reduce((a, ch) => a + ch.data.length, 0);
    const samples = new Float32Array(n);
    let o = 0;
    for (const ch of chunks) { samples.set(ch.data, o); o += ch.data.length; }
    return { samples, sr: getCtx().sampleRate, t0: chunks[0].t };
  }

  const micLevel = () => (mic ? mic.level : 0);

  // Audio inputs as { id, label }; labels stay empty until mic access is granted.
  // Windows' "default" and "communications" entries just repeat real devices.
  async function listInputs() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return [];
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications')
      .map((d) => ({ id: d.deviceId, label: d.label }));
  }

  /* ---------------- MIDI ---------------- */

  let midiAccess = null;
  let midiHandler = null;

  async function openMidi() {
    if (midiAccess) return midiAccess;
    if (!navigator.requestMIDIAccess) throw new Error('This browser has no Web MIDI support (try Chrome or Edge).');
    midiAccess = await navigator.requestMIDIAccess();
    const attach = () => {
      midiAccess.inputs.forEach((inp) => {
        inp.onmidimessage = (ev) => {
          const [st, note, vel] = ev.data;
          const type = st & 0xf0;
          if (!midiHandler || (type !== 0x90 && type !== 0x80)) return;
          midiHandler(perfToCtx(ev.timeStamp), note, type === 0x90 && vel > 0); // on / off
        };
      });
    };
    attach();
    midiAccess.onstatechange = attach;
    return midiAccess;
  }

  const midiInputCount = () => (midiAccess ? midiAccess.inputs.size : 0);
  const onMidi = (fn) => { midiHandler = fn; };

  /* ---------------- playback of a recorded take ---------------- */

  function playBuffer(out, samples, sr, when, offset) {
    const c = getCtx();
    const buf = c.createBuffer(1, samples.length, sr);
    buf.copyToChannel(samples, 0);
    const src = c.createBufferSource();
    src.buffer = buf;
    src.connect(out);
    src.start(when, offset || 0);
  }

  // Mono 16-bit WAV; `comment` goes in a LIST/INFO ICMT chunk.
  function wav(samples, sr, comment) {
    const text = new TextEncoder().encode(comment || '');
    const cLen = text.length + 1 + ((text.length + 1) % 2); // NUL-terminated, even length
    const listLen = 4 + 8 + cLen;
    const dataLen = samples.length * 2;
    const buf = new ArrayBuffer(44 + 8 + listLen + dataLen);
    const v = new DataView(buf);
    let o = 0;
    const str = (s) => { for (let i = 0; i < s.length; i++) v.setUint8(o++, s.charCodeAt(i)); };
    const u32 = (x) => { v.setUint32(o, x, true); o += 4; };
    const u16 = (x) => { v.setUint16(o, x, true); o += 2; };
    str('RIFF'); u32(buf.byteLength - 8); str('WAVE');
    str('fmt '); u32(16); u16(1); u16(1); u32(sr); u32(sr * 2); u16(2); u16(16);
    str('LIST'); u32(listLen); str('INFO'); str('ICMT'); u32(cLen);
    new Uint8Array(buf, o, text.length).set(text); o += cLen;
    str('data'); u32(dataLen);
    for (let i = 0; i < samples.length; i++) { const s = Math.max(-1, Math.min(1, samples[i])); v.setInt16(o, s < 0 ? s * 32768 : s * 32767, true); o += 2; }
    return new Blob([buf], { type: 'audio/wav' });
  }

  RP.audio = {
    wav,
    getCtx, pianoReady, pianoLoaded, leadReady, lead, startRun, click, drums, drumsReady, setDrumVolume, setClickVolume, setBackingVolume, tone, perfToCtx,
    openMic, listInputs, startCapture, stopCapture, micLevel, onMicBlock,
    openMidi, midiInputCount, onMidi, playBuffer,
  };
})(window.RP = window.RP || {});
