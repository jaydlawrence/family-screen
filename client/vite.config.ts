import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const target = `http://127.0.0.1:${process.env.PORT || '3005'}`
const localApi = { target, changeOrigin: false }
const proxy = { '/api': localApi, '/photos': localApi }

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1', proxy,
    fs: {
      allow: ['.', '../node_modules'],
      deny: ['.env', '.env.*', '*.{crt,pem,key,env,db,db-*,sqlite,sqlite3}', '**/.git/**', '**/photos/**'],
    },
  },
  preview: { host: '127.0.0.1', proxy },
})
