// The worker's side of `background.js`.
import { JOBS } from './background.js';

self.onmessage = ({ data: { id, job, args } }) => {
  try {
    const result = JOBS[job](...args);
    // A picture's pixels are handed over rather than copied.
    self.postMessage({ id, result }, result?.data ? [result.data.buffer] : []);
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
};
