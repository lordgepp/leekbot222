import fs from 'node:fs'
import {feature,patterns,plan,candles,analyze,liveSignal} from './worker/index.js'
import {pathToFileURL} from 'node:url'
export function page(){
 const code=fs.readFileSync('worker/index.js','utf8').split('async function get(')[0]
 const shared=code+[feature,patterns,plan,candles,analyze,liveSignal].map(fn=>fn.toString()).join('\n')
 const setup=fs.readFileSync('setup.js','utf8')
 return fs.readFileSync('page.html','utf8').replace('TREE_WEBP',fs.readFileSync('tree.webp').toString('base64')).replace('/*setup*/',()=>'{\n'+shared+'\n'+setup+'\n}')
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)fs.appendFileSync('dist/server/index.js','\nconst PAGE='+JSON.stringify(page())+';')
