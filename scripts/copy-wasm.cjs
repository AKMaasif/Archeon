// Copies the web-ifc WebAssembly engine next to the renderer so it ships with the app.
const { copyFileSync, mkdirSync } = require('node:fs')
const { join } = require('node:path')
const dest = join(__dirname, '..', 'src', 'renderer', 'public', 'wasm')
mkdirSync(dest, { recursive: true })
copyFileSync(require.resolve('web-ifc/web-ifc.wasm'), join(dest, 'web-ifc.wasm'))
console.log('web-ifc.wasm copied to', dest)
