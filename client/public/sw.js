/* Push-only worker. No fetch event, CacheStorage, offline copies or access to
 * authenticated notes. Data remains server-side; notifications are generic. */
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('push',event=>{
 let tag='hepi-note-reminder';
 // Ignore all non-tag payload fields, even on malformed data.
 try{
  const value=event.data?.json();
  if(typeof value?.tag==='string'&&/^hepi-note-reminder-[a-f0-9]{24}$/.test(value.tag))tag=value.tag;
 }catch{}
 event.waitUntil(self.registration.showNotification('Hepi Note',{
  body:'Bạn có một lời nhắc ghi chú.',
  icon:'/icons/note-192.png',badge:'/icons/note-192.png',
  tag,renotify:false
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const target=new URL(self.registration.scope);
  // Never navigate to a URL received from a push payload.
  for(const client of await self.clients.matchAll({type:'window',includeUncontrolled:true})){
   const url=new URL(client.url);
   if(url.origin===target.origin&&url.pathname.startsWith(target.pathname)&&'focus' in client){
    await client.focus();return;
   }
  }
  await self.clients.openWindow(target.href);
 })());
});
