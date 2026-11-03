import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
export default defineConfig({root:'web',plugins:[react()],build:{outDir:'../platform-dist',emptyOutDir:true},resolve:{alias:{three:resolve(import.meta.dirname,'dist/vendor/three/three.module.js')}},server:{hmr:false}});
