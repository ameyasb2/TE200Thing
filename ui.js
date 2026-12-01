"use strict";
const $ = id => document.getElementById(id);
const media = $("media");
const browserPlayer = document.body.dataset.backend === "desktop" ? null : new BrowserPlayer();
const menu = ["Music","Videos","Now Playing","Stats","Settings"];
let state, view = {page:"Music"}, historyStack = [];
let chain = Promise.resolve(), lastTime = 0, pendingSeconds = 0, loadedId = null;
let counted = false, noticeTimer, heldTimer, held = false;
const esc = value => String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const format = n => Number.isFinite(n) ? Math.floor(n/60)+":"+String(Math.floor(n%60)).padStart(2,"0") : "0:00";
const track = id => state.tracks.find(t=>t.id===id);
const active = () => track(state.current);
const currentRows = () => state.tracks.filter(t=>t.kind===(view.page==="Videos"?"video":"audio") && (!view.folder || t.folder===view.folder));
const folderLabel = folder => folder==="."?state.card:folder;
function notice(message){
  $("notice").textContent=message; $("notice").hidden=false;
  clearTimeout(noticeTimer); noticeTimer=setTimeout(()=>$("notice").hidden=true,4200);
}
async function api(op,more={}){
  if(browserPlayer){
    state=await browserPlayer.command(op,more);
    return state;
  }
  const res=await fetch("api",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({op,...more})});
  if(!res.ok) throw Error("The player lost its local connection.");
  const data=await res.json(); if(data.error) throw Error(data.error);
  state=data; return data;
}
function enqueue(fn){chain=chain.then(fn).catch(e=>notice(e.message));return chain;}
function go(next,save=true){
  if(!state)return;
  if(save && JSON.stringify(next)!==JSON.stringify(view)) historyStack.push(view);
  view=next; render();
}
function back(){ if(historyStack.length) go(historyStack.pop(),false); else go({page:"Music"},false); }
function attributeButton(text,action,value="",classes="choice",extra=""){
  return '<button class="'+classes+'" data-action="'+action+'" data-value="'+esc(value)+'" '+extra+'>'+esc(text)+'</button>';
}
function art(t,caption,playable=true){
  return '<div class="art"><img alt="" src="assets/cover'+t.cover+'.jpg"><div class="artcopy"><span class="eyebrow">'+esc(caption)+'</span><h1>'+esc(t.title)+'</h1><p>'+esc(t.artist)+' &nbsp;·&nbsp; '+esc(t.album)+'</p>'+
    (playable?attributeButton(t.kind==="video"?"▶  Watch clip":"▶  Play track","track",t.id,"pill"):"")+'</div></div>';
}
function row(t,label=t.title,sub=t.artist,action="track",value=t.id){
  return '<button class="row" data-action="'+action+'" data-value="'+esc(value)+'"><img alt="" src="assets/cover'+t.cover+'.jpg"><div><b>'+esc(label)+'</b><small>'+esc(sub)+'</small></div><i>'+ (action==="track"&&t.id===state.current?"♪":"›")+'</i></button>';
}
function page(title,body,kicker="RE:PLAY"){return '<div class="page"><div class="eyebrow">'+kicker+'</div><h2>'+esc(title)+'</h2>'+body+'</div>';}
function library(){
  const rows=currentRows(), videos=view.page==="Videos";
  if(!rows.length) return page(videos?"Videos":"Music library",'<p class="empty">'+(state.mounted?"No "+(videos?"video":"audio")+" files on this card.":"Insert a card to browse your library.")+'</p>'+attributeButton("Open SD card","page","SD card","action"));
  if(!videos && !view.folder && !view.allSongs){
    const folders=new Map();
    for(const track of rows) folders.set(track.folder,(folders.get(track.folder)||0)+1);
    const folderButton=(name,count,action,value="") =>
      '<button class="row folderRow" data-action="'+action+'" data-value="'+esc(value)+'"><span class="folderIcon" aria-hidden="true"></span><div><b>'+esc(name)+'</b><small>'+count+' '+(count===1?"song":"songs")+'</small></div><i>›</i></button>';
    return page("Playlists",'<div class="folders">'+folderButton("All Songs",rows.length,"allSongs")+
      [...folders].map(([folder,count])=>folderButton(folderLabel(folder),count,"folder",folder)).join("")+'</div>',"MUSIC");
  }
  const featured=rows.find(t=>t.id===state.current)||rows[0];
  const title=videos?"Video library":view.folder?folderLabel(view.folder):"All Songs";
  return '<div class="split">'+art(featured,videos?"MOTION STUDY":"FROM YOUR CARD")+'<div class="list"><div class="eyebrow">'+(videos?"VIDEO":rows.length+" TRACK"+(rows.length===1?"":"S"))+'</div><h2>'+esc(title)+'</h2>'+rows.map(t=>row(t)).join("")+'</div></div>';
}
function now(){
  const t=active();
  if(!t) return page("Now Playing",'<p class="empty">Choose a song or video to start playback.</p>'+attributeButton("Browse music","page","Music","action"));
  const index=state.queue.indexOf(t.id);
  const visual=t.kind==="video"?'<div class="videoFrame" id="videoSlot" aria-label="Playing video"></div>':art(t,media.paused?"PAUSED":"NOW PLAYING",false);
  return '<div class="split">'+visual+'<div class="list"><div class="eyebrow">'+(t.kind==="video"?"NOW SHOWING":"PLAY QUEUE")+'</div><h2>'+esc(t.kind==="video"?t.title:"Up next")+'</h2><p class="muted">Item '+(index+1)+' of '+state.queue.length+'</p>'+
   state.queue.slice(index+1).map(id=>row(track(id))).join("")+(index===state.queue.length-1?'<p class="empty">Last item in this queue.</p>':'')+'</div></div>';
}
function stats(){
  const rows=Object.values(state.stats).sort((a,b)=>b.seconds-a.seconds);
  const seconds=rows.reduce((sum,x)=>sum+x.seconds,0);
  const plays=rows.reduce((sum,x)=>sum+x.plays,0);
  return page("Your listening recap",'<div class="statsgrid"><div><div class="metric">'+format(seconds)+'</div>Listening time</div><div><div class="metric">'+plays+'</div>Track starts</div></div><h3>Most listened</h3>'+
    (rows.length?rows.slice(0,5).map((r,i)=>'<div class="row"><i>'+String(i+1).padStart(2,"0")+'</i><div><b>'+esc(r.title)+'</b><small>'+esc(r.artist)+'</small></div>'+format(r.seconds)+'</div>').join(""):'<p class="empty">Play your first song to start your private recap.</p>'),"PRIVATE STATS · ON THIS DEVICE");
}
function choices(key,values){
  return '<div class="prefs"><strong>'+key[0].toUpperCase()+key.slice(1)+'</strong>'+values.map(v=>attributeButton(v,key,v,"choice "+(state.settings[key]===v?"on":""))).join("")+'</div>';
}
function settings(){
 return page("Player settings",choices("theme",[...state.themes,...(state.settings.colors?["Custom"]:[])])+'<div class="actions">'+attributeButton("Export palette","export")+attributeButton("Import palette…","import")+'</div>'+choices("repeat",["Off","One","All"])+
 '<div class="prefs"><strong>Shuffle</strong>'+attributeButton(state.settings.shuffle?"On":"Off","shuffle","","choice")+'</div><label class="prefs"><strong>Volume</strong><input id="volume" type="range" min="0" max="100" value="'+state.settings.volume+'"><output>'+state.settings.volume+'%</output></label>'+
 attributeButton("Manage SD card","page","SD card"));
}
function card(){
 const description=browserPlayer
  ?"Play songs and videos from a folder on this device. Eject clears the card from the player."
  :"Load a media folder to copy its songs and videos into the player. Eject clears the imported copies.";
 return page(state.card,'<p>'+state.tracks.filter(t=>t.kind==="audio").length+' songs &nbsp;·&nbsp; '+state.tracks.filter(t=>t.kind==="video").length+' videos</p><p>'+description+'</p><div class="actions">'+
 attributeButton("Load folder…","mount","folder","action")+attributeButton("Insert demo card","mount","demo")+
 attributeButton("Rescan","mount","rescan","choice",state.mounted?"":"disabled")+attributeButton("Eject","mount","eject","choice",state.mounted?"":"disabled")+'</div>',"REMOVABLE STORAGE");
}
function placeVideo(){
 const slot=$("videoSlot"),dock=$("dock");
 if(!slot){dock.style.display="none";return;}
 const r=slot.getBoundingClientRect(), area=$("content").getBoundingClientRect();
 Object.assign(dock.style,{display:"block",position:"fixed",pointerEvents:"none",left:r.left+"px",top:r.top+"px",width:r.width+"px",height:r.height+"px",clipPath:"inset("+Math.max(0,area.top-r.top)+"px 0 "+Math.max(0,r.bottom-area.bottom)+"px 0 round 12px)"});
 Object.assign(media.style,{width:"100%",height:"100%",objectFit:"contain"});
}
function render(){
 const focused=document.activeElement, act=focused.dataset.action,val=focused.dataset.value;
 document.body.dataset.theme=state.settings.theme;
 for(const key of ["ink","accent","pale","surface","deep","case"]){
  if(state.settings.theme==="Custom")document.body.style.setProperty("--"+key,state.settings.colors[key]);
  else document.body.style.removeProperty("--"+key);
 }
 $("nav").innerHTML=menu.map(s=>attributeButton(s,"page",s,view.page===s?"on":"")).join("");
 $("cardTag").textContent="▣  "+state.card;
 const screens={"Music":library,"Videos":library,"Now Playing":now,"Stats":stats,"Settings":settings,"SD card":card};
 $("content").innerHTML=screens[view.page]();
 if(act){const match=[...document.querySelectorAll("[data-action]")].find(b=>b.dataset.action===act && b.dataset.value===val);if(match)match.focus({preventScroll:true});}
 syncTransport(); placeVideo();
}
function syncTransport(){
 document.body.dataset.playing=String(Boolean(active())&&!media.paused);
 const t=active(); $("mini").textContent=t?(media.paused?"Ⅱ  ":"♫  ")+t.title:"Now Playing";
 $("play").textContent=media.paused?"▶":"Ⅱ"; $("play").setAttribute("aria-label",media.paused?"Play":"Pause");
 $("elapsed").textContent=format(t?media.currentTime:0);$("duration").textContent=format(t?media.duration:0);
 $("seek").disabled=!t || !Number.isFinite(media.duration);
 $("seek").value=t && media.duration?Math.round(media.currentTime/media.duration*1000):0;
 const label=document.querySelector(".art .eyebrow"); if(label && view.page==="Now Playing")label.textContent=media.paused?"PAUSED":"NOW PLAYING";
}
async function flush(){
 const seconds=pendingSeconds; pendingSeconds=0;
 if(loadedId && seconds>0)await api("listen",{id:loadedId,seconds});
}
function mediaSource(){
 const useWebm=state.demo && active()?.kind==="video" && !media.canPlayType('video/mp4; codecs="avc1.42E01E"');
 if(browserPlayer)return browserPlayer.mediaSource(useWebm);
 if(useWebm)return "demo-film.webm";
 return "media/"+state.current;
}
async function loadTrack(){
 loadedId=state.current; counted=false; lastTime=0; pendingSeconds=0;
 if(loadedId){
   media.src=mediaSource(); media.volume=state.settings.volume/100;
   try{await media.play();}catch(err){notice(err.name==="NotAllowedError"?"Press Play to begin.":"Playback unavailable. Try another file or browser.");}
 }else{media.pause();media.removeAttribute("src");media.load();browserPlayer?.releaseMedia();}
 render();
}
async function start(id){
 const ids=view.page==="Now Playing"?state.queue:currentRows().map(t=>t.id);
 await flush(); await api("start",{ids,id}); go({page:"Now Playing"});await loadTrack();
}
async function advance(op){
 if(!state?.current)return;
 await flush();await api(op);await loadTrack();
}
async function toggle(){
 if(!state)return;
 if(!state.current){
  const rows=currentRows();
  if(view.page==="Music" && !view.folder && !view.allSongs)notice("Open a playlist or All Songs first.");
  else if(rows.length)await start(rows[0].id);else notice("Select a song or video first.");
 }else if(media.paused){await media.play();}else{media.pause();await flush();}
 syncTransport();
}
async function dispatch(action,value,files){
 if(action==="import"){$("paletteFile").value="";$("paletteFile").click();return;}
 if(action==="export"){
  const colors={},style=getComputedStyle(document.body);
  for(const key of ["ink","accent","pale","surface","deep","case"])colors[key]=style.getPropertyValue("--"+key).trim();
  const url=URL.createObjectURL(new Blob([JSON.stringify(colors,null,2)],{type:"application/json"}));
  const link=document.createElement("a");link.href=url;link.download="replay-"+state.settings.theme.toLowerCase()+".json";link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);return;
 }
 if(action==="page"){await flush();go({page:value});}
 else if(action==="allSongs")go({page:"Music",allSongs:true});
 else if(action==="folder")go({page:"Music",folder:value});
 else if(action==="track")await start(value);
 else if(action==="mount"){
  await flush();const data=await api("mount",{choice:value,files});if(data.cancelled)return;
  await loadTrack();historyStack=[];go({page:"SD card"},false);notice(value==="eject"?"Card ejected":state.card+" · "+state.tracks.length+" files indexed");
 }else{
  const adjusted=action==="shuffle"?!state.settings.shuffle:value;
  await api("setting",{key:action,value:adjusted});render();
 }
}
document.addEventListener("click",e=>{
 const b=e.target.closest("[data-action]");
 if(!b)return;
 const {action,value}=b.dataset;
 if(browserPlayer && action==="mount" && (value==="folder" || (value==="rescan" && !state.demo))){
   $("cardFolder").value="";
   $("cardFolder").click();
 }else enqueue(()=>dispatch(action,value));
});
$("cardFolder").onchange=e=>{
 const files=[...e.target.files];
 e.target.value="";
 if(files.length)enqueue(()=>dispatch("mount","folder",files));
};
$("mini").onclick=()=>go({page:"Now Playing"});$("cardTag").onclick=()=>go({page:"SD card"});
$("back").onclick=back;$("prev").onclick=()=>enqueue(()=>advance("previous"));$("next").onclick=()=>enqueue(()=>advance("next"));
$("play").onpointerdown=()=>{held=false;heldTimer=setTimeout(()=>{held=true;back();},600);};
for(const event of ["pointerup","pointercancel","pointerleave"])$("play").addEventListener(event,()=>clearTimeout(heldTimer));
$("play").onclick=()=>{if(!held)enqueue(toggle);held=false;};
document.addEventListener("keydown",e=>{
 if(e.target.type==="range" && e.key.startsWith("Arrow"))return;
 if(e.key==="Escape"){back();e.preventDefault();}
 else if(e.code==="Space"){e.preventDefault();if(!e.repeat)enqueue(toggle);}
 else if(["ArrowDown","ArrowUp"].includes(e.key)){
   e.preventDefault();const items=[...document.querySelectorAll("nav button,#content button:not(:disabled),#content input")];
   let i=items.indexOf(document.activeElement);if(items.length)items[(i+(e.key==="ArrowDown"?1:-1)+items.length)%items.length].focus();
 }else if(["ArrowRight","ArrowLeft"].includes(e.key)){e.preventDefault();enqueue(()=>advance(e.key==="ArrowRight"?"next":"previous"));}
});
$("seek").oninput=e=>{if(Number.isFinite(media.duration)){media.currentTime=Number(e.target.value)*media.duration/1000;lastTime=media.currentTime;}};
document.addEventListener("input",e=>{if(e.target.id==="volume"){media.volume=e.target.value/100;e.target.nextElementSibling.value=e.target.value+"%";}});
document.addEventListener("change",e=>{if(e.target.id==="volume"){const value=Number(e.target.value);enqueue(()=>api("setting",{key:"volume",value}));}});
media.addEventListener("playing",()=>{
 if(!counted && loadedId){counted=true;const id=loadedId;enqueue(()=>api("listen",{id,seconds:0,started:true}));}syncTransport();
});
media.addEventListener("timeupdate",()=>{
 const delta=media.currentTime-lastTime;
 if(loadedId && !media.seeking && delta>0 && delta<2)pendingSeconds+=delta;
 lastTime=media.currentTime;if(pendingSeconds>=3)enqueue(async()=>{await flush();if(view.page==="Stats")render();});
 if(state)syncTransport();
});
media.addEventListener("pause",()=>{if(state)syncTransport();});
media.addEventListener("ended",()=>enqueue(()=>advance("ended")));
media.addEventListener("error",()=>{if(media.getAttribute("src"))notice("This file could not be decoded. Try another file or browser.");});
window.addEventListener("resize",placeVideo);document.addEventListener("scroll",placeVideo,true);
$("paletteFile").onchange=e=>{const file=e.target.files[0];if(!file)return;enqueue(async()=>{
 if(file.size>8192)throw Error("Choose a small Re:play palette JSON file.");
 const colors=JSON.parse(await file.text());await api("palette",{colors});render();
});};
function clock(){document.querySelector("time").textContent=new Date().toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});}
clock();setInterval(clock,15000);
enqueue(async()=>{await api("state");media.volume=state.settings.volume/100;render();if(state.current){loadedId=state.current;media.src=mediaSource();}});
