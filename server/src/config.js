function origin(value,label="CLIENT_ORIGIN"){
 if(!value)return null;
 let url;try{url=new URL(value)}catch{throw Error(label+" phải là địa chỉ http/https hợp lệ.")}
 if(!["http:","https:"].includes(url.protocol)||url.username||url.password||url.pathname!=="/"||url.search||url.hash)throw Error(label+" chỉ gồm giao thức và host.");
 return url.origin;
}
export function readConfig(env=process.env){
 const mongoUri=env.MONGODB_URI?.trim();
 if(!mongoUri||!/^mongodb(?:\+srv)?:\/\//.test(mongoUri)||mongoUri.includes("YOUR_"))throw Error("Cần cấu hình MONGODB_URI trong .env.");
 const port=Number(env.PORT||3001);
 if(!Number.isInteger(port)||port<1||port>65535)throw Error("PORT không hợp lệ.");
 const production=env.NODE_ENV==="production";
 const trustProxy=env.TRUST_PROXY===undefined||env.TRUST_PROXY==="0"?false:env.TRUST_PROXY==="1"?1:null;
 if(trustProxy===null)throw Error("TRUST_PROXY chỉ chấp nhận 0 hoặc 1.");
 const cloudinaryUrl=env.CLOUDINARY_URL?.trim()||null;
 return {mongoUri,port,clientOrigin:origin(env.CLIENT_ORIGIN||(production?"":"http://localhost:5173")),production,trustProxy,vapidPublicKey:env.VAPID_PUBLIC_KEY?.trim()||null,vapidPrivateKey:env.VAPID_PRIVATE_KEY?.trim()||null,vapidSubject:env.VAPID_SUBJECT?.trim()||null,cloudinaryUrl:cloudinaryUrl&&!cloudinaryUrl.includes("YOUR_")?cloudinaryUrl:null};
}

export function readSharedConfig(env=process.env){
 const common=readConfig(env);
 const noteOrigin=origin(env.NOTE_CLIENT_ORIGIN??env.CLIENT_ORIGIN??(common.production?"":"http://localhost:5173"),"NOTE_CLIENT_ORIGIN");
 const dailyOrigin=origin(env.DAILY_CLIENT_ORIGIN??(common.production?"":"http://localhost:5174"),"DAILY_CLIENT_ORIGIN");
 let habitOrigin=null,habitConfigError=false;
 // Production Habit origin is the verified deployment. An explicit empty
 // HABIT_CLIENT_ORIGIN disables Habit; a configured origin overrides it.
 // Non-production remains opt-in, so test/development never connects by default.
 try{habitOrigin=origin(env.HABIT_CLIENT_ORIGIN??(common.production?"https://hepi-habit.vercel.app":""),"HABIT_CLIENT_ORIGIN")}catch{habitConfigError=true;}
 // Explicit distinct database names regardless of URI database path.
 // Shared production only accepts its own configured frontend Origin.
 return {...common,note:{...common,clientOrigin:noteOrigin,allowSameOrigin:!common.production},daily:{...common,clientOrigin:dailyOrigin,allowSameOrigin:!common.production},habit:{...common,clientOrigin:habitOrigin,allowSameOrigin:!common.production,enabled:!!habitOrigin,configError:habitConfigError},noteDb:"hepi_note",dailyDb:"hepi_daily",habitDb:"hepi_habit"};
}
