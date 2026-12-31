import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inWorker } from '../app/js/background.js';

// A dark picture with a pale square in it, which is enough to flatten part of.
const picture = () => ({ data: new Uint8ClampedArray(40 * 40 * 4).fill(200), width: 40, height: 40 });
const corners = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];

/** `answer(message)` gives what the worker sends back, or nothing to leave it waiting. */
function fake(answer) {
  const worker = { sent: [], postMessage(message) {
    worker.sent.push(message);
    const data = answer?.(message);
    if (data) queueMicrotask(() => worker.onmessage({ data: { id: message.id, ...data } }));
  } };
  return worker;
}

test('with no worker to be had, the job is done here', async () => {
  const run = inWorker(() => { throw new ReferenceError('Worker is not defined'); });
  const flat = await run('flatten', picture(), corners, 10);
  assert.deepEqual([flat.width, flat.height], [10, 10]);
});

test('each answer from the worker goes to whoever asked, and it is only made once', async () => {
  let made = 0;
  const worker = fake((message) => ({ result: message.args[0] }));
  const run = inWorker(() => { made += 1; return worker; });
  assert.deepEqual(await Promise.all([run('findDisc', 'first'), run('findDisc', 'second')]), ['first', 'second']);
  assert.equal(made, 1);
});

test('a job that fails in the worker fails for whoever asked', async () => {
  const run = inWorker(() => fake(() => ({ error: 'No memory' })));
  await assert.rejects(run('findDisc', picture()), /No memory/);
});

test('if the worker won’t load, what was asked of it is done here, and so is what follows', async () => {
  const worker = fake();
  const run = inWorker(() => worker);
  const asked = run('flatten', picture(), corners, 10);
  worker.onerror();
  assert.equal((await asked).width, 10);
  assert.equal((await run('flatten', picture(), corners, 12)).width, 12);
  assert.equal(worker.sent.length, 1);
});
