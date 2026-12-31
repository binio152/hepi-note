import express from 'express';
import {HttpError,errorHandler} from '../daily/errors.js';
import {createModels,initModels} from './models.js';
import {createAuth} from './auth.js';
import {createStateService} from './state.js';
function sameOrigin(req,origin){try{return new URL(req.protocol+'://'+req.get('host')).origin===origin}catch{return false}}
function originGuard(config){return(req,res,next)=>{
 const origin=req.get('origin'),allowed=typeof origin==='string'&&origin!=='null'&&(origin===config.clientOrigin||(config.allowSameOrigin!==false&&sameOrigin(req,origin)));
 res.vary('Origin');
 if(origin&&!allowed)return next(new HttpError(403,'origin_not_allowed','Nguồn yêu cầu không được phép.'));
 if(allowed)res.set({'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Content-Type, X-Hepi-Account','Access-Control-Max-Age':'600'});
 if(req.method==='OPTIONS')return res.sendStatus(204);
 if(!['GET','HEAD'].includes(req.method)&&!allowed)return next(new HttpError(403,'origin_required','Yêu cầu cần nguồn hợp lệ.'));
 next();
}}
export async function createHabitApp({connection,config,now=()=>new Date()}){
 const models=createModels(connection);await initModels(models);
 const auth=createAuth(models,config,now),state=createStateService(models,connection,now);
 const app=express();app.disable('x-powered-by');app.disable('etag');app.set('trust proxy',config.trustProxy??false);app.locals.models=models;
 app.use((_req,res,next)=>{res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'same-origin','Permissions-Policy':'camera=(), microphone=(), geolocation=()'});next()});
 app.use(originGuard(config));
 app.get('/health',(_req,res)=>res.status(connection.readyState===1?200:503).json({ok:connection.readyState===1}));
 app.get('/auth/me',auth.me);
 app.post('/auth/register',express.json({limit:'16kb'}),auth.register);
 app.post('/auth/login',express.json({limit:'16kb'}),auth.login);
 const accountGuard=(req,_res,next)=>{if(req.get('X-Hepi-Account')!==req.habitUser.id)return next(new HttpError(401,'account_mismatch','Phiên đăng nhập không khớp tài khoản trên thiết bị.'));next()};
 app.post('/auth/logout',auth.requireUser,accountGuard,auth.logout);
 app.use(auth.requireUser,accountGuard);
 app.get('/state',state.get);
 app.post('/operations',express.json({limit:'32kb'}),state.operate);
 app.use((_req,_res,next)=>next(new HttpError(404,'not_found','Không tìm thấy đường dẫn.')));
 app.use(errorHandler);return app;
}
