import {createClient} from 'npm:@supabase/supabase-js@2.49.4';
import {verifyWebhook} from '../_shared/core.mjs';
Deno.serve(async req=>{
 if(req.method!=='POST')return new Response('POST required',{status:405});
 const raw=await req.text();if(raw.length>262144)return new Response('Too large',{status:413});
 if(!await verifyWebhook(raw,req.headers,Deno.env.get('RESEND_WEBHOOK_SECRET')))return new Response('Invalid signature',{status:401});
 try{const event=JSON.parse(raw);if(!event?.data?.email_id||!event?.created_at||!event?.type)return new Response('Invalid payload',{status:400});
 const c=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
 const {error}=await c.rpc('service_webhook',{p_event:req.headers.get('svix-id'),p_message:event.data.email_id,p_type:event.type,p_at:event.created_at});
 return new Response(error?'Database error':'OK',{status:error?500:200});}catch{return new Response('Invalid payload',{status:400});}
});