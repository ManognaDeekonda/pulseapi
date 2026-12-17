import { demo } from './demo.js'

demo.listen(4100, '127.0.0.1', () => console.log('Demo listening on http://127.0.0.1:4100/health'))
