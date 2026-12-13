import assert from 'node:assert/strict';
import test from 'node:test';
import { readLibrary, validateName } from '../web/core/eq-library.js';
import { Emitter } from '../web/core/emitter.js';
import { NothingDevice } from '../web/core/nothing-device.js';
import { Command, encodeCustomEq } from '../web/core/commands.js';
import { encodeFrame, FrameParser } from '../web/core/protocol.js';

const gains = { bass: 2, mid: -1, treble: 3 };

test('saved EQ library tolerates malformed entries and rejects duplicate names', () => {
  const preset = { id: 'one', name: ' Night ', gains };
  assert.deepEqual(readLibrary(null), []);
  const entries = readLibrary({ version: 1, presets: [null, preset, { ...preset, id: 'two' }] });
  assert.deepEqual(entries, [{ ...preset, name: 'Night' }]);
  assert.throws(() => validateName(' night ', entries), /already uses/);
  assert.equal(validateName(' NIGHT ', entries, 'one'), 'NIGHT');
});

function fixture(t, model) {
  const bridge = new Emitter();
  const writes = [];
  bridge.write = (bytes) => writes.push(new FrameParser().push(bytes)[0]);
  const device = new NothingDevice(bridge);
  const connect = (name) => bridge.emit('connected', { name });
  const report = (command, payload) => bridge.emit('data', encodeFrame(command, payload));
  t.after(() => bridge.emit('disconnected'));
  connect(model);
  return { device, connect, report, writes, eq: () => device.getState().eq };
}

test('applying saved EQ waits for Custom and uses each model’s band frequencies', (t) => {
  const f = fixture(t, 'Nothing Ear (2)');
  for (const [name, response, command, customId] of [
    ['Nothing Ear (2)', 0x401f, Command.SET_EQ, 5],
    ['CMF Buds 2 Plus', 0x4050, Command.SET_LISTENING_MODE, 6],
  ]) {
    f.connect(name);
    const { trebleHz } = f.device.getState().capabilities.eq;
    f.report(response, [0]);
    assert.equal(f.device.applySavedEq('one', gains), true);
    assert.equal(f.writes.at(-1).command, command);
    assert.equal(f.eq().savedPending, true);
    f.device.setCustomEq({ bass: 6 });
    f.report(response, [0]);
    assert.equal(f.writes.at(-1).command, command);
    f.report(response, [customId]);
    assert.equal(f.writes.at(-1).command, Command.SET_CUSTOM_EQ);
    assert.deepEqual([...f.writes.at(-1).payload], [...encodeCustomEq(gains, trebleHz)]);
    f.report(0x4044, encodeCustomEq({ bass: 0, mid: 0, treble: 0 }, trebleHz));
    assert.deepEqual(f.eq().custom, gains);
    const count = f.writes.length;
    assert.equal(f.device.applySavedEq('two', gains), true);
    assert.equal(f.writes.length, count + 1);
    assert.equal(f.writes.at(-1).command, Command.SET_CUSTOM_EQ);
  }
});

test('timeout and a device change cancel the pending apply', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const f = fixture(t, 'CMF Buds 2 Plus');
  f.report(0x4050, [0]);
  f.device.applySavedEq('one', gains);
  t.mock.timers.tick(4_000);
  assert.equal(f.eq().savedPending, false);
  assert.equal(f.eq().preset, 0);
  f.device.applySavedEq('one', gains);
  f.connect('Nothing Ear (2)');
  f.report(0x401f, [5]);
  assert.equal(f.eq().savedId, null);
  assert.equal(f.writes.some(({ command }) => command === Command.SET_CUSTOM_EQ), false);
});
