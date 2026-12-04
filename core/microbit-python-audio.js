// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A micro:bit node's `audio` (#7098), run after its music (core/microbit-python-io.js, whose player it uses: its tones on
// the speaker and on a pin, wait=False by a timer): Sound's built-in sounds (Sound.GIGGLE…), audio.SoundEffect (its
// fields, constants, copy) and audio.play of a sound, an effect or a list of effects, is_playing, stop. Their tones are
// the node's (core/microbit-audio.js soundSteps, through the bridge's sound_steps), the sound playing its name (the
// bridge's sound: Emulate and the MCP say it). An AudioFrame is refused with its reason (no samples played).
//
// Isomorphic ES module, no DOM; its imports the sounds' names and SoundEffect's constants.
import { SOUND_NAMES, WAVEFORMS, SHAPES, FXS, EFFECT_DEFAULTS } from './microbit-audio.js';

const constants = (prefix, o) => Object.entries(o).map(([k, v]) => `SoundEffect.${prefix}_${k} = ${v}`).join('\n');

/** The Python of `audio` and `Sound` (after music's _Music, _pins and _module). */
export const audioPython = () => `
class _Sound:
    def __init__(self, name):
        self._name = name
    def __repr__(self):
        return "Sound('%s')" % self._name
class Sound:
    pass
${SOUND_NAMES.map(n => `Sound.${n.toUpperCase()} = _Sound(${JSON.stringify(n)})`).join('\n')}
_EFFECT_FIELDS = ${JSON.stringify(Object.keys(EFFECT_DEFAULTS))}
_EFFECT_RANGES = {"freq_start": 9999, "freq_end": 9999, "duration": 9999, "vol_start": 255, "vol_end": 255}
class SoundEffect:
    def __init__(self, freq_start=${EFFECT_DEFAULTS.freq_start}, freq_end=${EFFECT_DEFAULTS.freq_end}, duration=${EFFECT_DEFAULTS.duration}, vol_start=${EFFECT_DEFAULTS.vol_start}, vol_end=${EFFECT_DEFAULTS.vol_end}, waveform=${EFFECT_DEFAULTS.waveform}, fx=${EFFECT_DEFAULTS.fx}, shape=${EFFECT_DEFAULTS.shape}):
        self.freq_start, self.freq_end, self.duration, self.vol_start, self.vol_end = freq_start, freq_end, duration, vol_start, vol_end
        self.waveform, self.fx, self.shape = waveform, fx, shape
        self._spec()
    def copy(self):
        return SoundEffect(*[getattr(self, k) for k in _EFFECT_FIELDS])
    # (its fields checked, as they are when it is made and when it is played: each an integer, within its range)
    def _spec(self):
        for k in _EFFECT_FIELDS:
            v = int(getattr(self, k))
            if k in _EFFECT_RANGES and not 0 <= v <= _EFFECT_RANGES[k]:
                raise ValueError("%s out of range" % k)
        return ",".join([str(int(getattr(self, k))) for k in _EFFECT_FIELDS])
    def __repr__(self):
        return "SoundEffect(" + ", ".join(["%s=%d" % (k, getattr(self, k)) for k in _EFFECT_FIELDS]) + ")"
${constants('WAVEFORM', WAVEFORMS)}
${constants('SHAPE', SHAPES)}
${constants('FX', FXS)}
_audio = _Music()
_audio_pin = [None]
def _audio_play(source, wait=True, pin=_pins[0], return_pin=None):
    if isinstance(source, _Sound):
        spec, name = source._name, "Sound." + source._name.upper()
    elif isinstance(source, SoundEffect):
        spec, name = source._spec(), "SoundEffect"
    elif isinstance(source, (tuple, list)) and source and all([isinstance(e, SoundEffect) for e in source]):
        spec, name = ";".join([e._spec() for e in source]), "SoundEffect"
    else:
        raise NotImplementedError("audio.play: Silinx's micro:bit plays sounds and sound effects, not audio frames")
    tones = [(int(h), int(m)) for h, m in [x.split(",") for x in _silinx.sound_steps(spec).split(";") if x]]
    if pin is not None:
        pin._take("music")
    _audio_pin[0] = pin
    def steps():
        _silinx.sound(name)
        for t in tones:
            yield t
        _silinx.sound("")
        yield 0, 0
    _audio._run(steps, pin, wait, False)
def _audio_stop():
    _audio.stop(_audio_pin[0])
    _silinx.sound("")
_mod_audio = _module("audio", play=_audio_play, is_playing=lambda: _audio._anim is not None, stop=_audio_stop, SoundEffect=SoundEffect)
`;
