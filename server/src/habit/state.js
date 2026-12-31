import {createHash} from 'node:crypto';
import {HttpError} from '../daily/errors.js';
import {localDate,validState,key} from './model.js';
import {applyOperation,validOperation} from './operations.js';
import {transaction} from '../daily/models.js';
const timezone='Asia/Ho_Chi_Minh';
function sortJson(value){if(Array.isArray(value))return value.map(sortJson);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,sortJson(value[k])]));return value}
const digest=op=>createHash('sha256').update(JSON.stringify(sortJson(op))).digest('hex');
export function createStateService(models,connection,now=()=>new Date()){
 async function snapshot(ownerId,session){
  const user=await models.User.findById(ownerId).select({habitRevision:1,habitSchema:1}).session(session).lean();if(!user)throw new HttpError(401,'auth_required','Vui lòng đăng nhập.');
  const habits=await models.Habit.find({ownerId}).sort({order:1,habitId:1}).select({data:1}).session(session).lean();
  const rows=await models.CheckIn.find({ownerId}).select({habitId:1,dateKey:1,value:1,skipped:1,_id:0}).session(session).lean();
  const state={schema:user.habitSchema??1,timezone,rev:user.habitRevision??0,habits:habits.map(x=>x.data),checkIns:Object.fromEntries(rows.map(x=>[key(x.habitId,x.dateKey),{value:x.value,...(x.skipped?{skipped:true}:{})}]))};
  if(!validState(state))throw new HttpError(500,'invalid_state','Dữ liệu chưa thể đọc an toàn.');
  return state;
 }
 async function get(req,res){const state=await transaction(connection,session=>snapshot(req.habitUser.id,session));res.json({state})}
 async function operate(req,res){
  const body=req.body;
  if(!body||Array.isArray(body)||Object.keys(body).some(k=>k!=='baseRev'&&k!=='op')||!Number.isSafeInteger(body.baseRev)||body.baseRev<0||!validOperation(body.op))throw new HttpError(400,'invalid_operation','Thao tác không hợp lệ.');
  const ownerId=req.habitUser.id,op=body.op,hash=digest(op);
  const result=await transaction(connection,async session=>{
   const existing=await models.Operation.findOne({ownerId,opId:op.opId}).session(session).lean();
   const current=await snapshot(ownerId,session);
   if(existing){if(existing.hash!==hash)throw new HttpError(409,'operation_id_reused','Mã thao tác đã được dùng cho nội dung khác.');return {state:current,duplicate:true}}
   if(body.baseRev!==current.rev)return {state:current,conflict:true};
   let next;
   try{next=applyOperation(current,op,localDate(timezone,now()));if(!validState(next))throw new Error('Dữ liệu mới không hợp lệ.')}
   catch(error){throw new HttpError(400,'invalid_operation',error instanceof Error?error.message:'Thao tác không hợp lệ.')}
   const updated=await models.User.updateOne({_id:ownerId,habitRevision:current.rev},{$inc:{habitRevision:1},$set:{habitSchema:next.schema}},{session});
   if(updated.matchedCount!==1)throw new HttpError(409,'revision_conflict','Dữ liệu đã thay đổi.');
   if(op.kind==='record'){
    const val=next.checkIns[key(op.id,op.day)],filter={ownerId,habitId:op.id,dateKey:op.day};
    if(val)await models.CheckIn.updateOne(filter,{$set:{value:val.value,skipped:!!val.skipped}},{upsert:true,session});else await models.CheckIn.deleteOne(filter,{session});
   }else if(op.kind==='purge'){
    await models.CheckIn.deleteMany({ownerId,habitId:op.id},{session});await models.Habit.deleteOne({ownerId,habitId:op.id},{session});
   }else{
    const habit=next.habits.find(h=>h.id===op.id);if(!habit)throw new HttpError(400,'invalid_habit','Không tìm thấy thói quen.');
    if(op.kind==='create')await models.Habit.create([{ownerId,habitId:op.id,order:next.rev,data:habit}],{session});
    else await models.Habit.updateOne({ownerId,habitId:op.id},{$set:{data:habit}},{session});
   }
   await models.Operation.create([{ownerId,opId:op.opId,hash,createdAt:now()}],{session});
   return {state:next,duplicate:false};
  });
  if(result.conflict)return res.status(409).json({error:{code:'revision_conflict',message:'Dữ liệu đã thay đổi trên thiết bị khác.'},state:result.state});
  res.json(result);
 }
 return {get,operate};
}
