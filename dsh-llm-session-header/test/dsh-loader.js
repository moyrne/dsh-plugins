import { registerHooks } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

// Outside the DSH launcher, resolve @deepseek-ai/* peers from the running
// installation so tests share the exact ESM module instances DSH uses.
const installDir = process.env.DSH_INSTALL_DIR
if (!installDir) {
  throw new Error('DSH_INSTALL_DIR must point to the @deepseek-ai/dsh installation to run tests')
}
const anchor = pathToFileURL(join(installDir, 'package.json')).href

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context)
    } catch (error) {
      if (error?.code === 'ERR_MODULE_NOT_FOUND' && specifier.startsWith('@deepseek-ai/')) {
        return nextResolve(specifier, { ...context, parentURL: anchor })
      }
      throw error
    }
  },
})
