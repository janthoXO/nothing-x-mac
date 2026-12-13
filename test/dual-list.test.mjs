import assert from 'node:assert/strict';
import test from 'node:test';
import { Command } from '../web/core/commands.js';
import { DualConnection, initialDualState } from '../web/core/dual-connection.js';

function fixture() {
  const sent = [];
  let state = initialDualState();
  const dual = new DualConnection({
    send: (command, payload) => sent.push([command, ...payload]),
    patch: (patch) => { state = { ...state, ...patch }; },
    capabilities: () => ({ dualConnection: true }),
    state: () => state,
  });
  dual.refreshList();
  return { sent, devices: () => state.devices, page(total, start, count) {
    const entries = Array.from({ length: count }, (_, i) => [0, 0, 0, 0, 0, 0, start + i, 0]);
    dual.handle({ command: 0x4028, payload: [total, start, count, ...entries.flat()] });
  } };
}

test('Dual Connection stops after receiving the final page', () => {
  const f = fixture();
  f.page(3, 0, 2);
  f.page(3, 2, 1);
  assert.equal(f.devices().length, 3);
  assert.deepEqual(f.sent, [[Command.GET_DUAL_LIST, 0], [Command.GET_DUAL_LIST, 2]]);
});

test('Dual Connection keeps all entries from a complete reply with a smaller total', () => {
  const f = fixture();
  f.page(1, 0, 3);
  assert.equal(f.devices().length, 3);
  assert.deepEqual(f.sent, [[Command.GET_DUAL_LIST, 0]]);
});
