import mongoose from 'mongoose';
const {Schema}=mongoose,oid=Schema.Types.ObjectId,opts={versionKey:false};
export const userDto=u=>({id:String(u._id),username:u.username});
export function createModels(connection){
 const model=(name,schema)=>connection.models[name]??connection.model(name,schema);
 const user=new Schema({username:{type:String,required:true},usernameKey:{type:String,required:true,unique:true},salt:{type:String,required:true,select:false},passwordHash:{type:String,required:true,select:false},createdAt:{type:Date,required:true},habitRevision:{type:Number,default:0,required:true},habitSchema:{type:Number,default:1,enum:[1,2]}}, {...opts,collection:'hepi_habit_users'});
 const session=new Schema({tokenHash:{type:String,required:true,unique:true},ownerId:{type:oid,required:true,index:true},createdAt:{type:Date,required:true},expiresAt:{type:Date,required:true}}, {...opts,collection:'hepi_habit_sessions'});session.index({expiresAt:1},{expireAfterSeconds:0});
 const habit=new Schema({ownerId:{type:oid,required:true},habitId:{type:String,required:true},order:{type:Number,required:true},data:{type:Schema.Types.Mixed,required:true}},{...opts,collection:'hepi_habit_habits'});habit.index({ownerId:1,habitId:1},{unique:true});habit.index({ownerId:1,order:1});
 const checkIn=new Schema({ownerId:{type:oid,required:true},habitId:{type:String,required:true},dateKey:{type:String,required:true},value:{type:Number,required:true},skipped:{type:Boolean,default:false}},{...opts,collection:'hepi_habit_checkins'});checkIn.index({ownerId:1,habitId:1,dateKey:1},{unique:true});checkIn.index({ownerId:1,dateKey:1});
 const operation=new Schema({ownerId:{type:oid,required:true},opId:{type:String,required:true},hash:{type:String,required:true},createdAt:{type:Date,required:true}},{...opts,collection:'hepi_habit_operations'});operation.index({ownerId:1,opId:1},{unique:true});operation.index({createdAt:1},{expireAfterSeconds:370*86400});
 return {User:model('HepiHabitUser',user),Session:model('HepiHabitSession',session),Habit:model('HepiHabitHabit',habit),CheckIn:model('HepiHabitCheckIn',checkIn),Operation:model('HepiHabitOperation',operation)};
}
export async function initModels(models){await Promise.all(Object.values(models).map(async m=>{await m.init();await m.createIndexes()}))}
