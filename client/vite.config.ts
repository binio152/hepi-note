import {defineConfig} from 'vite';
const target=process.env.NOTE_API_TARGET||'http://127.0.0.1:3001';
const proxy={'/api':{target,changeOrigin:false}};
export default defineConfig({server:{port:5173,strictPort:true,proxy},preview:{port:4173,strictPort:true,proxy}});
