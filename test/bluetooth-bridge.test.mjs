import assert from 'node:assert/strict';
import test from 'node:test';
import { BluetoothBridge } from '../web/platform/bluetooth-bridge.js';

async function duringSnapshot(messages) {
  let listener;
  let resolveSnapshot;
  let requestSnapshot;
  const requested = new Promise((resolve) => { requestSnapshot = resolve; });
  const bridge = new BluetoothBridge({
    listen: async (_name, callback) => { listener = callback; },
    invoke: () => {
      requestSnapshot();
      return new Promise((resolve) => { resolveSnapshot = resolve; });
    },
  });
  const events = [];
  bridge.on('connected', ({ name }) => events.push(name));
  bridge.on('disconnected', () => events.push('disconnected'));
  const started = bridge.start();
  await requested;
  for (const payload of messages) listener({ payload });
  resolveSnapshot({ name: 'Snapshot' });
  await started;
  return events;
}

test('startup uses the snapshot when only data arrives while it is pending', async () => {
  assert.deepEqual(await duringSnapshot([{ type: 'data', hex: '00' }]), ['Snapshot']);
});

test('startup ignores a snapshot superseded by live connection events', async () => {
  const connected = { type: 'connected', name: 'Live device' };
  const disconnected = { type: 'disconnected' };
  assert.deepEqual(await duringSnapshot([connected]), ['Live device']);
  assert.deepEqual(await duringSnapshot([disconnected]), ['disconnected']);
  assert.deepEqual(await duringSnapshot([connected, disconnected]), ['Live device', 'disconnected']);
});
