import {run} from './server.mjs'
for(const k of ['WORKER_SECRET','SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY','OWNER_EMAIL']){
 if(!process.env[k])throw Error('Configure '+k)
}
const worker=await run()
for(const sig of ['SIGTERM','SIGINT'])process.once(sig,async()=>{try{await worker.close()}finally{process.exit()}})
