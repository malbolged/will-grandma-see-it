// Babel is slow and would freeze every browser on the tape, so it runs on its own threads.
import { parentPort } from 'node:worker_threads'
import babel from '@babel/core'
import preset from '@babel/preset-env'
parentPort.on('message', async ({ id, code, v }) => {
  try {
    const r = await babel.transformAsync(code, { babelrc: false, configFile: false, compact: true, comments: false, sourceType: 'unambiguous',
      presets: [[preset, { targets: { chrome: String(v) }, modules: false, bugfixes: true, include: ['transform-unicode-property-regex'], exclude: ['transform-typeof-symbol'] }]] })
    parentPort.postMessage({ id, code: r.code })
  } catch (e) { parentPort.postMessage({ id, error: String(e.message).slice(0, 200) }) }
})
