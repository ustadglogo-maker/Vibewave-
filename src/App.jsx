import { createContext, useContext, useEffect, useMemo, useState, useRef } from 'react'
import { Link, NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import { signUpWithEmail, signInWithEmail, verifyEmailSignup, resendSignupEmail, requestPasswordReset, updateAccountPassword, signOut, sendPhoneOtp, verifyPhoneOtp, verifyAdminAccess, enrollAdminTotp, verifyTotp } from './lib/auth'
import { supabase } from './lib/supabase'
import { firebaseAuth } from './lib/firebase'
import { cloudflareApi, cloudflarePublicReadsEnabled } from './lib/cloudflare'
import { COUNTRIES, getSelectedCountry, normalizePhoneForCountry } from './lib/countries'
import { Activity, AudioLines, Bell, CheckCircle2, ChevronRight, CircleUserRound, Clapperboard, Coins, Compass, CreditCard, Crown, Download, Flag, Globe2, Headphones, Heart, Home, ImagePlus, Lock, Menu, MessageCircle, Mic, Music2, Pause, Play, Plus, Radio, Scissors, Search, Settings, ShieldCheck, SkipForward, Sparkles, Sticker, Trash2, TrendingUp, Upload, Video, Volume2, Wallet, WandSparkles, X, Zap } from 'lucide-react'

const PlayerContext = createContext(null)
const purple = '#6D28D9'
const VIBEWAVE_AUTH_REDIRECT = typeof window !== 'undefined' ? `${window.location.origin}/auth` : '/auth'
const appLinks = [
  ['/app','Home',Home],['/app/live','Live',Video],['/app/create','Create',Plus],['/app/files','My Files',Download],['/app/radio','Radio',Radio],['/app/chat','Chat',MessageCircle],['/app/interactions','Engage',Heart],['/app/replays','Replays',Play],['/app/support','Support',Coins],['/app/wallet','Wallet',Wallet],['/app/earnings','Earnings',TrendingUp],['/app/referrals','Referrals',Globe2],['/app/profile','Profile',CircleUserRound],['/app/settings','Settings',Settings]
]
const adminLinks = ['Dashboard','AI Control Center','Approvals Center','Approval Settings','Appeals','Admin Wallet','Data Earnings','Worldwide Withdrawals','Safety Center','Monetization Settings','Monetization Applications','User Management','Video Management','Comment Moderation','Radio Management','Templates','Music Library','Ads','Subscription','Finance','Verification','Live','Workers','Integrations Hub','Security Center','Feature Control','App Updates','Maintenance Mode','Backup','App Health','Company Settings']
const titles = {
  '/app/create':'Create something worth sharing','/app/templates':'Templates & effects','/app/radio':'Radio for every mood','/app/live':'Go live. Bring people together.','/app/chat':'Your conversations','/app/wallet':'Your wallet','/app/data':'Stay connected','/app/earnings':'Creator earnings','/app/referrals':'Grow the VibeWave community','/app/profile':'Your creator space','/app/subscription':'Choose your VibeWave plan','/app/verification':'Get verified','/app/monetization':'Creator monetization','/app/settings':'Settings & privacy','/app/how-it-works':'How VibeWave works','/admin':'VibeWave command centre','/worker':'Worker workspace','/auth':'Welcome to VibeWave'
}
function Brand(){return <Link to="/" className="flex items-center gap-2 font-black tracking-tight text-xl"><span className="grid h-9 w-9 place-items-center rounded-xl bg-wave-purple text-wave-gold"><AudioLines size={21}/></span><span>Vibe<span className="gold">Wave</span></span></Link>}
function Header(){const [open,setOpen]=useState(false);return <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0A0A0A]/90 backdrop-blur-xl"><div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3"><Brand/><nav className="hidden items-center gap-6 text-sm text-zinc-300 md:flex"><a href="/#features">Features</a><a href="/#how">How it works</a><a href="/#safety">Safety</a><a href="/#pricing">Pricing</a></nav><div className="hidden gap-3 md:flex"><Link className="rounded-full border border-white/15 px-4 py-2 text-sm" to="/auth">Log in</Link><Link className="btn-primary text-sm" to="/app">Open VibeWave</Link></div><button className="md:hidden" onClick={()=>setOpen(!open)} aria-label="Toggle menu">{open?<X/>:<Menu/>}</button></div>{open&&<div className="grid gap-3 border-t border-white/10 px-4 py-4 md:hidden"><a href="/#features">Features</a><a href="/#pricing">Pricing</a><Link to="/auth">Log in / Register</Link><Link to="/app">Open VibeWave</Link></div>}</header>}
function Footer(){
 const [settings,setSettings]=useState({});
 useEffect(()=>{if(cloudflarePublicReadsEnabled){cloudflareApi.getPublicSettings().then(payload=>setSettings(payload.settings||{})).catch(()=>{});return}supabase?.rpc('vw_public_platform_settings').then(({data,error})=>{if(!error&&data)setSettings(data)}).catch(()=>{})},[]);
 const support=settings.support_email?.email||'support@ustadgglobalservices.com';
 const companySite=settings.website?.company_site||'www.ustadgglobalservices.com';
 const appSite=settings.website?.app_site||'vibewave.app';
 const tagline=settings.brand?.tagline||'Watch. Listen. Create. Earn.';
 return <footer className="border-t border-white/10 px-4 pb-24 pt-12"><div className="mx-auto grid max-w-7xl gap-10 sm:grid-cols-2 lg:grid-cols-4"><div><Brand/><p className="muted mt-4 max-w-xs text-sm">VibeWave is proudly owned and operated by USTADg Global Services. {tagline}</p></div><div><b>Explore</b><div className="mt-4 grid gap-3 text-sm muted"><Link to="/app">Open VibeWave</Link><Link to="/app/radio">Radio</Link><Link to="/app/live">Go Live</Link><Link to="/app/how-it-works">How it works</Link></div></div><div><b>Company & policies</b><div className="mt-4 grid gap-3 text-sm muted"><Link to="/about">About USTADg Global Services</Link><Link to="/privacy">Privacy Policy</Link><Link to="/terms">Terms of Service</Link><Link to="/guidelines">Community Guidelines</Link><a href={`mailto:${support}`}>Contact support</a></div></div><div><b>Get in touch</b><p className="muted mt-4 text-sm">Support and enquiries</p><a className="mt-2 inline-block text-sm text-purple-300" href={`mailto:${support}`}>{support}</a><p className="muted mt-5 text-xs">{companySite}<br/>{appSite}</p></div></div><div className="mx-auto mt-10 max-w-7xl border-t border-white/10 pt-6 text-xs muted">© 2026 USTADg Global Services. All Rights Reserved.</div></footer>
}
function HomePage(){return <><Header/><main><section className="relative overflow-hidden"><div className="pointer-events-none absolute -right-24 top-0 h-96 w-96 rounded-full bg-purple-700/20 blur-3xl"/><div className="mx-auto max-w-7xl px-4 py-20 md:py-28"><div className="max-w-3xl"><div className="mb-5 inline-flex items-center gap-2 rounded-full border border-purple-400/30 bg-purple-500/10 px-3 py-2 text-xs text-purple-200"><Sparkles size={14}/> USTADg Global Services</div><h1 className="text-5xl font-black leading-[1.04] tracking-tight sm:text-7xl">VibeWave — <span className="text-purple-400">your world,</span> your wave.</h1><p className="gold mt-5 text-lg font-bold">Watch. Listen. Create. Earn.</p><p className="muted mt-5 max-w-2xl text-lg">A creative community for videos, photos and radio. Share your posts with the community and connect with creators worldwide.</p><div className="mt-8 flex flex-wrap gap-3"><Link className="btn-gold inline-flex items-center gap-2" to="/app">Open VibeWave <ChevronRight size={18}/></Link><Link className="rounded-full border border-white/20 px-5 py-3 font-semibold" to="/auth">Create account</Link></div></div></div></section><section className="bg-white/[.02] px-4 py-16"><div className="mx-auto grid max-w-7xl gap-4 sm:grid-cols-2 lg:grid-cols-3">{[['Videos & photos','Share original videos and photos with the community.',Video],['Radio','Listen to active stations after real stream URLs are configured.',Radio],['Creator safety','Our safety tools help keep the community respectful and welcoming.',ShieldCheck],['Creator profile','Build a profile and manage your account.',CircleUserRound],['Wallet ledger','View recorded account activity. No estimated or invented balances.',Wallet],['Live experiences','LiveKit streaming is not enabled until its secure media service is configured.',Activity]].map(([t,d,I])=><div className="panel p-6" key={t}><I className="gold" size={25}/><h3 className="mt-4 text-lg font-bold">{t}</h3><p className="muted mt-2 text-sm">{d}</p></div>)}</div></section><section className="mx-auto max-w-7xl px-4 py-16"><div className="panel p-7"><h2 className="text-2xl font-black">About VibeWave</h2><p className="muted mt-3 leading-7">VibeWave is proudly owned and operated by USTADg Global Services. A clean, safe, family-friendly platform. Watch videos, listen to radio, create and connect.</p><p className="muted mt-3 text-sm">VibeWave is built to help creators share, connect and grow in a welcoming community.</p><Link to="/about" className="mt-4 inline-flex text-sm text-purple-300">About the company <ChevronRight size={15}/></Link></div></section></main><Footer/></>}
function HeartIcon(){return <span className="text-xl text-pink-400">♥</span>}
function Stat({icon:Icon,title,text}){return <div className="flex items-center gap-4"><div className="grid h-12 w-12 place-items-center rounded-2xl bg-purple-500/15 text-purple-300"><Icon/></div><div><b>{title}</b><p className="muted text-sm">{text}</p></div></div>}
function SectionTitle({eyebrow,title}){return <div><p className="gold text-xs font-bold uppercase tracking-[.2em]">{eyebrow}</p><h2 className="mt-3 text-3xl font-black sm:text-4xl">{title}</h2></div>}
function AppShell({children}){const loc=useLocation();const [menu,setMenu]=useState(false);const [nowPlaying,setNowPlaying]=useState(null);const [currentUser,setCurrentUser]=useState(null);const [volume,setVolume]=useState(0.8);const audioRef=useRef(null);useEffect(()=>{const player=audioRef.current;if(!player)return;player.volume=volume;if(!nowPlaying?.stream_url){player.pause();player.removeAttribute('src');player.load();return}if(nowPlaying.paused){player.pause()}else{player.play().catch(()=>{})}},[nowPlaying?.stream_url,nowPlaying?.paused,volume]);const nextStation=async()=>{let data=[];if(cloudflarePublicReadsEnabled){const payload=await cloudflareApi.getRadioStations();data=payload.stations||[]}else{const result=await supabase.from('radio_stations').select('id,name,stream_url').eq('is_active',true).order('name');if(result.error)return;data=result.data||[]}if(!data.length)return;const index=data.findIndex(x=>x.id===nowPlaying?.id);const next=data[(index+1+data.length)%data.length];setNowPlaying({id:next.id,title:next.name,type:'Radio',stream_url:next.stream_url,paused:false})};useEffect(()=>{let active=true;if(supabase){supabase.auth.getSession().then(async({data})=>{const user=data.session?.user||null;if(!active)return;if(!user){setCurrentUser(null);return}const {data:status,error}=await supabase.rpc('vw_my_account_status');if(!active)return;if(!error&&status?.status&&status.status!=='active'){await supabase.auth.signOut();if(active)setCurrentUser(null);return}setCurrentUser(user)});const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>setCurrentUser(session?.user||null));return ()=>{active=false;subscription.unsubscribe()}}return ()=>{active=false}},[]);const logout=async()=>{try{await signOut();setCurrentUser(null);window.location.assign('/auth')}catch(err){alert(err.message||'Could not sign out.')}};return <PlayerContext.Provider value={{nowPlaying,setNowPlaying}}><div className="shell min-h-screen"><header className="sticky top-0 z-30 border-b border-white/10 bg-[#0A0A0A]/90 backdrop-blur-xl"><div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3"><div className="flex items-center gap-3"><button className="lg:hidden" onClick={()=>setMenu(!menu)} aria-label="Open navigation"><Menu/></button><Brand/></div><div className="hidden max-w-md flex-1 items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 md:flex"><Search size={16} className="muted"/><input className="w-full bg-transparent text-sm outline-none" placeholder="Search VibeWave"/></div><div className="flex items-center gap-3"><button aria-label="Notifications" className="muted" onClick={async()=>{try{const {data:{session}}=await supabase.auth.getSession();if(!session?.access_token){alert("Sign in to view your notifications.");return}const payload=await cloudflareApi.getMyNotifications({accessToken:session.access_token});const rows=payload.notifications||[];alert(rows.length?rows.map(n=>n.title+": "+n.message).join("\n\n"):"No notifications yet.")}catch(e){alert(e.message||"Could not load notifications.")}}}><Bell size={19}/></button>{currentUser?<><span className="hidden max-w-[150px] truncate text-xs muted sm:block">{currentUser.email}</span><button onClick={logout} className="rounded-full bg-white/10 px-3 py-2 text-xs">Sign out</button></>:<Link to="/auth" className="rounded-full bg-white/10 px-3 py-2 text-xs">Sign in</Link>}</div></div></header><div className="mx-auto flex max-w-7xl gap-5 px-3 py-5"><aside className={`fixed inset-y-0 left-0 z-40 w-72 border-r border-white/10 bg-[#100d16] p-4 pt-20 transition-transform lg:sticky lg:top-20 lg:block lg:h-[calc(100vh-6rem)] lg:w-60 lg:shrink-0 lg:translate-x-0 lg:rounded-2xl lg:border lg:pt-4 ${menu?'translate-x-0':'-translate-x-full'}`}><div className="mb-4 flex items-center justify-between lg:hidden"><b>Navigation</b><button onClick={()=>setMenu(false)}><X/></button></div><p className="muted mb-3 px-3 text-[10px] font-bold uppercase tracking-[.2em]">Workspace</p>{appLinks.map(([to,label,Icon])=><NavLink end={to==='/app'} onClick={()=>setMenu(false)} key={to} to={to} className={({isActive})=>`navlink mb-1 ${isActive?'active':''}`}><Icon size={18}/>{label}</NavLink>)}<div className="mt-6 border-t border-white/10 pt-5"><Link to="/app/how-it-works" className="navlink"><Sparkles size={18}/>How it works</Link><Link to="/admin" className="navlink"><ShieldCheck size={18}/>Admin</Link></div></aside>{menu&&<button aria-label="Close navigation overlay" onClick={()=>setMenu(false)} className="fixed inset-0 z-30 bg-black/60 lg:hidden"/>}<main className="min-w-0 flex-1">{children}</main></div>{nowPlaying&&<div className="fixed bottom-[66px] left-3 right-3 z-40 mx-auto flex max-w-2xl items-center justify-between rounded-2xl border border-purple-400/30 bg-[#171020] p-3 shadow-xl"><div className="flex min-w-0 items-center gap-3"><Radio className="shrink-0 text-wave-gold"/><div className="min-w-0"><b className="block truncate text-sm">{nowPlaying.title}</b><p className="muted text-[10px]">{nowPlaying.type} · {nowPlaying.paused?'Paused':'Now playing'}</p></div></div><div className="flex items-center gap-2"><button onClick={()=>setNowPlaying(v=>({...v,paused:!v.paused}))} aria-label={nowPlaying.paused?'Resume':'Pause'}>{nowPlaying.paused?<Play size={18}/>:<Pause size={18}/>}</button><button onClick={nextStation} aria-label="Next station"><SkipForward size={18}/></button><Volume2 size={16} className="hidden text-zinc-400 sm:block"/><input aria-label="Volume" type="range" min="0" max="1" step="0.05" value={volume} onChange={e=>setVolume(Number(e.target.value))} className="hidden w-16 accent-yellow-400 sm:block"/><button onClick={()=>setNowPlaying(null)} aria-label="Close player"><X size={18}/></button></div></div>}<audio ref={audioRef} src={nowPlaying?.stream_url||undefined} preload="none"/><nav className="fixed bottom-0 left-0 right-0 z-30 flex justify-around border-t border-white/10 bg-[#0c0a10]/95 px-2 py-3 backdrop-blur-xl lg:hidden">{[['/app','Home',Home],['/app/live','Live',Video],['/app/create','Create',Plus],['/app/radio','Radio',Radio],['/app/profile','Profile',CircleUserRound]].map(([to,t,I])=><Link key={to} to={to} className={`flex flex-col items-center gap-1 text-[10px] ${loc.pathname===to?'text-purple-300':'muted'}`}><I size={19}/>{t}</Link>)}</nav></div></PlayerContext.Provider>}
function PageHeading({title,sub}){return <div className="mb-7"><p className="gold text-xs font-bold uppercase tracking-[.2em]">VibeWave</p><h1 className="mt-2 text-3xl font-black">{title}</h1>{sub&&<p className="muted mt-2">{sub}</p>}</div>}
function Card({title,children,action}){return <section className="panel p-5"><div className="mb-4 flex items-center justify-between gap-3"><h2 className="font-bold">{title}</h2>{action}</div>{children}</section>}
function ActionButton({children,onClick,disabled=false}){return <button disabled={disabled} onClick={onClick} className="btn-primary disabled:cursor-not-allowed disabled:opacity-40">{children}</button>}
function HomeFeed(){
 const [tab,setTab]=useState('For You'),[posts,setPosts]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(''),[commenting,setCommenting]=useState(''),[comments,setComments]=useState([]),[commentLoading,setCommentLoading]=useState(false),[commentDraft,setCommentDraft]=useState(''),[commentNotice,setCommentNotice]=useState(''),[commentSubmitting,setCommentSubmitting]=useState(false),[followBusy,setFollowBusy]=useState(''),[reporting,setReporting]=useState(''),[reportReason,setReportReason]=useState(''),[reportMessage,setReportMessage]=useState(''),[reportBusy,setReportBusy]=useState(false),[savedIds,setSavedIds]=useState(new Set());
 const [page,setPage]=useState(0),[hasMore,setHasMore]=useState(true),[refreshing,setRefreshing]=useState(false),[feedCursor,setFeedCursor]=useState(null);
 const [sensitiveRevealed,setSensitiveRevealed]=useState(new Set());
 const sentinel=useRef(null),touchStart=useRef(0);
 const hydrate=async rows=>{let enriched=rows;if(supabase&&rows.some(p=>!p.fact_check_status||!p.ai_generated_status||typeof p.is_sensitive==='undefined')){try{const ids=rows.filter(p=>!p.fact_check_status||!p.ai_generated_status||typeof p.is_sensitive==='undefined').map(p=>p.id);if(ids.length){const {data}=await supabase.from('videos').select('id,is_sensitive,ai_generated_status,fact_check_status,fact_check_reason,fact_check_sources').in('id',ids);const byId=new Map((data||[]).map(v=>[v.id,v]));enriched=rows.map(p=>({...p,...(byId.get(p.id)||{})}))}}catch{}}return Promise.all(enriched.map(async p=>{if(!p.media_url||(p.media_url||'').startsWith('http'))return p;const {data:signed}=await supabase.storage.from('vibewave-videos').createSignedUrl(p.media_url,3600);return {...p,media_url:signed?.signedUrl||''}}))};
 const hydrateCloudflareUserState=async rows=>{if(!cloudflarePublicReadsEnabled||!rows.length)return rows;try{const {data:{session}}=await supabase.auth.getSession();if(!session?.access_token)return rows;const videoIds=rows.map(p=>p.id),creatorIds=[...new Set(rows.map(p=>p.creator_id).filter(Boolean))];try{const state=await cloudflareApi.getSocialState({videoIds,creatorIds,accessToken:session.access_token});const liked=new Set(state.liked_video_ids||[]),followed=new Set(state.followed_creator_ids||[]);setSavedIds(new Set(state.saved_video_ids||[]));return rows.map(p=>({...p,liked_by_me:liked.has(p.id),followed_by_me:followed.has(p.creator_id)}))}catch{}const [likesResult,followsResult,savedResult]=await Promise.all([supabase.from('likes').select('video_id').eq('user_id',session.user.id).in('video_id',videoIds),creatorIds.length?supabase.from('follows').select('followed_id').eq('follower_id',session.user.id).in('followed_id',creatorIds):Promise.resolve({data:[],error:null}),supabase.from('saved_videos').select('video_id').eq('user_id',session.user.id).in('video_id',videoIds)]);if(likesResult.error||followsResult.error)return rows;if(!savedResult.error)setSavedIds(new Set((savedResult.data||[]).map(x=>x.video_id)));const liked=new Set((likesResult.data||[]).map(x=>x.video_id)),followed=new Set((followsResult.data||[]).map(x=>x.followed_id));return rows.map(p=>({...p,liked_by_me:liked.has(p.id),followed_by_me:followed.has(p.creator_id)}))}catch{return rows}};
 const load=async(reset=true)=>{if(reset){setLoading(true);setPage(0);setHasMore(true);setFeedCursor(null)}setError('');try{const nextPage=reset?0:page+1;let rows=[];let more=false;if(cloudflarePublicReadsEnabled){const {data:{session}}=await supabase.auth.getSession();try{if(tab==='Following'&&!session?.access_token)throw Object.assign(new Error('Sign in to view your Following feed.'),{status:401});const payload=await cloudflareApi.getFeed({limit:20,cursor:reset?null:feedCursor,feedMode:tab==='Following'?'following':'for_you',accessToken:session?.access_token});rows=payload.data||[];setFeedCursor(payload.next_cursor||null);more=!!payload.next_cursor}catch(cloudflareError){if(cloudflareError.status!==403||!String(cloudflareError.message).includes('Active account required'))throw cloudflareError;const {data,error}=await supabase.rpc('vw_public_feed',{limit_rows:20,feed_mode:tab==='Following'?'following':'for_you'}).range(nextPage*20,nextPage*20+19);if(error)throw error;rows=(data||[]).map(v=>typeof v==='string'?JSON.parse(v):v);more=rows.length===20}}else{const {data,error}=await supabase.rpc('vw_public_feed',{limit_rows:20,feed_mode:tab==='Following'?'following':'for_you'}).range(nextPage*20,nextPage*20+19);if(error)throw error;rows=(data||[]).map(v=>typeof v==='string'?JSON.parse(v):v);more=rows.length===20}const hydrated=await hydrate(await hydrateCloudflareUserState(rows));setPosts(prev=>reset?hydrated:[...prev,...hydrated.filter(v=>!prev.some(p=>p.id===v.id))]);setPage(nextPage);setHasMore(more);if(reset&&hydrated.length){try{localStorage.setItem('vibewave-feed-cache',JSON.stringify({at:Date.now(),tab,posts:hydrated.slice(0,20)}))}catch{}}}catch(e){if(reset){try{const cached=JSON.parse(localStorage.getItem('vibewave-feed-cache')||'null');if(cached?.posts?.length)setPosts(cached.posts)}catch{}}setError(navigator.onLine?(e.message||'Could not load the live feed.'):'Offline mode: showing your last saved feed.')}finally{setLoading(false);setRefreshing(false)}};
 useEffect(()=>{setPosts([]);setFeedCursor(null);load(true)},[tab]);
 useEffect(()=>{const el=sentinel.current;if(!el||!hasMore||loading)return;const observer=new IntersectionObserver(entries=>{if(entries[0].isIntersecting)load(false)},{rootMargin:'500px'});observer.observe(el);return()=>observer.disconnect()},[sentinel.current,hasMore,loading,page,tab,feedCursor]);
 const onTouchStart=e=>{touchStart.current=e.touches[0].clientY};
 const onTouchEnd=e=>{const distance=e.changedTouches[0].clientY-touchStart.current;if(window.scrollY<5&&distance>90){setRefreshing(true);load(true)}};

 const like=async id=>{setBusy(id);try{let data;if(cloudflarePublicReadsEnabled){const {data:{session}}=await supabase.auth.getSession();if(!session?.access_token)throw new Error('Sign in to like videos.');try{data=await cloudflareApi.toggleVideoLike({videoId:id,accessToken:session.access_token})}catch(e){if(!((e.status===403&&String(e.message).includes('Active account required'))||(e.status===409&&String(e.message).includes('Video not migrated'))))throw e;const legacy=await supabase.rpc('vw_toggle_video_like',{video_id:id});if(legacy.error)throw legacy.error;data=legacy.data}}else{const result=await supabase.rpc('vw_toggle_video_like',{video_id:id});if(result.error)throw result.error;data=result.data}setPosts(v=>v.map(p=>p.id===id?{...p,liked_by_me:!!data.liked,like_count:data.like_count??Math.max(0,Number(p.like_count||0)+(data.liked?1:-1))}:p))}catch(e){setError(e.message||'Could not update like.')}finally{setBusy('')}};
 const follow=async id=>{setFollowBusy(id);try{let data;if(cloudflarePublicReadsEnabled){const {data:{session}}=await supabase.auth.getSession();if(!session?.access_token)throw new Error('Sign in to follow creators.');try{data=await cloudflareApi.toggleFollow({userId:id,accessToken:session.access_token})}catch(e){if(!((e.status===403&&String(e.message).includes('Active account required'))||(e.status===409&&String(e.message).includes('Creator not migrated'))))throw e;const legacy=await supabase.rpc('vw_toggle_follow',{target_user:id});if(legacy.error)throw legacy.error;data=legacy.data}}else{const result=await supabase.rpc('vw_toggle_follow',{target_user:id});if(result.error)throw result.error;data=result.data}setPosts(v=>v.map(p=>p.creator_id===id?{...p,followed_by_me:!!data.following}:p))}catch(e){setError(e.message||'Could not update follow.')}finally{setFollowBusy('')}};
 const openComments=async id=>{if(commenting===id){setCommenting('');setCommentNotice('');return}setCommenting(id);setCommentLoading(true);setCommentNotice('');try{if(cloudflarePublicReadsEnabled){const payload=await cloudflareApi.getVideoComments({videoId:id,limit:50});setComments(payload.comments||[])}else{const {data,error}=await supabase.rpc('vw_list_video_comments',{video_id:id,limit_rows:50});if(error)throw error;setComments((data||[]).map(c=>typeof c==='string'?JSON.parse(c):c))}}catch(e){setComments([]);setCommentNotice(e.message||'Could not load comments.')}finally{setCommentLoading(false)}};
 const sendComment=async id=>{const body=commentDraft.trim();if(!body||commentSubmitting)return;if(body.length>1000){setCommentNotice('Comments must be 1,000 characters or fewer.');return}setCommentSubmitting(true);setCommentNotice('');try{if(cloudflarePublicReadsEnabled){const {data:{session}}=await supabase.auth.getSession();if(!session?.access_token)throw new Error('Sign in to comment.');try{const result=await cloudflareApi.createVideoComment({videoId:id,body,accessToken:session.access_token});setCommentDraft('');setCommentNotice('Comment posted.');return}catch(e){if(!(e.status===409&&String(e.message).includes('not yet migrated')))throw e}}const {error}=await supabase.rpc('vw_add_video_comment',{video_id:id,comment_body:body});if(error)throw error;setCommentDraft('');setCommentNotice('Comment submitted.')}catch(e){setCommentNotice(e.message||'Could not submit comment.')}finally{setCommentSubmitting(false)}};
 const toggleSave=async id=>{try{if(cloudflarePublicReadsEnabled){const {data:{session}}=await supabase.auth.getSession();if(!session?.access_token)throw new Error('Sign in to save videos.');try{const result=await cloudflareApi.toggleSavedVideo({videoId:id,accessToken:session.access_token});setSavedIds(prev=>{const n=new Set(prev);if(result.saved)n.add(id);else n.delete(id);return n});return}catch(e){if(!((e.status===403&&String(e.message).includes('Active account required'))||(e.status===409&&String(e.message).includes('Video not migrated'))))throw e}}const {data:{user}}=await supabase.auth.getUser();if(!user)throw new Error('Sign in to save videos.');if(savedIds.has(id)){const {error}=await supabase.from('saved_videos').delete().eq('user_id',user.id).eq('video_id',id);if(error)throw error;setSavedIds(prev=>{const n=new Set(prev);n.delete(id);return n})}else{const {error}=await supabase.from('saved_videos').insert({user_id:user.id,video_id:id});if(error)throw error;setSavedIds(prev=>new Set([...prev,id]))}}catch(e){setError(e.message||'Could not save this video.')}};
 const submitReport=async id=>{if(reportReason.trim().length<10){setReportMessage('Please explain the concern in at least 10 characters.');return}setReportBusy(true);setReportMessage('');try{const {error}=await supabase.rpc('vw_submit_report',{target_type:'video',target_id:id,reason_text:reportReason.trim()});if(error)throw error;setReportReason('');setReporting('');setReportMessage('Report submitted to the VibeWave safety team.')}catch(e){setReportMessage(e.message||'Could not submit report.')}finally{setReportBusy(false)}};
 return <><PageHeading title="Your wave starts here" sub="Real posts and conversations from active VibeWave creators."/><div className="sticky top-[58px] z-20 -mx-2 mb-4 flex gap-2 overflow-x-auto border-b border-white/10 bg-[#0A0A0A]/95 px-2 py-3"><button onClick={()=>setTab('For You')} className={`whitespace-nowrap rounded-full px-4 py-2 text-sm ${tab==='For You'?'bg-wave-purple text-white':'bg-white/5 text-zinc-300'}`}>For You</button><button onClick={()=>setTab('Following')} className={`whitespace-nowrap rounded-full px-4 py-2 text-sm ${tab==='Following'?'bg-wave-purple text-white':'bg-white/5 text-zinc-300'}`}>Following</button><Link to="/app/live" className="whitespace-nowrap rounded-full bg-white/5 px-4 py-2 text-sm">Live</Link><Link to="/app/radio" className="whitespace-nowrap rounded-full bg-white/5 px-4 py-2 text-sm">Radio</Link></div><div className="mb-5"><div className="mb-2 flex items-center justify-between"><b className="text-sm">Top Creators</b><span className="muted text-[10px]">From the live feed</span></div><div className="flex gap-3 overflow-x-auto pb-2">{Array.from(new Map(posts.map(p=>[p.creator_id,p])).values()).slice(0,8).map(p=><Link key={p.creator_id} to={p.username?'/app/profile/'+encodeURIComponent(p.username):'/app'} className="min-w-[88px] rounded-xl border border-white/10 bg-white/[.04] p-3 text-center transition hover:bg-white/[.08]"><div className="mx-auto mb-2 grid h-10 w-10 place-items-center overflow-hidden rounded-full bg-purple-900">{p.avatar_url?<img src={p.avatar_url} alt="" className="h-full w-full object-cover"/>:<CircleUserRound/>}</div><b className="block truncate text-[11px]">{p.creator_name||'Creator'}</b><span className="muted text-[10px]">@{p.username||'creator'}</span></Link>)}</div><div className="mt-3 flex flex-wrap items-center gap-2"><b className="mr-1 text-xs">Trending</b>{Array.from(new Set(posts.flatMap(p=>(p.caption||'').match(/#[\p{L}\p{N}_]+/gu)||[]))).slice(0,8).map(tag=><span key={tag} className="rounded-full bg-purple-900/50 px-3 py-1 text-[11px] text-purple-200">{tag}</span>)}{!posts.some(p=>(p.caption||'').includes('#'))&&['#VibeWave','#USTADg','#Creators'].map(tag=><span key={tag} className="rounded-full bg-purple-900/50 px-3 py-1 text-[11px] text-purple-200">{tag}</span>)}</div></div><div className="mb-4 flex items-center justify-between"><p className="muted text-xs">{loading?'Loading posts…':posts.length+' post(s)'}</p><button onClick={()=>{setRefreshing(true);load(true)}} className="rounded-full bg-white/10 px-3 py-2 text-xs">{refreshing?'Refreshing…':'Refresh'}</button></div>{error&&<p className="mb-4 rounded-xl border border-red-400/30 p-3 text-sm text-red-200">{error}</p>}{loading&&<div className="panel p-8 text-center muted">Loading your feed…</div>}{!loading&&!posts.length&&<div className="panel mx-auto max-w-xl p-8 text-center"><Video className="mx-auto mb-3 text-wave-gold" size={34}/><h2 className="text-lg font-bold">No posts yet</h2><p className="muted mt-2 text-sm">{tab==='Following'?'Follow creators and their posts will appear here.':'New creator videos will appear here as people publish.'}</p><Link to="/app/create" className="btn-primary mt-5 inline-block">Create a post</Link></div>}<div onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}><div className="mx-auto grid max-w-2xl gap-5">{posts.map(post=><article key={post.id} className="panel overflow-hidden"><div className="flex items-center gap-3 p-4"><div className="grid h-10 w-10 place-items-center overflow-hidden rounded-full bg-purple-900">{post.avatar_url?<img src={post.avatar_url} alt="" className="h-full w-full object-cover"/>:<CircleUserRound/>}</div><div className="min-w-0 flex-1"><Link to={post.username?'/app/profile/'+encodeURIComponent(post.username):'/app'} className="block min-w-0"><b className="block truncate text-sm">{post.creator_name}</b><p className="muted text-xs">{post.username?'@'+post.username+' · ':''}{new Date(post.created_at).toLocaleString()}</p></Link></div>{post.creator_id!==undefined&&<button disabled={followBusy===post.creator_id} onClick={()=>follow(post.creator_id)} className="rounded-full bg-white/10 px-3 py-2 text-xs">{post.followed_by_me?'Following':'Follow'}</button>}</div>{post.is_sensitive&&!sensitiveRevealed.has(post.id)?<div className="relative grid min-h-72 place-items-center overflow-hidden bg-gradient-to-br from-amber-950 via-zinc-950 to-red-950 p-6 text-center"><div className="absolute inset-0 bg-gradient-to-br from-amber-900/20 via-black/30 to-red-900/20"/><div className="relative z-10 max-w-md"><div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full border border-amber-300/40 bg-amber-400/10 text-amber-300"><span className="text-3xl">⚠️</span></div><p className="text-xs font-bold uppercase tracking-[.2em] text-amber-300">Sensitive content warning</p><h3 className="mt-2 text-xl font-black text-white">This post may be distressing</h3><p className="mt-3 text-sm leading-6 text-zinc-200">It may show frightening events, violence, injuries or people who have been hurt. Please consider your wellbeing. VibeWave recommends that viewers do not watch distressing footage.</p><p className="mt-3 text-sm font-semibold text-white">Do you still want to watch?</p><div className="mt-5 flex flex-col justify-center gap-2 sm:flex-row"><button onClick={()=>setSensitiveRevealed(v=>new Set(v).add(post.id))} className="rounded-full bg-amber-400 px-5 py-3 text-sm font-black text-black shadow-lg shadow-amber-950/30">Yes, continue watching</button><button onClick={()=>{setSensitiveRevealed(v=>{const n=new Set(v);n.delete(post.id);return n});setPosts(v=>v.filter(p=>p.id!==post.id))}} className="rounded-full border border-white/20 bg-white/10 px-5 py-3 text-sm font-semibold text-white">No, skip this post</button></div><p className="mt-3 text-[11px] text-zinc-400">Your choice only affects this viewing session.</p></div></div>:post.media_url?(post.media_type==='image'?<img className="max-h-[75vh] w-full bg-black object-contain" src={post.media_url} alt={post.caption||'VibeWave post'}/>:<video className="max-h-[75vh] w-full bg-black object-contain" src={post.media_url} poster={post.thumbnail_url||undefined} controls playsInline preload="metadata"/>):<div className="bg-black p-8 text-center text-sm text-zinc-400">Media is currently unavailable.</div>}<div className="flex items-center justify-between gap-3 p-4"><div className="min-w-0">{post.title&&<p className="mb-1 font-semibold text-sm">{post.title}</p>}<p className="whitespace-pre-wrap text-sm">{post.caption||''}</p>{post.fact_check_status==='likely_false'&&<details className="mt-3 rounded-xl border border-red-500/60 bg-red-950/35 p-3"><summary className="cursor-pointer list-none"><span className="inline-flex rounded-full bg-red-600 px-3 py-1 text-xs font-black tracking-wide text-white">FAKE NEWS</span><span className="ml-2 text-xs text-red-200">Tap to see the AI fact-check and sources</span></summary><p className="mt-2 text-xs text-red-100">{post.fact_check_reason||'Multiple credible sources appear to contradict the central claim. Review the sources before drawing a conclusion.'}</p>{Array.isArray(post.fact_check_sources)&&post.fact_check_sources.length>0&&<ul className="mt-2 space-y-1 text-xs">{post.fact_check_sources.map((source,index)=>{const url=safeExternalUrl(typeof source==='string'?source:source.url);return url?<li key={index}><a href={url} target="_blank" rel="noopener noreferrer" className="underline">{typeof source==='string'?url:(source.title||url)}</a></li>:null})}</ul>}</details>}{post.fact_check_status==='potential_misinformation'&&<details className="mt-3 rounded-xl border border-amber-400/40 bg-amber-950/25 p-3"><summary className="cursor-pointer list-none"><span className="inline-flex rounded-full bg-amber-500 px-3 py-1 text-xs font-black tracking-wide text-black">POTENTIAL MISINFORMATION</span><span className="ml-2 text-xs text-amber-100">Evidence is not conclusive · tap for context</span></summary><p className="mt-2 text-xs text-amber-100">{post.fact_check_reason||'The claim may be misleading, but the available evidence is not strong enough to label it false.'}</p>{Array.isArray(post.fact_check_sources)&&post.fact_check_sources.length>0&&<ul className="mt-2 space-y-1 text-xs">{post.fact_check_sources.map((source,index)=>{const url=safeExternalUrl(typeof source==='string'?source:source.url);return url?<li key={index}><a href={url} target="_blank" rel="noopener noreferrer" className="underline">{typeof source==='string'?url:(source.title||url)}</a></li>:null})}</ul>}</details>}{post.ai_generated_status==='likely_ai'&&<span className="mt-2 inline-flex rounded-full border border-violet-400/40 bg-violet-500/15 px-3 py-1 text-xs font-semibold text-violet-200">AI-GENERATED WRITING · likely</span>}<p className="muted mt-2 text-xs">{Number(post.view_count||0).toLocaleString()} views · {Number(post.comment_count||0).toLocaleString()} comments</p></div><div className="flex shrink-0 items-center gap-4"><button disabled={busy===post.id} onClick={()=>like(post.id)} className={`flex flex-col items-center gap-1 ${post.liked_by_me?'text-pink-400':'text-zinc-300'}`}><Heart fill={post.liked_by_me?'currentColor':'none'}/><span className="text-xs">{Number(post.like_count||0).toLocaleString()}</span></button><button onClick={()=>openComments(post.id)} className="flex flex-col items-center gap-1 text-zinc-300"><MessageCircle/><span className="text-xs">Comment</span></button><button onClick={()=>toggleSave(post.id)} className={`flex flex-col items-center gap-1 ${savedIds.has(post.id)?'text-yellow-300':'text-zinc-300'}`}><Download/><span className="text-xs">{savedIds.has(post.id)?'Saved':'Save'}</span></button><button onClick={()=>{const url=window.location.origin+'/app';if(navigator.share)navigator.share({title:post.title||'VibeWave video',text:post.caption||'Watch on VibeWave',url}).catch(()=>{});else if(navigator.clipboard)navigator.clipboard.writeText(url).then(()=>setReportMessage('VibeWave link copied.')).catch(()=>{});}} className="flex flex-col items-center gap-1 text-zinc-300"><Upload/><span className="text-xs">Share</span></button><button onClick={()=>{setReporting(reporting===post.id?'':post.id);setReportReason('');setReportMessage('')}} className="flex flex-col items-center gap-1 text-zinc-400"><Flag/><span className="text-xs">Report</span></button></div></div>{reporting===post.id&&<div className="border-t border-white/10 p-4"><b className="text-sm">Report this post</b><textarea className="field mt-3" rows="3" maxLength={1000} value={reportReason} onChange={e=>setReportReason(e.target.value)} placeholder="Explain what is wrong with this post (10–1000 characters)"/><div className="mt-2 flex gap-2"><button disabled={reportBusy} onClick={()=>submitReport(post.id)} className="rounded-full bg-red-800 px-4 py-2 text-xs">{reportBusy?'Submitting…':'Submit report'}</button><button onClick={()=>setReporting('')} className="rounded-full bg-white/10 px-4 py-2 text-xs">Cancel</button></div>{reportMessage&&<p className="mt-2 text-xs text-yellow-200">{reportMessage}</p>}</div>}{commenting===post.id&&<div className="border-t border-white/10 p-4"><div className="mb-3 flex items-center justify-between"><b className="text-sm">Approved comments</b><button className="muted text-xs" onClick={()=>openComments(post.id)}>Close</button></div>{commentLoading?<p className="muted text-sm">Loading comments…</p>:!comments.length?<p className="muted text-sm">No approved comments yet.</p>:<div className="max-h-64 space-y-3 overflow-auto">{comments.map(c=><div key={c.id} className="rounded-xl bg-white/5 p-3"><b className="text-xs">{c.author_name}</b><p className="mt-1 whitespace-pre-wrap text-sm">{c.body}</p><p className="muted mt-1 text-[10px]">{new Date(c.created_at).toLocaleString()}</p></div>)}</div>}<div className="mt-3 flex gap-2"><input className="field min-w-0 flex-1" maxLength={1000} value={commentDraft} onChange={e=>setCommentDraft(e.target.value)} placeholder="Write a comment…"/><button className="btn-primary" onClick={()=>sendComment(post.id)} disabled={!commentDraft.trim()||commentSubmitting}>{commentSubmitting?'Sending…':'Send'}</button></div>{commentNotice&&<p className="mt-2 text-xs text-yellow-200">{commentNotice}</p>}</div>}</article>)}</div><div ref={sentinel} className="py-5 text-center text-xs text-zinc-500">{loading?'Loading more videos…':hasMore?'Scroll for more':'You’re all caught up'}</div></div></>
}
async function compressVideo720p(file,onProgress=()=>{}){
 if(typeof MediaRecorder==='undefined'||!HTMLCanvasElement.prototype.captureStream)throw new Error('Your browser cannot compress video to 720p. Update Chrome and try again.');
 const video=document.createElement('video');video.preload='auto';video.playsInline=true;video.src=URL.createObjectURL(file);
 try{
  await new Promise((resolve,reject)=>{video.onloadedmetadata=resolve;video.onerror=()=>reject(new Error('Could not read this video file.'));});
  const w=video.videoWidth,h=video.videoHeight;if(!w||!h)throw new Error('This video has no readable dimensions.');
  const scale=Math.min(1,1280/w,1280/h),canvas=document.createElement('canvas');canvas.width=Math.max(2,Math.round(w*scale/2)*2);canvas.height=Math.max(2,Math.round(h*scale/2)*2);
  const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw new Error('Video compression is not available on this device.');
  await new Promise((resolve,reject)=>{video.onseeked=resolve;video.currentTime=Math.min(0.2,Math.max(0,video.duration/20));});
  ctx.drawImage(video,0,0,canvas.width,canvas.height);
  const thumbnail=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.78));
  if(!thumbnail)throw new Error('Could not create the video thumbnail.');
  const sourceStream=video.captureStream?video.captureStream():video.mozCaptureStream?.();if(!sourceStream)throw new Error('This browser cannot preserve the video audio while compressing.');
  const stream=canvas.captureStream(24);sourceStream.getAudioTracks().forEach(track=>stream.addTrack(track));
  const mime=['video/webm;codecs=vp8,opus','video/webm;codecs=vp8','video/webm'].find(x=>MediaRecorder.isTypeSupported(x));
  if(!mime)throw new Error('This browser does not support the required 720p video encoder.');
  const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:2200000,audioBitsPerSecond:96000}),chunks=[];
  const output=await new Promise((resolve,reject)=>{
   recorder.ondataavailable=e=>{if(e.data?.size)chunks.push(e.data)};
   recorder.onerror=()=>reject(new Error('Video compression failed. Please try a shorter clip.'));
   recorder.onstop=()=>resolve(new Blob(chunks,{type:mime}));
   const draw=()=>{if(recorder.state!=='recording')return;if(video.ended){recorder.stop();return}ctx.drawImage(video,0,0,canvas.width,canvas.height);onProgress(video.duration?Math.min(100,Math.round(video.currentTime/video.duration*100)):0);requestAnimationFrame(draw)};
   video.onended=()=>{if(recorder.state==='recording')recorder.stop()};
   recorder.start(1000);video.play().then(draw).catch(()=>{recorder.stop();reject(new Error('Could not start video processing. Tap Upload again and allow media playback.'))});
  });
  if(!output.size)throw new Error('The compressed video is empty. Please try another video.');
  const ext='webm',name=file.name.replace(/\.[^.]+$/,'')+'-720p.'+ext;
  return {file:new File([output],name,{type:'video/webm'}),thumbnail};
 }finally{video.pause();URL.revokeObjectURL(video.src);}
}
function CreatePage(){
 const [kind,setKind]=useState('Video'),[caption,setCaption]=useState(''),[title,setTitle]=useState(''),[files,setFiles]=useState([]),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[progress,setProgress]=useState(0),[success,setSuccess]=useState(false);
 const isPicture=kind==='Picture'||kind==='Picture with Music';
 const choose=e=>{const selected=Array.from(e.target.files||[]).slice(0,isPicture?10:1);const valid=selected.filter(f=>(isPicture?f.type.startsWith('image/'):f.type.startsWith('video/'))&&f.size<=(isPicture?90:200)*1024*1024);setFiles(valid);setSuccess(false);setProgress(0);if(valid.length!==selected.length)setNotice('Pictures can be up to 90 MB and videos up to 200 MB.');};
 const publish=async()=>{
  if(!files.length)return;
  setBusy(true);setNotice('');setProgress(0);setSuccess(false);
  try{
   let accessToken=await firebaseAuth?.currentUser?.getIdToken();
   if(!accessToken){const {data:{session}}=await supabase.auth.getSession();accessToken=session?.access_token;}
   if(!accessToken)throw new Error('Sign in before uploading.');
   let completed=0;
   for(const original of files){
    let file=original,thumbnail=null;
    if(original.type.startsWith('video/')){
     setNotice('Compressing your video to 720p and creating a thumbnail…');
     const compressed=await compressVideo720p(original,p=>setProgress(Math.round((completed+0.2*p/100)/files.length*100)));
     file=compressed.file;thumbnail=compressed.thumbnail;
    }
    setNotice('Uploading securely to Cloudflare R2…');
    const mediaResult=await cloudflareApi.uploadMediaAsset({file,accessToken,onProgress:p=>setProgress(Math.round((completed+(thumbnail?0.65:0.9)*p/100)/files.length*100))});
    const mediaAssetId=mediaResult?.asset?.id;
    if(!mediaAssetId)throw new Error('Cloudflare did not return a media record. Please retry.');
    let thumbnailAssetId=null;
    if(thumbnail){
     const thumbFile=new File([thumbnail],'thumbnail.jpg',{type:'image/jpeg'});
     const thumbResult=await cloudflareApi.uploadMediaAsset({file:thumbFile,accessToken,onProgress:p=>setProgress(Math.round((completed+0.9+0.08*p/100)/files.length*100))});
     thumbnailAssetId=thumbResult?.asset?.id||null;
    }
    await cloudflareApi.publishMediaAssets({mediaAssetId,thumbnailAssetId,title:(title.trim()||caption.trim()||original.name).slice(0,120),caption:caption.trim(),accessToken});
    completed++;
    setProgress(Math.round(completed/files.length*100));
   }
   setFiles([]);setCaption('');setTitle('');setSuccess(true);
   setNotice('Your upload is safely stored in Cloudflare R2 and is now available in the VibeWave feed.');
  }catch(e){setNotice(e.message||'Upload failed.');}
  finally{setBusy(false);}
 };
 return <><PageHeading title="Create your next post" sub="Upload your video or picture and share it with the VibeWave community."/><Card title="Choose your post type"><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{['Video','Picture','Picture with Music','Video with Music'].map(x=><button onClick={()=>{setKind(x);setFiles([])}} className={kind===x?'rounded-xl bg-wave-purple px-3 py-3 text-sm':'rounded-xl bg-white/5 px-3 py-3 text-sm'} key={x}>{x}</button>)}</div><label className="mt-5 block text-sm">Select {isPicture?'images (up to 10)':'one video'}<input type="file" accept={isPicture?'image/jpeg,image/png,image/webp,image/gif,image/avif':'video/mp4,video/webm,video/quicktime'} multiple={isPicture} className="field mt-2" onChange={choose}/></label><div className="mt-3 flex flex-wrap gap-2">{files.map((f,i)=><span key={f.name+i} className="rounded-full bg-white/10 px-3 py-1 text-xs">{f.name} · {(f.size/1024/1024).toFixed(1)} MB</span>)}</div><label className="mt-4 block text-sm">Video title<input className="field mt-2" maxLength={120} value={title} onChange={e=>setTitle(e.target.value)} placeholder="Give your video a title"/></label><label className="mt-4 block text-sm">Caption<textarea className="field mt-2" rows="3" maxLength={2200} value={caption} onChange={e=>setCaption(e.target.value)} placeholder="Tell your story…"/></label>{busy&&<div className="mt-4"><div className="mb-2 flex justify-between text-xs"><span>Uploading to Cloudflare R2</span><b>{progress}%</b></div><div className="h-3 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-violet-600 to-yellow-400 transition-all" style={{width:progress+'%'}}/></div></div>}<div className="mt-4 flex flex-wrap items-center justify-between gap-3"><span className="muted text-xs">Videos compressed to 720p · Secure Cloudflare storage · Max 90 MB pictures · 200 MB videos</span><button disabled={busy||!files.length} className="btn-primary disabled:opacity-50" onClick={publish}>{busy?'Uploading…':'Publish now'}</button></div>{success&&<div className="mt-4 rounded-xl border border-green-400/30 bg-green-500/10 p-4 text-center"><div className="text-2xl">🎉 ✨ 🎊</div><b className="text-green-200">Upload received!</b><p className="mt-1 text-xs text-zinc-300">Your post is stored securely and available in the feed.</p><Link to="/app/profile" className="mt-3 inline-block text-sm text-yellow-300">View your profile</Link></div>}{notice&&!success&&<p className="mt-3 rounded-xl border border-purple-400/20 p-3 text-sm text-purple-100">{notice}</p>}</Card></>
}

function RadioPage(){
 const [stations,setStations]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[filter,setFilter]=useState('All');
 const {nowPlaying,setNowPlaying}=useContext(PlayerContext);
 const load=async()=>{setLoading(true);setError('');try{if(cloudflarePublicReadsEnabled){const payload=await cloudflareApi.getRadioStations();setStations((payload.stations||[]).map(station=>({...station,genre:station.genre||station.tier||'Other'})))}else{const {data,error}=await supabase.from('radio_stations').select('*').eq('is_active',true).order('name');if(error)throw error;setStations((data||[]).map(station=>({...station,genre:station.genre||station.tier||'Other'})))}}catch(e){setError(e.message||'Could not load stations.')}finally{setLoading(false)}};
 useEffect(()=>{load()},[]);
 const visible=stations.filter(s=>filter==='All'||String(s.genre||s.tier||'Other').toLowerCase()===filter.toLowerCase());
 return <><PageHeading title={titles['/app/radio']} sub="Choose your VibeWave station and listen."/><div className="mb-4 flex gap-2">{['All',...Array.from(new Set(stations.map(s=>s.genre||s.tier||'Other')))].map(x=><button key={x} onClick={()=>setFilter(x)} className={`rounded-full px-4 py-2 text-sm ${filter===x?'bg-wave-purple':'bg-white/5'}`}>{x}</button>)}</div>{loading?<p className="panel p-5 text-center muted">Loading stations…</p>:error?<p className="panel p-4 text-sm text-red-200">{error}</p>:<div className="grid gap-3 md:grid-cols-2">{visible.map(station=><article key={station.id} className="panel flex items-center justify-between gap-3 p-4"><div className="flex min-w-0 items-center gap-3"><div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-violet-700 to-purple-950 text-yellow-300"><Radio/></div><div className="min-w-0"><b className="block truncate">{station.name}</b><p className="muted text-xs">{station.genre||station.tier||'Radio'} · {station.listener_count||0} listeners</p></div></div><button onClick={()=>setNowPlaying(nowPlaying?.id===station.id?null:{id:station.id,title:station.name,type:'Radio',stream_url:station.stream_url,paused:false})} className="rounded-full bg-wave-purple p-3" aria-label={'Play '+station.name}>{nowPlaying?.id===station.id&&!nowPlaying.paused?<Pause size={18}/>:<Play size={18}/>}</button></article>)}</div>}{!loading&&visible.length===0&&!error&&<p className="panel p-5 text-center muted">No stations in this category.</p>}</>}

function LivePage(){
  const [roomName,setRoomName]=useState('vibewave-live')
  const [liveKitConfigured,setLiveKitConfigured]=useState(false)
  const [checking,setChecking]=useState(true)
  const [joining,setJoining]=useState(false)
  const [connected,setConnected]=useState(false)
  const [participants,setParticipants]=useState(0)
  const [micEnabled,setMicEnabled]=useState(true)
  const [cameraEnabled,setCameraEnabled]=useState(true)
  const [notice,setNotice]=useState('')
  const videoGridRef=useRef(null)
  const roomRef=useRef(null)

  useEffect(()=>{
    let active=true
    cloudflareApi.getIntegrationStatus()
      .then(result=>{if(active)setLiveKitConfigured(Boolean(result.integrations?.livekit?.configured))})
      .catch(error=>{if(active)setNotice(error.message||'Could not check LiveKit configuration.')})
      .finally(()=>{if(active)setChecking(false)})
    return ()=>{active=false;roomRef.current?.disconnect()}
  },[])

  const leaveRoom=async()=>{
    const current=roomRef.current
    roomRef.current=null
    if(current)await current.disconnect()
    if(videoGridRef.current)videoGridRef.current.replaceChildren()
    setConnected(false)
    setParticipants(0)
    setNotice('You have left the live room.')
  }

  const joinRoom=async()=>{
    if(joining||connected)return
    const safeRoom=roomName.trim()
    if(!/^[a-zA-Z0-9_-]{3,64}$/.test(safeRoom)){setNotice('Use 3–64 letters, numbers, underscores or hyphens for the room name.');return}
    setJoining(true);setNotice('')
    let candidate=null
    try{
      if(!supabase)throw new Error('VibeWave account authentication is unavailable.')
      const {data:{session},error:sessionError}=await supabase.auth.getSession()
      if(sessionError||!session?.access_token)throw new Error('Please sign in to VibeWave before joining a live room.')
      const credentials=await cloudflareApi.createLiveKitToken({room:safeRoom,accessToken:session.access_token})
      const {Room,RoomEvent,Track}=await import('livekit-client')
      candidate=new Room({adaptiveStream:true,dynacast:true})
      candidate.on(RoomEvent.TrackSubscribed,(track,publication,participant)=>{
        if(track.kind!==Track.Kind.Video||!videoGridRef.current)return
        const element=track.attach()
        element.autoplay=true
        element.playsInline=true
        element.className='h-full w-full rounded-xl object-cover'
        element.dataset.participant=participant.identity
        videoGridRef.current.appendChild(element)
      })
      candidate.on(RoomEvent.TrackUnsubscribed,track=>track.detach().forEach(element=>element.remove()))
      candidate.on(RoomEvent.ParticipantConnected,()=>setParticipants(candidate.remoteParticipants.size+1))
      candidate.on(RoomEvent.ParticipantDisconnected,()=>setParticipants(candidate.remoteParticipants.size+1))
      candidate.on(RoomEvent.Disconnected,()=>{roomRef.current=null;setConnected(false);setParticipants(0)})
      await candidate.connect(credentials.server_url,credentials.token)
      await candidate.localParticipant.setMicrophoneEnabled(true)
      await candidate.localParticipant.setCameraEnabled(true)
      const cameraTrack=candidate.localParticipant.getTrackPublication(Track.Source.Camera)?.track
      if(cameraTrack&&videoGridRef.current){
        const element=cameraTrack.attach()
        element.autoplay=true;element.playsInline=true;element.muted=true
        element.className='h-full w-full rounded-xl object-cover'
        element.dataset.participant='you'
        videoGridRef.current.appendChild(element)
      }
      roomRef.current=candidate
      setConnected(true)
      setParticipants(candidate.remoteParticipants.size+1)
      setMicEnabled(true);setCameraEnabled(true)
      setNotice('Connected to the live room. Allow camera and microphone access when your browser asks.')
    }catch(error){
      if(candidate)await candidate.disconnect().catch(()=>{})
      setNotice(error.message||'Could not join the live room.')
    }finally{setJoining(false)}
  }

  const toggleMicrophone=async()=>{
    if(!roomRef.current)return
    try{await roomRef.current.localParticipant.setMicrophoneEnabled(!micEnabled);setMicEnabled(value=>!value)}
    catch(error){setNotice(error.message||'Could not change microphone state.')}
  }
  const toggleCamera=async()=>{
    if(!roomRef.current)return
    try{await roomRef.current.localParticipant.setCameraEnabled(!cameraEnabled);setCameraEnabled(value=>!value)}
    catch(error){setNotice(error.message||'Could not change camera state.')}
  }

  return <>
    <PageHeading title={titles['/app/live']} sub="Start or join a real-time VibeWave room."/>
    <Card title="VibeWave LiveKit rooms">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="font-semibold">Live video and audio</p><p className="mt-1 text-xs text-zinc-400">LiveKit powers real-time rooms. Your VibeWave account is used to authorize room access.</p></div>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${connected?'bg-green-500/15 text-green-300':'bg-white/10 text-zinc-300'}`}>{connected?'CONNECTED':checking?'CHECKING':liveKitConfigured?'READY TO CONNECT':'NOT CONFIGURED'}</span>
        </div>
        <label className="block text-sm text-zinc-300">Room name
          <input value={roomName} onChange={event=>setRoomName(event.target.value)} disabled={connected||joining} maxLength={64} className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-white outline-none focus:border-purple-400" placeholder="vibewave-live"/>
        </label>
        {!liveKitConfigured&&<div className="rounded-xl border border-yellow-500/20 bg-yellow-500/5 p-3 text-sm text-yellow-100">LiveKit credentials are not configured for this environment yet. Add the required Cloudflare secrets and LIVEKIT_URL before joining.</div>}
        <div ref={videoGridRef} className="grid min-h-64 grid-cols-1 gap-3 overflow-hidden rounded-2xl border border-white/10 bg-black/50 p-2 sm:grid-cols-2"/>
        {connected&&<div className="text-xs text-zinc-400">{participants} participant{participants===1?'':'s'} in this room</div>}
        <div className="flex flex-wrap gap-2">
          {!connected?<button onClick={joinRoom} disabled={checking||!liveKitConfigured||joining} className="rounded-xl bg-purple-600 px-5 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">{joining?'Connecting…':'Join live room'}</button>:<>
            <button onClick={toggleMicrophone} className="rounded-xl border border-white/15 px-4 py-3 text-sm text-white">{micEnabled?'Mute microphone':'Unmute microphone'}</button>
            <button onClick={toggleCamera} className="rounded-xl border border-white/15 px-4 py-3 text-sm text-white">{cameraEnabled?'Turn camera off':'Turn camera on'}</button>
            <button onClick={leaveRoom} className="rounded-xl bg-red-600 px-4 py-3 text-sm font-bold text-white">Leave room</button>
          </>}
        </div>
        {notice&&<p role="status" className="rounded-xl bg-white/5 p-3 text-sm text-zinc-300">{notice}</p>}
        <p className="text-xs text-zinc-500">Room access is issued by the VibeWave API and expires after 10 minutes. Chat, gifts, recording and host moderation are not enabled in this first LiveKit connection.</p>
      </div>
    </Card>
  </>
}


function MyFilesPage(){
 const [assets,setAssets]=useState([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[progress,setProgress]=useState(0),[notice,setNotice]=useState('');
 const getToken=async()=>firebaseAuth?.currentUser?.getIdToken()||((await supabase.auth.getSession()).data.session?.access_token);
 const refresh=async()=>{setLoading(true);try{const token=await getToken();if(!token)throw new Error('Sign in to manage your files.');const result=await cloudflareApi.listMyMediaAssets({accessToken:token,limit:100});setAssets(result.assets||[]);setNotice('')}catch(e){setNotice(e.message||'Could not load your files.')}finally{setLoading(false)}};
 useEffect(()=>{refresh()},[]);
 const upload=async event=>{const selected=Array.from(event.target.files||[]);event.target.value='';if(!selected.length)return;setBusy(true);setProgress(0);setNotice('');
  try{const token=await getToken();if(!token)throw new Error('Sign in before uploading.');let done=0;
   for(const file of selected){if(file.size>1024*1024*1024)throw new Error(file.name+' is larger than the 1 GB limit.');
    const result=await cloudflareApi.uploadMediaAsset({file,accessToken:token,onProgress:p=>setProgress(Math.round((done+p/100)/selected.length*100))});
    if(!result?.asset?.id)throw new Error('Cloudflare did not save '+file.name+'.');done++;setProgress(Math.round(done/selected.length*100));
   }
   setNotice(selected.length+' file(s) safely stored in Cloudflare R2.');await refresh();
  }catch(e){setNotice(e.message||'Upload failed.')}finally{setBusy(false)}
 };
 const download=async asset=>{try{const token=await getToken();const blob=await cloudflareApi.downloadMediaAsset({assetId:asset.id,accessToken:token});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=asset.original_name||'download';document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url)}catch(e){setNotice(e.message||'Download failed.')}};
 const remove=async asset=>{if(!window.confirm('Delete '+asset.original_name+' from your Cloudflare storage?'))return;try{const token=await getToken();await cloudflareApi.deleteMediaAsset({assetId:asset.id,accessToken:token});setAssets(rows=>rows.filter(row=>row.id!==asset.id));setNotice('File deleted from your storage.')}catch(e){setNotice(e.message||'Could not delete this file.')}};
 const formatSize=n=>n>=1024*1024*1024?(n/1024/1024/1024).toFixed(2)+' GB':n>=1024*1024?(n/1024/1024).toFixed(1)+' MB':(n/1024).toFixed(0)+' KB';
 return <><PageHeading title="My Files" sub="Your private Cloudflare storage for pictures, videos, audio and documents."/><Card title="Upload to your private storage">
  <p className="muted text-sm">Store pictures, videos, audio, PDF files, ZIP archives and supported Office documents. Files are private to your account unless you publish an image or video post.</p>
  <label className="mt-4 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-violet-400/50 bg-white/5 px-4 py-6 text-sm"><Upload size={18}/>Choose files<input className="hidden" type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm,video/quicktime,audio/mpeg,audio/mp4,audio/wav,audio/ogg,audio/webm,audio/aac,text/plain,text/csv,text/markdown,application/pdf,application/json,application/rtf,application/msword,application/vnd.ms-excel,application/vnd.ms-powerpoint,application/epub+zip,application/zip,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.presentationml.presentation" disabled={busy} onChange={upload}/></label>
  <p className="muted mt-2 text-xs">Maximum 1 GB per file. Large files upload in 8 MB parts with progress tracking.</p>
  {busy&&<div className="mt-4"><div className="mb-2 flex justify-between text-xs"><span>Uploading to Cloudflare R2</span><b>{progress}%</b></div><div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-wave-purple" style={{width:progress+'%'}}/></div></div>}
  {notice&&<p className="mt-3 rounded-xl border border-purple-400/20 p-3 text-sm">{notice}</p>}
 </Card><Card title="Your stored files"><div className="mb-3 flex justify-end"><button className="rounded-full bg-white/10 px-3 py-2 text-xs" onClick={refresh}>Refresh files</button></div>
  {loading?<p className="muted py-5 text-sm">Loading your files…</p>:assets.length?<div className="divide-y divide-white/10">{assets.map(asset=><div key={asset.id} className="flex items-center gap-3 py-3"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-white/10 text-xs">{asset.content_type?.startsWith('image/')?'IMG':asset.content_type?.startsWith('video/')?'VID':asset.content_type?.startsWith('audio/')?'AUD':'FILE'}</div><div className="min-w-0 flex-1"><b className="block truncate text-sm">{asset.original_name}</b><p className="muted text-xs">{formatSize(Number(asset.size_bytes||0))} · {asset.content_type||'File'}</p></div><button aria-label={'Download '+asset.original_name} title="Download" className="rounded-lg bg-white/10 p-2" onClick={()=>download(asset)}><Download size={16}/></button><button aria-label={'Delete '+asset.original_name} title="Delete" className="rounded-lg bg-white/10 p-2 text-red-300" onClick={()=>remove(asset)}><Trash2 size={16}/></button></div>)}</div>:<p className="muted py-6 text-center text-sm">No files stored yet. Upload your first file above.</p>}
 </Card></>
}

function ProfilePage(){
  const [tab,setTab]=useState('Videos')
  const [user,setUser]=useState(null)
  const [profile,setProfile]=useState(null)
  const [draft,setDraft]=useState({username:'',full_name:'',city:'',bio:'',avatar_url:'',cover_url:'',website_url:'',app_url:'',presence_visibility:'everyone'})
  const [editing,setEditing]=useState(false)
  const [loading,setLoading]=useState(true)
  const [saving,setSaving]=useState(false)
  const [notice,setNotice]=useState('')
  const [myVideos,setMyVideos]=useState([])
  const [videoLoading,setVideoLoading]=useState(true)
  const [savedVideos,setSavedVideos]=useState([])
  const [likedVideos,setLikedVideos]=useState([])
  const [profileStats,setProfileStats]=useState({followers:0,following:0,likes:0})

  useEffect(()=>{
    let active=true
    const load=async sessionUser=>{
      if(!sessionUser){if(active){setUser(null);setProfile(null);setLoading(false)}return}
      setUser(sessionUser)
      let data=null,error=null,cloudflareProfile=false
      if(cloudflarePublicReadsEnabled){
        try{
          const {data:{session}}=await supabase.auth.getSession()
          if(session?.access_token){
            const result=await cloudflareApi.getMyProfile({accessToken:session.access_token})
            data={...result.profile,presence_visibility:result.profile.presence_visibility||'everyone'}
            cloudflareProfile=true
            if(active)setProfileStats({followers:result.profile.followers||0,following:result.profile.following||0,likes:result.profile.likes||0})
          }
        }catch{}
      }
      if(!cloudflareProfile){
        const result=await supabase.from('users')
          .select('username,full_name,city,bio,avatar_url,cover_url,website_url,app_url,presence_visibility,is_verified,phone_verified,created_at')
          .eq('id',sessionUser.id).maybeSingle()
        data=result.data;error=result.error
        if(error&&/website_url|app_url|column/i.test(error.message||'')){
          const legacy=await supabase.from('users').select('username,full_name,city,bio,avatar_url,cover_url,presence_visibility,is_verified,phone_verified,created_at').eq('id',sessionUser.id).maybeSingle()
          data=legacy.data;error=legacy.error
        }
      }
      if(!active)return
      if(error){setNotice(error.message);setLoading(false);return}
      const row=data||{}
      setProfile(row)
      const {data:videoRows,error:videoError}=await supabase.from('videos').select('id,media_url,media_type,title,caption,moderation_status,moderation_reason,created_at').eq('user_id',sessionUser.id).order('created_at',{ascending:false}).limit(60)
      if(!videoError&&videoRows){const signedRows=await Promise.all(videoRows.map(async v=>{const {data:signed}=await supabase.storage.from('vibewave-videos').createSignedUrl(v.media_url,1800);return {...v,preview_url:signed?.signedUrl||((v.media_url||'').startsWith('http')?v.media_url:'')}}));if(active)setMyVideos(signedRows)}
      const [followers,following,likes,saved,liked]=await Promise.all([
       supabase.from('follows').select('id',{count:'exact',head:true}).eq('followed_id',sessionUser.id),
       supabase.from('follows').select('id',{count:'exact',head:true}).eq('follower_id',sessionUser.id),
       videoRows?.length?supabase.from('likes').select('id',{count:'exact',head:true}).in('video_id',videoRows.map(v=>v.id)):Promise.resolve({count:0}),
       supabase.from('saved_videos').select('video_id,videos(id,title,caption,media_url,media_type,moderation_status,thumbnail_url)').eq('user_id',sessionUser.id).order('created_at',{ascending:false}).limit(60),
       supabase.from('likes').select('video_id,videos(id,title,caption,media_url,media_type,moderation_status,thumbnail_url)').eq('user_id',sessionUser.id).order('created_at',{ascending:false}).limit(60)
      ]);
      if(active&&!cloudflareProfile)setProfileStats({followers:followers.count||0,following:following.count||0,likes:likes.count||0});
      if(active&&saved.data){const savedRows=await Promise.all(saved.data.map(async row=>{const v=row.videos;if(!v)return null;const {data:signed}= (v.media_url||'').startsWith('http')?{data:null}:await supabase.storage.from('vibewave-videos').createSignedUrl(v.media_url,1800);return {...v,preview_url:signed?.signedUrl||((v.media_url||'').startsWith('http')?v.media_url:'')}}));setSavedVideos(savedRows.filter(Boolean))}
      if(active&&liked.data){const likedRows=await Promise.all(liked.data.map(async row=>{const v=row.videos;if(!v)return null;const {data:signed}= (v.media_url||'').startsWith('http')?{data:null}:await supabase.storage.from('vibewave-videos').createSignedUrl(v.media_url,1800);return {...v,preview_url:signed?.signedUrl||((v.media_url||'').startsWith('http')?v.media_url:'')}}));setLikedVideos(likedRows.filter(Boolean))}
      if(active)setVideoLoading(false)
      setDraft({
        username:row.username||sessionUser.user_metadata?.username||'',
        full_name:row.full_name||sessionUser.user_metadata?.full_name||'',
        city:row.city||'',
        bio:row.bio||'',
        avatar_url:row.avatar_url||'',
        cover_url:row.cover_url||'',
        website_url:row.website_url||'',
        app_url:row.app_url||'',
        presence_visibility:row.presence_visibility||'everyone',
      })
      setLoading(false)
    }
    if(!supabase){setLoading(false);return}
    supabase.auth.getSession().then(({data})=>load(data.session?.user||null))
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{setTimeout(()=>load(session?.user||null),0)})
    return ()=>{active=false;subscription.unsubscribe()}
  },[])

  const change=(key,value)=>setDraft(current=>({...current,[key]:value}))
  const save=async event=>{
    event.preventDefault()
    if(!user||saving)return
    const username=draft.username.trim().toLowerCase()
    if(!/^[a-z0-9_]{3,24}$/.test(username)){setNotice('Username must be 3–24 characters using letters, numbers or underscores.');return}
    if(draft.bio.length>300){setNotice('Your bio must be 300 characters or fewer.');return}
    for(const key of ['avatar_url','cover_url','website_url','app_url']){
      const value=draft[key].trim()
      if(value){try{const parsed=new URL(value);if(!['https:','http:'].includes(parsed.protocol))throw new Error()}catch{setNotice('Photo and cover links must be valid HTTP or HTTPS URLs.');return}}
    }
    setSaving(true);setNotice('')
    try{
      const payload={
        username,
        full_name:draft.full_name.trim().slice(0,80),
        city:draft.city.trim().slice(0,80),
        bio:draft.bio.trim(),
        avatar_url:draft.avatar_url.trim()||null,
        cover_url:draft.cover_url.trim()||null,
        website_url:draft.website_url.trim()||null,
        app_url:draft.app_url.trim()||null,
        presence_visibility:draft.presence_visibility,
      }
      let data=null,error=null,linksNeedMigration=false,cloudflareSaved=false
      if(cloudflarePublicReadsEnabled){
        try{
          const {data:{session}}=await supabase.auth.getSession()
          if(session?.access_token){
            const result=await cloudflareApi.updateMyProfile({profile:{
              username:payload.username,full_name:payload.full_name,city:payload.city,bio:payload.bio,
              avatar_url:payload.avatar_url,cover_url:payload.cover_url,website_url:payload.website_url,app_url:payload.app_url,
              presence_visibility:payload.presence_visibility
            },accessToken:session.access_token})
            data={...result.profile,presence_visibility:draft.presence_visibility||'everyone'}
            cloudflareSaved=true
          }
        }catch(cloudflareError){
          if(cloudflareError.status!==401&&cloudflareError.status!==403)throw cloudflareError
        }
      }
      if(!cloudflareSaved){
        const result=await supabase.from('users').update(payload).eq('id',user.id)
          .select('username,full_name,city,bio,avatar_url,cover_url,website_url,app_url,presence_visibility,is_verified,phone_verified,created_at').single()
        data=result.data;error=result.error
        if(error&&/website_url|app_url|column/i.test(error.message||'')){
          const legacyPayload={...payload};delete legacyPayload.website_url;delete legacyPayload.app_url
          const legacy=await supabase.from('users').update(legacyPayload).eq('id',user.id)
            .select('username,full_name,city,bio,avatar_url,cover_url,presence_visibility,is_verified,phone_verified,created_at').single()
          data=legacy.data;error=legacy.error;linksNeedMigration=Boolean(draft.website_url.trim()||draft.app_url.trim())
        }
      }
      if(error)throw error
      setProfile({...data,website_url:data.website_url||'',app_url:data.app_url||''});setEditing(false);setNotice(linksNeedMigration?'Your profile details were saved. Website and app links will save after the profile-links database update is applied.':'Your profile has been saved.')
    }catch(error){setNotice(error.message||'Could not save your profile.')}
    finally{setSaving(false)}
  }

  if(loading)return <><PageHeading title="Your Profile" sub="Loading your account profile…"/><Card title="Profile"><p className="muted text-sm">Please wait.</p></Card></>
  if(!user)return <><PageHeading title="Your Profile" sub="Sign in to view and edit your creator profile."/><Card title="Sign in required"><Link className="btn-primary inline-flex" to="/auth">Sign in to VibeWave</Link></Card></>
  const joined=profile?.created_at?new Date(profile.created_at).toLocaleDateString(undefined,{month:'short',year:'numeric'}):'Recently joined'
  const initials=(profile?.full_name||user.email||'V').trim().slice(0,1).toUpperCase()
  return <>
    <PageHeading title="Your Profile" sub="Manage the public details shown on your VibeWave creator profile."/>
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/5">
      <div className="relative h-36 bg-gradient-to-r from-purple-950 via-purple-700 to-yellow-600">
        {profile?.cover_url&&<img src={profile.cover_url} alt="" className="h-full w-full object-cover"/>}
      </div>
      <div className="px-5 pb-5">
        <div className="-mt-12 flex items-end justify-between gap-3">
          {profile?.avatar_url?<img src={profile.avatar_url} alt="Profile" className="h-24 w-24 rounded-full border-4 border-black bg-zinc-900 object-cover"/>:<div className="grid h-24 w-24 place-items-center rounded-full border-4 border-black bg-purple-800 text-3xl font-black">{initials}</div>}
          <button className="rounded-full bg-white/10 px-4 py-2 text-xs" onClick={()=>{setNotice('');setEditing(value=>!value)}}>{editing?'Close editor':'Edit Profile'}</button>
        </div>
        <h2 className="mt-3 text-2xl font-black">{profile?.full_name||'VibeWave creator'}</h2>
        <p className="muted text-sm">@{profile?.username||'username-not-set'}</p>
        <div className="mt-3 grid grid-cols-4 gap-2 rounded-xl border border-white/10 bg-black/20 p-3 text-center"><div><b className="block text-lg">{myVideos.length}</b><span className="muted text-[10px]">Videos</span></div><div><b className="block text-lg">{profileStats.followers}</b><span className="muted text-[10px]">Followers</span></div><div><b className="block text-lg">{profileStats.following}</b><span className="muted text-[10px]">Following</span></div><div><b className="block text-lg">{profileStats.likes}</b><span className="muted text-[10px]">Likes</span></div></div>
        <button type="button" disabled={!profile?.username} onClick={async()=>{if(!profile?.username){setNotice('Set a username before sharing your profile.');return}const url=window.location.origin+'/app/profile/'+encodeURIComponent(profile.username);try{if(navigator.share){await navigator.share({title:profile.full_name||'VibeWave creator',url});setNotice('Profile share opened.');return}}catch(error){if(error?.name==='AbortError')return}try{await navigator.clipboard.writeText(url);setNotice('Profile link copied.')}catch{setNotice('Could not copy automatically. Use this profile link: '+url)}}} className="mt-3 rounded-full bg-wave-purple px-4 py-2 text-xs font-semibold disabled:opacity-50">Share Profile</button>
        {profile?.bio&&<p className="mt-2 text-sm">{profile.bio}</p>}
        <p className="muted mt-2 text-xs">{[profile?.city,joined].filter(Boolean).join(' · ')}</p>
        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          {profile?.is_verified&&<span className="rounded-full bg-blue-500/15 px-3 py-2 text-blue-300">Verified</span>}
          {profile?.phone_verified&&<span className="rounded-full bg-green-500/15 px-3 py-2 text-green-300">Phone verified</span>}
          <span className="rounded-full bg-white/10 px-3 py-2 text-zinc-300">{profile?.presence_visibility==='hidden'?'Presence hidden':profile?.presence_visibility==='followers'?'Visible to followers':'Presence visible'}</span>
        </div>
      </div>
    </div>
    {editing&&<Card title="Edit your profile">
      <form className="space-y-3" onSubmit={save}>
        <label className="block text-sm">Username<input className="field mt-1" maxLength={24} value={draft.username} onChange={e=>change('username',e.target.value)} required/></label>
        <label className="block text-sm">Full name<input className="field mt-1" maxLength={80} value={draft.full_name} onChange={e=>change('full_name',e.target.value)}/></label>
        <label className="block text-sm">City<input className="field mt-1" maxLength={80} value={draft.city} onChange={e=>change('city',e.target.value)}/></label>
        <label className="block text-sm">Bio<textarea className="field mt-1" rows="3" maxLength={300} value={draft.bio} onChange={e=>change('bio',e.target.value)} placeholder="Tell people a little about yourself."/></label>
        <label className="block text-sm">Profile photo URL<input className="field mt-1" type="url" value={draft.avatar_url} onChange={e=>change('avatar_url',e.target.value)} placeholder="https://…"/></label>
        <label className="block text-sm">Cover photo URL<input className="field mt-1" type="url" value={draft.cover_url} onChange={e=>change('cover_url',e.target.value)} placeholder="https://…"/></label>
        <label className="block text-sm">Website link<input className="field mt-1" type="url" value={draft.website_url} onChange={e=>change('website_url',e.target.value)} placeholder="https://yourwebsite.com"/></label>
        <label className="block text-sm">Your app link<input className="field mt-1" type="url" value={draft.app_url} onChange={e=>change('app_url',e.target.value)} placeholder="https://yourapp.com or app-store link"/></label>
        <label className="block text-sm">Online presence<select className="field mt-1" value={draft.presence_visibility} onChange={e=>change('presence_visibility',e.target.value)}><option value="everyone">Everyone</option><option value="followers">Followers only</option><option value="hidden">Hidden</option></select></label>
        <button className="btn-primary w-full" type="submit" disabled={saving}>{saving?'Saving…':'Save profile'}</button>
        <p className="muted text-xs">Add your personal website and app links. Only HTTP or HTTPS links are accepted.</p>
      </form>
    </Card>}
    {notice&&<p className="mt-3 rounded-xl bg-white/5 p-3 text-sm text-purple-200" role="status">{notice}</p>}
    <div className="mt-5 flex flex-wrap gap-2">{['Videos','Pictures','Liked','Saved','About'].map(x=><button key={x} onClick={()=>setTab(x)} className={'rounded-full px-4 py-2 text-sm '+(tab===x?'bg-wave-purple':'bg-white/5')}>{x}</button>)}</div>
    <Card title={tab}>
      {tab==='Pictures'?(myVideos.filter(v=>v.media_type==='image').length?<div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{myVideos.filter(v=>v.media_type==='image').map(v=><article key={v.id} className="overflow-hidden rounded-xl border border-white/10"><img src={v.preview_url} alt={v.title||'My picture'} className="aspect-square w-full object-cover"/><p className="p-2 text-xs">{v.title||v.caption||'My picture'} · {v.moderation_status}</p></article>)}</div>:<p className="muted py-6 text-center text-sm">Your picture posts will appear here.</p>):tab==='Videos' ? (videoLoading?<p className="muted text-sm">Loading your uploads…</p>:myVideos.length?<div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{myVideos.filter(v=>v.media_type==='video').map(v=><article key={v.id} className="overflow-hidden rounded-xl border border-white/10 bg-black/20"><div className="relative aspect-[3/4] bg-black">{v.preview_url&&<video src={v.preview_url} className="h-full w-full object-cover" preload="metadata" playsInline/>}<span className={`absolute left-2 top-2 rounded-full px-2 py-1 text-[10px] ${v.moderation_status==='approved'?'bg-green-700':'bg-yellow-700'}`}>{v.moderation_status==='approved'?'Approved':v.moderation_status==='rejected'?'Rejected':'Pending'}</span></div><div className="p-2"><b className="block truncate text-xs">{v.title||v.caption||'My video'}</b>{v.moderation_status==='rejected'&&v.moderation_reason&&<p className="mt-1 text-[10px] text-red-200">{v.moderation_reason}</p>}</div></article>)}</div>:<div className="py-7 text-center"><div className="mx-auto mb-3 grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-violet-700 to-purple-950 text-yellow-300"><Video size={30}/></div><b>Your creator journey starts here</b><p className="muted mt-1 text-xs">Share your first video with the VibeWave community.</p><Link to="/app/create" className="btn-primary mt-4 inline-flex">Upload Your First Video</Link></div>) : tab==='Liked'?(likedVideos.length?<div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{likedVideos.map(v=><article key={v.id} className="overflow-hidden rounded-xl border border-white/10"><div className="aspect-[3/4] bg-black">{v.preview_url&&<video src={v.preview_url} poster={v.thumbnail_url||undefined} className="h-full w-full object-cover" controls playsInline preload="metadata"/>}</div><p className="truncate p-2 text-xs">{v.title||v.caption||'Liked video'}</p></article>)}</div>:<div className="py-7 text-center"><b>No liked videos yet</b><p className="muted mt-1 text-xs">Videos you like on Home will appear here.</p><Link to="/app" className="btn-primary mt-3 inline-flex">Explore Home</Link></div>):tab==='Saved'?(savedVideos.length?<div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{savedVideos.map(v=><article key={v.id} className="overflow-hidden rounded-xl border border-white/10"><div className="aspect-[3/4] bg-black">{v.preview_url&&<video src={v.preview_url} className="h-full w-full object-cover" controls playsInline preload="metadata"/>}</div><p className="truncate p-2 text-xs">{v.title||v.caption||'Saved video'}</p></article>)}</div>:<div className="py-7 text-center"><b>No saved videos yet</b><p className="muted mt-1 text-xs">Save videos from Home to find them here.</p><Link to="/app" className="btn-primary mt-3 inline-flex">Explore Home</Link></div>):tab==='About'?<p className="muted text-sm">Your profile details are shown above. Creator verification and monetization badges are displayed only when confirmed by the platform.</p>:<p className="muted text-sm">{tab} are loading from your VibeWave account.</p>}
    </Card>
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <Link className="btn-primary text-center" to="/app/wallet">My Wallet</Link>
      <Link className="rounded-full bg-white/10 px-5 py-3 text-center text-sm" to="/app/earnings">My Earnings</Link>
      <Link className="rounded-full bg-white/10 px-5 py-3 text-center text-sm" to="/app/data">My Data</Link>
      <Link className="rounded-full bg-white/10 px-5 py-3 text-center text-sm" to="/app/verification">Get Verified</Link>
    </div>
  </>
}
function safeExternalUrl(value){try{const url=new URL(String(value||''));return ['https:','http:'].includes(url.protocol)?url.href:''}catch{return ''}}

function PublicProfilePage(){
 const {username}=useParams()
 const [profile,setProfile]=useState(null),[videos,setVideos]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[sensitiveRevealed,setSensitiveRevealed]=useState(new Set())
 useEffect(()=>{
  let active=true
  const load=async()=>{
   setLoading(true);setError('');setProfile(null);setVideos([])
   try{
    if(cloudflarePublicReadsEnabled){
     try{
      const [profileResult,videoResult]=await Promise.all([
       cloudflareApi.getPublicProfile(username),
       cloudflareApi.getPublicProfileVideos({username,limit:30})
      ])
      if(!profileResult.profile)throw new Error('Creator profile was not returned.')
      // D1 may have the creator row before legacy video records have been migrated.
      // If D1 reports approved posts but returns none, use the existing Supabase
      // read path rather than showing a misleading empty public profile.
      const cloudflareVideos=videoResult.videos||[]
      if(Number(profileResult.profile.video_count||0)===0||cloudflareVideos.length>0){
       let profileWithLinks=profileResult.profile
       if(supabase){try{const {data:links}=await supabase.from('users').select('website_url,app_url').eq('username',username).maybeSingle();if(links)profileWithLinks={...profileWithLinks,website_url:links.website_url||null,app_url:links.app_url||null}}catch{}}
       if(active){setProfile(profileWithLinks);setVideos(cloudflareVideos);setLoading(false)}
       return
      }
     }catch(cloudflareError){
      // Keep the existing Supabase-backed profile readable while D1 data is being migrated.
     }
    }
    if(!supabase)throw new Error('Creator profiles are temporarily unavailable.')
    let {data:creator,error:profileError}=await supabase.from('users')
     .select('id,username,full_name,avatar_url,cover_url,bio,website_url,app_url,is_verified,created_at,account_status')
     .eq('username',username).eq('account_status','active').maybeSingle()
    if(profileError&&/website_url|app_url|column/i.test(profileError.message||'')){
     const legacy=await supabase.from('users').select('id,username,full_name,avatar_url,cover_url,bio,is_verified,created_at,account_status').eq('username',username).eq('account_status','active').maybeSingle()
     creator=legacy.data;profileError=legacy.error
    }
    if(profileError)throw profileError
    if(!creator)throw new Error('This creator profile could not be found.')
    let {data:rows,error:videosError}=await supabase.from('videos')
     .select('id,title,caption,media_type,media_url,thumbnail_url,view_count,created_at,is_sensitive,ai_generated_status,fact_check_status,fact_check_reason,fact_check_sources')
     .eq('user_id',creator.id).eq('moderation_status','approved').order('created_at',{ascending:false}).limit(30)
    if(videosError&&/ai_generated_status|fact_check_status|column/i.test(videosError.message||'')){
     const legacy=await supabase.from('videos').select('id,title,caption,media_type,media_url,thumbnail_url,view_count,created_at').eq('user_id',creator.id).eq('moderation_status','approved').order('created_at',{ascending:false}).limit(30)
     rows=legacy.data;videosError=legacy.error
    }
    if(videosError)throw videosError
    const visibleVideos=await Promise.all((rows||[]).map(async video=>{
     if(!video.media_url||video.media_url.startsWith('http'))return {...video,preview_url:video.media_url||''}
     const {data:signed,error:signedError}=await supabase.storage.from('vibewave-videos').createSignedUrl(video.media_url,1800)
     return {...video,preview_url:signedError?'':signed?.signedUrl||''}
    }))
    if(active){setProfile({...creator,video_count:visibleVideos.length});setVideos(visibleVideos);setLoading(false)}
   }catch(loadError){if(active){setError(loadError.message||'Could not load this creator profile.');setLoading(false)}}
  }
  load()
  return ()=>{active=false}
 },[username])
 if(loading)return <><PageHeading title="Creator profile" sub="Loading public creator details…"/><Card title="Please wait"><p className="muted text-sm">Loading creator posts.</p></Card></>
 if(error||!profile)return <><PageHeading title="Creator profile" sub="Public VibeWave creator page."/><Card title="Profile unavailable"><p className="muted text-sm">{error||'This creator profile could not be found.'}</p><Link className="btn-primary mt-4 inline-flex" to="/app">Back to VibeWave</Link></Card></>
 const joined=profile.created_at?new Date(profile.created_at).toLocaleDateString(undefined,{month:'short',year:'numeric'}):''
 return <><PageHeading title={profile.full_name||'VibeWave creator'} sub={'@'+profile.username}/><section className="overflow-hidden rounded-2xl border border-white/10 bg-white/5"><div className="h-36 bg-gradient-to-r from-purple-950 via-purple-700 to-yellow-600">{profile.cover_url&&<img src={profile.cover_url} alt="" className="h-full w-full object-cover"/>}</div><div className="px-5 pb-5"><div className="-mt-12"><div className="grid h-24 w-24 place-items-center overflow-hidden rounded-full border-4 border-black bg-purple-800 text-3xl font-black">{profile.avatar_url?<img src={profile.avatar_url} alt="" className="h-full w-full object-cover"/>:(profile.full_name||profile.username||'V').slice(0,1).toUpperCase()}</div></div><h2 className="mt-3 text-2xl font-black">{profile.full_name||'VibeWave creator'}</h2><p className="muted text-sm">@{profile.username}</p>{profile.is_verified&&<span className="mt-2 inline-flex rounded-full bg-blue-500/15 px-3 py-1 text-xs text-blue-300">Verified creator</span>}{profile.bio&&<p className="mt-3 whitespace-pre-wrap text-sm">{profile.bio}</p>}{(profile.website_url||profile.app_url)&&<div className="mt-3 flex flex-wrap gap-2 text-sm">{safeExternalUrl(profile.website_url)&&<a href={safeExternalUrl(profile.website_url)} target="_blank" rel="noopener noreferrer" className="rounded-full bg-white/10 px-3 py-2 text-sky-300">Website ↗</a>}{safeExternalUrl(profile.app_url)&&<a href={safeExternalUrl(profile.app_url)} target="_blank" rel="noopener noreferrer" className="rounded-full bg-white/10 px-3 py-2 text-purple-300">My app ↗</a>}</div>}{joined&&<p className="muted mt-3 text-xs">Joined {joined}</p>}<p className="muted mt-3 text-xs">{Number(profile.video_count??videos.length).toLocaleString()} posts · {Number(profile.follower_count||0).toLocaleString()} followers</p></div></section><div className="mb-3 mt-6 flex items-center justify-between"><h2 className="text-lg font-bold">Posts</h2><span className="muted text-xs">{videos.length} shown</span></div>{!videos.length?<Card title="No public posts yet"><p className="muted text-sm">This creator has no public posts to show right now.</p></Card>:<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{videos.map(video=><article key={video.id} className="overflow-hidden rounded-xl border border-white/10 bg-white/5">{video.is_sensitive&&!sensitiveRevealed.has(video.id)?<div className="grid min-h-64 place-items-center bg-gradient-to-br from-amber-950 via-zinc-950 to-red-950 p-5 text-center"><div><div className="text-3xl">⚠️</div><p className="mt-2 text-xs font-bold uppercase tracking-widest text-amber-300">Sensitive content warning</p><h3 className="mt-2 text-lg font-black">This post may be distressing</h3><p className="mt-2 text-sm text-zinc-200">It may show frightening events, violence, injuries or people who have been hurt. VibeWave recommends that viewers do not watch distressing footage.</p><p className="mt-3 text-sm font-semibold">Do you still want to watch?</p><div className="mt-4 flex flex-wrap justify-center gap-2"><button onClick={()=>setSensitiveRevealed(v=>new Set(v).add(video.id))} className="rounded-full bg-amber-400 px-4 py-2 text-sm font-black text-black">Yes, continue watching</button><button onClick={()=>setVideos(v=>v.filter(x=>x.id!==video.id))} className="rounded-full bg-white/10 px-4 py-2 text-sm">No, skip</button></div></div></div>:video.media_url||video.preview_url?<>{video.media_type==='image'?<img src={video.preview_url||video.media_url} alt={video.caption||'Creator post'} className="max-h-[65vh] w-full bg-black object-contain"/>:<video src={video.preview_url||video.media_url} poster={video.thumbnail_url||undefined} controls playsInline preload="metadata" className="max-h-[65vh] w-full bg-black object-contain"/>}</>:<div className="bg-black p-8 text-center text-sm text-zinc-400">Media is unavailable.</div>}<div className="p-3"><p className="whitespace-pre-wrap text-sm">{video.caption||video.title||''}</p>{video.fact_check_status==='likely_false'&&<details className="mt-3 rounded-xl border border-red-500/60 bg-red-950/35 p-3"><summary className="cursor-pointer list-none"><span className="inline-flex rounded-full bg-red-600 px-3 py-1 text-xs font-black tracking-wide text-white">FAKE NEWS</span><span className="ml-2 text-xs text-red-200">Tap to see the AI fact-check and sources</span></summary><p className="mt-2 text-xs text-red-100">{video.fact_check_reason||'Multiple credible sources appear to contradict the central claim. Review the sources before drawing a conclusion.'}</p>{Array.isArray(video.fact_check_sources)&&video.fact_check_sources.length>0&&<ul className="mt-2 space-y-1 text-xs">{video.fact_check_sources.map((source,index)=>{const url=safeExternalUrl(typeof source==='string'?source:source.url);return url?<li key={index}><a href={url} target="_blank" rel="noopener noreferrer" className="underline">{typeof source==='string'?url:(source.title||url)}</a></li>:null})}</ul>}</details>}{video.fact_check_status==='potential_misinformation'&&<details className="mt-3 rounded-xl border border-amber-400/40 bg-amber-950/25 p-3"><summary className="cursor-pointer list-none"><span className="inline-flex rounded-full bg-amber-500 px-3 py-1 text-xs font-black tracking-wide text-black">POTENTIAL MISINFORMATION</span><span className="ml-2 text-xs text-amber-100">Evidence is not conclusive · tap for context</span></summary><p className="mt-2 text-xs text-amber-100">{video.fact_check_reason||'The claim may be misleading, but the available evidence is not strong enough to label it false.'}</p>{Array.isArray(video.fact_check_sources)&&video.fact_check_sources.length>0&&<ul className="mt-2 space-y-1 text-xs">{video.fact_check_sources.map((source,index)=>{const url=safeExternalUrl(typeof source==='string'?source:source.url);return url?<li key={index}><a href={url} target="_blank" rel="noopener noreferrer" className="underline">{typeof source==='string'?url:(source.title||url)}</a></li>:null})}</ul>}</details>}{video.ai_generated_status==='likely_ai'&&<span className="mt-2 inline-flex rounded-full border border-violet-400/40 bg-violet-500/15 px-3 py-1 text-xs font-semibold text-violet-200">AI-GENERATED WRITING · likely</span>}<p className="muted mt-2 text-xs">{Number(video.view_count||0).toLocaleString()} views · {new Date(video.created_at).toLocaleDateString()}</p></div></article>)}</div>}<Link className="mt-6 inline-flex rounded-full bg-white/10 px-4 py-2 text-sm" to="/app">Explore VibeWave</Link></>
}
function SettingsPage(){return <><PageHeading title="Settings & Privacy" sub="Your account settings and privacy controls."/><Card title="Account deletion and data export"><p className="muted text-sm">Secure data export, account deactivation and permanent account deletion are not yet connected to verified server-side workflows. No local-only button will claim to delete or export your data.</p><p className="mt-3 text-xs text-yellow-200">You can contact support@ustadgglobalservices.com for account assistance while these controls are being completed.</p></Card><Card title="Safety preferences"><p className="muted text-sm">Kids Safe Mode, presence controls and personalized safety preferences will be available after persistent account settings are implemented.</p></Card></>}
function AIControlPanel(){
 const [aiStatus,setAiStatus]=useState('checking');
 useEffect(()=>{
  let active=true;
  cloudflareApi.getIntegrationStatus()
   .then(payload=>{if(active)setAiStatus(payload.integrations?.ai?.configured?'configured':'unavailable')})
   .catch(()=>{if(active)setAiStatus('unknown')});
  return ()=>{active=false};
 },[]);
 return <div className="space-y-4"><Card title="AI content analysis">
  <p className="muted text-sm">AI content analysis checks text only. It does not delay publication. If the service is unavailable, no AI result is claimed and the creator is notified.</p>
  <div className="mt-3 rounded-xl border border-white/10 bg-white/[.03] p-3 text-sm" role="status" aria-live="polite">
   {aiStatus==='checking'&&<span className="muted">Checking the connected AI service…</span>}
   {aiStatus==='configured'&&<span className="text-emerald-300">AI service secret detected. This confirms configuration only, not that every analysis request succeeds.</span>}
   {aiStatus==='unavailable'&&<span className="text-amber-200">AI analysis is not configured. No AI moderation or text analysis is currently being performed. Add the OPENAI_API_KEY as a secret on the Cloudflare Worker, then verify the connection.</span>}
   {aiStatus==='unknown'&&<span className="text-amber-200">AI service status could not be checked. Do not assume that posts are being scanned.</span>}
  </div>
  <p className="mt-3 text-xs text-yellow-200">Current limitation: analysis checks title and caption text only. It does not inspect image pixels or video frames. AI-writing detection is an estimate, not proof; fact-check labels require web evidence and can still be wrong. Keep human reporting, appeals and administrator takedown available.</p>
 </Card></div>
}
function SimplePage({path}){const title=titles[path]||path.split('/').pop();return <><PageHeading title={title} sub="This VibeWave feature is not enabled yet."/><Card title="Feature unavailable"><p className="muted text-sm">This section will become active when its real database workflow, permissions, moderation and service integrations have been completed. No sample records, fake controls or pretend transactions are shown.</p></Card></>}
const VIBEWAVE_PENDING_SIGNUP_KEY = 'vibewave.pendingSignup.v1'
function readPendingSignup(){
  try{
    const saved=JSON.parse(window.localStorage.getItem(VIBEWAVE_PENDING_SIGNUP_KEY)||'null')
    if(saved&&typeof saved.email==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(saved.email))return saved
  }catch{}
  return null
}
function savePendingSignup(email){
  try{window.localStorage.setItem(VIBEWAVE_PENDING_SIGNUP_KEY,JSON.stringify({email:email.trim().toLowerCase(),createdAt:new Date().toISOString()}))}catch{}
}
function clearPendingSignup(){
  try{window.localStorage.removeItem(VIBEWAVE_PENDING_SIGNUP_KEY)}catch{}
}
function AuthPage(){
  const navigate=useNavigate()
  const [tab,setTab]=useState('Register')
  const [step,setStep]=useState(()=>readPendingSignup()?'verify':'form')
  const [msg,setMsg]=useState('')
  const [busy,setBusy]=useState(false)
  const [show,setShow]=useState(false)
  const [mfaFactorId,setMfaFactorId]=useState('')
  const [mfaCode,setMfaCode]=useState('')
  const [mfaQr,setMfaQr]=useState('')
  const [mfaSecret,setMfaSecret]=useState('')
  const [password,setPassword]=useState('')
  const [terms,setTerms]=useState(false)
  const [country,setCountry]=useState('NG')
  const [gender,setGender]=useState('')
  const [data,setData]=useState(()=>({email:readPendingSignup()?.email||'',username:'',fullName:'',phone:'',dateOfBirth:'',city:'',otp:''}))
  useEffect(()=>{if(!supabase)return;let active=true;let adminMfaStarted=false;const handle=(event,session)=>{if(event==='PASSWORD_RECOVERY'){setTab('Forgot password');setStep('reset');setMsg('Choose a new password for your VibeWave account.')}else if(session&&['SIGNED_IN','INITIAL_SESSION'].includes(event)){clearPendingSignup();if(session.user?.app_metadata?.role==='admin'){if(event==='INITIAL_SESSION'&&!adminMfaStarted){adminMfaStarted=true;setTimeout(()=>{if(active)startAdminMfa().catch(err=>{if(active)setMsg(err.message||'Could not start administrator verification.')})},0)}return}navigate('/app',{replace:true})}};supabase.auth.getSession().then(({data})=>{if(active&&data.session)handle('INITIAL_SESSION',data.session)});const {data:{subscription}}=supabase.auth.onAuthStateChange(handle);return ()=>{active=false;subscription.unsubscribe()}},[])
  const strength=password.length>=12?'Strong':password.length>=8?'Good':'Weak'
  const update=(key,value)=>setData(v=>({...v,[key]:value}))
  const email=data.email.trim().toLowerCase()
  const field=(name,key,type='text',required=true)=><label className="block text-sm" key={key}>{name}<input required={required} className="field mt-1" type={type} value={data[key]||''} onChange={e=>update(key,e.target.value)} placeholder={name} autoComplete={key==='email'?'email':key==='username'?'username':undefined}/></label>
  const switchTab=t=>{setTab(t);setStep('form');setMsg('');setBusy(false)}
  const startAdminMfa=async()=>{const {data:factors,error}=await supabase.auth.mfa.listFactors();if(error)throw error;const verified=factors?.totp?.find(f=>f.status==='verified');if(verified){setMfaFactorId(verified.id);setStep('mfa');setMsg('Administrator account detected. Enter your authenticator code to continue.');return}const pending=factors?.totp?.find(f=>f.status!=='verified'&&f.friendly_name==='VibeWave Admin');if(pending){const {error:removeError}=await supabase.auth.mfa.unenroll({factorId:pending.id});if(removeError)throw new Error('An unfinished VibeWave Admin authenticator setup already exists and could not be reset. Please contact support. '+removeError.message)}const enrolled=await enrollAdminTotp();setMfaFactorId(enrolled.factorId);setMfaQr(enrolled.qrCode);setMfaSecret(enrolled.secret);setStep('mfa-enroll');setMsg('Set up administrator two-factor authentication. Scan the QR code or enter the manual setup key, then enter the 6-digit code.')}
  const handleSubmit=async e=>{
    e.preventDefault()
    setMsg('')
    if(busy)return
    if(tab==='Register'){
      if(!terms){setMsg('Please agree to the Terms, Privacy Policy and Community Guidelines.');return}
      if(password.length<8){setMsg('Password must contain at least 8 characters.');return}
      if(!/^[a-zA-Z0-9_]{3,24}$/.test(data.username.trim())){setMsg('Username must be 3–24 characters and contain only letters, numbers or underscores.');return}
      const dob=new Date(data.dateOfBirth+'T00:00:00')
      const age=(Date.now()-dob.getTime())/(365.2425*24*60*60*1000)
      if(!data.dateOfBirth||!Number.isFinite(dob.getTime())||age<13){setMsg('You must be at least 13 years old to create a VibeWave account.');return}
      if(age>120){setMsg('Please enter a valid date of birth.');return}
      let normalizedPhone='';
      try{normalizedPhone=normalizePhoneForCountry(data.phone,country)}catch(phoneError){setMsg(phoneError.message);return}
      setBusy(true)
      try{
        const signupResult=await signUpWithEmail({email,password,profile:{username:data.username,fullName:data.fullName,phone:normalizedPhone,country:getSelectedCountry(country)?.name||'Other',city:data.city,dateOfBirth:data.dateOfBirth,gender},emailRedirectTo:VIBEWAVE_AUTH_REDIRECT})
        if(signupResult.alreadyConfirmed){
          clearPendingSignup()
          setTab('Login')
          setStep('form')
          setMsg('This email is already registered and confirmed. Sign in with your existing password, or use Forgot password if you need to reset it.')
        }else if(signupResult.existingAccount){
          savePendingSignup(email)
          setStep('verify')
          setMsg('An account with this email already exists, but its confirmation status is not available here. If you have not verified it, you can request another confirmation email below. If it is already verified, return to sign in. We will not claim an email was delivered unless delivery is confirmed.')
        }else{
          savePendingSignup(email)
          setStep('verify')
          setMsg('Your registration has been saved in VibeWave. We requested email confirmation, but we cannot confirm that the message was delivered. Check your inbox and spam folder. If no email arrives, the email sender configuration needs attention.')
        }
      }catch(err){setMsg(err.message||'Could not create your account. Please try again.')}
      finally{setBusy(false)}
      return
    }
    if(tab==='Login'){
      setBusy(true)
      try{
        const result=await signInWithEmail({email,password})
        const {data:accountStatus,error:accountError}=await supabase.rpc('vw_my_account_status')
        if(accountError)throw accountError
        if(accountStatus?.status!=='active'){await signOut();throw new Error('This VibeWave account is '+accountStatus?.status+'. Contact support if you believe this is an error.')}
        clearPendingSignup()
        if(result.user?.app_metadata?.role==='admin'){await startAdminMfa()}
        else{setMsg('You are signed in successfully.');navigate('/app',{replace:true})}
      }catch(err){setMsg(err.message||'Login failed. Check your email and password.')}
      finally{setBusy(false)}
      return
    }
    setBusy(true)
    try{
      await requestPasswordReset({email,redirectTo:VIBEWAVE_AUTH_REDIRECT})
      setMsg('If this email belongs to an account, VibeWave accepted the password-reset request. This does not confirm delivery. Check your inbox and spam folder; if no message arrives, the email sender configuration needs attention.')
    }catch(err){setMsg(err.message||'Could not request a password reset.')}
    finally{setBusy(false)}
  }
  const verifyAdminMfa=async()=>{if(!/^\d{6}$/.test(mfaCode)){setMsg('Enter the 6-digit authenticator code.');return}setBusy(true);setMsg('');try{await verifyTotp({factorId:mfaFactorId,code:mfaCode});navigate('/admin',{replace:true})}catch(err){setMsg(err.message||'Administrator verification failed.')}finally{setBusy(false)}}
  const saveNewPassword=async()=>{if(password.length<8){setMsg('New password must contain at least 8 characters.');return}setBusy(true);setMsg('');try{await updateAccountPassword({password});setMsg('Password updated successfully.');navigate('/app',{replace:true})}catch(err){setMsg(err.message||'Could not update your password.')}finally{setBusy(false)}}
  const verify=async()=>{
    if(!/^\d{6}$/.test(data.otp.trim())){setMsg('Enter the 6-digit code from your email.');return}
    setBusy(true);setMsg('')
    try{await verifyEmailSignup({email,token:data.otp});clearPendingSignup();const {data:{user}}=await supabase.auth.getUser();if(user?.app_metadata?.role==='admin'){await startAdminMfa()}else{setMsg('Email verified. Your VibeWave account is ready.');navigate('/app',{replace:true})}}
    catch(err){setMsg(err.message||'The code could not be verified. Check it and try again.')}
    finally{setBusy(false)}
  }
  const sendPhoneCode=async()=>{setBusy(true);setMsg('');try{await sendPhoneOtp({phone:data.phone});setMsg('SMS verification code requested. Check your phone. If no message arrives, confirm the SMS provider is enabled in Supabase.')}catch(err){setMsg(err.message||'Could not send SMS code. Check the SMS provider configuration.')}finally{setBusy(false)}}
  const confirmPhoneCode=async()=>{setBusy(true);setMsg('');try{await verifyPhoneOtp({token:data.otp});const {data:{user}}=await supabase.auth.getUser();const {data:accountStatus,error:accountError}=await supabase.rpc('vw_my_account_status');if(accountError)throw accountError;if(accountStatus?.status!=='active'){await signOut();throw new Error('This VibeWave account is '+accountStatus?.status+'. Contact support if you believe this is an error.')}if(user?.app_metadata?.role==='admin'){await startAdminMfa()}else{navigate('/app',{replace:true})}}catch(err){setMsg(err.message||'Phone verification failed. Check the code and try again.')}finally{setBusy(false)}}
  const resend=async()=>{
    setBusy(true);setMsg('')
    try{
      await resendSignupEmail({email,redirectTo:VIBEWAVE_AUTH_REDIRECT})
      setMsg('VibeWave accepted the resend request. This does not confirm that an email or code was delivered. Check your inbox and spam folder. Your registration remains saved on this device; if the email never arrives, the sender configuration needs to be fixed.')
    }
    catch(err){
      if(/already confirmed|user is already confirmed/i.test(err.message||'')){
        setTab('Login');setStep('form')
        setMsg('This email is already verified. Please sign in, or use Forgot password if needed.')
      }else setMsg(err.message||'Could not resend the verification code.')
    }
    finally{setBusy(false)}
  }
  return <div className="mx-auto max-w-xl">
    <PageHeading title={tab==='Register'?'Create Your Account':tab==='Login'?'Welcome Back':'Reset Your Password'} sub="Join VibeWave by USTADg Global Services."/>
    <Card title={step==='verify'?'Verify your email':step==='phone'?'Verify your phone':tab}>
      {step==='form'&&<div className="mb-5 flex flex-wrap gap-2">{['Register','Login','Forgot password'].map(t=><button key={t} onClick={()=>switchTab(t)} className={'rounded-full px-3 py-2 text-xs '+(tab===t?'bg-wave-purple':'bg-white/5')}>{t}</button>)}</div>}
      {step==='mfa'||step==='mfa-enroll'?<div className="space-y-3">{step==='mfa-enroll'&&mfaQr&&<div className="rounded-xl bg-white p-4 text-center"><img src={mfaQr} alt="Administrator authenticator setup QR code" className="mx-auto max-h-56"/><p className="mt-2 text-xs text-black">Scan this code with an authenticator app and keep the secret private.</p>{mfaSecret&&<div className="mt-3 rounded-lg bg-zinc-100 p-3 text-left"><p className="text-xs font-semibold text-zinc-700">Manual setup key</p><p className="mt-1 select-all break-all font-mono text-sm tracking-wider text-zinc-950" aria-label="Authenticator manual setup key">{mfaSecret}</p><button type="button" className="mt-2 rounded-lg bg-zinc-800 px-3 py-2 text-xs text-white" onClick={()=>{navigator.clipboard?.writeText(mfaSecret).then(()=>setMsg('Manual setup key copied. Keep it private.')).catch(()=>setMsg('Select and copy the manual setup key above.'))}}>Copy setup key</button><p className="mt-2 text-xs text-zinc-600">If you cannot scan the QR code, choose Enter setup key manually in your authenticator app.</p></div>}</div>}<p className="text-sm">{step==='mfa-enroll'?'Set up your authenticator app to protect administrator access.':'Enter the current 6-digit code from your authenticator app.'}</p><input className="field text-center text-xl tracking-[.4em]" inputMode="numeric" maxLength={6} placeholder="000000" value={mfaCode} onChange={e=>setMfaCode(e.target.value.replace(/\D/g,'').slice(0,6))}/><button className="btn-primary w-full" disabled={busy} onClick={verifyAdminMfa}>{busy?'Verifying…':'Verify and open Admin Panel'}</button></div>:step==='form'?<form className="space-y-3" onSubmit={handleSubmit}>
        {tab==='Register'?<>
          {field('Full Name','fullName')}
          {field('Unique Username','username')}
          {field('Email Address','email','email')}
          <label className="block text-sm">Phone Number (optional)<div className="mt-1 flex gap-2">{country!=='OTHER'&&<span className="inline-flex shrink-0 items-center rounded-xl border border-white/10 bg-white/5 px-3 text-sm text-purple-200">+{getSelectedCountry(country)?.callingCode||''}</span>}<input className="field min-w-0 flex-1" type="tel" value={data.phone} onChange={e=>update('phone',e.target.value)} placeholder={country==='OTHER'?'+1234567890':'Enter your number without the country code'} autoComplete="tel"/></div><span className="muted mt-1 block text-xs">{country==='OTHER'?'Enter the full international number, including + and country code.':'The selected country code will be added automatically. You may enter a leading zero or paste the full international number.'}</span></label>
          {field('Date of Birth','dateOfBirth','date')}
          <label className="block text-sm">Country<select className="field mt-1" value={country} onChange={e=>setCountry(e.target.value)}><option value="">Select your country</option>{COUNTRIES.map(x=><option key={x.iso} value={x.iso}>{x.name} (+{x.callingCode})</option>)}<option value="OTHER">Other — enter country code manually</option></select></label>
          {field('City','city')}
          <label className="block text-sm">Gender<div className="mt-2 flex gap-4">{['Male','Female','Prefer not to say'].map(x=><label key={x} className="flex items-center gap-2"><input type="radio" name="gender" checked={gender===x} onChange={()=>setGender(x)}/>{x}</label>)}</div></label>
          <label className="block text-sm">Password<div className="mt-1 flex gap-2"><input className="field" type={show?'text':'password'} value={password} onChange={e=>setPassword(e.target.value)} required minLength={8} autoComplete="new-password"/><button type="button" className="rounded-xl bg-white/10 px-3" onClick={()=>setShow(!show)}>{show?'Hide':'Show'}</button></div><span className="muted mt-1 block text-xs">Password strength: {strength} · Minimum 8 characters</span></label>
          <label className="flex gap-2 text-xs"><input type="checkbox" checked={terms} onChange={e=>setTerms(e.target.checked)}/>I agree to Terms, Privacy Policy and Community Guidelines, including No Nude and No Fake News rules.</label>
        </>:tab==='Login'?<>{field('Email Address','email','email')}{<label className="block text-sm">Password<div className="mt-1 flex gap-2"><input className="field" type={show?'text':'password'} value={password} onChange={e=>setPassword(e.target.value)} required autoComplete="current-password"/><button type="button" className="rounded-xl bg-white/10 px-3" onClick={()=>setShow(!show)}>{show?'Hide':'Show'}</button></div></label>}</>:field('Email Address','email','email')}
        <button className="btn-primary w-full" type="submit" disabled={busy}>{busy?'Please wait…':tab==='Register'?'Create Account':tab==='Login'?'Login':'Send Reset Link'}</button>
      </form>:step==='phone'?<div className="space-y-3"><p className="text-sm">Verify this mobile number to complete registration:</p><b>{data.phone}</b><button className="btn-primary w-full" disabled={busy} onClick={sendPhoneCode}>{busy?'Sending…':'Send SMS verification code'}</button><input className="field text-center text-xl tracking-[.4em]" inputMode="numeric" maxLength={6} placeholder="000000" value={data.otp} onChange={e=>update('otp',e.target.value.replace(/\D/g,'').slice(0,6))}/><button className="btn-primary w-full" disabled={busy} onClick={confirmPhoneCode}>{busy?'Verifying…':'Verify phone and continue'}</button><p className="muted text-xs">SMS delivery requires an active provider configured under Supabase Authentication → Providers → Phone. The code is generated and verified by Supabase Auth.</p></div>:step==='reset'?<div className="space-y-3"><p className="text-sm">Enter a new password for your account.</p><label className="block text-sm">New password<input className="field mt-1" type="password" value={password} onChange={e=>setPassword(e.target.value)} minLength={8} autoComplete="new-password"/></label><button className="btn-primary w-full" disabled={busy} onClick={saveNewPassword}>{busy?'Saving…':'Update password'}</button></div>:<div className="space-y-3">
        <p className="text-sm">A confirmation email was requested for <b>{email}</b>. If it arrives, open it and tap the confirmation link to return to VibeWave and activate your account. We cannot confirm delivery from this screen.</p>
        <p className="muted text-xs">If your email also contains a 6-digit code, you can enter it below instead.</p>
        <input className="field text-center text-xl tracking-[.4em]" inputMode="numeric" maxLength={6} placeholder="6-digit code (if provided)" value={data.otp} onChange={e=>update('otp',e.target.value.replace(/\D/g,'').slice(0,6))}/>
        <button className="btn-primary w-full" disabled={busy||data.otp.trim().length!==6} onClick={verify}>{busy?'Verifying…':'Verify with code'}</button>
        <button className="w-full text-sm text-purple-300" disabled={busy} onClick={resend}>Resend confirmation email</button>
        <button className="w-full rounded-xl border border-purple-400/30 px-3 py-2 text-sm text-purple-200" disabled={busy} onClick={()=>{setTab('Login');setStep('form');setMsg('If you have already confirmed this email, sign in here. If you have forgotten your password, choose Forgot password.')}}>Already verified? Go to sign in</button>
        <button className="w-full text-sm muted" disabled={busy} onClick={()=>{setTab('Register');setStep('form');setMsg('')}}>Back to registration</button>
        <p className="muted text-xs">Email verification is required for new accounts. Phone verification is optional. A successful resend request does not guarantee delivery; the email sender must be correctly configured.</p>
      </div>}
      {msg&&<p className="mt-4 rounded-xl bg-white/5 p-3 text-sm text-yellow-200" role="status">{msg}</p>}
    </Card>
    <Card title="Your first wave"><div className="grid gap-3 sm:grid-cols-3">{[['Create, Post, Earn','Make and share videos'],['Keep VibeWave Clean','No nude or sexual content'],['AI helps protect you','Safety and fact-check review']].map(([a,b])=><div key={a} className="rounded-xl bg-white/5 p-3"><b className="text-sm">{a}</b><p className="muted mt-1 text-xs">{b}</p></div>)}</div><p className="muted mt-3 text-xs">Users under 13 are not eligible. Server-side age and identity checks must be completed before public launch. Profile photo upload and phone SMS verification are not active yet.</p></Card>
  </div>
}
function AdminDashboard(){
 const [snapshot,setSnapshot]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 const load=async()=>{setLoading(true);setError('');try{const {data,error}=await supabase.rpc('vw_admin_dashboard');if(error)throw error;setSnapshot(data)}catch(e){setError(e.message||'Unable to load live platform metrics.')}finally{setLoading(false)}};
 useEffect(()=>{load()},[]);
 const stats=snapshot?[['Total Users',snapshot.total_users],['Active Users',snapshot.active_users],['Live Now',snapshot.live_now],['Videos',snapshot.videos],['Pending Videos',snapshot.pending_videos],['Subscribers',snapshot.subscribers],['Verified Users',snapshot.verified_users],['Banned Users',snapshot.banned_users],['Suspended Users',snapshot.suspended_users],['Open Reports',snapshot.open_reports],['Pending Withdrawals',snapshot.pending_withdrawals],['Wallet Funded',new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:0}).format(snapshot.wallet_funded||0)]]:[];
 return <div className="space-y-4"><div className="flex items-center justify-between gap-3"><p className="muted text-xs">{loading?'Loading live database metrics…':snapshot?'Live Supabase data':'No live data available'}</p><button className="rounded-full bg-white/10 px-3 py-2 text-xs" onClick={load}>Refresh</button></div>{error&&<p className="rounded-xl border border-red-400/30 p-3 text-sm text-red-200">{error}</p>}{snapshot&&<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{stats.map(([k,v])=><div key={k} className="rounded-xl border border-white/10 bg-white/5 p-3"><p className="muted text-xs">{k}</p><b className="mt-1 block text-xl">{typeof v==='number'?v.toLocaleString():v}</b></div>)}</div>}{!loading&&!snapshot&&!error&&<p className="muted text-sm">No dashboard data returned.</p>}<p className="muted text-xs">Metrics are queried from VibeWave's production database. Revenue and activity figures are shown only when recorded by verified backend transactions.</p></div>
}
function AdminWalletPanel(){return <Card title="Finance operations unavailable"><p className="muted text-sm">The financial ledger, Flutterwave checkout, Google Play purchase verification, payout providers and reconciliation webhooks are not connected. No balance, earnings split, withdrawal button or payment result is simulated. Finance controls will appear only after the server-side ledger and payment integrations are configured and tested.</p></Card>}
function RemoteFeaturePanel(){
 const [flags,setFlags]=useState([]),[selected,setSelected]=useState(null),[countries,setCountries]=useState('*'),[starts,setStarts]=useState(''),[ends,setEnds]=useState(''),[reason,setReason]=useState('Feature availability reviewed by platform administrator.'),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[message,setMessage]=useState('');const implementedKeys=new Set(['feed_enabled','media_uploads_enabled','comments_enabled','following_enabled','radio_enabled']);
 const load=async()=>{setLoading(true);setMessage('');try{const {data,error}=await supabase.rpc('vw_admin_list_feature_flags');if(error)throw error;setFlags((data||[]).map(x=>typeof x==='string'?JSON.parse(x):x))}catch(e){setMessage(e.message||'Could not load feature flags.')}finally{setLoading(false)}};
 useEffect(()=>{load()},[]);
 const edit=f=>{setSelected(f);setCountries((f.country_codes||['*']).join(','));setStarts(f.starts_at?new Date(f.starts_at).toISOString().slice(0,16):'');setEnds(f.ends_at?new Date(f.ends_at).toISOString().slice(0,16):'')};
 const save=async()=>{if(!selected)return;setBusy(true);setMessage('');try{const codes=countries.split(',').map(x=>x.trim().toUpperCase()).filter(Boolean);const {error}=await supabase.rpc('vw_admin_set_feature_flag',{feature_key:selected.feature_key,enabled:selected.enabled,country_codes:codes.length?codes:['*'],starts_at:starts?new Date(starts).toISOString():null,ends_at:ends?new Date(ends).toISOString():null,reason_text:reason});if(error)throw error;setMessage('Feature settings saved and audit logged.');setSelected(null);await load()}catch(e){setMessage(e.message||'Could not save feature settings.')}finally{setBusy(false)}};
 const toggle=async f=>{setBusy(true);setMessage('');try{const {error}=await supabase.rpc('vw_admin_set_feature_flag',{feature_key:f.feature_key,enabled:!f.enabled,country_codes:f.country_codes||['*'],starts_at:f.starts_at||null,ends_at:f.ends_at||null,reason_text:'Administrator changed feature availability.'});if(error)throw error;await load()}catch(e){setMessage(e.message||'Could not update feature.')}finally{setBusy(false)}};
 return <div className="space-y-4"><Card title="Remote feature switches"><div className="mb-3 flex items-center justify-between"><p className="muted text-xs">{loading?'Loading live settings…':flags.length+' persisted feature flags'}</p><button onClick={load} className="rounded-full bg-white/10 px-3 py-2 text-xs">Refresh</button></div>{flags.map(f=><div key={f.feature_key} className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 py-3"><div className="min-w-0"><b className="block text-sm">{f.feature_key.replace(/_enabled$/,'').replace(/_/g,' ')}</b><p className="muted text-xs">Countries: {(f.country_codes||[]).join(', ')} · {f.enabled?'Enabled':'Disabled'}</p>{!implementedKeys.has(f.feature_key)&&<p className="text-xs text-yellow-200">Service integration required — this switch is locked until the real workflow is connected.</p>}<p className="muted text-xs">{f.starts_at?'Starts '+new Date(f.starts_at).toLocaleString():'No start time'} · {f.ends_at?'Ends '+new Date(f.ends_at).toLocaleString():'No end time'}</p></div><div className="flex gap-2"><button disabled={busy||!implementedKeys.has(f.feature_key)} onClick={()=>edit(f)} className="rounded-full bg-white/10 px-3 py-2 text-xs">Targeting</button><button disabled={busy||!implementedKeys.has(f.feature_key)} onClick={()=>toggle(f)} className={f.enabled?'rounded-full bg-green-700 px-3 py-2 text-xs':'rounded-full bg-white/10 px-3 py-2 text-xs'}>{f.enabled?'Enabled':'Disabled'}</button></div></div>)}</Card>{selected&&<Card title={'Target '+selected.feature_key}><label className="block text-sm">Country codes (comma-separated; use * for worldwide)<input className="field mt-1" value={countries} onChange={e=>setCountries(e.target.value)} placeholder="* or NG,GH,KE"/></label><div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="text-sm">Start time<input className="field mt-1" type="datetime-local" value={starts} onChange={e=>setStarts(e.target.value)}/></label><label className="text-sm">End time<input className="field mt-1" type="datetime-local" value={ends} onChange={e=>setEnds(e.target.value)}/></label></div><label className="mt-3 block text-sm">Audit reason<textarea className="field mt-1" value={reason} onChange={e=>setReason(e.target.value)}/></label><div className="mt-3 flex gap-2"><button disabled={busy} className="btn-primary" onClick={save}>{busy?'Saving…':'Save targeting'}</button><button className="rounded-full bg-white/10 px-4 py-2 text-sm" onClick={()=>setSelected(null)}>Cancel</button></div></Card>}{message&&<p className="text-sm text-yellow-200">{message}</p>}</div>
}
function IntegrationsPanel(){return <div className="space-y-4"><Card title="Integration status"><p className="muted text-sm">No integration is marked connected until its credentials are stored securely on the server and a real health check succeeds. Do not paste API secrets into this page.</p><div className="mt-4 space-y-3 text-sm">{[['Flutterwave','Payments · not configured'],['Google Play Billing','Subscriptions · not configured'],['Termii','SMS verification · credentials required'],['LiveKit','Live video · not configured'],['AI moderation provider','Content safety · not configured'],['Data vendor','Nigeria data fulfilment · not configured'],['Push notifications','Notifications · not configured']].map(([name,status])=><div key={name} className="flex items-center justify-between gap-3 border-t border-white/10 pt-3"><b>{name}</b><span className="muted text-xs">{status}</span></div>)}</div></Card><Card title="Secure configuration"><p className="muted text-sm">Add provider credentials through the provider's secret manager or Supabase Edge Function Secrets. Secrets must never be stored in browser state, local storage or frontend source code.</p></Card></div>}
function ReleaseControlPanel({section}){return <div className="space-y-4"><Card title={section==='Maintenance Mode'?'Maintenance mode':'App update publisher'}><label className="flex items-center justify-between text-sm">Enable maintenance mode<input type="checkbox"/></label><p className="muted mt-2 text-xs">Maintenance banner: “VibeWave is updating, please come back in 30 mins - USTADg Global Services”. Admin access must remain available through a separate protected route.</p></Card><Card title="Publish content update"><div className="grid gap-2 sm:grid-cols-2">{['App name','Slogan','Support email','Logo URL','Banner URL','Version','Minimum version'].map(x=><input key={x} className="field" placeholder={x}/>)}</div><textarea className="field mt-2" placeholder="Update notes"/><div className="mt-3 flex flex-wrap gap-2"><button className="btn-primary" onClick={()=>alert('Publishing requires signed configuration storage and cache invalidation.')}>Publish Update</button><button className="rounded-full border border-white/20 px-4 py-2 text-sm">Preview</button><button className="rounded-full border border-white/20 px-4 py-2 text-sm">Undo</button></div></Card><Card title="Update policy"><div className="flex flex-wrap gap-3 text-sm"><label><input type="radio" name="updateMode" defaultChecked/> Optional update</label><label><input type="radio" name="updateMode"/> Force update</label></div><p className="muted mt-2 text-xs">Version adoption counts and forced updates require release telemetry and minimum-version enforcement.</p></Card></div>}
function AppHealthPanel(){return <div className="grid gap-3 sm:grid-cols-2"><Card title="Platform status"><b className="text-2xl text-yellow-300">YELLOW · Monitoring not connected</b><p className="muted mt-2 text-sm">Uptime, active users, server speed, database health, crashes and error logs require production telemetry.</p></Card><Card title="Operations"><div className="grid gap-2"><button className="rounded-xl bg-white/10 p-3 text-left text-sm" onClick={()=>alert('Cache purge requires an authorized server operation.')}>Clear Cache</button><button className="rounded-xl bg-white/10 p-3 text-left text-sm" onClick={()=>alert('Restart requires an authorized hosting provider integration.')}>Restart Server</button><button className="rounded-xl bg-white/10 p-3 text-left text-sm" onClick={()=>alert('Maintenance control requires a server-side feature flag.')}>Maintenance</button><button className="rounded-xl bg-white/10 p-3 text-left text-sm" onClick={()=>alert('Force update requires a release service and minimum-version check.')}>Force Update</button></div></Card></div>}
function WorkersAdminPanel(){const perms=['Support','Moderation','Content','Live','Finance','Withdrawals','Ads','Users','Verification','Monetization','Safety','Ban','AI','Wallet','Data'];const [worker,setWorker]=useState('');return <div className="space-y-4"><Card title="Worker invitations"><input className="field" placeholder="Worker email or phone" value={worker} onChange={e=>setWorker(e.target.value)}/><p className="muted mt-2 text-xs">Invitations and OTP login require verified email/SMS delivery.</p></Card><Card title="Permissions"><div className="grid gap-2 sm:grid-cols-3">{perms.map(p=><label key={p} className="flex items-center justify-between rounded-xl bg-white/5 p-3 text-sm">{p}<input type="checkbox"/></label>)}</div></Card><Card title="Worker compensation"><div className="grid gap-2 sm:grid-cols-2"><select className="field"><option>Percentage of total admin earnings</option><option>Percentage of one source</option><option>Fixed salary</option></select><input className="field" placeholder="Rate / salary amount"/></div><p className="muted mt-2 text-xs">Payout requests, approval, IP logging and immutable audit records need backend enforcement.</p></Card></div>}
function CompanyControlPanel(){
 const defaults={brand:{app_name:'VibeWave',tagline:'Watch. Listen. Create. Earn.',company:'USTADg Global Services'},support_email:{email:'support@ustadgglobalservices.com'},website:{company_site:'www.ustadgglobalservices.com',app_site:'vibewave.app'},about_text:{text:'VibeWave is proudly owned and operated by USTADg Global Services. A clean, safe, family-friendly platform. Watch videos, listen to radio, create and connect.'},theme:{primary:'#6D28D9',accent:'#FFD700',background:'#0A0A0A'}};
 const [values,setValues]=useState(defaults),[versions,setVersions]=useState({}),[loading,setLoading]=useState(true),[busy,setBusy]=useState(''),[message,setMessage]=useState('');
 const load=async()=>{setLoading(true);setMessage('');try{const {data,error}=await supabase.rpc('vw_admin_get_platform_settings');if(error)throw error;for(const row of (data||[]).map(x=>typeof x==='string'?JSON.parse(x):x)){setValues(v=>({...v,[row.setting_key]:{...v[row.setting_key],...(row.setting_value||{})}}));setVersions(v=>({...v,[row.setting_key]:row.version}))}}catch(e){setMessage(e.message||'Could not load company settings.')}finally{setLoading(false)}};
 useEffect(()=>{load()},[]);
 const save=async key=>{setBusy(key);setMessage('');try{const {data,error}=await supabase.rpc('vw_admin_save_platform_setting',{setting_key:key,setting_value:values[key],reason_text:'Company setting reviewed and updated by platform administrator.'});if(error)throw error;setVersions(v=>({...v,[key]:data.version}));setMessage(key+' saved. Version '+data.version+'. Change recorded in admin audit log.')}catch(e){setMessage(e.message||'Could not save company setting.')}finally{setBusy('')}};
 const field=(key,label,prop)=> <label className="block text-sm" key={prop}>{label}<input className="field mt-1" value={values[key]?.[prop]||''} onChange={e=>setValues(v=>({...v,[key]:{...v[key],[prop]:e.target.value}}))}/></label>;
 return <div className="space-y-4"><div className="flex items-center justify-between"><p className="muted text-xs">{loading?'Loading saved settings…':'Company settings stored in Supabase'}</p><button onClick={load} className="rounded-full bg-white/10 px-3 py-2 text-xs">Refresh</button></div><Card title="Brand identity"><div className="grid gap-3 sm:grid-cols-2">{field('brand','App name','app_name')}{field('brand','Tagline','tagline')}{field('brand','Company','company')}</div><p className="muted mt-2 text-xs">Version {versions.brand||1} · Saved settings are versioned.</p><button disabled={busy==='brand'} onClick={()=>save('brand')} className="btn-primary mt-3">{busy==='brand'?'Saving…':'Save brand'}</button></Card><Card title="Support and websites"><div className="grid gap-3 sm:grid-cols-2">{field('support_email','Support email','email')}{field('website','Company website','company_site')}{field('website','App website','app_site')}</div><p className="muted mt-2 text-xs">Support email version {versions.support_email||1} · Website version {versions.website||1}</p><div className="mt-3 flex flex-wrap gap-2"><button disabled={busy==='support_email'} onClick={()=>save('support_email')} className="btn-primary">Save support email</button><button disabled={busy==='website'} onClick={()=>save('website')} className="rounded-full bg-white/10 px-4 py-2 text-sm">Save websites</button></div></Card><Card title="About VibeWave"><textarea className="field" rows="5" value={values.about_text?.text||''} onChange={e=>setValues(v=>({...v,about_text:{text:e.target.value}}))}/><p className="muted mt-2 text-xs">Version {versions.about_text||1}</p><button disabled={busy==='about_text'} onClick={()=>save('about_text')} className="btn-primary mt-3">Save About text</button></Card><Card title="Brand colours"><div className="grid gap-3 sm:grid-cols-3">{field('theme','Primary colour','primary')}{field('theme','Accent colour','accent')}{field('theme','Background colour','background')}</div><p className="muted mt-2 text-xs">Version {versions.theme||1}</p><button disabled={busy==='theme'} onClick={()=>save('theme')} className="btn-primary mt-3">Save theme</button></Card>{message&&<p className="text-sm text-yellow-200">{message}</p>}</div>
}

function SubscriptionAdminPanel(){return <Card title="Subscription configuration"><div className="grid gap-3 sm:grid-cols-2">{['Free','Premium Monthly','Premium Yearly','VIP Lifetime','Family Plan'].map(x=><label key={x} className="rounded-xl bg-white/5 p-3 text-sm">{x}<input className="field mt-2" placeholder="Price"/></label>)}</div><p className="muted mt-3 text-xs">Only Flutterwave and Google Play Billing are permitted payment providers.</p></Card>}

function IntegrationStatusPanel(){
  const [integrations,setIntegrations]=useState(null)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const load=async()=>{
    setLoading(true);setError('')
    try{const result=await cloudflareApi.getIntegrationStatus();setIntegrations(result.integrations||{})}
    catch(err){setError(err.message||'Could not read integration status.')}
    finally{setLoading(false)}
  }
  useEffect(()=>{load()},[])
  const providers=[
    {key:'livekit',name:'LiveKit video and audio',bindings:['LIVEKIT_API_KEY','LIVEKIT_API_SECRET','LIVEKIT_URL'],purpose:'Live rooms, camera, microphone and participant media'},
    {key:'email',name:'Resend email',bindings:['RESEND_API_KEY','RESEND_FROM_EMAIL'],purpose:'Verification and transactional email; sender domain must be verified'},
    {key:'ai',name:'OpenAI',bindings:['OPENAI_API_KEY'],purpose:'AI-powered features and moderation workflows'},
    {key:'payments',name:'Payment provider',bindings:['PAYSTACK_SECRET_KEY or STRIPE_SECRET_KEY'],purpose:'Checkout and verified payment processing; provider-specific flows still need implementation'},
  ]
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm font-semibold">Provider configuration</p><p className="mt-1 text-xs text-zinc-400">Only readiness is shown here. Secret values are never displayed or stored in the browser.</p></div><button onClick={load} disabled={loading} className="rounded-full bg-white/10 px-3 py-2 text-xs disabled:opacity-50">{loading?'Checking…':'Refresh status'}</button></div>
    {error&&<p className="rounded-xl border border-red-400/30 p-3 text-sm text-red-200">{error}</p>}
    <div className="grid gap-3 lg:grid-cols-2">
      {providers.map(provider=>{
        const ready=integrations?.[provider.key]?.configured===true
        return <div key={provider.key} className="rounded-2xl border border-white/10 bg-white/[.04] p-4">
          <div className="flex items-center justify-between gap-2"><b className="text-sm">{provider.name}</b><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${ready?'bg-green-500/15 text-green-300':'bg-amber-500/15 text-amber-200'}`}>{loading?'CHECKING':ready?'CONFIGURED':'MISSING KEYS'}</span></div>
          <p className="mt-2 text-xs text-zinc-400">{provider.purpose}</p>
          <p className="mt-3 text-[10px] uppercase tracking-wide text-zinc-500">Required bindings</p>
          <div className="mt-1 flex flex-wrap gap-1.5">{provider.bindings.map(name=><code key={name} className="rounded bg-black/30 px-2 py-1 text-[10px] text-violet-200">{name}</code>)}</div>
        </div>
      })}
    </div>
    <div className="rounded-xl border border-violet-400/20 bg-violet-400/5 p-4 text-sm text-zinc-300">
      Add secrets in Cloudflare Dashboard → Workers & Pages → <b>vibewave-api-staging</b> → Settings → Variables and Secrets. Do not enter secret values in this panel.
      <p className="mt-2"><a className="text-violet-300 underline" href="https://github.com/ustadglogo-maker/Vibewave-/blob/cloudflare-migration/cloudflare/SECRETS_SETUP.md" target="_blank" rel="noreferrer">Open the staging secret setup guide</a></p>
    </div>
  </div>
}

function AdminPage(){
 const [section,setSection]=useState('Dashboard'),[access,setAccess]=useState('checking'),[message,setMessage]=useState(''),[adminEmail,setAdminEmail]=useState(''),[mobileNav,setMobileNav]=useState(false),[filter,setFilter]=useState('');
 const groups=[
  {name:'Overview',items:['Dashboard']},
  {name:'People & safety',items:['User Management','Approvals Center','Appeals','AI Moderation Center','Comment Moderation','Video Management','Safety Center','Verification']},
  {name:'Creator economy',items:['Admin Wallet','Data Earnings','Worldwide Withdrawals','Monetization Settings','Monetization Applications','Subscription','Finance','Ads']},
  {name:'Content & experiences',items:['Radio Management','Music Library','Templates','Live']},
  {name:'Platform operations',items:['AI Control Center','Approval Settings','Workers','Integrations Hub','Security Center','Feature Control','App Updates','Maintenance Mode','Backup','App Health','Company Settings']}
 ];
 const implemented=new Set(['Dashboard','User Management','Video Management','Comment Moderation','AI Moderation Center','Radio Management','Safety Center','Feature Control','Company Settings','Integrations Hub']);
 useEffect(()=>{let alive=true;verifyAdminAccess().then(async()=>{if(!alive)return;setAccess('allowed');const {data}=await supabase.auth.getUser();if(alive)setAdminEmail(data?.user?.email||'Authorized administrator')}).catch(e=>{if(alive){setAccess('denied');setMessage(e.message||'Administrator access denied.')}});return()=>{alive=false}},[]);
 const logout=async()=>{try{await signOut();window.location.replace('/auth')}catch(e){setMessage(e.message||'Could not sign out safely.')}};
 const allItems=groups.flatMap(g=>g.items);
 const visibleGroups=groups.map(g=>({...g,items:g.items.filter(x=>x.toLowerCase().includes(filter.toLowerCase()))})).filter(g=>g.items.length);
 const renderSection=()=>{
  if(section==='Dashboard')return <AdminDashboard/>;
  if(section==='User Management')return <UserManagementPanel/>;
  if(section==='Video Management')return <VideoModerationPanel/>;
  if(section==='Comment Moderation')return <CommentModerationPanel/>;
  if(section==='AI Moderation Center')return <AiModerationCenter/>;
  if(section==='Radio Management')return <RadioManagementPanel/>;
  if(section==='Safety Center')return <SafetyReportsPanel/>;
  if(section==='Feature Control')return <RemoteFeaturePanel/>;
  if(section==='Company Settings')return <CompanyControlPanel/>;
  if(section==='Integrations Hub')return <IntegrationStatusPanel/>;
  return <div className="rounded-2xl border border-amber-300/20 bg-amber-300/[.04] p-6 sm:p-8"><div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-300/10 text-amber-200"><ShieldCheck size={24}/></div><h3 className="mt-4 text-xl font-bold">{section}</h3><p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-300">This control area is listed in the VibeWave administrator workspace, but its complete server-side workflow has not yet been implemented and verified. It is intentionally unavailable rather than showing sample records or controls that do not work.</p><div className="mt-5 inline-flex items-center gap-2 rounded-full border border-amber-300/20 px-3 py-2 text-xs text-amber-100"><span className="h-2 w-2 rounded-full bg-amber-300"/> Backend workflow required</div></div>
 };
 if(access==='checking')return <div className="min-h-screen bg-[#09070e] p-8 text-zinc-300"><div className="mx-auto max-w-3xl rounded-2xl border border-white/10 bg-[#14101b] p-8"><div className="mb-4 flex items-center gap-3 text-violet-300"><ShieldCheck size={26}/><b>VibeWave Administration</b></div><h1 className="text-2xl font-bold">Verifying administrator access</h1><p className="mt-2 text-sm text-zinc-400">Checking your administrator role and authenticator assurance before opening the control panel.</p></div></div>;
 if(access!=='allowed')return <div className="min-h-screen bg-[#09070e] p-6 text-white"><div className="mx-auto mt-12 max-w-xl rounded-2xl border border-red-400/20 bg-[#14101b] p-7"><ShieldCheck className="text-red-300" size={30}/><h1 className="mt-4 text-2xl font-bold">Administrator access restricted</h1><p className="mt-2 text-sm text-zinc-300">Only authorized VibeWave administrators who complete two-factor authentication can enter this workspace.</p><p className="mt-4 text-sm text-red-200">{message}</p><Link className="mt-5 inline-flex rounded-xl bg-violet-700 px-4 py-3 text-sm font-semibold" to="/auth">Return to secure sign-in</Link></div></div>;
 return <div className="min-h-screen bg-[#09070e] text-white">
  <header className="sticky top-0 z-50 border-b border-white/10 bg-[#100c17]/95 backdrop-blur-xl"><div className="flex h-[70px] items-center justify-between gap-3 px-4 sm:px-6">
   <div className="flex min-w-0 items-center gap-3"><button className="rounded-xl border border-white/10 p-2 text-zinc-300 lg:hidden" onClick={()=>setMobileNav(v=>!v)} aria-label="Toggle admin navigation"><Menu size={20}/></button><div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-violet-700 to-violet-950 text-[#FFD700]"><AudioLines size={22}/></div><div className="min-w-0"><div className="truncate text-base font-black tracking-tight">Vibe<span className="text-[#FFD700]">Wave</span> <span className="hidden text-xs font-medium text-zinc-500 sm:inline">/ CONTROL</span></div><div className="text-[10px] font-semibold uppercase tracking-[.18em] text-violet-300">USTADg Global Services</div></div></div>
   <div className="flex shrink-0 items-center gap-2 sm:gap-3"><span className="hidden items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/[.06] px-3 py-2 text-[11px] font-semibold text-emerald-200 sm:inline-flex"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400"/> MFA verified</span><Link to="/app" className="rounded-xl border border-white/10 px-3 py-2 text-xs font-semibold text-zinc-300 hover:bg-white/5">Main app</Link><button onClick={logout} className="rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold hover:bg-white/15">Sign out</button></div>
  </div></header>
  <div className="mx-auto flex max-w-[1600px]">
   {mobileNav&&<button aria-label="Close admin navigation" onClick={()=>setMobileNav(false)} className="fixed inset-0 z-30 bg-black/70 lg:hidden"/>}
   <aside className={`fixed inset-y-[70px] left-0 z-40 w-[285px] overflow-y-auto border-r border-white/10 bg-[#100c17] p-4 transition-transform lg:sticky lg:top-[70px] lg:z-20 lg:block lg:h-[calc(100vh-70px)] lg:shrink-0 lg:translate-x-0 ${mobileNav?'translate-x-0':'-translate-x-full'}`}>
    <div className="mb-4 rounded-2xl border border-violet-400/15 bg-violet-500/[.07] p-4"><div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[.16em] text-violet-200"><ShieldCheck size={15}/> Administrator</div><p className="mt-2 truncate text-xs text-zinc-400">{adminEmail}</p><p className="mt-1 text-[10px] text-zinc-500">Protected operations workspace</p></div>
    <div className="relative mb-5"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" size={15}/><input value={filter} onChange={e=>setFilter(e.target.value)} className="w-full rounded-xl border border-white/10 bg-black/20 py-2.5 pl-9 pr-3 text-xs outline-none focus:border-violet-400/50" placeholder="Find admin section"/></div>
    <nav className="space-y-5">{visibleGroups.map(group=><section key={group.name}><p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[.18em] text-zinc-500">{group.name}</p><div className="space-y-1">{group.items.map(item=><button key={item} onClick={()=>{setSection(item);setMobileNav(false)}} className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-[13px] transition ${section===item?'bg-violet-600/20 font-semibold text-white ring-1 ring-violet-400/20':'text-zinc-400 hover:bg-white/[.05] hover:text-white'}`}><span>{item}</span>{implemented.has(item)?<span className="h-1.5 w-1.5 rounded-full bg-emerald-400"/>:<span className="h-1.5 w-1.5 rounded-full bg-zinc-600"/>}</button>)}</div></section>)}</nav>
    <div className="mt-7 border-t border-white/10 pt-4 text-[10px] leading-5 text-zinc-600">VibeWave Admin Workspace<br/>Restricted access · Actions are permission checked and audited</div>
   </aside>
   <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
    <div className="mb-7 flex flex-wrap items-end justify-between gap-3"><div><div className="mb-2 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.2em] text-violet-300"><span>Administration</span><ChevronRight size={12}/><span className="text-zinc-500">{section}</span></div><h1 className="text-2xl font-black tracking-tight sm:text-3xl">{section==='Dashboard'?'Platform overview':section}</h1><p className="mt-2 max-w-2xl text-sm text-zinc-400">{section==='Dashboard'?'A central view of VibeWave activity, accounts, content and platform safety.':'Manage '+section.toLowerCase()+' within the protected VibeWave control workspace.'}</p></div><div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[.03] px-3 py-2 text-[11px] text-zinc-400"><Lock size={13} className="text-violet-300"/> Secure administrator session</div></div>
    {section==='Dashboard'&&<div className="mb-5 grid gap-3 sm:grid-cols-3"><div className="rounded-2xl border border-white/10 bg-gradient-to-br from-violet-950/80 to-[#15101c] p-4"><p className="text-xs text-violet-200">Workspace</p><b className="mt-2 block text-lg">VibeWave Control</b><p className="mt-1 text-[11px] text-zinc-500">Platform administration</p></div><div className="rounded-2xl border border-white/10 bg-[#15101c] p-4"><p className="text-xs text-zinc-400">Administrator</p><b className="mt-2 block truncate text-sm">{adminEmail}</b><p className="mt-1 text-[11px] text-emerald-300">Two-factor verified</p></div><div className="rounded-2xl border border-white/10 bg-[#15101c] p-4"><p className="text-xs text-zinc-400">Modules connected</p><b className="mt-2 block text-lg">{implemented.size} / {allItems.length}</b><p className="mt-1 text-[11px] text-zinc-500">Only verified workflows are active</p></div></div>}
    <div className="rounded-2xl border border-white/10 bg-[#120e18] p-4 shadow-2xl shadow-black/20 sm:p-6">{renderSection()}</div>
    <footer className="mt-7 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-[10px] text-zinc-600"><span>© 2026 USTADg Global Services · VibeWave</span><span>Administrator access is monitored and protected</span></footer>
   </main>
  </div>
 </div>
}
function VideoModerationPanel(){
 const [items,setItems]=useState([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(''),[reason,setReason]=useState('Reviewed against VibeWave Community Guidelines.'),[message,setMessage]=useState('');
 const load=async()=>{setLoading(true);setMessage('');try{const {data,error}=await supabase.rpc('vw_admin_pending_videos');if(error)throw error;const rows=(data||[]).map(v=>typeof v==='string'?JSON.parse(v):v);const signed=await Promise.all(rows.map(async v=>{if((v.media_url||'').startsWith('http'))return {...v,preview_url:v.media_url};const {data:s}=await supabase.storage.from('vibewave-videos').createSignedUrl(v.media_url,1800);return {...v,preview_url:s?.signedUrl||''}}));setItems(signed)}catch(e){setMessage(e.message||'Could not load review queue.')}finally{setLoading(false)}};
 useEffect(()=>{load()},[]);
 const decide=async(id,decision)=>{if(reason.trim().length<5){setMessage('Enter a clear moderation reason (at least five characters).');return}setBusy(id);try{const {error}=await supabase.rpc('vw_admin_moderate_video',{video_id:id,decision,reason_text:reason});if(error)throw error;setItems(v=>v.filter(x=>x.id!==id));setMessage('Moderation decision saved and audit logged.')}catch(e){setMessage(e.message||'Could not save decision.')}finally{setBusy('')}};
 return <div className="space-y-4"><div className="flex items-center justify-between"><p className="muted text-xs">{loading?'Loading post reports…':items.length+' reported post(s)'}</p><button className="rounded-full bg-white/10 px-3 py-2 text-xs" onClick={load}>Refresh</button></div><textarea className="field" value={reason} onChange={e=>setReason(e.target.value)} placeholder="Reason for moderation decision"/>{message&&<p className="text-sm text-yellow-200">{message}</p>}{!loading&&!items.length&&<p className="panel p-6 text-center muted">No reported posts.</p>}{items.map(v=><article key={v.id} className="panel overflow-hidden p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><b>{v.creator_name}</b><p className="muted text-xs">{v.username?'@'+v.username+' · ':''}{new Date(v.created_at).toLocaleString()}</p></div><span className={`rounded-full px-3 py-1 text-xs ${v.moderation_status==='approved'?'bg-red-500/15 text-red-200':'bg-yellow-500/10 text-yellow-200'}`}>{v.moderation_status==='approved'?'Published · flagged for review':'New post'}</span></div>{v.preview_url&&(v.media_type==='image'?<img src={v.preview_url} alt="" className="mt-3 max-h-96 w-full object-contain"/>:<video src={v.preview_url} controls playsInline className="mt-3 max-h-96 w-full bg-black"/>)}<p className="mt-3 text-sm font-semibold">{v.title||'Untitled video'}</p><p className="mt-1 text-sm text-zinc-300">{v.caption||'No caption'}</p>{(v.is_sensitive||v.ai_generated_status==='likely_ai'||v.fact_check_status==='likely_false')&&<div className="mt-3 flex flex-wrap gap-2">{v.is_sensitive&&<span className="rounded-full bg-amber-500/15 px-3 py-1 text-xs text-amber-200">Sensitive media</span>}{v.ai_generated_status==='likely_ai'&&<span className="rounded-full bg-violet-500/15 px-3 py-1 text-xs text-violet-200">Likely AI-generated writing</span>}{v.fact_check_status==='likely_false'&&<span className="rounded-full bg-red-600 px-3 py-1 text-xs font-bold text-white">FAKE NEWS signal</span>}</div>}<div className="mt-4 flex gap-2">{v.moderation_status!=='approved'&&<button disabled={busy===v.id} onClick={()=>decide(v.id,'approved')} className="rounded-full bg-green-700 px-4 py-2 text-sm">Publish</button>}<button disabled={busy===v.id} onClick={()=>decide(v.id,'rejected')} className="rounded-full bg-red-800 px-4 py-2 text-sm">{v.moderation_status==='approved'?'Remove post':'Reject'}</button></div></article>)}</div>
}
function SafetyReportsPanel(){
 const [items,setItems]=useState([]),[filter,setFilter]=useState('open'),[loading,setLoading]=useState(true),[reason,setReason]=useState('Reviewed against VibeWave Safety Guidelines.'),[busy,setBusy]=useState(''),[message,setMessage]=useState('');
 const load=async()=>{setLoading(true);setMessage('');try{const {data,error}=await supabase.rpc('vw_admin_list_reports',{status_filter:filter});if(error)throw error;setItems((data||[]).map(x=>typeof x==='string'?JSON.parse(x):x))}catch(e){setMessage(e.message||'Could not load reports.')}finally{setLoading(false)}};
 useEffect(()=>{load()},[filter]);
 const decide=async(id,decision)=>{if(reason.trim().length<5){setMessage('Enter a decision reason.');return}setBusy(id);try{const {error}=await supabase.rpc('vw_admin_resolve_report',{report_id:id,decision,reason_text:reason});if(error)throw error;setItems(v=>v.filter(x=>x.id!==id));setMessage('Report decision saved and audit logged.')}catch(e){setMessage(e.message||'Could not resolve report.')}finally{setBusy('')}};
 return <div className="space-y-4"><Card title="Safety report queue"><div className="flex items-center justify-between gap-2"><select className="field max-w-xs" value={filter} onChange={e=>setFilter(e.target.value)}><option value="open">Open</option><option value="pending">Pending</option><option value="All">All reports</option></select><button onClick={load} className="rounded-full bg-white/10 px-3 py-2 text-xs">Refresh</button></div><textarea className="field mt-3" value={reason} onChange={e=>setReason(e.target.value)} placeholder="Decision reason"/>{message&&<p className="text-sm text-yellow-200">{message}</p>}{loading?<p className="muted text-sm">Loading reports…</p>:!items.length?<p className="muted text-sm">No reports in this queue.</p>:items.map(r=><article key={r.id} className="border-t border-white/10 py-4"><div className="flex flex-wrap items-center justify-between gap-2"><b className="text-sm">{r.target_type} report · {r.reporter_name}</b><span className="muted text-xs">{new Date(r.created_at).toLocaleString()} · {r.status}</span></div><p className="mt-2 text-sm">{r.reason}</p>{r.target_caption&&<p className="muted mt-2 text-xs">Reported content: {r.target_caption}</p>}<p className="muted mt-1 text-[10px]">Target ID: {r.target_id}</p><div className="mt-3 flex gap-2"><button disabled={busy===r.id} onClick={()=>decide(r.id,'resolved')} className="rounded-full bg-green-700 px-4 py-2 text-xs">Resolve</button><button disabled={busy===r.id} onClick={()=>decide(r.id,'dismissed')} className="rounded-full bg-white/10 px-4 py-2 text-xs">Dismiss</button></div></article>)}</Card></div>
}

function RadioManagementPanel(){
 const blank={id:null,name:'',country:'Nigeria',stream_url:'',tier:'free',is_active:false};
 const [items,setItems]=useState([]),[form,setForm]=useState(blank),[reason,setReason]=useState('New station added after stream URL review.'),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const load=async()=>{setLoading(true);setMessage('');try{const {data,error}=await supabase.rpc('vw_admin_list_stations');if(error)throw error;setItems((data||[]).map(x=>typeof x==='string'?JSON.parse(x):x))}catch(e){setMessage(e.message||'Could not load radio stations.')}finally{setLoading(false)}};
 useEffect(()=>{load()},[]);
 const edit=s=>{setForm({...s});setReason('Station details reviewed and updated.');};
 const save=async()=>{if(!form.name.trim()||!form.stream_url.trim()||reason.trim().length<5){setMessage('Enter the station name, stream URL and a reason.');return}setBusy(true);setMessage('');try{const {data,error}=await supabase.rpc('vw_admin_save_station',{station_id:form.id,station_name:form.name,country_name:form.country,stream:form.stream_url,plan_tier:form.tier,active:form.is_active,reason_text:reason});if(error)throw error;setMessage('Station saved to the database and admin audit log.');setForm(blank);await load()}catch(e){setMessage(e.message||'Could not save station.')}finally{setBusy(false)}};
 return <div className="space-y-4"><Card title={form.id?'Edit radio station':'Add radio station'}><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Station name<input className="field mt-1" value={form.name} onChange={e=>setForm(v=>({...v,name:e.target.value}))} maxLength={120}/></label><label className="text-sm">Country<input className="field mt-1" value={form.country||''} onChange={e=>setForm(v=>({...v,country:e.target.value}))}/></label><label className="text-sm sm:col-span-2">Stream URL<input className="field mt-1" type="url" value={form.stream_url||''} onChange={e=>setForm(v=>({...v,stream_url:e.target.value}))} placeholder="https://…"/></label><label className="text-sm">Plan tier<select className="field mt-1" value={form.tier||'free'} onChange={e=>setForm(v=>({...v,tier:e.target.value}))}><option value="free">Free</option><option value="premium">Premium</option></select></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!form.is_active} onChange={e=>setForm(v=>({...v,is_active:e.target.checked}))}/>Active and visible to listeners</label></div><label className="mt-3 block text-sm">Audit reason<textarea className="field mt-1" rows="2" value={reason} onChange={e=>setReason(e.target.value)}/></label><div className="mt-4 flex gap-2"><button className="btn-primary" disabled={busy} onClick={save}>{busy?'Saving…':'Save station'}</button>{form.id&&<button className="rounded-full bg-white/10 px-4 py-2 text-sm" onClick={()=>setForm(blank)}>New station</button>}</div></Card><Card title="Radio catalogue"><div className="mb-3 flex items-center justify-between"><p className="muted text-xs">{loading?'Loading stations…':items.length+' configured station(s)'}</p><button onClick={load} className="rounded-full bg-white/10 px-3 py-2 text-xs">Refresh</button></div>{!loading&&!items.length&&<p className="muted text-sm">No stations have been configured yet.</p>}{items.map(s=><div key={s.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 py-3"><div className="min-w-0"><b className="text-sm">{s.name}</b><p className="muted truncate text-xs">{s.country||'Worldwide'} · {s.tier} · {s.is_active?'Active':'Inactive'}</p><p className="muted max-w-lg truncate text-xs">{s.stream_url}</p></div><button onClick={()=>edit(s)} className="rounded-full bg-white/10 px-3 py-2 text-xs">Edit</button></div>)}</Card>{message&&<p className="text-sm text-yellow-200">{message}</p>}</div>
}

function AiModerationCenter(){
 const [queue,setQueue]=useState({comments:[],videos:[],reports:[],ads:[],other_approvals:[],ai_decisions:[],totals:{}}),[loading,setLoading]=useState(true),[busy,setBusy]=useState(''),[reason,setReason]=useState('Reviewed against VibeWave Community Guidelines.'),[message,setMessage]=useState(''),[source,setSource]=useState('Cloudflare');
 const load=async()=>{
  setLoading(true);setMessage('');
  try{
   const {data:{session}}=await supabase.auth.getSession();
   if(!session?.access_token)throw new Error('Your administrator session has expired. Sign in again.');
   if(!cloudflarePublicReadsEnabled)throw new Error('Cloudflare staging mode is not enabled in this build.');
   const result=await cloudflareApi.getAdminModerationQueue({accessToken:session.access_token});
   setQueue({...result,totals:result.totals||{}});setSource('Cloudflare');
  }catch(e){
   try{
    const {data,error}=await supabase.rpc('vw_admin_pending_comments');
    if(error)throw error;
    const comments=(data||[]).map(x=>typeof x==='string'?JSON.parse(x):x);
    setQueue({comments,videos:[],reports:[],ads:[],other_approvals:[],totals:{comments:comments.length}});
    setSource('Legacy Supabase comments only');
    setMessage('Cloudflare administrator queue is not yet available for this account. Showing the existing Supabase comment queue only; other content categories are not represented here.');
   }catch(f){setMessage(f.message||e.message||'Could not load moderation queue.')}
  }finally{setLoading(false)}
 };
 useEffect(()=>{load()},[]);
 const decide=async(item,decision)=>{
  if(reason.trim().length<5){setMessage('Enter a moderation reason of at least 5 characters.');return}
  setBusy(item.target_type+':'+item.id);
  try{
   const {data:{session}}=await supabase.auth.getSession();
   if(!session?.access_token)throw new Error('Administrator session expired.');
   await cloudflareApi.decideAdminModeration({targetType:item.target_type,targetId:item.id,decision,reason,accessToken:session.access_token});
   setMessage('Decision saved and added to the administrator audit log.');
   await load();
  }catch(e){setMessage(e.message||'Could not save the moderation decision.')}
  finally{setBusy('')}
 };
 const sections=[
  ['Videos',queue.videos||[]],['Comments',queue.comments||[]],['Advertisements',queue.ads||[]],['Reports',queue.reports||[]],['Other approvals',queue.other_approvals||[]],['AI alerts',(queue.ai_alerts||[]).map(d=>({...d,id:d.target_id,content:d.content||'(Content unavailable)',moderation_status:d.moderation_status,ai_moderation_reason:d.label,ai_moderation_status:d.action==='screening_unavailable'?'unavailable':'flagged'}))],['Recent AI decisions',(queue.ai_decisions||[]).map(d=>({...d,target_type:'ai_decision',content:'Detector: '+(d.detector||'unknown')+' · Label: '+(d.label||'none')+' · Action: '+(d.action||'recorded')}))]
 ];
 const aiLabel=item=>item.ai_moderation_status||'AI status not recorded';
 return <div className="space-y-4">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm font-semibold">Safety and content monitoring</p><p className="muted text-xs">Published content, AI alerts, user reports and administrator actions.</p></div><button onClick={load} className="rounded-full bg-white/10 px-3 py-2 text-xs">Refresh all queues</button></div>
  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">{sections.map(([name,items])=><div key={name} className="rounded-xl border border-white/10 bg-white/5 p-3"><p className="muted text-xs">{name}</p><b className="text-xl">{items.length}</b></div>)}</div>
  <textarea className="field" aria-label="Administrator moderation reason" value={reason} onChange={e=>setReason(e.target.value)} placeholder="Reason for approval or rejection"/>
  {message&&<p className="rounded-xl border border-yellow-400/20 bg-yellow-400/5 p-3 text-sm text-yellow-100">{message}</p>}
  {loading&&<p className="muted text-sm">Loading every moderation queue…</p>}
  {!loading&&sections.map(([name,items])=><section key={name} className="space-y-3"><h3 className="text-sm font-semibold">{name} ({items.length})</h3>{items.length===0?<p className="panel p-3 muted text-xs">No pending {name.toLowerCase()}.</p>:items.map(item=><article key={item.id} className="panel space-y-2 p-4">
   <div className="flex flex-wrap items-center justify-between gap-2"><b className="text-sm">{item.full_name||item.username||item.reporter_username||'VibeWave user'}</b><span className="muted text-xs">{item.created_at?new Date(item.created_at).toLocaleString():''}</span></div>
   <p className="whitespace-pre-wrap break-words text-sm">{item.content||item.body||item.reason||item.title||'(No text supplied)'}</p>
   {item.parent_caption&&<p className="muted text-xs">On video: {item.parent_caption}</p>}
   {item.reported_type&&<p className="muted text-xs">Reported target: {item.reported_type} · {item.target_id}</p>}
   <div className="flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-white/10 px-2 py-1">Status: {item.moderation_status||'pending'}</span><span className="rounded-full bg-violet-400/10 px-2 py-1">AI: {aiLabel(item)}</span></div>
   {item.ai_moderation_reason&&<p className="muted text-xs">AI assessment: {item.ai_moderation_reason}</p>}
   {item.ai_moderation_labels&&<p className="muted text-xs">AI labels: {Array.isArray(item.ai_moderation_labels)?item.ai_moderation_labels.join(', '):item.ai_moderation_labels}</p>}
   {['comment','video','ad'].includes(item.target_type)&&<div className="flex gap-2 pt-1"><button disabled={!!busy} onClick={()=>decide(item,'approved')} className="rounded-full bg-green-700 px-4 py-2 text-sm">Approve</button><button disabled={!!busy} onClick={()=>decide(item,'rejected')} className="rounded-full bg-red-800 px-4 py-2 text-sm">Remove post</button><button disabled={!!busy} onClick={()=>decide(item,'sensitive')} className="rounded-full bg-amber-700 px-4 py-2 text-sm">Mark sensitive & notify creator</button></div>}
  </article>)}</section>)}
 </div>
}
function CommentModerationPanel(){
 const [items,setItems]=useState([]),[loading,setLoading]=useState(true),[reason,setReason]=useState('Reviewed against VibeWave Community Guidelines.'),[busy,setBusy]=useState(''),[message,setMessage]=useState('');
 const load=async()=>{setLoading(true);setMessage('');try{const {data,error}=await supabase.rpc('vw_admin_pending_comments');if(error)throw error;setItems((data||[]).map(x=>typeof x==='string'?JSON.parse(x):x))}catch(e){setMessage(e.message||'Could not load pending comments.')}finally{setLoading(false)}};
 useEffect(()=>{load()},[]);
 const decide=async(id,decision)=>{if(reason.trim().length<5){setMessage('Enter a moderation reason.');return}setBusy(id);try{const {error}=await supabase.rpc('vw_admin_moderate_comment',{comment_id:id,decision,reason_text:reason});if(error)throw error;setItems(v=>v.filter(x=>x.id!==id));setMessage('Comment moderation decision saved and audit logged.')}catch(e){setMessage(e.message||'Could not save moderation decision.')}finally{setBusy('')}};
 return <div className="space-y-4"><div className="flex items-center justify-between"><p className="muted text-xs">{loading?'Loading pending comments…':items.length+' pending comment(s)'}</p><button onClick={load} className="rounded-full bg-white/10 px-3 py-2 text-xs">Refresh</button></div><textarea className="field" value={reason} onChange={e=>setReason(e.target.value)}/>{message&&<p className="text-sm text-yellow-200">{message}</p>}{!loading&&!items.length&&<p className="panel p-6 text-center muted">No comments are waiting for review.</p>}{items.map(c=><article key={c.id} className="panel p-4"><div className="flex items-center justify-between gap-2"><b className="text-sm">{c.author_name}</b><span className="muted text-xs">{new Date(c.created_at).toLocaleString()}</span></div><p className="muted mt-1 text-xs">On post: {c.video_caption||'No caption'}</p><p className="mt-3 whitespace-pre-wrap text-sm">{c.body}</p><div className="mt-4 flex gap-2"><button disabled={busy===c.id} onClick={()=>decide(c.id,'approved')} className="rounded-full bg-green-700 px-4 py-2 text-sm">Approve</button><button disabled={busy===c.id} onClick={()=>decide(c.id,'rejected')} className="rounded-full bg-red-800 px-4 py-2 text-sm">Reject</button></div></article>)}</div>
}

function UserManagementPanel(){
 const [users,setUsers]=useState([]),[q,setQ]=useState(''),[status,setStatus]=useState('All'),[active,setActive]=useState(null),[action,setAction]=useState(''),[reason,setReason]=useState(''),[msg,setMsg]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
 const load=async()=>{setLoading(true);setMsg('');try{const {data,error}=await supabase.rpc('vw_admin_list_users',{search_text:q||null,status_filter:status,limit_rows:250});if(error)throw error;setUsers((data||[]).map(u=>typeof u==='string'?JSON.parse(u):u))}catch(e){setMsg(e.message||'Could not load users.')}finally{setLoading(false)}};
 useEffect(()=>{const t=setTimeout(load,250);return()=>clearTimeout(t)},[q,status]);
 const actions=[['Ban','ban'],['Suspend','suspend'],['Unban','unban'],['Remove Account','remove'],['Verify','verify'],['Remove Verification','unverify'],['Enable Monetization','enable_monetization'],['Disable Monetization','disable_monetization'],['Freeze Wallet','freeze_wallet'],['Unfreeze Wallet','unfreeze_wallet']];
 const confirm=async()=>{if(!reason.trim()){setMsg('A reason is required for every administrator action.');return}setBusy(true);setMsg('');try{const {data,error}=await supabase.rpc('vw_admin_user_action',{target_user:active.id,action_name:action,reason_text:reason});if(error)throw error;setMsg(data?.success?'Action saved to the live database and audit log. Account removal is a soft removal; retained financial records are not erased.':'Action was not confirmed.');setAction('');setReason('');await load();const refreshed=users.find(u=>u.id===active.id);setActive(refreshed?{...refreshed,status:action==='ban'?'banned':action==='suspend'?'suspended':action==='unban'?'active':refreshed.status,verified:action==='verify'?true:action==='unverify'?false:refreshed.verified}:active)}catch(e){setMsg(e.message||'Action failed.')}finally{setBusy(false)}};
 return <div className="space-y-4"><Card title="Live User Management"><div className="grid gap-2 sm:grid-cols-3"><input className="field sm:col-span-2" placeholder="Search real users by name, username or email" value={q} onChange={e=>setQ(e.target.value)}/><select className="field" value={status} onChange={e=>setStatus(e.target.value)}><option>All</option><option>active</option><option>banned</option><option>suspended</option><option>deleted</option></select></div><p className="muted mt-3 text-xs">{loading?'Loading users…':users.length+' real user record(s)'} · Data comes from Supabase</p><div className="mt-3 overflow-x-auto"><table className="w-full min-w-[720px] text-left text-xs"><thead className="muted"><tr>{['User','Country','Followers','Strikes','Status','Verified','Actions'].map(x=><th className="p-2" key={x}>{x}</th>)}</tr></thead><tbody>{users.map(u=><tr key={u.id} className="border-t border-white/10"><td className="p-2"><button className="text-left" onClick={()=>setActive(u)}><b>{u.name}</b><span className="muted block">{u.username?'@'+u.username:u.email||u.id}</span></button></td><td className="p-2">{u.country||'—'}</td><td className="p-2">{Number(u.followers||0).toLocaleString()}</td><td className="p-2">{u.strikes||0}</td><td className="p-2">{u.status}</td><td className="p-2">{u.verified?'Yes':'No'}</td><td className="p-2"><button className="text-purple-300" onClick={()=>setActive(u)}>Manage</button></td></tr>)}</tbody></table>{!loading&&!users.length&&<p className="p-4 text-sm muted">No matching users found.</p>}</div></Card>{active&&<Card title={'User Detail · '+active.name}><div className="grid gap-2 sm:grid-cols-2 text-sm"><p>Email: {active.email||'—'}</p><p>Country: {active.country||'—'}</p><p>Account: {active.status}</p><p>Verified: {active.verified?'Yes':'No'}</p><p>Monetization: {active.monetization_enabled?'Enabled':'Disabled'}</p><p>Wallet: {active.wallet_frozen?'Frozen':'Active'}</p></div><div className="mt-4 flex flex-wrap gap-2">{actions.map(([label,value])=><button key={value} className="rounded-full bg-white/10 px-3 py-2 text-xs" onClick={()=>{setAction(value);setReason('')}}>{label}</button>)}</div>{action&&<div className="mt-4 space-y-3 rounded-xl border border-purple-400/30 p-4"><b>Confirm {actions.find(a=>a[1]===action)?.[0]}</b><textarea className="field" placeholder="Reason (required; recorded in audit log)" value={reason} onChange={e=>setReason(e.target.value)}/><div className="flex gap-2"><button className="rounded-full bg-white/10 px-4 py-2 text-sm" onClick={()=>setAction('')}>Cancel</button><button disabled={busy} className="rounded-full bg-purple-700 px-4 py-2 text-sm disabled:opacity-50" onClick={confirm}>{busy?'Saving…':'Confirm action'}</button></div></div>}</Card>}{msg&&<p className="text-sm text-yellow-200">{msg}</p>}</div>
}
function ApprovalsPanel(){return <Card title="Approvals Center"><p className="muted text-sm">The live video review queue is available under Admin → Video Management. Verification, monetization, ads, withdrawals and worker approvals remain unavailable until their secure submission and decision workflows are implemented.</p></Card>}
function AudiencePanel(){const [limit,setLimit]=useState('10000'),[gender,setGender]=useState('Everyone'),[age,setAge]=useState('All Ages'),[country,setCountry]=useState('Worldwide');return <Card title="Video Audience Settings"><p className="mb-4 text-sm text-purple-200">Audience summary: {limit==='Unlimited'?'Unlimited':Number(limit).toLocaleString()} views · {gender} · {age} · {country}</p><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">View limit<select className="field mt-2" value={limit} onChange={e=>setLimit(e.target.value)}>{['100','1000','10000','100000','1000000','Unlimited'].map(x=><option key={x} value={x}>{x==='Unlimited'?x:Number(x).toLocaleString()}</option>)}</select></label><label className="text-sm">Gender<select className="field mt-2" value={gender} onChange={e=>setGender(e.target.value)}>{['Everyone','Men Only','Women Only'].map(x=><option key={x}>{x}</option>)}</select></label><label className="text-sm">Age group<select className="field mt-2" value={age} onChange={e=>setAge(e.target.value)}>{['All Ages','13–17','18–24','25–34','35+'].map(x=><option key={x}>{x}</option>)}</select></label><label className="text-sm">Country<select className="field mt-2" value={country} onChange={e=>setCountry(e.target.value)}>{['Worldwide','Nigeria','Ghana','Kenya','USA','UK','Nigeria + Ghana + Kenya'].map(x=><option key={x}>{x}</option>)}</select></label></div><p className="muted mt-4 text-xs">Audience restrictions must be enforced server-side on feed, search, profile, recommendations and ad delivery. Age/gender targeting requires privacy, consent and local-law review; never use these settings to unlawfully discriminate.</p><p className="mt-3 text-sm">Example stats: 850 / 1,000 views · 150 views left</p><div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full w-[85%] rounded-full bg-wave-gold"/></div><p className="muted mt-3 text-xs">Targeted inventory may qualify for a higher ad rate only after advertiser demand and verified pricing exist; no premium rate is assumed.</p></Card>}
function AdsPanel(){return <div className="space-y-4"><Card title="Advertising is not enabled"><p className="muted text-sm">No sample campaigns, estimated audience counts or invented prices are displayed. Advertising requires advertiser accounts, verified billing, campaign storage, moderation, delivery, budget limits and reporting.</p></Card></div>}
function PromotePage(){return <><PageHeading title="Promote your video" sub="Sponsored promotion is not available yet."/><Card title="Campaign creation unavailable"><p className="muted text-sm">Campaign pricing, payment and ad delivery are not configured. No estimated charges or fake payment screens are shown. Promotion will open after the verified billing and moderation workflow is ready.</p></Card></>}
function ApprovalSettingsPanel(){return <Card title="Approval rules unavailable"><p className="muted text-sm">These approval preferences are not yet backed by persistent, audited server-side settings. Local switches have been removed so changes cannot appear saved when they are not. Video and comment moderation queues already use the real review workflows.</p></Card>}
function SecurityPanel(){return <Card title="Security block lists unavailable"><p className="muted text-sm">Email, phone and device blocks require a protected server-side block list, hashing, enforcement at sign-in and an audit trail. Local preview controls have been removed; no identifier is falsely reported as blocked.</p></Card>}
function MonetizationApplicationsPanel(){return <Card title="Monetization applications unavailable"><p className="muted text-sm">Identity-document collection, applicant review, eligibility checks and payout onboarding are not yet connected to private encrypted storage and audited server workflows. The preview form has been removed so users are not asked to submit sensitive documents to a non-working screen.</p></Card>}
function DataGate(){return <><PageHeading title={titles['/app/data']} sub="VibeWave data sales are not enabled."/><Card title="Data marketplace unavailable"><p className="muted text-sm">No network bundles, prices or delivery promises are shown until a verified Nigerian data-vendor API, stock checks, payment reconciliation and fulfilment webhooks are connected.</p></Card></>}
function CompanyPage({type}){
 const defaults={about:['About VibeWave','VibeWave is proudly owned and operated by USTADg Global Services. A clean, safe, family-friendly platform. Watch videos, listen to radio, create and connect.'],privacy:['Privacy Policy','The full privacy notice is being prepared and must be published before public launch.'],terms:['Terms of Service','The complete terms must be reviewed and published before public launch.'],guidelines:['Community Guidelines','No nudity or sexual content. Do not share exploitation, child sexual abuse material, threats, targeted harassment, scams, impersonation or harmful misinformation. Report concerns and respect other members.']};
 const [settings,setSettings]=useState({});
 useEffect(()=>{if(cloudflarePublicReadsEnabled){cloudflareApi.getPublicSettings().then(payload=>setSettings(payload.settings||{})).catch(()=>{});return}supabase?.rpc('vw_public_platform_settings').then(({data,error})=>{if(!error&&data)setSettings(data)}).catch(()=>{})},[]);
 const [title,defaultBody]=defaults[type]||defaults.about;
 const body=type==='about'?(settings.about_text?.text||defaultBody):type==='privacy'?(settings.privacy_policy?.text||defaultBody):type==='terms'?(settings.terms_of_service?.text||defaultBody):type==='guidelines'?(settings.community_guidelines?.text||defaultBody):defaultBody;
 const support=settings.support_email?.email||'support@ustadgglobalservices.com';
 return <div className="mx-auto max-w-4xl px-4 py-12"><Brand/><div className="mt-10"><PageHeading title={title} sub="USTADg Global Services • VibeWave"/><Card title={title}><p className="whitespace-pre-wrap leading-8 text-zinc-200">{body}</p><p className="muted mt-6 text-sm">For questions, contact <a className="text-purple-300" href={`mailto:${support}`}>{support}</a>.</p></Card></div></div>
}
function HowItWorksPage(){const steps=[['CREATE','Post videos, pictures with music, go live and share radio experiences.'],['GROW','People can like, comment, share and follow you. Build a genuine community.'],['EARN','If your account is approved for monetization, you may earn from fan support, qualified video views, eligible advertising and referrals.'],['WITHDRAW','Request payouts using payment methods available in your country, after verification and applicable fees.'],['STAY SAFE','No nude pictures or sexual content. Violence, scams and misinformation are moderated under the Community Guidelines. Automated checks support moderation and may require human review.']];return <><PageHeading title="How VibeWave Works" sub="Create, grow, earn and stay safe with USTADg Global Services."/><div className="grid gap-4 md:grid-cols-2">{steps.map(([a,b],i)=><Card key={a} title={(i+1)+'. '+a}><p className="muted leading-7">{b}</p></Card>)}</div><p className="muted mt-5 text-xs">Creator earnings are not guaranteed. Eligibility, rates, payout thresholds and payment methods are set by published programme terms and applicable law.</p></>}
function App(){const loc=useLocation();const navigate=useNavigate();const path=loc.pathname;const isLanding=path==='/';const [rootChecked,setRootChecked]=useState(false);useEffect(()=>{if(!isLanding){setRootChecked(false);return}let active=true;if(!supabase){setRootChecked(true);return}supabase.auth.getSession().then(({data,error})=>{if(!active)return;const session=data?.session;if(!error&&session){const destination=session.user?.app_metadata?.role==='admin'?'/auth':'/app';navigate(destination,{replace:true})}else{setRootChecked(true)}}).catch(()=>{if(active)setRootChecked(true)});return()=>{active=false}},[isLanding,navigate]);if(isLanding&&!rootChecked)return <div className="shell grid min-h-screen place-items-center text-sm muted">Opening VibeWave…</div>;if(isLanding)return <HomePage/>;if(path==='/about')return <CompanyPage type="about"/>;if(path==='/privacy')return <CompanyPage type="privacy"/>;if(path==='/terms')return <CompanyPage type="terms"/>;if(path==='/guidelines')return <CompanyPage type="guidelines"/>;if(path==='/app/how-it-works')return <AppShell><HowItWorksPage/></AppShell>;if(path==='/auth')return <div className="shell min-h-screen px-4 py-10"><div className="mx-auto mb-8 max-w-xl"><Brand/></div><AuthPage/></div>;if(path==='/admin')return <AdminPage/>;if(path==='/worker')return <AppShell><SimplePage path={path}/></AppShell>;return <AppShell><Routes><Route path="/app" element={<HomeFeed/>}/><Route path="/app/create" element={<CreatePage/>}/><Route path="/app/files" element={<MyFilesPage/>}/><Route path="/app/radio" element={<RadioPage/>}/><Route path="/app/templates" element={<TemplatesPage/>}/><Route path="/app/chat" element={<ChatPage/>}/><Route path="/app/interactions" element={<EngagementPage/>}/><Route path="/app/replays" element={<ReplaysPage/>}/><Route path="/app/support" element={<SupportPage/>}/><Route path="/app/wallet" element={<WalletPage/>}/><Route path="/app/subscription" element={<SubscriptionPage/>}/><Route path="/app/verification" element={<VerificationPage/>}/><Route path="/app/earnings" element={<EarningsPage/>}/><Route path="/app/referrals" element={<ReferralPage/>}/><Route path="/app/profile/:username" element={<PublicProfilePage/>}/><Route path="/app/profile" element={<ProfilePage/>}/><Route path="/app/settings" element={<SettingsPage/>}/><Route path="/app/promote" element={<PromotePage/>}/><Route path="/app/live" element={<LivePage/>}/><Route path="/app/data" element={<DataGate/>}/>{['/app/templates','/app/chat','/app/wallet','/app/earnings','/app/referrals','/app/profile','/app/subscription','/app/verification','/app/monetization','/app/settings','/app/how-it-works'].map(p=><Route key={p} path={p} element={<SimplePage path={p}/>}/>)}<Route path="*" element={<HomeFeed/>}/></Routes></AppShell>}
export default App
