// Runs the slow work on a photo's pixels in a worker, so that the screen still answers while it's done.
import { flatten } from './corners.js';
import { findDisc } from './find-disc.js';
import { findSleeve } from './find-sleeve.js';

export const JOBS = { flatten, findDisc, findSleeve };

const newWorker = () => new Worker(new URL('./picture-worker.js', import.meta.url), { type: 'module' });

/** Gives `run(job, ...args)`. Where there can be no worker, the job is done here instead. */
export function inWorker(make = newWorker) {
  let worker = null, isBroken = false, last = 0;
  const waiting = new Map();
  const here = async (job, args) => JOBS[job](...args);

  function start() {
    const made = make();
    made.onmessage = ({ data: { id, result, error } }) => {
      const asked = waiting.get(id);
      waiting.delete(id);
      if (error) asked?.reject(new Error(error));
      else asked?.resolve(result);
    };
    // The worker itself won't run, as when it can't be loaded.
    made.onerror = () => {
      isBroken = true;
      for (const { job, args, resolve, reject } of waiting.values()) here(job, args).then(resolve, reject);
      waiting.clear();
    };
    return made;
  }

  return (job, ...args) => new Promise((resolve, reject) => {
    if (!isBroken) {
      try {
        worker ??= start();
        last += 1;
        waiting.set(last, { job, args, resolve, reject });
        worker.postMessage({ id: last, job, args });
        return;
      } catch {
        waiting.delete(last);
        isBroken = true;
      }
    }
    here(job, args).then(resolve, reject);
  });
}

export const inBackground = inWorker();
