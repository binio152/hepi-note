import {randomBytes,createHash,scrypt as cryptoScrypt,timingSafeEqual} from "node:crypto";
import {promisify} from "node:util";
import {HttpError,duplicate} from "./errors.js";
import {object,keys,username,password} from "./validation.js";
import {userDto} from "./models.js";
const scrypt=promisify(cryptoScrypt);
const SESSION_MS=30*24*60*60*1000;
const COOKIE="hepi_note_session";
const WINDOW_MS=15*60*1000;
const DUMMY_SALT="00".repeat(32);
const tokenHash=token=>createHash("sha256").update(token).digest("hex");
async function hashPassword(password,salt){
 const derived=await scrypt(password,Buffer.from(salt,"hex"),64,{N:32768,r:8,p:1,maxmem:64*1024*1024});
 return Buffer.from(derived);
}
function parseToken(req){
 const raw=req.get("cookie");if(!raw)return null;
 const matches=raw.split(";").map(x=>x.trim()).filter(x=>x.startsWith(COOKIE+"="));
 if(matches.length!==1)return null;
 const token=matches[0].slice(COOKIE.length+1);
 return /^[A-Za-z0-9_-]{43}$/.test(token)?token:null;
}
/** Bounded process-local limiter. Trusted proxy configuration controls req.ip;
 * never derive client identity directly from untrusted X-Forwarded-For. */
function makeLimiter(now){
 const buckets=new Map();
 function hit(key,max){
  const t=now().getTime();
  if(buckets.size>5_000){for(const [k,v] of buckets)if(v.expires<=t)buckets.delete(k)}
  if(buckets.size>10_000){for(const k of buckets.keys()){buckets.delete(k);if(buckets.size<=8_000)break}}
  const current=buckets.get(key);
  if(current&&current.expires>t){
   if(current.count>=max)return Math.max(1,Math.ceil((current.expires-t)/1000));
   current.count++;return 0;
  }
  buckets.set(key,{count:1,expires:t+WINDOW_MS});return 0;
 }
 return (req,res,key)=>{
  const delay=Math.max(hit("ip:"+(req.ip||"unknown"),60),hit("username:"+key,12));
  if(delay){res.set("Retry-After",String(delay));throw new HttpError(429,"auth_rate_limited","Quá nhiều lần đăng nhập. Vui lòng thử lại sau.")}
 };
}
export function createAuth(models,config,now=()=>new Date(),{onEndSession=async()=>{}}={}){
 const cookieOptions={httpOnly:true,sameSite:"lax",secure:!!config.production,path:"/api"};
 const rateLimit=makeLimiter(now);
 async function lookup(req){
  const token=parseToken(req);if(!token)return null;
  const session=await models.Session.findOne({tokenHash:tokenHash(token),expiresAt:{$gt:now()}}).select({ownerId:1}).lean().exec();
  if(!session)return null;
  const user=await models.User.findById(session.ownerId).select({username:1}).lean().exec();
  return user?{user:userDto(user),sessionId:String(session._id)}:null;
 }
 async function endSessionToken(token){
  const removed=await models.Session.findOneAndDelete({tokenHash:tokenHash(token)}).select({_id:1}).lean().exec();
  if(removed){try{await onEndSession(String(removed._id))}catch{}}
 }
 async function startSession(req,res,user){
  const token=randomBytes(32).toString("base64url"),createdAt=now(),expiresAt=new Date(createdAt.getTime()+SESSION_MS);
  await models.Session.create({ownerId:user._id,tokenHash:tokenHash(token),createdAt,expiresAt});
  const prior=parseToken(req);
  if(prior)await endSessionToken(prior).catch(()=>{});
  res.cookie(COOKIE,token,{...cookieOptions,maxAge:SESSION_MS});
  return userDto(user);
 }
 async function register(req,res){
  const value=keys(object(req.body),["username","password"]);
  const {name,key}=username(value.username),secret=password(value.password,true);
  rateLimit(req,res,key);
  const salt=randomBytes(32).toString("hex"),passwordHash=(await hashPassword(secret,salt)).toString("hex");
  let user;
  try{user=await models.User.create({username:name,usernameKey:key,salt,passwordHash,createdAt:now()})}
  catch(error){if(duplicate(error))throw new HttpError(409,"username_taken","Tên đăng nhập đã được sử dụng.");throw error}
  res.status(201).json({user:await startSession(req,res,user)});
 }
 async function login(req,res){
  const value=keys(object(req.body),["username","password"]);
  const {key}=username(value.username),secret=password(value.password);
  rateLimit(req,res,key);
  const user=await models.User.findOne({usernameKey:key}).select("+salt +passwordHash").lean().exec();
  // Run scrypt for both existing and nonexistent usernames; never expose which
  // credential failed. Use a dummy salt for missing accounts.
  const actual=await hashPassword(secret,user?.salt||DUMMY_SALT);
  const expected=user&&typeof user.passwordHash==="string"&&/^[0-9a-f]{128}$/i.test(user.passwordHash)?Buffer.from(user.passwordHash,"hex"):Buffer.alloc(64);
  if(!timingSafeEqual(actual,expected)||!user)throw new HttpError(401,"invalid_credentials","Tên đăng nhập hoặc mật khẩu không đúng.");
  res.json({user:await startSession(req,res,user)});
 }
 async function me(req,res){
  const session=await lookup(req);
  if(!session&&parseToken(req))res.clearCookie(COOKIE,cookieOptions);
  res.json({user:session?.user??null});
 }
 async function logout(req,res){
  const token=parseToken(req);if(token)await endSessionToken(token);
  res.clearCookie(COOKIE,cookieOptions);res.json({ok:true});
 }
 async function requireUser(req,_res,next){
  try{
   const session=await lookup(req);
   if(!session)throw new HttpError(401,"auth_required","Vui lòng đăng nhập.");
   req.noteUser=session.user;req.noteSessionId=session.sessionId;next();
  }catch(error){next(error)}
 }
 return {register,login,logout,me,requireUser};
}
