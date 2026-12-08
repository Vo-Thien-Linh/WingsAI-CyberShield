import { vi } from 'vitest';

export const viewer={id:'a0000000-0000-0000-0000-000000000001',name:'Nguyễn An',full_name:'Nguyễn An',username:'nguyen.an',email:'an@example.com',role:'USER',status:'active',avatar:'/avatar.png',avatar_url:'/avatar.png',trust_score:100,settings:{language:'vi',theme:'light'}};
export const author={id:'a0000000-0000-0000-0000-000000000002',name:'Lê Bình',full_name:'Lê Bình',username:'le.binh',email:'binh@example.com',avatar:'/binh.png',avatar_url:'/binh.png',role:'USER',status:'active'};
export const post={id:'101',content:'Bài viết kiểm thử #WINGS',author,privacy:'public',createdAt:'Vừa xong',createdAtIso:'2026-12-07T10:00:00Z',comments:[],reactionCounts:{like:1,love:0,haha:0,wow:0,sad:0,angry:0},totalReactions:1,likesCount:1,commentsCount:0,sharesCount:0,aiStatus:{label:'Normal',confidence:0.98},imageModeration:null};
export class TestSocket extends EventTarget {
  static OPEN=1;static CONNECTING=0;static instances=[];
  readyState=1;send=vi.fn();close=vi.fn();
  constructor(url){super();this.url=url;TestSocket.instances.push(this);}
  emit(type,data){const event=type==='message'?new MessageEvent(type,{data:JSON.stringify(data)}):new Event(type);this.dispatchEvent(event);this[`on${type}`]?.(event);}
}
export function installBrowserFixtures(user=viewer){
  localStorage.clear();sessionStorage.clear();TestSocket.instances=[];
  if(user){localStorage.setItem('nexussocial_token',`header.${btoa(JSON.stringify({sub:user.id,exp:Date.now()/1000+3600}))}.sig`);localStorage.setItem('nexussocial_current_user',JSON.stringify(user));}
  vi.stubGlobal('WebSocket',TestSocket);vi.stubGlobal('EventSource',TestSocket);
  vi.stubGlobal('ResizeObserver',class{observe(){} unobserve(){} disconnect(){}});
  vi.stubGlobal('IntersectionObserver',class{observe(){} unobserve(){} disconnect(){}});
  vi.spyOn(window,'scrollTo').mockImplementation(()=>{});
  Element.prototype.scrollIntoView=vi.fn();Element.prototype.scrollBy=vi.fn();Element.prototype.scrollTo=vi.fn();
  vi.stubGlobal('fetch',vi.fn(async(input,options={})=>{
    const url=new URL(String(input),'http://localhost');const path=url.pathname;
    let body={success:true,data:[]};
    if(path.endsWith('/auth/me'))body=user;
    else if(path.endsWith('/health'))body={status:'UP'};
    else if(path==='/api/posts')body={success:true,data:[post]};
    else if(path==='/api/posts/101')body={success:true,data:post};
    else if(path.endsWith('/profile'))body={success:true,data:user||viewer};
    else if(path.endsWith('/trust-history'))body={success:true,data:{trustScore:100,tier:'good',logs:[]}};
    else if(path.startsWith('/api/users')&&!path.endsWith('/posts')&&!path.endsWith('/friends'))body={success:true,data:[user||viewer,author],pagination:{total:2,totalPages:1,limit:10}};
    else if(path==='/api/v1/settings'||path==='/api/settings')body={...viewer,ai_shield_enabled:true,ai_sensitivity:'high',post_default_privacy:'public',notify_likes:true,notify_comments:true,notify_friend_requests:true,notify_ai_warnings:true,sound_enabled:true,theme:'light',language:'vi'};
    else if(path==='/api/notifications')body={success:true,data:[{id:201,type:'like',recipientId:viewer.id,user:author,content:'đã thích bài viết của bạn',isRead:false,targetPost:{id:'101',contentSnippet:post.content}}],unreadCount:1};
    else if(path.includes('/notifications/unread-count'))body={success:true,unreadCount:1};
    else if(path==='/api/hashtags/trending')body={success:true,data:[{tag:'WINGS',postCount:2}]};
    else if(path.includes('/friends/')){
      if(path.endsWith('/status/'+author.id))body={status:'friends'};
      else if(path.includes('follow-status'))body={is_following:true,followers_count:2,following_count:1};
      else if(path.endsWith('/following'))body=[author.id];
      else body=[];
    }
    else if(path==='/api/v1/messages/conversations'||path==='/api/v1/livestreams')body=[];
    else if(path==='/api/v1/messages/users/online-status')body={};
    else if(path==='/api/search')body={users:[],posts:[]};
    if(options.method==='DELETE')body={success:true};
    return {ok:true,status:200,json:async()=>body,text:async()=>JSON.stringify(body)};
  }));
}
