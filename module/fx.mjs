/**
 * Form-change effects: a sound and a short burst animation over the Runekin's token.
 *
 * Effects are triggered from the createChatMessage hook, which fires exactly once on
 * every connected client when the Form-change card is posted, so everyone sees and hears
 * it without needing a socket, and nothing replays when the chat log is reloaded.
 */

/** Colours for each Stage (match the stage chips on the sheet). */
const STAGE_COLORS = {
  baby: 0xc9b98f,
  rookie: 0x4caf50,
  champion: 0x3d8bd4,
  ultimate: 0xa55fd0,
  mega: 0xe0262d
};

export const FormFX = {

  registerSettings() {
    game.settings.register("runekin", "evolveSound", {
      name: "RUNEKIN.FX.SoundName",
      hint: "RUNEKIN.FX.SoundHint",
      scope: "world",
      config: true,
      type: String,
      default: "",
      filePicker: "audio"
    });
    game.settings.register("runekin", "devolveSound", {
      name: "RUNEKIN.FX.DevolveSoundName",
      hint: "RUNEKIN.FX.DevolveSoundHint",
      scope: "world",
      config: true,
      type: String,
      default: "",
      filePicker: "audio"
    });
    game.settings.register("runekin", "evolveAnimation", {
      name: "RUNEKIN.FX.AnimationName",
      hint: "RUNEKIN.FX.AnimationHint",
      scope: "client",
      config: true,
      type: Boolean,
      default: true
    });
  },

  /** Is this change going down a Stage (or reverting to Baby)? */
  _isDown(data) {
    return (data.kind === "devolve") || (data.kind === "revert");
  },

  /** Called on every client for each new chat message. */
  onChatMessage(message) {
    const data = message.getFlag("runekin", "formChange");
    if ( !data ) return;
    this.playSound(data);
    if ( game.settings.get("runekin", "evolveAnimation") ) this.playAnimation(data);
  },

  /**
   * Going up (or sideways): the Form's own sound, else the world evolve sound.
   * Going down: the world devolve sound if one is set, else the up sound played backwards.
   */
  playSound(data) {
    const up = data.sound || game.settings.get("runekin", "evolveSound");
    if ( !this._isDown(data) ) return this._play(up, false);
    const down = game.settings.get("runekin", "devolveSound");
    return down ? this._play(down, false) : this._play(up, true);
  },

  /* -------------------------------------------- */
  /*  Web Audio player (supports reversed playback) */
  /* -------------------------------------------- */

  _buffers: new Map(),

  async _buffer(ctx, src, reversed) {
    const key = `${src}|${reversed}`;
    if ( this._buffers.has(key) ) return this._buffers.get(key);
    const url = /^(https?:|blob:|data:)/.test(src) ? src : foundry.utils.getRoute(src);
    const response = await fetch(url);
    if ( !response.ok ) throw new Error(`${response.status} ${url}`);
    let buffer = await ctx.decodeAudioData(await response.arrayBuffer());
    if ( reversed ) {
      const flipped = ctx.createBuffer(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
      for ( let c = 0; c < buffer.numberOfChannels; c++ ) {
        flipped.getChannelData(c).set(buffer.getChannelData(c).slice().reverse());
      }
      buffer = flipped;
    }
    this._buffers.set(key, buffer);
    return buffer;
  },

  async _play(src, reversed) {
    if ( !src ) return;
    try {
      this._ctx ??= new AudioContext();
      const ctx = this._ctx;
      if ( ctx.state === "suspended" ) await ctx.resume();
      const buffer = await this._buffer(ctx, src, reversed);
      let volume = 0.8;
      try { volume *= game.settings.get("core", "globalInterfaceVolume") ?? 1; } catch { /* setting missing */ }
      const gain = ctx.createGain();
      gain.gain.value = volume;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(gain).connect(ctx.destination);
      source.start();
    } catch(err) {
      console.warn(`Runekin | Couldn't play the Form-change sound (${src})`, err);
    }
  },

  /** Tokens on the current scene that belong to this Runekin. */
  _tokens(data) {
    if ( !canvas?.ready ) return [];
    if ( data.tokenUuid ) {
      const t = canvas.tokens.placeables.find(p => p.document.uuid === data.tokenUuid);
      return t ? [t] : [];
    }
    return canvas.tokens.placeables.filter(p => p.document.actorLink && (p.document.actorId === data.actorId));
  },

  playAnimation(data) {
    const color = STAGE_COLORS[data.stage] ?? 0xffffff;
    const reverse = this._isDown(data);
    for ( const token of this._tokens(data) ) this._burst(token, color, reverse);
  },

  /**
   * A ~1 second burst: a bright flash, two expanding rings and sparks flying outward
   * (inward when going down a Stage), drawn above the token and removed when finished.
   */
  _burst(token, color, reverse = false) {
    const layer = canvas.interface ?? canvas.stage;
    const container = new PIXI.Container();
    const { x, y } = token.center;
    container.position.set(x, y);
    layer.addChild(container);

    const radius = Math.max(token.w, token.h) / 2;
    const flash = new PIXI.Graphics();
    const rings = [new PIXI.Graphics(), new PIXI.Graphics()];
    container.addChild(flash, ...rings);

    const sparks = Array.from({ length: 18 }, (_, i) => {
      const g = new PIXI.Graphics();
      g.beginFill(i % 3 ? color : 0xffffff).drawCircle(0, 0, 2 + Math.random() * 3).endFill();
      container.addChild(g);
      return { g, angle: (i / 18) * Math.PI * 2 + Math.random() * 0.3, speed: 0.8 + Math.random() * 0.6 };
    });

    const duration = 1000;
    const start = performance.now();
    const ticker = canvas.app.ticker;
    const step = () => {
      const t = Math.min(1, (performance.now() - start) / duration);
      const p = reverse ? 1 - t : t;
      const ease = 1 - Math.pow(1 - p, 3);

      flash.clear();
      if ( t < 0.35 ) {
        flash.beginFill(0xffffff, 0.55 * (1 - t / 0.35)).drawCircle(0, 0, radius * 1.05).endFill();
      }
      rings.forEach((ring, i) => {
        const r = radius * (0.6 + ease * (1.1 + i * 0.5));
        ring.clear().lineStyle(4 - i, color, (1 - t) * (i ? 0.6 : 0.9)).drawCircle(0, 0, r);
      });
      for ( const s of sparks ) {
        const d = radius * (0.4 + ease * 1.4 * s.speed);
        s.g.position.set(Math.cos(s.angle) * d, Math.sin(s.angle) * d);
        s.g.alpha = 1 - t;
      }

      if ( t >= 1 ) {
        ticker.remove(step);
        container.destroy({ children: true });
      }
    };
    ticker.add(step);
  }
};

export { STAGE_COLORS };
