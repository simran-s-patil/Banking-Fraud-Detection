import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react(), {
    name: 'isolated-response',
    configureServer(server){
      server.middlewares.use((req,res,next)=>{
        if (req.url==='/') { res.writeHead(302,{Location:'/response-preview/'});res.end();return }
        if (req.url?.startsWith('/api') || req.url?.startsWith('/index.html') || req.url?.startsWith('/src/main.tsx')) {
          res.writeHead(403);res.end();return
        }
        next()
      })
    },
  }],
  build: { target: 'esnext', rollupOptions: { input: 'response-preview/index.html' } },
  appType: 'mpa',
  server:{host:'127.0.0.1',port:5184,strictPort:true},
})
