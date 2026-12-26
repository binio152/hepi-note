/** Safe protocol errors. Never serialize raw database/provider exceptions. */
export class HttpError extends Error {
  constructor(status,code,message){super(message);this.name="HttpError";this.status=status;this.code=code}
}
export const invalid=(message="Dữ liệu không hợp lệ.")=>{throw new HttpError(400,"invalid_data",message)};
export const notFound=(message="Không tìm thấy dữ liệu.")=>{throw new HttpError(404,"not_found",message)};
export const conflict=(message="Dữ liệu đã thay đổi. Hãy tải lại rồi thử lại.",code="revision_conflict")=>{throw new HttpError(409,code,message)};
export const duplicate=error=>!!error&&typeof error==="object"&&error.code===11000;
export function errorHandler(error,_req,res,_next){
  if(res.headersSent){res.end();return}
  let status=500,code="internal_error",message="Không thể hoàn thành yêu cầu. Hãy thử lại.";
  if(error instanceof HttpError){({status,code,message}=error)}
  else if(error?.type==="entity.too.large"||error?.status===413){status=413;code="payload_too_large";message="Dữ liệu vượt quá giới hạn."}
  else if(error?.type==="entity.parse.failed"){status=400;code="invalid_json";message="JSON không hợp lệ."}
  else if(duplicate(error)){status=409;code="duplicate";message="Dữ liệu này đã tồn tại."}
  // Do not log raw request bodies, URLs, provider secrets, or Mongo credentials.
  if(status>=500&&!(error instanceof HttpError))console.warn("Hepi Daily: unexpected request failure");
  res.status(status).json({error:{code,message},message});
}
