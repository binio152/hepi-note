import mongoose from 'mongoose';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {createSharedApp} from '../src/shared.js';
import {readSharedConfig} from '../src/config.js';
const mongo=await MongoMemoryReplSet.create({binary:{version:'7.0.24',downloadDir:process.env.MONGOMS_DOWNLOAD_DIR||'/tmp/hepi-habit-mongo'},replSet:{count:1,storageEngine:'wiredTiger'},instanceOpts:[{launchTimeout:60000,args:['--nounixsocket','--setParameter','diagnosticDataCollectionEnabled=false']}]});
const note=await mongoose.createConnection(mongo.getUri('hepi_note')).asPromise(),daily=note.useDb('hepi_daily',{useCache:true}),habit=note.useDb('hepi_habit',{useCache:true});
const config=readSharedConfig({MONGODB_URI:mongo.getUri(),NODE_ENV:'development',NOTE_CLIENT_ORIGIN:'http://localhost:5173',DAILY_CLIENT_ORIGIN:'http://localhost:5174',HABIT_CLIENT_ORIGIN:'http://127.0.0.1:4177'});
const app=await createSharedApp({noteConnection:note,dailyConnection:daily,habitConnection:habit,config});const server=app.listen(3001,'127.0.0.1',()=>console.log('QA BACKEND READY'));
let stopped=false;async function stop(){if(stopped)return;stopped=true;await app.locals.pushStop();await new Promise(r=>server.close(r));await note.close();await mongo.stop();}
process.on('SIGTERM',()=>void stop());process.on('SIGINT',()=>void stop());
