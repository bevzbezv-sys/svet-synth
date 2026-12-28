import { cp } from 'fs/promises'

await Bun.build({
  entrypoints: ['./src/index.html'],
  outdir: './dist',
  minify: true,
  target: 'browser'
})

// Сэмплы загружаются в браузере по адресу, поэтому кладём их рядом со сборкой
await cp('./src/samples', './dist/samples', { recursive: true })
