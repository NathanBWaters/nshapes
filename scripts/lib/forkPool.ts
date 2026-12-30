/**
 * Plays jobs on several processes at once. The script that calls `runJobs` is started again as a worker
 * (`isWorker()` is true there) and answers each job it is sent.
 */
import { fork } from 'child_process';
import * as os from 'os';

const FLAG = 'BALANCE_LAB_WORKER';

export const isWorker = (): boolean => process.env[FLAG] === '1';

export const answerJobs = <Job, Result>(play: (job: Job) => Result): void => {
  process.on('message', (job: Job) => {
    try {
      process.send?.({ result: play(job) });
    } catch (error) {
      process.send?.({ error: (error as Error).stack ?? String(error) });
    }
  });
  process.on('disconnect', () => process.exit(0));
};

/** Leaves a few cores alone, so the machine stays usable and other agents' tests keep their speed. */
export const defaultWorkers = (): number => Math.max(1, Math.min(10, os.cpus().length - 4));

export const runJobs = <Job, Result>(
  script: string,
  jobs: readonly Job[],
  workers: number,
  onDone?: (done: number) => void
): Promise<Result[]> =>
  new Promise((resolve, reject) => {
    const results: Result[] = new Array(jobs.length);
    let next = 0;
    let done = 0;
    let failed = false;
    if (jobs.length === 0) return resolve(results);
    const children = Array.from({ length: Math.min(workers, jobs.length) }, () =>
      fork(script, [], { env: { ...process.env, [FLAG]: '1' }, serialization: 'advanced' })
    );
    const stop = () => children.forEach(c => c.connected && c.disconnect());
    for (const child of children) {
      let at = -1;
      const give = () => {
        at = next < jobs.length ? next++ : -1;
        if (at >= 0) child.send(jobs[at] as never);
      };
      child.on('message', (answer: { result?: Result; error?: string }) => {
        if (failed) return;
        if (answer.error !== undefined) {
          failed = true;
          stop();
          reject(new Error(answer.error));
          return;
        }
        results[at] = answer.result as Result;
        done += 1;
        onDone?.(done);
        if (done === jobs.length) {
          stop();
          resolve(results);
        } else give();
      });
      child.on('exit', code => {
        if (failed || done === jobs.length) return;
        if (at < 0 && code === 0) return;
        failed = true;
        stop();
        reject(new Error(`A worker stopped (code ${code}) while playing ${JSON.stringify(jobs[at])?.slice(0, 200)}`));
      });
      give();
    }
  });
