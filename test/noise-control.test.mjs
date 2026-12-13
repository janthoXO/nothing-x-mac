import assert from 'node:assert/strict';
import test from 'node:test';
import { Command, decodeNoiseMode } from '../web/core/commands.js';
import { Emitter } from '../web/core/emitter.js';
import { capabilitiesForName } from '../web/core/models.js';
import { NothingDevice } from '../web/core/nothing-device.js';
import { encodeFrame, FrameParser } from '../web/core/protocol.js';

const high = { mode: 'anc', strength: 'high' };
const transparency = { mode: 'transparency', strength: null };
const off = { mode: 'off', strength: null };

test('tagged noise reports separate mode from strength regardless of order', () => {
  assert.deepEqual(decodeNoiseMode([2, 4, 0, 1, 7, 0]), transparency);
  assert.deepEqual(decodeNoiseMode([2, 4, 0, 1, 5, 0]), off);
  assert.deepEqual(decodeNoiseMode([2, 3, 0, 1, 1, 0]), { mode: 'anc', strength: 'low' });
  assert.deepEqual(decodeNoiseMode([1, 1, 0, 2, 3, 0]), { mode: 'anc', strength: 'low' });
  assert.deepEqual(decodeNoiseMode([1, 0xfe, 0]), transparency);
  assert.deepEqual(decodeNoiseMode([1, 0, 0]), off);
  assert.deepEqual(decodeNoiseMode([2, 2, 0], high), { mode: 'anc', strength: 'mid' });
  assert.equal(decodeNoiseMode([2, 2, 0], off), null);
  assert.deepEqual(decodeNoiseMode([3, 2]), { mode: 'anc', strength: 'mid' });
});

function fixture(t, name = 'CMF Neckband Pro') {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const bridge = new Emitter();
  const writes = [];
  bridge.write = (bytes) => writes.push(new FrameParser().push(bytes)[0].command);
  const device = new NothingDevice(bridge);
  bridge.emit('connected', { name });
  t.after(() => bridge.emit('disconnected'));
  const report = (payload) => bridge.emit('data', encodeFrame(0x401e, payload));
  return { device, writes, report, state: () => device.getState() };
}

test('neckband confirms mode switches, rejects overlapping requests and refreshes on open', (t) => {
  const { device, writes, report, state } = fixture(t);
  report([1, 1, 0]);
  assert.equal(device.setNoiseMode('transparency'), true);
  assert.equal(device.setAncStrength('low'), false);
  assert.equal(device.setNoiseMode('off'), false);
  device.refreshPanel();
  assert.equal(writes.at(-1), Command.GET_BATTERY);
  report([2, 4, 0, 1, 7, 0]);
  assert.equal(state().noisePending, false);
  assert.equal(state().noiseMode, 'transparency');
  device.refreshPanel();
  assert.equal(writes.at(-1), Command.GET_NOISE_MODE);
  report([2, 4, 0, 1, 5, 0]);
  assert.equal(state().noiseMode, 'off');
  assert.equal(device.setNoiseMode('anc'), true);
  report([1, 1, 0]);
  assert.equal(device.setAncStrength('low'), true);
  report([2, 3, 0]);
  assert.equal(state().ancStrength, 'low');
  assert.equal(state().noisePending, false);
});

test('timed-out requests restore the latest reported mode and strength', (t) => {
  const { device, report, state } = fixture(t);
  report([1, 1, 0]);
  device.setNoiseMode('transparency');
  report([2, 2, 0]);
  t.mock.timers.tick(4_000);
  assert.equal(state().noiseMode, 'anc');
  assert.equal(state().ancStrength, 'mid');
  assert.equal(state().noisePending, false);
});

test('the existing model name identifies the neckband form', () => {
  assert.equal(capabilitiesForName('CMF Neckband Pro').form, 'neckband');
  assert.equal(capabilitiesForName('CMF Buds 2 Plus').form, null);
});


test('Buds 2a confirms ANC without requiring a specific intensity', (t) => {
  const { device, report, state } = fixture(t, 'CMF Buds 2a');
  report([2, 1, 0, 1, 7, 0]);
  assert.equal(state().noiseMode, 'transparency');
  assert.equal(device.setNoiseMode('anc'), true);
  report([2, 2, 0, 1, 1, 0]);
  assert.equal(state().noisePending, false);
  assert.equal(state().noiseMode, 'anc');
});
