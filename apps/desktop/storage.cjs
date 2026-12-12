const { spawn } = require('node:child_process');
const path = require('node:path');
// One storage helper runs for as long as the app, answering a line of JSON
// for each request line, in order. A helper that exits fails the requests it
// was given, and the next request starts another.
/** @type {import('node:child_process').ChildProcessWithoutNullStreams | undefined} */
let helper;
/** @type {{resolve: (value: unknown) => void, reject: (error: Error) => void}[]} */
let waiting = [];
/** @param {string} root */
function start(root) {
  const child = spawn(
    path.join(
      __dirname.replace('app.asar', 'app.asar.unpacked'),
      'bin/sunto-storage',
    ),
    [root],
    { stdio: ['pipe', 'pipe', 'pipe'] },
  );
  let output = '';
  let errors = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    output += chunk;
    for (let end; (end = output.indexOf('\n')) >= 0;) {
      const line = output.slice(0, end);
      output = output.slice(end + 1);
      const next = waiting.shift();
      if (!next) continue;
      try {
        const reply = JSON.parse(line);
        if (typeof reply.error === 'string')
          next.reject(new Error(reply.error));
        else next.resolve(reply.result);
      } catch (e) {
        next.reject(/** @type {Error} */ (e));
      }
    }
  });
  child.stderr.on('data', (chunk) => {
    errors = (errors + chunk).slice(-4000);
  });
  const fail = (/** @type {Error} */ error) => {
    if (helper === child) helper = undefined;
    const failed = waiting;
    waiting = [];
    failed.forEach((w) => w.reject(error));
  };
  child.on('error', fail);
  child.on('close', () =>
    fail(new Error(errors.trim() || 'Storage helper stopped')),
  );
  child.stdin.on('error', fail);
  return child;
}
/** @param {string} root @param {{command: string, data?: string}} options */
function storageRequest(root, options) {
  return new Promise((resolve, reject) => {
    helper ??= start(root);
    waiting.push({ resolve, reject });
    helper.stdin.write(
      JSON.stringify({ command: options.command, data: options.data }) + '\n',
    );
  });
}
function stopStorage() {
  helper?.stdin.end();
}
module.exports = { storageRequest, stopStorage };
