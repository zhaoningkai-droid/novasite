import {defineConfig} from 'vite'
export default defineConfig({
  esbuild:{jsx:'automatic'},
  server:{host:'127.0.0.1',port:4180,strictPort:true,proxy:{'/api/workspace':'http://127.0.0.1:4181','/__test':'http://127.0.0.1:4181'}},
})
