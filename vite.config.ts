import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig({
  plugins: [react(), viteSingleFile()],
  server: {
    // `npm run dev` + `npm run server` — the front end proxies API calls to the IR96 server.
    proxy: { '/api': 'http://localhost:8787' },
  },
})
